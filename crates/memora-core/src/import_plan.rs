//! Draft albums for an import, applied when the Albums step is confirmed.

use std::collections::HashMap;
use std::path::Path;

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::catalog::{self, PictureThumb};
use crate::dates::{self, FolderDates, PartialDate, TimeOfDay};
use crate::error::{CoreError, Result};
use crate::geo::{self, PlaceRequest};
use crate::metadata::LocationPrecision;
use crate::organize::{self, AlbumSummary};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportAlbumBoard {
    pub albums: Vec<PlanAlbumView>,
    pub loose: Vec<Uuid>,
    pub existing: Vec<AlbumSummary>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanAlbumView {
    pub id: Uuid,
    pub name: String,
    pub parent_plan_id: Option<Uuid>,
    pub parent_album_id: Option<Uuid>,
    pub existing_album_id: Option<Uuid>,
    #[serde(skip)]
    pub created_album_id: Option<Uuid>,
    pub on_timeline: bool,
    pub picture_ids: Vec<Uuid>,
    pub cover: Option<PictureThumb>,
    pub adding: bool,
    pub latitude: Option<f64>,
    pub longitude: Option<f64>,
    pub precision: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportDateBoard {
    pub albums: Vec<PlanDateView>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanDateView {
    pub id: Uuid,
    pub name: String,
    pub picture_count: u32,
    pub folder_start: Option<PartialDate>,
    pub folder_end: Option<PartialDate>,
    pub picture_start: Option<PartialDate>,
    pub picture_end: Option<PartialDate>,
    pub correspond: bool,
    pub existing: bool,
    pub date_mode: String,
    pub start: Option<PartialDate>,
    pub end: Option<PartialDate>,
    pub start_time: Option<TimeOfDay>,
    pub end_time: Option<TimeOfDay>,
    pub picture_start_time: Option<TimeOfDay>,
    pub picture_end_time: Option<TimeOfDay>,
    pub midnight_count: u32,
    pub clear_times: bool,
    pub file_date_mode: String,
    pub file_date: Option<PartialDate>,
    pub days: Vec<PlanDayView>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanDayView {
    pub date: Option<PartialDate>,
    pub picture_ids: Vec<Uuid>,
    pub forced_date: Option<PartialDate>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanAlbumEdit {
    pub id: Uuid,
    pub name: String,
    pub on_timeline: bool,
    pub latitude: Option<f64>,
    pub longitude: Option<f64>,
    pub precision: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanDateEdit {
    pub id: Uuid,
    pub date_mode: String,
    pub start: Option<PartialDate>,
    pub end: Option<PartialDate>,
    pub start_time: Option<TimeOfDay>,
    pub end_time: Option<TimeOfDay>,
    pub clear_times: bool,
    pub file_date_mode: String,
    pub file_date: Option<PartialDate>,
    #[serde(default)]
    pub clear_day_dates: bool,
    #[serde(default)]
    pub day_picture_ids: Vec<Uuid>,
    pub day_date: Option<PartialDate>,
}

/// Builds the default album plan from import folders when none exists yet.
pub fn ensure_plan(conn: &Connection, batch_id: Uuid) -> Result<()> {
    let planned: i64 = conn.query_row(
        "SELECT COUNT(*) FROM import_plan_picture WHERE batch_id = ?1",
        params![batch_id.to_string()],
        |row| row.get(0),
    )?;
    if planned > 0 {
        return Ok(());
    }
    let items = batch_items(conn, batch_id)?;
    if items.is_empty() {
        return Ok(());
    }
    for (picture_id, _, _) in &items {
        conn.execute(
            "INSERT INTO import_plan_picture (batch_id, picture_id, plan_album_id)
             VALUES (?1, ?2, NULL)",
            params![batch_id.to_string(), picture_id.to_string()],
        )?;
    }
    let mut suggestions = batch_suggestions(conn, batch_id)?;
    suggestions.sort_by_key(|row| folder_depth(&row.folder));
    let mut by_folder: HashMap<(String, String), Uuid> = HashMap::new();
    for suggestion in &suggestions {
        let folder_name = folder_label(conn, batch_id, &suggestion.source_id, &suggestion.folder)?;
        let parsed = dates::parse_folder_dates(&folder_name);
        let parent = parent_folder(&suggestion.folder)
            .and_then(|parent| by_folder.get(&(suggestion.source_id.clone(), parent.to_owned())))
            .copied();
        let id = Uuid::new_v4();
        insert_plan_album(conn, id, batch_id, &parsed, parent, None, None, true)?;
        by_folder.insert(
            (suggestion.source_id.clone(), suggestion.folder.clone()),
            id,
        );
        for (picture_id, source_id, folder) in &items {
            if source_id == &suggestion.source_id && folder == &suggestion.folder {
                conn.execute(
                    "UPDATE import_plan_picture SET plan_album_id = ?3
                     WHERE batch_id = ?1 AND picture_id = ?2",
                    params![batch_id.to_string(), picture_id.to_string(), id.to_string()],
                )?;
            }
        }
    }
    tracing::info!(%batch_id, albums = suggestions.len(), "import album plan created");
    Ok(())
}

pub fn album_board(conn: &Connection, batch_id: Uuid) -> Result<ImportAlbumBoard> {
    ensure_plan(conn, batch_id)?;
    let mut albums = load_plan_albums(conn, batch_id)?;
    for album in &mut albums {
        album.picture_ids = plan_pictures(conn, batch_id, album.id)?;
        album.cover = cover_for(conn, album)?;
        album.adding = album.existing_album_id.is_some() && !album.picture_ids.is_empty();
    }
    let loose = loose_plan_pictures(conn, batch_id)?;
    tracing::debug!(
        %batch_id,
        albums = albums.len(),
        loose = loose.len(),
        "import album board loaded"
    );
    Ok(ImportAlbumBoard {
        albums,
        loose,
        existing: organize::list_albums(conn)?,
    })
}

pub fn move_pictures(
    conn: &Connection,
    batch_id: Uuid,
    picture_ids: &[Uuid],
    plan_album_id: Option<Uuid>,
) -> Result<()> {
    ensure_plan(conn, batch_id)?;
    if let Some(plan_album_id) = plan_album_id {
        plan_album(conn, batch_id, plan_album_id)?;
    }
    for picture_id in picture_ids {
        let updated = conn.execute(
            "UPDATE import_plan_picture SET plan_album_id = ?3
             WHERE batch_id = ?1 AND picture_id = ?2",
            params![
                batch_id.to_string(),
                picture_id.to_string(),
                plan_album_id.map(|id| id.to_string())
            ],
        )?;
        if updated == 0 {
            return Err(CoreError::ImportChoice);
        }
    }
    tracing::debug!(%batch_id, pictures = picture_ids.len(), "import plan pictures moved");
    Ok(())
}

pub fn create_album(
    conn: &Connection,
    batch_id: Uuid,
    name: &str,
    parent_plan_id: Option<Uuid>,
    parent_album_id: Option<Uuid>,
    on_timeline: bool,
    picture_ids: &[Uuid],
) -> Result<Uuid> {
    ensure_plan(conn, batch_id)?;
    let name = name.trim();
    if name.is_empty() {
        return Err(CoreError::InvalidName);
    }
    let mut parent_plan_id = parent_plan_id;
    let mut parent_album_id = parent_album_id;
    if let Some(plan_id) = parent_plan_id {
        plan_album(conn, batch_id, plan_id)?;
    }
    if let Some(album_id) = parent_album_id
        && let Some(plan_id) = existing_plan(conn, batch_id, album_id)?
    {
        parent_plan_id = Some(plan_id);
        parent_album_id = None;
    }
    if let Some(parent_album_id) = parent_album_id {
        organize::album(conn, parent_album_id)?;
    }
    let id = Uuid::new_v4();
    insert_plan_album(
        conn,
        id,
        batch_id,
        &FolderDates {
            start: None,
            end: None,
            name: name.to_owned(),
        },
        parent_plan_id,
        parent_album_id,
        None,
        on_timeline,
    )?;
    if !picture_ids.is_empty() {
        move_pictures(conn, batch_id, picture_ids, Some(id))?;
    }
    tracing::info!(%batch_id, %id, "import plan album created");
    Ok(id)
}

pub fn use_existing_album(
    conn: &Connection,
    batch_id: Uuid,
    album_id: Uuid,
    picture_ids: &[Uuid],
) -> Result<Uuid> {
    ensure_plan(conn, batch_id)?;
    let existing = organize::album(conn, album_id)?;
    let plan_id = match existing_plan(conn, batch_id, album_id)? {
        Some(id) => id,
        None => {
            let id = Uuid::new_v4();
            insert_plan_album(
                conn,
                id,
                batch_id,
                &FolderDates {
                    start: existing.start,
                    end: existing.end,
                    name: existing.name,
                },
                None,
                existing.parent_id,
                Some(album_id),
                existing.on_timeline,
            )?;
            id
        }
    };
    if !picture_ids.is_empty() {
        move_pictures(conn, batch_id, picture_ids, Some(plan_id))?;
    }
    Ok(plan_id)
}

pub fn update_album(conn: &Connection, batch_id: Uuid, edit: &PlanAlbumEdit) -> Result<()> {
    let current = plan_album(conn, batch_id, edit.id)?;
    if current.existing_album_id.is_some() {
        return Err(CoreError::ImportChoice);
    }
    let name = edit.name.trim();
    if name.is_empty() {
        return Err(CoreError::InvalidName);
    }
    if let Some(precision) = edit.precision.as_deref()
        && LocationPrecision::parse(precision).is_none()
    {
        return Err(CoreError::ImportChoice);
    }
    conn.execute(
        "UPDATE import_plan_album
         SET name = ?2, on_timeline = ?3, latitude = ?4, longitude = ?5, location_precision = ?6
         WHERE id = ?1",
        params![
            edit.id.to_string(),
            name,
            if edit.on_timeline { 1 } else { 0 },
            edit.latitude,
            edit.longitude,
            edit.precision
        ],
    )?;
    Ok(())
}

pub fn date_board(conn: &Connection, batch_id: Uuid) -> Result<ImportDateBoard> {
    ensure_plan(conn, batch_id)?;
    let albums = load_plan_albums(conn, batch_id)?;
    let pictured = pictured_albums(conn, batch_id, &albums)?;
    let mut views = Vec::new();
    for album in &albums {
        let pictures = plan_pictures(conn, batch_id, album.id)?;
        if pictures.is_empty() && !has_pictured_descendant(&albums, album.id, &pictured) {
            continue;
        }
        views.push(date_view(conn, batch_id, album, &pictures)?);
    }
    Ok(ImportDateBoard { albums: views })
}

pub fn set_dates(conn: &Connection, batch_id: Uuid, edit: &PlanDateEdit) -> Result<()> {
    plan_album(conn, batch_id, edit.id)?;
    let mode =
        crate::layout::AlbumDateMode::parse(&edit.date_mode).ok_or(CoreError::InvalidDate)?;
    let (sp, sy, sm, sd) = date_columns(edit.start);
    let (ep, ey, em, ed) = date_columns(edit.end);
    let file_date = if edit.file_date_mode == "force" {
        edit.file_date
    } else {
        None
    };
    let (fp, fy, fm, fd) = date_columns(file_date);
    let files_mode = file_date_mode(&edit.file_date_mode)?;
    conn.execute(
        "UPDATE import_plan_album SET date_mode = ?2,
                start_precision = ?3, start_year = ?4, start_month = ?5, start_day = ?6,
                end_precision = ?7, end_year = ?8, end_month = ?9, end_day = ?10,
                start_time = ?11, end_time = ?12, clear_times = ?13,
                file_date_mode = ?14, file_date_precision = ?15, file_date_year = ?16,
                file_date_month = ?17, file_date_day = ?18
         WHERE id = ?1 AND batch_id = ?19",
        params![
            edit.id.to_string(),
            mode.as_str(),
            sp,
            sy,
            sm,
            sd,
            ep,
            ey,
            em,
            ed,
            edit.start_time.map(TimeOfDay::format),
            edit.end_time.map(TimeOfDay::format),
            if edit.clear_times { 1 } else { 0 },
            files_mode,
            fp,
            fy,
            fm,
            fd,
            batch_id.to_string()
        ],
    )?;
    if edit.clear_day_dates {
        clear_day_dates(conn, batch_id, edit.id)?;
    }
    if let Some(day_date) = edit.day_date {
        set_day_dates(conn, batch_id, edit.id, &edit.day_picture_ids, day_date)?;
    }
    Ok(())
}

fn file_date_mode(mode: &str) -> Result<&str> {
    match mode {
        "keep" | "force" => Ok(mode),
        _ => Err(CoreError::InvalidDate),
    }
}

/// Creates albums, assigns pictures, applies dates, and moves files.
pub fn apply(root: &Path, conn: &mut Connection, batch_id: Uuid) -> Result<()> {
    ensure_plan(conn, batch_id)?;
    let mut albums = load_plan_albums(conn, batch_id)?;
    albums.sort_by_key(|album| parent_depth(conn, album).unwrap_or(0));
    let pictured = pictured_albums(conn, batch_id, &albums)?;
    let batch_pictures = batch_picture_ids(conn, batch_id)?;
    let mut decided = HashMap::new();
    for album in &albums {
        let pictures = plan_pictures(conn, batch_id, album.id)?;
        decided.insert(album.id, date_view(conn, batch_id, album, &pictures)?);
    }
    rewrite_import_files(root, conn, batch_id, &albums, &decided)?;
    let mut created: HashMap<Uuid, Uuid> = HashMap::new();
    for album in &albums {
        let pictures = plan_pictures(conn, batch_id, album.id)?;
        let date = decided
            .get(&album.id)
            .cloned()
            .ok_or(CoreError::ImportChoice)?;
        let keep = !pictures.is_empty()
            || has_pictured_descendant(&albums, album.id, &pictured)
            || album.created_album_id.is_some();
        let album_id = if let Some(existing) = album.existing_album_id {
            existing
        } else if let Some(existing) = album.created_album_id {
            existing
        } else if !keep {
            continue;
        } else {
            let parent = album
                .parent_plan_id
                .and_then(|id| created.get(&id).copied())
                .or(album.parent_album_id);
            let made = organize::create_child_album(conn, &album.name, parent)?;
            conn.execute(
                "UPDATE import_plan_album SET created_album_id = ?2 WHERE id = ?1",
                params![album.id.to_string(), made.id.to_string()],
            )?;
            remember_batch_album(conn, batch_id, made.id)?;
            made.id
        };
        created.insert(album.id, album_id);
        if album.existing_album_id.is_some() {
            let planned: std::collections::HashSet<Uuid> = pictures.iter().copied().collect();
            let mut drop = Vec::new();
            for picture_id in &batch_pictures {
                if planned.contains(picture_id) {
                    continue;
                }
                if picture_album(conn, *picture_id)? == Some(album_id) {
                    drop.push(*picture_id);
                }
            }
            if !drop.is_empty() {
                organize::remove_album_pictures(root, conn, album_id, &drop)?;
            }
            if !pictures.is_empty() {
                organize::add_album_pictures(root, conn, album_id, &pictures)?;
            }
        } else {
            organize::set_album_pictures(root, conn, album_id, &pictures)?;
            organize::set_album_on_timeline(root, conn, album_id, album.on_timeline)?;
            organize::set_album_dates(root, conn, album_id, &date.date_mode, date.start, date.end)?;
            let (start_time, end_time) = album_times_after_rewrite(conn, &pictures, &date)?;
            organize::set_album_times(conn, album_id, start_time, end_time)?;
            if let (Some(latitude), Some(longitude)) = (album.latitude, album.longitude) {
                let precision = album
                    .precision
                    .as_deref()
                    .and_then(LocationPrecision::parse)
                    .unwrap_or(LocationPrecision::City);
                geo::place_album(
                    conn,
                    &PlaceRequest {
                        id: album_id,
                        latitude,
                        longitude,
                        precision,
                        from_search: true,
                    },
                )?;
            }
        }
    }
    let loose = loose_plan_pictures(conn, batch_id)?;
    for picture_id in &loose {
        let current: Option<String> = conn
            .query_row(
                "SELECT album_id FROM picture WHERE id = ?1",
                params![picture_id.to_string()],
                |row| row.get(0),
            )
            .optional()?
            .flatten();
        if let Some(album_id) = current {
            let album_id = Uuid::parse_str(&album_id).map_err(|_| CoreError::ImportChoice)?;
            organize::remove_album_pictures(root, conn, album_id, &[*picture_id])?;
        }
    }
    tracing::info!(%batch_id, albums = created.len(), "import album plan applied");
    Ok(())
}

fn date_view(
    conn: &Connection,
    batch_id: Uuid,
    album: &PlanAlbumView,
    pictures: &[Uuid],
) -> Result<PlanDateView> {
    let folder = folder_dates(conn, album.id)?;
    let stamps = picture_stamps(conn, pictures)?;
    let picture_dates: Vec<Option<PartialDate>> = stamps.iter().map(|stamp| stamp.date).collect();
    let correspond = dates::pictures_match_folder_dates(folder.start, folder.end, &picture_dates);
    let (picture_start, picture_end, picture_start_time, picture_end_time) = picture_span(&stamps);
    let midnight_count = stamps
        .iter()
        .filter(|stamp| !stamp.video && stamp.time.is_some_and(is_midnight))
        .count() as u32;
    let stored = stored_dates(conn, album.id)?;
    let (date_mode, start, end, start_time, end_time) = if let Some(stored) = stored {
        stored
    } else if correspond {
        ("from_pictures".to_owned(), None, None, None, None)
    } else if folder.start.is_some() {
        (
            "manual".to_owned(),
            folder.start,
            folder.end.or(folder.start),
            None,
            None,
        )
    } else if picture_start.is_some() {
        (
            "manual".to_owned(),
            picture_start,
            picture_end.or(picture_start),
            None,
            None,
        )
    } else {
        ("unknown".to_owned(), None, None, None, None)
    };
    let files = stored_file_dates(conn, album.id)?;
    let clear_times = files.clear_times.unwrap_or(midnight_count > 1);
    let file_date_mode = files.mode.unwrap_or_else(|| "keep".to_owned());
    let days = plan_days(conn, batch_id, &stamps)?;
    Ok(PlanDateView {
        id: album.id,
        name: album.name.clone(),
        picture_count: pictures.len() as u32,
        folder_start: folder.start,
        folder_end: folder.end,
        picture_start,
        picture_end,
        correspond,
        existing: album.existing_album_id.is_some(),
        date_mode,
        start,
        end,
        start_time,
        end_time,
        picture_start_time,
        picture_end_time,
        midnight_count,
        clear_times,
        file_date: if file_date_mode == "force" {
            files.date
        } else {
            None
        },
        file_date_mode,
        days,
    })
}

fn is_video(conn: &Connection, picture_id: Uuid) -> Result<bool> {
    let kind: String = conn.query_row(
        "SELECT kind FROM picture WHERE id = ?1",
        params![picture_id.to_string()],
        |row| row.get(0),
    )?;
    Ok(kind == "video")
}

fn is_midnight(time: TimeOfDay) -> bool {
    time.hour == 0 && time.minute == 0 && time.second == 0
}

fn picture_span(
    stamps: &[PictureStamp],
) -> (
    Option<PartialDate>,
    Option<PartialDate>,
    Option<TimeOfDay>,
    Option<TimeOfDay>,
) {
    let mut dated: Vec<&PictureStamp> =
        stamps.iter().filter(|stamp| stamp.date.is_some()).collect();
    dated.sort_by_key(|stamp| {
        stamp
            .date
            .map(|date| date.sort_key(stamp.time))
            .unwrap_or_default()
    });
    let start = dated.first();
    let end = dated.last();
    (
        start.and_then(|stamp| stamp.date),
        end.and_then(|stamp| stamp.date),
        start.and_then(|stamp| stamp.time),
        end.and_then(|stamp| stamp.time),
    )
}

struct PlanRow {
    id: Uuid,
    name: String,
    parent_plan_id: Option<Uuid>,
    parent_album_id: Option<Uuid>,
    existing_album_id: Option<Uuid>,
    created_album_id: Option<Uuid>,
    on_timeline: bool,
    latitude: Option<f64>,
    longitude: Option<f64>,
    precision: Option<String>,
}

fn load_plan_albums(conn: &Connection, batch_id: Uuid) -> Result<Vec<PlanAlbumView>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, parent_plan_id, parent_album_id, existing_album_id, created_album_id,
                on_timeline, latitude, longitude, location_precision
         FROM import_plan_album WHERE batch_id = ?1
         ORDER BY name COLLATE NOCASE, id",
    )?;
    let rows = stmt.query_map(params![batch_id.to_string()], |row| {
        Ok(PlanRow {
            id: parse_uuid(&row.get::<_, String>(0)?)?,
            name: row.get(1)?,
            parent_plan_id: opt_uuid(row.get(2)?)?,
            parent_album_id: opt_uuid(row.get(3)?)?,
            existing_album_id: opt_uuid(row.get(4)?)?,
            created_album_id: opt_uuid(row.get(5)?)?,
            on_timeline: row.get::<_, i64>(6)? != 0,
            latitude: row.get(7)?,
            longitude: row.get(8)?,
            precision: row.get(9)?,
        })
    })?;
    let mut albums = Vec::new();
    for row in rows {
        let row = row?;
        albums.push(PlanAlbumView {
            id: row.id,
            name: row.name,
            parent_plan_id: row.parent_plan_id,
            parent_album_id: row.parent_album_id,
            existing_album_id: row.existing_album_id,
            created_album_id: row.created_album_id,
            on_timeline: row.on_timeline,
            picture_ids: Vec::new(),
            cover: None,
            adding: false,
            latitude: row.latitude,
            longitude: row.longitude,
            precision: row.precision,
        });
    }
    Ok(albums)
}

fn cover_for(conn: &Connection, album: &PlanAlbumView) -> Result<Option<PictureThumb>> {
    if let Some(existing) = album.existing_album_id {
        return Ok(organize::list_albums(conn)?
            .into_iter()
            .find(|item| item.id == existing)
            .and_then(|item| item.cover));
    }
    let Some(picture_id) = album.picture_ids.first().copied() else {
        return Ok(None);
    };
    catalog::picture_thumb(conn, picture_id)
}

fn pictured_albums(
    conn: &Connection,
    batch_id: Uuid,
    albums: &[PlanAlbumView],
) -> Result<Vec<Uuid>> {
    let mut pictured = Vec::new();
    for album in albums {
        if !plan_pictures(conn, batch_id, album.id)?.is_empty() {
            pictured.push(album.id);
        }
    }
    Ok(pictured)
}

fn has_pictured_descendant(albums: &[PlanAlbumView], id: Uuid, pictured: &[Uuid]) -> bool {
    albums.iter().any(|album| {
        album.parent_plan_id == Some(id)
            && (pictured.contains(&album.id) || has_pictured_descendant(albums, album.id, pictured))
    })
}

fn batch_picture_ids(conn: &Connection, batch_id: Uuid) -> Result<Vec<Uuid>> {
    let mut stmt =
        conn.prepare("SELECT picture_id FROM import_plan_picture WHERE batch_id = ?1")?;
    let rows = stmt.query_map(params![batch_id.to_string()], |row| {
        parse_uuid(&row.get::<_, String>(0)?)
    })?;
    rows.collect::<rusqlite::Result<Vec<_>>>()
        .map_err(CoreError::from)
}

fn picture_album(conn: &Connection, picture_id: Uuid) -> Result<Option<Uuid>> {
    let album_id: Option<String> = conn
        .query_row(
            "SELECT album_id FROM picture WHERE id = ?1",
            params![picture_id.to_string()],
            |row| row.get(0),
        )
        .optional()?
        .flatten();
    album_id
        .map(|value| Uuid::parse_str(&value).map_err(|_| CoreError::ImportChoice))
        .transpose()
}

fn plan_pictures(conn: &Connection, batch_id: Uuid, plan_id: Uuid) -> Result<Vec<Uuid>> {
    let mut stmt = conn.prepare(
        "SELECT picture_id FROM import_plan_picture
         WHERE batch_id = ?1 AND plan_album_id = ?2
         ORDER BY picture_id",
    )?;
    let rows = stmt.query_map(params![batch_id.to_string(), plan_id.to_string()], |row| {
        parse_uuid(&row.get::<_, String>(0)?)
    })?;
    rows.collect::<rusqlite::Result<Vec<_>>>()
        .map_err(CoreError::from)
}

fn loose_plan_pictures(conn: &Connection, batch_id: Uuid) -> Result<Vec<Uuid>> {
    let mut stmt = conn.prepare(
        "SELECT picture_id FROM import_plan_picture
         WHERE batch_id = ?1 AND plan_album_id IS NULL
         ORDER BY picture_id",
    )?;
    let rows = stmt.query_map(params![batch_id.to_string()], |row| {
        parse_uuid(&row.get::<_, String>(0)?)
    })?;
    rows.collect::<rusqlite::Result<Vec<_>>>()
        .map_err(CoreError::from)
}

fn plan_album(conn: &Connection, batch_id: Uuid, id: Uuid) -> Result<PlanAlbumView> {
    load_plan_albums(conn, batch_id)?
        .into_iter()
        .find(|album| album.id == id)
        .ok_or(CoreError::ImportChoice)
}

fn existing_plan(conn: &Connection, batch_id: Uuid, album_id: Uuid) -> Result<Option<Uuid>> {
    conn.query_row(
        "SELECT id FROM import_plan_album WHERE batch_id = ?1 AND existing_album_id = ?2",
        params![batch_id.to_string(), album_id.to_string()],
        |row| parse_uuid(&row.get::<_, String>(0)?),
    )
    .optional()
    .map_err(CoreError::from)
}

struct FolderDateRow {
    start: Option<PartialDate>,
    end: Option<PartialDate>,
}

fn folder_dates(conn: &Connection, id: Uuid) -> Result<FolderDateRow> {
    conn.query_row(
        "SELECT folder_start_precision, folder_start_year, folder_start_month, folder_start_day,
                folder_end_precision, folder_end_year, folder_end_month, folder_end_day
         FROM import_plan_album WHERE id = ?1",
        params![id.to_string()],
        |row| {
            Ok(FolderDateRow {
                start: catalog::date_from_row(row, 0)?,
                end: catalog::date_from_row(row, 4)?,
            })
        },
    )
    .map_err(CoreError::from)
}

type StoredDates = (
    String,
    Option<PartialDate>,
    Option<PartialDate>,
    Option<TimeOfDay>,
    Option<TimeOfDay>,
);

fn stored_dates(conn: &Connection, id: Uuid) -> Result<Option<StoredDates>> {
    let mode: Option<String> = conn.query_row(
        "SELECT date_mode FROM import_plan_album WHERE id = ?1",
        params![id.to_string()],
        |row| row.get(0),
    )?;
    let Some(mode) = mode else {
        return Ok(None);
    };
    conn.query_row(
        "SELECT start_precision, start_year, start_month, start_day,
                end_precision, end_year, end_month, end_day, start_time, end_time
         FROM import_plan_album WHERE id = ?1",
        params![id.to_string()],
        |row| {
            Ok((
                mode,
                catalog::date_from_row(row, 0)?,
                catalog::date_from_row(row, 4)?,
                row.get::<_, Option<String>>(8)?
                    .as_deref()
                    .and_then(TimeOfDay::parse),
                row.get::<_, Option<String>>(9)?
                    .as_deref()
                    .and_then(TimeOfDay::parse),
            ))
        },
    )
    .map(Some)
    .map_err(CoreError::from)
}

struct PictureStamp {
    id: Uuid,
    date: Option<PartialDate>,
    time: Option<TimeOfDay>,
    video: bool,
}

fn picture_stamps(conn: &Connection, pictures: &[Uuid]) -> Result<Vec<PictureStamp>> {
    let mut stamps = Vec::new();
    for picture_id in pictures {
        let stamp = conn
            .query_row(
                "SELECT date_precision, date_year, date_month, date_day, taken_time, kind
                 FROM picture WHERE id = ?1",
                params![picture_id.to_string()],
                |row| {
                    Ok(PictureStamp {
                        id: *picture_id,
                        date: catalog::date_from_row(row, 0)?,
                        time: row
                            .get::<_, Option<String>>(4)?
                            .as_deref()
                            .and_then(TimeOfDay::parse),
                        video: row.get::<_, String>(5)? == "video",
                    })
                },
            )
            .optional()?;
        if let Some(stamp) = stamp {
            stamps.push(stamp);
        }
    }
    Ok(stamps)
}

struct StoredFileDates {
    clear_times: Option<bool>,
    mode: Option<String>,
    date: Option<PartialDate>,
}

fn stored_file_dates(conn: &Connection, id: Uuid) -> Result<StoredFileDates> {
    conn.query_row(
        "SELECT clear_times, file_date_mode, file_date_precision, file_date_year,
                file_date_month, file_date_day
         FROM import_plan_album WHERE id = ?1",
        params![id.to_string()],
        |row| {
            Ok(StoredFileDates {
                clear_times: row.get::<_, Option<i64>>(0)?.map(|value| value != 0),
                mode: row.get(1)?,
                date: catalog::date_from_row(row, 2)?,
            })
        },
    )
    .map_err(CoreError::from)
}

fn plan_days(
    conn: &Connection,
    batch_id: Uuid,
    stamps: &[PictureStamp],
) -> Result<Vec<PlanDayView>> {
    let mut groups: Vec<PlanDayView> = Vec::new();
    for stamp in stamps {
        let forced = forced_date(conn, batch_id, stamp.id)?;
        if let Some(day) = groups.iter_mut().find(|day| day.date == stamp.date) {
            day.picture_ids.push(stamp.id);
            if day.forced_date != forced {
                day.forced_date = None;
            }
            continue;
        }
        groups.push(PlanDayView {
            date: stamp.date,
            picture_ids: vec![stamp.id],
            forced_date: forced,
        });
    }
    groups.sort_by_key(|day| {
        day.date
            .map(|date| date.sort_key(None))
            .unwrap_or_else(|| "9999".to_owned())
    });
    Ok(groups)
}

fn forced_date(conn: &Connection, batch_id: Uuid, picture_id: Uuid) -> Result<Option<PartialDate>> {
    conn.query_row(
        "SELECT force_precision, force_year, force_month, force_day
         FROM import_plan_picture WHERE batch_id = ?1 AND picture_id = ?2",
        params![batch_id.to_string(), picture_id.to_string()],
        |row| catalog::date_from_row(row, 0),
    )
    .optional()
    .map(|date| date.flatten())
    .map_err(CoreError::from)
}

fn clear_day_dates(conn: &Connection, batch_id: Uuid, album_id: Uuid) -> Result<()> {
    conn.execute(
        "UPDATE import_plan_picture
         SET force_precision = NULL, force_year = NULL, force_month = NULL, force_day = NULL
         WHERE batch_id = ?1 AND plan_album_id = ?2",
        params![batch_id.to_string(), album_id.to_string()],
    )?;
    Ok(())
}

fn set_day_dates(
    conn: &Connection,
    batch_id: Uuid,
    album_id: Uuid,
    picture_ids: &[Uuid],
    date: PartialDate,
) -> Result<()> {
    let (precision, year, month, day) = date_columns(Some(date));
    for picture_id in picture_ids {
        let changed = conn.execute(
            "UPDATE import_plan_picture
             SET force_precision = ?4, force_year = ?5, force_month = ?6, force_day = ?7
             WHERE batch_id = ?1 AND picture_id = ?2 AND plan_album_id = ?3",
            params![
                batch_id.to_string(),
                picture_id.to_string(),
                album_id.to_string(),
                precision,
                year,
                month,
                day
            ],
        )?;
        if changed == 0 {
            return Err(CoreError::ImportChoice);
        }
    }
    Ok(())
}

fn rewrite_import_files(
    root: &Path,
    conn: &mut Connection,
    batch_id: Uuid,
    albums: &[PlanAlbumView],
    decided: &HashMap<Uuid, PlanDateView>,
) -> Result<()> {
    let mut writes = Vec::new();
    for album in albums {
        let Some(date) = decided.get(&album.id) else {
            continue;
        };
        let pictures = plan_pictures(conn, batch_id, album.id)?;
        let stamps = picture_stamps(conn, &pictures)?;
        for stamp in stamps {
            if is_video(conn, stamp.id)? {
                continue;
            }
            let forced = forced_date(conn, batch_id, stamp.id)?.or(date.file_date);
            let Some(next_date) = forced.or(stamp.date) else {
                continue;
            };
            let next_time = if date.clear_times { None } else { stamp.time };
            if stamp.date == Some(next_date) && stamp.time == next_time {
                continue;
            }
            writes.push(crate::editing::PictureDateWrite {
                picture_id: stamp.id,
                date: next_date,
                time: next_time,
            });
        }
    }
    if writes.is_empty() {
        return Ok(());
    }
    let summary = crate::editing::write_picture_dates(root, conn, &writes)?;
    if summary.failed > 0 {
        tracing::error!(
            failed = summary.failed,
            "import picture dates were not all written"
        );
        return Err(CoreError::ImportChoice);
    }
    tracing::info!(
        edited = summary.edited,
        unchanged = summary.unchanged,
        "import picture dates written"
    );
    Ok(())
}

fn album_times_after_rewrite(
    conn: &Connection,
    pictures: &[Uuid],
    date: &PlanDateView,
) -> Result<(Option<TimeOfDay>, Option<TimeOfDay>)> {
    if date.date_mode != "from_pictures" {
        return Ok((date.start_time, date.end_time));
    }
    if date.clear_times {
        return Ok((None, None));
    }
    let stamps = picture_stamps(conn, pictures)?;
    let (_, _, start_time, end_time) = picture_span(&stamps);
    Ok((start_time, end_time))
}

#[allow(clippy::too_many_arguments)]
fn insert_plan_album(
    conn: &Connection,
    id: Uuid,
    batch_id: Uuid,
    parsed: &FolderDates,
    parent_plan_id: Option<Uuid>,
    parent_album_id: Option<Uuid>,
    existing_album_id: Option<Uuid>,
    on_timeline: bool,
) -> Result<()> {
    let (sp, sy, sm, sd) = date_columns(parsed.start);
    let (ep, ey, em, ed) = date_columns(parsed.end);
    conn.execute(
        "INSERT INTO import_plan_album (
            id, batch_id, name, parent_plan_id, parent_album_id, existing_album_id, on_timeline,
            folder_start_precision, folder_start_year, folder_start_month, folder_start_day,
            folder_end_precision, folder_end_year, folder_end_month, folder_end_day
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
        params![
            id.to_string(),
            batch_id.to_string(),
            parsed.name,
            parent_plan_id.map(|value| value.to_string()),
            parent_album_id.map(|value| value.to_string()),
            existing_album_id.map(|value| value.to_string()),
            if on_timeline { 1 } else { 0 },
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
    Ok(())
}

fn batch_items(conn: &Connection, batch_id: Uuid) -> Result<Vec<(Uuid, String, String)>> {
    let mut stmt =
        conn.prepare("SELECT picture_id, source_id, folder FROM import_item WHERE batch_id = ?1")?;
    let rows = stmt.query_map(params![batch_id.to_string()], |row| {
        Ok((
            parse_uuid(&row.get::<_, String>(0)?)?,
            row.get::<_, String>(1)?,
            row.get::<_, String>(2)?,
        ))
    })?;
    rows.collect::<rusqlite::Result<Vec<_>>>()
        .map_err(CoreError::from)
}

struct SuggestionSeed {
    source_id: String,
    folder: String,
}

fn batch_suggestions(conn: &Connection, batch_id: Uuid) -> Result<Vec<SuggestionSeed>> {
    let mut stmt =
        conn.prepare("SELECT source_id, folder FROM import_suggestion WHERE batch_id = ?1")?;
    let rows = stmt.query_map(params![batch_id.to_string()], |row| {
        Ok(SuggestionSeed {
            source_id: row.get(0)?,
            folder: row.get(1)?,
        })
    })?;
    rows.collect::<rusqlite::Result<Vec<_>>>()
        .map_err(CoreError::from)
}

fn folder_label(
    conn: &Connection,
    batch_id: Uuid,
    source_id: &str,
    folder: &str,
) -> Result<String> {
    if folder.is_empty() {
        let name: String = conn.query_row(
            "SELECT name FROM import_source WHERE batch_id = ?1 AND source_id = ?2",
            params![batch_id.to_string(), source_id],
            |row| row.get(0),
        )?;
        return Ok(name);
    }
    Ok(folder.rsplit('/').next().unwrap_or(folder).to_owned())
}

fn parent_folder(folder: &str) -> Option<&str> {
    folder
        .rsplit_once('/')
        .map(|(parent, _)| parent)
        .or(if folder.is_empty() { None } else { Some("") })
}

fn folder_depth(folder: &str) -> usize {
    if folder.is_empty() {
        0
    } else {
        folder.split('/').filter(|part| !part.is_empty()).count()
    }
}

fn parent_depth(conn: &Connection, album: &PlanAlbumView) -> Result<usize> {
    let mut depth = 0;
    let mut current = album.parent_plan_id;
    while let Some(id) = current {
        depth += 1;
        current = conn
            .query_row(
                "SELECT parent_plan_id FROM import_plan_album WHERE id = ?1",
                params![id.to_string()],
                |row| opt_uuid(row.get(0)?),
            )
            .optional()?
            .flatten();
        if depth > 32 {
            break;
        }
    }
    Ok(depth)
}

fn remember_batch_album(conn: &Connection, batch_id: Uuid, album_id: Uuid) -> Result<()> {
    conn.execute(
        "INSERT OR IGNORE INTO import_batch_album (batch_id, album_id) VALUES (?1, ?2)",
        params![batch_id.to_string(), album_id.to_string()],
    )?;
    Ok(())
}

fn date_columns(
    date: Option<PartialDate>,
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

fn parse_uuid(text: &str) -> rusqlite::Result<Uuid> {
    Uuid::parse_str(text).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(error))
    })
}

fn opt_uuid(text: Option<String>) -> rusqlite::Result<Option<Uuid>> {
    text.map(|value| parse_uuid(&value)).transpose()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::intake::{self, ImportedPicture};

    fn add_picture(conn: &Connection, id: Uuid, year: i32, month: u8, day: u8) {
        let event = Uuid::new_v4();
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES (?1, ?2, 0)",
            params![event.to_string(), format!("e-{id}")],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO picture (id, event_id, imported_at, date_precision, date_year, date_month, date_day, has_thumbnail)
             VALUES (?1, ?2, 0, 'day', ?3, ?4, ?5, 0)",
            params![id.to_string(), event.to_string(), year, month, day],
        )
        .unwrap();
    }

    #[test]
    fn default_plan_nests_subfolder_pictures() {
        let mut conn = open_in_memory().unwrap();
        let root_picture = Uuid::from_u128(1);
        let sub_picture = Uuid::from_u128(2);
        add_picture(&conn, root_picture, 2021, 11, 15);
        add_picture(&conn, sub_picture, 2021, 11, 16);
        let batch = intake::record(
            &mut conn,
            &[
                ImportedPicture {
                    picture_id: root_picture,
                    source_id: "src".into(),
                    folder: String::new(),
                },
                ImportedPicture {
                    picture_id: sub_picture,
                    source_id: "src".into(),
                    folder: "Day 2".into(),
                },
            ],
        )
        .unwrap()
        .unwrap();
        // record uses the source path name; set a dated folder name for the root.
        conn.execute(
            "UPDATE import_source SET name = '2021-11-15 - 2021-11-16 Anniv' WHERE batch_id = ?1",
            params![batch.to_string()],
        )
        .unwrap();
        conn.execute(
            "DELETE FROM import_plan_picture WHERE batch_id = ?1",
            params![batch.to_string()],
        )
        .unwrap();
        conn.execute(
            "DELETE FROM import_plan_album WHERE batch_id = ?1",
            params![batch.to_string()],
        )
        .unwrap();

        let board = album_board(&conn, batch).unwrap();
        assert_eq!(board.albums.len(), 2);
        let root = board
            .albums
            .iter()
            .find(|album| album.parent_plan_id.is_none())
            .unwrap();
        let child = board
            .albums
            .iter()
            .find(|album| album.parent_plan_id == Some(root.id))
            .unwrap();
        assert_eq!(root.picture_ids, vec![root_picture]);
        assert_eq!(child.picture_ids, vec![sub_picture]);
        assert_eq!(root.name, "Anniv");

        let dates = date_board(&conn, batch).unwrap();
        let root_dates = dates
            .albums
            .iter()
            .find(|album| album.id == root.id)
            .unwrap();
        assert!(root_dates.correspond);
        assert_eq!(root_dates.date_mode, "from_pictures");
    }
}
