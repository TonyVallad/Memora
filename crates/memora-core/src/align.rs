//! Places each version inside the original's pixels, so a crop or a resize can line up.
//!
//! The placement is only stored in the database. Picture files are not changed.
//! `scale` is original pixels per version pixel. The original itself is `(0, 0, 1)`.

use std::path::Path;

use image::GrayImage;
use image::imageops::{self, FilterType};
use rusqlite::{Connection, OptionalExtension, params};
use uuid::Uuid;

use crate::error::{CoreError, Result};
use crate::formats::Format;
use crate::people;

/// Where a version sits inside the reference version, in the reference's pixels.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Placement {
    pub x: f64,
    pub y: f64,
    pub scale: f64,
}

impl Placement {
    pub const IDENTITY: Self = Self {
        x: 0.0,
        y: 0.0,
        scale: 1.0,
    };
}

/// A version and the rectangle it occupies in the reference image.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PlacedImage {
    pub placement: Placement,
    pub width: f64,
    pub height: f64,
}

/// A placement and how well the version's luminance matched the reference (1 is perfect).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Alignment {
    pub placement: Placement,
    pub score: f32,
}

/// Projects a normalized box from one version onto another through the reference image.
pub fn project_box(box_xywh: [f64; 4], source: PlacedImage, target: PlacedImage) -> [f64; 4] {
    let [x, y, w, h] = box_xywh;
    let sx = source.placement.x + x * source.width * source.placement.scale;
    let sy = source.placement.y + y * source.height * source.placement.scale;
    let sw = w * source.width * source.placement.scale;
    let sh = h * source.height * source.placement.scale;
    let denom_x = target.width * target.placement.scale;
    let denom_y = target.height * target.placement.scale;
    if denom_x <= 0.0 || denom_y <= 0.0 {
        return box_xywh;
    }
    [
        (sx - target.placement.x) / denom_x,
        (sy - target.placement.y) / denom_y,
        sw / denom_x,
        sh / denom_y,
    ]
}

/// Fraction of a normalized box that lies inside the unit square.
pub fn unit_overlap(box_xywh: [f64; 4]) -> f64 {
    let [x, y, w, h] = box_xywh;
    if w <= 0.0 || h <= 0.0 {
        return 0.0;
    }
    let overlap_w = (x + w).min(1.0) - x.max(0.0);
    let overlap_h = (y + h).min(1.0) - y.max(0.0);
    if overlap_w <= 0.0 || overlap_h <= 0.0 {
        return 0.0;
    }
    (overlap_w * overlap_h) / (w * h)
}

/// Best shift and scale of `version` inside `reference`, by luminance correlation.
pub fn align_gray(reference: &GrayImage, version: &GrayImage) -> Alignment {
    let (rw, rh) = reference.dimensions();
    let (vw, vh) = version.dimensions();
    if rw == 0 || rh == 0 || vw == 0 || vh == 0 {
        return Alignment {
            placement: Placement::IDENTITY,
            score: 0.0,
        };
    }
    let scale_max = (f64::from(rw) / f64::from(vw)).min(f64::from(rh) / f64::from(vh));
    if !scale_max.is_finite() || scale_max <= 0.0 {
        return Alignment {
            placement: Placement::IDENTITY,
            score: 0.0,
        };
    }
    let mut scales = log_scales(scale_max * 0.05, scale_max, 8);
    if (1.0 - scale_max).abs() > 0.02 && (scale_max * 0.05..scale_max).contains(&1.0) {
        scales.push(1.0);
    }
    let coarse = search_at(reference, version, &scales, None, 0);
    let window = (f64::from(rw) * 0.04).max(6.0);
    let refined_scales = [0.96, 1.0, 1.04]
        .into_iter()
        .map(|factor| coarse.scale * factor)
        .filter(|scale| *scale > 0.0 && *scale <= scale_max * 1.02)
        .collect::<Vec<_>>();
    let refined = search_at(
        reference,
        version,
        &refined_scales,
        Some((coarse.x, coarse.y, window)),
        160,
    );
    Alignment {
        placement: Placement {
            x: refined.x,
            y: refined.y,
            scale: refined.scale,
        },
        score: refined.score,
    }
}

