//! People groups, albums, and deleting pictures from the library.
//!
//! Groups and albums live in the database. Deleting a picture removes its library files
//! and sidecars, never the folder it was imported from.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use uuid::Uuid;

use crate::catalog::{self, EventPlace};
use crate::error::{CoreError, Result};
use crate::layout;
use crate::metadata::{self, PlaceName};
use crate::progress;
use crate::thumbnails;
use crate::time::now_unix;

const NAME_MAX: usize = 80;
const TEXT_MAX: usize = 2000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PeopleGroup {
    pub id: Uuid,
    pub name: String,
    pub note: Option<String>,
    pub members: Vec<Uuid>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumSummary {
    pub id: Uuid,
    pub name: String,
    pub parent_id: Option<Uuid>,
    pub event_id: Option<Uuid>,
    pub picture_count: u32,
    /// Pictures of the album and all its subalbums, each counted once.
    pub tree_picture_count: u32,
    /// Display start (album dates when set, otherwise first home picture). Year grouping uses this.
    pub start: Option<crate::dates::PartialDate>,
    /// Display end (album dates when set, otherwise last home picture).
    pub end: Option<crate::dates::PartialDate>,
    /// The chosen cover, or the latest picture when none was chosen. An album without
    /// pictures shows the cover of a subalbum.
    pub cover: Option<catalog::PictureThumb>,
    /// When false, the album is grouped apart on the Albums list and kept off timelines.
    pub on_timeline: bool,
    /// True when the list dates come from the album's own start, not from picture dates.
    pub dates_from_album: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumDetails {
    pub id: Uuid,
    pub name: String,
    pub parent_id: Option<Uuid>,
    /// The event this album belongs to, such as one person's pictures of a wedding.
    pub event_id: Option<Uuid>,
    /// `manual`, `from_pictures`, or `unknown`.
    pub date_mode: String,
    pub start: Option<crate::dates::PartialDate>,
    pub end: Option<crate::dates::PartialDate>,
    /// Start shown under the album name: the album dates, or the first home picture.
    pub display_start: Option<crate::dates::PartialDate>,
    /// End shown under the album name: the album dates, or the last home picture.
    pub display_end: Option<crate::dates::PartialDate>,
    pub start_time: Option<crate::dates::TimeOfDay>,
    pub end_time: Option<crate::dates::TimeOfDay>,
    pub pictures: Vec<Uuid>,
    /// Whole events whose pictures are part of the album.
    pub events: Vec<Uuid>,
    pub description: Option<String>,
    /// The picture chosen as the cover, from the album or a subalbum. Empty means the
    /// latest picture is used.
    pub cover_picture_id: Option<Uuid>,
    /// The cover actually shown: the chosen picture when it still belongs, otherwise the latest.
    pub cover: Option<catalog::PictureThumb>,
    pub latitude: Option<f64>,
    pub longitude: Option<f64>,
    pub precision: Option<String>,
    pub place: PlaceName,
    /// When false, the album is grouped apart on the Albums list and kept off timelines.
    pub on_timeline: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeletePreview {
    pub pictures: u32,
    /// Other albums that also contain pictures about to be deleted.
    pub other_albums: Vec<String>,
    /// Albums that will be removed because this event was all they contained.
    pub removed_albums: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KeywordCount {
    pub keyword: String,
    pub count: u32,
}

pub fn list_groups(conn: &Connection) -> Result<Vec<PeopleGroup>> {
    let mut statement =
        conn.prepare("SELECT id, name, note FROM people_group ORDER BY name COLLATE NOCASE, id")?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, Option<String>>(2)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    rows.into_iter()
        .map(|(id, name, note)| {
            let id = parse_id(&id)?;
            Ok(PeopleGroup {
                members: member_ids(conn, id)?,
                id,
                name,
                note,
            })
        })
        .collect()
}

pub fn create_group(conn: &Connection, name: &str, note: Option<&str>) -> Result<PeopleGroup> {
    let name = required_name(name)?;
    let id = Uuid::new_v4();
    conn.execute(
        "INSERT INTO people_group (id, name, note, created_at) VALUES (?1, ?2, ?3, ?4)",
        params![id.to_string(), name, clean_note(note), now_unix()],
    )?;
    tracing::info!(%id, "people group created");
    group(conn, id)
}

pub fn update_group(
    conn: &Connection,
    id: Uuid,
    name: &str,
    note: Option<&str>,
) -> Result<PeopleGroup> {
    let name = required_name(name)?;
    let updated = conn.execute(
        "UPDATE people_group SET name = ?2, note = ?3 WHERE id = ?1",
        params![id.to_string(), name, clean_note(note)],
    )?;
    if updated == 0 {
        return Err(CoreError::GroupNotFound(id));
    }
    tracing::info!(%id, "people group updated");
    group(conn, id)
}

pub fn set_group_members(conn: &Connection, id: Uuid, members: &[Uuid]) -> Result<PeopleGroup> {
    group(conn, id)?;
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "DELETE FROM people_group_member WHERE group_id = ?1",
        params![id.to_string()],
    )?;
    for person in members {
        let found: Option<i64> = tx
            .query_row(
                "SELECT 1 FROM person WHERE id = ?1",
                params![person.to_string()],
                |row| row.get(0),
            )
            .optional()?;
        if found.is_none() {
            return Err(CoreError::PersonNotFound(*person));
        }
        tx.execute(
            "INSERT INTO people_group_member (group_id, person_id) VALUES (?1, ?2)",
            params![id.to_string(), person.to_string()],
        )?;
    }
    tx.commit()?;
    tracing::info!(%id, members = members.len(), "people group members saved");
    group(conn, id)
}

pub fn delete_group(conn: &Connection, id: Uuid) -> Result<()> {
    let removed = conn.execute(
        "DELETE FROM people_group WHERE id = ?1",
        params![id.to_string()],
    )?;
    if removed == 0 {
        return Err(CoreError::GroupNotFound(id));
    }
    tracing::info!(%id, "people group deleted");
    Ok(())
}

pub fn set_event_people(conn: &Connection, event_id: Uuid, people: &[Uuid]) -> Result<()> {
    catalog::event(conn, event_id)?;
    replace_links(
        conn,
        "DELETE FROM event_person WHERE event_id = ?1",
        "INSERT INTO event_person (event_id, person_id) VALUES (?1, ?2)",
        "SELECT 1 FROM person WHERE id = ?1",
        event_id,
        people,
        CoreError::PersonNotFound,
    )?;
    tracing::info!(%event_id, people = people.len(), "event people saved");
    Ok(())
}

pub fn set_event_groups(conn: &Connection, event_id: Uuid, groups: &[Uuid]) -> Result<()> {
    catalog::event(conn, event_id)?;
    replace_links(
        conn,
        "DELETE FROM event_group WHERE event_id = ?1",
        "INSERT INTO event_group (event_id, group_id) VALUES (?1, ?2)",
        "SELECT 1 FROM people_group WHERE id = ?1",
        event_id,
        groups,
        CoreError::GroupNotFound,
    )?;
    tracing::info!(%event_id, groups = groups.len(), "event groups saved");
    Ok(())
}

pub fn event_people(conn: &Connection, event_id: Uuid) -> Result<Vec<Uuid>> {
    id_list(
        conn,
        "SELECT person_id FROM event_person WHERE event_id = ?1",
        event_id,
    )
}

pub fn event_groups(conn: &Connection, event_id: Uuid) -> Result<Vec<Uuid>> {
    id_list(
        conn,
        "SELECT group_id FROM event_group WHERE event_id = ?1",
        event_id,
    )
}

pub fn list_albums(conn: &Connection) -> Result<Vec<AlbumSummary>> {
    crate::album_cache::ensure(conn)?;
    let mut statement = conn.prepare(
        "SELECT id, name, event_id, parent_id, date_mode,
                start_precision, start_year, start_month, start_day,
                end_precision, end_year, end_month, end_day, on_timeline,
                picture_count, shown_cover_id,
                first_precision, first_year, first_month, first_day,
                last_precision, last_year, last_month, last_day,
                tree_picture_count
         FROM album
         ORDER BY name COLLATE NOCASE, id",
    )?;
    let rows = statement
        .query_map([], |row| {
            let mode: String = row.get(4)?;
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, Option<String>>(3)?,
                layout::AlbumDateMode::parse(&mode).unwrap_or(layout::AlbumDateMode::Unknown),
                catalog::date_from_row(row, 5)?,
                catalog::date_from_row(row, 9)?,
                row.get::<_, i64>(13)? != 0,
                row.get::<_, i64>(14)? as u32,
                row.get::<_, Option<String>>(15)?,
                catalog::date_from_row(row, 16)?,
                catalog::date_from_row(row, 20)?,
                row.get::<_, i64>(24)? as u32,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    rows.into_iter()
        .map(
            |(
                id,
                name,
                event_id,
                parent_id,
                date_mode,
                stored_start,
                stored_end,
                on_timeline,
                picture_count,
                shown_cover,
                first,
                last,
                tree_picture_count,
            )| {
                let id = parse_id(&id)?;
                let event_id = event_id.as_deref().map(parse_id).transpose()?;
                let parent_id = parent_id.as_deref().map(parse_id).transpose()?;
                let (start, end) =
                    layout::album_display_range(date_mode, stored_start, stored_end, first, last);
                let cover = match shown_cover.as_deref() {
                    Some(cover_id) => catalog::picture_thumb(conn, parse_id(cover_id)?)?,
                    None => None,
                };
                Ok(AlbumSummary {
                    picture_count,
                    tree_picture_count,
                    cover,
                    parent_id,
                    event_id,
                    start,
                    end,
                    id,
                    name,
                    on_timeline,
                    dates_from_album: date_mode == layout::AlbumDateMode::Manual
                        && stored_start.is_some(),
                })
            },
        )
        .collect()
}

pub fn create_album(conn: &Connection, name: &str) -> Result<AlbumDetails> {
    create_child_album(conn, name, None)
}

pub fn create_child_album(
    conn: &Connection,
    name: &str,
    parent_id: Option<Uuid>,
) -> Result<AlbumDetails> {
    let name = required_name(name)?;
    if let Some(parent_id) = parent_id {
        album(conn, parent_id)?;
    }
    let id = Uuid::new_v4();
    conn.execute(
        "INSERT INTO album (id, name, parent_id, created_at) VALUES (?1, ?2, ?3, ?4)",
        params![
            id.to_string(),
            name,
            parent_id.map(|value| value.to_string()),
            now_unix()
        ],
    )?;
    crate::album_people::refresh(conn)?;
    tracing::info!(%id, parent = ?parent_id, "album created");
    album(conn, id)
}

pub fn rename_album(root: &Path, conn: &Connection, id: Uuid, name: &str) -> Result<AlbumDetails> {
    let name = required_name(name)?;
    let current = album(conn, id)?;
    refuse_reserved_root_folder(current.parent_id, current.on_timeline, &name)?;
    let updated = conn.execute(
        "UPDATE album SET name = ?2 WHERE id = ?1",
        params![id.to_string(), name],
    )?;
    if updated == 0 {
        return Err(CoreError::AlbumNotFound(id));
    }
    let _ = crate::reorganize::reorganize_album_tree(root, conn, id)?;
    album(conn, id)
}

/// Links the album to one event (several albums may share that event) without adding its pictures.
pub fn set_album_link(conn: &Connection, id: Uuid, event_id: Option<Uuid>) -> Result<AlbumDetails> {
    album(conn, id)?;
    if let Some(event_id) = event_id {
        catalog::event(conn, event_id)?;
    }
    conn.execute(
        "UPDATE album SET event_id = ?2 WHERE id = ?1",
        params![id.to_string(), event_id.map(|value| value.to_string())],
    )?;
    tracing::info!(%id, linked = event_id.is_some(), "album event link saved");
    album(conn, id)
}

pub fn set_album_pictures(
    root: &Path,
    conn: &Connection,
    id: Uuid,
    pictures: &[Uuid],
) -> Result<AlbumDetails> {
    album(conn, id)?;
    let previous = direct_pictures(conn, id)?;
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "UPDATE picture SET album_id = NULL WHERE album_id = ?1",
        params![id.to_string()],
    )?;
    tx.execute(
        "DELETE FROM album_picture WHERE album_id = ?1",
        params![id.to_string()],
    )?;
    for picture in pictures {
        if !catalog::picture_exists(&tx, *picture)? {
            return Err(CoreError::PictureNotFound(*picture));
        }
        // One home album per picture: clear other memberships.
        tx.execute(
            "DELETE FROM album_picture WHERE picture_id = ?1",
            params![picture.to_string()],
        )?;
        tx.execute(
            "INSERT INTO album_picture (album_id, picture_id) VALUES (?1, ?2)",
            params![id.to_string(), picture.to_string()],
        )?;
        tx.execute(
            "UPDATE picture SET album_id = ?1 WHERE id = ?2",
            params![id.to_string(), picture.to_string()],
        )?;
    }
    tx.commit()?;
    forget_absent_covers(conn)?;
    let mut touched: Vec<Uuid> = previous;
    for picture in pictures {
        if !touched.contains(picture) {
            touched.push(*picture);
        }
    }
    let _ = crate::reorganize::reorganize_pictures(root, conn, &touched)?;
    crate::album_people::refresh(conn)?;
    tracing::info!(%id, pictures = pictures.len(), "album pictures saved");
    album(conn, id)
}

/// Moves an album, with its subalbums and their files, to the library root (`None`) or
/// into another album. At the root it leaves the timeline; inside an album it takes that
/// album's timeline setting. Nothing changes when it is already there.
pub fn set_album_parent(
    root: &Path,
    conn: &Connection,
    id: Uuid,
    parent_id: Option<Uuid>,
) -> Result<AlbumDetails> {
    let current = album(conn, id)?;
    if parent_id == Some(id) {
        return Err(CoreError::RelationshipInvalid);
    }
    if parent_id == current.parent_id {
        return Ok(current);
    }
    let on_timeline = match parent_id {
        Some(parent_id) => album(conn, parent_id)?.on_timeline,
        None => false,
    };
    move_album(root, conn, id, parent_id, on_timeline)
}

/// Moves an album under `parent_id` with an explicit timeline setting.
pub(crate) fn move_album(
    root: &Path,
    conn: &Connection,
    id: Uuid,
    parent_id: Option<Uuid>,
    on_timeline: bool,
) -> Result<AlbumDetails> {
    let current = album(conn, id)?;
    if let Some(parent_id) = parent_id
        && album_is_descendant(conn, parent_id, id)?
    {
        return Err(CoreError::RelationshipCycle);
    }
    refuse_reserved_root_folder(parent_id, on_timeline, &current.name)?;
    conn.execute(
        "UPDATE album SET parent_id = ?2, on_timeline = ?3 WHERE id = ?1",
        params![
            id.to_string(),
            parent_id.map(|value| value.to_string()),
            i64::from(on_timeline)
        ],
    )?;
    let _ = crate::reorganize::reorganize_album_tree(root, conn, id)?;
    crate::album_people::refresh(conn)?;
    tracing::info!(%id, parent = ?parent_id, on_timeline, "album moved");
    album(conn, id)
}

pub fn set_album_dates(
    root: &Path,
    conn: &Connection,
    id: Uuid,
    mode: &str,
    start: Option<crate::dates::PartialDate>,
    end: Option<crate::dates::PartialDate>,
) -> Result<AlbumDetails> {
    album(conn, id)?;
    let mode = layout::AlbumDateMode::parse(mode).ok_or(CoreError::InvalidDate)?;
    let (sp, sy, sm, sd) = date_columns(start);
    let (ep, ey, em, ed) = date_columns(end);
    conn.execute(
        "UPDATE album SET date_mode = ?2,
                start_precision = ?3, start_year = ?4, start_month = ?5, start_day = ?6,
                end_precision = ?7, end_year = ?8, end_month = ?9, end_day = ?10
         WHERE id = ?1",
        params![
            id.to_string(),
            mode.as_str(),
            sp,
            sy,
            sm,
            sd,
            ep,
            ey,
            em,
            ed
        ],
    )?;
    let _ = crate::reorganize::reorganize_album_tree(root, conn, id)?;
    tracing::info!(%id, mode = mode.as_str(), "album dates saved");
    album(conn, id)
}

/// Optional clock times kept with a forced album start and end.
pub fn set_album_times(
    conn: &Connection,
    id: Uuid,
    start: Option<crate::dates::TimeOfDay>,
    end: Option<crate::dates::TimeOfDay>,
) -> Result<()> {
    album(conn, id)?;
    conn.execute(
        "UPDATE album SET start_time = ?2, end_time = ?3 WHERE id = ?1",
        params![
            id.to_string(),
            start.map(crate::dates::TimeOfDay::format),
            end.map(crate::dates::TimeOfDay::format)
        ],
    )?;
    tracing::debug!(%id, "album times saved");
    Ok(())
}

pub fn set_album_on_timeline(
    root: &Path,
    conn: &Connection,
    id: Uuid,
    on_timeline: bool,
) -> Result<AlbumDetails> {
    let current = album(conn, id)?;
    refuse_reserved_root_folder(current.parent_id, on_timeline, &current.name)?;
    conn.execute(
        "UPDATE album SET on_timeline = ?2 WHERE id = ?1",
        params![id.to_string(), if on_timeline { 1 } else { 0 }],
    )?;
    let _ = crate::reorganize::reorganize_album_tree(root, conn, id)?;
    tracing::info!(%id, on_timeline, "album timeline visibility saved");
    album(conn, id)
}

fn refuse_reserved_root_folder(
    parent_id: Option<Uuid>,
    on_timeline: bool,
    name: &str,
) -> Result<()> {
    if parent_id.is_some() || on_timeline {
        return Ok(());
    }
    if layout::reserved_root_album_folder(name) {
        return Err(CoreError::AlbumFolderReserved);
    }
    Ok(())
}

pub(crate) fn album_is_descendant(
    conn: &Connection,
    maybe_child: Uuid,
    ancestor: Uuid,
) -> Result<bool> {
    let mut current = Some(maybe_child);
    let mut guard = 0;
    while let Some(id) = current {
        if id == ancestor {
            return Ok(true);
        }
        guard += 1;
        if guard > 64 {
            return Err(CoreError::RelationshipCycle);
        }
        current = conn
            .query_row(
                "SELECT parent_id FROM album WHERE id = ?1",
                params![id.to_string()],
                |row| row.get::<_, Option<String>>(0),
            )
            .optional()?
            .flatten()
            .as_deref()
            .map(parse_id)
            .transpose()?;
    }
    Ok(false)
}

fn date_columns(
    date: Option<crate::dates::PartialDate>,
) -> (Option<&'static str>, Option<i32>, Option<u8>, Option<u8>) {
    match date {
        Some(value) => (
            Some(value.precision()),
            Some(value.year()),
            value.month_value(),
            value.day_value(),
        ),
        None => (None, None, None, None),
    }
}

pub fn set_album_events(conn: &Connection, id: Uuid, events: &[Uuid]) -> Result<AlbumDetails> {
    album(conn, id)?;
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "DELETE FROM album_event WHERE album_id = ?1",
        params![id.to_string()],
    )?;
    for event_id in events {
        catalog::event(&tx, *event_id)?;
        tx.execute(
            "INSERT INTO album_event (album_id, event_id) VALUES (?1, ?2)",
            params![id.to_string(), event_id.to_string()],
        )?;
    }
    tx.commit()?;
    forget_absent_covers(conn)?;
    crate::album_people::refresh(conn)?;
    tracing::info!(%id, events = events.len(), "album events saved");
    album(conn, id)
}

pub fn set_album_place(
    conn: &Connection,
    id: Uuid,
    place: Option<EventPlace<'_>>,
) -> Result<AlbumDetails> {
    album(conn, id)?;
    let located = place.is_some();
    let updated = match place {
        Some(place) => conn.execute(
            "UPDATE album SET latitude = ?2, longitude = ?3, location_precision = ?4,
                    place_location = ?5, place_city = ?6, place_region = ?7, place_country = ?8
             WHERE id = ?1",
            params![
                id.to_string(),
                place.latitude,
                place.longitude,
                place.precision,
                place.place.location,
                place.place.city,
                place.place.region,
                place.place.country,
            ],
        )?,
        None => conn.execute(
            "UPDATE album SET latitude = NULL, longitude = NULL, location_precision = NULL,
                    place_location = NULL, place_city = NULL, place_region = NULL, place_country = NULL
             WHERE id = ?1",
            params![id.to_string()],
        )?,
    };
    if updated == 0 {
        return Err(CoreError::AlbumNotFound(id));
    }
    tracing::info!(%id, located, "album location saved");
    album(conn, id)
}

pub fn album(conn: &Connection, id: Uuid) -> Result<AlbumDetails> {
    conn.query_row(
        "SELECT name, event_id, description, cover_picture_id, latitude, longitude, location_precision,
                place_location, place_city, place_region, place_country,
                parent_id, date_mode,
                start_precision, start_year, start_month, start_day,
                end_precision, end_year, end_month, end_day, on_timeline,
                start_time, end_time
         FROM album WHERE id = ?1",
        params![id.to_string()],
        |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, Option<String>>(1)?,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, Option<String>>(3)?,
                row.get::<_, Option<f64>>(4)?,
                row.get::<_, Option<f64>>(5)?,
                row.get::<_, Option<String>>(6)?,
                row.get::<_, Option<String>>(7)?,
                row.get::<_, Option<String>>(8)?,
                row.get::<_, Option<String>>(9)?,
                row.get::<_, Option<String>>(10)?,
                row.get::<_, Option<String>>(11)?,
                row.get::<_, String>(12)?,
                catalog::date_from_row(row, 13)?,
                catalog::date_from_row(row, 17)?,
                row.get::<_, i64>(21)? != 0,
                row.get::<_, Option<String>>(22)?,
                row.get::<_, Option<String>>(23)?,
            ))
        },
    )
    .optional()?
    .ok_or(CoreError::AlbumNotFound(id))
    .and_then(
        |(
            name,
            event_id,
            description,
            cover_picture_id,
            latitude,
            longitude,
            precision,
            location,
            city,
            region,
            country,
            parent_id,
            date_mode,
            start,
            end,
            on_timeline,
            start_time,
            end_time,
        )| {
            let cover_picture_id = cover_picture_id.as_deref().map(parse_id).transpose()?;
            let mode = layout::AlbumDateMode::parse(&date_mode).unwrap_or(layout::AlbumDateMode::Unknown);
            let (first, last) = crate::album_cache::home_date_bounds(conn, id)?;
            let (display_start, display_end) =
                layout::album_display_range(mode, start, end, first, last);
            let (start_time, end_time) = album_display_times(
                conn,
                id,
                mode,
                display_start,
                display_end,
                start_time.as_deref(),
                end_time.as_deref(),
            )?;
            let mut details = AlbumDetails {
                id,
                name,
                parent_id: parent_id.as_deref().map(parse_id).transpose()?,
                event_id: event_id.as_deref().map(parse_id).transpose()?,
                date_mode,
                start,
                end,
                display_start,
                display_end,
                start_time,
                end_time,
                pictures: Vec::new(),
                events: Vec::new(),
                description,
                cover_picture_id,
                cover: None,
                latitude,
                longitude,
                precision,
                place: PlaceName {
                    location,
                    city,
                    region,
                    country,
                },
                on_timeline,
            };
            details.pictures = direct_pictures(conn, id)?;
            details.events = id_list(
                conn,
                "SELECT event_id FROM album_event WHERE album_id = ?1",
                id,
            )?;
            details.cover = album_cover(conn, id)?;
            Ok(details)
        },
    )
}

