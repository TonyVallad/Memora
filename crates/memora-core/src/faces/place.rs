//! Face boxes are stored on the original. Other versions show them through alignment.

use rusqlite::{Connection, params};
use uuid::Uuid;

use crate::align::{self, PlacedImage, Placement};
use crate::catalog::{self, VersionInfo};
use crate::error::{CoreError, Result};

const MERGE_IOU: f64 = 0.45;

/// Thumbnail and box used when a face is cropped from the gallery thumbnail.
#[derive(Debug, Clone, PartialEq)]
pub struct FaceCrop {
    pub thumb_id: Uuid,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// Moves stored boxes onto the original, drops verso faces, and restores a non-verso favorite.
pub fn adopt_faces_onto_originals(conn: &Connection) -> Result<()> {
    let mut statement = conn.prepare("SELECT DISTINCT picture_id FROM face")?;
    let pictures = statement
        .query_map([], |row| parse_id(row.get(0)?))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for picture_id in pictures {
        adopt_picture_faces(conn, picture_id)?;
    }
    conn.execute(
        "UPDATE version SET faces_scanned = 1 WHERE kind != 'original'",
        [],
    )?;
    restore_verso_favorites(conn)?;
    Ok(())
}

/// Moves this picture's boxes onto the original when the source version is aligned.
pub fn adopt_picture_faces(conn: &Connection, picture_id: Uuid) -> Result<()> {
    let versions = catalog::versions(conn, picture_id)?;
    let Some(original) = original_version(&versions) else {
        return Ok(());
    };
    let faces = stored_faces(conn, picture_id)?;
    for face in faces {
        let Some(source) = versions
            .iter()
            .find(|version| version.id == face.version_id)
        else {
            continue;
        };
        if source.kind == "verso" {
            conn.execute(
                "DELETE FROM face WHERE id = ?1",
                params![face.id.to_string()],
            )?;
            continue;
        }
        if source.id == original.id {
            continue;
        }
        let Some(projected) = project_between(&face.box_xywh(), source, original) else {
            continue;
        };
        if let Some(existing) = overlapping_face(conn, original.id, projected, face.id)? {
            merge_into(conn, existing, &face)?;
            conn.execute(
                "DELETE FROM face WHERE id = ?1",
                params![face.id.to_string()],
            )?;
            continue;
        }
        conn.execute(
            "UPDATE face SET version_id = ?2, x = ?3, y = ?4, width = ?5, height = ?6 WHERE id = ?1",
            params![
                face.id.to_string(),
                original.id.to_string(),
                projected[0],
                projected[1],
                projected[2],
                projected[3]
            ],
        )?;
    }
    Ok(())
}

/// Box drawn on `version_id`, expressed on the original.
pub fn original_box(
    conn: &Connection,
    version_id: Uuid,
    box_xywh: [f64; 4],
) -> Result<(Uuid, Uuid, [f64; 4])> {
    let (picture_id, version) = catalog::find_version(conn, version_id)?;
    if version.kind == "verso" {
        return Err(CoreError::InvalidFaceBox);
    }
    let versions = catalog::versions(conn, picture_id)?;
    let original = original_version(&versions).ok_or(CoreError::VersionNotFound(version_id))?;
    if version.id == original.id {
        return Ok((picture_id, original.id, box_xywh));
    }
    let projected =
        project_between(&box_xywh, &version, original).ok_or(CoreError::VersionNotAligned)?;
    if align::unit_overlap(projected) < 0.35 {
        return Err(CoreError::InvalidFaceBox);
    }
    Ok((picture_id, original.id, projected))
}

/// Projects a stored box onto the favorite thumbnail, or the original when the favorite is not aligned.
pub fn crop_box(
    conn: &Connection,
    picture_id: Uuid,
    version_id: Uuid,
    box_xywh: [f64; 4],
) -> Result<FaceCrop> {
    let versions = catalog::versions(conn, picture_id)?;
    let Some(original) = original_version(&versions) else {
        return Ok(FaceCrop {
            thumb_id: picture_id,
            x: box_xywh[0],
            y: box_xywh[1],
            width: box_xywh[2],
            height: box_xywh[3],
        });
    };
    let source = versions
        .iter()
        .find(|version| version.id == version_id)
        .unwrap_or(original);
    let on_original = if source.id == original.id {
        box_xywh
    } else {
        project_between(&box_xywh, source, original).unwrap_or(box_xywh)
    };
    let favorite = versions
        .iter()
        .find(|version| version.is_primary && version.kind != "verso")
        .unwrap_or(original);
    if favorite.id == original.id {
        return Ok(crop(picture_id, on_original));
    }
    let Some(projected) = project_between(&on_original, original, favorite) else {
        return Ok(crop(original.id, on_original));
    };
    if align::unit_overlap(projected) < 0.35 {
        return Ok(crop(original.id, on_original));
    }
    Ok(crop(picture_id, projected))
}

fn crop(thumb_id: Uuid, box_xywh: [f64; 4]) -> FaceCrop {
    FaceCrop {
        thumb_id,
        x: box_xywh[0],
        y: box_xywh[1],
        width: box_xywh[2],
        height: box_xywh[3],
    }
}

fn original_version(versions: &[VersionInfo]) -> Option<&VersionInfo> {
    versions
        .iter()
        .find(|version| version.kind == "original")
        .or_else(|| versions.first())
}

fn project_between(
    box_xywh: &[f64; 4],
    source: &VersionInfo,
    target: &VersionInfo,
) -> Option<[f64; 4]> {
    let source_image = placed(source)?;
    let target_image = placed(target)?;
    Some(align::project_box(*box_xywh, source_image, target_image))
}

fn placed(version: &VersionInfo) -> Option<PlacedImage> {
    let (width, height) = oriented_size(version)?;
    let placement = if version.kind == "original" {
        Placement::IDENTITY
    } else if version.align_scale > 0.0 {
        Placement {
            x: version.align_x,
            y: version.align_y,
            scale: version.align_scale,
        }
    } else {
        return None;
    };
    Some(PlacedImage {
        placement,
        width,
        height,
    })
}

fn oriented_size(version: &VersionInfo) -> Option<(f64, f64)> {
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

struct StoredFace {
    id: Uuid,
    version_id: Uuid,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    person_id: Option<String>,
    status: String,
    confidence: Option<f64>,
}

impl StoredFace {
    fn box_xywh(&self) -> [f64; 4] {
        [self.x, self.y, self.width, self.height]
    }
}

fn stored_faces(conn: &Connection, picture_id: Uuid) -> Result<Vec<StoredFace>> {
    let mut statement = conn.prepare(
        "SELECT id, version_id, x, y, width, height, person_id, status, confidence
         FROM face WHERE picture_id = ?1",
    )?;
    let rows = statement.query_map(params![picture_id.to_string()], |row| {
        Ok(StoredFace {
            id: parse_id(row.get(0)?)?,
            version_id: parse_id(row.get(1)?)?,
            x: row.get(2)?,
            y: row.get(3)?,
            width: row.get(4)?,
            height: row.get(5)?,
            person_id: row.get(6)?,
            status: row.get(7)?,
            confidence: row.get(8)?,
        })
    })?;
    rows.collect::<rusqlite::Result<Vec<_>>>()
        .map_err(CoreError::from)
}

fn overlapping_face(
    conn: &Connection,
    original_id: Uuid,
    projected: [f64; 4],
    skip: Uuid,
) -> Result<Option<Uuid>> {
    let mut statement =
        conn.prepare("SELECT id, x, y, width, height FROM face WHERE version_id = ?1")?;
    let rows = statement.query_map(params![original_id.to_string()], |row| {
        Ok((
            parse_id(row.get(0)?)?,
            [row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?],
        ))
    })?;
    for row in rows {
        let (id, stored) = row?;
        if id != skip && iou(stored, projected) > MERGE_IOU {
            return Ok(Some(id));
        }
    }
    Ok(None)
}

fn merge_into(conn: &Connection, kept: Uuid, incoming: &StoredFace) -> Result<()> {
    let status: String = conn.query_row(
        "SELECT status FROM face WHERE id = ?1",
        params![kept.to_string()],
        |row| row.get(0),
    )?;
    if incoming.status == "confirmed" && status != "confirmed" {
        conn.execute(
            "UPDATE face SET person_id = ?2, status = 'confirmed', confidence = ?3 WHERE id = ?1",
            params![kept.to_string(), incoming.person_id, incoming.confidence],
        )?;
    }
    Ok(())
}

fn restore_verso_favorites(conn: &Connection) -> Result<()> {
    conn.execute(
        "UPDATE version SET is_primary = 0 WHERE kind = 'verso' AND is_primary = 1",
        [],
    )?;
    conn.execute(
        "UPDATE version SET is_primary = 1
         WHERE kind = 'original'
           AND picture_id IN (
             SELECT picture_id FROM version GROUP BY picture_id HAVING SUM(is_primary) = 0
           )",
        [],
    )?;
    Ok(())
}

fn iou(a: [f64; 4], b: [f64; 4]) -> f64 {
    let overlap_w = (a[0] + a[2]).min(b[0] + b[2]) - a[0].max(b[0]);
    let overlap_h = (a[1] + a[3]).min(b[1] + b[3]) - a[1].max(b[1]);
    let overlap = overlap_w.max(0.0) * overlap_h.max(0.0);
    let area = a[2] * a[3] + b[2] * b[3] - overlap;
    if area <= 0.0 { 0.0 } else { overlap / area }
}

fn parse_id(text: String) -> rusqlite::Result<Uuid> {
    Uuid::parse_str(&text).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(error))
    })
}