/// A point on a version, normalized to the oriented picture (0–1).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct AlignPoint {
    pub x: f64,
    pub y: f64,
}

/// Shift and scale that put two points of a version on the matching points of the original.
/// Coordinates are pixels of the oriented pictures. The model has no rotation.
pub fn placement_from_points(
    original: [(f64, f64); 2],
    version: [(f64, f64); 2],
) -> Option<Placement> {
    let original_span = distance(original[0], original[1]);
    let version_span = distance(version[0], version[1]);
    if original_span < 4.0 || version_span < 4.0 {
        return None;
    }
    let scale = original_span / version_span;
    if !scale.is_finite() || scale <= 0.0 {
        return None;
    }
    let x = ((original[0].0 - version[0].0 * scale) + (original[1].0 - version[1].0 * scale)) / 2.0;
    let y = ((original[0].1 - version[0].1 * scale) + (original[1].1 - version[1].1 * scale)) / 2.0;
    if !x.is_finite() || !y.is_finite() {
        return None;
    }
    Some(Placement { x, y, scale })
}

fn distance(a: (f64, f64), b: (f64, f64)) -> f64 {
    (a.0 - b.0).hypot(a.1 - b.1)
}

/// Stores one alignment point and, when both pairs are set, places that version.
/// `index` is 0 or 1. `x` and `y` are normalized to the oriented picture.
pub fn set_alignment_point(
    conn: &Connection,
    version_id: Uuid,
    index: u8,
    x: f64,
    y: f64,
) -> Result<()> {
    if index > 1
        || !x.is_finite()
        || !y.is_finite()
        || !(0.0..=1.0).contains(&x)
        || !(0.0..=1.0).contains(&y)
    {
        return Err(CoreError::InvalidAlignmentPoint);
    }
    let row = point_version(conn, version_id)?;
    if row.kind == "verso" {
        return Err(CoreError::VersoNotAligned);
    }
    let (column_x, column_y) = if index == 0 {
        ("align_p1_x", "align_p1_y")
    } else {
        ("align_p2_x", "align_p2_y")
    };
    conn.execute(
        &format!("UPDATE version SET {column_x} = ?2, {column_y} = ?3 WHERE id = ?1"),
        params![version_id.to_string(), x, y],
    )?;
    if row.kind == "original" {
        recompute_picture_points(conn, row.picture_id)?;
    } else {
        recompute_version_points(conn, row.picture_id, version_id)?;
    }
    tracing::debug!(%version_id, index, x, y, "alignment point stored");
    Ok(())
}

fn recompute_picture_points(conn: &Connection, picture_id: Uuid) -> Result<()> {
    let versions = point_versions(conn, picture_id)?;
    for version in versions
        .iter()
        .filter(|version| version.kind != "original" && version.kind != "verso")
    {
        recompute_version_points(conn, picture_id, version.id)?;
    }
    Ok(())
}

fn recompute_version_points(conn: &Connection, picture_id: Uuid, version_id: Uuid) -> Result<()> {
    let versions = point_versions(conn, picture_id)?;
    let Some(original) = versions.iter().find(|version| version.kind == "original") else {
        return Ok(());
    };
    let Some(version) = versions.iter().find(|version| version.id == version_id) else {
        return Err(CoreError::VersionNotFound(version_id));
    };
    if version.kind == "original" || version.kind == "verso" {
        return Ok(());
    }
    let (Some(o1), Some(o2), Some(v1), Some(v2)) = (
        original.points[0],
        original.points[1],
        version.points[0],
        version.points[1],
    ) else {
        return Ok(());
    };
    let Some(original_size) = oriented_size(original) else {
        return Ok(());
    };
    let Some(version_size) = oriented_size(version) else {
        return Ok(());
    };
    let original_px = [
        (o1.x * original_size.0, o1.y * original_size.1),
        (o2.x * original_size.0, o2.y * original_size.1),
    ];
    let version_px = [
        (v1.x * version_size.0, v1.y * version_size.1),
        (v2.x * version_size.0, v2.y * version_size.1),
    ];
    let Some(placement) = placement_from_points(original_px, version_px) else {
        return Err(CoreError::AlignmentPointsTooClose);
    };
    write_alignment(conn, version_id, placement.x, placement.y, placement.scale)?;
    tracing::debug!(
        %version_id,
        x = placement.x,
        y = placement.y,
        scale = placement.scale,
        "version aligned from points"
    );
    crate::faces::adopt_picture_faces(conn, picture_id)
}

