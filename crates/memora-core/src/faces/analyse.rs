//! Finds faces in one version and keeps names that were already written in the file.

use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use rusqlite::Connection;
use uuid::Uuid;

use crate::error::{CoreError, Result};
use crate::faces::{self, Engine, FoundFace, NMS_THRESHOLD};
use crate::formats::Format;
use crate::library;
use crate::metadata::{self, FaceRegion};
use crate::people::{self, PendingVersion, StoredFace};

const MAX_WORKERS: usize = 4;

const REGION_MATCH_IOU: f64 = 0.4;

const PICTURE_RETRIES: u32 = 3;

/// Detects faces, adopts file regions, and marks the version scanned.
/// Returns whether names from the file were stored and should be written back.
pub fn scan_version(root: &Path, conn: &Connection, version: &PendingVersion) -> Result<bool> {
    scan_version_with(faces::engine()?, root, conn, version)
}

fn scan_version_with(
    engine: &Engine,
    root: &Path,
    conn: &Connection,
    version: &PendingVersion,
) -> Result<bool> {
    let path = people::library_path(root, &version.path);
    let bytes = read_picture(&path)?;
    let file_faces = metadata::read(&bytes).faces;
    let Some(format) = parse_format(&version.format) else {
        crate::db::retry_busy(|| people::mark_scanned(conn, version.id))?;
        return Ok(false);
    };
    let image = match people::oriented_image(&bytes, format, version.orientation) {
        Ok(image) => image,
        Err(error) => {
            tracing::warn!(path = %path.display(), %error, "face scan skipped an unreadable picture");
            crate::db::retry_busy(|| people::mark_scanned(conn, version.id))?;
            return Ok(false);
        }
    };
    let min_score = crate::db::retry_busy(|| crate::settings::face_detect_min(conn))?;
    let found = engine.find_faces(&image, min_score)?;
    let (width, height) = (image.width() as f64, image.height() as f64);
    let adopted =
        crate::db::retry_busy(|| store_scan(conn, version, &file_faces, &found, width, height))?;
    tracing::debug!(
        path = %version.path,
        version = %version.id,
        detected = found.len(),
        file_regions = file_faces.len(),
        "version face scan finished"
    );
    Ok(adopted)
}

