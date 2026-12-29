//! Editing picture and event metadata.
//!
//! Picture files are written first (following the library's metadata writing setting), then
//! the database is updated to match. If a write fails part-way, the versions already written
//! are recorded so the index keeps tracking the real files.

use std::path::{Path, PathBuf};

use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::catalog::{self, EventRecord, PictureDetails, VersionInfo};
use crate::dates::{PartialDate, TimeOfDay};
use crate::error::{CoreError, Result};
use crate::layout::{self, EventKey};
use crate::metadata::{
    self, GpsPosition, LocationPrecision, PlaceName, WritableMetadata, WriteMode, WriteResult,
};
use crate::progress;
use crate::settings;

/// What to do with one field.
#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
#[serde(tag = "op", content = "value", rename_all = "camelCase")]
pub enum FieldChange<T> {
    #[default]
    Keep,
    Set(T),
    Clear,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DateTaken {
    pub date: PartialDate,
    pub time: Option<TimeOfDay>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(tag = "op", content = "value", rename_all = "camelCase")]
pub enum KeywordChange {
    #[default]
    Keep,
    Set(Vec<String>),
    /// Removes, then adds (for editing many pictures with different keywords).
    Change {
        #[serde(default)]
        add: Vec<String>,
        #[serde(default)]
        remove: Vec<String>,
    },
}

/// An edit applied to one picture or to every picture of an event.
#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct MetadataPatch {
    pub date: FieldChange<DateTaken>,
    pub gps: FieldChange<GpsPosition>,
    pub place: FieldChange<PlaceName>,
    pub description: FieldChange<String>,
    pub keywords: KeywordChange,
    /// Stored with a `gps` change. Omitted means an edited point is exact.
    #[serde(default)]
    pub precision: Option<LocationPrecision>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BulkEditSummary {
    pub edited: usize,
    pub unchanged: usize,
    pub failed: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EventChange {
    pub label: Option<String>,
    pub date: Option<PartialDate>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EventEditResult {
    /// Pictures whose date followed the event's date.
    pub pictures: BulkEditSummary,
    pub folder: String,
}

enum Outcome {
    Edited,
    Unchanged,
}

pub fn edit_picture(
    root: &Path,
    conn: &mut Connection,
    id: Uuid,
    patch: &MetadataPatch,
) -> Result<PictureDetails> {
    validate(patch)?;
    let mode = settings::metadata_writing(conn)?.write_mode();
    progress::report(0, 1);
    apply_to_picture(root, conn, id, patch, mode)?;
    if !matches!(patch.date, FieldChange::Keep) {
        crate::album_people::refresh(conn)?;
    }
    progress::report(1, 1);
    catalog::picture_details(conn, id)
}

/// Applies the same edit to every picture of an event. Failures are counted, not fatal.
pub fn edit_event_pictures(
    root: &Path,
    conn: &mut Connection,
    event_id: Uuid,
    patch: &MetadataPatch,
) -> Result<BulkEditSummary> {
    validate(patch)?;
    let mode = settings::metadata_writing(conn)?.write_mode();
    let ids = catalog::event_picture_ids(conn, event_id)?;
    tracing::info!(%event_id, pictures = ids.len(), "bulk edit started");
    let summary = apply_to_pictures(root, conn, &ids, |_| Some(patch.clone()), mode);
    if !matches!(patch.date, FieldChange::Keep) {
        crate::album_people::refresh(conn)?;
    }
    tracing::info!(?summary, "bulk edit finished");
    Ok(summary)
}

/// How time is handled when setting a date on many pictures.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum BulkTimeMode {
    /// Leave each picture's existing time.
    Keep,
    /// Clear time on every picture (date only, or with a new date).
    Clear,
}

/// Set or clear the taken date on many pictures.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BulkDateEdit {
    pub picture_ids: Vec<Uuid>,
    /// `None` clears date and time. `Some` sets that date on every picture.
    pub date: Option<PartialDate>,
    /// Used only when `date` is `Some`.
    #[serde(default = "default_keep_time")]
    pub time: BulkTimeMode,
}

fn default_keep_time() -> BulkTimeMode {
    BulkTimeMode::Keep
}

/// Applies a date (or clears it) to the given pictures. Failures are counted, not fatal.
pub fn edit_pictures_date(
    root: &Path,
    conn: &mut Connection,
    edit: &BulkDateEdit,
) -> Result<BulkEditSummary> {
    if edit.picture_ids.is_empty() {
        return Ok(BulkEditSummary::default());
    }
    if let Some(date) = edit.date
        && !is_valid_date(date)
    {
        return Err(CoreError::InvalidDate);
    }
    let mode = settings::metadata_writing(conn)?.write_mode();
    tracing::info!(
        pictures = edit.picture_ids.len(),
        clear = edit.date.is_none(),
        ?edit.time,
        "bulk date edit started"
    );
    let summary = apply_to_pictures(
        root,
        conn,
        &edit.picture_ids,
        |details| {
            let patch = match edit.date {
                None => MetadataPatch {
                    date: FieldChange::Clear,
                    ..MetadataPatch::default()
                },
                Some(date) => {
                    let time = match edit.time {
                        BulkTimeMode::Keep => details.time,
                        BulkTimeMode::Clear => None,
                    };
                    MetadataPatch {
                        date: FieldChange::Set(DateTaken { date, time }),
                        ..MetadataPatch::default()
                    }
                }
            };
            Some(patch)
        },
        mode,
    );
    crate::album_people::refresh(conn)?;
    tracing::info!(?summary, "bulk date edit finished");
    Ok(summary)
}

/// One picture's date and time, written into the file.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PictureDateWrite {
    pub picture_id: Uuid,
    pub date: PartialDate,
    pub time: Option<TimeOfDay>,
}

