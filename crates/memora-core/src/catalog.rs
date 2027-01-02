//! Database access for events, pictures and their versions.

use std::collections::HashSet;

use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::Serialize;
use uuid::Uuid;

use crate::dates::{PartialDate, TimeOfDay};
use crate::error::{CoreError, Result};
use crate::formats::Format;
use crate::layout::EventKey;
use crate::metadata::{GpsPosition, PlaceName, WritableMetadata};
use crate::time::now_unix;

pub struct NewPicture<'a> {
    pub id: Uuid,
    pub event_id: Uuid,
    pub date: Option<PartialDate>,
    pub time: Option<TimeOfDay>,
    pub description: Option<&'a str>,
    pub gps: Option<GpsPosition>,
    pub place: &'a PlaceName,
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
    pub source_path: Option<&'a str>,
    /// See [`crate::metadata::file_stamp`].
    pub file_modified: Option<i64>,
    pub kind: &'a str,
    pub tool: Option<&'a str>,
    pub notes: Option<&'a str>,
    /// 16 hex digits, see [`crate::perceptual`].
    pub perceptual_hash: Option<&'a str>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PictureThumb {
    pub id: Uuid,
    pub has_thumbnail: bool,
    /// Primary version size, so a gallery can keep a fixed height and the real width.
    pub width: Option<u32>,
    pub height: Option<u32>,
    /// Favorite (primary) version id — gallery thumbs can load this file.
    pub primary_version_id: Option<Uuid>,
    /// Original version id — used when the gallery is set to show originals.
    pub original_version_id: Option<Uuid>,
    pub video: bool,
    pub file_name: Option<String>,
}

/// Joins the picture's event as `named` when somebody named it. Only a named event lends its
/// date to a picture without one: unnamed events are folder buckets that keep the date first
/// guessed at import, even after the picture date is removed.
pub(crate) const NAMED_EVENT_JOIN: &str =
    "LEFT JOIN event named ON named.id = p.event_id AND named.label <> ''";

/// Loads a picture thumb with primary/original version ids for gallery display.
pub fn picture_thumb(conn: &Connection, id: Uuid) -> Result<Option<PictureThumb>> {
    conn.query_row(
        "SELECT p.has_thumbnail,
                (SELECT width FROM version WHERE picture_id = p.id AND is_primary = 1 LIMIT 1),
                (SELECT height FROM version WHERE picture_id = p.id AND is_primary = 1 LIMIT 1),
                (SELECT id FROM version WHERE picture_id = p.id AND is_primary = 1 LIMIT 1),
                (SELECT id FROM version WHERE picture_id = p.id AND kind = 'original' LIMIT 1),
                p.kind,
                (SELECT path FROM version WHERE picture_id = p.id AND kind = 'original' LIMIT 1)
         FROM picture p WHERE p.id = ?1",
        params![id.to_string()],
        |row| {
            Ok(PictureThumb {
                id,
                has_thumbnail: row.get::<_, i64>(0)? != 0,
                width: positive_u32(row.get(1)?),
                height: positive_u32(row.get(2)?),
                primary_version_id: row
                    .get::<_, Option<String>>(3)?
                    .as_deref()
                    .map(parse_uuid)
                    .transpose()?,
                original_version_id: row
                    .get::<_, Option<String>>(4)?
                    .as_deref()
                    .map(parse_uuid)
                    .transpose()?,
                video: row.get::<_, String>(5)? == "video",
                file_name: file_name_of(row.get::<_, Option<String>>(6)?),
            })
        },
    )
    .optional()?
    .map(Ok)
    .transpose()
}

fn file_name_of(path: Option<String>) -> Option<String> {
    let path = path?;
    let relative = crate::video::relative_path(&path).unwrap_or(&path);
    relative
        .rsplit('/')
        .next()
        .filter(|name| !name.is_empty())
        .map(str::to_owned)
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GalleryEvent {
    pub id: Uuid,
    pub label: Option<String>,
    pub description: Option<String>,
    /// The picture chosen as the cover. Empty means the latest picture is used.
    pub cover_picture_id: Option<Uuid>,
    pub date: Option<PartialDate>,
    pub end: Option<PartialDate>,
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

/// Where the library already keeps an image.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryCopy {
    pub picture: PictureThumb,
    /// Path inside the picture or video library.
    pub path: String,
    /// Home album names from the root album down. Empty when the picture has no album.
    pub albums: Vec<String>,
}

/// The oldest library file with this image hash.
pub fn library_copy(conn: &Connection, image_hash: &str) -> Result<Option<LibraryCopy>> {
    let found: Option<(String, String)> = conn
        .query_row(
            "SELECT picture_id, path FROM version
              WHERE image_hash = ?1 ORDER BY created_at, id LIMIT 1",
            params![image_hash],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;
    let Some((picture_id, path)) = found else {
        return Ok(None);
    };
    let picture_id = parse_uuid(&picture_id)?;
    let picture = picture_thumb(conn, picture_id)?.ok_or(CoreError::PictureNotFound(picture_id))?;
    Ok(Some(LibraryCopy {
        picture,
        path: crate::video::relative_path(&path)
            .unwrap_or(&path)
            .to_owned(),
        albums: home_album_names(conn, picture_id)?,
    }))
}

fn home_album_names(conn: &Connection, picture_id: Uuid) -> Result<Vec<String>> {
    let mut statement = conn.prepare(
        "WITH RECURSIVE chain(id, name, parent_id, depth) AS (
             SELECT a.id, a.name, a.parent_id, 0
               FROM picture p JOIN album a ON a.id = p.album_id
              WHERE p.id = ?1
             UNION ALL
             SELECT a.id, a.name, a.parent_id, chain.depth + 1
               FROM album a JOIN chain ON a.id = chain.parent_id
              WHERE chain.depth < 64
         )
         SELECT name FROM chain ORDER BY depth DESC",
    )?;
    let names = statement
        .query_map(params![picture_id.to_string()], |row| row.get(0))?
        .collect::<rusqlite::Result<Vec<String>>>()?;
    Ok(names)
}

pub fn image_hashes(conn: &Connection) -> Result<HashSet<String>> {
    let mut statement = conn.prepare("SELECT DISTINCT image_hash FROM version")?;
    let hashes = statement
        .query_map([], |r| r.get(0))?
        .collect::<rusqlite::Result<HashSet<String>>>()?;
    Ok(hashes)
}

/// Inserts a picture row and its keywords, without a version (used when splitting one off).
pub fn insert_picture_row(conn: &Connection, picture: &NewPicture<'_>) -> Result<()> {
    let now = now_unix();
    let date = picture.date;
    conn.execute(
        "INSERT INTO picture (id, event_id, date_precision, date_year, date_month, date_day, taken_time,
                              sort_key, description, latitude, longitude, altitude, camera_make, camera_model,
                              has_thumbnail, imported_at, place_location, place_city, place_region, place_country)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20)",
        params![
            picture.id.to_string(),
            picture.event_id.to_string(),
            date.map(|d| d.precision()),
            date.map(|d| d.year()),
            date.and_then(|d| d.month_value()),
            date.and_then(|d| d.day_value()),
            picture.time.map(time_text),
            date.map(|d| d.sort_key(picture.time)),
            picture.description,
            picture.gps.map(|g| g.latitude),
            picture.gps.map(|g| g.longitude),
            picture.gps.and_then(|g| g.altitude),
            picture.camera_make,
            picture.camera_model,
            picture.has_thumbnail,
            now,
            picture.place.location,
            picture.place.city,
            picture.place.region,
            picture.place.country,
        ],
    )?;
    for keyword in picture.keywords {
        conn.execute(
            "INSERT OR IGNORE INTO picture_keyword (picture_id, keyword) VALUES (?1, ?2)",
            params![picture.id.to_string(), keyword],
        )?;
    }
    Ok(())
}