fn album_display_times(
    conn: &Connection,
    id: Uuid,
    mode: layout::AlbumDateMode,
    start: Option<crate::dates::PartialDate>,
    end: Option<crate::dates::PartialDate>,
    stored_start: Option<&str>,
    stored_end: Option<&str>,
) -> Result<(
    Option<crate::dates::TimeOfDay>,
    Option<crate::dates::TimeOfDay>,
)> {
    if start.is_none() || start != end.or(start) {
        return Ok((None, None));
    }
    if mode == layout::AlbumDateMode::Manual {
        return Ok((
            stored_start.and_then(crate::dates::TimeOfDay::parse),
            stored_end.and_then(crate::dates::TimeOfDay::parse),
        ));
    }
    let first = home_picture_time(conn, id, true)?;
    let last = home_picture_time(conn, id, false)?;
    Ok((first, last))
}

fn home_picture_time(
    conn: &Connection,
    album_id: Uuid,
    earliest: bool,
) -> Result<Option<crate::dates::TimeOfDay>> {
    let order = if earliest { "ASC" } else { "DESC" };
    let sql = format!(
        "SELECT taken_time FROM picture
         WHERE album_id = ?1 AND date_year IS NOT NULL
         ORDER BY sort_key {order}, id {order}
         LIMIT 1"
    );
    let taken: Option<String> = conn
        .query_row(&sql, params![album_id.to_string()], |row| row.get(0))
        .optional()?
        .flatten();
    Ok(taken.as_deref().and_then(crate::dates::TimeOfDay::parse))
}