struct PointVersion {
    id: Uuid,
    picture_id: Uuid,
    kind: String,
    width: Option<u32>,
    height: Option<u32>,
    orientation: Option<u8>,
    points: [Option<AlignPoint>; 2],
}

fn point_version(conn: &Connection, version_id: Uuid) -> Result<PointVersion> {
    conn.query_row(
        "SELECT id, picture_id, kind, width, height, orientation,
                align_p1_x, align_p1_y, align_p2_x, align_p2_y
         FROM version WHERE id = ?1",
        params![version_id.to_string()],
        point_version_from_row,
    )
    .optional()?
    .ok_or(CoreError::VersionNotFound(version_id))
}

fn point_versions(conn: &Connection, picture_id: Uuid) -> Result<Vec<PointVersion>> {
    let mut statement = conn.prepare(
        "SELECT id, picture_id, kind, width, height, orientation,
                align_p1_x, align_p1_y, align_p2_x, align_p2_y
         FROM version WHERE picture_id = ?1",
    )?;
    let rows = statement.query_map(params![picture_id.to_string()], point_version_from_row)?;
    rows.collect::<std::result::Result<Vec<_>, _>>()
        .map_err(CoreError::from)
}

fn point_version_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<PointVersion> {
    Ok(PointVersion {
        id: parse_uuid(row.get(0)?)?,
        picture_id: parse_uuid(row.get(1)?)?,
        kind: row.get(2)?,
        width: row.get(3)?,
        height: row.get(4)?,
        orientation: row
            .get::<_, Option<i64>>(5)?
            .and_then(|value| u8::try_from(value).ok()),
        points: [point_pair(row, 6)?, point_pair(row, 8)?],
    })
}

fn point_pair(row: &rusqlite::Row<'_>, index: usize) -> rusqlite::Result<Option<AlignPoint>> {
    let x: Option<f64> = row.get(index)?;
    let y: Option<f64> = row.get(index + 1)?;
    Ok(match (x, y) {
        (Some(x), Some(y)) => Some(AlignPoint { x, y }),
        _ => None,
    })
}

fn oriented_size(version: &PointVersion) -> Option<(f64, f64)> {
    let width = f64::from(version.width?);
    let height = f64::from(version.height?);
    let swap = version
        .orientation
        .is_some_and(|value| (5..=8).contains(&value));
    Some(if swap {
        (height, width)
    } else {
        (width, height)
    })
}

/// Aligns every version of a picture to the original and stores the placement.
/// Versions that already have a placement are left as they are unless `force` is set.
/// A verso is left unaligned.
pub fn align_picture(root: &Path, conn: &Connection, picture_id: Uuid, force: bool) -> Result<()> {
    let versions = version_rows(conn, picture_id)?;
    if versions.len() < 2 {
        return Ok(());
    }
    let reference_index = versions
        .iter()
        .position(|version| version.kind == "original")
        .unwrap_or(0);
    let reference = &versions[reference_index];
    tracing::info!(
        %picture_id,
        versions = versions.len(),
        reference = %reference.id,
        "version alignment started"
    );
    let reference_image = match load_gray(root, reference) {
        Ok(image) => image,
        Err(error) => {
            tracing::warn!(%error, "version alignment skipped; the reference could not be read");
            return Ok(());
        }
    };
    if force || reference.align_scale <= 0.0 {
        write_alignment(conn, reference.id, 0.0, 0.0, 1.0)?;
    }
    clear_verso_alignment(conn, picture_id)?;
    for version in versions
        .iter()
        .filter(|version| version.id != reference.id && version.kind != "verso")
    {
        if !force && version.align_scale > 0.0 {
            continue;
        }
        let image = match load_gray(root, version) {
            Ok(image) => image,
            Err(error) => {
                tracing::warn!(
                    version = %version.id,
                    %error,
                    "version alignment skipped an unreadable picture"
                );
                continue;
            }
        };
        let alignment = align_gray(&reference_image, &image);
        if !force && stored_scale(conn, version.id)? > 0.0 {
            continue;
        }
        if alignment.score < 0.2 {
            tracing::warn!(
                version = %version.id,
                score = alignment.score,
                "version alignment is uncertain"
            );
        }
        write_alignment(
            conn,
            version.id,
            alignment.placement.x,
            alignment.placement.y,
            alignment.placement.scale,
        )?;
        tracing::debug!(
            version = %version.id,
            x = alignment.placement.x,
            y = alignment.placement.y,
            scale = alignment.placement.scale,
            score = alignment.score,
            "version aligned"
        );
    }
    crate::faces::adopt_picture_faces(conn, picture_id)?;
    tracing::info!(%picture_id, "version alignment finished");
    Ok(())
}