/// File record for a video. The path is stored with the `video:` prefix.
pub struct NewVideo<'a> {
    pub path: &'a str,
    pub format: &'a str,
    pub image_hash: &'a str,
    pub file_hash: &'a str,
    pub file_size: u64,
    pub source_path: Option<&'a str>,
    pub file_modified: Option<i64>,
}

/// Inserts a video and its file record. The stored path is relative to the video library.
pub fn insert_video(
    conn: &mut Connection,
    picture: &NewPicture<'_>,
    video: &NewVideo<'_>,
) -> Result<()> {
    let tx = conn.transaction()?;
    let now = now_unix();
    let date = picture.date;
    tx.execute(
        "INSERT INTO picture (id, event_id, date_precision, date_year, date_month, date_day, taken_time,
                              sort_key, description, latitude, longitude, altitude, camera_make, camera_model,
                              has_thumbnail, imported_at, place_location, place_city, place_region, place_country,
                              kind)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, 'video')",
        params![
            picture.id.to_string(),
            picture.event_id.to_string(),
            date.map(|d| d.precision()),
            date.map(|d| d.year()),
            date.and_then(|d| d.month_value()),
            date.and_then(|d| d.day_value()),
            picture.time.map(time_text),
            date.map(|d| d.sort_key(picture.time)),
            picture.description,
            picture.gps.map(|g| g.latitude),
            picture.gps.map(|g| g.longitude),
            picture.gps.and_then(|g| g.altitude),
            picture.camera_make,
            picture.camera_model,
            picture.has_thumbnail,
            now,
            picture.place.location,
            picture.place.city,
            picture.place.region,
            picture.place.country,
        ],
    )?;
    tx.execute(
        "INSERT INTO version (id, picture_id, path, kind, is_primary, format, image_hash, file_hash, file_size,
                              width, height, orientation, source_path, created_at, file_modified, faces_scanned)
         VALUES (?1, ?2, ?3, 'original', 1, ?4, ?5, ?6, ?7, NULL, NULL, NULL, ?8, ?9, ?10, 1)",
        params![
            Uuid::new_v4().to_string(),
            picture.id.to_string(),
            video.path,
            video.format,
            video.image_hash,
            video.file_hash,
            video.file_size as i64,
            video.source_path,
            now,
            video.file_modified,
        ],
    )?;
    tx.commit()?;
    Ok(())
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
                              has_thumbnail, imported_at, place_location, place_city, place_region, place_country)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20)",
        params![
            picture.id.to_string(),
            picture.event_id.to_string(),
            date.map(|d| d.precision()),
            date.map(|d| d.year()),
            date.and_then(|d| d.month_value()),
            date.and_then(|d| d.day_value()),
            picture.time.map(time_text),
            date.map(|d| d.sort_key(picture.time)),
            picture.description,
            picture.gps.map(|g| g.latitude),
            picture.gps.map(|g| g.longitude),
            picture.gps.and_then(|g| g.altitude),
            picture.camera_make,
            picture.camera_model,
            picture.has_thumbnail,
            now,
            picture.place.location,
            picture.place.city,
            picture.place.region,
            picture.place.country,
        ],
    )?;
    tx.execute(
        "INSERT INTO version (id, picture_id, path, kind, is_primary, format, image_hash, file_hash, file_size,
                              width, height, orientation, source_path, created_at, file_modified, tool, notes,
                              perceptual_hash)
         VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
        params![
            Uuid::new_v4().to_string(),
            version.picture_id.to_string(),
            version.path,
            version.kind,
            version.format.as_str(),
            version.image_hash,
            version.file_hash,
            version.file_size as i64,
            version.dimensions.map(|d| d.0),
            version.dimensions.map(|d| d.1),
            version.orientation,
            version.source_path,
            now,
            version.file_modified,
            version.tool,
            version.notes,
            version.perceptual_hash,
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
        "SELECT e.id, e.label, e.description, e.cover_picture_id,
                e.date_precision, e.date_year, e.date_month, e.date_day,
                e.end_precision, e.end_year, e.end_month, e.end_day,
                p.id, p.has_thumbnail,
                (SELECT width FROM version WHERE picture_id = p.id AND is_primary = 1),
                (SELECT height FROM version WHERE picture_id = p.id AND is_primary = 1),
                (SELECT id FROM version WHERE picture_id = p.id AND is_primary = 1 LIMIT 1),
                (SELECT id FROM version WHERE picture_id = p.id AND kind = 'original' LIMIT 1),
                p.kind,
                (SELECT path FROM version WHERE picture_id = p.id AND kind = 'original' LIMIT 1)
         FROM event e
         LEFT JOIN picture p ON p.event_id = e.id
         WHERE p.id IS NOT NULL
            OR EXISTS (SELECT 1 FROM event_person ep WHERE ep.event_id = e.id)
            OR EXISTS (SELECT 1 FROM event_group eg WHERE eg.event_id = e.id)
            OR EXISTS (SELECT 1 FROM album_event ae WHERE ae.event_id = e.id)
            OR EXISTS (SELECT 1 FROM album a WHERE a.event_id = e.id)
         ORDER BY e.sort_key IS NULL, e.sort_key DESC, e.folder,
                  p.sort_key IS NULL, p.sort_key, p.imported_at, p.id",
    )?;
    let mut rows = stmt.query([])?;
    let mut events: Vec<GalleryEvent> = Vec::new();

    while let Some(row) = rows.next()? {
        let event_id = parse_uuid(&row.get::<_, String>(0)?)?;
        let picture = row
            .get::<_, Option<String>>(12)?
            .map(|id| {
                Ok::<_, rusqlite::Error>(PictureThumb {
                    id: parse_uuid(&id)?,
                    has_thumbnail: row.get::<_, Option<i64>>(13)?.unwrap_or(0) != 0,
                    width: positive_u32(row.get(14)?),
                    height: positive_u32(row.get(15)?),
                    primary_version_id: row
                        .get::<_, Option<String>>(16)?
                        .as_deref()
                        .map(parse_uuid)
                        .transpose()?,
                    original_version_id: row
                        .get::<_, Option<String>>(17)?
                        .as_deref()
                        .map(parse_uuid)
                        .transpose()?,
                    video: row.get::<_, Option<String>>(18)?.as_deref() == Some("video"),
                    file_name: file_name_of(row.get(19)?),
                })
            })
            .transpose()?;
        match events.last_mut() {
            Some(event) if event.id == event_id => {
                if let Some(picture) = picture {
                    event.pictures.push(picture);
                }
            }
            _ => events.push(GalleryEvent {
                id: event_id,
                label: row.get(1)?,
                description: row.get(2)?,
                cover_picture_id: row
                    .get::<_, Option<String>>(3)?
                    .map(|id| parse_uuid(&id))
                    .transpose()?,
                date: date_from_row(row, 4)?,
                end: date_from_row(row, 8)?,
                pictures: picture.into_iter().collect(),
            }),
        }
    }
    Ok(events)
}