/// Writes a date and time on each picture. A picture whose date and time already match is left alone.
pub fn write_picture_dates(
    root: &Path,
    conn: &mut Connection,
    writes: &[PictureDateWrite],
) -> Result<BulkEditSummary> {
    if writes.is_empty() {
        return Ok(BulkEditSummary::default());
    }
    for write in writes {
        if !is_valid_date(write.date) {
            return Err(CoreError::InvalidDate);
        }
    }
    let mode = settings::metadata_writing(conn)?.write_mode();
    let by_id: std::collections::HashMap<Uuid, PictureDateWrite> = writes
        .iter()
        .map(|write| (write.picture_id, *write))
        .collect();
    let ids: Vec<Uuid> = writes.iter().map(|write| write.picture_id).collect();
    tracing::info!(pictures = ids.len(), "picture date writes started");
    let summary = apply_to_pictures(
        root,
        conn,
        &ids,
        |details| {
            let write = by_id.get(&details.id)?;
            if details.date == Some(write.date) && details.time == write.time {
                return None;
            }
            Some(MetadataPatch {
                date: FieldChange::Set(DateTaken {
                    date: write.date,
                    time: write.time,
                }),
                ..MetadataPatch::default()
            })
        },
        mode,
    );
    crate::album_people::refresh(conn)?;
    tracing::info!(?summary, "picture date writes finished");
    Ok(summary)
}

/// Renames and/or re-dates an event. Pictures dated like the event (or undated) follow the
/// new date; the event folder is renamed to match.
pub fn edit_event(
    root: &Path,
    conn: &mut Connection,
    event_id: Uuid,
    change: &EventChange,
) -> Result<EventEditResult> {
    if change.date.is_some_and(|d| !is_valid_date(d)) {
        return Err(CoreError::InvalidDate);
    }
    let event = catalog::event(conn, event_id)?;
    let key = EventKey {
        date: change.date,
        label: change
            .label
            .as_deref()
            .map(str::trim)
            .filter(|l| !l.is_empty())
            .map(str::to_owned),
    };
    let folder = layout::event_folder(&key);
    ensure_folder_free(root, conn, &event, &folder)?;

    let pictures = if key.date == event.date {
        BulkEditSummary::default()
    } else {
        redate_pictures(root, conn, &event, key.date)?
    };
    move_event(root, conn, &event, &key, &folder)?;
    if key.date != event.date {
        crate::album_people::refresh(conn)?;
    }
    tracing::info!(%event_id, from = %event.folder, to = %folder, ?pictures, "event edited");
    Ok(EventEditResult { pictures, folder })
}

/// Pure: the picture's metadata after the edit.
pub fn apply(patch: &MetadataPatch, current: &WritableMetadata) -> WritableMetadata {
    let (date, time) = match &patch.date {
        FieldChange::Keep => (current.date, current.time),
        FieldChange::Set(taken) => (Some(taken.date), taken.time),
        FieldChange::Clear => (None, None),
    };
    WritableMetadata {
        picture_id: current.picture_id,
        date,
        time,
        gps: changed(&patch.gps, current.gps),
        place: changed(&patch.place, Some(current.place.clone())).unwrap_or_default(),
        description: changed(&patch.description, current.description.clone()),
        keywords: apply_keywords(&patch.keywords, &current.keywords),
        ..current.clone()
    }
}

fn changed<T: Clone>(change: &FieldChange<T>, current: Option<T>) -> Option<T> {
    match change {
        FieldChange::Keep => current,
        FieldChange::Set(value) => Some(value.clone()),
        FieldChange::Clear => None,
    }
}

