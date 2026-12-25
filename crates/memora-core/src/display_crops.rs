//! Square display crops for album covers and profile faces.
//!
//! Stored under `<Library>/.memora/covers` and `<Library>/.memora/profiles`.
//! These files are not pictures and are not added to the library index.

use std::path::{Path, PathBuf};

use image::imageops::FilterType;
use image::{DynamicImage, GenericImageView};
use rusqlite::{Connection, params};
use uuid::Uuid;

use crate::error::{CoreError, Result};
use crate::formats::Format;
use crate::library::MEMORA_DIR;
use crate::thumbnails::{self, thumbnail_path};

pub const COVERS_DIR: &str = "covers";
pub const PROFILES_DIR: &str = "profiles";
/// Twice the largest square card, so a high-DPI preview stays sharp.
pub const CROP_SIZE: u32 = 560;

pub fn covers_dir(library_root: &Path) -> PathBuf {
    library_root.join(MEMORA_DIR).join(COVERS_DIR)
}

pub fn profiles_dir(library_root: &Path) -> PathBuf {
    library_root.join(MEMORA_DIR).join(PROFILES_DIR)
}

pub fn crop_path(dir: &Path, id: Uuid) -> PathBuf {
    let id = id.to_string();
    dir.join(&id[..2]).join(format!("{id}.jpg"))
}

/// Writes missing or stale cover and profile crops. A crop that cannot be made is left out.
pub fn ensure(library_root: &Path, conn: &Connection) -> Result<()> {
    crate::album_cache::ensure(conn)?;
    let started = std::time::Instant::now();
    let thumbnails = library_root
        .join(MEMORA_DIR)
        .join(thumbnails::THUMBNAILS_DIR);
    let covers = ensure_covers(library_root, conn, &thumbnails)?;
    let profiles = ensure_profiles(library_root, conn, &thumbnails)?;
    tracing::debug!(
        covers,
        profiles,
        elapsed_ms = started.elapsed().as_millis() as u64,
        "display crops ready"
    );
    Ok(())
}

/// A window around `box` that is square on screen and stays inside the picture.
/// Matches the face crop drawn in the UI. `image_aspect` is width / height.
pub fn face_window(
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    image_aspect: f64,
    margin: f64,
) -> (f64, f64, f64, f64) {
    let aspect = if image_aspect > 0.0 {
        image_aspect
    } else {
        1.0
    };
    let zoom = margin.clamp(1.0, 3.0);
    let center_x = x + width / 2.0;
    let center_y = y + height / 2.0;
    let want_width = (width * zoom).max(0.001);
    let want_height = (height * zoom).max(0.001);
    let mut win_w = want_width.max(want_height / aspect);
    let mut win_h = win_w * aspect;
    if win_w > 1.0 || win_h > 1.0 {
        let scale = (1.0 / win_w).min(1.0 / win_h);
        win_w *= scale;
        win_h *= scale;
    }
    let win_x = (center_x - win_w / 2.0).clamp(0.0, 1.0 - win_w);
    let win_y = (center_y - win_h / 2.0).clamp(0.0, 1.0 - win_h);
    (win_x, win_y, win_w, win_h)
}

fn ensure_covers(library_root: &Path, conn: &Connection, thumbnails: &Path) -> Result<u32> {
    let dir = covers_dir(library_root);
    let mut statement = conn.prepare("SELECT id, shown_cover_id, cover_crop_key FROM album")?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, Option<String>>(1)?,
                row.get::<_, Option<String>>(2)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut written = 0;
    for (album_id, cover_id, stored_key) in rows {
        let album = parse_id(&album_id)?;
        let path = crop_path(&dir, album);
        let Some(cover_id) = cover_id else {
            let _ = std::fs::remove_file(&path);
            if stored_key.is_some() {
                conn.execute(
                    "UPDATE album SET cover_crop_key = NULL WHERE id = ?1",
                    params![album_id],
                )?;
            }
            continue;
        };
        let picture = parse_id(&cover_id)?;
        let thumb = thumbnail_path(thumbnails, picture);
        let key = crop_key(&cover_id, &thumb);
        if stored_key.as_deref() == Some(key.as_str()) && path.is_file() {
            continue;
        }
        match write_cover_crop(&thumb, &path) {
            Ok(()) => {
                conn.execute(
                    "UPDATE album SET cover_crop_key = ?2 WHERE id = ?1",
                    params![album_id, key],
                )?;
                written += 1;
            }
            Err(error) => {
                tracing::warn!(album = %album, error = %error, "album cover crop skipped");
            }
        }
    }
    Ok(written)
}

