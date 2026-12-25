//! Local face detection (YuNet) and embeddings (SFace), run with tract.
//!
//! Detection letterboxes the oriented image into a 640 pixel square, the size YuNet
//! was exported at, so there is one compiled plan. Embeddings use a similarity warp
//! of the five landmarks onto the
//! 112×112 template SFace was trained with.

use std::io::Cursor;
use std::sync::{Mutex, OnceLock};

use image::{DynamicImage, RgbImage, imageops};
use tract_onnx::prelude::*;

use crate::error::{CoreError, Result};

/// YuNet 2023mar is exported at 640. Larger inputs disagree with the shapes stored in the file.
const INPUT: u32 = 640;
const STRIDES: [usize; 3] = [8, 16, 32];
/// Detections below this score are dropped. Logged with the rest of the run.
pub const DETECT_MIN_SCORE: f32 = 0.8;
pub const NMS_THRESHOLD: f32 = 0.3;
const EMBEDDING: usize = 128;
const ALIGNED: usize = 112;

const TEMPLATE: [[f32; 2]; 5] = [
    [38.2946, 51.6963],
    [73.5318, 51.5014],
    [56.0252, 71.7366],
    [41.5493, 92.3655],
    [70.7299, 92.2041],
];
const TEMPLATE_MEAN: [f32; 2] = [56.0262, 71.9008];

/// A face found in an oriented image, in that image's pixels.
#[derive(Debug, Clone)]
pub struct FoundFace {
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub height: f32,
    pub score: f32,
    pub embedding: [f32; EMBEDDING],
}

pub struct Engine {
    detector: InferenceModel,
    detector_outputs: [[usize; 3]; 4],
    detector_plan: Mutex<Option<Runnable>>,
    recognizer: Runnable,
}

type Runnable = TypedRunnableModel<TypedModel>;

static ENGINE: OnceLock<Engine> = OnceLock::new();

pub fn engine() -> Result<&'static Engine> {
    if let Some(engine) = ENGINE.get() {
        return Ok(engine);
    }
    let loaded = Engine::load().map_err(CoreError::FaceModel)?;
    Ok(ENGINE.get_or_init(|| loaded))
}

/// A separate model instance, so one scan worker does not wait on another.
pub fn fresh_engine() -> Result<Engine> {
    Engine::load().map_err(CoreError::FaceModel)
}

impl Engine {
    fn load() -> std::result::Result<Self, String> {
        let detector = tract_onnx::onnx()
            .with_ignore_output_shapes(true)
            .model_for_read(&mut Cursor::new(include_bytes!(env!("MEMORA_MODEL_YUNET"))))
            .map_err(|e| e.to_string())?;
        let labels: Vec<String> = detector
            .output_outlets()
            .map_err(|e| e.to_string())?
            .iter()
            .map(|outlet| {
                detector
                    .outlet_label(*outlet)
                    .unwrap_or_default()
                    .to_string()
            })
            .collect();
        let mut detector_outputs = [[usize::MAX; 3]; 4];
        for (kind, prefix) in ["cls", "obj", "bbox", "kps"].into_iter().enumerate() {
            for (index, stride) in STRIDES.iter().enumerate() {
                let name = format!("{prefix}_{stride}");
                detector_outputs[kind][index] = labels
                    .iter()
                    .position(|label| label == &name)
                    .ok_or_else(|| format!("YuNet output {name} not found ({labels:?})"))?;
            }
        }
        let recognizer = tract_onnx::onnx()
            .model_for_read(&mut Cursor::new(include_bytes!(env!("MEMORA_MODEL_SFACE"))))
            .and_then(|model| model.with_input_fact(0, f32::fact([1, 3, ALIGNED, ALIGNED]).into()))
            .and_then(|model| model.into_optimized())
            .and_then(|model| model.into_runnable())
            .map_err(|e| e.to_string())?;
        Ok(Self {
            detector,
            detector_outputs,
            detector_plan: Mutex::new(None),
            recognizer,
        })
    }