#[cfg(test)]
mod tests {
    use rusqlite::params;

    use super::*;
    use crate::db::open_in_memory;

    fn id(n: u128) -> Uuid {
        Uuid::from_u128(n)
    }

    fn insert_picture(conn: &Connection, picture: Uuid) {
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

    fn insert_version(
        conn: &Connection,
        version: Uuid,
        picture: Uuid,
        kind: &str,
        primary: bool,
        scale: f64,
    ) {
        conn.execute(
            "INSERT INTO version (id, picture_id, path, kind, is_primary, format, image_hash,
             file_hash, file_size, width, height, align_scale, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, 'jpeg', 'h', 'f', 1, 100, 100, ?6, 0)",
            params![
                version.to_string(),
                picture.to_string(),
                version.to_string(),
                kind,
                primary as i64,
                scale
            ],
        )
        .unwrap();
    }

    fn insert_face(conn: &Connection, face: Uuid, picture: Uuid, version: Uuid, x: f64) {
        conn.execute(
            "INSERT INTO face (id, picture_id, version_id, x, y, width, height, status, source, created_at)
             VALUES (?1, ?2, ?3, ?4, 0.2, 0.2, 0.2, 'confirmed', 'detected', 0)",
            params![face.to_string(), picture.to_string(), version.to_string(), x],
        )
        .unwrap();
    }