fn ensure_profiles(library_root: &Path, conn: &Connection, thumbnails: &Path) -> Result<u32> {
    let dir = profiles_dir(library_root);
    let margin = f64::from(crate::settings::face_crop_margin(conn)?);
    let people = crate::people::profile_avatars(conn)?;
    let mut written = 0;
    for (person_id, avatar) in people {
        let path = crop_path(&dir, person_id);
        let stored: Option<String> = conn.query_row(
            "SELECT profile_crop_key FROM person WHERE id = ?1",
            params![person_id.to_string()],
            |row| row.get(0),
        )?;
        let Some(avatar) = avatar else {
            let _ = std::fs::remove_file(&path);
            if stored.is_some() {
                conn.execute(
                    "UPDATE person SET profile_crop_key = NULL WHERE id = ?1",
                    params![person_id.to_string()],
                )?;
            }
            continue;
        };
        let thumb = thumbnail_path(thumbnails, avatar.crop_thumb_id);
        let key = format!(
            "{}:{}:{margin:.2}:{}",
            avatar.id,
            avatar.crop_thumb_id,
            file_stamp(&thumb).unwrap_or(0)
        );
        if stored.as_deref() == Some(key.as_str()) && path.is_file() {
            continue;
        }
        match write_profile_crop(&thumb, &path, &avatar, margin) {
            Ok(()) => {
                conn.execute(
                    "UPDATE person SET profile_crop_key = ?2 WHERE id = ?1",
                    params![person_id.to_string(), key],
                )?;
                written += 1;
            }
            Err(error) => {
                tracing::warn!(person = %person_id, error = %error, "profile crop skipped");
            }
        }
    }
    Ok(written)
}

fn write_cover_crop(thumb: &Path, dest: &Path) -> Result<()> {
    let image = load_thumb(thumb)?;
    let square = square_cover(&image);
    thumbnails::save(&square, dest)
}

fn write_profile_crop(
    thumb: &Path,
    dest: &Path,
    avatar: &crate::people::FaceBox,
    margin: f64,
) -> Result<()> {
    let image = load_thumb(thumb)?;
    let aspect = f64::from(image.width()) / f64::from(image.height().max(1));
    let (x, y, width, height) = face_window(
        avatar.crop_x,
        avatar.crop_y,
        avatar.crop_width,
        avatar.crop_height,
        aspect,
        margin,
    );
    let cropped = crop_window(&image, x, y, width, height);
    let square = cropped.resize_exact(CROP_SIZE, CROP_SIZE, FilterType::Triangle);
    thumbnails::save(&square, dest)
}

fn square_cover(image: &DynamicImage) -> DynamicImage {
    let (width, height) = image.dimensions();
    let side = width.min(height).max(1);
    let x = (width - side) / 2;
    let y = (height - side) / 2;
    image
        .crop_imm(x, y, side, side)
        .resize_exact(CROP_SIZE, CROP_SIZE, FilterType::Triangle)
}

fn crop_window(image: &DynamicImage, x: f64, y: f64, width: f64, height: f64) -> DynamicImage {
    let img_w = image.width().max(1);
    let img_h = image.height().max(1);
    let left = ((x * f64::from(img_w)).round() as u32).min(img_w - 1);
    let top = ((y * f64::from(img_h)).round() as u32).min(img_h - 1);
    let crop_w = ((width * f64::from(img_w)).round() as u32)
        .max(1)
        .min(img_w - left);
    let crop_h = ((height * f64::from(img_h)).round() as u32)
        .max(1)
        .min(img_h - top);
    image.crop_imm(left, top, crop_w, crop_h)
}

