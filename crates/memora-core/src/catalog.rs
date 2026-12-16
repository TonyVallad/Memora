//! Database access for events, pictures and their versions.

use std::collections::HashSet;

use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::Serialize;
use uuid::Uuid;

use crate::dates::{PartialDate, TimeOfDay};
use crate::error::Result;
use crate::formats::Format;
use crate::layout::EventKey;
use crate::metadata::GpsPosition;
use crate::time::now_unix;

pub struct NewPicture<'a> {
    pub id: Uuid,
    pub event_id: Uuid,
    pub date: Option<PartialDate>,
    pub time: Option<TimeOfDay>,
    pub description: Option<&'a str>,
    pub gps: Option<GpsPosition>,
    pub camera_make: Option<&'a str>,
    pub camera_model: Option<&'a str>,
    pub keywords: &'a [String],
    pub has_thumbnail: bool,
}

pub struct NewVersion<'a> {
    pub picture_id: Uuid,
    /// Relative to the library root, with `/` separators.
    pub path: &'a str,
    pub format: Format,
    pub image_hash: &'a str,
    pub file_hash: &'a str,
    pub file_size: u64,
    pub dimensions: Option<(u32, u32)>,
    pub orientation: Option<u8>,
    pub source_path: &'a str,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PictureThumb {
    pub id: Uuid,
    pub has_thumbnail: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GalleryEvent {
    pub id: Uuid,
    pub label: Option<String>,
    pub date: Option<PartialDate>,
    pub pictures: Vec<PictureThumb>,
}

/// Returns the event stored for `folder`, creating it if needed.
pub fn find_or_create_event(conn: &Connection, key: &EventKey, folder: &str) -> Result<Uuid> {
    let existing: Option<String> = conn
        .query_row(
            "SELECT id FROM event WHERE folder = ?1",
            params![folder],
            |r| r.get(0),
        )
        .optional()?;
    if let Some(id) = existing {
        return Ok(parse_uuid(&id)?);
    }

    let id = Uuid::new_v4();
    let date = key.date;
    conn.execute(
        "INSERT INTO event (id, label, date_precision, date_year, date_month, date_day, sort_key, folder, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            id.to_string(),
            key.label,
            date.map(|d| d.precision()),
            date.map(|d| d.year()),
            date.and_then(|d| d.month_value()),
            date.and_then(|d| d.day_value()),
            date.map(|d| d.sort_key(None)),
            folder,
            now_unix(),
        ],
    )?;
    tracing::debug!(%id, folder, "event created");
    Ok(id)
}

pub fn image_hash_exists(conn: &Connection, image_hash: &str) -> Result<bool> {
    let found: Option<i64> = conn
        .query_row(
            "SELECT 1 FROM version WHERE image_hash = ?1 LIMIT 1",
            params![image_hash],
            |r| r.get(0),
        )
        .optional()?;
    Ok(found.is_some())
}

pub fn image_hashes(conn: &Connection) -> Result<HashSet<String>> {
    let mut statement = conn.prepare("SELECT DISTINCT image_hash FROM version")?;
    let hashes = statement
        .query_map([], |r| r.get(0))?
        .collect::<rusqlite::Result<HashSet<String>>>()?;
    Ok(hashes)
}

/// Inserts a picture with its original version and keywords, in one transaction.
pub fn insert_picture(
    conn: &mut Connection,
    picture: &NewPicture<'_>,
    version: &NewVersion<'_>,
) -> Result<()> {
    let tx = conn.transaction()?;
    let now = now_unix();
    let date = picture.date;
    tx.execute(
        "INSERT INTO picture (id, event_id, date_precision, date_year, date_month, date_day, taken_time,
                              sort_key, description, latitude, longitude, altitude, camera_make, camera_model,
                              has_thumbnail, imported_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
        params![
            picture.id.to_string(),
            picture.event_id.to_string(),
            date.map(|d| d.precision()),
            date.map(|d| d.year()),
            date.and_then(|d| d.month_value()),
            date.and_then(|d| d.day_value()),
            picture
                .time
                .map(|t| format!("{:02}:{:02}:{:02}", t.hour, t.minute, t.second)),
            date.map(|d| d.sort_key(picture.time)),
            picture.description,
            picture.gps.map(|g| g.latitude),
            picture.gps.map(|g| g.longitude),
            picture.gps.and_then(|g| g.altitude),
            picture.camera_make,
            picture.camera_model,
            picture.has_thumbnail,
            now,
        ],
    )?;
    tx.execute(
        "INSERT INTO version (id, picture_id, path, kind, is_primary, format, image_hash, file_hash, file_size,
                              width, height, orientation, source_path, created_at)
         VALUES (?1, ?2, ?3, 'original', 1, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        params![
            Uuid::new_v4().to_string(),
            version.picture_id.to_string(),
            version.path,
            version.format.as_str(),
            version.image_hash,
            version.file_hash,
            version.file_size as i64,
            version.dimensions.map(|d| d.0),
            version.dimensions.map(|d| d.1),
            version.orientation,
            version.source_path,
            now,
        ],
    )?;
    for keyword in picture.keywords {
        tx.execute(
            "INSERT OR IGNORE INTO picture_keyword (picture_id, keyword) VALUES (?1, ?2)",
            params![picture.id.to_string(), keyword],
        )?;
    }
    tx.commit()?;
    Ok(())
}

