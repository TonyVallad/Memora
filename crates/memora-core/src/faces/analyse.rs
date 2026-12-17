//! Finds faces in one version and keeps names that were already written in the file.

use std::path::Path;

use rusqlite::Connection;
use uuid::Uuid;

use crate::error::{CoreError, Result};
use crate::faces::{self, FoundFace};
use crate::formats::Format;
use crate::metadata::{self, FaceRegion};
use crate::people::{self, PendingVersion, StoredFace};

const REGION_MATCH_IOU: f64 = 0.4;

/// Detects faces, adopts file regions, and marks the version scanned.
/// Returns whether names from the file were stored and should be written back.
pub fn scan_version(root: &Path, conn: &Connection, version: &PendingVersion) -> Result<bool> {
    let path = people::library_path(root, &version.path);
    let bytes = std::fs::read(&path).map_err(|error| CoreError::io(&path, error))?;
    let file_faces = metadata::read(&bytes).faces;
    let Some(format) = parse_format(&version.format) else {
        people::mark_scanned(conn, version.id)?;
        return Ok(false);
    };
    let image = match people::oriented_image(&bytes, format, version.orientation) {
        Ok(image) => image,
        Err(error) => {
            tracing::warn!(path = %path.display(), %error, "face scan skipped an unreadable picture");
            people::mark_scanned(conn, version.id)?;
            return Ok(false);
        }
    };
    let min_score = crate::settings::face_detect_min(conn)?;
    let found = faces::engine()?.find_faces(&image, min_score)?;
    let (width, height) = (image.width() as f64, image.height() as f64);
    let mut used = vec![false; found.len()];
    let mut adopted = false;
    for region in &file_faces {
        let detection = best_detection(&found, &mut used, region, width, height);
        let (x, y, w, h, score, embedding) = match detection {
            Some(face) => (
                f64::from(face.x) / width,
                f64::from(face.y) / height,
                f64::from(face.width) / width,
                f64::from(face.height) / height,
                Some(face.score),
                Some(face.embedding),
            ),
            None => {
                let pixels = (
                    region.x * width,
                    region.y * height,
                    region.width * width,
                    region.height * height,
                );
                let embedded = faces::engine()?
                    .embed_box(
                        &image,
                        pixels.0 as f32,
                        pixels.1 as f32,
                        pixels.2 as f32,
                        pixels.3 as f32,
                    )
                    .ok();
                (
                    region.x,
                    region.y,
                    region.width,
                    region.height,
                    None,
                    embedded,
                )
            }
        };
        let person = people::person_for_region(conn, region)?;
        people::store_confirmed_file_face(
            conn,
            StoredFace {
                id: Uuid::new_v4(),
                picture_id: version.picture_id,
                version_id: version.id,
                x,
                y,
                width: w,
                height: h,
                score,
                embedding: embedding.as_ref().map(|value| value.as_slice()),
                source: "file",
            },
            person,
        )?;
        adopted = true;
    }
    for (face, taken) in found.iter().zip(&used) {
        if *taken {
            continue;
        }
        people::store_detected(
            conn,
            StoredFace {
                id: Uuid::new_v4(),
                picture_id: version.picture_id,
                version_id: version.id,
                x: f64::from(face.x) / width,
                y: f64::from(face.y) / height,
                width: f64::from(face.width) / width,
                height: f64::from(face.height) / height,
                score: Some(face.score),
                embedding: Some(face.embedding.as_slice()),
                source: "detected",
            },
        )?;
    }
    people::mark_scanned(conn, version.id)?;
    if adopted {
        propagate_confirmed(conn, version.picture_id)?;
    }
    tracing::debug!(
        version = %version.id,
        detected = found.len(),
        file_regions = file_faces.len(),
        "version face scan finished"
    );
    Ok(adopted)
}

/// Looks again for faces on this picture. Faces already stored are kept.
/// New detections that overlap one of them are skipped, so a deleted box can come back.
pub fn rescan_picture(root: &Path, conn: &Connection, picture_id: Uuid) -> Result<u32> {
    let min_score = crate::settings::face_detect_min(conn)?;
    let versions = scan_targets(conn, picture_id)?;
    tracing::info!(
        %picture_id,
        versions = versions.len(),
        model_detector = "yunet-2023mar",
        detect_min_score = min_score,
        "picture face rescan started"
    );
    let mut added = 0u32;
    for version in &versions {
        if !version.scanned {
            scan_version(root, conn, &version.pending)?;
            continue;
        }
        added += add_new_faces(root, conn, &version.pending, min_score)?;
    }
    tracing::info!(%picture_id, added, "picture face rescan finished");
    Ok(added)
}

struct ScanTarget {
    pending: PendingVersion,
    scanned: bool,
}

fn scan_targets(conn: &Connection, picture_id: Uuid) -> Result<Vec<ScanTarget>> {
    let mut statement = conn.prepare(
        "SELECT id, path, format, orientation, faces_scanned FROM version
         WHERE picture_id = ?1 AND format != 'heic'",
    )?;
    let rows = statement.query_map(params_picture(picture_id), |row| {
        Ok(ScanTarget {
            pending: PendingVersion {
                id: parse_id(row.get(0)?)?,
                picture_id,
                path: row.get(1)?,
                format: row.get(2)?,
                orientation: row
                    .get::<_, Option<i64>>(3)?
                    .and_then(|value| u8::try_from(value).ok()),
            },
            scanned: row.get::<_, i64>(4)? != 0,
        })
    })?;
    rows.collect::<std::result::Result<Vec<_>, _>>()
        .map_err(CoreError::from)
}