/// Adds pictures to an album without removing the ones already there.
pub fn add_album_pictures(
    root: &Path,
    conn: &Connection,
    id: Uuid,
    pictures: &[Uuid],
) -> Result<AlbumDetails> {
    album(conn, id)?;
    let tx = conn.unchecked_transaction()?;
    for picture in pictures {
        if !catalog::picture_exists(&tx, *picture)? {
            return Err(CoreError::PictureNotFound(*picture));
        }
        tx.execute(
            "DELETE FROM album_picture WHERE picture_id = ?1",
            params![picture.to_string()],
        )?;
        tx.execute(
            "INSERT INTO album_picture (album_id, picture_id) VALUES (?1, ?2)",
            params![id.to_string(), picture.to_string()],
        )?;
        tx.execute(
            "UPDATE picture SET album_id = ?1 WHERE id = ?2",
            params![id.to_string(), picture.to_string()],
        )?;
    }
    tx.commit()?;
    let _ = crate::reorganize::reorganize_pictures(root, conn, pictures)?;
    crate::album_people::refresh(conn)?;
    tracing::info!(%id, pictures = pictures.len(), "pictures added to album");
    album(conn, id)
}

/// Drops direct membership. Pictures that belong because a whole event is included stay.
pub fn remove_album_pictures(
    root: &Path,
    conn: &Connection,
    id: Uuid,
    pictures: &[Uuid],
) -> Result<AlbumDetails> {
    album(conn, id)?;
    let tx = conn.unchecked_transaction()?;
    for picture in pictures {
        tx.execute(
            "DELETE FROM album_picture WHERE album_id = ?1 AND picture_id = ?2",
            params![id.to_string(), picture.to_string()],
        )?;
        tx.execute(
            "UPDATE picture SET album_id = NULL WHERE id = ?1 AND album_id = ?2",
            params![picture.to_string(), id.to_string()],
        )?;
    }
    tx.commit()?;
    forget_absent_covers(conn)?;
    let _ = crate::reorganize::reorganize_pictures(root, conn, pictures)?;
    crate::album_people::refresh(conn)?;
    tracing::info!(%id, pictures = pictures.len(), "pictures removed from album");
    album(conn, id)
}