/// All pictures grouped by event: newest events first, undated last; pictures in
/// chronological order inside each event.
pub fn gallery(conn: &Connection) -> Result<Vec<GalleryEvent>> {
    let mut stmt = conn.prepare(
        "SELECT e.id, e.label, e.date_precision, e.date_year, e.date_month, e.date_day, p.id, p.has_thumbnail
         FROM picture p JOIN event e ON e.id = p.event_id
         ORDER BY e.sort_key IS NULL, e.sort_key DESC, e.folder,
                  p.sort_key IS NULL, p.sort_key, p.imported_at, p.id",
    )?;
    let mut rows = stmt.query([])?;
    let mut events: Vec<GalleryEvent> = Vec::new();

    while let Some(row) = rows.next()? {
        let event_id = parse_uuid(&row.get::<_, String>(0)?)?;
        let picture = PictureThumb {
            id: parse_uuid(&row.get::<_, String>(6)?)?,
            has_thumbnail: row.get(7)?,
        };
        match events.last_mut() {
            Some(event) if event.id == event_id => event.pictures.push(picture),
            _ => events.push(GalleryEvent {
                id: event_id,
                label: row.get(1)?,
                date: date_from_row(row, 2)?,
                pictures: vec![picture],
            }),
        }
    }
    Ok(events)
}

/// Most recently imported pictures, newest first.
pub fn recent_pictures(conn: &Connection, limit: u32) -> Result<Vec<PictureThumb>> {
    let mut stmt = conn.prepare(
        "SELECT id, has_thumbnail FROM picture ORDER BY imported_at DESC, sort_key DESC LIMIT ?1",
    )?;
    let pictures = stmt
        .query_map(params![limit], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, bool>(1)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    pictures
        .into_iter()
        .map(|(id, has_thumbnail)| {
            Ok(PictureThumb {
                id: parse_uuid(&id)?,
                has_thumbnail,
            })
        })
        .collect()
}

pub fn picture_count(conn: &Connection) -> Result<u64> {
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM picture", [], |r| r.get(0))?;
    Ok(count as u64)
}

fn date_from_row(row: &Row<'_>, first_column: usize) -> rusqlite::Result<Option<PartialDate>> {
    let precision: Option<String> = row.get(first_column)?;
    let Some(precision) = precision else {
        return Ok(None);
    };
    let year: i32 = row.get(first_column + 1)?;
    let month: Option<u8> = row.get(first_column + 2)?;
    let day: Option<u8> = row.get(first_column + 3)?;
    Ok(PartialDate::from_parts(&precision, year, month, day))
}

fn parse_uuid(text: &str) -> rusqlite::Result<Uuid> {
    Uuid::parse_str(text).map_err(|e| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(e))
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    fn add_picture(
        conn: &mut Connection,
        event: &EventKey,
        folder: &str,
        date: Option<PartialDate>,
        hash: &str,
    ) -> Uuid {
        let event_id = find_or_create_event(conn, event, folder).unwrap();
        let id = Uuid::new_v4();
        let picture = NewPicture {
            id,
            event_id,
            date,
            time: None,
            description: None,
            gps: None,
            camera_make: None,
            camera_model: None,
            keywords: &["family".to_owned()],
            has_thumbnail: true,
        };
        let path = format!("{folder}/{hash}.jpg");
        let version = NewVersion {
            picture_id: id,
            path: &path,
            format: Format::Jpeg,
            image_hash: hash,
            file_hash: hash,
            file_size: 1,
            dimensions: Some((10, 10)),
            orientation: None,
            source_path: "src",
        };
        insert_picture(conn, &picture, &version).unwrap();
        id
    }

    #[test]
    fn events_are_reused_by_folder() {
        let conn = open_in_memory().unwrap();
        let key = EventKey {
            date: PartialDate::day(2023, 8, 3),
            label: None,
        };
        let a = find_or_create_event(&conn, &key, "2023/2023-08-03").unwrap();
        let b = find_or_create_event(&conn, &key, "2023/2023-08-03").unwrap();
        assert_eq!(a, b);
    }

    #[test]
    fn gallery_orders_newest_events_first_and_undated_last() {
        let mut conn = open_in_memory().unwrap();
        let old = EventKey {
            date: Some(PartialDate::Year { year: 1955 }),
            label: Some("Wedding".into()),
        };
        let new = EventKey {
            date: PartialDate::day(2023, 8, 3),
            label: None,
        };
        let undated = EventKey {
            date: None,
            label: None,
        };

        add_picture(&mut conn, &undated, "Undated", None, "h1");
        add_picture(&mut conn, &old, "1955/1955 Wedding", old.date, "h2");
        add_picture(&mut conn, &new, "2023/2023-08-03", new.date, "h3");
        add_picture(&mut conn, &new, "2023/2023-08-03", new.date, "h4");

        let gallery = gallery(&conn).unwrap();
        let summary: Vec<_> = gallery.iter().map(|e| (e.date, e.pictures.len())).collect();
        assert_eq!(summary, [(new.date, 2), (old.date, 1), (None, 1)]);
        assert_eq!(gallery[1].label.as_deref(), Some("Wedding"));
    }

    #[test]
    fn duplicate_detection_uses_image_hash() {
        let mut conn = open_in_memory().unwrap();
        let key = EventKey {
            date: None,
            label: None,
        };
        add_picture(&mut conn, &key, "Undated", None, "jpeg-v1:abc");
        assert!(image_hash_exists(&conn, "jpeg-v1:abc").unwrap());
        assert!(!image_hash_exists(&conn, "jpeg-v1:other").unwrap());
        assert_eq!(
            image_hashes(&conn).unwrap(),
            HashSet::from(["jpeg-v1:abc".to_owned()])
        );
        assert_eq!(picture_count(&conn).unwrap(), 1);
        assert_eq!(recent_pictures(&conn, 10).unwrap().len(), 1);
    }
}