/// Stores a placement chosen by hand. `scale` is reference pixels per version pixel.
pub fn set_alignment(
    conn: &Connection,
    version_id: Uuid,
    x: f64,
    y: f64,
    scale: f64,
) -> Result<()> {
    let kind: String = conn
        .query_row(
            "SELECT kind FROM version WHERE id = ?1",
            params![version_id.to_string()],
            |row| row.get(0),
        )
        .optional()?
        .ok_or(CoreError::VersionNotFound(version_id))?;
    if kind == "verso" {
        return Err(CoreError::VersoNotAligned);
    }
    if !x.is_finite() || !y.is_finite() || !scale.is_finite() || scale <= 0.0 {
        tracing::warn!(
            x,
            y,
            scale,
            "ignored an alignment that is not a positive scale"
        );
        return Ok(());
    }
    write_alignment(conn, version_id, x, y, scale)?;
    let picture_id: String = conn.query_row(
        "SELECT picture_id FROM version WHERE id = ?1",
        params![version_id.to_string()],
        |row| row.get(0),
    )?;
    let picture_id =
        Uuid::parse_str(&picture_id).map_err(|_| CoreError::VersionNotFound(version_id))?;
    crate::faces::adopt_picture_faces(conn, picture_id)
}

struct Hit {
    score: f32,
    scale: f64,
    x: f64,
    y: f64,
}

/// `around` is `(x, y, window)` in full reference pixels. `max_edge` of 0 uses a coarse image.
fn search_at(
    reference: &GrayImage,
    version: &GrayImage,
    scales: &[f64],
    around: Option<(f64, f64, f64)>,
    max_edge: u32,
) -> Hit {
    let (full_w, full_h) = reference.dimensions();
    let edge = if max_edge == 0 { 80 } else { max_edge };
    let coarse = downscale(reference, edge);
    let (cw, ch) = coarse.dimensions();
    let mut best = Hit {
        score: f32::NEG_INFINITY,
        scale: scales.first().copied().unwrap_or(1.0),
        x: 0.0,
        y: 0.0,
    };
    for scale in scales {
        let tw = (f64::from(version.width()) * scale * f64::from(cw) / f64::from(full_w)).round();
        let th = (f64::from(version.height()) * scale * f64::from(ch) / f64::from(full_h)).round();
        if !(8.0..=f64::from(cw)).contains(&tw) || !(8.0..=f64::from(ch)).contains(&th) {
            continue;
        }
        let template = imageops::resize(version, tw as u32, th as u32, FilterType::Triangle);
        let (xs, ys) = search_points(cw, ch, tw as u32, th as u32, around, full_w, full_h);
        for oy in ys {
            for ox in &xs {
                let score = ncc(&coarse, &template, *ox, oy);
                if score > best.score {
                    best = Hit {
                        score,
                        scale: *scale,
                        x: f64::from(*ox) * f64::from(full_w) / f64::from(cw),
                        y: f64::from(oy) * f64::from(full_h) / f64::from(ch),
                    };
                }
            }
        }
    }
    if best.score.is_finite() {
        best
    } else {
        Hit {
            score: 0.0,
            scale: scales.last().copied().unwrap_or(1.0),
            x: 0.0,
            y: 0.0,
        }
    }
}

