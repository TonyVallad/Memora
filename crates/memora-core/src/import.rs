//! Importing pictures into the library.
//!
//! 1. **Scan** the sources (files or folders) for supported files.
//! 2. **Analyze** files in parallel: read, detect format, hash, read metadata, make thumbnail.
//! 3. **Place** them one at a time: skip duplicates, copy into the library folder layout,
//!    verify the copy, save the thumbnail and record the picture in the database.
//!
//! Source files are only ever read.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::mpsc;

use image::DynamicImage;
use rusqlite::Connection;
use serde::Serialize;
use uuid::Uuid;
use walkdir::WalkDir;

use crate::catalog::{self, NewPicture, NewVersion};
use crate::error::{CoreError, Result};
use crate::formats::{self, Format};
use crate::intake::{self, ImportedPicture};
use crate::layout::{self, FolderHint};
use crate::metadata::{self, ImageMetadata};
use crate::{fingerprint, thumbnails};

const MAX_WORKERS: usize = 4;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ImportPhase {
    Scanning,
    Importing,
    Done,
    Cancelled,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportProgress {
    pub phase: ImportPhase,
    /// Supported files found.
    pub total: usize,
    pub processed: usize,
    pub imported: usize,
    pub duplicates: usize,
    pub failed: usize,
    /// Files ignored because they aren't pictures.
    pub skipped: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum FailureReason {
    Unreadable,
    UnsupportedFormat,
    CopyFailed,
    CopyMismatch,
    Database,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportFailure {
    pub path: String,
    pub reason: FailureReason,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub progress: ImportProgress,
    pub failures: Vec<ImportFailure>,
}

/// Where the library lives, for an import run.
pub struct LibraryPaths<'a> {
    pub root: &'a Path,
    pub thumbnails_dir: &'a Path,
}

struct Candidate {
    path: PathBuf,
    /// Folder the user chose (or the file's own folder), limiting where folder hints come from.
    source_root: PathBuf,
}

struct Analyzed {
    candidate: Candidate,
    format: Format,
    bytes_len: u64,
    file_hash: String,
    image_hash: String,
    metadata: ImageMetadata,
    dimensions: Option<(u32, u32)>,
    thumbnail: Option<DynamicImage>,
    perceptual_hash: Option<u64>,
}

type AnalyzeResult = std::result::Result<Analyzed, (PathBuf, FailureReason)>;

pub fn run_import(
    library: &LibraryPaths<'_>,
    conn: &mut Connection,
    sources: &[PathBuf],
    cancel: &AtomicBool,
    on_progress: &mut dyn FnMut(&ImportProgress),
) -> Result<ImportSummary> {
    let library_root = canonical(library.root)?;
    ensure_sources_outside_library(sources, &library_root)?;
    tracing::info!(sources = sources.len(), "import started");

    let mut progress = ImportProgress {
        phase: ImportPhase::Scanning,
        total: 0,
        processed: 0,
        imported: 0,
        duplicates: 0,
        failed: 0,
        skipped: 0,
    };
    on_progress(&progress);

    let (candidates, skipped) = scan(sources, &library_root);
    progress.total = candidates.len();
    progress.skipped = skipped;
    progress.phase = ImportPhase::Importing;
    tracing::debug!(found = candidates.len(), skipped, "scan finished");
    on_progress(&progress);

    let mut failures = Vec::new();
    let mut imported_pictures = Vec::new();
    let mut seen_hashes = HashSet::new();
    let known_hashes = catalog::image_hashes(conn)?;
    crate::versions::backfill_perceptual_hashes(library.root, conn)?;
    let mut known_perceptual = catalog::perceptual_hashes(conn)?;
    tracing::debug!(
        known = known_hashes.len(),
        perceptual = known_perceptual.len(),
        "library image hashes loaded"
    );
    let known_hashes = &known_hashes;
    let worker_count = std::thread::available_parallelism()
        .map(|n| n.get().saturating_sub(1))
        .unwrap_or(1)
        .clamp(1, MAX_WORKERS);

    let next = AtomicUsize::new(0);
    let next = &next;
    let candidates = &candidates;

    std::thread::scope(|scope| {
        let (sender, receiver) = mpsc::sync_channel::<AnalyzeResult>(worker_count * 2);

        for _ in 0..worker_count {
            let sender = sender.clone();
            scope.spawn(move || {
                while !cancel.load(Ordering::Relaxed) {
                    let index = next.fetch_add(1, Ordering::Relaxed);
                    let Some(candidate) = candidates.get(index) else {
                        break;
                    };
                    let candidate = Candidate {
                        path: candidate.path.clone(),
                        source_root: candidate.source_root.clone(),
                    };
                    let result = analyze(candidate, known_hashes);
                    if sender.send(result).is_err() {
                        break;
                    }
                }
            });
        }
        drop(sender);

        for result in receiver {
            if cancel.load(Ordering::Relaxed) {
                continue;
            }
            match result.and_then(|analyzed| {
                place(
                    library,
                    conn,
                    analyzed,
                    &mut seen_hashes,
                    &mut known_perceptual,
                )
            }) {
                Ok(Placed::Imported(picture)) => {
                    progress.imported += 1;
                    imported_pictures.push(picture);
                }
                Ok(Placed::Duplicate) => progress.duplicates += 1,
                Err((path, reason)) => {
                    tracing::warn!(path = %path.display(), ?reason, "could not import file");
                    progress.failed += 1;
                    failures.push(ImportFailure {
                        path: path.display().to_string(),
                        reason,
                    });
                }
            }
            progress.processed += 1;
            on_progress(&progress);
        }
    });

    if !imported_pictures.is_empty()
        && let Some(batch_id) = intake::record(conn, &imported_pictures)?
    {
        crate::imported::remember_file_people(library.root, conn, batch_id)?;
    }

    progress.phase = if cancel.load(Ordering::Relaxed) {
        ImportPhase::Cancelled
    } else {
        ImportPhase::Done
    };
    on_progress(&progress);
    tracing::info!(
        imported = progress.imported,
        duplicates = progress.duplicates,
        failed = progress.failed,
        skipped = progress.skipped,
        phase = ?progress.phase,
        "import finished"
    );
    Ok(ImportSummary { progress, failures })
}

fn canonical(path: &Path) -> Result<PathBuf> {
    path.canonicalize().map_err(|e| CoreError::io(path, e))
}

fn ensure_sources_outside_library(sources: &[PathBuf], library_root: &Path) -> Result<()> {
    for source in sources {
        let source = canonical(source)?;
        if source.starts_with(library_root) {
            return Err(CoreError::ImportSourceInsideLibrary(source));
        }
    }
    Ok(())
}

/// Lists supported files. Folders inside the library and hidden folders are not entered.
fn scan(sources: &[PathBuf], library_root: &Path) -> (Vec<Candidate>, usize) {
    let mut candidates = Vec::new();
    let mut skipped = 0;

    for source in sources {
        if source.is_file() {
            if formats::has_supported_extension(source) {
                let root = source.parent().unwrap_or(source).to_path_buf();
                candidates.push(Candidate {
                    path: source.clone(),
                    source_root: root,
                });
            } else {
                skipped += 1;
            }
            continue;
        }

        let walker = WalkDir::new(source)
            .follow_links(false)
            .sort_by_file_name()
            .into_iter()
            .filter_entry(|entry| {
                entry.depth() == 0 || !is_excluded_dir(entry.path(), library_root)
            });
        for entry in walker {
            let entry = match entry {
                Ok(entry) => entry,
                Err(e) => {
                    tracing::warn!(error = %e, "could not read folder entry");
                    continue;
                }
            };
            if !entry.file_type().is_file() {
                continue;
            }
            if formats::has_supported_extension(entry.path()) {
                candidates.push(Candidate {
                    path: entry.into_path(),
                    source_root: source.clone(),
                });
            } else {
                skipped += 1;
            }
        }
    }
    (candidates, skipped)
}

fn is_excluded_dir(path: &Path, library_root: &Path) -> bool {
    if !path.is_dir() {
        return false;
    }
    let hidden = path
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|n| n.starts_with('.'));
    hidden
        || path
            .canonicalize()
            .is_ok_and(|p| p.starts_with(library_root))
}

/// Files whose structural hash is already in the library are not decoded: they will be
/// skipped as duplicates, and decoding is by far the slowest step.
fn analyze(candidate: Candidate, known_hashes: &HashSet<String>) -> AnalyzeResult {
    let fail = |reason| (candidate.path.clone(), reason);
    let bytes = std::fs::read(&candidate.path).map_err(|_| fail(FailureReason::Unreadable))?;
    let format = formats::detect(&bytes).ok_or_else(|| fail(FailureReason::UnsupportedFormat))?;
    let metadata = metadata::read(&bytes);
    let structural_hash = fingerprint::structural_image_hash(format, &bytes);
    let already_known = structural_hash
        .as_ref()
        .is_some_and(|hash| known_hashes.contains(hash));

    let decoded = if already_known {
        None
    } else {
        decode(format, &bytes, &candidate.path)
    };

    let image_hash = structural_hash
        .or_else(|| {
            decoded
                .as_ref()
                .map(|img| fingerprint::pixel_hash(img.width(), img.height(), img.as_bytes()))
        })
        .unwrap_or_else(|| fingerprint::whole_file_image_hash(&bytes));

    let thumbnail = decoded
        .as_ref()
        .map(|img| thumbnails::make_thumbnail(img, metadata.orientation));
    let dimensions = decoded.as_ref().map(|img| (img.width(), img.height()));
    tracing::debug!(path = %candidate.path.display(), ?format, ?dimensions, already_known, "file analyzed");

    Ok(Analyzed {
        format,
        bytes_len: bytes.len() as u64,
        file_hash: fingerprint::file_hash(&bytes),
        image_hash,
        perceptual_hash: decoded
            .as_ref()
            .map(|img| crate::perceptual::dhash(img, metadata.orientation)),
        metadata,
        dimensions,
        thumbnail,
        candidate,
    })
}

pub(crate) fn decode(format: Format, bytes: &[u8], path: &Path) -> Option<DynamicImage> {
    if !format.is_decodable() {
        return None;
    }
    thumbnails::decode(format, bytes)
        .inspect_err(
            |e| tracing::warn!(path = %path.display(), error = %e, "could not decode image"),
        )
        .ok()
}

enum Placed {
    Imported(ImportedPicture),
    Duplicate,
}

fn place(
    library: &LibraryPaths<'_>,
    conn: &mut Connection,
    file: Analyzed,
    seen_hashes: &mut HashSet<String>,
    known_perceptual: &mut Vec<(Uuid, u64)>,
) -> std::result::Result<Placed, (PathBuf, FailureReason)> {
    let source = file.candidate.path.clone();
    let fail = |reason| (source.clone(), reason);

    let already_known = catalog::image_hash_exists(conn, &file.image_hash)
        .map_err(|_| fail(FailureReason::Database))?;
    if already_known || !seen_hashes.insert(file.image_hash.clone()) {
        tracing::debug!(path = %source.display(), "duplicate skipped");
        return Ok(Placed::Duplicate);
    }

    let hint: Option<FolderHint> = layout::folder_hint(&source, &file.candidate.source_root);
    // Folder names stay album suggestions. Loose copies go under the year (or Undated).
    let file_name = source.file_name().and_then(|name| name.to_str());
    let date = layout::picture_date(file.metadata.date, hint.as_ref(), file_name);
    let folder = layout::loose_picture_folder(date);
    let event = layout::EventKey {
        date: date.map(|value| match value {
            crate::dates::PartialDate::Day { year, .. }
            | crate::dates::PartialDate::Month { year, .. } => {
                crate::dates::PartialDate::Year { year }
            }
            other => other,
        }),
        label: None,
    };
    let destination_dir = folder
        .split('/')
        .fold(library.root.to_path_buf(), |p, part| p.join(part));
    std::fs::create_dir_all(&destination_dir).map_err(|_| fail(FailureReason::CopyFailed))?;

    let original_name = source
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("picture");
    let file_name = layout::unique_file_name(&layout::sanitize_file_name(original_name), |name| {
        destination_dir.join(name).exists()
    });
    let destination = destination_dir.join(&file_name);
    copy_verified(&source, &destination, &file.file_hash).map_err(fail)?;

    let picture_id = Uuid::new_v4();
    let has_thumbnail = file.thumbnail.as_ref().is_some_and(|thumb| {
        let path = thumbnails::thumbnail_path(library.thumbnails_dir, picture_id);
        thumbnails::save(thumb, &path)
            .inspect_err(|e| tracing::warn!(error = %e, "could not save thumbnail"))
            .is_ok()
    });

    let relative_path = format!("{folder}/{file_name}");
    let source_text = source.display().to_string();
    let hash_text = file.perceptual_hash.map(crate::perceptual::format_hash);
    let record = catalog::find_or_create_event(conn, &event, &folder).and_then(|event_id| {
        let picture = NewPicture {
            id: picture_id,
            event_id,
            date,
            time: file.metadata.time,
            description: file.metadata.description.as_deref(),
            gps: file.metadata.gps,
            place: &file.metadata.place,
            camera_make: file.metadata.camera_make.as_deref(),
            camera_model: file.metadata.camera_model.as_deref(),
            keywords: &file.metadata.keywords,
            has_thumbnail,
        };
        let version = NewVersion {
            picture_id,
            path: &relative_path,
            format: file.format,
            image_hash: &file.image_hash,
            file_hash: &file.file_hash,
            file_size: file.bytes_len,
            dimensions: file.dimensions,
            orientation: file.metadata.orientation,
            source_path: Some(&source_text),
            file_modified: metadata::file_stamp(&destination),
            kind: "original",
            tool: None,
            notes: None,
            perceptual_hash: hash_text.as_deref(),
        };
        catalog::insert_picture(conn, &picture, &version)
    });

    if let Err(e) = record {
        tracing::error!(error = %e, path = %source.display(), "could not record picture, rolling back copy");
        let _ = std::fs::remove_file(&destination);
        let _ = std::fs::remove_file(thumbnails::thumbnail_path(
            library.thumbnails_dir,
            picture_id,
        ));
        return Err(fail(FailureReason::Database));
    }
    tracing::debug!(path = %relative_path, "picture imported");
    let placed = ImportedPicture {
        picture_id,
        source_id: file.candidate.source_root.display().to_string(),
        folder: intake::relative_folder(&source, &file.candidate.source_root),
    };
    if let Some(hash) = file.perceptual_hash {
        if let Err(error) =
            crate::versions::suggest_near_duplicates(conn, picture_id, hash, known_perceptual)
        {
            tracing::warn!(%error, "could not record near-duplicates");
        }
        known_perceptual.push((picture_id, hash));
    }
    Ok(Placed::Imported(placed))
}

/// Copies through a temporary file, checks the copy's hash, then renames it into place.
fn copy_verified(
    source: &Path,
    destination: &Path,
    expected_hash: &str,
) -> std::result::Result<(), FailureReason> {
    let file_name = destination
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("picture");
    let temporary = destination.with_file_name(format!(".{file_name}.memora-tmp"));

    std::fs::copy(source, &temporary).map_err(|_| FailureReason::CopyFailed)?;
    let copied = std::fs::read(&temporary).map_err(|_| FailureReason::CopyFailed)?;
    if fingerprint::file_hash(&copied) != expected_hash {
        let _ = std::fs::remove_file(&temporary);
        return Err(FailureReason::CopyMismatch);
    }
    std::fs::rename(&temporary, destination).map_err(|_| {
        let _ = std::fs::remove_file(&temporary);
        FailureReason::CopyFailed
    })
}

#[cfg(test)]
mod tests {
    use image::{Rgb, RgbImage};

    use super::*;
    use crate::db;

    struct Fixture {
        _dir: tempfile::TempDir,
        source: PathBuf,
        library: PathBuf,
        thumbnails: PathBuf,
        conn: Connection,
    }

    fn fixture() -> Fixture {
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("source");
        let library = dir.path().join("library");
        std::fs::create_dir_all(&source).unwrap();
        std::fs::create_dir_all(&library).unwrap();
        let thumbnails = library.join(".memora").join("thumbnails");
        let conn = db::open(&dir.path().join("test.db")).unwrap();
        Fixture {
            source,
            library,
            thumbnails,
            conn,
            _dir: dir,
        }
    }

    fn write_png(path: &Path, shade: u8) {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        RgbImage::from_pixel(64, 32, Rgb([shade, 0, 0]))
            .save(path)
            .unwrap();
    }

    fn import(f: &mut Fixture, sources: &[PathBuf]) -> ImportSummary {
        let paths = LibraryPaths {
            root: &f.library,
            thumbnails_dir: &f.thumbnails,
        };
        run_import(
            &paths,
            &mut f.conn,
            sources,
            &AtomicBool::new(false),
            &mut |_| {},
        )
        .unwrap()
    }

    fn import_source(f: &mut Fixture) -> ImportSummary {
        let source = f.source.clone();
        import(f, &[source])
    }

    #[test]
    fn imports_into_event_folders_with_thumbnails() {
        let mut f = fixture();
        write_png(
            &f.source.join("2023-11-15 Tony's Birthday").join("a.png"),
            10,
        );
        write_png(&f.source.join("1950s").join("scan.png"), 20);
        std::fs::write(f.source.join("notes.txt"), "not a picture").unwrap();

        let summary = import_source(&mut f);

        assert_eq!(summary.progress.imported, 2);
        assert_eq!(summary.progress.skipped, 1);
        assert_eq!(summary.progress.phase, ImportPhase::Done);
        assert!(f.library.join("2023").join("a.png").is_file());
        assert!(f.library.join("1950s").join("scan.png").is_file());
        assert!(
            f.source
                .join("2023-11-15 Tony's Birthday")
                .join("a.png")
                .is_file(),
            "source must be kept"
        );

        let gallery = catalog::gallery(&f.conn).unwrap();
        assert_eq!(gallery.len(), 2);
        assert!(gallery.iter().all(|event| event.label.is_none()));
        let review = intake::review(&f.conn).unwrap().unwrap();
        assert_eq!(review.phase, "versions");
        let birthday = review
            .suggestions
            .iter()
            .find(|suggestion| suggestion.name == "Tony's Birthday")
            .unwrap();
        assert_eq!(birthday.role, "sub");
        assert_eq!(
            birthday.date,
            Some(crate::dates::PartialDate::day(2023, 11, 15).unwrap())
        );
        let scans = review
            .suggestions
            .iter()
            .find(|suggestion| suggestion.name == "1950s")
            .unwrap();
        assert_eq!(
            scans.date,
            Some(crate::dates::PartialDate::Decade { decade: 1950 })
        );
        let first = &gallery[0].pictures[0];
        assert!(first.has_thumbnail);
        assert!(thumbnails::thumbnail_path(&f.thumbnails, first.id).is_file());
    }

    #[test]
    fn duplicates_are_skipped_within_and_across_imports() {
        let mut f = fixture();
        write_png(&f.source.join("a.png"), 10);
        std::fs::copy(f.source.join("a.png"), f.source.join("copy of a.png")).unwrap();

        let first = import_source(&mut f);
        let second = import_source(&mut f);

        assert_eq!((first.progress.imported, first.progress.duplicates), (1, 1));
        assert_eq!(
            (second.progress.imported, second.progress.duplicates),
            (0, 2)
        );
    }

    #[test]
    fn name_collisions_get_a_counter() {
        let mut f = fixture();
        write_png(&f.source.join("one").join("IMG.png"), 1);
        write_png(&f.source.join("two").join("IMG.png"), 2);

        import_source(&mut f);

        let undated = f.library.join("Undated");
        assert!(undated.join("IMG.png").is_file());
        assert!(undated.join("IMG (2).png").is_file());
    }

    #[test]
    fn broken_files_are_reported() {
        let mut f = fixture();
        std::fs::write(f.source.join("broken.jpg"), b"definitely not a jpeg").unwrap();

        let summary = import_source(&mut f);

        assert_eq!(summary.progress.failed, 1);
        assert_eq!(summary.failures[0].reason, FailureReason::UnsupportedFormat);
    }

    #[test]
    fn refuses_sources_inside_the_library() {
        let mut f = fixture();
        let inside = f.library.join("2023");
        std::fs::create_dir_all(&inside).unwrap();
        let paths = LibraryPaths {
            root: &f.library,
            thumbnails_dir: &f.thumbnails,
        };
        let result = run_import(
            &paths,
            &mut f.conn,
            &[inside],
            &AtomicBool::new(false),
            &mut |_| {},
        );
        assert!(matches!(
            result,
            Err(CoreError::ImportSourceInsideLibrary(_))
        ));
    }

    #[test]
    fn single_files_use_their_folder_as_hint() {
        let mut f = fixture();
        let file = f
            .source
            .join("1972-07 Summer at the lake")
            .join("photo.png");
        write_png(&file, 5);

        import(&mut f, &[file]);

        assert!(f.library.join("1972").join("photo.png").is_file());
        let review = intake::review(&f.conn).unwrap().unwrap();
        assert_eq!(review.suggestions.len(), 1);
        assert_eq!(review.suggestions[0].name, "Summer at the lake");
        assert_eq!(review.suggestions[0].role, "root");
        assert_eq!(
            review.suggestions[0].date,
            Some(crate::dates::PartialDate::month(1972, 7).unwrap())
        );
    }

    #[test]
    fn confirming_an_event_moves_only_the_selected_pictures() {
        let mut f = fixture();
        let folder = f.source.join("2023-11-15 Tony's Birthday");
        write_png(&folder.join("a.png"), 1);
        write_png(&folder.join("b.png"), 2);
        import(&mut f, &[folder]);

        let review = intake::review(&f.conn).unwrap().unwrap();
        let suggestion = review
            .suggestions
            .iter()
            .find(|item| item.role == "root")
            .unwrap();
        assert_eq!(suggestion.name, "Tony's Birthday");
        let kept = suggestion.picture_ids[0];
        intake::assign(
            &f.library,
            &mut f.conn,
            &intake::AssignRequest {
                batch_id: review.batch_id,
                suggestion_id: Some(suggestion.id),
                picture_ids: vec![kept],
                album: None,
                event: Some(intake::EventTarget::New {
                    name: suggestion.name.clone(),
                    date: suggestion.date,
                }),
                link_event_id: None,
                album_date_mode: None,
                album_start: None,
                album_end: None,
                album_parent_id: None,
                album_latitude: None,
                album_longitude: None,
                album_precision: None,
            },
        )
        .unwrap();

        assert!(
            f.library
                .join("2023")
                .join("2023-11-15 Tony's Birthday")
                .join("a.png")
                .is_file()
                || f.library
                    .join("2023")
                    .join("2023-11-15 Tony's Birthday")
                    .join("b.png")
                    .is_file()
        );
        let again = intake::review(&f.conn).unwrap().unwrap();
        assert!(again.suggestions.is_empty());
        assert_eq!(again.loose, vec![suggestion.picture_ids[1]]);
    }

    #[test]
    fn a_subfolder_album_can_link_to_the_main_event() {
        let mut f = fixture();
        let root = f.source.join("Holidays");
        write_png(&root.join("a.png"), 1);
        write_png(&root.join("Rome").join("b.png"), 2);
        import(&mut f, &[root]);

        let review = intake::review(&f.conn).unwrap().unwrap();
        let main = review
            .suggestions
            .iter()
            .find(|item| item.role == "root")
            .unwrap();
        let rome = review
            .suggestions
            .iter()
            .find(|item| item.name == "Rome")
            .unwrap();
        assert_eq!(rome.role, "sub");
        intake::assign(
            &f.library,
            &mut f.conn,
            &intake::AssignRequest {
                batch_id: review.batch_id,
                suggestion_id: Some(main.id),
                picture_ids: main.picture_ids.clone(),
                album: None,
                event: Some(intake::EventTarget::New {
                    name: "Holidays".into(),
                    date: None,
                }),
                link_event_id: None,
                album_date_mode: None,
                album_start: None,
                album_end: None,
                album_parent_id: None,
                album_latitude: None,
                album_longitude: None,
                album_precision: None,
            },
        )
        .unwrap();

        let review = intake::review(&f.conn).unwrap().unwrap();
        let rome = review
            .suggestions
            .iter()
            .find(|item| item.name == "Rome")
            .unwrap();
        let event_id = rome.main_event_id.unwrap();
        intake::assign(
            &f.library,
            &mut f.conn,
            &intake::AssignRequest {
                batch_id: review.batch_id,
                suggestion_id: Some(rome.id),
                picture_ids: rome.picture_ids.clone(),
                album: Some(intake::GroupTarget::New {
                    name: "Rome".into(),
                }),
                event: None,
                link_event_id: Some(event_id),
                album_date_mode: None,
                album_start: None,
                album_end: None,
                album_parent_id: None,
                album_latitude: None,
                album_longitude: None,
                album_precision: None,
            },
        )
        .unwrap();

        let albums = crate::organize::list_albums(&f.conn).unwrap();
        assert_eq!(albums.len(), 1);
        assert_eq!(albums[0].name, "Rome");
        assert_eq!(albums[0].event_id, Some(event_id));
    }
}