pub fn set_album_description(
    conn: &Connection,
    id: Uuid,
    description: Option<&str>,
) -> Result<AlbumDetails> {
    album(conn, id)?;
    let description = clean_text(description)?;
    conn.execute(
        "UPDATE album SET description = ?2 WHERE id = ?1",
        params![id.to_string(), description],
    )?;
    tracing::info!(%id, "album description saved");
    album(conn, id)
}

pub fn set_album_cover(
    conn: &Connection,
    id: Uuid,
    picture_id: Option<Uuid>,
) -> Result<AlbumDetails> {
    album(conn, id)?;
    if let Some(picture_id) = picture_id
        && !picture_in_album_tree(conn, id, picture_id)?
    {
        return Err(CoreError::PictureNotFound(picture_id));
    }
    conn.execute(
        "UPDATE album SET cover_picture_id = ?2 WHERE id = ?1",
        params![id.to_string(), picture_id.map(|value| value.to_string())],
    )?;
    crate::album_people::refresh(conn)?;
    tracing::info!(%id, chosen = picture_id.is_some(), "album cover saved");
    album(conn, id)
}

pub fn set_event_description(conn: &Connection, id: Uuid, description: Option<&str>) -> Result<()> {
    catalog::event(conn, id)?;
    let description = clean_text(description)?;
    conn.execute(
        "UPDATE event SET description = ?2 WHERE id = ?1",
        params![id.to_string(), description],
    )?;
    tracing::info!(%id, "event description saved");
    Ok(())
}

pub fn set_event_cover(conn: &Connection, id: Uuid, picture_id: Option<Uuid>) -> Result<()> {
    catalog::event(conn, id)?;
    if let Some(picture_id) = picture_id {
        let owner: String = conn
            .query_row(
                "SELECT event_id FROM picture WHERE id = ?1",
                params![picture_id.to_string()],
                |row| row.get(0),
            )
            .optional()?
            .ok_or(CoreError::PictureNotFound(picture_id))?;
        if parse_id(&owner)? != id {
            return Err(CoreError::PictureNotFound(picture_id));
        }
    }
    conn.execute(
        "UPDATE event SET cover_picture_id = ?2 WHERE id = ?1",
        params![id.to_string(), picture_id.map(|value| value.to_string())],
    )?;
    tracing::info!(%id, chosen = picture_id.is_some(), "event cover saved");
    Ok(())
}

/// Clears a stored cover once its picture no longer belongs to that album or event.
pub fn forget_absent_covers(conn: &Connection) -> Result<()> {
    conn.execute(
        "UPDATE event SET cover_picture_id = NULL
         WHERE cover_picture_id IS NOT NULL
           AND NOT EXISTS (
             SELECT 1 FROM picture p
             WHERE p.id = event.cover_picture_id AND p.event_id = event.id
           )",
        [],
    )?;
    conn.execute(
        &format!(
            "UPDATE album SET cover_picture_id = NULL
             WHERE cover_picture_id IS NOT NULL AND NOT {}",
            crate::album_cache::COVER_BELONGS
        ),
        [],
    )?;
    Ok(())
}

/// Pictures in the album: the ones added on their own, plus every picture of an included event.
pub fn album_picture_ids(conn: &Connection, id: Uuid) -> Result<Vec<Uuid>> {
    album(conn, id)?;
    let mut statement = conn.prepare(
        "SELECT picture_id FROM album_picture WHERE album_id = ?1
         UNION
         SELECT p.id FROM picture p
         JOIN album_event ae ON ae.event_id = p.event_id
         WHERE ae.album_id = ?1",
    )?;
    let ids = statement
        .query_map(params![id.to_string()], |row| row.get::<_, String>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    ids.into_iter().map(|value| parse_id(&value)).collect()
}

/// One album in a picture's album chain, with whether the picture belongs to it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PictureAlbum {
    pub id: Uuid,
    pub name: String,
    /// True when the picture is in the album directly or through an included event.
    pub member: bool,
}

/// The albums a picture belongs to: its home album and that album's parents, home album
/// first. The picture details show only this chain instead of every album in the library.
pub fn picture_albums(conn: &Connection, picture_id: Uuid) -> Result<Vec<PictureAlbum>> {
    let Some(start) = picture_home_album(conn, picture_id)? else {
        return Ok(Vec::new());
    };
    let mut albums = Vec::new();
    let mut current = Some(start);
    for _ in 0..64 {
        let Some(id) = current else { break };
        let Some((name, parent)) = album_chain_link(conn, id)? else {
            break;
        };
        albums.push(PictureAlbum {
            id,
            name,
            member: picture_in_album(conn, id, picture_id)?,
        });
        current = parent;
    }
    Ok(albums)
}

/// The album a picture is filed under: its home album, else any album it was added to.
fn picture_home_album(conn: &Connection, picture_id: Uuid) -> Result<Option<Uuid>> {
    let home: Option<String> = conn
        .query_row(
            "SELECT album_id FROM picture WHERE id = ?1",
            params![picture_id.to_string()],
            |row| row.get::<_, Option<String>>(0),
        )
        .optional()?
        .flatten();
    if let Some(home) = home {
        return Ok(parse_id(&home).ok());
    }
    let member: Option<String> = conn
        .query_row(
            "SELECT album_id FROM album_picture WHERE picture_id = ?1 LIMIT 1",
            params![picture_id.to_string()],
            |row| row.get(0),
        )
        .optional()?;
    Ok(member.and_then(|value| parse_id(&value).ok()))
}