fn search_points(
    cw: u32,
    ch: u32,
    tw: u32,
    th: u32,
    around: Option<(f64, f64, f64)>,
    full_w: u32,
    full_h: u32,
) -> (Vec<u32>, Vec<u32>) {
    let (x0, x1, y0, y1, step) = match around {
        None => (0, cw, 0, ch, (tw.min(th) / 8).max(1)),
        Some((x, y, window)) => {
            let to_x = |value: f64| (value * f64::from(cw) / f64::from(full_w)).round() as i64;
            let to_y = |value: f64| (value * f64::from(ch) / f64::from(full_h)).round() as i64;
            let span_x = to_x(window).max(2);
            let span_y = to_y(window).max(2);
            (
                (to_x(x) - span_x).clamp(0, cw as i64) as u32,
                (to_x(x) + span_x + i64::from(tw)).clamp(0, cw as i64) as u32,
                (to_y(y) - span_y).clamp(0, ch as i64) as u32,
                (to_y(y) + span_y + i64::from(th)).clamp(0, ch as i64) as u32,
                1,
            )
        }
    };
    (offsets(x0, x1, tw, step), offsets(y0, y1, th, step))
}

fn offsets(start: u32, end: u32, size: u32, step: u32) -> Vec<u32> {
    let Some(last) = end.checked_sub(size) else {
        return Vec::new();
    };
    if start > last {
        return Vec::new();
    }
    let mut values = Vec::new();
    let mut cursor = start;
    while cursor < last {
        values.push(cursor);
        cursor = cursor.saturating_add(step.max(1));
    }
    values.push(last);
    values
}

fn ncc(reference: &GrayImage, template: &GrayImage, ox: u32, oy: u32) -> f32 {
    let (tw, th) = template.dimensions();
    let mut sum_r = 0.0;
    let mut sum_t = 0.0;
    let mut sum_rr = 0.0;
    let mut sum_tt = 0.0;
    let mut sum_rt = 0.0;
    let n = f64::from(tw * th);
    for y in 0..th {
        for x in 0..tw {
            let r = f64::from(reference.get_pixel(ox + x, oy + y).0[0]);
            let t = f64::from(template.get_pixel(x, y).0[0]);
            sum_r += r;
            sum_t += t;
            sum_rr += r * r;
            sum_tt += t * t;
            sum_rt += r * t;
        }
    }
    let cov = sum_rt - sum_r * sum_t / n;
    let var_r = sum_rr - sum_r * sum_r / n;
    let var_t = sum_tt - sum_t * sum_t / n;
    if var_r < 1.0 || var_t < 1.0 {
        return 0.0;
    }
    (cov / (var_r.sqrt() * var_t.sqrt())) as f32
}

fn downscale(image: &GrayImage, max_edge: u32) -> GrayImage {
    let (width, height) = image.dimensions();
    let long = width.max(height);
    if long <= max_edge || long == 0 {
        return image.clone();
    }
    let scale = f64::from(max_edge) / f64::from(long);
    let nw = (f64::from(width) * scale).round().max(1.0) as u32;
    let nh = (f64::from(height) * scale).round().max(1.0) as u32;
    imageops::resize(image, nw, nh, FilterType::Triangle)
}

fn log_scales(min: f64, max: f64, count: usize) -> Vec<f64> {
    if count <= 1 || min <= 0.0 || max <= min {
        return vec![max];
    }
    let log_min = min.ln();
    let log_max = max.ln();
    (0..count)
        .map(|index| (log_min + (log_max - log_min) * index as f64 / (count - 1) as f64).exp())
        .collect()
}

struct VersionRow {
    id: Uuid,
    path: String,
    kind: String,
    format: String,
    orientation: Option<u8>,
    align_scale: f64,
}

fn version_rows(conn: &Connection, picture_id: Uuid) -> Result<Vec<VersionRow>> {
    let mut statement = conn.prepare(
        "SELECT id, path, kind, format, orientation, align_scale FROM version
         WHERE picture_id = ?1 ORDER BY is_primary DESC, created_at",
    )?;
    let rows = statement.query_map(params![picture_id.to_string()], |row| {
        Ok(VersionRow {
            id: parse_uuid(row.get(0)?)?,
            path: row.get(1)?,
            kind: row.get(2)?,
            format: row.get(3)?,
            orientation: row
                .get::<_, Option<i64>>(4)?
                .and_then(|value| u8::try_from(value).ok()),
            align_scale: row.get(5)?,
        })
    })?;
    rows.collect::<std::result::Result<Vec<_>, _>>()
        .map_err(CoreError::from)
}