fn add_new_faces(
    root: &Path,
    conn: &Connection,
    version: &PendingVersion,
    min_score: f32,
) -> Result<u32> {
    let path = people::library_path(root, &version.path);
    let bytes = std::fs::read(&path).map_err(|error| CoreError::io(&path, error))?;
    let Some(format) = parse_format(&version.format) else {
        return Ok(0);
    };
    let image = match people::oriented_image(&bytes, format, version.orientation) {
        Ok(image) => image,
        Err(error) => {
            tracing::warn!(path = %path.display(), %error, "face rescan skipped an unreadable picture");
            return Ok(0);
        }
    };
    let found = faces::engine()?.find_faces(&image, min_score)?;
    let (width, height) = (image.width() as f64, image.height() as f64);
    let existing = face_boxes(conn, version.id)?;
    let mut added = 0u32;
    for face in &found {
        let box_xywh = (
            f64::from(face.x) / width,
            f64::from(face.y) / height,
            f64::from(face.width) / width,
            f64::from(face.height) / height,
        );
        if existing
            .iter()
            .any(|stored| iou(*stored, box_xywh) > REGION_MATCH_IOU)
        {
            continue;
        }
        people::store_detected(
            conn,
            StoredFace {
                id: Uuid::new_v4(),
                picture_id: version.picture_id,
                version_id: version.id,
                x: box_xywh.0,
                y: box_xywh.1,
                width: box_xywh.2,
                height: box_xywh.3,
                score: Some(face.score),
                embedding: Some(face.embedding.as_slice()),
                source: "detected",
            },
        )?;
        added += 1;
    }
    tracing::debug!(
        version = %version.id,
        detected = found.len(),
        added,
        detect_min_score = min_score,
        "version face rescan finished"
    );
    Ok(added)
}

fn face_boxes(conn: &Connection, version_id: Uuid) -> Result<Vec<(f64, f64, f64, f64)>> {
    let mut statement =
        conn.prepare("SELECT x, y, width, height FROM face WHERE version_id = ?1")?;
    let rows = statement.query_map(params_picture(version_id), |row| {
        Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
    })?;
    rows.collect::<std::result::Result<Vec<_>, _>>()
        .map_err(CoreError::from)
}

fn params_picture(id: Uuid) -> [String; 1] {
    [id.to_string()]
}

fn parse_id(text: String) -> rusqlite::Result<Uuid> {
    Uuid::parse_str(&text).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(error))
    })
}

fn best_detection<'a>(
    found: &'a [FoundFace],
    used: &mut [bool],
    region: &FaceRegion,
    width: f64,
    height: f64,
) -> Option<&'a FoundFace> {
    let mut best: Option<(usize, f64)> = None;
    for (index, face) in found.iter().enumerate() {
        if used[index] {
            continue;
        }
        let overlap = iou(
            (region.x, region.y, region.width, region.height),
            (
                f64::from(face.x) / width,
                f64::from(face.y) / height,
                f64::from(face.width) / width,
                f64::from(face.height) / height,
            ),
        );
        if overlap > REGION_MATCH_IOU && best.is_none_or(|(_, current)| overlap > current) {
            best = Some((index, overlap));
        }
    }
    best.map(|(index, _)| {
        used[index] = true;
        &found[index]
    })
}

fn propagate_confirmed(conn: &Connection, picture_id: Uuid) -> Result<()> {
    let confirmed = people::confirmed_embeddings_for_picture(conn, picture_id)?;
    if confirmed.is_empty() {
        return Ok(());
    }
    let others = people::open_embeddings_for_picture(conn, picture_id)?;
    let threshold = crate::settings::face_match_threshold(conn)?;
    for (face_id, embedding) in others {
        let Some((person, score)) = confirmed
            .iter()
            .map(|(person, known)| (*person, crate::faces::group::cosine(&embedding, known)))
            .filter(|(_, score)| *score >= threshold)
            .max_by(|a, b| a.1.partial_cmp(&b.1).unwrap_or(std::cmp::Ordering::Equal))
        else {
            continue;
        };
        conn.execute(
            "UPDATE face SET person_id = ?2, status = 'confirmed', confidence = ?3 WHERE id = ?1 AND status != 'confirmed'",
            rusqlite::params![face_id.to_string(), person.to_string(), score],
        )?;
    }
    Ok(())
}

fn iou(a: (f64, f64, f64, f64), b: (f64, f64, f64, f64)) -> f64 {
    let (ax, ay, aw, ah) = a;
    let (bx, by, bw, bh) = b;
    let right = ax + aw;
    let bottom = ay + ah;
    let other_right = bx + bw;
    let other_bottom = by + bh;
    let overlap_w = (right.min(other_right) - ax.max(bx)).max(0.0);
    let overlap_h = (bottom.min(other_bottom) - ay.max(by)).max(0.0);
    let overlap = overlap_w * overlap_h;
    let area = aw * ah + bw * bh - overlap;
    if area <= 0.0 { 0.0 } else { overlap / area }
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