/// An album's name and parent, or `None` once the album is gone.
fn album_chain_link(conn: &Connection, id: Uuid) -> Result<Option<(String, Option<Uuid>)>> {
    let row: Option<(String, Option<String>)> = conn
        .query_row(
            "SELECT name, parent_id FROM album WHERE id = ?1",
            params![id.to_string()],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;
    Ok(row.map(|(name, parent)| (name, parent.and_then(|value| parse_id(&value).ok()))))
}

pub fn keywords(conn: &Connection) -> Result<Vec<KeywordCount>> {
    let mut statement = conn.prepare(
        "SELECT keyword, COUNT(*) FROM picture_keyword
         GROUP BY keyword COLLATE NOCASE ORDER BY keyword COLLATE NOCASE",
    )?;
    let rows = statement
        .query_map([], |row| {
            Ok(KeywordCount {
                keyword: row.get(0)?,
                count: row.get::<_, i64>(1)? as u32,
            })
        })?
        .collect::<rusqlite::Result<_>>()?;
    Ok(rows)
}

pub fn preview_pictures(conn: &Connection, pictures: &[Uuid]) -> Result<DeletePreview> {
    Ok(DeletePreview {
        pictures: existing_count(conn, pictures)?,
        other_albums: albums_containing(conn, pictures, None)?,
        removed_albums: Vec::new(),
    })
}

pub fn preview_album(conn: &Connection, id: Uuid) -> Result<DeletePreview> {
    let details = album(conn, id)?;
    let pictures = album_picture_ids(conn, id)?;
    Ok(DeletePreview {
        pictures: pictures.len() as u32,
        other_albums: albums_containing(conn, &pictures, Some(id))?,
        removed_albums: vec![details.name],
    })
}

pub fn preview_event(conn: &Connection, id: Uuid) -> Result<DeletePreview> {
    catalog::event(conn, id)?;
    let pictures = catalog::event_picture_ids(conn, id)?;
    Ok(DeletePreview {
        pictures: pictures.len() as u32,
        other_albums: albums_containing(conn, &pictures, None)?,
        removed_albums: albums_only_for_event(conn, id)?
            .into_iter()
            .map(|(_, name)| name)
            .collect(),
    })
}

pub fn delete_pictures(
    root: &Path,
    thumbnails_dir: &Path,
    conn: &mut Connection,
    pictures: &[Uuid],
) -> Result<u32> {
    let total = u32::try_from(pictures.len()).unwrap_or(u32::MAX);
    if total > 0 {
        progress::report(0, total);
    }
    let mut removed = 0;
    for id in pictures {
        if !catalog::picture_exists(conn, *id)? {
            continue;
        }
        let video_root = crate::settings::video_library(conn)?;
        for version in catalog::versions(conn, *id)? {
            if let Some(relative) = crate::video::relative_path(&version.path) {
                if let Some(video_root) = video_root.as_deref() {
                    remove_library_file(video_root, relative);
                }
            } else {
                remove_library_file(root, &version.path);
            }
            let thumb = thumbnails::thumbnail_path(thumbnails_dir, version.id);
            let _ = std::fs::remove_file(thumb);
        }
        let _ = std::fs::remove_file(thumbnails::thumbnail_path(thumbnails_dir, *id));
        conn.execute("DELETE FROM picture WHERE id = ?1", params![id.to_string()])?;
        removed += 1;
        progress::report(removed, total);
        tracing::info!(picture = %id, "picture deleted");
    }
    let events = catalog::delete_empty_events(conn)?;
    crate::album_people::refresh(conn)?;
    tracing::debug!(pictures = removed, events, "delete finished");
    Ok(removed)
}

pub fn delete_album(
    root: &Path,
    thumbnails_dir: &Path,
    conn: &mut Connection,
    id: Uuid,
    remove_pictures: bool,
) -> Result<u32> {
    if !remove_pictures {
        let _ = album(conn, id)?;
        conn.execute("DELETE FROM album WHERE id = ?1", params![id.to_string()])?;
        crate::album_people::refresh(conn)?;
        tracing::info!(%id, "album deleted, pictures kept");
        return Ok(0);
    }
    let pictures = album_picture_ids(conn, id)?;
    let removed = delete_pictures(root, thumbnails_dir, conn, &pictures)?;
    conn.execute("DELETE FROM album WHERE id = ?1", params![id.to_string()])?;
    crate::album_people::refresh(conn)?;
    tracing::info!(%id, pictures = removed, "album deleted");
    Ok(removed)
}

/// Deletes an album that has no picture, no included event and no subalbum.
pub(crate) fn delete_unused_album(conn: &Connection, id: Uuid) -> Result<bool> {
    let deleted = conn.execute(
        "DELETE FROM album
          WHERE id = ?1
            AND NOT EXISTS (SELECT 1 FROM album_picture WHERE album_id = ?1)
            AND NOT EXISTS (SELECT 1 FROM album_event WHERE album_id = ?1)
            AND NOT EXISTS (SELECT 1 FROM album AS child WHERE child.parent_id = ?1)",
        params![id.to_string()],
    )?;
    if deleted == 0 {
        return Ok(false);
    }
    crate::album_people::refresh(conn)?;
    tracing::info!(%id, "unused album deleted");
    Ok(true)
}

/// Deletes the given albums that are unused, then each parent this leaves unused. Returns
/// how many were deleted.
pub(crate) fn delete_emptied_albums(conn: &Connection, albums: &[Uuid]) -> Result<u32> {
    let mut pending = albums.to_vec();
    let mut deleted = 0;
    // An album can only go after its subalbums. Each deletion puts its parent back in line.
    while let Some(id) = pending.pop() {
        let parent: Option<String> = conn
            .query_row(
                "SELECT parent_id FROM album WHERE id = ?1",
                params![id.to_string()],
                |row| row.get(0),
            )
            .optional()?
            .flatten();
        if !delete_unused_album(conn, id)? {
            continue;
        }
        deleted += 1;
        if let Some(parent) = parent {
            pending.push(parse_id(&parent)?);
        }
    }
    Ok(deleted)
}

pub fn delete_event(
    root: &Path,
    thumbnails_dir: &Path,
    conn: &mut Connection,
    id: Uuid,
) -> Result<u32> {
    catalog::event(conn, id)?;
    let doomed = albums_only_for_event(conn, id)?;
    let pictures = catalog::event_picture_ids(conn, id)?;
    let removed = delete_pictures(root, thumbnails_dir, conn, &pictures)?;
    conn.execute("DELETE FROM event WHERE id = ?1", params![id.to_string()])?;
    for (album_id, _) in &doomed {
        conn.execute(
            "DELETE FROM album WHERE id = ?1",
            params![album_id.to_string()],
        )?;
    }
    crate::album_people::refresh(conn)?;
    tracing::info!(%id, pictures = removed, albums = doomed.len(), "event deleted");
    Ok(removed)
}

fn albums_only_for_event(conn: &Connection, event_id: Uuid) -> Result<Vec<(Uuid, String)>> {
    let mut statement = conn.prepare(
        "SELECT a.id, a.name FROM album a
         WHERE (a.event_id = ?1 OR EXISTS (
                    SELECT 1 FROM album_event ae WHERE ae.album_id = a.id AND ae.event_id = ?1))
           AND NOT EXISTS (
                SELECT 1 FROM album_picture ap
                JOIN picture p ON p.id = ap.picture_id
                WHERE ap.album_id = a.id AND p.event_id != ?1)
           AND NOT EXISTS (
                SELECT 1 FROM album_event ae WHERE ae.album_id = a.id AND ae.event_id != ?1)
         ORDER BY name COLLATE NOCASE",
    )?;
    let rows = statement
        .query_map(params![event_id.to_string()], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    rows.into_iter()
        .map(|(id, name)| Ok((parse_id(&id)?, name)))
        .collect()
}

fn albums_containing(
    conn: &Connection,
    pictures: &[Uuid],
    except: Option<Uuid>,
) -> Result<Vec<String>> {
    if pictures.is_empty() {
        return Ok(Vec::new());
    }
    let marks = vec!["?"; pictures.len()].join(", ");
    let mut sql = format!(
        "SELECT DISTINCT a.name FROM album a
         WHERE (EXISTS (SELECT 1 FROM album_picture ap
                        WHERE ap.album_id = a.id AND ap.picture_id IN ({marks}))
            OR EXISTS (SELECT 1 FROM album_event ae
                       JOIN picture p ON p.event_id = ae.event_id
                       WHERE ae.album_id = a.id AND p.id IN ({marks})))"
    );
    let mut args = pictures
        .iter()
        .map(|id| id.to_string())
        .chain(pictures.iter().map(|id| id.to_string()))
        .collect::<Vec<_>>();
    if let Some(album) = except {
        sql.push_str(" AND a.id != ?");
        args.push(album.to_string());
    }
    sql.push_str(" ORDER BY a.name COLLATE NOCASE");
    let mut statement = conn.prepare(&sql)?;
    let names = statement
        .query_map(rusqlite::params_from_iter(args.iter()), |row| row.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    Ok(names)
}

fn existing_count(conn: &Connection, pictures: &[Uuid]) -> Result<u32> {
    let mut count = 0;
    for id in pictures {
        if catalog::picture_exists(conn, *id)? {
            count += 1;
        }
    }
    Ok(count)
}

fn remove_library_file(root: &Path, relative: &str) {
    let Some(path) = inside_library(root, relative) else {
        tracing::warn!(relative, "skipped a picture path outside the library");
        return;
    };
    if path.is_file()
        && let Err(error) = std::fs::remove_file(&path)
    {
        tracing::error!(path = %path.display(), %error, "could not delete a library file");
        return;
    }
    for sidecar in [metadata::sidecar_path(&path), path.with_extension("xmp")] {
        if sidecar.is_file() {
            let _ = std::fs::remove_file(sidecar);
        }
    }
    remove_empty_folders(root, path.parent().unwrap_or(root));
}

fn inside_library(root: &Path, relative: &str) -> Option<PathBuf> {
    if relative.split('/').any(|part| part == ".." || part == ".") {
        return None;
    }
    let path = layout::library_path(root, relative);
    path.starts_with(root).then_some(path)
}

fn remove_empty_folders(root: &Path, folder: &Path) {
    let mut current = Some(folder);
    while let Some(dir) = current.filter(|dir| *dir != root && dir.starts_with(root)) {
        if !dir.exists() {
            current = dir.parent();
            continue;
        }
        let empty = std::fs::read_dir(dir).is_ok_and(|mut entries| entries.next().is_none());
        if !empty || std::fs::remove_dir(dir).is_err() {
            return;
        }
        current = dir.parent();
    }
}

fn group(conn: &Connection, id: Uuid) -> Result<PeopleGroup> {
    conn.query_row(
        "SELECT name, note FROM people_group WHERE id = ?1",
        params![id.to_string()],
        |row| Ok((row.get::<_, String>(0)?, row.get::<_, Option<String>>(1)?)),
    )
    .optional()?
    .ok_or(CoreError::GroupNotFound(id))
    .and_then(|(name, note)| {
        Ok(PeopleGroup {
            members: member_ids(conn, id)?,
            id,
            name,
            note,
        })
    })
}

fn member_ids(conn: &Connection, id: Uuid) -> Result<Vec<Uuid>> {
    id_list(
        conn,
        "SELECT person_id FROM people_group_member WHERE group_id = ?1",
        id,
    )
}

fn direct_pictures(conn: &Connection, id: Uuid) -> Result<Vec<Uuid>> {
    id_list(
        conn,
        "SELECT picture_id FROM album_picture WHERE album_id = ?1",
        id,
    )
}

fn id_list(conn: &Connection, sql: &str, id: Uuid) -> Result<Vec<Uuid>> {
    let mut statement = conn.prepare(sql)?;
    let ids = statement
        .query_map(params![id.to_string()], |row| row.get::<_, String>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    ids.into_iter().map(|value| parse_id(&value)).collect()
}

fn replace_links(
    conn: &Connection,
    delete_sql: &str,
    insert_sql: &str,
    exists_sql: &str,
    event_id: Uuid,
    ids: &[Uuid],
    missing: impl Fn(Uuid) -> CoreError,
) -> Result<()> {
    let tx = conn.unchecked_transaction()?;
    tx.execute(delete_sql, params![event_id.to_string()])?;
    for id in ids {
        let found: Option<i64> = tx
            .query_row(exists_sql, params![id.to_string()], |row| row.get(0))
            .optional()?;
        if found.is_none() {
            return Err(missing(*id));
        }
        tx.execute(insert_sql, params![event_id.to_string(), id.to_string()])?;
    }
    tx.commit()?;
    Ok(())
}

fn album_cover(conn: &Connection, id: Uuid) -> Result<Option<catalog::PictureThumb>> {
    let chosen: Option<String> = conn
        .query_row(
            "SELECT cover_picture_id FROM album WHERE id = ?1",
            params![id.to_string()],
            |row| row.get(0),
        )
        .optional()?
        .flatten();
    if let Some(chosen) = chosen {
        let picture_id = parse_id(&chosen)?;
        if picture_in_album_tree(conn, id, picture_id)? {
            return picture_thumb(conn, picture_id);
        }
    }
    if let Some(newest) = newest_album_picture(conn, id)? {
        return Ok(Some(newest));
    }
    match crate::album_cache::shown_cover(conn, id)? {
        Some(borrowed) => picture_thumb(conn, borrowed),
        None => Ok(None),
    }
}

/// True when the picture belongs to the album or to one of its subalbums, at any depth.
fn picture_in_album_tree(conn: &Connection, album_id: Uuid, picture_id: Uuid) -> Result<bool> {
    let mut pending = vec![album_id];
    let mut seen = HashSet::new();
    while let Some(id) = pending.pop() {
        if !seen.insert(id) {
            continue;
        }
        if picture_in_album(conn, id, picture_id)? {
            return Ok(true);
        }
        pending.extend(crate::album_cache::subalbum_ids(conn, id)?);
    }
    Ok(false)
}

fn picture_in_album(conn: &Connection, album_id: Uuid, picture_id: Uuid) -> Result<bool> {
    let found: Option<i64> = conn
        .query_row(
            "SELECT 1 FROM picture p WHERE p.id = ?2 AND (
                EXISTS (SELECT 1 FROM album_picture ap WHERE ap.album_id = ?1 AND ap.picture_id = p.id)
                OR EXISTS (SELECT 1 FROM album_event ae WHERE ae.album_id = ?1 AND ae.event_id = p.event_id)
             )",
            params![album_id.to_string(), picture_id.to_string()],
            |row| row.get(0),
        )
        .optional()?;
    Ok(found.is_some())
}

fn newest_album_picture(conn: &Connection, id: Uuid) -> Result<Option<catalog::PictureThumb>> {
    let picture_id: Option<String> = conn
        .query_row(
            "SELECT p.id FROM picture p
             WHERE EXISTS (SELECT 1 FROM album_picture ap WHERE ap.album_id = ?1 AND ap.picture_id = p.id)
                OR EXISTS (SELECT 1 FROM album_event ae WHERE ae.album_id = ?1 AND ae.event_id = p.event_id)
             ORDER BY p.sort_key IS NULL, p.sort_key DESC, p.imported_at DESC, p.id
             LIMIT 1",
            params![id.to_string()],
            |row| row.get(0),
        )
        .optional()?;
    match picture_id {
        Some(picture_id) => catalog::picture_thumb(conn, parse_id(&picture_id)?),
        None => Ok(None),
    }
}

fn picture_thumb(conn: &Connection, id: Uuid) -> Result<Option<catalog::PictureThumb>> {
    catalog::picture_thumb(conn, id)
}

fn required_name(name: &str) -> Result<String> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > NAME_MAX {
        return Err(CoreError::InvalidName);
    }
    Ok(name.to_owned())
}

fn clean_text(text: Option<&str>) -> Result<Option<String>> {
    let Some(text) = text.map(str::trim).filter(|value| !value.is_empty()) else {
        return Ok(None);
    };
    if text.chars().count() > TEXT_MAX {
        return Err(CoreError::InvalidName);
    }
    Ok(Some(text.to_owned()))
}

fn clean_note(note: Option<&str>) -> Option<String> {
    note.map(str::trim)
        .filter(|text| !text.is_empty())
        .map(str::to_owned)
}

fn parse_id(text: &str) -> Result<Uuid> {
    Uuid::parse_str(text).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(error))
            .into()
    })
}