    #[test]
    fn a_face_on_an_aligned_version_moves_to_the_original() {
        let conn = open_in_memory().unwrap();
        let picture = id(1);
        insert_picture(&conn, picture);
        insert_version(&conn, id(2), picture, "original", false, 1.0);
        insert_version(&conn, id(3), picture, "colorized", true, 1.0);
        insert_face(&conn, id(4), picture, id(3), 0.1);

        adopt_picture_faces(&conn, picture).unwrap();

        let version: String = conn
            .query_row(
                "SELECT version_id FROM face WHERE id = ?1",
                params![id(4).to_string()],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(version, id(2).to_string());
        let crop = crop_box(&conn, picture, id(2), [0.1, 0.2, 0.2, 0.2]).unwrap();
        assert_eq!(crop.thumb_id, picture);
        assert!((crop.x - 0.1).abs() < 1e-6);
    }

    #[test]
    fn a_verso_face_is_removed() {
        let conn = open_in_memory().unwrap();
        let picture = id(1);
        insert_picture(&conn, picture);
        insert_version(&conn, id(2), picture, "original", true, 1.0);
        insert_version(&conn, id(3), picture, "verso", false, 1.0);
        insert_face(&conn, id(4), picture, id(3), 0.1);

        adopt_picture_faces(&conn, picture).unwrap();

        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM face", [], |row| row.get(0))
            .unwrap();
        assert_eq!(count, 0);
    }

    #[test]
    fn an_unaligned_favorite_crops_the_original() {
        let conn = open_in_memory().unwrap();
        let picture = id(1);
        insert_picture(&conn, picture);
        insert_version(&conn, id(2), picture, "original", false, 1.0);
        insert_version(&conn, id(3), picture, "colorized", true, 0.0);
        let crop = crop_box(&conn, picture, id(2), [0.1, 0.2, 0.2, 0.2]).unwrap();
        assert_eq!(crop.thumb_id, id(2));
    }
}