/// Keyword matching ignores case; existing spellings are kept.
fn apply_keywords(change: &KeywordChange, current: &[String]) -> Vec<String> {
    let contains = |list: &[String], keyword: &str| {
        list.iter()
            .any(|k| k.trim().to_lowercase() == keyword.trim().to_lowercase())
    };
    let KeywordChange::Change { add, remove } = change else {
        return match change {
            KeywordChange::Set(keywords) => keywords.clone(),
            _ => current.to_vec(),
        };
    };
    let mut keywords: Vec<String> = current
        .iter()
        .filter(|k| !contains(remove, k))
        .cloned()
        .collect();
    for keyword in add {
        if !contains(&keywords, keyword) {
            keywords.push(keyword.clone());
        }
    }
    keywords
}

/// Renames a keyword on every picture that has it, and writes the files.
pub fn rename_keyword(
    root: &Path,
    conn: &mut Connection,
    from: &str,
    to: &str,
) -> Result<BulkEditSummary> {
    let from = from.trim();
    let to = to.trim();
    if from.is_empty() || to.is_empty() {
        return Err(CoreError::InvalidName);
    }
    if from.eq_ignore_ascii_case(to) {
        return Ok(BulkEditSummary::default());
    }
    change_keyword(root, conn, from, Some(to))
}

/// Removes a keyword from every picture that has it, and writes the files.
pub fn remove_keyword(
    root: &Path,
    conn: &mut Connection,
    keyword: &str,
) -> Result<BulkEditSummary> {
    let keyword = keyword.trim();
    if keyword.is_empty() {
        return Err(CoreError::InvalidName);
    }
    change_keyword(root, conn, keyword, None)
}

fn change_keyword(
    root: &Path,
    conn: &mut Connection,
    keyword: &str,
    replacement: Option<&str>,
) -> Result<BulkEditSummary> {
    let ids = picture_ids_with_keyword(conn, keyword)?;
    let mode = settings::metadata_writing(conn)?.write_mode();
    let add = replacement
        .map(|value| vec![value.to_owned()])
        .unwrap_or_default();
    let summary = apply_to_pictures(
        root,
        conn,
        &ids,
        |_| {
            Some(MetadataPatch {
                keywords: KeywordChange::Change {
                    add: add.clone(),
                    remove: vec![keyword.to_owned()],
                },
                ..Default::default()
            })
        },
        mode,
    );
    tracing::info!(
        keyword,
        replaced = replacement.is_some(),
        ?summary,
        "keyword updated"
    );
    Ok(summary)
}