#[cfg(test)]
mod tests {
    use std::fs;

    use crate::catalog::{self, NewPicture, NewVersion};
    use crate::dates::PartialDate;
    use crate::db::open_in_memory;
    use crate::formats::Format;
    use crate::geo::{self, MapFilter};
    use crate::layout::{self, EventKey};
    use crate::metadata::PlaceName;

    use super::*;

    fn add_picture(conn: &mut Connection, folder: &str, year: i32, hash: &str) -> Uuid {
        let key = EventKey {
            date: PartialDate::day(year, 6, 1),
            label: Some("Trip".into()),
        };
        let event_id = catalog::find_or_create_event(conn, &key, folder).unwrap();
        let id = Uuid::new_v4();
        catalog::insert_picture(
            conn,
            &NewPicture {
                id,
                event_id,
                date: PartialDate::day(year, 6, 1),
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
                picture_id: id,
                path: &format!("{folder}/{hash}.jpg"),
                format: Format::Jpeg,
                image_hash: hash,
                file_hash: hash,
                file_size: 1,
                dimensions: None,
                orientation: None,
                source_path: Some("C:/import/source.jpg"),
                file_modified: Some(1),
                kind: "original",
                tool: None,
                notes: None,
                perceptual_hash: None,
            },
        )
        .unwrap();
        id
    }

