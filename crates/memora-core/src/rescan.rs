//! Reconciling the database with the library folder after changes made outside Memora.
//!
//! - Files whose size and modification time (including their sidecar's) are unchanged are
//!   skipped without being read.
//! - Changed files are re-read and their metadata re-indexed.
//! - Files that disappeared from one place and appeared in another (same image hash) are
//!   treated as moved.
//! - New files are adopted; files that are gone are removed from the index.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use rusqlite::Connection;
use serde::Serialize;
use uuid::Uuid;
use walkdir::WalkDir;

use crate::catalog::{self, NewPicture, NewVersion, VersionRecord};
use crate::dates::parse_date_prefix;
use crate::error::Result;
use crate::formats::{self, Format};
use crate::import::{LibraryPaths, decode};
use crate::layout::{self, EventKey, FolderHint, UNDATED_FOLDER};
use crate::metadata::{self, ImageMetadata, WritableMetadata};
use crate::{fingerprint, thumbnails};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum RescanPhase {
    Scanning,
    Checking,
    Done,
    Cancelled,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RescanProgress {
    pub phase: RescanPhase,
    pub total: usize,
    pub processed: usize,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RescanSummary {
    pub unchanged: usize,
    pub updated: usize,
    pub moved: usize,
    pub added: usize,
    pub removed: usize,
    /// Library-relative paths of files that could not be read.
    pub failed: Vec<String>,
    pub cancelled: bool,
}

/// What changed in the library folder, from file sizes and dates only (nothing is read).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryChanges {
    pub changed: usize,
    pub added: usize,
    pub missing: usize,
}

impl LibraryChanges {
    pub fn is_empty(&self) -> bool {
        self.changed == 0 && self.added == 0 && self.missing == 0
    }
}

#[derive(Clone)]
struct LibraryFile {
    /// Relative to the library root, with `/` separators.
    relative: String,
    path: PathBuf,
}

struct FileState {
    size: u64,
    stamp: Option<i64>,
}

struct Analyzed {
    format: Format,
    size: u64,
    file_hash: String,
    image_hash: String,
    metadata: ImageMetadata,
    dimensions: Option<(u32, u32)>,
    thumbnail: Option<image::DynamicImage>,
    stamp: Option<i64>,
    perceptual_hash: Option<String>,
}

pub fn check_library_changes(
    root: &Path,
    video_root: Option<&Path>,
    conn: &Connection,
) -> Result<LibraryChanges> {
    let (mut pictures, mut videos) = split_versions(catalog::all_versions(conn)?);
    let mut changes = LibraryChanges::default();
    count_files(&list_library_files(root), &mut pictures, &mut changes);
    match video_scan(video_root) {
        VideoScan::Files(files) => {
            count_video_files(&files, &mut videos, &mut changes);
            changes.missing = pictures.len() + videos.len();
        }
        VideoScan::FolderMissing => {
            changes.missing = pictures.len() + videos.len();
        }
        VideoScan::Unavailable => {
            changes.missing = pictures.len();
        }
    }
    tracing::debug!(?changes, "library change check finished");
    Ok(changes)
}

fn count_files(
    files: &[LibraryFile],
    known: &mut HashMap<String, VersionRecord>,
    changes: &mut LibraryChanges,
) {
    for file in files {
        match known.remove(&file.relative) {
            Some(version) if looks_changed(&version, &file_state(&file.path)) => {
                changes.changed += 1;
            }
            Some(_) => {}
            None => changes.added += 1,
        }
    }
}

fn count_video_files(
    files: &[LibraryFile],
    known: &mut HashMap<String, VersionRecord>,
    changes: &mut LibraryChanges,
) {
    for file in files {
        let stored = crate::video::stored_path(&file.relative);
        match known.remove(&stored) {
            Some(version) if looks_changed(&version, &file_state(&file.path)) => {
                changes.changed += 1;
            }
            Some(_) => {}
            None => changes.added += 1,
        }
    }
}

pub fn rescan(
    library: &LibraryPaths<'_>,
    conn: &mut Connection,
    cancel: &AtomicBool,
    on_progress: &mut dyn FnMut(&RescanProgress),
) -> Result<RescanSummary> {
    crate::versions::backfill_perceptual_hashes(library.root, conn)?;
    tracing::info!(root = %library.root.display(), "rescan started");
    let mut progress = RescanProgress {
        phase: RescanPhase::Scanning,
        total: 0,
        processed: 0,
    };
    on_progress(&progress);

    let files = list_library_files(library.root);
    let video_scan = video_scan(library.video_root);
    let video_files = match &video_scan {
        VideoScan::Files(files) => files.clone(),
        VideoScan::FolderMissing | VideoScan::Unavailable => Vec::new(),
    };
    let (mut known, mut known_videos) = split_versions(catalog::all_versions(conn)?);
    progress.total = files.len() + video_files.len();
    progress.phase = RescanPhase::Checking;
    tracing::debug!(
        files = files.len(),
        videos = video_files.len(),
        known = known.len(),
        known_videos = known_videos.len(),
        "library scanned"
    );
    on_progress(&progress);

    let mut summary = RescanSummary::default();
    let mut new_files = Vec::new();
    for file in files {
        if cancel.load(Ordering::Relaxed) {
            break;
        }
        match known.remove(&file.relative) {
            Some(version) => refresh_known(library.root, conn, &file, &version, &mut summary)?,
            None => new_files.push(file),
        }
        progress.processed += 1;
        on_progress(&progress);
    }

    let mut new_videos = Vec::new();
    if matches!(video_scan, VideoScan::Files(_)) {
        for file in video_files {
            if cancel.load(Ordering::Relaxed) {
                break;
            }
            let stored = crate::video::stored_path(&file.relative);
            match known_videos.remove(&stored) {
                Some(version) => refresh_video(conn, &file, &version, &mut summary)?,
                None => new_videos.push(file),
            }
            progress.processed += 1;
            on_progress(&progress);
        }
    }

    summary.cancelled = cancel.load(Ordering::Relaxed);
    if !summary.cancelled {
        let mut missing: Vec<VersionRecord> = known.into_values().collect();
        adopt_new_files(library, conn, new_files, &mut missing, &mut summary)?;
        if matches!(video_scan, VideoScan::Files(_)) {
            let mut missing_videos: Vec<VersionRecord> = known_videos.into_values().collect();
            adopt_new_videos(library, conn, new_videos, &mut missing_videos, &mut summary)?;
            missing.extend(missing_videos);
        }
        remove_missing(library, conn, &missing, &mut summary)?;
    }

    progress.phase = if summary.cancelled {
        RescanPhase::Cancelled
    } else {
        RescanPhase::Done
    };
    on_progress(&progress);
    tracing::info!(
        unchanged = summary.unchanged,
        updated = summary.updated,
        moved = summary.moved,
        added = summary.added,
        removed = summary.removed,
        failed = summary.failed.len(),
        cancelled = summary.cancelled,
        "rescan finished"
    );
    crate::album_people::refresh(conn)?;
    Ok(summary)
}

/// Supported picture files in the library; `.memora`, hidden folders and hidden or temporary
/// files are left out.
fn list_library_files(root: &Path) -> Vec<LibraryFile> {
    list_files(root, formats::has_supported_extension)
}

fn list_video_files(root: &Path) -> Vec<LibraryFile> {
    list_files(root, crate::video::has_video_extension)
}

fn list_files(root: &Path, keep: fn(&Path) -> bool) -> Vec<LibraryFile> {
    WalkDir::new(root)
        .follow_links(false)
        .sort_by_file_name()
        .into_iter()
        .filter_entry(|entry| entry.depth() == 0 || !is_hidden(entry.file_name()))
        .filter_map(|entry| {
            entry
                .inspect_err(|e| tracing::warn!(error = %e, "could not read library entry"))
                .ok()
        })
        .filter(|entry| entry.file_type().is_file())
        .filter(|entry| keep(entry.path()))
        .filter_map(|entry| {
            let relative = relative_path(root, entry.path())?;
            Some(LibraryFile {
                relative,
                path: entry.into_path(),
            })
        })
        .collect()
}

enum VideoScan {
    Files(Vec<LibraryFile>),
    FolderMissing,
    Unavailable,
}

/// Videos are checked only when the video library folder can be read.
fn video_scan(video_root: Option<&Path>) -> VideoScan {
    let Some(root) = video_root else {
        return VideoScan::Unavailable;
    };
    if !root.is_dir() {
        tracing::warn!(path = %root.display(), "video library folder is missing");
        return VideoScan::FolderMissing;
    }
    VideoScan::Files(list_video_files(root))
}

fn split_versions(
    versions: Vec<VersionRecord>,
) -> (
    HashMap<String, VersionRecord>,
    HashMap<String, VersionRecord>,
) {
    let mut pictures = HashMap::new();
    let mut videos = HashMap::new();
    for version in versions {
        if crate::video::relative_path(&version.path).is_some() {
            videos.insert(version.path.clone(), version);
        } else {
            pictures.insert(version.path.clone(), version);
        }
    }
    (pictures, videos)
}

fn is_hidden(name: &std::ffi::OsStr) -> bool {
    name.to_str().is_none_or(|n| n.starts_with('.'))
}

fn relative_path(root: &Path, path: &Path) -> Option<String> {
    let parts: Option<Vec<&str>> = path
        .strip_prefix(root)
        .ok()?
        .components()
        .map(|c| c.as_os_str().to_str())
        .collect();
    Some(parts?.join("/"))
}

fn file_state(path: &Path) -> FileState {
    FileState {
        size: std::fs::metadata(path).map(|m| m.len()).unwrap_or(0),
        stamp: metadata::file_stamp(path),
    }
}

/// Like `!is_unchanged`, but files without a recorded modification time (imported before it
/// was tracked) only count as changed if their size differs.
fn looks_changed(version: &VersionRecord, state: &FileState) -> bool {
    version.file_size != state.size
        || version
            .file_modified
            .is_some_and(|stamp| Some(stamp) != state.stamp)
}

fn is_unchanged(version: &VersionRecord, state: &FileState) -> bool {
    version.file_size == state.size
        && version.file_modified.is_some()
        && version.file_modified == state.stamp
}

/// The event a library folder stands for: `2023/2023-11-15 Label` → that date and label,
/// `Undated/Label` → undated with that label, `Undated` → undated.
pub fn event_for_folder(folder: &str) -> EventKey {
    let name = folder.rsplit('/').next().unwrap_or(folder);
    if let Some((date, rest)) = parse_date_prefix(name) {
        return EventKey {
            date: Some(date),
            label: (!rest.is_empty()).then(|| rest.to_owned()),
        };
    }
    let label = (!name.is_empty() && name != UNDATED_FOLDER).then(|| name.to_owned());
    EventKey { date: None, label }
}

fn folder_of(relative: &str) -> &str {
    relative.rsplit_once('/').map_or("", |(folder, _)| folder)
}

fn analyze(file: &LibraryFile, with_thumbnail: bool) -> Option<Analyzed> {
    let bytes = std::fs::read(&file.path)
        .inspect_err(|e| tracing::warn!(path = %file.relative, error = %e, "could not read file"))
        .ok()?;
    let format = formats::detect(&bytes)?;
    let sidecar = metadata::read_sidecar(&file.path);
    let metadata = metadata::read_with_sidecar(&bytes, sidecar.as_deref());
    let structural = fingerprint::structural_image_hash(format, &bytes);
    let decoded = (with_thumbnail || structural.is_none())
        .then(|| decode(format, &bytes, &file.path))
        .flatten();
    let image_hash = structural
        .or_else(|| {
            decoded
                .as_ref()
                .map(|img| fingerprint::pixel_hash(img.width(), img.height(), img.as_bytes()))
        })
        .unwrap_or_else(|| fingerprint::whole_file_image_hash(&bytes));
    Some(Analyzed {
        format,
        size: bytes.len() as u64,
        file_hash: fingerprint::file_hash(&bytes),
        image_hash,
        dimensions: decoded.as_ref().map(|img| (img.width(), img.height())),
        thumbnail: decoded
            .as_ref()
            .map(|img| thumbnails::make_thumbnail(img, metadata.orientation)),
        perceptual_hash: decoded.as_ref().map(|img| {
            crate::perceptual::format_hash(crate::perceptual::dhash(img, metadata.orientation))
        }),
        metadata,
        stamp: metadata::file_stamp(&file.path),
    })
}

fn refresh_video(
    conn: &mut Connection,
    file: &LibraryFile,
    version: &VersionRecord,
    summary: &mut RescanSummary,
) -> Result<()> {
    if is_unchanged(version, &file_state(&file.path)) {
        summary.unchanged += 1;
        return Ok(());
    }
    let Some(hash) = video_hash(file) else {
        summary
            .failed
            .push(crate::video::stored_path(&file.relative));
        return Ok(());
    };
    let image_hash = format!("video:{hash}");
    let state = file_state(&file.path);
    catalog::update_version_file(
        conn,
        version.id,
        &hash,
        Some(&image_hash),
        state.size,
        state.stamp,
    )?;
    tracing::debug!(path = %file.relative, "changed video re-indexed");
    summary.updated += 1;
    Ok(())
}

fn video_hash(file: &LibraryFile) -> Option<String> {
    fingerprint::file_hash_path(&file.path)
        .inspect_err(|error| {
            tracing::warn!(path = %file.relative, %error, "could not read video");
        })
        .ok()
}

fn adopt_new_videos(
    library: &LibraryPaths<'_>,
    conn: &mut Connection,
    files: Vec<LibraryFile>,
    missing: &mut Vec<VersionRecord>,
    summary: &mut RescanSummary,
) -> Result<()> {
    for file in files {
        let Some(hash) = video_hash(&file) else {
            summary.failed.push(file.relative.clone());
            continue;
        };
        let image_hash = format!("video:{hash}");
        let moved_from = missing
            .iter()
            .position(|version| version.image_hash == image_hash)
            .map(|index| missing.swap_remove(index));
        match moved_from {
            Some(version) => {
                follow_video_move(conn, &version, &file, &hash)?;
                summary.moved += 1;
            }
            None => {
                if add_video(library, conn, &file, &hash)? {
                    summary.added += 1;
                }
            }
        }
    }
    Ok(())
}

fn follow_video_move(
    conn: &mut Connection,
    version: &VersionRecord,
    file: &LibraryFile,
    hash: &str,
) -> Result<()> {
    let folder = folder_of(&file.relative);
    let event_id = catalog::find_or_create_event(conn, &event_for_folder(folder), folder)?;
    let stored = crate::video::stored_path(&file.relative);
    catalog::move_version(conn, version, &stored, event_id)?;
    let state = file_state(&file.path);
    let image_hash = format!("video:{hash}");
    catalog::update_version_file(
        conn,
        version.id,
        hash,
        Some(&image_hash),
        state.size,
        state.stamp,
    )?;
    tracing::debug!(from = %version.path, to = %stored, "moved video followed");
    Ok(())
}

fn add_video(
    library: &LibraryPaths<'_>,
    conn: &mut Connection,
    file: &LibraryFile,
    hash: &str,
) -> Result<bool> {
    let image_hash = format!("video:{hash}");
    if catalog::image_hash_exists(conn, &image_hash)? {
        tracing::debug!(path = %file.relative, "video already indexed, left in place");
        return Ok(false);
    }
    let folder = folder_of(&file.relative);
    let picture_id = Uuid::new_v4();
    let (taken_date, taken_time) = crate::video::video_taken(&file.path);
    let file_name = Path::new(&file.relative)
        .file_name()
        .and_then(|name| name.to_str());
    let hint = event_for_folder(folder).date.map(|date| FolderHint {
        date,
        label: event_for_folder(folder).label,
    });
    let date = layout::picture_date(taken_date, hint.as_ref(), file_name);
    let thumb_path = thumbnails::thumbnail_path(library.thumbnails_dir, picture_id);
    let has_thumbnail = crate::video::write_thumbnail(&file.path, &thumb_path);
    let event_id = catalog::find_or_create_event(conn, &event_for_folder(folder), folder)?;
    let place = metadata::PlaceName {
        location: None,
        city: None,
        region: None,
        country: None,
    };
    let picture = NewPicture {
        id: picture_id,
        event_id,
        date,
        time: taken_time,
        description: None,
        gps: None,
        place: &place,
        camera_make: None,
        camera_model: None,
        keywords: &[],
        has_thumbnail,
    };
    let stored = crate::video::stored_path(&file.relative);
    let format = crate::video::extension(&file.path).unwrap_or_else(|| "mp4".to_owned());
    let state = file_state(&file.path);
    catalog::insert_video(
        conn,
        &picture,
        &catalog::NewVideo {
            path: &stored,
            format: &format,
            image_hash: &image_hash,
            file_hash: hash,
            file_size: state.size,
            source_path: None,
            file_modified: state.stamp,
        },
    )?;
    tracing::debug!(path = %stored, "new video adopted");
    Ok(true)
}

fn refresh_known(
    root: &Path,
    conn: &mut Connection,
    file: &LibraryFile,
    version: &VersionRecord,
    summary: &mut RescanSummary,
) -> Result<()> {
    if is_unchanged(version, &file_state(&file.path)) {
        summary.unchanged += 1;
        return Ok(());
    }
    let Some(analyzed) = analyze(file, false) else {
        summary.failed.push(file.relative.clone());
        return Ok(());
    };
    reindex(conn, version, file, &analyzed)?;
    tracing::debug!(path = %file.relative, root = %root.display(), "changed file re-indexed");
    summary.updated += 1;
    Ok(())
}

/// Stores what was read from a version's file. Only the primary version's metadata
/// describes the picture.
fn reindex(
    conn: &mut Connection,
    version: &VersionRecord,
    file: &LibraryFile,
    analyzed: &Analyzed,
) -> Result<()> {
    let is_primary = catalog::versions(conn, version.picture_id)?
        .iter()
        .any(|v| v.id == version.id && v.is_primary);
    let tx = conn.transaction()?;
    catalog::update_version_file(
        &tx,
        version.id,
        &analyzed.file_hash,
        Some(&analyzed.image_hash),
        analyzed.size,
        analyzed.stamp,
    )?;
    if is_primary {
        let fields = fields_from_file(
            &analyzed.metadata,
            folder_of(&file.relative),
            version.picture_id,
            Path::new(&file.relative)
                .file_name()
                .and_then(|name| name.to_str()),
        );
        catalog::update_picture_fields(&tx, version.picture_id, &fields)?;
        catalog::update_camera(
            &tx,
            version.picture_id,
            analyzed.metadata.camera_make.as_deref(),
            analyzed.metadata.camera_model.as_deref(),
        )?;
    }
    tx.commit()?;
    if let Some(kind) = crate::versions::kind_from_metadata(&analyzed.metadata) {
        catalog::update_version_kind(
            conn,
            version.id,
            kind.as_str(),
            analyzed.metadata.version_tool.as_deref(),
            analyzed.metadata.version_notes.as_deref(),
        )?;
    }
    if let Some(hash) = &analyzed.perceptual_hash {
        catalog::set_perceptual_hash(conn, version.id, hash)?;
    }
    Ok(())
}

/// The picture's indexed fields: its file metadata, with the folder's date when the file
/// has none (like on import).
fn fields_from_file(
    metadata: &ImageMetadata,
    folder: &str,
    picture_id: Uuid,
    file_name: Option<&str>,
) -> WritableMetadata {
    let key = event_for_folder(folder);
    let hint = key.date.map(|date| FolderHint {
        date,
        label: key.label.clone(),
    });
    WritableMetadata {
        picture_id: Some(picture_id),
        date: layout::picture_date(metadata.date, hint.as_ref(), file_name),
        ..WritableMetadata::from_metadata(metadata)
    }
    .normalized()
}

fn adopt_new_files(
    library: &LibraryPaths<'_>,
    conn: &mut Connection,
    files: Vec<LibraryFile>,
    missing: &mut Vec<VersionRecord>,
    summary: &mut RescanSummary,
) -> Result<()> {
    for file in files {
        let Some(analyzed) = analyze(&file, true) else {
            summary.failed.push(file.relative.clone());
            continue;
        };
        let moved_from = missing
            .iter()
            .position(|v| v.image_hash == analyzed.image_hash)
            .map(|index| missing.swap_remove(index));
        match moved_from {
            Some(version) => {
                follow_move(conn, &version, &file, &analyzed)?;
                summary.moved += 1;
            }
            None => {
                if add_picture(library, conn, &file, analyzed)? {
                    summary.added += 1;
                }
            }
        }
    }
    Ok(())
}

fn follow_move(
    conn: &mut Connection,
    version: &VersionRecord,
    file: &LibraryFile,
    analyzed: &Analyzed,
) -> Result<()> {
    let folder = folder_of(&file.relative);
    let event_id = catalog::find_or_create_event(conn, &event_for_folder(folder), folder)?;
    catalog::move_version(conn, version, &file.relative, event_id)?;
    reindex(conn, version, file, analyzed)?;
    tracing::debug!(from = %version.path, to = %file.relative, "moved file followed");
    Ok(())
}

fn add_picture(
    library: &LibraryPaths<'_>,
    conn: &mut Connection,
    file: &LibraryFile,
    analyzed: Analyzed,
) -> Result<bool> {
    if let Some(picture_id) = analyzed.metadata.picture_id
        && catalog::picture_exists(conn, picture_id)?
    {
        return attach_version(library, conn, file, &analyzed, picture_id);
    }
    let folder = folder_of(&file.relative);
    let picture_id = analyzed.metadata.picture_id.unwrap_or_else(Uuid::new_v4);
    let kind = crate::versions::kind_from_metadata(&analyzed.metadata)
        .unwrap_or(crate::versions::VersionKind::Original);
    let fields = fields_from_file(
        &analyzed.metadata,
        folder,
        picture_id,
        Path::new(&file.relative)
            .file_name()
            .and_then(|name| name.to_str()),
    );
    let has_thumbnail = analyzed.thumbnail.as_ref().is_some_and(|thumb| {
        let path = thumbnails::thumbnail_path(library.thumbnails_dir, picture_id);
        thumbnails::save(thumb, &path)
            .inspect_err(|e| tracing::warn!(error = %e, "could not save thumbnail"))
            .is_ok()
    });
    let event_id = catalog::find_or_create_event(conn, &event_for_folder(folder), folder)?;
    let picture = NewPicture {
        id: picture_id,
        event_id,
        date: fields.date,
        time: fields.time,
        description: fields.description.as_deref(),
        gps: fields.gps,
        place: &fields.place,
        camera_make: analyzed.metadata.camera_make.as_deref(),
        camera_model: analyzed.metadata.camera_model.as_deref(),
        keywords: &fields.keywords,
        has_thumbnail,
    };
    let version = NewVersion {
        picture_id,
        path: &file.relative,
        format: analyzed.format,
        image_hash: &analyzed.image_hash,
        file_hash: &analyzed.file_hash,
        file_size: analyzed.size,
        dimensions: analyzed.dimensions,
        orientation: analyzed.metadata.orientation,
        source_path: None,
        file_modified: analyzed.stamp,
        kind: kind.as_str(),
        tool: analyzed.metadata.version_tool.as_deref(),
        notes: analyzed.metadata.version_notes.as_deref(),
        perceptual_hash: analyzed.perceptual_hash.as_deref(),
    };
    catalog::insert_picture(conn, &picture, &version)?;
    tracing::debug!(path = %file.relative, "new file adopted");
    Ok(true)
}

/// A new file that already carries a picture id joins that picture as another version.
fn attach_version(
    library: &LibraryPaths<'_>,
    conn: &mut Connection,
    file: &LibraryFile,
    analyzed: &Analyzed,
    picture_id: Uuid,
) -> Result<bool> {
    if catalog::image_hash_exists(conn, &analyzed.image_hash)? {
        tracing::debug!(path = %file.relative, "file already indexed, left in place");
        return Ok(false);
    }
    let kind = crate::versions::kind_from_metadata(&analyzed.metadata)
        .filter(|kind| *kind != crate::versions::VersionKind::Original)
        .unwrap_or(crate::versions::VersionKind::Other);
    let version = NewVersion {
        picture_id,
        path: &file.relative,
        format: analyzed.format,
        image_hash: &analyzed.image_hash,
        file_hash: &analyzed.file_hash,
        file_size: analyzed.size,
        dimensions: analyzed.dimensions,
        orientation: analyzed.metadata.orientation,
        source_path: None,
        file_modified: analyzed.stamp,
        kind: kind.as_str(),
        tool: analyzed.metadata.version_tool.as_deref(),
        notes: analyzed.metadata.version_notes.as_deref(),
        perceptual_hash: analyzed.perceptual_hash.as_deref(),
    };
    let version_id = catalog::insert_version(conn, &version, false)?;
    if let Some(thumbnail) = &analyzed.thumbnail {
        let path = thumbnails::thumbnail_path(library.thumbnails_dir, version_id);
        if let Err(error) = thumbnails::save(thumbnail, &path) {
            tracing::warn!(%error, "could not save version thumbnail");
        }
    }
    tracing::info!(%picture_id, path = %file.relative, kind = kind.as_str(), "file joined its picture group");
    Ok(true)
}

fn remove_missing(
    library: &LibraryPaths<'_>,
    conn: &mut Connection,
    missing: &[VersionRecord],
    summary: &mut RescanSummary,
) -> Result<()> {
    let tx = conn.transaction()?;
    let mut removed_pictures = Vec::new();
    for version in missing {
        if catalog::delete_version(&tx, version)? {
            removed_pictures.push(version.picture_id);
        }
        tracing::debug!(path = %version.path, "missing file removed from the index");
    }
    let events = catalog::delete_empty_events(&tx)?;
    tx.commit()?;
    for id in removed_pictures {
        let _ = std::fs::remove_file(thumbnails::thumbnail_path(library.thumbnails_dir, id));
    }
    summary.removed = missing.len();
    tracing::debug!(versions = missing.len(), events, "missing files removed");
    Ok(())
}

#[cfg(test)]
mod tests {
    use image::{Rgb, RgbImage};

    use super::*;
    use crate::dates::PartialDate;
    use crate::db;

    struct Fixture {
        _dir: tempfile::TempDir,
        library: PathBuf,
        thumbnails: PathBuf,
        conn: Connection,
    }

    impl Fixture {
        fn new() -> Self {
            let dir = tempfile::tempdir().unwrap();
            let library = dir.path().join("library");
            std::fs::create_dir_all(&library).unwrap();
            Self {
                thumbnails: library.join(".memora").join("thumbnails"),
                conn: db::open(&dir.path().join("test.db")).unwrap(),
                library,
                _dir: dir,
            }
        }

        fn write(&self, relative: &str, shade: u8) -> PathBuf {
            let path = layout::library_path(&self.library, relative);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            RgbImage::from_pixel(16, 8, Rgb([shade, 0, 0]))
                .save(&path)
                .unwrap();
            path
        }

        fn rescan(&mut self) -> RescanSummary {
            let paths = LibraryPaths {
                root: &self.library,
                thumbnails_dir: &self.thumbnails,
                video_root: None,
            };
            rescan(&paths, &mut self.conn, &AtomicBool::new(false), &mut |_| {}).unwrap()
        }

        fn paths(&self) -> Vec<String> {
            let mut paths: Vec<String> = catalog::all_versions(&self.conn)
                .unwrap()
                .into_iter()
                .map(|v| v.path)
                .collect();
            paths.sort();
            paths
        }
    }

    #[test]
    fn reads_events_from_folder_names() {
        let day = event_for_folder("2023/2023-11-15 Tony's Birthday");
        assert_eq!(day.date, PartialDate::day(2023, 11, 15));
        assert_eq!(day.label.as_deref(), Some("Tony's Birthday"));
        assert_eq!(
            event_for_folder("Undated/Trip").label.as_deref(),
            Some("Trip")
        );
        assert_eq!(
            event_for_folder("Undated"),
            EventKey {
                date: None,
                label: None
            }
        );
    }

    #[test]
    fn builds_the_index_from_the_folder() {
        let mut f = Fixture::new();
        f.write("2020/2020-05-01 Trip/a.png", 1);
        f.write(".memora/thumbnails/ignored.png", 2);

        let first = f.rescan();
        let second = f.rescan();

        assert_eq!(first.added, 1);
        assert_eq!((second.added, second.unchanged), (0, 1));
        let gallery = catalog::gallery(&f.conn).unwrap();
        assert_eq!(gallery[0].label.as_deref(), Some("Trip"));
        let details = catalog::picture_details(&f.conn, gallery[0].pictures[0].id).unwrap();
        assert_eq!(details.date, PartialDate::day(2020, 5, 1));
    }

    #[test]
    fn follows_moves_and_forgets_deleted_files() {
        let mut f = Fixture::new();
        let a = f.write("2020/2020-05-01 Trip/a.png", 1);
        let b = f.write("2020/2020-05-01 Trip/b.png", 2);
        f.rescan();
        let picture_a = catalog::all_versions(&f.conn)
            .unwrap()
            .into_iter()
            .find(|v| v.path.ends_with("a.png"))
            .unwrap()
            .picture_id;

        let moved = layout::library_path(&f.library, "2021/2021-01-01 Other/a.png");
        std::fs::create_dir_all(moved.parent().unwrap()).unwrap();
        std::fs::rename(&a, &moved).unwrap();
        std::fs::remove_file(&b).unwrap();
        let summary = f.rescan();

        assert_eq!((summary.moved, summary.removed), (1, 1));
        assert_eq!(f.paths(), ["2021/2021-01-01 Other/a.png"]);
        let details = catalog::picture_details(&f.conn, picture_a).unwrap();
        assert_eq!(details.event_label.as_deref(), Some("Other"));
        assert_eq!(
            catalog::gallery(&f.conn).unwrap().len(),
            1,
            "empty event removed"
        );
    }

    #[test]
    fn notices_sidecar_changes() {
        let mut f = Fixture::new();
        let a = f.write("Undated/a.png", 1);
        f.rescan();
        let sidecar = metadata::sidecar_path(&a);
        std::fs::write(
            &sidecar,
            r#"<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:description><rdf:Alt><rdf:li xml:lang="x-default">Edited elsewhere</rdf:li></rdf:Alt></dc:description></rdf:Description>
</rdf:RDF></x:xmpmeta>"#,
        )
        .unwrap();
        let later = std::time::SystemTime::now() + std::time::Duration::from_secs(5);
        std::fs::File::options()
            .write(true)
            .open(&sidecar)
            .unwrap()
            .set_modified(later)
            .unwrap();

        assert_eq!(
            check_library_changes(&f.library, None, &f.conn)
                .unwrap()
                .changed,
            1
        );
        let summary = f.rescan();

        assert_eq!(summary.updated, 1);
        let id = catalog::all_versions(&f.conn).unwrap()[0].picture_id;
        let details = catalog::picture_details(&f.conn, id).unwrap();
        assert_eq!(details.description.as_deref(), Some("Edited elsewhere"));
    }

    fn video_dir(f: &Fixture) -> PathBuf {
        let videos = f.library.parent().unwrap().join("videos");
        std::fs::create_dir_all(&videos).unwrap();
        videos
    }

    fn write_video(videos: &Path, relative: &str, bytes: &[u8]) -> PathBuf {
        let path = layout::library_path(videos, relative);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, bytes).unwrap();
        path
    }

    fn index_video(conn: &mut Connection, videos: &Path, relative: &str) {
        let path = layout::library_path(videos, relative);
        let hash = fingerprint::file_hash_path(&path).unwrap();
        let folder = folder_of(relative);
        let event_id =
            catalog::find_or_create_event(conn, &event_for_folder(folder), folder).unwrap();
        let picture_id = Uuid::new_v4();
        let place = metadata::PlaceName {
            location: None,
            city: None,
            region: None,
            country: None,
        };
        let picture = NewPicture {
            id: picture_id,
            event_id,
            date: None,
            time: None,
            description: None,
            gps: None,
            place: &place,
            camera_make: None,
            camera_model: None,
            keywords: &[],
            has_thumbnail: false,
        };
        let stored = crate::video::stored_path(relative);
        let state = file_state(&path);
        catalog::insert_video(
            conn,
            &picture,
            &catalog::NewVideo {
                path: &stored,
                format: "mp4",
                image_hash: &format!("video:{hash}"),
                file_hash: &hash,
                file_size: state.size,
                source_path: None,
                file_modified: state.stamp,
            },
        )
        .unwrap();
    }

    fn rescan_with_videos(f: &mut Fixture, videos: &Path) -> RescanSummary {
        let paths = LibraryPaths {
            root: &f.library,
            thumbnails_dir: &f.thumbnails,
            video_root: Some(videos),
        };
        rescan(&paths, &mut f.conn, &AtomicBool::new(false), &mut |_| {}).unwrap()
    }

    #[test]
    fn videos_in_the_video_library_are_not_missing() {
        let mut f = Fixture::new();
        let videos = video_dir(&f);
        write_video(&videos, "2024/clip.mp4", b"video-bytes");
        index_video(&mut f.conn, &videos, "2024/clip.mp4");

        let changes = check_library_changes(&f.library, Some(&videos), &f.conn).unwrap();
        assert!(changes.is_empty());
        assert!(
            check_library_changes(&f.library, None, &f.conn)
                .unwrap()
                .is_empty()
        );

        std::fs::remove_file(layout::library_path(&videos, "2024/clip.mp4")).unwrap();
        assert_eq!(
            check_library_changes(&f.library, Some(&videos), &f.conn)
                .unwrap()
                .missing,
            1
        );
    }

    #[test]
    fn rescan_keeps_videos_and_leaves_them_when_the_video_folder_is_not_scanned() {
        let mut f = Fixture::new();
        let videos = video_dir(&f);
        write_video(&videos, "2024/clip.mp4", b"video-bytes");
        index_video(&mut f.conn, &videos, "2024/clip.mp4");

        let kept = rescan_with_videos(&mut f, &videos);
        assert_eq!((kept.unchanged, kept.removed), (1, 0));
        assert_eq!(f.paths(), ["video:2024/clip.mp4"]);

        let skipped = f.rescan();
        assert_eq!(skipped.removed, 0);
        assert_eq!(f.paths(), ["video:2024/clip.mp4"]);
    }

    #[test]
    fn rescan_follows_a_moved_video_and_forgets_a_deleted_one() {
        let mut f = Fixture::new();
        let videos = video_dir(&f);
        let kept = write_video(&videos, "2024/kept.mp4", b"kept-video");
        write_video(&videos, "2024/gone.mp4", b"gone-video");
        index_video(&mut f.conn, &videos, "2024/kept.mp4");
        index_video(&mut f.conn, &videos, "2024/gone.mp4");

        let moved = layout::library_path(&videos, "2025/kept.mp4");
        std::fs::create_dir_all(moved.parent().unwrap()).unwrap();
        std::fs::rename(&kept, &moved).unwrap();
        std::fs::remove_file(layout::library_path(&videos, "2024/gone.mp4")).unwrap();

        let summary = rescan_with_videos(&mut f, &videos);
        assert_eq!((summary.moved, summary.removed), (1, 1));
        assert_eq!(f.paths(), ["video:2025/kept.mp4"]);
    }
}