/// Most recently imported pictures, newest first.
pub fn recent_pictures(conn: &Connection, limit: u32) -> Result<Vec<PictureThumb>> {
    let mut stmt = conn.prepare(
        "SELECT p.id, p.has_thumbnail,
                (SELECT width FROM version WHERE picture_id = p.id AND is_primary = 1),
                (SELECT height FROM version WHERE picture_id = p.id AND is_primary = 1),
                (SELECT id FROM version WHERE picture_id = p.id AND is_primary = 1 LIMIT 1),
                (SELECT id FROM version WHERE picture_id = p.id AND kind = 'original' LIMIT 1),
                p.kind,
                (SELECT path FROM version WHERE picture_id = p.id AND kind = 'original' LIMIT 1)
         FROM picture p ORDER BY p.imported_at DESC, p.sort_key DESC LIMIT ?1",
    )?;
    let pictures = stmt
        .query_map(params![limit], |row| {
            Ok(PictureThumb {
                id: parse_uuid(&row.get::<_, String>(0)?)?,
                has_thumbnail: row.get(1)?,
                width: positive_u32(row.get(2)?),
                height: positive_u32(row.get(3)?),
                primary_version_id: row
                    .get::<_, Option<String>>(4)?
                    .as_deref()
                    .map(parse_uuid)
                    .transpose()?,
                original_version_id: row
                    .get::<_, Option<String>>(5)?
                    .as_deref()
                    .map(parse_uuid)
                    .transpose()?,
                video: row.get::<_, String>(6)? == "video",
                file_name: file_name_of(row.get(7)?),
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(pictures)
}

fn positive_u32(value: Option<i64>) -> Option<u32> {
    value.and_then(|n| u32::try_from(n).ok()).filter(|n| *n > 0)
}

pub fn picture_count(conn: &Connection) -> Result<u64> {
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM picture", [], |r| r.get(0))?;
    Ok(count as u64)
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionInfo {
    pub id: Uuid,
    /// Relative to the library root, with `/` separators.
    pub path: String,
    pub kind: String,
    pub is_primary: bool,
    pub format: String,
    pub file_size: u64,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub tool: Option<String>,
    pub notes: Option<String>,
    /// Left edge of this version in the original's pixels. Zero until versions are aligned.
    pub align_x: f64,
    /// Top edge of this version in the original's pixels.
    pub align_y: f64,
    /// Original pixels per version pixel. Zero means alignment has not been stored yet.
    pub align_scale: f64,
    /// EXIF orientation, so a rotated picture can be placed using the size it is shown at.
    pub orientation: Option<u8>,
    /// First alignment point, normalized to the oriented picture. Absent until it is set.
    pub align_point1: Option<AlignPoint>,
    /// Second alignment point, normalized to the oriented picture. Absent until it is set.
    pub align_point2: Option<AlignPoint>,
}

/// A point used to align a version with the original.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlignPoint {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PictureDetails {
    pub id: Uuid,
    pub event_id: Uuid,
    pub event_label: Option<String>,
    pub event_date: Option<PartialDate>,
    pub date: Option<PartialDate>,
    pub time: Option<TimeOfDay>,
    pub gps: Option<GpsPosition>,
    pub place: PlaceName,
    pub description: Option<String>,
    pub keywords: Vec<String>,
    pub camera_make: Option<String>,
    pub camera_model: Option<String>,
    pub has_thumbnail: bool,
    pub versions: Vec<VersionInfo>,
}

impl PictureDetails {
    /// The metadata Memora writes for this picture.
    pub fn writable(&self) -> WritableMetadata {
        WritableMetadata {
            picture_id: Some(self.id),
            date: self.date,
            time: self.time,
            gps: self.gps,
            place: self.place.clone(),
            description: self.description.clone(),
            keywords: self.keywords.clone(),
            ..Default::default()
        }
    }
}

pub fn picture_details(conn: &Connection, id: Uuid) -> Result<PictureDetails> {
    let details = conn
        .query_row(
            "SELECT p.event_id, e.label, e.date_precision, e.date_year, e.date_month, e.date_day,
                    p.date_precision, p.date_year, p.date_month, p.date_day, p.taken_time,
                    p.latitude, p.longitude, p.altitude,
                    p.place_location, p.place_city, p.place_region, p.place_country,
                    p.description, p.camera_make, p.camera_model, p.has_thumbnail
             FROM picture p JOIN event e ON e.id = p.event_id WHERE p.id = ?1",
            params![id.to_string()],
            |row| {
                Ok(PictureDetails {
                    id,
                    event_id: parse_uuid(&row.get::<_, String>(0)?)?,
                    event_label: row.get(1)?,
                    event_date: date_from_row(row, 2)?,
                    date: date_from_row(row, 6)?,
                    time: row
                        .get::<_, Option<String>>(10)?
                        .as_deref()
                        .and_then(parse_time_text),
                    gps: gps_from_row(row, 11)?,
                    place: PlaceName {
                        location: row.get(14)?,
                        city: row.get(15)?,
                        region: row.get(16)?,
                        country: row.get(17)?,
                    },
                    description: row.get(18)?,
                    keywords: Vec::new(),
                    camera_make: row.get(19)?,
                    camera_model: row.get(20)?,
                    has_thumbnail: row.get(21)?,
                    versions: Vec::new(),
                })
            },
        )
        .optional()?
        .ok_or(CoreError::PictureNotFound(id))?;
    Ok(PictureDetails {
        keywords: keywords(conn, id)?,
        versions: versions(conn, id)?,
        ..details
    })
}

fn keywords(conn: &Connection, picture_id: Uuid) -> Result<Vec<String>> {
    let mut stmt =
        conn.prepare("SELECT keyword FROM picture_keyword WHERE picture_id = ?1 ORDER BY rowid")?;
    let keywords = stmt
        .query_map(params![picture_id.to_string()], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    Ok(keywords)
}

pub fn versions(conn: &Connection, picture_id: Uuid) -> Result<Vec<VersionInfo>> {
    let mut stmt = conn.prepare(
        "SELECT id, path, kind, is_primary, format, file_size, width, height, tool, notes,
                align_x, align_y, align_scale, orientation,
                align_p1_x, align_p1_y, align_p2_x, align_p2_y
         FROM version WHERE picture_id = ?1 ORDER BY is_primary DESC, created_at",
    )?;
    let versions = stmt
        .query_map(params![picture_id.to_string()], version_from_row)?
        .collect::<rusqlite::Result<_>>()?;
    Ok(versions)
}

/// Replaces the picture's metadata fields (not its event or camera) and keywords.
pub fn update_picture_fields(conn: &Connection, id: Uuid, fields: &WritableMetadata) -> Result<()> {
    let date = fields.date;
    let changed = conn.execute(
        "UPDATE picture SET date_precision = ?2, date_year = ?3, date_month = ?4, date_day = ?5,
                taken_time = ?6, sort_key = ?7, description = ?8, latitude = ?9, longitude = ?10,
                altitude = ?11, place_location = ?12, place_city = ?13, place_region = ?14,
                place_country = ?15
         WHERE id = ?1",
        params![
            id.to_string(),
            date.map(|d| d.precision()),
            date.map(|d| d.year()),
            date.and_then(|d| d.month_value()),
            date.and_then(|d| d.day_value()),
            fields.time.map(time_text),
            date.map(|d| d.sort_key(fields.time)),
            fields.description,
            fields.gps.map(|g| g.latitude),
            fields.gps.map(|g| g.longitude),
            fields.gps.and_then(|g| g.altitude),
            fields.place.location,
            fields.place.city,
            fields.place.region,
            fields.place.country,
        ],
    )?;
    if changed == 0 {
        return Err(CoreError::PictureNotFound(id));
    }
    conn.execute(
        "DELETE FROM picture_keyword WHERE picture_id = ?1",
        params![id.to_string()],
    )?;
    for keyword in &fields.keywords {
        conn.execute(
            "INSERT OR IGNORE INTO picture_keyword (picture_id, keyword) VALUES (?1, ?2)",
            params![id.to_string(), keyword],
        )?;
    }
    Ok(())
}

pub fn location_precision(conn: &Connection, id: Uuid) -> Result<Option<String>> {
    match conn
        .query_row(
            "SELECT location_precision FROM picture WHERE id = ?1",
            params![id.to_string()],
            |row| row.get(0),
        )
        .optional()?
    {
        Some(value) => Ok(value),
        None => Err(CoreError::PictureNotFound(id)),
    }
}

pub fn set_location_precision(conn: &Connection, id: Uuid, precision: Option<&str>) -> Result<()> {
    let changed = conn.execute(
        "UPDATE picture SET location_precision = ?2 WHERE id = ?1",
        params![id.to_string(), precision],
    )?;
    if changed == 0 {
        return Err(CoreError::PictureNotFound(id));
    }
    Ok(())
}

pub fn update_camera(
    conn: &Connection,
    id: Uuid,
    make: Option<&str>,
    model: Option<&str>,
) -> Result<()> {
    conn.execute(
        "UPDATE picture SET camera_make = ?2, camera_model = ?3 WHERE id = ?1",
        params![id.to_string(), make, model],
    )?;
    Ok(())
}

pub fn set_has_thumbnail(conn: &Connection, id: Uuid, has_thumbnail: bool) -> Result<()> {
    conn.execute(
        "UPDATE picture SET has_thumbnail = ?2 WHERE id = ?1",
        params![id.to_string(), has_thumbnail],
    )?;
    Ok(())
}

/// Records a version file's new state after Memora (or someone else) changed it.
/// `image_hash: None` keeps the current one (metadata-only change).
pub fn update_version_file(
    conn: &Connection,
    version_id: Uuid,
    file_hash: &str,
    image_hash: Option<&str>,
    file_size: u64,
    file_modified: Option<i64>,
) -> Result<()> {
    conn.execute(
        "UPDATE version SET file_hash = ?2, image_hash = COALESCE(?3, image_hash), file_size = ?4,
                file_modified = ?5
         WHERE id = ?1",
        params![
            version_id.to_string(),
            file_hash,
            image_hash,
            file_size as i64,
            file_modified
        ],
    )?;
    Ok(())
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EventRecord {
    pub id: Uuid,
    pub label: Option<String>,
    pub date: Option<PartialDate>,
    pub end: Option<PartialDate>,
    pub folder: String,
}

pub fn event(conn: &Connection, id: Uuid) -> Result<EventRecord> {
    conn.query_row(
        "SELECT label, date_precision, date_year, date_month, date_day,
                end_precision, end_year, end_month, end_day, folder
         FROM event WHERE id = ?1",
        params![id.to_string()],
        |row| {
            Ok(EventRecord {
                id,
                label: row.get(0)?,
                date: date_from_row(row, 1)?,
                end: date_from_row(row, 5)?,
                folder: row.get(9)?,
            })
        },
    )
    .optional()?
    .ok_or(CoreError::EventNotFound(id))
}

/// Sets or clears the event's end date. The folder stays named after the start date.
pub fn set_event_end(conn: &Connection, id: Uuid, end: Option<PartialDate>) -> Result<()> {
    let current = event(conn, id)?;
    if let (Some(start), Some(end_date)) = (current.date, end)
        && end_date.sort_key(None) < start.sort_key(None)
    {
        return Err(CoreError::InvalidDate);
    }
    let updated = conn.execute(
        "UPDATE event SET end_precision = ?2, end_year = ?3, end_month = ?4, end_day = ?5
         WHERE id = ?1",
        params![
            id.to_string(),
            end.map(|date| date.precision()),
            end.map(|date| date.year()),
            end.and_then(|date| date.month_value()),
            end.and_then(|date| date.day_value()),
        ],
    )?;
    if updated == 0 {
        return Err(CoreError::EventNotFound(id));
    }
    tracing::info!(event_id = %id, ranged = end.is_some(), "event end date saved");
    Ok(())
}

pub fn event_id_by_folder(conn: &Connection, folder: &str) -> Result<Option<Uuid>> {
    let id: Option<String> = conn
        .query_row(
            "SELECT id FROM event WHERE folder = ?1",
            params![folder],
            |r| r.get(0),
        )
        .optional()?;
    Ok(id.map(|id| parse_uuid(&id)).transpose()?)
}

/// A location stored on the event itself. `None` clears it.
pub struct EventPlace<'a> {
    pub latitude: f64,
    pub longitude: f64,
    pub precision: &'a str,
    pub place: &'a PlaceName,
}

#[derive(Debug, Clone, PartialEq)]
pub struct EventPlaceRow {
    pub latitude: Option<f64>,
    pub longitude: Option<f64>,
    pub precision: Option<String>,
    pub place: PlaceName,
}

pub fn event_place(conn: &Connection, id: Uuid) -> Result<EventPlaceRow> {
    conn.query_row(
        "SELECT latitude, longitude, location_precision, place_location, place_city, place_region,
                place_country
         FROM event WHERE id = ?1",
        params![id.to_string()],
        |row| {
            Ok(EventPlaceRow {
                latitude: row.get(0)?,
                longitude: row.get(1)?,
                precision: row.get(2)?,
                place: PlaceName {
                    location: row.get(3)?,
                    city: row.get(4)?,
                    region: row.get(5)?,
                    country: row.get(6)?,
                },
            })
        },
    )
    .optional()?
    .ok_or(CoreError::EventNotFound(id))
}

pub fn set_event_place(conn: &Connection, id: Uuid, place: Option<EventPlace<'_>>) -> Result<()> {
    let (latitude, longitude, precision, location, city, region, country) = match place {
        Some(place) => (
            Some(place.latitude),
            Some(place.longitude),
            Some(place.precision),
            place.place.location.as_deref(),
            place.place.city.as_deref(),
            place.place.region.as_deref(),
            place.place.country.as_deref(),
        ),
        None => (None, None, None, None, None, None, None),
    };
    let changed = conn.execute(
        "UPDATE event SET latitude = ?2, longitude = ?3, location_precision = ?4,
                place_location = ?5, place_city = ?6, place_region = ?7, place_country = ?8
         WHERE id = ?1",
        params![
            id.to_string(),
            latitude,
            longitude,
            precision,
            location,
            city,
            region,
            country
        ],
    )?;
    if changed == 0 {
        return Err(CoreError::EventNotFound(id));
    }
    Ok(())
}

pub fn event_picture_ids(conn: &Connection, event_id: Uuid) -> Result<Vec<Uuid>> {
    let mut stmt = conn.prepare("SELECT id FROM picture WHERE event_id = ?1")?;
    let ids = stmt
        .query_map(params![event_id.to_string()], |r| {
            parse_uuid(&r.get::<_, String>(0)?)
        })?
        .collect::<rusqlite::Result<_>>()?;
    Ok(ids)
}

/// Changes an event's label, date and folder (version paths are not touched).
pub fn update_event(conn: &Connection, id: Uuid, key: &EventKey, folder: &str) -> Result<()> {
    let date = key.date;
    let changed = conn.execute(
        "UPDATE event SET label = ?2, date_precision = ?3, date_year = ?4, date_month = ?5,
                date_day = ?6, sort_key = ?7, folder = ?8
         WHERE id = ?1",
        params![
            id.to_string(),
            key.label,
            date.map(|d| d.precision()),
            date.map(|d| d.year()),
            date.and_then(|d| d.month_value()),
            date.and_then(|d| d.day_value()),
            date.map(|d| d.sort_key(None)),
            folder,
        ],
    )?;
    if changed == 0 {
        return Err(CoreError::EventNotFound(id));
    }
    Ok(())
}

/// Rewrites the paths of every version inside `old_folder` after the folder was renamed.
pub fn move_version_paths(conn: &Connection, old_folder: &str, new_folder: &str) -> Result<usize> {
    let old_prefix = format!("{old_folder}/");
    let length = old_prefix.chars().count() as i64;
    let pictures = conn.execute(
        "UPDATE version SET path = ?2 || substr(path, ?3 + 1) WHERE substr(path, 1, ?3) = ?1",
        params![old_prefix, format!("{new_folder}/"), length],
    )?;
    let video_old = crate::video::stored_path(&old_prefix);
    let video_new = crate::video::stored_path(&format!("{new_folder}/"));
    let video_length = video_old.chars().count() as i64;
    let videos = conn.execute(
        "UPDATE version SET path = ?2 || substr(path, ?3 + 1) WHERE substr(path, 1, ?3) = ?1",
        params![video_old, video_new, video_length],
    )?;
    Ok(pictures + videos)
}

pub fn set_version_path(conn: &Connection, version_id: Uuid, path: &str) -> Result<()> {
    conn.execute(
        "UPDATE version SET path = ?2 WHERE id = ?1",
        params![version_id.to_string(), path],
    )?;
    Ok(())
}

/// True if another event's folder is nested inside `folder` (e.g. `Undated/Trip` in `Undated`).
pub fn has_nested_event_folders(conn: &Connection, folder: &str) -> Result<bool> {
    let prefix = format!("{folder}/");
    let found: Option<i64> = conn
        .query_row(
            "SELECT 1 FROM event WHERE substr(folder, 1, ?2) = ?1 LIMIT 1",
            params![prefix, prefix.chars().count() as i64],
            |r| r.get(0),
        )
        .optional()?;
    Ok(found.is_some())
}

/// A version as needed to reconcile the database with the library folder.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VersionRecord {
    pub id: Uuid,
    pub picture_id: Uuid,
    pub path: String,
    pub image_hash: String,
    pub file_hash: String,
    pub file_size: u64,
    pub file_modified: Option<i64>,
}

pub fn all_versions(conn: &Connection) -> Result<Vec<VersionRecord>> {
    let mut stmt = conn.prepare(
        "SELECT id, picture_id, path, image_hash, file_hash, file_size, file_modified FROM version",
    )?;
    let versions = stmt
        .query_map([], |row| {
            Ok(VersionRecord {
                id: parse_uuid(&row.get::<_, String>(0)?)?,
                picture_id: parse_uuid(&row.get::<_, String>(1)?)?,
                path: row.get(2)?,
                image_hash: row.get(3)?,
                file_hash: row.get(4)?,
                file_size: row.get::<_, i64>(5)? as u64,
                file_modified: row.get(6)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?;
    Ok(versions)
}

/// Points a version at a file that was moved or renamed outside Memora, and moves its
/// picture to the event of the new folder.
pub fn move_version(
    conn: &Connection,
    version: &VersionRecord,
    path: &str,
    event_id: Uuid,
) -> Result<()> {
    conn.execute(
        "UPDATE version SET path = ?2 WHERE id = ?1",
        params![version.id.to_string(), path],
    )?;
    conn.execute(
        "UPDATE picture SET event_id = ?2 WHERE id = ?1",
        params![version.picture_id.to_string(), event_id.to_string()],
    )?;
    Ok(())
}

/// Removes a version; returns true if its picture had no other version and was removed too.
pub fn delete_version(conn: &Connection, version: &VersionRecord) -> Result<bool> {
    conn.execute(
        "DELETE FROM version WHERE id = ?1",
        params![version.id.to_string()],
    )?;
    let removed = conn.execute(
        "DELETE FROM picture WHERE id = ?1
         AND NOT EXISTS (SELECT 1 FROM version WHERE picture_id = ?1)",
        params![version.picture_id.to_string()],
    )?;
    Ok(removed > 0)
}

pub fn delete_empty_events(conn: &Connection) -> Result<usize> {
    Ok(conn.execute(
        "DELETE FROM event
         WHERE NOT EXISTS (SELECT 1 FROM picture WHERE event_id = event.id)
           AND NOT EXISTS (SELECT 1 FROM event_person WHERE event_id = event.id)
           AND NOT EXISTS (SELECT 1 FROM event_group WHERE event_id = event.id)
           AND NOT EXISTS (SELECT 1 FROM album_event WHERE event_id = event.id)
           AND NOT EXISTS (SELECT 1 FROM album WHERE event_id = event.id)",
        [],
    )?)
}

pub fn picture_exists(conn: &Connection, id: Uuid) -> Result<bool> {
    let found: Option<i64> = conn
        .query_row(
            "SELECT 1 FROM picture WHERE id = ?1",
            params![id.to_string()],
            |r| r.get(0),
        )
        .optional()?;
    Ok(found.is_some())
}

fn version_from_row(row: &Row<'_>) -> rusqlite::Result<VersionInfo> {
    Ok(VersionInfo {
        id: parse_uuid(&row.get::<_, String>(0)?)?,
        path: row.get(1)?,
        kind: row.get(2)?,
        is_primary: row.get(3)?,
        format: row.get(4)?,
        file_size: row.get::<_, i64>(5)? as u64,
        width: row.get(6)?,
        height: row.get(7)?,
        tool: row.get(8)?,
        notes: row.get(9)?,
        align_x: row.get(10)?,
        align_y: row.get(11)?,
        align_scale: row.get(12)?,
        orientation: row
            .get::<_, Option<i64>>(13)?
            .and_then(|value| u8::try_from(value).ok()),
        align_point1: catalog_point(row, 14)?,
        align_point2: catalog_point(row, 16)?,
    })
}

fn catalog_point(row: &Row<'_>, index: usize) -> rusqlite::Result<Option<AlignPoint>> {
    let x: Option<f64> = row.get(index)?;
    let y: Option<f64> = row.get(index + 1)?;
    Ok(match (x, y) {
        (Some(x), Some(y)) => Some(AlignPoint { x, y }),
        _ => None,
    })
}

/// One version, with the picture it belongs to.
pub fn find_version(conn: &Connection, id: Uuid) -> Result<(Uuid, VersionInfo)> {
    conn.query_row(
        "SELECT id, path, kind, is_primary, format, file_size, width, height, tool, notes,
                align_x, align_y, align_scale, orientation,
                align_p1_x, align_p1_y, align_p2_x, align_p2_y, picture_id
         FROM version WHERE id = ?1",
        params![id.to_string()],
        |row| {
            let info = version_from_row(row)?;
            let picture_id = parse_uuid(&row.get::<_, String>(18)?)?;
            Ok((picture_id, info))
        },
    )
    .optional()?
    .ok_or(CoreError::VersionNotFound(id))
}

/// Inserts one more version of a picture that already exists.
pub fn insert_version(
    conn: &mut Connection,
    version: &NewVersion<'_>,
    is_primary: bool,
) -> Result<Uuid> {
    let id = Uuid::new_v4();
    let tx = conn.transaction()?;
    if is_primary {
        tx.execute(
            "UPDATE version SET is_primary = 0 WHERE picture_id = ?1",
            params![version.picture_id.to_string()],
        )?;
    }
    tx.execute(
        "INSERT INTO version (id, picture_id, path, kind, is_primary, format, image_hash, file_hash, file_size,
                              width, height, orientation, source_path, created_at, file_modified, tool, notes,
                              perceptual_hash)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)",
        params![
            id.to_string(),
            version.picture_id.to_string(),
            version.path,
            version.kind,
            is_primary,
            version.format.as_str(),
            version.image_hash,
            version.file_hash,
            version.file_size as i64,
            version.dimensions.map(|d| d.0),
            version.dimensions.map(|d| d.1),
            version.orientation,
            version.source_path,
            now_unix(),
            version.file_modified,
            version.tool,
            version.notes,
            version.perceptual_hash,
        ],
    )?;
    tx.commit()?;
    Ok(id)
}

pub fn set_primary_version(
    conn: &mut Connection,
    picture_id: Uuid,
    version_id: Uuid,
) -> Result<()> {
    let tx = conn.transaction()?;
    tx.execute(
        "UPDATE version SET is_primary = 0 WHERE picture_id = ?1",
        params![picture_id.to_string()],
    )?;
    let changed = tx.execute(
        "UPDATE version SET is_primary = 1 WHERE id = ?1 AND picture_id = ?2",
        params![version_id.to_string(), picture_id.to_string()],
    )?;
    if changed == 0 {
        return Err(CoreError::VersionNotFound(version_id));
    }
    tx.commit()?;
    Ok(())
}

pub fn update_version_kind(
    conn: &Connection,
    version_id: Uuid,
    kind: &str,
    tool: Option<&str>,
    notes: Option<&str>,
) -> Result<()> {
    conn.execute(
        "UPDATE version SET kind = ?2, tool = ?3, notes = ?4 WHERE id = ?1",
        params![version_id.to_string(), kind, tool, notes],
    )?;
    Ok(())
}

/// File identity and size after pixels were rewritten (rotate). Clears EXIF orientation.
pub struct VersionPixelUpdate<'a> {
    pub file_hash: &'a str,
    pub image_hash: &'a str,
    pub file_size: u64,
    pub file_modified: Option<i64>,
    pub width: u32,
    pub height: u32,
}

/// Records a version after its pixels were rewritten (rotate). Clears EXIF orientation.
pub fn update_version_pixels(
    conn: &Connection,
    version_id: Uuid,
    update: &VersionPixelUpdate<'_>,
) -> Result<()> {
    let changed = conn.execute(
        "UPDATE version SET file_hash = ?2, image_hash = ?3, file_size = ?4,
                file_modified = ?5, width = ?6, height = ?7, orientation = NULL
         WHERE id = ?1",
        params![
            version_id.to_string(),
            update.file_hash,
            update.image_hash,
            update.file_size as i64,
            update.file_modified,
            update.width as i64,
            update.height as i64
        ],
    )?;
    if changed == 0 {
        return Err(CoreError::VersionNotFound(version_id));
    }
    Ok(())
}

pub fn set_perceptual_hash(conn: &Connection, version_id: Uuid, hash: &str) -> Result<()> {
    conn.execute(
        "UPDATE version SET perceptual_hash = ?2 WHERE id = ?1",
        params![version_id.to_string(), hash],
    )?;
    Ok(())
}

pub fn versions_without_perceptual_hash(conn: &Connection) -> Result<Vec<(Uuid, String)>> {
    let mut stmt = conn.prepare(
        "SELECT id, path FROM version
         WHERE perceptual_hash IS NULL AND format != 'heic' AND path NOT LIKE 'video:%'",
    )?;
    let rows = stmt
        .query_map([], |row| {
            Ok((parse_uuid(&row.get::<_, String>(0)?)?, row.get(1)?))
        })?
        .collect::<rusqlite::Result<_>>()?;
    Ok(rows)
}

/// `(picture id, perceptual hash)` for every version that has one.
pub fn perceptual_hashes(conn: &Connection) -> Result<Vec<(Uuid, u64)>> {
    let mut stmt = conn.prepare(
        "SELECT picture_id, perceptual_hash FROM version WHERE perceptual_hash IS NOT NULL",
    )?;
    let rows = stmt
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    rows.into_iter()
        .map(|(id, hash)| {
            let picture_id = parse_uuid(&id)?;
            let hash = u64::from_str_radix(&hash, 16).unwrap_or(0);
            Ok((picture_id, hash))
        })
        .collect()
}

pub fn insert_near_duplicate(
    conn: &Connection,
    picture_id: Uuid,
    other_id: Uuid,
    distance: u32,
) -> Result<()> {
    conn.execute(
        "INSERT OR IGNORE INTO near_duplicate (picture_id, other_id, distance) VALUES (?1, ?2, ?3)",
        params![picture_id.to_string(), other_id.to_string(), distance],
    )?;
    Ok(())
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NearDuplicate {
    pub picture_id: Uuid,
    pub other_id: Uuid,
    pub distance: u32,
    pub picture_has_thumbnail: bool,
    pub other_has_thumbnail: bool,
    pub picture_width: Option<u32>,
    pub picture_height: Option<u32>,
    pub other_width: Option<u32>,
    pub other_height: Option<u32>,
}

/// Where a version file moves when it is linked onto another picture.
pub struct VersionMove<'a> {
    pub path: &'a str,
    pub kind: &'a str,
    pub notes: Option<&'a str>,
    pub is_primary: bool,
}

pub fn near_duplicates(conn: &Connection) -> Result<Vec<NearDuplicate>> {
    let mut stmt = conn.prepare(
        "SELECT n.picture_id, n.other_id, n.distance, p.has_thumbnail, o.has_thumbnail,
                (SELECT width FROM version WHERE picture_id = p.id AND is_primary = 1 LIMIT 1),
                (SELECT height FROM version WHERE picture_id = p.id AND is_primary = 1 LIMIT 1),
                (SELECT width FROM version WHERE picture_id = o.id AND is_primary = 1 LIMIT 1),
                (SELECT height FROM version WHERE picture_id = o.id AND is_primary = 1 LIMIT 1)
         FROM near_duplicate n
         JOIN picture p ON p.id = n.picture_id
         JOIN picture o ON o.id = n.other_id
         ORDER BY n.distance, n.picture_id",
    )?;
    let rows = stmt
        .query_map([], |row| {
            Ok(NearDuplicate {
                picture_id: parse_uuid(&row.get::<_, String>(0)?)?,
                other_id: parse_uuid(&row.get::<_, String>(1)?)?,
                distance: row.get::<_, i64>(2)? as u32,
                picture_has_thumbnail: row.get(3)?,
                other_has_thumbnail: row.get(4)?,
                picture_width: dimension(row, 5)?,
                picture_height: dimension(row, 6)?,
                other_width: dimension(row, 7)?,
                other_height: dimension(row, 8)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?;
    Ok(rows)
}

pub fn dismiss_near_duplicate(conn: &Connection, picture_id: Uuid, other_id: Uuid) -> Result<()> {
    conn.execute(
        "DELETE FROM near_duplicate WHERE picture_id = ?1 AND other_id = ?2",
        params![picture_id.to_string(), other_id.to_string()],
    )?;
    Ok(())
}

/// Drops every near-duplicate suggestion. The pictures themselves stay.
pub fn dismiss_all_near_duplicates(conn: &Connection) -> Result<u32> {
    let removed = conn.execute("DELETE FROM near_duplicate", [])?;
    tracing::info!(removed, "near-duplicate suggestions dismissed");
    Ok(removed as u32)
}

/// Drops suggestions that involve any of these pictures.
pub fn dismiss_near_duplicates_among(conn: &Connection, picture_ids: &[Uuid]) -> Result<u32> {
    if picture_ids.is_empty() {
        return Ok(0);
    }
    let marks = picture_ids
        .iter()
        .map(|_| "?")
        .collect::<Vec<_>>()
        .join(", ");
    let mut values = Vec::with_capacity(picture_ids.len() * 2);
    for id in picture_ids {
        values.push(id.to_string());
    }
    values.extend(values.clone());
    let removed = conn.execute(
        &format!(
            "DELETE FROM near_duplicate WHERE picture_id IN ({marks}) OR other_id IN ({marks})"
        ),
        rusqlite::params_from_iter(values.iter()),
    )?;
    tracing::info!(
        removed,
        pictures = picture_ids.len(),
        "near-duplicate suggestions dismissed"
    );
    Ok(removed as u32)
}

/// Points a version at another picture (used when linking a near-duplicate), then removes
/// the picture it left when that picture has no version left.
pub fn reassign_version(
    conn: &mut Connection,
    version_id: Uuid,
    from_picture: Uuid,
    to_picture: Uuid,
    move_to: VersionMove<'_>,
) -> Result<()> {
    let tx = conn.transaction()?;
    if move_to.is_primary {
        tx.execute(
            "UPDATE version SET is_primary = 0 WHERE picture_id = ?1",
            params![to_picture.to_string()],
        )?;
    }
    let changed = tx.execute(
        "UPDATE version SET picture_id = ?2, path = ?3, kind = ?4, is_primary = ?5, notes = ?6
         WHERE id = ?1",
        params![
            version_id.to_string(),
            to_picture.to_string(),
            move_to.path,
            move_to.kind,
            move_to.is_primary,
            move_to.notes,
        ],
    )?;
    if changed == 0 {
        return Err(CoreError::VersionNotFound(version_id));
    }
    tx.execute(
        "DELETE FROM picture WHERE id = ?1
         AND NOT EXISTS (SELECT 1 FROM version WHERE picture_id = ?1)",
        params![from_picture.to_string()],
    )?;
    tx.commit()?;
    Ok(())
}

pub fn delete_picture(conn: &Connection, id: Uuid) -> Result<()> {
    conn.execute("DELETE FROM picture WHERE id = ?1", params![id.to_string()])?;
    Ok(())
}

/// Removes the version row only. The picture stays, even if it has no version left.
pub fn delete_version_row(conn: &Connection, version_id: Uuid) -> Result<()> {
    conn.execute(
        "DELETE FROM version WHERE id = ?1",
        params![version_id.to_string()],
    )?;
    Ok(())
}

fn dimension(row: &Row<'_>, index: usize) -> rusqlite::Result<Option<u32>> {
    let value: Option<i64> = row.get(index)?;
    Ok(value.and_then(|value| u32::try_from(value).ok()))
}

fn time_text(t: TimeOfDay) -> String {
    format!("{:02}:{:02}:{:02}", t.hour, t.minute, t.second)
}

fn parse_time_text(text: &str) -> Option<TimeOfDay> {
    let mut parts = text.split(':').map(|p| p.parse::<u8>().ok());
    Some(TimeOfDay {
        hour: parts.next()??,
        minute: parts.next()??,
        second: parts.next()??,
    })
}

fn gps_from_row(row: &Row<'_>, first_column: usize) -> rusqlite::Result<Option<GpsPosition>> {
    let latitude: Option<f64> = row.get(first_column)?;
    let longitude: Option<f64> = row.get(first_column + 1)?;
    let altitude: Option<f64> = row.get(first_column + 2)?;
    Ok(latitude
        .zip(longitude)
        .map(|(latitude, longitude)| GpsPosition {
            latitude,
            longitude,
            altitude,
        }))
}

pub(crate) fn date_from_row(
    row: &Row<'_>,
    first_column: usize,
) -> rusqlite::Result<Option<PartialDate>> {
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
            place: &PlaceName::default(),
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
            source_path: Some("src"),
            file_modified: Some(1),
            kind: "original",
            tool: None,
            notes: None,
            perceptual_hash: None,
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

    #[test]
    fn details_round_trip_edited_fields() {
        let mut conn = open_in_memory().unwrap();
        let key = EventKey {
            date: None,
            label: None,
        };
        let id = add_picture(&mut conn, &key, "Undated", None, "h1");
        let fields = WritableMetadata {
            picture_id: Some(id),
            date: PartialDate::day(1999, 12, 31),
            time: Some(TimeOfDay {
                hour: 23,
                minute: 59,
                second: 1,
            }),
            gps: Some(GpsPosition {
                latitude: 48.2,
                longitude: 6.1,
                altitude: None,
            }),
            place: PlaceName {
                city: Some("Vittel".into()),
                ..Default::default()
            },
            description: Some("New year".into()),
            keywords: vec!["Party".into(), "Family".into()],
            ..Default::default()
        };

        update_picture_fields(&conn, id, &fields).unwrap();

        assert_eq!(picture_details(&conn, id).unwrap().writable(), fields);
    }

    #[test]
    fn moving_version_paths_only_touches_that_folder() {
        let mut conn = open_in_memory().unwrap();
        let key = EventKey {
            date: None,
            label: None,
        };
        add_picture(&mut conn, &key, "2025/2025-04-02 Séminaire", None, "a");
        add_picture(&mut conn, &key, "2025/2025-04-02 Séminaire 2", None, "b");

        let moved =
            move_version_paths(&conn, "2025/2025-04-02 Séminaire", "2025/2025-04-03 Été").unwrap();

        let mut paths: Vec<_> = all_versions(&conn)
            .unwrap()
            .into_iter()
            .map(|v| v.path)
            .collect();
        paths.sort();
        assert_eq!(moved, 1);
        assert_eq!(
            paths,
            [
                "2025/2025-04-02 Séminaire 2/b.jpg",
                "2025/2025-04-03 Été/a.jpg"
            ]
        );
    }
}