    fn person(conn: &Connection, name: &str) -> Uuid {
        let id = Uuid::new_v4();
        conn.execute(
            "INSERT INTO person (id, display_name, given_name, nicknames, created_at)
             VALUES (?1, ?2, ?2, '[]', 0)",
            params![id.to_string(), name],
        )
        .unwrap();
        id
    }

    #[test]
    fn list_albums_includes_effective_start() {
        let mut conn = open_in_memory().unwrap();
        let picture = add_picture(&mut conn, "2020/2020-06-01 Trip", 2020, "pic");
        let album = create_album(&conn, "Family").unwrap();
        set_album_pictures(Path::new("."), &conn, album.id, &[picture]).unwrap();
        set_album_dates(Path::new("."), &conn, album.id, "from_pictures", None, None).unwrap();
        let listed = list_albums(&conn).unwrap();
        let summary = listed.iter().find(|item| item.id == album.id).unwrap();
        assert_eq!(summary.start, PartialDate::day(2020, 6, 1));
        assert_eq!(summary.end, PartialDate::day(2020, 6, 1));
        assert!(summary.on_timeline);
        assert!(!summary.dates_from_album);
        set_album_dates(
            Path::new("."),
            &conn,
            album.id,
            "manual",
            PartialDate::day(2019, 1, 1),
            None,
        )
        .unwrap();
        let listed = list_albums(&conn).unwrap();
        let summary = listed.iter().find(|item| item.id == album.id).unwrap();
        assert!(summary.dates_from_album);
        assert_eq!(summary.start, PartialDate::day(2019, 1, 1));
    }

    #[test]
    fn picture_albums_lists_the_home_album_and_its_parents() {
        let mut conn = open_in_memory().unwrap();
        let picture = add_picture(&mut conn, "2020/2020-06-01 Trip", 2020, "pic");
        let root = create_album(&conn, "Family").unwrap();
        let middle = create_child_album(&conn, "2020s", Some(root.id)).unwrap();
        let leaf = create_child_album(&conn, "Trip", Some(middle.id)).unwrap();
        set_album_pictures(Path::new("."), &conn, leaf.id, &[picture]).unwrap();

        let albums = picture_albums(&conn, picture).unwrap();
        let ids: Vec<Uuid> = albums.iter().map(|album| album.id).collect();
        assert_eq!(ids, vec![leaf.id, middle.id, root.id]);
        assert!(albums[0].member);
        assert!(!albums[1].member);
        assert!(!albums[2].member);
    }

    #[test]
    fn picture_albums_is_empty_for_a_loose_picture() {
        let mut conn = open_in_memory().unwrap();
        let picture = add_picture(&mut conn, "2020/2020-06-01 Trip", 2020, "pic");
        assert!(picture_albums(&conn, picture).unwrap().is_empty());
    }

    #[test]
    fn album_can_be_left_off_the_timeline() {
        let conn = open_in_memory().unwrap();
        let album = create_album(&conn, "Scans").unwrap();
        assert!(album.on_timeline);
        let album = set_album_on_timeline(Path::new("."), &conn, album.id, false).unwrap();
        assert!(!album.on_timeline);
        let listed = list_albums(&conn).unwrap();
        assert!(
            !listed
                .iter()
                .find(|item| item.id == album.id)
                .unwrap()
                .on_timeline
        );
        let album = set_album_on_timeline(Path::new("."), &conn, album.id, true).unwrap();
        assert!(album.on_timeline);
    }

    #[test]
    fn not_on_timeline_albums_live_at_the_library_root_by_name() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let source = root.join("2020").join("2020-06-01 Trip");
        fs::create_dir_all(&source).unwrap();
        fs::write(source.join("pic.jpg"), b"pic").unwrap();
        fs::write(source.join("box.jpg"), b"box").unwrap();

        let mut conn = open_in_memory().unwrap();
        let picture = add_picture(&mut conn, "2020/2020-06-01 Trip", 2020, "pic");
        let nested = add_picture(&mut conn, "2020/2020-06-01 Trip", 2020, "box");
        let album = create_album(&conn, "Photo Scans").unwrap();
        set_album_dates(
            root,
            &conn,
            album.id,
            "manual",
            PartialDate::day(2020, 6, 1),
            None,
        )
        .unwrap();
        set_album_pictures(root, &conn, album.id, &[picture]).unwrap();
        assert!(
            root.join("2020")
                .join("2020-06-01 Photo Scans")
                .join("pic.jpg")
                .is_file()
        );

        set_album_on_timeline(root, &conn, album.id, false).unwrap();
        assert!(root.join("Photo Scans").join("pic.jpg").is_file());
        assert_eq!(version_path(&conn, picture), "Photo Scans/pic.jpg");

        let child = create_child_album(&conn, "Box 1", Some(album.id)).unwrap();
        set_album_dates(
            root,
            &conn,
            child.id,
            "manual",
            PartialDate::day(2020, 6, 1),
            None,
        )
        .unwrap();
        set_album_pictures(root, &conn, child.id, &[nested]).unwrap();
        assert!(
            root.join("Photo Scans")
                .join("Box 1")
                .join("box.jpg")
                .is_file()
        );
        assert_eq!(version_path(&conn, nested), "Photo Scans/Box 1/box.jpg");