fn load_thumb(path: &Path) -> Result<DynamicImage> {
    let bytes = std::fs::read(path).map_err(|error| CoreError::io(path, error))?;
    thumbnails::decode(Format::Jpeg, &bytes)
        .map_err(|error| CoreError::io(path, std::io::Error::other(error.to_string())))
}

fn crop_key(picture_id: &str, thumb: &Path) -> String {
    format!("{picture_id}:{}", file_stamp(thumb).unwrap_or(0))
}

fn file_stamp(path: &Path) -> Option<u64> {
    let modified = std::fs::metadata(path).ok()?.modified().ok()?;
    modified
        .duration_since(std::time::UNIX_EPOCH)
        .ok()
        .map(|duration| duration.as_millis() as u64)
}

fn parse_id(text: &str) -> Result<Uuid> {
    Uuid::parse_str(text).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(error))
            .into()
    })
}

#[cfg(test)]
mod tests {
    use image::{Rgb, RgbImage};

    use super::*;
    use crate::catalog::{self, NewPicture, NewVersion};
    use crate::dates::PartialDate;
    use crate::db::open_in_memory;
    use crate::formats::Format;
    use crate::layout::EventKey;
    use crate::metadata::PlaceName;
    use crate::organize::{create_album, set_album_pictures};

    #[test]
    fn face_window_stays_square_and_inside_the_picture() {
        let (x, y, width, height) = face_window(0.4, 0.4, 0.2, 0.2, 1.0, 1.6);
        assert!((width - height).abs() < 1e-9);
        assert!(x >= 0.0 && y >= 0.0 && x + width <= 1.0 + 1e-9 && y + height <= 1.0 + 1e-9);
    }

    #[test]
    fn cover_crop_is_stored_outside_the_picture_library() {
        let library = tempfile::tempdir().unwrap();
        let mut conn = open_in_memory().unwrap();
        let picture = add_picture(&mut conn);
        let album = create_album(&conn, "Family").unwrap();
        set_album_pictures(library.path(), &conn, album.id, &[picture]).unwrap();
        crate::album_cache::refresh(&conn).unwrap();

        let thumbnails = library
            .path()
            .join(MEMORA_DIR)
            .join(thumbnails::THUMBNAILS_DIR);
        let thumb = thumbnail_path(&thumbnails, picture);
        let image = DynamicImage::ImageRgb8(RgbImage::from_pixel(40, 20, Rgb([10, 20, 30])));
        thumbnails::save(&image, &thumb).unwrap();

        ensure(library.path(), &conn).unwrap();

        let crop = crop_path(&covers_dir(library.path()), album.id);
        assert!(crop.is_file());
        assert!(!crop.starts_with(library.path().join("2018")));
        let pictures: i64 = conn
            .query_row("SELECT COUNT(*) FROM picture", [], |row| row.get(0))
            .unwrap();
        assert_eq!(pictures, 1);
        let saved = image::open(&crop).unwrap();
        assert_eq!((saved.width(), saved.height()), (CROP_SIZE, CROP_SIZE));
    }

    fn add_picture(conn: &mut Connection) -> Uuid {
        let key = EventKey {
            date: PartialDate::day(2018, 6, 1),
            label: Some("Trip".into()),
        };
        let event_id = catalog::find_or_create_event(conn, &key, "2018/Trip").unwrap();
        let picture = Uuid::new_v4();
        catalog::insert_picture(
            conn,
            &NewPicture {
                id: picture,
                event_id,
                date: PartialDate::day(2018, 6, 1),
                time: None,
                description: None,
                gps: None,
                place: &PlaceName::default(),
                camera_make: None,
                camera_model: None,
                keywords: &[],
                has_thumbnail: true,
            },
            &NewVersion {
                picture_id: picture,
                path: "2018/pic.jpg",
                format: Format::Jpeg,
                image_hash: "pic",
                file_hash: "pic",
                file_size: 1,
                dimensions: None,
                orientation: None,
                source_path: None,
                file_modified: Some(1),
                kind: "original",
                tool: None,
                notes: None,
                perceptual_hash: None,
            },
        )
        .unwrap();
        picture
    }
}
