//! Thumbnails stored in `<Library>/.memora/thumbnails/<first 2 chars of id>/<id>.jpg`.

use std::io::{BufWriter, Cursor};
use std::path::{Path, PathBuf};

use image::codecs::jpeg::JpegEncoder;
use image::metadata::Orientation;
use image::{DynamicImage, ImageFormat, ImageReader};
use uuid::Uuid;

use crate::error::{CoreError, Result};
use crate::formats::Format;

pub const THUMBNAILS_DIR: &str = "thumbnails";
/// Longest side, in pixels. Large enough for high-DPI grids.
pub const THUMBNAIL_SIZE: u32 = 480;
const JPEG_QUALITY: u8 = 82;

pub fn thumbnail_path(thumbnails_dir: &Path, picture_id: Uuid) -> PathBuf {
    let id = picture_id.to_string();
    thumbnails_dir.join(&id[..2]).join(format!("{id}.jpg"))
}

pub fn decode(
    format: Format,
    bytes: &[u8],
) -> std::result::Result<DynamicImage, image::ImageError> {
    let image_format = match format {
        Format::Jpeg => ImageFormat::Jpeg,
        Format::Png => ImageFormat::Png,
        Format::Tiff => ImageFormat::Tiff,
        Format::Webp => ImageFormat::WebP,
        Format::Heic => {
            return Err(image::ImageError::Unsupported(
                image::error::UnsupportedError::from_format_and_kind(
                    image::error::ImageFormatHint::Name("HEIC".into()),
                    image::error::UnsupportedErrorKind::Format(
                        image::error::ImageFormatHint::Name("HEIC".into()),
                    ),
                ),
            ));
        }
    };
    let mut reader = ImageReader::new(Cursor::new(bytes));
    reader.set_format(image_format);
    reader.no_limits();
    reader.decode()
}

/// Shrinks the image and turns it upright according to its EXIF orientation.
pub fn make_thumbnail(image: &DynamicImage, orientation: Option<u8>) -> DynamicImage {
    let mut thumb = image.thumbnail(THUMBNAIL_SIZE, THUMBNAIL_SIZE);
    if let Some(orientation) = orientation.and_then(Orientation::from_exif) {
        thumb.apply_orientation(orientation);
    }
    thumb
}

pub fn save(thumbnail: &DynamicImage, path: &Path) -> Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| CoreError::io(parent, e))?;
    }
    let file = std::fs::File::create(path).map_err(|e| CoreError::io(path, e))?;
    let encoder = JpegEncoder::new_with_quality(BufWriter::new(file), JPEG_QUALITY);
    thumbnail
        .to_rgb8()
        .write_with_encoder(encoder)
        .map_err(|e| CoreError::io(path, std::io::Error::other(e)))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use image::{Rgb, RgbImage};

    use super::*;

    #[test]
    fn thumbnail_fits_size_and_respects_orientation() {
        let image = DynamicImage::ImageRgb8(RgbImage::from_pixel(2000, 1000, Rgb([10, 20, 30])));

        let upright = make_thumbnail(&image, Some(1));
        assert_eq!(
            (upright.width(), upright.height()),
            (THUMBNAIL_SIZE, THUMBNAIL_SIZE / 2)
        );

        let rotated = make_thumbnail(&image, Some(6));
        assert_eq!(
            (rotated.width(), rotated.height()),
            (THUMBNAIL_SIZE / 2, THUMBNAIL_SIZE)
        );
    }

    #[test]
    fn saves_and_shards_by_id() {
        let dir = tempfile::tempdir().unwrap();
        let id = Uuid::new_v4();
        let path = thumbnail_path(dir.path(), id);
        let image = DynamicImage::ImageRgb8(RgbImage::from_pixel(10, 10, Rgb([1, 2, 3])));

        save(&image, &path).unwrap();

        assert!(path.is_file());
        assert_eq!(
            path.parent().unwrap().file_name().unwrap(),
            &id.to_string()[..2]
        );
    }

    #[test]
    fn heic_is_not_decodable_yet() {
        assert!(decode(Format::Heic, b"").is_err());
    }
}