fn picture_ids_with_keyword(conn: &Connection, keyword: &str) -> Result<Vec<Uuid>> {
    let mut statement =
        conn.prepare("SELECT picture_id FROM picture_keyword WHERE keyword = ?1 COLLATE NOCASE")?;
    let ids = statement
        .query_map(rusqlite::params![keyword], |row| row.get::<_, String>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    ids.into_iter()
        .map(|id| {
            Uuid::parse_str(&id).map_err(|error| {
                rusqlite::Error::FromSqlConversionFailure(
                    0,
                    rusqlite::types::Type::Text,
                    Box::new(error),
                )
                .into()
            })
        })
        .collect()
}

fn validate(patch: &MetadataPatch) -> Result<()> {
    if let FieldChange::Set(taken) = &patch.date {
        let time_ok = taken
            .time
            .is_none_or(|t| t.hour < 24 && t.minute < 60 && t.second < 60);
        if !is_valid_date(taken.date) || !time_ok {
            return Err(CoreError::InvalidDate);
        }
    }
    if let FieldChange::Set(gps) = &patch.gps
        && !gps.is_usable()
    {
        return Err(CoreError::InvalidLocation);
    }
    Ok(())
}

fn is_valid_date(date: PartialDate) -> bool {
    PartialDate::from_parts(
        date.precision(),
        date.year(),
        date.month_value(),
        date.day_value(),
    ) == Some(date)
        && (1..=9999).contains(&date.year())
}

fn apply_to_pictures(
    root: &Path,
    conn: &mut Connection,
    ids: &[Uuid],
    patch_for: impl Fn(&PictureDetails) -> Option<MetadataPatch>,
    mode: Option<WriteMode>,
) -> BulkEditSummary {
    let mut summary = BulkEditSummary::default();
    let total = u32::try_from(ids.len()).unwrap_or(u32::MAX);
    if total > 0 {
        progress::report(0, total);
    }
    for (index, &id) in ids.iter().enumerate() {
        let outcome = catalog::picture_details(conn, id).and_then(|details| {
            let Some(patch) = patch_for(&details) else {
                return Ok(Outcome::Unchanged);
            };
            apply_to_picture(root, conn, id, &patch, mode)
        });
        match outcome {
            Ok(Outcome::Edited) => summary.edited += 1,
            Ok(Outcome::Unchanged) => summary.unchanged += 1,
            Err(e) => {
                tracing::error!(picture = %id, error = %e, "could not edit picture");
                summary.failed += 1;
            }
        }
        if total > 0 {
            progress::report(u32::try_from(index + 1).unwrap_or(total), total);
        }
    }
    summary
}

fn apply_to_picture(
    root: &Path,
    conn: &mut Connection,
    id: Uuid,
    patch: &MetadataPatch,
    mode: Option<WriteMode>,
) -> Result<Outcome> {
    let details = catalog::picture_details(conn, id)?;
    let current = details.writable().normalized();
    let updated = apply(patch, &current).normalized();
    if updated.matches(&current) {
        let changed = store_precision(conn, id, patch)?;
        return Ok(if changed {
            Outcome::Edited
        } else {
            Outcome::Unchanged
        });
    }

    let (written, failure) = write_files(root, &details.versions, &updated, mode);
    let tx = conn.transaction()?;
    for file in &written {
        catalog::update_version_file(
            &tx,
            file.version_id,
            &file.result.file_hash,
            None,
            file.result.file_size,
            file.file_modified,
        )?;
    }
    if let Some(error) = failure {
        tx.commit()?;
        return Err(error);
    }
    catalog::update_picture_fields(&tx, id, &updated)?;
    store_precision(&tx, id, patch)?;
    tx.commit()?;
    if !matches!(patch.date, FieldChange::Keep) {
        auto_reorganize_after_date_edit(root, conn, id);
    }
    tracing::debug!(picture = %id, files = written.len(), "picture edited");
    Ok(Outcome::Edited)
}

/// A date edit can rename the home-album folder, because an album range follows its
/// pictures, so the whole album tree is reorganized and every member follows the rename.
/// Loose year/Undated files follow their own folder on their date edit. Pictures that
/// still live in a labeled event folder are left for event rename/move.
fn auto_reorganize_after_date_edit(root: &Path, conn: &Connection, picture_id: Uuid) {
    let result = match home_album_id(conn, picture_id) {
        Ok(Some(album_id)) => {
            crate::reorganize::reorganize_album_tree(root, conn, album_id).map(|_| ())
        }
        Ok(None) => match primary_relative_path(conn, picture_id) {
            Some(path) if is_loose_library_path(&path) => {
                crate::reorganize::reorganize_pictures(root, conn, &[picture_id]).map(|_| ())
            }
            _ => Ok(()),
        },
        Err(error) => Err(error),
    };
    if let Err(error) = result {
        tracing::warn!(picture = %picture_id, error = %error, "reorganize after date edit failed");
    }
}

fn home_album_id(conn: &Connection, picture_id: Uuid) -> Result<Option<Uuid>> {
    Ok(conn.query_row(
        "SELECT album_id FROM picture WHERE id = ?1",
        params![picture_id.to_string()],
        |row| {
            let album: Option<String> = row.get(0)?;
            album.map(crate::reorganize::parse_uuid).transpose()
        },
    )?)
}

fn primary_relative_path(conn: &Connection, picture_id: Uuid) -> Option<String> {
    let versions = catalog::versions(conn, picture_id).ok()?;
    versions
        .iter()
        .find(|version| version.is_primary)
        .or_else(|| versions.first())
        .map(|version| version.path.clone())
}

fn is_loose_library_path(relative: &str) -> bool {
    let mut parts = relative.split('/');
    let Some(folder) = parts.next() else {
        return false;
    };
    if parts.next().is_none() || parts.next().is_some() {
        return false;
    }
    folder == layout::UNDATED_FOLDER
        || (folder.len() == 4 && folder.chars().all(|c| c.is_ascii_digit()))
        || (folder.len() == 5
            && folder.ends_with('s')
            && folder[..4].chars().all(|c| c.is_ascii_digit()))
}

/// Writes location precision when `gps` is set or cleared. Returns whether the stored value changed.
fn store_precision(conn: &Connection, id: Uuid, patch: &MetadataPatch) -> Result<bool> {
    let next = match &patch.gps {
        FieldChange::Keep => return Ok(false),
        FieldChange::Clear => None,
        FieldChange::Set(_) => Some(patch.precision.unwrap_or(LocationPrecision::Exact).as_str()),
    };
    if catalog::location_precision(conn, id)?.as_deref() == next {
        return Ok(false);
    }
    catalog::set_location_precision(conn, id, next)?;
    Ok(true)
}

struct FileWrite {
    version_id: Uuid,
    result: WriteResult,
    file_modified: Option<i64>,
}

/// Writes every version file; stops at the first failure. `mode: None` writes nothing.
fn write_files(
    root: &Path,
    versions: &[VersionInfo],
    metadata: &WritableMetadata,
    mode: Option<WriteMode>,
) -> (Vec<FileWrite>, Option<CoreError>) {
    let Some(mode) = mode else {
        return (Vec::new(), None);
    };
    let mut written = Vec::new();
    for version in versions {
        if crate::video::relative_path(&version.path).is_some() {
            continue;
        }
        let path = layout::library_path(root, &version.path);
        match metadata::write(&path, metadata, mode) {
            Ok(result) => written.push(FileWrite {
                version_id: version.id,
                file_modified: metadata::file_stamp(&path),
                result,
            }),
            Err(e) => {
                tracing::error!(path = %path.display(), error = %e, "could not write metadata");
                return (written, Some(e));
            }
        }
    }
    (written, None)
}

fn redate_pictures(
    root: &Path,
    conn: &mut Connection,
    event: &EventRecord,
    date: Option<PartialDate>,
) -> Result<BulkEditSummary> {
    let mode = settings::metadata_writing(conn)?.write_mode();
    let ids = catalog::event_picture_ids(conn, event.id)?;
    let patch_for = |details: &PictureDetails| {
        let follows_event = details.date.is_none() || details.date == event.date;
        if !follows_event {
            return None;
        }
        let date = match date {
            Some(date) => FieldChange::Set(DateTaken {
                date,
                time: details.time,
            }),
            None => FieldChange::Clear,
        };
        Some(MetadataPatch {
            date,
            ..MetadataPatch::default()
        })
    };
    Ok(apply_to_pictures(root, conn, &ids, patch_for, mode))
}

fn ensure_folder_free(
    root: &Path,
    conn: &Connection,
    event: &EventRecord,
    folder: &str,
) -> Result<()> {
    if folder == event.folder {
        return Ok(());
    }
    let taken_in_db =
        catalog::event_id_by_folder(conn, folder)?.is_some_and(|other| other != event.id);
    let case_only_rename = folder.to_lowercase() == event.folder.to_lowercase();
    let taken_on_disk = !case_only_rename && layout::library_path(root, folder).exists();
    if taken_in_db || taken_on_disk {
        return Err(CoreError::EventFolderTaken(folder.to_owned()));
    }
    Ok(())
}

fn move_event(
    root: &Path,
    conn: &mut Connection,
    event: &EventRecord,
    key: &EventKey,
    folder: &str,
) -> Result<()> {
    if folder == event.folder {
        return catalog::update_event(conn, event.id, key, folder);
    }
    let from = layout::library_path(root, &event.folder);
    let to = layout::library_path(root, folder);
    if let Some(parent) = to.parent() {
        std::fs::create_dir_all(parent).map_err(|e| CoreError::io(parent, e))?;
    }
    if catalog::has_nested_event_folders(conn, &event.folder)? {
        move_files(root, conn, event, key, folder)?;
    } else {
        rename_folder(conn, event, key, folder, &from, &to)?;
    }
    remove_empty_folders(root, &from);
    Ok(())
}

/// Renames the whole folder, so any other files in it (notes, unsupported files) follow.
fn rename_folder(
    conn: &mut Connection,
    event: &EventRecord,
    key: &EventKey,
    folder: &str,
    from: &Path,
    to: &Path,
) -> Result<()> {
    let moved = from.is_dir();
    if moved {
        std::fs::rename(from, to).map_err(|e| CoreError::io(from, e))?;
    }
    rename_video_folder(conn, &event.folder, folder)?;
    let mut record = || -> Result<()> {
        let tx = conn.transaction()?;
        catalog::update_event(&tx, event.id, key, folder)?;
        let paths = catalog::move_version_paths(&tx, &event.folder, folder)?;
        tx.commit()?;
        tracing::debug!(paths, "event folder renamed");
        Ok(())
    };
    record().inspect_err(|_| {
        if moved && let Err(e) = std::fs::rename(to, from) {
            tracing::error!(error = %e, "could not move the event folder back");
        }
    })
}

fn rename_video_folder(conn: &Connection, old_folder: &str, new_folder: &str) -> Result<()> {
    let Some(video_root) = crate::settings::video_library(conn)? else {
        return Ok(());
    };
    let from = layout::library_path(&video_root, old_folder);
    let to = layout::library_path(&video_root, new_folder);
    if !from.is_dir() {
        return Ok(());
    }
    if let Some(parent) = to.parent() {
        std::fs::create_dir_all(parent).map_err(|error| CoreError::io(parent, error))?;
    }
    std::fs::rename(&from, &to).map_err(|error| CoreError::io(&from, error))?;
    Ok(())
}

/// Moves the event's picture files (and their sidecars) one by one, for folders that also
/// hold other events (the plain `Undated` folder).
fn move_files(
    root: &Path,
    conn: &mut Connection,
    event: &EventRecord,
    key: &EventKey,
    folder: &str,
) -> Result<()> {
    let video_root = crate::settings::video_library(conn)?;
    let target = layout::library_path(root, folder);
    std::fs::create_dir_all(&target).map_err(|e| CoreError::io(&target, e))?;
    let mut moves: Vec<(Uuid, String)> = Vec::new();
    for picture_id in catalog::event_picture_ids(conn, event.id)? {
        for version in catalog::versions(conn, picture_id)? {
            let video = crate::video::relative_path(&version.path);
            let media_root = if video.is_some() {
                video_root.as_deref().unwrap_or(root)
            } else {
                root
            };
            let Some(source) = crate::video::media_file(root, video_root.as_deref(), &version.path)
            else {
                continue;
            };
            let target_dir = layout::library_path(media_root, folder);
            std::fs::create_dir_all(&target_dir).map_err(|e| CoreError::io(&target_dir, e))?;
            let name = source
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("picture");
            let name = layout::unique_file_name(name, |n| target_dir.join(n).exists());
            move_with_sidecars(&source, &target_dir.join(&name))?;
            let relative = format!("{folder}/{name}");
            let stored = if video.is_some() {
                crate::video::stored_path(&relative)
            } else {
                relative
            };
            moves.push((version.id, stored));
        }
    }
    let tx = conn.transaction()?;
    catalog::update_event(&tx, event.id, key, folder)?;
    for (version_id, path) in &moves {
        catalog::set_version_path(&tx, *version_id, path)?;
    }
    tx.commit()?;
    tracing::debug!(files = moves.len(), "event files moved");
    Ok(())
}

fn move_with_sidecars(source: &Path, destination: &Path) -> Result<()> {
    std::fs::rename(source, destination).map_err(|e| CoreError::io(source, e))?;
    let sidecars: [(PathBuf, PathBuf); 2] = [
        (
            metadata::sidecar_path(source),
            metadata::sidecar_path(destination),
        ),
        (
            source.with_extension("xmp"),
            destination.with_extension("xmp"),
        ),
    ];
    for (from, to) in sidecars.iter().filter(|(from, _)| from.is_file()) {
        std::fs::rename(from, to).map_err(|e| CoreError::io(from, e))?;
    }
    Ok(())
}

/// Removes `folder` and its parents up to the library root while they are empty.
fn remove_empty_folders(root: &Path, folder: &Path) {
    let mut current = Some(folder);
    while let Some(dir) = current.filter(|d| *d != root && d.starts_with(root)) {
        if !dir.exists() {
            current = dir.parent();
            continue;
        }
        let is_empty = std::fs::read_dir(dir).is_ok_and(|mut entries| entries.next().is_none());
        if !is_empty || std::fs::remove_dir(dir).is_err() {
            return;
        }
        tracing::debug!(path = %dir.display(), "empty folder removed");
        current = dir.parent();
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::AtomicBool;

    use image::{Rgb, RgbImage};

    use super::*;
    use crate::db;
    use crate::import::{LibraryPaths, run_import};
    use crate::rescan;
    use crate::settings::{MetadataWriting, set_metadata_writing};

    struct Fixture {
        _dir: tempfile::TempDir,
        library: PathBuf,
        conn: Connection,
    }

    fn fixture(sources: &[(&str, u8)]) -> Fixture {
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("source");
        let library = dir.path().join("library");
        std::fs::create_dir_all(&library).unwrap();
        for (path, shade) in sources {
            let path = layout::library_path(&source, path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            RgbImage::from_pixel(16, 8, Rgb([*shade, 0, 0]))
                .save(&path)
                .unwrap();
        }
        let mut conn = db::open(&dir.path().join("test.db")).unwrap();
        let thumbnails = library.join(".memora").join("thumbnails");
        let paths = LibraryPaths {
            root: &library,
            thumbnails_dir: &thumbnails,
            video_root: None,
        };
        run_import(
            &paths,
            &mut conn,
            &[source],
            &AtomicBool::new(false),
            &mut |_| {},
        )
        .unwrap();
        Fixture {
            _dir: dir,
            library,
            conn,
        }
    }

    /// Files already laid out as event folders inside the library (rescan, not import).
    fn library_fixture(files: &[(&str, u8)]) -> Fixture {
        let dir = tempfile::tempdir().unwrap();
        let library = dir.path().join("library");
        std::fs::create_dir_all(&library).unwrap();
        for (path, shade) in files {
            let path = layout::library_path(&library, path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            RgbImage::from_pixel(16, 8, Rgb([*shade, 0, 0]))
                .save(&path)
                .unwrap();
        }
        let mut conn = db::open(&dir.path().join("test.db")).unwrap();
        let thumbnails = library.join(".memora").join("thumbnails");
        let paths = LibraryPaths {
            root: &library,
            thumbnails_dir: &thumbnails,
            video_root: None,
        };
        rescan::rescan(&paths, &mut conn, &AtomicBool::new(false), &mut |_| {}).unwrap();
        Fixture {
            _dir: dir,
            library,
            conn,
        }
    }

    fn only_event(f: &Fixture) -> catalog::GalleryEvent {
        let mut gallery = catalog::gallery(&f.conn).unwrap();
        assert_eq!(gallery.len(), 1);
        gallery.remove(0)
    }

    fn day(year: i32, month: u8, day: u8) -> PartialDate {
        PartialDate::day(year, month, day).unwrap()
    }

    fn written_metadata(f: &Fixture, details: &PictureDetails) -> metadata::ImageMetadata {
        let path = layout::library_path(&f.library, &details.versions[0].path);
        let bytes = std::fs::read(&path).unwrap();
        let sidecar = std::fs::read_to_string(metadata::sidecar_path(&path)).ok();
        metadata::read_with_sidecar(&bytes, sidecar.as_deref())
    }

    #[test]
    fn apply_changes_only_requested_fields() {
        let current = WritableMetadata {
            description: Some("Old".into()),
            keywords: vec!["Beach".into(), "Summer".into()],
            ..Default::default()
        };
        let patch = MetadataPatch {
            description: FieldChange::Clear,
            keywords: KeywordChange::Change {
                add: vec!["beach".into(), "Family".into()],
                remove: vec!["SUMMER".into()],
            },
            ..Default::default()
        };
        let updated = apply(&patch, &current);
        assert_eq!(updated.description, None);
        assert_eq!(updated.keywords, ["Beach", "Family"]);
    }

    #[test]
    fn patches_deserialize_from_the_ui_format() {
        let patch: MetadataPatch = serde_json::from_str(
            r#"{"description":{"op":"clear"},"keywords":{"op":"change","value":{"add":["A"]}}}"#,
        )
        .unwrap();
        assert_eq!(patch.description, FieldChange::Clear);
        assert_eq!(patch.date, FieldChange::Keep);
        assert_eq!(
            patch.keywords,
            KeywordChange::Change {
                add: vec!["A".into()],
                remove: vec![]
            }
        );
    }

    #[test]
    fn rejects_impossible_dates() {
        let patch = MetadataPatch {
            date: FieldChange::Set(DateTaken {
                date: PartialDate::Day {
                    year: 2023,
                    month: 2,
                    day: 30,
                },
                time: None,
            }),
            ..Default::default()
        };
        assert!(matches!(validate(&patch), Err(CoreError::InvalidDate)));
    }

    #[test]
    fn editing_a_picture_writes_the_file_and_the_index() {
        let mut f = fixture(&[("a.png", 1)]);
        let id = only_event(&f).pictures[0].id;
        let patch = MetadataPatch {
            description: FieldChange::Set("Grandma's garden".into()),
            keywords: KeywordChange::Set(vec!["Family".into()]),
            ..Default::default()
        };

        let details = edit_picture(&f.library, &mut f.conn, id, &patch).unwrap();

        assert_eq!(details.description.as_deref(), Some("Grandma's garden"));
        assert_eq!(details.keywords, ["Family"]);
        let written = written_metadata(&f, &details);
        assert_eq!(written.description.as_deref(), Some("Grandma's garden"));
        assert_eq!(written.picture_id, Some(id));
    }

    #[test]
    fn database_only_mode_leaves_files_untouched() {
        let mut f = fixture(&[("a.png", 1)]);
        set_metadata_writing(&f.conn, MetadataWriting::DatabaseOnly).unwrap();
        let id = only_event(&f).pictures[0].id;
        let path = layout::library_path(
            &f.library,
            &catalog::picture_details(&f.conn, id).unwrap().versions[0].path,
        );
        let before = std::fs::read(&path).unwrap();
        let patch = MetadataPatch {
            description: FieldChange::Set("Hello".into()),
            ..Default::default()
        };

        let details = edit_picture(&f.library, &mut f.conn, id, &patch).unwrap();

        assert_eq!(details.description.as_deref(), Some("Hello"));
        assert_eq!(std::fs::read(&path).unwrap(), before);
    }

    #[test]
    fn bulk_edit_applies_to_every_picture_of_the_event() {
        let mut f = library_fixture(&[
            ("2020/2020-05-01 Trip/a.png", 1),
            ("2020/2020-05-01 Trip/b.png", 2),
        ]);
        let event = only_event(&f);
        let patch = MetadataPatch {
            keywords: KeywordChange::Change {
                add: vec!["Trip".into()],
                remove: vec![],
            },
            ..Default::default()
        };

        let summary = edit_event_pictures(&f.library, &mut f.conn, event.id, &patch).unwrap();
        let again = edit_event_pictures(&f.library, &mut f.conn, event.id, &patch).unwrap();

        assert_eq!((summary.edited, summary.failed), (2, 0));
        assert_eq!(again.unchanged, 2);
    }

    #[test]
    fn editing_an_event_renames_its_folder_and_redates_pictures() {
        let mut f = library_fixture(&[("2020/2020-05-01 Trip/a.png", 1)]);
        let event = only_event(&f);
        let change = EventChange {
            label: Some("Lake trip".into()),
            date: Some(day(2021, 6, 2)),
        };

        let result = edit_event(&f.library, &mut f.conn, event.id, &change).unwrap();

        assert_eq!(result.folder, "2021/2021-06-02 Lake trip");
        assert!(
            !f.library.join("2020").exists(),
            "empty year folder removed"
        );
        let details = catalog::picture_details(&f.conn, event.pictures[0].id).unwrap();
        assert_eq!(details.date, Some(day(2021, 6, 2)));
        assert_eq!(details.event_label.as_deref(), Some("Lake trip"));
        assert!(
            details.versions[0]
                .path
                .starts_with("2021/2021-06-02 Lake trip/")
        );
        assert_eq!(written_metadata(&f, &details).date, Some(day(2021, 6, 2)));
    }

    #[test]
    fn dating_the_undated_folder_keeps_nested_events_in_place() {
        let mut f = library_fixture(&[("Undated/loose.png", 1), ("2020/2020-05-01 Trip/x.png", 2)]);
        let gallery = catalog::gallery(&f.conn).unwrap();
        let trip = gallery.iter().find(|e| e.label.is_some()).unwrap().id;
        let plain = gallery.iter().find(|e| e.label.is_none()).unwrap().id;
        let undate = EventChange {
            label: Some("Trip".into()),
            date: None,
        };
        edit_event(&f.library, &mut f.conn, trip, &undate).unwrap();
        let change = EventChange {
            label: None,
            date: Some(PartialDate::Year { year: 1990 }),
        };

        edit_event(&f.library, &mut f.conn, plain, &change).unwrap();

        assert!(
            f.library
                .join("1990")
                .join("1990")
                .join("loose.png")
                .is_file()
        );
        assert!(
            f.library
                .join("Undated")
                .join("Trip")
                .join("x.png")
                .is_file()
        );
    }

    #[test]
    fn refuses_to_merge_into_an_existing_event_folder() {
        let mut f = library_fixture(&[
            ("2020/2020-05-01 A/a.png", 1),
            ("2020/2020-05-01 B/b.png", 2),
        ]);
        let gallery = catalog::gallery(&f.conn).unwrap();
        let change = EventChange {
            label: Some("B".into()),
            date: Some(day(2020, 5, 1)),
        };

        let result = edit_event(&f.library, &mut f.conn, gallery[0].id, &change);

        assert!(matches!(result, Err(CoreError::EventFolderTaken(_))));
    }

    fn insert_dated_picture(conn: &mut Connection, path: &str, year: i32) -> Uuid {
        let date = PartialDate::day(year, 6, 1);
        let key = crate::layout::EventKey { date, label: None };
        let event_id = catalog::find_or_create_event(conn, &key, "2020").unwrap();
        let id = Uuid::new_v4();
        catalog::insert_picture(
            conn,
            &catalog::NewPicture {
                id,
                event_id,
                date,
                time: None,
                description: None,
                gps: None,
                place: &PlaceName::default(),
                camera_make: None,
                camera_model: None,
                keywords: &[],
                has_thumbnail: true,
            },
            &catalog::NewVersion {
                picture_id: id,
                path,
                format: crate::formats::Format::Jpeg,
                image_hash: "hash",
                file_hash: "hash",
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
        id
    }

    /// Re-dating the newest picture collapses the album range and renames the album
    /// folder; every member must follow the rename, not just the edited picture.
    #[test]
    fn date_edit_follows_the_album_folder_rename() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let mut conn = db::open_in_memory().unwrap();
        let album = crate::organize::create_album(&conn, "Trip").unwrap();
        crate::organize::set_album_dates(root, &conn, album.id, "from_pictures", None, None)
            .unwrap();
        let old_folder = "2020/2020-06-01 - 2021-06-01 Trip";
        let a = insert_dated_picture(&mut conn, &format!("{old_folder}/a.jpg"), 2020);
        let b = insert_dated_picture(&mut conn, &format!("{old_folder}/b.jpg"), 2021);
        for name in ["a.jpg", "b.jpg"] {
            let path = root.join(old_folder).join(name);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, b"x").unwrap();
        }
        crate::organize::set_album_pictures(root, &conn, album.id, &[a, b]).unwrap();

        conn.execute(
            "UPDATE picture SET date_precision = 'day', date_year = 2020, date_month = 6,
                     date_day = 1 WHERE id = ?1",
            params![b.to_string()],
        )
        .unwrap();

        auto_reorganize_after_date_edit(root, &conn, b);

        let new_folder = "2020/2020-06-01 Trip";
        assert_eq!(
            primary_relative_path(&conn, a).as_deref(),
            Some(format!("{new_folder}/a.jpg").as_str())
        );
        assert_eq!(
            primary_relative_path(&conn, b).as_deref(),
            Some(format!("{new_folder}/b.jpg").as_str())
        );
        assert!(!root.join(old_folder).exists());
    }
}