    pub fn find_faces(&self, image: &DynamicImage, min_score: f32) -> Result<Vec<FoundFace>> {
        let rgb = image.to_rgb8();
        let (width, height) = rgb.dimensions();
        if width == 0 || height == 0 {
            return Ok(Vec::new());
        }
        let scale = (INPUT as f32 / width.max(height) as f32).min(1.0);
        let scaled_w = ((width as f32 * scale).round() as u32).max(1);
        let scaled_h = ((height as f32 * scale).round() as u32).max(1);
        let scaled = imageops::resize(&rgb, scaled_w, scaled_h, imageops::FilterType::Triangle);
        let mut canvas = RgbImage::new(INPUT, INPUT);
        imageops::overlay(&mut canvas, &scaled, 0, 0);

        let rows = self.detect(&canvas, min_score)?;
        let mut faces = Vec::new();
        for row in rows {
            let x = row[0] / scale;
            let y = row[1] / scale;
            let face_w = row[2] / scale;
            let face_h = row[3] / scale;
            if face_w < 12.0 || face_h < 12.0 || x >= width as f32 || y >= height as f32 {
                continue;
            }
            let mut landmarks = [[0f32; 2]; 5];
            for point in 0..5 {
                landmarks[point] = [row[4 + point * 2] / scale, row[5 + point * 2] / scale];
            }
            let embedding = embed_face(&self.recognizer, &rgb, &landmarks)?;
            faces.push(FoundFace {
                x,
                y,
                width: face_w,
                height: face_h,
                score: row[14],
                embedding,
            });
        }
        Ok(faces)
    }

    /// Embedding of a rectangle, used when a box was drawn or read from a file
    /// and detection did not supply landmarks.
    pub fn embed_box(
        &self,
        image: &DynamicImage,
        x: f32,
        y: f32,
        w: f32,
        h: f32,
    ) -> Result<[f32; EMBEDDING]> {
        let rgb = image.to_rgb8();
        let crop = crop_clamped(&rgb, x, y, w, h);
        let resized = imageops::resize(
            &crop,
            ALIGNED as u32,
            ALIGNED as u32,
            imageops::FilterType::Triangle,
        );
        run_sface(&self.recognizer, &resized)
    }

    fn detect(&self, canvas: &RgbImage, min_score: f32) -> Result<Vec<[f32; 15]>> {
        let blob = bgr_planar(canvas);
        let input = Tensor::from_shape(&[1, 3, INPUT as usize, INPUT as usize], &blob)
            .map_err(|e| CoreError::FaceModel(e.to_string()))?;
        let plan = self.detector_plan()?;
        let outputs = plan
            .run(tvec!(input.into()))
            .map_err(|e| CoreError::FaceModel(e.to_string()))?;
        let mut faces = Vec::new();
        for (index, stride) in STRIDES.iter().enumerate() {
            let cols = INPUT as usize / stride;
            let rows = INPUT as usize / stride;
            let cls = floats(&outputs, self.detector_outputs[0][index])?;
            let obj = floats(&outputs, self.detector_outputs[1][index])?;
            let bbox = floats(&outputs, self.detector_outputs[2][index])?;
            let kps = floats(&outputs, self.detector_outputs[3][index])?;
            let step = *stride as f32;
            for row in 0..rows {
                for col in 0..cols {
                    let cell = row * cols + col;
                    let score = (cls[cell].clamp(0.0, 1.0) * obj[cell].clamp(0.0, 1.0)).sqrt();
                    if score < min_score {
                        continue;
                    }
                    let cx = (col as f32 + bbox[cell * 4]) * step;
                    let cy = (row as f32 + bbox[cell * 4 + 1]) * step;
                    let bw = bbox[cell * 4 + 2].exp() * step;
                    let bh = bbox[cell * 4 + 3].exp() * step;
                    let mut face = [0f32; 15];
                    face[0] = cx - bw / 2.0;
                    face[1] = cy - bh / 2.0;
                    face[2] = bw;
                    face[3] = bh;
                    for point in 0..5 {
                        face[4 + point * 2] = (kps[cell * 10 + point * 2] + col as f32) * step;
                        face[5 + point * 2] = (kps[cell * 10 + point * 2 + 1] + row as f32) * step;
                    }
                    face[14] = score;
                    faces.push(face);
                }
            }
        }
        Ok(nms(faces))
    }

    fn detector_plan(&self) -> Result<Runnable> {
        let mut guard = self
            .detector_plan
            .lock()
            .unwrap_or_else(|poison| poison.into_inner());
        if guard.is_none() {
            let plan = self
                .detector
                .clone()
                .with_input_fact(0, f32::fact([1, 3, INPUT as usize, INPUT as usize]).into())
                .and_then(|model| model.into_optimized())
                .and_then(|model| model.into_runnable())
                .map_err(|e| CoreError::FaceModel(e.to_string()))?;
            *guard = Some(plan);
        }
        Ok(guard.clone().expect("plan was just stored"))
    }
}

fn floats(outputs: &[tract_onnx::prelude::TValue], index: usize) -> Result<Vec<f32>> {
    let values = outputs
        .get(index)
        .ok_or_else(|| CoreError::FaceModel("missing YuNet output".into()))?
        .to_array_view::<f32>()
        .map_err(|e| CoreError::FaceModel(e.to_string()))?;
    Ok(values.iter().copied().collect())
}

