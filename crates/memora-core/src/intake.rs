//! After a copy, the pictures wait here until the user finishes the import pages.
//!
//! The copy itself files each picture by its own date. The source folder name, and a
//! date written in that name, are kept as a suggestion. Nothing is written into picture files.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::catalog::{self, PictureThumb, VersionInfo};
use crate::dates::PartialDate;
use crate::error::{CoreError, Result};
use crate::geo::{self, PlaceRequest};
use crate::layout::{self, EventKey};
use crate::metadata::{self, LocationPrecision};
use crate::organize::{self, AlbumSummary};
use crate::people::{self, FaceView};

/// One picture the copy just placed, with the source folder it came from.
pub struct ImportedPicture {
    pub picture_id: Uuid,
    /// The folder the user chose, or the parent folder of a chosen file.
    pub source_id: String,
    /// Folders under `source_id`, joined with `/`. Empty when the file sat in the source itself.
    pub folder: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportReview {
    pub batch_id: Uuid,
    pub phase: String,
    pub suggestions: Vec<SuggestionView>,
    pub loose: Vec<Uuid>,
    pub pictures: Vec<ImportPicture>,
    pub albums: Vec<AlbumSummary>,
    pub events: Vec<EventOption>,
}

/// Batch picture still standing on its own (not absorbed as another picture's version).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportPicture {
    pub id: Uuid,
    pub has_thumbnail: bool,
    /// Library-relative path of the original file (for filename sort and labels).
    pub path: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub primary_version_id: Option<Uuid>,
    pub original_version_id: Option<Uuid>,
    pub video: bool,
    pub file_name: Option<String>,
    pub versions: Vec<VersionInfo>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SuggestionView {
    pub id: Uuid,
    pub role: String,
    pub name: String,
    pub date: Option<PartialDate>,
    pub picture_ids: Vec<Uuid>,
    /// The event created from the folder the user imported, once that suggestion is confirmed.
    pub main_event_id: Option<Uuid>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EventOption {
    pub id: Uuid,
    pub label: Option<String>,
    pub date: Option<PartialDate>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssignRequest {
    pub batch_id: Uuid,
    pub suggestion_id: Option<Uuid>,
    pub picture_ids: Vec<Uuid>,
    pub album: Option<GroupTarget>,
    pub event: Option<EventTarget>,
    pub link_event_id: Option<Uuid>,
    /// `manual`, `from_pictures`, or `unknown`. Applied when a new album is created.
    #[serde(default)]
    pub album_date_mode: Option<String>,
    #[serde(default)]
    pub album_start: Option<PartialDate>,
    #[serde(default)]
    pub album_end: Option<PartialDate>,
    /// Nest under this album when creating a new one. Subfolder suggestions infer a parent
    /// when this is omitted.
    #[serde(default)]
    pub album_parent_id: Option<Uuid>,
    #[serde(default)]
    pub album_latitude: Option<f64>,
    #[serde(default)]
    pub album_longitude: Option<f64>,
    /// `exact`, `city`, `region`, or `country`.
    #[serde(default)]
    pub album_precision: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum GroupTarget {
    New { name: String },
    Existing { id: Uuid },
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum EventTarget {
    New {
        name: String,
        date: Option<PartialDate>,
    },
    Existing {
        id: Uuid,
    },
}

struct Item {
    picture_id: Uuid,
    source_id: String,
    folder: String,
    #[allow(dead_code)]
    has_thumbnail: bool,
}

struct SuggestionRow {
    id: Uuid,
    source_id: String,
    folder: String,
    name: String,
    role: String,
    date: Option<PartialDate>,
}

/// Remembers a finished copy so its folders can be confirmed as albums and events.
pub fn record(conn: &mut Connection, imported: &[ImportedPicture]) -> Result<Option<Uuid>> {
    if imported.is_empty() {
        return Ok(None);
    }
    let batch_id = Uuid::new_v4();
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO import_batch (id, created_at, phase, status) VALUES (?1, ?2, 'versions', 'active')",
        params![batch_id.to_string(), now_unix()],
    )?;
    add_to_batch(&tx, batch_id, imported)?;
    tx.commit()?;
    tracing::info!(%batch_id, pictures = imported.len(), "import review recorded");
    Ok(Some(batch_id))
}

/// Adds pictures to the open import review and returns to its first step, or starts a
/// review when none is open.
pub fn record_in_open_review(
    conn: &mut Connection,
    imported: &[ImportedPicture],
) -> Result<Option<Uuid>> {
    if imported.is_empty() {
        return Ok(None);
    }
    let Some((batch_id, _)) = newest_batch(conn)? else {
        return record(conn, imported);
    };
    let tx = conn.transaction()?;
    add_to_batch(&tx, batch_id, imported)?;
    tx.execute(
        "UPDATE import_batch SET phase = 'versions' WHERE id = ?1",
        params![batch_id.to_string()],
    )?;
    tx.commit()?;
    tracing::info!(%batch_id, pictures = imported.len(), "pictures added to the import review");
    Ok(Some(batch_id))
}

fn add_to_batch(tx: &Connection, batch_id: Uuid, imported: &[ImportedPicture]) -> Result<()> {
    let mut sources = HashSet::new();
    let mut folders: HashSet<(String, String)> = HashSet::new();
    for picture in imported {
        tx.execute(
            "INSERT INTO import_item (batch_id, picture_id, source_id, folder)
             VALUES (?1, ?2, ?3, ?4)",
            params![
                batch_id.to_string(),
                picture.picture_id.to_string(),
                picture.source_id,
                picture.folder,
            ],
        )?;
        sources.insert(picture.source_id.clone());
        folders.insert((picture.source_id.clone(), String::new()));
        for folder in folder_chain(&picture.folder) {
            folders.insert((picture.source_id.clone(), folder));
        }
    }
    for source_id in &sources {
        tx.execute(
            "INSERT OR IGNORE INTO import_source (batch_id, source_id, name) VALUES (?1, ?2, ?3)",
            params![batch_id.to_string(), source_id, source_name(source_id)],
        )?;
    }
    for (source_id, folder) in &folders {
        let (name, date, role) = if folder.is_empty() {
            let (name, date) = title_and_date(&source_name(source_id));
            (name, date, "root")
        } else {
            let leaf = folder.rsplit('/').next().unwrap_or(folder);
            let (name, date) = title_and_date(leaf);
            (name, date, "sub")
        };
        tx.execute(
            "INSERT OR IGNORE INTO import_suggestion
                (id, batch_id, source_id, folder, name, role,
                 date_precision, date_year, date_month, date_day)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                Uuid::new_v4().to_string(),
                batch_id.to_string(),
                source_id,
                folder,
                name,
                role,
                date.map(|value| value.precision()),
                date.map(|value| value.year()),
                date.and_then(|value| value.month_value()),
                date.and_then(|value| value.day_value()),
            ],
        )?;
    }
    Ok(())
}

/// The newest import that has not been dismissed. `None` when there is nothing to confirm.
pub fn review(conn: &Connection) -> Result<Option<ImportReview>> {
    let Some((batch_id, phase)) = newest_batch(conn)? else {
        return Ok(None);
    };
    let items = items(conn, batch_id)?;
    let suggestions = suggestions(conn, batch_id)?;
    let mains = main_events(conn, batch_id)?;
    drop_empty_suggestions(conn, &suggestions, &items)?;

    let mut suggestions = suggestions
        .into_iter()
        .filter_map(|row| {
            let picture_ids = pictures_for(&row, &items);
            if picture_ids.is_empty() {
                return None;
            }
            let date = row
                .date
                .or_else(|| earliest_filename_date(conn, &picture_ids).ok().flatten());
            let depth = if row.folder.is_empty() {
                0
            } else {
                row.folder
                    .split('/')
                    .filter(|part| !part.is_empty())
                    .count()
            };
            Some((
                depth,
                SuggestionView {
                    id: row.id,
                    role: row.role,
                    name: row.name,
                    date,
                    main_event_id: mains.get(&row.source_id).copied().flatten(),
                    picture_ids,
                },
            ))
        })
        .collect::<Vec<_>>();
    suggestions.sort_by(|(left_depth, left), (right_depth, right)| {
        left_depth
            .cmp(right_depth)
            .then_with(|| left.name.to_lowercase().cmp(&right.name.to_lowercase()))
    });
    let suggestions = suggestions
        .into_iter()
        .map(|(_, suggestion)| suggestion)
        .collect::<Vec<_>>();

    let loose = loose_ids(conn, &items)?;
    tracing::debug!(
        %batch_id,
        suggestions = suggestions.len(),
        loose = loose.len(),
        pictures = items.len(),
        "import review loaded"
    );
    Ok(Some(ImportReview {
        batch_id,
        phase,
        suggestions,
        loose,
        pictures: items
            .into_iter()
            .map(|item| import_picture(conn, item.picture_id))
            .collect::<Result<Vec<_>>>()?,
        albums: organize::list_albums(conn)?,
        events: event_options(conn)?,
    }))
}

fn import_picture(conn: &Connection, id: Uuid) -> Result<ImportPicture> {
    let details = catalog::picture_details(conn, id)?;
    let thumb = catalog::picture_thumb(conn, id)?.unwrap_or(PictureThumb {
        id,
        has_thumbnail: details.has_thumbnail,
        width: None,
        height: None,
        primary_version_id: None,
        original_version_id: None,
        video: false,
        file_name: None,
    });
    let path = details
        .versions
        .iter()
        .find(|version| version.kind == "original")
        .or_else(|| details.versions.first())
        .map(|version| version.path.clone())
        .unwrap_or_default();
    Ok(ImportPicture {
        id: thumb.id,
        has_thumbnail: thumb.has_thumbnail,
        path,
        width: thumb.width,
        height: thumb.height,
        primary_version_id: thumb.primary_version_id,
        original_version_id: thumb.original_version_id,
        video: thumb.video,
        file_name: thumb.file_name.clone(),
        versions: details.versions,
    })
}

/// Creates or extends the chosen album and event, then drops that suggestion.
pub fn assign(root: &Path, conn: &mut Connection, request: &AssignRequest) -> Result<()> {
    if request.picture_ids.is_empty() || (request.album.is_none() && request.event.is_none()) {
        return Err(CoreError::ImportChoice);
    }
    let allowed = allowed_pictures(conn, request)?;
    if request.picture_ids.iter().any(|id| !allowed.contains(id)) {
        return Err(CoreError::ImportChoice);
    }
    if let Some(suggestion_id) = request.suggestion_id
        && suggestion_role(conn, suggestion_id)?.as_deref() == Some("sub")
        && request.event.is_some()
    {
        return Err(CoreError::ImportChoice);
    }

    let created_event = matches!(request.event, Some(EventTarget::New { .. }));
    let event_id = match &request.event {
        Some(EventTarget::New { name, date }) => Some(create_event(conn, name, *date)?),
        Some(EventTarget::Existing { id }) => {
            catalog::event(conn, *id)?;
            Some(*id)
        }
        None => None,
    };
    if let Some(event_id) = event_id {
        if let Err(error) = move_pictures(root, conn, &request.picture_ids, event_id) {
            if created_event {
                catalog::delete_empty_events(conn)?;
            }
            return Err(error);
        }
        remember_main_event(conn, request, event_id)?;
    }

    if let Some(album) = &request.album {
        let created = matches!(album, GroupTarget::New { .. });
        let album_id = match album {
            GroupTarget::New { name } => {
                let parent = request
                    .album_parent_id
                    .or(infer_parent_album(conn, request)?);
                organize::create_child_album(conn, name, parent)?.id
            }
            GroupTarget::Existing { id } => {
                add_pictures(root, conn, *id, &request.picture_ids)?;
                *id
            }
        };
        if created {
            remember_batch_album(conn, request.batch_id, album_id)?;
            organize::set_album_pictures(root, conn, album_id, &request.picture_ids)?;
            let mode =
                request
                    .album_date_mode
                    .as_deref()
                    .unwrap_or(if request.album_start.is_some() {
                        "manual"
                    } else {
                        "from_pictures"
                    });
            organize::set_album_dates(
                root,
                conn,
                album_id,
                mode,
                request.album_start,
                request.album_end,
            )?;
            if let (Some(latitude), Some(longitude)) =
                (request.album_latitude, request.album_longitude)
            {
                let precision = request
                    .album_precision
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
        let link = request.link_event_id.or(event_id);
        link_album(conn, album_id, link)?;
    }

    if let Some(suggestion_id) = request.suggestion_id {
        conn.execute(
            "DELETE FROM import_suggestion WHERE id = ?1 AND batch_id = ?2",
            params![suggestion_id.to_string(), request.batch_id.to_string()],
        )?;
    }
    catalog::delete_empty_events(conn)?;
    tracing::info!(
        batch_id = %request.batch_id,
        pictures = request.picture_ids.len(),
        album = request.album.is_some(),
        event = request.event.is_some(),
        "import suggestion confirmed"
    );
    Ok(())
}

pub fn skip(conn: &Connection, suggestion_id: Uuid) -> Result<()> {
    let removed = conn.execute(
        "DELETE FROM import_suggestion WHERE id = ?1",
        params![suggestion_id.to_string()],
    )?;
    if removed == 0 {
        return Err(CoreError::ImportChoice);
    }
    tracing::info!(%suggestion_id, "import suggestion skipped");
    Ok(())
}

/// Puts a picture back on the active import batch (e.g. after unlinking a version).
pub fn reattach_to_active_batch(conn: &Connection, picture_id: Uuid) -> Result<()> {
    let Some((batch_id, _)) = newest_batch(conn)? else {
        return Ok(());
    };
    let status: Option<String> = conn
        .query_row(
            "SELECT status FROM import_batch WHERE id = ?1",
            params![batch_id.to_string()],
            |row| row.get(0),
        )
        .optional()?;
    if status.as_deref() != Some("active") {
        return Ok(());
    }
    conn.execute(
        "INSERT OR IGNORE INTO import_item (batch_id, picture_id, source_id, folder)
         VALUES (?1, ?2, '', '')",
        params![batch_id.to_string(), picture_id.to_string()],
    )?;
    tracing::debug!(%batch_id, %picture_id, "picture reattached to import batch");
    Ok(())
}

pub fn set_phase(conn: &Connection, batch_id: Uuid, phase: &str) -> Result<()> {
    if !matches!(
        phase,
        "versions" | "organize" | "dates" | "people" | "suggest" | "tag" | "recap"
    ) {
        return Err(CoreError::ImportChoice);
    }
    let updated = conn.execute(
        "UPDATE import_batch SET phase = ?2 WHERE id = ?1",
        params![batch_id.to_string(), phase],
    )?;
    if updated == 0 {
        return Err(CoreError::ImportChoice);
    }
    tracing::info!(%batch_id, phase, "import review phase changed");
    Ok(())
}

pub fn dismiss(conn: &Connection, batch_id: Uuid) -> Result<()> {
    let updated = conn.execute(
        "UPDATE import_batch SET status = 'done', phase = 'recap' WHERE id = ?1",
        params![batch_id.to_string()],
    )?;
    if updated == 0 {
        return Err(CoreError::ImportChoice);
    }
    conn.execute(
        "DELETE FROM import_suggestion WHERE batch_id = ?1",
        params![batch_id.to_string()],
    )?;
    tracing::info!(%batch_id, "import review finished");
    Ok(())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportBatchSummary {
    pub id: Uuid,
    pub created_at: i64,
    pub status: String,
    pub picture_count: u32,
    pub in_album_count: u32,
    pub loose_count: u32,
    pub albums: Vec<String>,
}

/// Finished (and any leftover active) batches for the Import History tab.
pub fn list_batches(conn: &Connection) -> Result<Vec<ImportBatchSummary>> {
    let mut statement = conn.prepare(
        "SELECT id, created_at, status FROM import_batch
          ORDER BY created_at DESC, id DESC",
    )?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                uuid_text(&row.get::<_, String>(0)?)?,
                row.get::<_, i64>(1)?,
                row.get::<_, String>(2)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    rows.into_iter()
        .map(|(id, created_at, status)| batch_summary(conn, id, created_at, status))
        .collect()
}

fn batch_summary(
    conn: &Connection,
    id: Uuid,
    created_at: i64,
    status: String,
) -> Result<ImportBatchSummary> {
    let picture_count: u32 = conn.query_row(
        "SELECT COUNT(*) FROM import_item WHERE batch_id = ?1",
        params![id.to_string()],
        |row| row.get(0),
    )?;
    let in_album_count: u32 = conn.query_row(
        "SELECT COUNT(*) FROM import_item i
          JOIN picture p ON p.id = i.picture_id
         WHERE i.batch_id = ?1 AND p.album_id IS NOT NULL",
        params![id.to_string()],
        |row| row.get(0),
    )?;
    let mut album_stmt = conn.prepare(
        "SELECT a.name FROM import_batch_album ba
          JOIN album a ON a.id = ba.album_id
         WHERE ba.batch_id = ?1
         ORDER BY a.name COLLATE NOCASE",
    )?;
    let albums = album_stmt
        .query_map(params![id.to_string()], |row| row.get(0))?
        .collect::<rusqlite::Result<Vec<String>>>()?;
    Ok(ImportBatchSummary {
        id,
        created_at,
        status,
        picture_count,
        in_album_count,
        loose_count: picture_count.saturating_sub(in_album_count),
        albums,
    })
}

/// Pictures of one import still in the library, oldest first and undated ones last.
pub fn batch_pictures(conn: &Connection, batch_id: Uuid) -> Result<Vec<PictureThumb>> {
    if !batch_exists(conn, batch_id)? {
        return Err(CoreError::ImportChoice);
    }
    let mut statement = conn.prepare(
        "SELECT p.id FROM import_item i
           JOIN picture p ON p.id = i.picture_id
          WHERE i.batch_id = ?1
          ORDER BY p.sort_key IS NULL, p.sort_key,
                   (SELECT v.path FROM version v
                     WHERE v.picture_id = p.id AND v.is_primary = 1 LIMIT 1), p.id",
    )?;
    let ids = statement
        .query_map(params![batch_id.to_string()], |row| {
            uuid_text(&row.get::<_, String>(0)?)
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut pictures = Vec::with_capacity(ids.len());
    for id in ids {
        pictures.extend(catalog::picture_thumb(conn, id)?);
    }
    tracing::debug!(%batch_id, pictures = pictures.len(), "import pictures loaded");
    Ok(pictures)
}

/// Deletes the batch's picture files, then the albums this leaves with no picture, event or
/// subalbum. People stay.
pub fn delete_batch(
    root: &Path,
    thumbnails_dir: &Path,
    conn: &mut Connection,
    batch_id: Uuid,
) -> Result<u32> {
    let exists: Option<i64> = conn
        .query_row(
            "SELECT 1 FROM import_batch WHERE id = ?1",
            params![batch_id.to_string()],
            |row| row.get(0),
        )
        .optional()?;
    if exists.is_none() {
        return Err(CoreError::ImportChoice);
    }
    let picture_ids: Vec<Uuid> = {
        let mut stmt = conn.prepare("SELECT picture_id FROM import_item WHERE batch_id = ?1")?;
        let rows = stmt.query_map(params![batch_id.to_string()], |row| {
            uuid_text(&row.get::<_, String>(0)?)
        })?;
        rows.collect::<rusqlite::Result<Vec<_>>>()?
    };
    let album_ids = batch_album_ids(conn, batch_id)?;

    let removed = organize::delete_pictures(root, thumbnails_dir, conn, &picture_ids)?;
    let albums = organize::delete_emptied_albums(conn, &album_ids)?;
    conn.execute(
        "DELETE FROM import_batch WHERE id = ?1",
        params![batch_id.to_string()],
    )?;
    crate::reorganize::remove_empty_folders(root, root);
    // Walk top-level children that may now be empty year folders.
    if let Ok(entries) = std::fs::read_dir(root) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                crate::reorganize::remove_empty_folders(root, &path);
            }
        }
    }
    tracing::info!(%batch_id, pictures = removed, albums, "import batch deleted");
    Ok(removed)
}

/// Albums holding pictures of the batch, and albums the batch created.
fn batch_album_ids(conn: &Connection, batch_id: Uuid) -> Result<Vec<Uuid>> {
    let mut statement = conn.prepare(
        "SELECT p.album_id FROM import_item i JOIN picture p ON p.id = i.picture_id
          WHERE i.batch_id = ?1 AND p.album_id IS NOT NULL
         UNION
         SELECT ap.album_id FROM import_item i JOIN album_picture ap ON ap.picture_id = i.picture_id
          WHERE i.batch_id = ?1
         UNION
         SELECT album_id FROM import_batch_album WHERE batch_id = ?1",
    )?;
    let rows = statement.query_map(params![batch_id.to_string()], |row| {
        uuid_text(&row.get::<_, String>(0)?)
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

/// Faces on the pictures of one import: suggestions to confirm, leftover unknown faces
/// grouped by best match, and how many are already tagged.
pub struct BatchFaces {
    pub suggested: Vec<FaceView>,
    pub untagged: Vec<Vec<FaceView>>,
    pub confirmed: usize,
}

/// Suggested and confirmed faces on the pictures of one import.
pub fn batch_faces(conn: &Connection, batch_id: Uuid) -> Result<BatchFaces> {
    if !batch_exists(conn, batch_id)? {
        return Err(CoreError::ImportChoice);
    }
    let mut suggested = Vec::new();
    let mut confirmed = 0;
    let mut picture_ids = std::collections::HashSet::new();
    for item in items(conn, batch_id)? {
        picture_ids.insert(item.picture_id);
        for face in people::faces_for_picture(conn, item.picture_id)? {
            if face.status == "suggested" {
                suggested.push(face);
            } else if face.status == "confirmed" {
                confirmed += 1;
            }
        }
    }
    suggested.sort_by(|left, right| {
        right
            .confidence
            .partial_cmp(&left.confidence)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    let untagged = people::unknown_groups_among(conn, &picture_ids)?;
    tracing::debug!(
        %batch_id,
        suggested = suggested.len(),
        untagged = untagged.iter().map(Vec::len).sum::<usize>(),
        confirmed,
        "import faces loaded"
    );
    Ok(BatchFaces {
        suggested,
        untagged,
        confirmed,
    })
}

/// Relative folder of `file` inside `source_root`, using `/`.
pub fn relative_folder(file: &Path, source_root: &Path) -> String {
    let Some(parent) = file.parent() else {
        return String::new();
    };
    let Ok(relative) = parent.strip_prefix(source_root) else {
        return String::new();
    };
    relative
        .components()
        .filter_map(|component| match component {
            std::path::Component::Normal(name) => name.to_str(),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join("/")
}

fn batch_exists(conn: &Connection, batch_id: Uuid) -> Result<bool> {
    let found: Option<i64> = conn
        .query_row(
            "SELECT 1 FROM import_batch WHERE id = ?1",
            params![batch_id.to_string()],
            |row| row.get(0),
        )
        .optional()?;
    Ok(found.is_some())
}

fn newest_batch(conn: &Connection) -> Result<Option<(Uuid, String)>> {
    conn.query_row(
        "SELECT id, phase FROM import_batch
          WHERE status = 'active'
          ORDER BY created_at DESC, id DESC LIMIT 1",
        [],
        |row| Ok((uuid_text(&row.get::<_, String>(0)?)?, row.get(1)?)),
    )
    .optional()
    .map_err(CoreError::from)
}

fn items(conn: &Connection, batch_id: Uuid) -> Result<Vec<Item>> {
    let mut stmt = conn.prepare(
        "SELECT i.picture_id, i.source_id, i.folder, p.has_thumbnail
         FROM import_item i
         JOIN picture p ON p.id = i.picture_id
         WHERE i.batch_id = ?1
         ORDER BY p.imported_at, p.id",
    )?;
    let rows = stmt.query_map(params![batch_id.to_string()], |row| {
        Ok(Item {
            picture_id: uuid_text(&row.get::<_, String>(0)?)?,
            source_id: row.get(1)?,
            folder: row.get(2)?,
            has_thumbnail: row.get::<_, Option<i64>>(3)?.unwrap_or(0) != 0, // kept for Item shape / SQL
        })
    })?;
    rows.collect::<std::result::Result<Vec<_>, _>>()
        .map_err(CoreError::from)
}

fn suggestions(conn: &Connection, batch_id: Uuid) -> Result<Vec<SuggestionRow>> {
    let mut stmt = conn.prepare(
        "SELECT id, source_id, folder, name, role,
                date_precision, date_year, date_month, date_day
         FROM import_suggestion
         WHERE batch_id = ?1
         ORDER BY CASE role WHEN 'root' THEN 0 ELSE 1 END, folder, name",
    )?;
    let rows = stmt.query_map(params![batch_id.to_string()], suggestion_row)?;
    rows.collect::<std::result::Result<Vec<_>, _>>()
        .map_err(CoreError::from)
}

fn suggestion_row(row: &Row<'_>) -> rusqlite::Result<SuggestionRow> {
    Ok(SuggestionRow {
        id: uuid_text(&row.get::<_, String>(0)?)?,
        source_id: row.get(1)?,
        folder: row.get(2)?,
        name: row.get(3)?,
        role: row.get(4)?,
        date: catalog::date_from_row(row, 5)?,
    })
}

fn main_events(conn: &Connection, batch_id: Uuid) -> Result<HashMap<String, Option<Uuid>>> {
    let mut stmt =
        conn.prepare("SELECT source_id, event_id FROM import_source WHERE batch_id = ?1")?;
    let rows = stmt.query_map(params![batch_id.to_string()], |row| {
        let event_id: Option<String> = row.get(1)?;
        Ok((
            row.get::<_, String>(0)?,
            event_id.as_deref().map(uuid_text).transpose()?,
        ))
    })?;
    rows.collect::<std::result::Result<_, _>>()
        .map_err(CoreError::from)
}

fn drop_empty_suggestions(
    conn: &Connection,
    suggestions: &[SuggestionRow],
    items: &[Item],
) -> Result<()> {
    for suggestion in suggestions {
        if pictures_for(suggestion, items).is_empty() {
            conn.execute(
                "DELETE FROM import_suggestion WHERE id = ?1",
                params![suggestion.id.to_string()],
            )?;
        }
    }
    Ok(())
}

fn pictures_for(suggestion: &SuggestionRow, items: &[Item]) -> Vec<Uuid> {
    items
        .iter()
        .filter(|item| {
            item.source_id == suggestion.source_id && covers(&suggestion.folder, &item.folder)
        })
        .map(|item| item.picture_id)
        .collect()
}

fn covers(suggestion_folder: &str, picture_folder: &str) -> bool {
    if suggestion_folder.is_empty() {
        return true;
    }
    picture_folder == suggestion_folder
        || picture_folder
            .strip_prefix(suggestion_folder)
            .is_some_and(|rest| rest.starts_with('/'))
}

fn loose_ids(conn: &Connection, items: &[Item]) -> Result<Vec<Uuid>> {
    let mut loose = Vec::new();
    for item in items {
        if in_album(conn, item.picture_id)? || named_event(conn, item.picture_id)? {
            continue;
        }
        loose.push(item.picture_id);
    }
    Ok(loose)
}

fn in_album(conn: &Connection, picture_id: Uuid) -> Result<bool> {
    let found: Option<i64> = conn
        .query_row(
            "SELECT 1 FROM album_picture WHERE picture_id = ?1
             UNION
             SELECT 1 FROM picture p
             JOIN album_event ae ON ae.event_id = p.event_id
             WHERE p.id = ?1
             LIMIT 1",
            params![picture_id.to_string()],
            |row| row.get(0),
        )
        .optional()?;
    Ok(found.is_some())
}

fn named_event(conn: &Connection, picture_id: Uuid) -> Result<bool> {
    let label: Option<String> = conn.query_row(
        "SELECT e.label FROM picture p JOIN event e ON e.id = p.event_id WHERE p.id = ?1",
        params![picture_id.to_string()],
        |row| row.get(0),
    )?;
    Ok(label.is_some())
}

fn allowed_pictures(conn: &Connection, request: &AssignRequest) -> Result<HashSet<Uuid>> {
    let items = items(conn, request.batch_id)?;
    let Some(suggestion_id) = request.suggestion_id else {
        return Ok(items.into_iter().map(|item| item.picture_id).collect());
    };
    let suggestion = suggestions(conn, request.batch_id)?
        .into_iter()
        .find(|row| row.id == suggestion_id)
        .ok_or(CoreError::ImportChoice)?;
    Ok(pictures_for(&suggestion, &items).into_iter().collect())
}

fn suggestion_role(conn: &Connection, id: Uuid) -> Result<Option<String>> {
    conn.query_row(
        "SELECT role FROM import_suggestion WHERE id = ?1",
        params![id.to_string()],
        |row| row.get(0),
    )
    .optional()
    .map_err(CoreError::from)
}

fn create_event(conn: &Connection, name: &str, date: Option<PartialDate>) -> Result<Uuid> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 80 {
        return Err(CoreError::InvalidName);
    }
    let key = EventKey {
        date,
        label: Some(name.to_owned()),
    };
    let folder = layout::event_folder(&key);
    if catalog::event_id_by_folder(conn, &folder)?.is_some() {
        return Err(CoreError::EventFolderTaken(folder));
    }
    catalog::find_or_create_event(conn, &key, &folder)
}

fn add_pictures(root: &Path, conn: &Connection, album_id: Uuid, pictures: &[Uuid]) -> Result<()> {
    let mut owned = organize::album(conn, album_id)?.pictures;
    for picture in pictures {
        if !owned.contains(picture) {
            owned.push(*picture);
        }
    }
    organize::set_album_pictures(root, conn, album_id, &owned)?;
    Ok(())
}

fn remember_batch_album(conn: &Connection, batch_id: Uuid, album_id: Uuid) -> Result<()> {
    conn.execute(
        "INSERT OR IGNORE INTO import_batch_album (batch_id, album_id) VALUES (?1, ?2)",
        params![batch_id.to_string(), album_id.to_string()],
    )?;
    Ok(())
}

fn link_album(conn: &Connection, album_id: Uuid, event_id: Option<Uuid>) -> Result<()> {
    let Some(event_id) = event_id else {
        return Ok(());
    };
    if organize::album(conn, album_id)?.event_id.is_some() {
        return Ok(());
    }
    organize::set_album_link(conn, album_id, Some(event_id))?;
    Ok(())
}

fn remember_main_event(conn: &Connection, request: &AssignRequest, event_id: Uuid) -> Result<()> {
    let Some(suggestion_id) = request.suggestion_id else {
        return Ok(());
    };
    if suggestion_role(conn, suggestion_id)?.as_deref() != Some("root") {
        return Ok(());
    }
    let source_id: Option<String> = conn
        .query_row(
            "SELECT source_id FROM import_suggestion WHERE id = ?1",
            params![suggestion_id.to_string()],
            |row| row.get(0),
        )
        .optional()?;
    let Some(source_id) = source_id else {
        return Ok(());
    };
    conn.execute(
        "UPDATE import_source SET event_id = ?3 WHERE batch_id = ?1 AND source_id = ?2",
        params![
            request.batch_id.to_string(),
            source_id,
            event_id.to_string()
        ],
    )?;
    Ok(())
}

fn move_pictures(
    root: &Path,
    conn: &mut Connection,
    pictures: &[Uuid],
    event_id: Uuid,
) -> Result<()> {
    let event = catalog::event(conn, event_id)?;
    let video_root = crate::settings::video_library(conn)?;
    let target = layout::library_path(root, &event.folder);
    std::fs::create_dir_all(&target).map_err(|error| CoreError::io(&target, error))?;

    let mut moved = Vec::new();
    let mut updates = Vec::new();
    let result = (|| -> Result<()> {
        for picture_id in pictures {
            if picture_event(conn, *picture_id)? == event_id {
                continue;
            }
            for version in catalog::versions(conn, *picture_id)? {
                let video = crate::video::relative_path(&version.path).is_some();
                let media_root = if video {
                    video_root.as_deref().unwrap_or(root)
                } else {
                    root
                };
                let Some(source) =
                    crate::video::media_file(root, video_root.as_deref(), &version.path)
                else {
                    continue;
                };
                let target_dir = layout::library_path(media_root, &event.folder);
                std::fs::create_dir_all(&target_dir)
                    .map_err(|error| CoreError::io(&target_dir, error))?;
                let file_name = source
                    .file_name()
                    .and_then(|name| name.to_str())
                    .unwrap_or("picture");
                let file_name =
                    layout::unique_file_name(file_name, |name| target_dir.join(name).exists());
                let destination = target_dir.join(&file_name);
                relocate(&source, &destination)?;
                moved.push(Moved {
                    from: source,
                    to: destination.clone(),
                });
                let relative = format!("{}/{file_name}", event.folder);
                let stored = if video {
                    crate::video::stored_path(&relative)
                } else {
                    relative
                };
                updates.push((version.id, stored));
            }
        }
        let tx = conn.transaction()?;
        for (version_id, path) in &updates {
            catalog::set_version_path(&tx, *version_id, path)?;
        }
        for picture_id in pictures {
            tx.execute(
                "UPDATE picture SET event_id = ?2 WHERE id = ?1",
                params![picture_id.to_string(), event_id.to_string()],
            )?;
        }
        tx.commit()?;
        Ok(())
    })();

    if let Err(error) = result {
        for file in moved.iter().rev() {
            restore(file);
        }
        return Err(error);
    }
    for file in &moved {
        if let Some(parent) = file.from.parent() {
            remove_empty_folders(root, parent);
        }
    }
    tracing::debug!(files = updates.len(), folder = %event.folder, "pictures moved into event");
    Ok(())
}

/// Moves pictures into an existing event, then drops events that this left empty.
pub fn move_to_event(
    root: &Path,
    conn: &mut Connection,
    pictures: &[Uuid],
    event_id: Uuid,
) -> Result<()> {
    move_pictures(root, conn, pictures, event_id)?;
    catalog::delete_empty_events(conn)?;
    organize::forget_absent_covers(conn)?;
    tracing::info!(%event_id, pictures = pictures.len(), "pictures moved to event");
    Ok(())
}

/// Moves each picture out of its current event and into the plain folder for its own date.
pub fn release_pictures(root: &Path, conn: &mut Connection, pictures: &[Uuid]) -> Result<()> {
    let mut groups: HashMap<Uuid, Vec<Uuid>> = HashMap::new();
    for picture_id in pictures {
        let (current, date) = picture_home(conn, *picture_id)?;
        let key = EventKey { date, label: None };
        let folder = layout::event_folder(&key);
        let destination = catalog::find_or_create_event(conn, &key, &folder)?;
        if destination == current {
            continue;
        }
        groups.entry(destination).or_default().push(*picture_id);
    }
    for (event_id, ids) in groups {
        move_pictures(root, conn, &ids, event_id)?;
    }
    catalog::delete_empty_events(conn)?;
    organize::forget_absent_covers(conn)?;
    tracing::info!(
        pictures = pictures.len(),
        "pictures released from their events"
    );
    Ok(())
}

/// Removes the event and puts its pictures back in the folder for their own date.
pub fn delete_event_keeping_pictures(root: &Path, conn: &mut Connection, id: Uuid) -> Result<()> {
    catalog::event(conn, id)?;
    let pictures = catalog::event_picture_ids(conn, id)?;
    release_pictures(root, conn, &pictures)?;
    conn.execute("DELETE FROM event WHERE id = ?1", params![id.to_string()])?;
    tracing::info!(%id, pictures = pictures.len(), "event deleted, pictures kept");
    Ok(())
}

fn picture_home(conn: &Connection, id: Uuid) -> Result<(Uuid, Option<PartialDate>)> {
    let row = conn
        .query_row(
            "SELECT event_id, date_precision, date_year, date_month, date_day
             FROM picture WHERE id = ?1",
            params![id.to_string()],
            |row| Ok((row.get::<_, String>(0)?, catalog::date_from_row(row, 1)?)),
        )
        .optional()?
        .ok_or(CoreError::PictureNotFound(id))?;
    Ok((uuid_owned(row.0)?, row.1))
}

fn picture_event(conn: &Connection, picture_id: Uuid) -> Result<Uuid> {
    let id: String = conn.query_row(
        "SELECT event_id FROM picture WHERE id = ?1",
        params![picture_id.to_string()],
        |row| row.get(0),
    )?;
    uuid_owned(id)
}

struct Moved {
    from: PathBuf,
    to: PathBuf,
}

fn relocate(from: &Path, to: &Path) -> Result<()> {
    std::fs::rename(from, to).map_err(|error| CoreError::io(from, error))?;
    let pairs = sidecar_pairs(from, to);
    for (source, destination) in &pairs {
        if !source.is_file() {
            continue;
        }
        if let Err(error) = std::fs::rename(source, destination) {
            let _ = std::fs::rename(to, from);
            for (source, destination) in &pairs {
                if destination.is_file() && !source.exists() {
                    let _ = std::fs::rename(destination, source);
                }
            }
            return Err(CoreError::io(source, error));
        }
    }
    Ok(())
}

fn restore(moved: &Moved) {
    if relocate(&moved.to, &moved.from).is_err() {
        tracing::error!(path = %moved.to.display(), "could not move a picture back");
    }
}

fn sidecar_pairs(from: &Path, to: &Path) -> [(PathBuf, PathBuf); 2] {
    [
        (metadata::sidecar_path(from), metadata::sidecar_path(to)),
        (from.with_extension("xmp"), to.with_extension("xmp")),
    ]
}

fn remove_empty_folders(root: &Path, folder: &Path) {
    let mut current = Some(folder);
    while let Some(dir) = current.filter(|dir| *dir != root && dir.starts_with(root)) {
        if !dir.exists() {
            current = dir.parent();
            continue;
        }
        let empty = std::fs::read_dir(dir).is_ok_and(|mut entries| entries.next().is_none());
        if !empty {
            break;
        }
        if std::fs::remove_dir(dir).is_err() {
            break;
        }
        current = dir.parent();
    }
}

fn event_options(conn: &Connection) -> Result<Vec<EventOption>> {
    let mut stmt = conn.prepare(
        "SELECT id, label, date_precision, date_year, date_month, date_day
         FROM event
         ORDER BY sort_key IS NULL, sort_key DESC, folder",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok(EventOption {
            id: uuid_text(&row.get::<_, String>(0)?)?,
            label: row.get(1)?,
            date: catalog::date_from_row(row, 2)?,
        })
    })?;
    rows.collect::<std::result::Result<Vec<_>, _>>()
        .map_err(CoreError::from)
}

fn folder_chain(folder: &str) -> Vec<String> {
    let mut chain = Vec::new();
    let mut current = String::new();
    for part in folder.split('/').filter(|part| !part.is_empty()) {
        if !current.is_empty() {
            current.push('/');
        }
        current.push_str(part);
        chain.push(current.clone());
    }
    chain
}

fn source_name(source_id: &str) -> String {
    Path::new(source_id)
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or(source_id)
        .to_owned()
}

fn title_and_date(folder_name: &str) -> (String, Option<PartialDate>) {
    let parsed = crate::dates::parse_folder_dates(folder_name);
    (parsed.name, parsed.start)
}

fn parent_folder(folder: &str) -> Option<&str> {
    folder
        .rsplit_once('/')
        .map(|(parent, _)| parent)
        .or(if folder.is_empty() { None } else { Some("") })
}

/// Album already assigned to pictures in the parent folder of this suggestion (same import source).
fn infer_parent_album(conn: &Connection, request: &AssignRequest) -> Result<Option<Uuid>> {
    let Some(suggestion_id) = request.suggestion_id else {
        return Ok(None);
    };
    let Some(row) = suggestions(conn, request.batch_id)?
        .into_iter()
        .find(|item| item.id == suggestion_id)
    else {
        return Ok(None);
    };
    if row.role != "sub" {
        return Ok(None);
    }
    let Some(parent) = parent_folder(&row.folder) else {
        return Ok(None);
    };
    let batch_items = items(conn, request.batch_id)?;
    let mut fallback = None;
    for item in &batch_items {
        if item.source_id != row.source_id {
            continue;
        }
        let in_parent_folder = if parent.is_empty() {
            item.folder.is_empty()
        } else {
            item.folder == parent
        };
        let album_id: Option<String> = conn
            .query_row(
                "SELECT album_id FROM picture WHERE id = ?1",
                params![item.picture_id.to_string()],
                |db_row| db_row.get(0),
            )
            .optional()?
            .flatten();
        let Some(album_id) = album_id
            .as_deref()
            .map(|text| uuid_owned(text.to_owned()))
            .transpose()?
        else {
            continue;
        };
        if in_parent_folder {
            return Ok(Some(album_id));
        }
        if fallback.is_none() {
            fallback = Some(album_id);
        }
    }
    Ok(fallback)
}

fn earliest_filename_date(conn: &Connection, picture_ids: &[Uuid]) -> Result<Option<PartialDate>> {
    let mut best: Option<PartialDate> = None;
    for picture_id in picture_ids {
        let path: Option<String> = conn
            .query_row(
                "SELECT v.path FROM picture p
                 JOIN version v ON v.id = p.primary_version_id
                 WHERE p.id = ?1",
                params![picture_id.to_string()],
                |row| row.get(0),
            )
            .optional()?;
        let Some(path) = path else {
            continue;
        };
        let Some(name) = Path::new(&path).file_name().and_then(|name| name.to_str()) else {
            continue;
        };
        let Some(date) = crate::dates::parse_date_in_name(name) else {
            continue;
        };
        best = Some(match best {
            None => date,
            Some(current) if date.sort_key(None) < current.sort_key(None) => date,
            Some(current) => current,
        });
    }
    Ok(best)
}

fn now_unix() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs() as i64)
        .unwrap_or(0)
}

fn uuid_text(text: &str) -> rusqlite::Result<Uuid> {
    Uuid::parse_str(text).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(error))
    })
}

fn uuid_owned(text: String) -> Result<Uuid> {
    Uuid::parse_str(&text).map_err(|_| CoreError::ImportChoice)
}