fn store_scan(
    conn: &Connection,
    version: &PendingVersion,
    file_faces: &[metadata::FaceRegion],
    found: &[FoundFace],
    width: f64,
    height: f64,
) -> Result<bool> {
    let tx = conn.unchecked_transaction()?;
    let mut used = vec![false; found.len()];
    let mut adopted = false;
    for region in file_faces {
        let Some(index) = nearest_detection(found, &used, region, width, height) else {
            continue;
        };
        used[index] = true;
        let face = &found[index];
        let face_id = Uuid::new_v4();
        let stored = StoredFace {
            id: face_id,
            picture_id: version.picture_id,
            version_id: version.id,
            x: f64::from(face.x) / width,
            y: f64::from(face.y) / height,
            width: f64::from(face.width) / width,
            height: f64::from(face.height) / height,
            score: Some(face.score),
            embedding: Some(face.embedding.as_slice()),
            source: "detected",
        };
        if region.person_id.is_some() {
            let person = people::person_for_region(&tx, region)?;
            people::store_confirmed_file_face(&tx, stored, person)?;
            adopted = true;
        } else {
            people::store_detected(&tx, stored)?;
        }
        crate::imported::note_matched_face(&tx, version.id, region, face_id)?;
    }
    for (face, taken) in found.iter().zip(&used) {
        if *taken {
            continue;
        }
        people::store_detected(
            &tx,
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
    people::mark_scanned(&tx, version.id)?;
    if adopted {
        propagate_confirmed(&tx, version.picture_id)?;
    }
    tx.commit()?;
    Ok(adopted)
}

/// How many pictures the face scan looks at together.
pub fn scan_workers() -> usize {
    std::thread::available_parallelism()
        .map(|count| count.get().saturating_sub(1))
        .unwrap_or(1)
        .clamp(1, MAX_WORKERS)
}

/// Scans every original that has not been looked at yet.
/// `report` receives `(processed, total)` and may be called from a worker.
pub fn scan_library(
    root: &Path,
    conn: &Connection,
    cancel: &AtomicBool,
    report: impl Fn(u32, u32) + Sync,
) -> Result<()> {
    crate::db::retry_busy(|| crate::faces::adopt_faces_onto_originals(conn))?;
    let pending = crate::db::retry_busy(|| people::pending_versions(conn))?;
    let total = u32::try_from(pending.len()).unwrap_or(u32::MAX);
    report(0, total);
    if pending.is_empty() {
        return Ok(());
    }
    let workers = scan_workers().min(pending.len());
    let database = library::database_path(root);
    let pending = Arc::new(pending);
    let next = AtomicUsize::new(0);
    let processed = AtomicUsize::new(0);
    let failure = Mutex::new(None);
    let failed = AtomicUsize::new(0);
    let started = AtomicUsize::new(0);
    std::thread::scope(|scope| {
        for _ in 0..workers {
            let pending = Arc::clone(&pending);
            let database = database.clone();
            let failure = &failure;
            let failed = &failed;
            let started = &started;
            let report = &report;
            let next = &next;
            let processed = &processed;
            scope.spawn(move || {
                let worker_conn = match crate::db::open(&database) {
                    Ok(conn) => conn,
                    Err(error) => {
                        tracing::error!(%error, "face scan worker could not open the database");
                        remember_failure(failure, error);
                        return;
                    }
                };
                let engine = match faces::fresh_engine() {
                    Ok(engine) => engine,
                    Err(error) => {
                        tracing::error!(%error, "face scan worker could not load the models");
                        remember_failure(failure, error);
                        return;
                    }
                };
                started.fetch_add(1, Ordering::Relaxed);
                while !cancel.load(Ordering::Relaxed) {
                    let index = next.fetch_add(1, Ordering::Relaxed);
                    let Some(version) = pending.get(index) else {
                        break;
                    };
                    if let Err(error) =
                        scan_one_picture(&engine, root, &worker_conn, version, cancel)
                    {
                        tracing::error!(
                            path = %version.path,
                            %error,
                            "face scan failed on a picture"
                        );
                        failed.fetch_add(1, Ordering::Relaxed);
                        remember_failure(failure, error);
                    }
                    let done = processed.fetch_add(1, Ordering::Relaxed) + 1;
                    report(u32::try_from(done).unwrap_or(total), total);
                }
            });
        }
    });
    let failed = failed.load(Ordering::Relaxed);
    let started = started.load(Ordering::Relaxed);
    if let Some(error) = failure
        .into_inner()
        .unwrap_or_else(|poison| poison.into_inner())
    {
        if started == 0 || processed.load(Ordering::Relaxed) == failed {
            return Err(error);
        }
        tracing::warn!(failed, "face scan left pictures for the next run");
    }
    Ok(())
}

fn scan_one_picture(
    engine: &Engine,
    root: &Path,
    conn: &Connection,
    version: &PendingVersion,
    cancel: &AtomicBool,
) -> Result<()> {
    let mut attempt = 0;
    loop {
        if cancel.load(Ordering::Relaxed) {
            return Ok(());
        }
        match scan_version_with(engine, root, conn, version) {
            Ok(adopted) => {
                if adopted {
                    crate::db::retry_busy(|| {
                        people::write_picture_people(root, conn, version.picture_id)
                    })?;
                }
                return Ok(());
            }
            Err(error) if attempt < PICTURE_RETRIES && retry_picture(&error) => {
                attempt += 1;
                tracing::warn!(
                    path = %version.path,
                    attempt,
                    %error,
                    "face scan picture failed, retrying"
                );
                thread::sleep(Duration::from_millis(80 * u64::from(attempt)));
            }
            Err(error) => return Err(error),
        }
    }
}

fn remember_failure(failure: &Mutex<Option<CoreError>>, error: CoreError) {
    let mut slot = failure.lock().unwrap_or_else(|poison| poison.into_inner());
    if slot.is_none() {
        *slot = Some(error);
    }
}

fn retry_picture(error: &CoreError) -> bool {
    crate::db::is_busy(error)
        || matches!(error, CoreError::Io { source, .. } if transient_io(source))
}

fn read_picture(path: &Path) -> Result<Vec<u8>> {
    let mut attempt = 0;
    loop {
        match std::fs::read(path) {
            Ok(bytes) => return Ok(bytes),
            Err(error) if attempt < PICTURE_RETRIES && transient_io(&error) => {
                attempt += 1;
                tracing::warn!(
                    path = %path.display(),
                    attempt,
                    %error,
                    "picture read failed, retrying"
                );
                thread::sleep(Duration::from_millis(80 * u64::from(attempt)));
            }
            Err(error) => return Err(CoreError::io(path, error)),
        }
    }
}

fn transient_io(error: &std::io::Error) -> bool {
    matches!(
        error.kind(),
        std::io::ErrorKind::Interrupted
            | std::io::ErrorKind::TimedOut
            | std::io::ErrorKind::WouldBlock
            | std::io::ErrorKind::PermissionDenied
    ) || matches!(error.raw_os_error(), Some(32 | 33))
}

/// Looks again for faces on this picture. Faces already stored are kept.
/// New detections that overlap one of them are skipped, so a deleted box can come back.
pub fn rescan_picture(root: &Path, conn: &Connection, picture_id: Uuid) -> Result<u32> {
    let min_score = crate::settings::face_detect_min(conn)?;
    crate::faces::adopt_picture_faces(conn, picture_id)?;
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

/// Looks again for faces on these pictures. Stored boxes are kept.
pub fn rescan_collection(
    root: &Path,
    conn: &Connection,
    picture_ids: &[Uuid],
    cancel: &AtomicBool,
    mut report: impl FnMut(u32, u32),
) -> Result<u32> {
    let min_score = crate::db::retry_busy(|| crate::settings::face_detect_min(conn))?;
    let threshold = crate::db::retry_busy(|| crate::settings::face_match_threshold(conn))?;
    let seed = crate::db::retry_busy(|| crate::settings::face_cluster_seed(conn))?;
    tracing::info!(
        pictures = picture_ids.len(),
        model_detector = "yunet-2023mar",
        model_recognizer = "sface-2021dec",
        detect_min_score = min_score,
        nms = NMS_THRESHOLD,
        match_threshold = threshold,
        cluster_seed = seed,
        "collection face rescan started"
    );
    let total = u32::try_from(picture_ids.len()).unwrap_or(u32::MAX);
    report(0, total);
    let mut added = 0u32;
    for (index, picture_id) in picture_ids.iter().enumerate() {
        if cancel.load(Ordering::Relaxed) {
            tracing::info!("collection face rescan cancelled");
            break;
        }
        match rescan_picture(root, conn, *picture_id) {
            Ok(count) => added += count,
            Err(error) => {
                tracing::error!(picture_id = %picture_id, %error, "face rescan failed on a picture");
            }
        }
        report(u32::try_from(index + 1).unwrap_or(total), total);
    }
    tracing::info!(added, "collection face rescan finished");
    Ok(added)
}

struct ScanTarget {
    pending: PendingVersion,
    scanned: bool,
}

fn scan_targets(conn: &Connection, picture_id: Uuid) -> Result<Vec<ScanTarget>> {
    let mut statement = conn.prepare(
        "SELECT id, path, format, orientation, faces_scanned FROM version
         WHERE picture_id = ?1 AND kind = 'original' AND format != 'heic'
           AND picture_id IN (SELECT id FROM picture WHERE kind != 'video')",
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

fn nearest_detection(
    found: &[FoundFace],
    used: &[bool],
    region: &FaceRegion,
    width: f64,
    height: f64,
) -> Option<usize> {
    let mut best: Option<(usize, f64)> = None;
    for (index, face) in found.iter().enumerate() {
        if used[index] {
            continue;
        }
        let distance = box_distance(
            (region.x, region.y, region.width, region.height),
            (
                f64::from(face.x) / width,
                f64::from(face.y) / height,
                f64::from(face.width) / width,
                f64::from(face.height) / height,
            ),
        );
        let Some(distance) = distance else {
            continue;
        };
        if best.is_none_or(|(_, current)| distance < current) {
            best = Some((index, distance));
        }
    }
    best.map(|(index, _)| index)
}

/// `Some` when the detected face sits inside the file box, the file box sits inside the
/// detection, or the centres are within three quarters of the larger diagonal.
pub(crate) fn box_distance(
    region: (f64, f64, f64, f64),
    face: (f64, f64, f64, f64),
) -> Option<f64> {
    let (rx, ry, rw, rh) = region;
    let (fx, fy, fw, fh) = face;
    if rw <= 0.0 || rh <= 0.0 || fw <= 0.0 || fh <= 0.0 {
        return None;
    }
    let region_center = (rx + rw / 2.0, ry + rh / 2.0);
    let face_center = (fx + fw / 2.0, fy + fh / 2.0);
    let inside = contains(rx, ry, rw, rh, face_center) || contains(fx, fy, fw, fh, region_center);
    let distance = (face_center.0 - region_center.0).hypot(face_center.1 - region_center.1);
    let reach = rw.hypot(rh).max(fw.hypot(fh)) * 0.75;
    if inside || distance <= reach {
        Some(distance)
    } else {
        None
    }
}

fn contains(x: f64, y: f64, w: f64, h: f64, point: (f64, f64)) -> bool {
    point.0 >= x && point.1 >= y && point.0 <= x + w && point.1 <= y + h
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

#[cfg(test)]
mod tests {
    use super::box_distance;

    #[test]
    fn a_tight_face_inside_a_large_box_matches() {
        let head = (0.2, 0.1, 0.4, 0.5);
        let face = (0.32, 0.22, 0.12, 0.14);
        assert!(box_distance(head, face).is_some());
    }

    #[test]
    fn a_face_far_from_the_box_does_not_match() {
        let head = (0.0, 0.0, 0.15, 0.15);
        let face = (0.7, 0.7, 0.1, 0.1);
        assert!(box_distance(head, face).is_none());
    }

    #[test]
    fn a_locked_picture_file_is_retried() {
        let locked = std::io::Error::from_raw_os_error(32);
        assert!(super::transient_io(&locked));
        let missing = std::io::Error::from(std::io::ErrorKind::NotFound);
        assert!(!super::transient_io(&missing));
    }
}