        set_album_on_timeline(root, &conn, album.id, true).unwrap();
        assert!(
            root.join("2020")
                .join("2020-06-01 Photo Scans")
                .join("pic.jpg")
                .is_file()
        );
        assert!(
            root.join("2020")
                .join("2020-06-01 Photo Scans")
                .join("2020-06-01 Box 1")
                .join("box.jpg")
                .is_file()
        );
    }

    #[test]
    fn moving_an_album_moves_its_files_and_sets_the_timeline() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let source = root.join("2020").join("2020-06-01 Trip");
        fs::create_dir_all(&source).unwrap();
        fs::write(source.join("pic.jpg"), b"pic").unwrap();
        let mut conn = open_in_memory().unwrap();
        let picture = add_picture(&mut conn, "2020/2020-06-01 Trip", 2020, "pic");
        let parent = create_album(&conn, "Family").unwrap();
        let child = create_child_album(&conn, "Box", Some(parent.id)).unwrap();
        let inner = create_child_album(&conn, "Inner", Some(child.id)).unwrap();
        set_album_pictures(root, &conn, inner.id, &[picture]).unwrap();

        let moved = set_album_parent(root, &conn, child.id, None).unwrap();
        assert_eq!(moved.parent_id, None);
        assert!(!moved.on_timeline);
        assert_eq!(version_path(&conn, picture), "Box/Inner/pic.jpg");
        assert!(root.join("Box").join("Inner").join("pic.jpg").is_file());

        set_album_on_timeline(root, &conn, child.id, true).unwrap();
        let same = set_album_parent(root, &conn, child.id, None).unwrap();
        assert!(same.on_timeline, "already at the root, nothing changes");

        set_album_on_timeline(root, &conn, child.id, false).unwrap();
        let back = set_album_parent(root, &conn, child.id, Some(parent.id)).unwrap();
        assert_eq!(back.parent_id, Some(parent.id));
        assert!(back.on_timeline, "takes the setting of the new parent");
        assert!(root.join(version_path(&conn, picture)).is_file());

        let error = set_album_parent(root, &conn, parent.id, Some(inner.id)).unwrap_err();
        assert!(matches!(error, CoreError::RelationshipCycle));
    }

    #[test]
    fn reserved_root_names_are_refused_when_an_album_leaves_the_timeline() {
        let conn = open_in_memory().unwrap();
        let album = create_album(&conn, "2007").unwrap();
        let error = set_album_on_timeline(Path::new("."), &conn, album.id, false).unwrap_err();
        assert!(matches!(error, CoreError::AlbumFolderReserved));
        assert!(album_on_timeline(&conn, album.id));
    }

    fn version_path(conn: &Connection, picture: Uuid) -> String {
        conn.query_row(
            "SELECT path FROM version WHERE picture_id = ?1",
            params![picture.to_string()],
            |row| row.get(0),
        )
        .unwrap()
    }

    fn album_on_timeline(conn: &Connection, id: Uuid) -> bool {
        conn.query_row(
            "SELECT on_timeline FROM album WHERE id = ?1",
            params![id.to_string()],
            |row| row.get::<_, i64>(0),
        )
        .unwrap()
            != 0
    }

    #[test]
    fn an_album_cover_is_the_latest_picture_until_one_is_chosen() {
        let mut conn = open_in_memory().unwrap();
        let older = add_picture(&mut conn, "2020/2020-06-01 Trip", 2020, "old");
        let newer = add_picture(&mut conn, "2024/2024-06-01 Trip", 2024, "new");
        let album = create_album(&conn, "Family").unwrap();
        let album = set_album_pictures(Path::new("."), &conn, album.id, &[older, newer]).unwrap();
        assert_eq!(album.cover.as_ref().map(|cover| cover.id), Some(newer));
        assert_eq!(album.cover_picture_id, None);
        assert_eq!(album.description, None);

        let album = set_album_description(&conn, album.id, Some("  Summer  ")).unwrap();
        assert_eq!(album.description.as_deref(), Some("Summer"));
        let album = set_album_cover(&conn, album.id, Some(older)).unwrap();
        assert_eq!(album.cover.as_ref().map(|cover| cover.id), Some(older));

        let album = set_album_pictures(Path::new("."), &conn, album.id, &[newer]).unwrap();
        assert_eq!(album.cover.as_ref().map(|cover| cover.id), Some(newer));
        assert_eq!(album.cover_picture_id, None);

        let event_id = catalog::event_id_by_folder(&conn, "2024/2024-06-01 Trip")
            .unwrap()
            .unwrap();
        set_event_cover(&conn, event_id, Some(newer)).unwrap();
        set_event_description(&conn, event_id, Some("The trip")).unwrap();
        let event = catalog::event(&conn, event_id).unwrap();
        assert_eq!(event.label.as_deref(), Some("Trip"));
        let shown = catalog::gallery(&conn)
            .unwrap()
            .into_iter()
            .find(|item| item.id == event_id)
            .unwrap();
        assert_eq!(shown.cover_picture_id, Some(newer));
        assert_eq!(shown.description.as_deref(), Some("The trip"));
    }

    #[test]
    fn an_assigned_event_without_pictures_is_kept() {
        let conn = open_in_memory().unwrap();
        let event_id = catalog::find_or_create_event(
            &conn,
            &EventKey {
                date: PartialDate::day(2024, 1, 1),
                label: Some("Wedding".into()),
            },
            "2024/2024-01-01 Wedding",
        )
        .unwrap();
        let rose = person(&conn, "Rose");
        set_event_people(&conn, event_id, &[rose]).unwrap();
        assert_eq!(catalog::delete_empty_events(&conn).unwrap(), 0);
        let gallery = catalog::gallery(&conn).unwrap();
        assert_eq!(gallery.len(), 1);
        assert!(gallery[0].pictures.is_empty());
    }

    #[test]
    fn an_album_can_hold_pictures_and_a_whole_event() {
        let mut conn = open_in_memory().unwrap();
        let first = add_picture(&mut conn, "2020/2020-06-01 Trip", 2020, "aaa");
        let second = add_picture(&mut conn, "2021/2021-06-01 Trip", 2021, "bbb");
        let event_id = catalog::picture_details(&conn, second).unwrap().event_id;
        let album = create_album(&conn, "Family").unwrap();
        set_album_pictures(Path::new("."), &conn, album.id, &[first]).unwrap();
        set_album_events(&conn, album.id, &[event_id]).unwrap();
        let mut ids = album_picture_ids(&conn, album.id).unwrap();
        ids.sort();
        let mut expected = vec![first, second];
        expected.sort();
        assert_eq!(ids, expected);
        let path = catalog::picture_details(&conn, first).unwrap().versions[0]
            .path
            .clone();
        assert!(path.contains("2020"));
    }

    #[test]
    fn album_location_is_only_a_fallback() {
        let mut conn = open_in_memory().unwrap();
        let bare = add_picture(&mut conn, "2020/2020-06-01 Trip", 2020, "aaa");
        let owned = add_picture(&mut conn, "2020/2020-06-01 Trip", 2020, "bbb");
        conn.execute(
            "UPDATE picture SET latitude = 10, longitude = 20 WHERE id = ?1",
            params![owned.to_string()],
        )
        .unwrap();
        let album = create_album(&conn, "Vittel").unwrap();
        set_album_pictures(Path::new("."), &conn, album.id, &[bare, owned]).unwrap();
        let place = PlaceName {
            country: Some("France".into()),
            city: Some("Vittel".into()),
            ..PlaceName::default()
        };
        set_album_place(
            &conn,
            album.id,
            Some(EventPlace {
                latitude: 48.2,
                longitude: 5.9,
                precision: "city",
                place: &place,
            }),
        )
        .unwrap();
        let view = geo::map_pictures(&conn, &MapFilter::default()).unwrap();
        let bare_pin = view.pictures.iter().find(|p| p.id == bare).unwrap();
        let owned_pin = view.pictures.iter().find(|p| p.id == owned).unwrap();
        assert_eq!(bare_pin.latitude, Some(48.2));
        assert_eq!(owned_pin.latitude, Some(10.0));
    }

    #[test]
    fn deleting_a_picture_removes_only_library_files() {
        let root = std::env::temp_dir().join(format!("memora-delete-{}", Uuid::new_v4()));
        let thumbs = root.join("thumbs");
        fs::create_dir_all(&thumbs).unwrap();
        let mut conn = open_in_memory().unwrap();
        let id = add_picture(&mut conn, "2020/2020-06-01 Trip", 2020, "aaa");
        let relative = catalog::picture_details(&conn, id).unwrap().versions[0]
            .path
            .clone();
        let library_file = layout::library_path(&root, &relative);
        fs::create_dir_all(library_file.parent().unwrap()).unwrap();
        fs::write(&library_file, b"picture").unwrap();
        let outside = root
            .parent()
            .unwrap()
            .join(format!("memora-source-{}.jpg", id));
        fs::write(&outside, b"source").unwrap();
        delete_pictures(&root, &thumbs, &mut conn, &[id]).unwrap();
        assert!(!library_file.exists());
        assert!(outside.exists());
        assert!(!catalog::picture_exists(&conn, id).unwrap());
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_file(&outside);
    }

    #[test]
    fn deleting_an_event_removes_an_album_that_only_contained_it() {
        let mut conn = open_in_memory().unwrap();
        let picture = add_picture(&mut conn, "2020/2020-06-01 Trip", 2020, "aaa");
        let event_id = catalog::picture_details(&conn, picture).unwrap().event_id;
        let created = create_album(&conn, "Wedding").unwrap();
        set_album_link(&conn, created.id, Some(event_id)).unwrap();
        let root = std::env::temp_dir().join(format!("memora-event-{}", Uuid::new_v4()));
        let removed = delete_event(&root, &root, &mut conn, event_id).unwrap();
        assert_eq!(removed, 1);
        assert!(album(&conn, created.id).is_err());
        assert!(catalog::event(&conn, event_id).is_err());
    }

    #[test]
    fn an_event_end_does_not_rename_its_folder() {
        let conn = open_in_memory().unwrap();
        let event_id = catalog::find_or_create_event(
            &conn,
            &EventKey {
                date: PartialDate::day(2024, 7, 1),
                label: Some("Holiday".into()),
            },
            "2024/2024-07-01 Holiday",
        )
        .unwrap();
        catalog::set_event_end(&conn, event_id, PartialDate::day(2024, 7, 14)).unwrap();
        let event = catalog::event(&conn, event_id).unwrap();
        assert_eq!(event.end, PartialDate::day(2024, 7, 14));
        assert_eq!(event.folder, "2024/2024-07-01 Holiday");
        assert!(catalog::set_event_end(&conn, event_id, PartialDate::day(2024, 6, 1)).is_err());
    }
}