fn load_gray(root: &Path, version: &VersionRow) -> Result<GrayImage> {
    let path = people::library_path(root, &version.path);
    let bytes = std::fs::read(&path).map_err(|error| CoreError::io(&path, error))?;
    let Some(format) = parse_format(&version.format) else {
        return Err(CoreError::io(
            &path,
            std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                "unsupported picture format",
            ),
        ));
    };
    Ok(people::oriented_image(&bytes, format, version.orientation)?.into_luma8())
}

fn stored_scale(conn: &Connection, version_id: Uuid) -> Result<f64> {
    Ok(conn.query_row(
        "SELECT align_scale FROM version WHERE id = ?1",
        params![version_id.to_string()],
        |row| row.get(0),
    )?)
}

fn clear_verso_alignment(conn: &Connection, picture_id: Uuid) -> Result<()> {
    conn.execute(
        "UPDATE version SET align_x = 0, align_y = 0, align_scale = 0
         WHERE picture_id = ?1 AND kind = 'verso'",
        params![picture_id.to_string()],
    )?;
    Ok(())
}

fn write_alignment(conn: &Connection, version_id: Uuid, x: f64, y: f64, scale: f64) -> Result<()> {
    let changed = conn.execute(
        "UPDATE version SET align_x = ?2, align_y = ?3, align_scale = ?4 WHERE id = ?1",
        params![version_id.to_string(), x, y, scale],
    )?;
    if changed == 0 {
        return Err(CoreError::VersionNotFound(version_id));
    }
    Ok(())
}

fn parse_format(text: &str) -> Option<Format> {
    Some(match text {
        "jpeg" => Format::Jpeg,
        "png" => Format::Png,
        "tiff" => Format::Tiff,
        "webp" => Format::Webp,
        _ => return None,
    })
}

fn parse_uuid(text: String) -> rusqlite::Result<Uuid> {
    Uuid::parse_str(&text).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(error))
    })
}

#[cfg(test)]
mod tests {
    use image::Luma;

    use super::*;

    fn unique(width: u32, height: u32) -> GrayImage {
        let mut image = GrayImage::new(width, height);
        for y in 0..height {
            for x in 0..width {
                let value = ((x * 37 + y * 17 + (x * y) / 11) % 251) as u8;
                image.put_pixel(x, y, Luma([value]));
            }
        }
        fill(&mut image, 8, 10, 22, 16, 250);
        fill(&mut image, 70, 36, 26, 18, 8);
        fill(&mut image, 28, 68, 18, 22, 190);
        image
    }

    fn fill(image: &mut GrayImage, x: u32, y: u32, w: u32, h: u32, value: u8) {
        let (width, height) = image.dimensions();
        for py in y..(y + h).min(height) {
            for px in x..(x + w).min(width) {
                image.put_pixel(px, py, Luma([value]));
            }
        }
    }

    fn placed(x: f64, y: f64, scale: f64, width: f64, height: f64) -> PlacedImage {
        PlacedImage {
            placement: Placement { x, y, scale },
            width,
            height,
        }
    }

    #[test]
    fn a_resized_copy_lines_up_with_no_shift() {
        let reference = unique(120, 90);
        let version = imageops::resize(&reference, 60, 45, FilterType::Triangle);
        let alignment = align_gray(&reference, &version);
        assert!(
            (alignment.placement.scale - 2.0).abs() < 0.15,
            "scale {}",
            alignment.placement.scale
        );
        assert!(
            alignment.placement.x.abs() < 4.0,
            "x {}",
            alignment.placement.x
        );
        assert!(
            alignment.placement.y.abs() < 4.0,
            "y {}",
            alignment.placement.y
        );
        assert!(alignment.score > 0.6, "score {}", alignment.score);
    }

    #[test]
    fn a_crop_is_found_inside_the_original() {
        let reference = unique(160, 120);
        let version = imageops::crop_imm(&reference, 48, 36, 64, 48).to_image();
        let alignment = align_gray(&reference, &version);
        assert!(
            (alignment.placement.scale - 1.0).abs() < 0.15,
            "scale {}",
            alignment.placement.scale
        );
        assert!(
            (alignment.placement.x - 48.0).abs() < 6.0,
            "x {}",
            alignment.placement.x
        );
        assert!(
            (alignment.placement.y - 36.0).abs() < 6.0,
            "y {}",
            alignment.placement.y
        );
    }