fn nms(mut faces: Vec<[f32; 15]>) -> Vec<[f32; 15]> {
    faces.sort_by(|a, b| {
        b[14]
            .partial_cmp(&a[14])
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    let mut kept: Vec<[f32; 15]> = Vec::new();
    for face in faces {
        let overlaps = kept.iter().any(|other| iou(face, *other) > NMS_THRESHOLD);
        if !overlaps {
            kept.push(face);
        }
    }
    kept
}

fn iou(a: [f32; 15], b: [f32; 15]) -> f32 {
    let x1 = a[0].max(b[0]);
    let y1 = a[1].max(b[1]);
    let x2 = (a[0] + a[2]).min(b[0] + b[2]);
    let y2 = (a[1] + a[3]).min(b[1] + b[3]);
    let inter = if x2 > x1 && y2 > y1 {
        (x2 - x1) * (y2 - y1)
    } else {
        0.0
    };
    let union = a[2] * a[3] + b[2] * b[3] - inter;
    if union <= 0.0 { 0.0 } else { inter / union }
}

fn bgr_planar(image: &RgbImage) -> Vec<f32> {
    let (width, height) = image.dimensions();
    let plane = (width * height) as usize;
    let mut blob = vec![0f32; plane * 3];
    for (index, pixel) in image.pixels().enumerate() {
        blob[index] = pixel[2] as f32;
        blob[plane + index] = pixel[1] as f32;
        blob[plane * 2 + index] = pixel[0] as f32;
    }
    blob
}

fn embed_face(
    model: &Runnable,
    image: &RgbImage,
    landmarks: &[[f32; 2]; 5],
) -> Result<[f32; EMBEDDING]> {
    let aligned = warp(image, &similarity(landmarks));
    run_sface(model, &aligned)
}

fn run_sface(model: &Runnable, image: &RgbImage) -> Result<[f32; EMBEDDING]> {
    let blob = rgb_planar(image);
    let input = Tensor::from_shape(&[1, 3, ALIGNED, ALIGNED], &blob)
        .map_err(|e| CoreError::FaceModel(e.to_string()))?;
    let outputs = model
        .run(tvec!(input.into()))
        .map_err(|e| CoreError::FaceModel(e.to_string()))?;
    let values = outputs
        .first()
        .ok_or_else(|| CoreError::FaceModel("SFace returned nothing".into()))?
        .to_array_view::<f32>()
        .map_err(|e| CoreError::FaceModel(e.to_string()))?;
    let flat = values.as_slice().unwrap_or(&[]);
    if flat.len() < EMBEDDING {
        return Err(CoreError::FaceModel(format!(
            "SFace embedding has {} values",
            flat.len()
        )));
    }
    let mut embedding = [0f32; EMBEDDING];
    embedding.copy_from_slice(&flat[..EMBEDDING]);
    normalize(&mut embedding);
    Ok(embedding)
}

fn rgb_planar(image: &RgbImage) -> Vec<f32> {
    let plane = (image.width() * image.height()) as usize;
    let mut blob = vec![0f32; plane * 3];
    for (index, pixel) in image.pixels().enumerate() {
        blob[index] = pixel[0] as f32;
        blob[plane + index] = pixel[1] as f32;
        blob[plane * 2 + index] = pixel[2] as f32;
    }
    blob
}

fn normalize(values: &mut [f32]) {
    let norm = values.iter().map(|v| v * v).sum::<f32>().sqrt();
    if norm > 0.0 {
        for value in values {
            *value /= norm;
        }
    }
}

/// Maps a point in the photo onto the 112×112 template. Row-major 2×3.
fn similarity(src: &[[f32; 2]; 5]) -> [f64; 6] {
    let mut mean = [0f32; 2];
    for point in src {
        mean[0] += point[0];
        mean[1] += point[1];
    }
    mean[0] /= 5.0;
    mean[1] /= 5.0;
    let (mut a00, mut a01, mut a10, mut a11, mut variance) = (0f64, 0f64, 0f64, 0f64, 0f64);
    for index in 0..5 {
        let source = [src[index][0] - mean[0], src[index][1] - mean[1]];
        let dest = [
            TEMPLATE[index][0] - TEMPLATE_MEAN[0],
            TEMPLATE[index][1] - TEMPLATE_MEAN[1],
        ];
        a00 += f64::from(dest[0] * source[0]);
        a01 += f64::from(dest[0] * source[1]);
        a10 += f64::from(dest[1] * source[0]);
        a11 += f64::from(dest[1] * source[1]);
        variance += f64::from(source[0] * source[0] + source[1] * source[1]);
    }
    let count = 5.0;
    let (a00, a01, a10, a11, variance) = (
        a00 / count,
        a01 / count,
        a10 / count,
        a11 / count,
        variance / count,
    );
    let (parallel, perpendicular) = (a00 + a11, a10 - a01);
    let norm = (parallel * parallel + perpendicular * perpendicular).sqrt();
    let (cos, sin) = if norm > 0.0 {
        (parallel / norm, perpendicular / norm)
    } else {
        (1.0, 0.0)
    };
    let scale = if variance > 0.0 { norm / variance } else { 0.0 };
    let tx =
        f64::from(TEMPLATE_MEAN[0]) - scale * (cos * f64::from(mean[0]) - sin * f64::from(mean[1]));
    let ty =
        f64::from(TEMPLATE_MEAN[1]) - scale * (sin * f64::from(mean[0]) + cos * f64::from(mean[1]));
    [scale * cos, -scale * sin, tx, scale * sin, scale * cos, ty]
}

fn warp(image: &RgbImage, forward: &[f64; 6]) -> RgbImage {
    let inverse = invert(forward);
    let mut dest = RgbImage::new(ALIGNED as u32, ALIGNED as u32);
    for y in 0..ALIGNED {
        for x in 0..ALIGNED {
            let source_x = inverse[0] * x as f64 + inverse[1] * y as f64 + inverse[2];
            let source_y = inverse[3] * x as f64 + inverse[4] * y as f64 + inverse[5];
            dest.put_pixel(x as u32, y as u32, sample(image, source_x, source_y));
        }
    }
    dest
}

fn invert(m: &[f64; 6]) -> [f64; 6] {
    let det = m[0] * m[4] - m[1] * m[3];
    let inv = if det != 0.0 { 1.0 / det } else { 0.0 };
    let a = m[4] * inv;
    let b = -m[1] * inv;
    let c = -m[3] * inv;
    let d = m[0] * inv;
    let tx = -a * m[2] - b * m[5];
    let ty = -c * m[2] - d * m[5];
    [a, b, tx, c, d, ty]
}

fn sample(image: &RgbImage, x: f64, y: f64) -> image::Rgb<u8> {
    let (width, height) = image.dimensions();
    if x < 0.0 || y < 0.0 || x >= f64::from(width - 1) || y >= f64::from(height - 1) {
        return image::Rgb([0, 0, 0]);
    }
    let x0 = x.floor() as u32;
    let y0 = y.floor() as u32;
    let dx = (x - f64::from(x0)) as f32;
    let dy = (y - f64::from(y0)) as f32;
    let p00 = image.get_pixel(x0, y0);
    let p10 = image.get_pixel(x0 + 1, y0);
    let p01 = image.get_pixel(x0, y0 + 1);
    let p11 = image.get_pixel(x0 + 1, y0 + 1);
    let mut out = [0u8; 3];
    for channel in 0..3 {
        let top = p00[channel] as f32 + (p10[channel] as f32 - p00[channel] as f32) * dx;
        let bottom = p01[channel] as f32 + (p11[channel] as f32 - p01[channel] as f32) * dx;
        out[channel] = (top + (bottom - top) * dy).round().clamp(0.0, 255.0) as u8;
    }
    image::Rgb(out)
}

fn crop_clamped(image: &RgbImage, x: f32, y: f32, w: f32, h: f32) -> RgbImage {
    let (width, height) = image.dimensions();
    let left = x.floor().clamp(0.0, width.saturating_sub(1) as f32) as u32;
    let top = y.floor().clamp(0.0, height.saturating_sub(1) as f32) as u32;
    let right = (x + w).ceil().clamp(left as f32 + 1.0, width as f32) as u32;
    let bottom = (y + h).ceil().clamp(top as f32 + 1.0, height as f32) as u32;
    imageops::crop_imm(image, left, top, right - left, bottom - top).to_image()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_blank_image_has_no_face() {
        let image =
            DynamicImage::ImageRgb8(RgbImage::from_pixel(320, 240, image::Rgb([20, 20, 20])));
        let faces = engine()
            .unwrap()
            .find_faces(&image, DETECT_MIN_SCORE)
            .unwrap();
        assert!(faces.is_empty());
    }

    #[test]
    fn similarity_maps_the_template_onto_itself() {
        let matrix = similarity(&TEMPLATE);
        let mapped_x = matrix[0] * f64::from(TEMPLATE[2][0])
            + matrix[1] * f64::from(TEMPLATE[2][1])
            + matrix[2];
        let mapped_y = matrix[3] * f64::from(TEMPLATE[2][0])
            + matrix[4] * f64::from(TEMPLATE[2][1])
            + matrix[5];
        assert!((mapped_x - f64::from(TEMPLATE[2][0])).abs() < 0.5);
        assert!((mapped_y - f64::from(TEMPLATE[2][1])).abs() < 0.5);
    }
}