    #[test]
    fn a_box_on_a_crop_lands_on_the_same_spot_of_the_original() {
        let crop = placed(40.0, 20.0, 1.0, 80.0, 60.0);
        let original = placed(0.0, 0.0, 1.0, 160.0, 120.0);
        let face = [0.25, 0.5, 0.2, 0.2];
        let on_original = project_box(face, crop, original);
        assert!((on_original[0] - 60.0 / 160.0).abs() < 1e-9);
        assert!((on_original[1] - 50.0 / 120.0).abs() < 1e-9);
        let back = project_box(on_original, original, crop);
        assert!((back[0] - face[0]).abs() < 1e-9);
        assert!((back[1] - face[1]).abs() < 1e-9);
        assert!(unit_overlap([-0.5, 0.0, 1.0, 1.0]) < 0.6);
        assert!((unit_overlap([0.1, 0.1, 0.2, 0.2]) - 1.0).abs() < 1e-9);
    }

    #[test]
    fn two_points_give_the_shift_and_the_scale() {
        let placement =
            placement_from_points([(20.0, 20.0), (60.0, 20.0)], [(10.0, 40.0), (30.0, 40.0)])
                .expect("placement");
        assert!((placement.scale - 2.0).abs() < 1e-9);
        assert!(placement.x.abs() < 1e-9);
        assert!((placement.y + 60.0).abs() < 1e-9);
    }

    #[test]
    fn points_that_sit_on_top_of_each_other_are_refused() {
        assert!(
            placement_from_points([(10.0, 10.0), (11.0, 10.0)], [(0.0, 0.0), (20.0, 0.0)])
                .is_none()
        );
    }

    #[test]
    fn setting_both_pairs_stores_the_placement() {
        let conn = crate::db::open_in_memory().unwrap();
        let picture = Uuid::from_u128(1);
        let original = Uuid::from_u128(2);
        let version = Uuid::from_u128(3);
        let verso = Uuid::from_u128(4);
        insert_align_picture(&conn, picture);
        insert_align_version(&conn, original, picture, "original", 100, 100);
        insert_align_version(&conn, version, picture, "colorized", 50, 50);
        insert_align_version(&conn, verso, picture, "verso", 80, 120);

        set_alignment_point(&conn, original, 0, 0.2, 0.2).unwrap();
        set_alignment_point(&conn, original, 1, 0.6, 0.2).unwrap();
        set_alignment_point(&conn, version, 0, 0.2, 0.8).unwrap();
        set_alignment_point(&conn, version, 1, 0.6, 0.8).unwrap();

        let (x, y, scale): (f64, f64, f64) = conn
            .query_row(
                "SELECT align_x, align_y, align_scale FROM version WHERE id = ?1",
                params![version.to_string()],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert!((scale - 2.0).abs() < 1e-9);
        assert!(x.abs() < 1e-9);
        assert!((y + 60.0).abs() < 1e-9);
        assert!(matches!(
            set_alignment_point(&conn, verso, 0, 0.5, 0.5),
            Err(CoreError::VersoNotAligned)
        ));
    }

    fn insert_align_picture(conn: &Connection, picture: Uuid) {
        let event = Uuid::from_u128(99);
        conn.execute(
            "INSERT OR IGNORE INTO event (id, folder, created_at) VALUES (?1, 'day', 0)",
            params![event.to_string()],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO picture (id, event_id, imported_at) VALUES (?1, ?2, 0)",
            params![picture.to_string(), event.to_string()],
        )
        .unwrap();
    }

    fn insert_align_version(
        conn: &Connection,
        version: Uuid,
        picture: Uuid,
        kind: &str,
        width: i64,
        height: i64,
    ) {
        conn.execute(
            "INSERT INTO version (id, picture_id, path, kind, is_primary, format, image_hash,
             file_hash, file_size, width, height, align_scale, created_at)
             VALUES (?1, ?2, ?3, ?4, 0, 'jpeg', 'h', 'f', 1, ?5, ?6, 0, 0)",
            params![
                version.to_string(),
                picture.to_string(),
                version.to_string(),
                kind,
                width,
                height
            ],
        )
        .unwrap();
    }
}
