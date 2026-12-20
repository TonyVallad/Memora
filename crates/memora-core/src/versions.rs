//! Picture versions: several files of the same image (original, colorized, restored…).
//!
//! The picture id is the group id. It is written into every version's file, together with
//! that file's version type, so a rescan can put them back together.

use std::path::Path;
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};

use image::DynamicImage;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::catalog::{self, NewVersion, VersionInfo};
use crate::error::{CoreError, Result};
use crate::formats::{self, Format};
use crate::import::decode;
use crate::layout::{self, version_file_name};
use crate::metadata::{self, ImageMetadata};
use crate::perceptual::{self, NEAR_DUPLICATE_MAX};
use crate::settings;
use crate::{fingerprint, thumbnails};

/// What a version is. Stored in the database and in the file (`memora:VersionKind`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum VersionKind {
    Original,
    Restored,
    Colorized,
    Upscaled,
    Cropped,
    Edited,
    Other,
}

impl VersionKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Original => "original",
            Self::Restored => "restored",
            Self::Colorized => "colorized",
            Self::Upscaled => "upscaled",
            Self::Cropped => "cropped",
            Self::Edited => "edited",
            Self::Other => "other",
        }
    }

    pub fn parse(text: &str) -> Option<Self> {
        [
            Self::Original,
            Self::Restored,
            Self::Colorized,
            Self::Upscaled,
            Self::Cropped,
            Self::Edited,
            Self::Other,
        ]
        .into_iter()
        .find(|kind| kind.as_str() == text)
    }

    /// File-name suffix. The original keeps its own name.
    pub fn suffix(self) -> Option<&'static str> {
        (self != Self::Original).then(|| self.as_str())
    }
}

struct Prepared {
    format: Format,
    image_hash: String,
    file_hash: String,
    size: u64,
    dimensions: Option<(u32, u32)>,
    orientation: Option<u8>,
    perceptual_hash: Option<u64>,
    thumbnail: Option<DynamicImage>,
}

/// A file to add as a version of a picture that is already in the library.
pub struct VersionFile<'a> {
    pub source: &'a Path,
    pub kind: VersionKind,
    pub tool: Option<&'a str>,
    pub notes: Option<&'a str>,
    pub make_primary: bool,
}

/// Copies `source` into the picture's folder, named after the original with the version suffix.
pub fn add_version(
    root: &Path,
    thumbnails_dir: &Path,
    conn: &mut Connection,
    picture_id: Uuid,
    file: VersionFile<'_>,
) -> Result<VersionInfo> {
    let VersionFile {
        source,
        kind,
        tool,
        notes,
        make_primary,
    } = file;
    let suffix = kind.suffix().ok_or(CoreError::InvalidVersionKind)?;
    ensure_outside_library(root, source)?;
    let details = catalog::picture_details(conn, picture_id)?;
    let prepared = prepare(source)?;
    if catalog::image_hash_exists(conn, &prepared.image_hash)? {
        return Err(CoreError::ImageAlreadyInLibrary);
    }

    let anchor = anchor_version(&details.versions).clone();
    let folder = parent_folder(&anchor.path);
    let directory = layout::library_path(root, folder);
    std::fs::create_dir_all(&directory).map_err(|e| CoreError::io(&directory, e))?;
    let extension = source
        .extension()
        .and_then(|ext| ext.to_str())
        .unwrap_or("jpg");
    let name = unique_version_name(&directory, file_name(&anchor.path), suffix, extension);
    let destination = directory.join(&name);
    copy_verified(source, &destination, &prepared.file_hash)?;
    let relative = join_folder(folder, &name);

    let hash_text = prepared.perceptual_hash.map(perceptual::format_hash);
    let source_text = source.display().to_string();
    let version = NewVersion {
        picture_id,
        path: &relative,
        format: prepared.format,
        image_hash: &prepared.image_hash,
        file_hash: &prepared.file_hash,
        file_size: prepared.size,
        dimensions: prepared.dimensions,
        orientation: prepared.orientation,
        source_path: Some(&source_text),
        file_modified: metadata::file_stamp(&destination),
        kind: kind.as_str(),
        tool,
        notes,
        perceptual_hash: hash_text.as_deref(),
    };
    if make_primary {
        preserve_thumbnail(thumbnails_dir, picture_id, &anchor);
    }
    let version_id = match catalog::insert_version(conn, &version, make_primary) {
        Ok(id) => id,
        Err(error) => {
            let _ = std::fs::remove_file(&destination);
            return Err(error);
        }
    };
    save_thumbnail(
        thumbnails_dir,
        picture_id,
        version_id,
        prepared.thumbnail.as_ref(),
        make_primary,
        conn,
    )?;
    stamp_group(root, conn, picture_id)?;
    tracing::info!(%picture_id, kind = kind.as_str(), path = %relative, "version added");
    catalog::find_version(conn, version_id).map(|(_, info)| info)
}

/// How a near-duplicate is attached to the picture that stays the original.
pub struct VersionPlacement<'a> {
    pub kind: VersionKind,
    /// File-name suffix for the version, such as "HD". The original keeps its file name.
    pub name: Option<&'a str>,
    pub make_primary: bool,
}

/// Makes `source`'s only file a version of `target`, and removes `source` as its own picture.
pub fn link_as_version(
    root: &Path,
    thumbnails_dir: &Path,
    conn: &mut Connection,
    source_id: Uuid,
    target_id: Uuid,
    placement: VersionPlacement<'_>,
) -> Result<VersionInfo> {
    let VersionPlacement {
        kind,
        name,
        make_primary,
    } = placement;
    let suffix = version_suffix(kind, name)?;
    let notes = cleaned_name(name)?;
    if source_id == target_id {
        return Err(CoreError::InvalidVersionKind);
    }
    let source = catalog::picture_details(conn, source_id)?;
    if source.versions.len() != 1 {
        return Err(CoreError::PictureHasSeveralVersions);
    }
    let moving = source.versions[0].clone();
    let target = catalog::picture_details(conn, target_id)?;
    let anchor = anchor_version(&target.versions).clone();

    let from = layout::library_path(root, &moving.path);
    let folder = parent_folder(&anchor.path);
    let directory = layout::library_path(root, folder);
    std::fs::create_dir_all(&directory).map_err(|e| CoreError::io(&directory, e))?;
    let extension = from
        .extension()
        .and_then(|ext| ext.to_str())
        .unwrap_or("jpg");
    let name = unique_version_name(&directory, file_name(&anchor.path), &suffix, extension);
    let destination = directory.join(&name);
    move_with_sidecars(&from, &destination)?;
    let relative = join_folder(folder, &name);

    if make_primary {
        preserve_thumbnail(thumbnails_dir, target_id, &anchor);
    }
    copy_thumbnail(thumbnails_dir, source_id, moving.id);
    let record = catalog::reassign_version(
        conn,
        moving.id,
        source_id,
        target_id,
        catalog::VersionMove {
            path: &relative,
            kind: kind.as_str(),
            notes: notes.as_deref(),
            is_primary: make_primary,
        },
    );
    if let Err(error) = record {
        let _ = std::fs::rename(&destination, &from);
        return Err(error);
    }
    if make_primary {
        copy_thumbnail(thumbnails_dir, moving.id, target_id);
    }
    let _ = std::fs::remove_file(thumbnails::thumbnail_path(thumbnails_dir, source_id));
    let _ = catalog::delete_empty_events(conn);
    remove_empty_folders(root, from.parent().unwrap_or(&from));
    stamp_group(root, conn, target_id)?;
    tracing::info!(from = %source_id, to = %target_id, kind = kind.as_str(), "near-duplicate linked as version");
    catalog::find_version(conn, moving.id).map(|(_, info)| info)
}

/// The version shown in the gallery.
pub fn set_primary(
    root: &Path,
    thumbnails_dir: &Path,
    conn: &mut Connection,
    version_id: Uuid,
) -> Result<()> {
    let (picture_id, version) = catalog::find_version(conn, version_id)?;
    let details = catalog::picture_details(conn, picture_id)?;
    if let Some(current) = details.versions.iter().find(|v| v.is_primary) {
        preserve_thumbnail(thumbnails_dir, picture_id, current);
    }
    catalog::set_primary_version(conn, picture_id, version_id)?;
    copy_thumbnail(thumbnails_dir, version.id, picture_id);
    tracing::info!(%picture_id, %version_id, path = %version.path, root = %root.display(), "primary version changed");
    Ok(())
}

/// Deletes a version that was added later. The original file is always kept.
pub fn remove_version(
    root: &Path,
    thumbnails_dir: &Path,
    conn: &mut Connection,
    version_id: Uuid,
) -> Result<()> {
    let (picture_id, version) = catalog::find_version(conn, version_id)?;
    if version.kind == VersionKind::Original.as_str() {
        return Err(CoreError::CannotRemoveOriginal);
    }
    let details = catalog::picture_details(conn, picture_id)?;
    if details.versions.len() < 2 {
        return Err(CoreError::CannotRemoveOriginal);
    }
    let path = layout::library_path(root, &version.path);
    std::fs::remove_file(&path).map_err(|e| CoreError::io(&path, e))?;
    for sidecar in [metadata::sidecar_path(&path), path.with_extension("xmp")] {
        if sidecar.is_file() {
            let _ = std::fs::remove_file(sidecar);
        }
    }
    catalog::delete_version_row(conn, version_id)?;
    let _ = std::fs::remove_file(thumbnails::thumbnail_path(thumbnails_dir, version_id));
    if version.is_primary {
        let remaining = catalog::versions(conn, picture_id)?;
        let next = remaining
            .iter()
            .find(|v| v.kind == VersionKind::Original.as_str())
            .unwrap_or(&remaining[0]);
        catalog::set_primary_version(conn, picture_id, next.id)?;
        copy_thumbnail(thumbnails_dir, next.id, picture_id);
    }
    remove_empty_folders(root, path.parent().unwrap_or(root));
    tracing::info!(%picture_id, path = %version.path, "version removed");
    Ok(())
}

/// Records up to three pictures within [`NEAR_DUPLICATE_MAX`] of `hash`.
pub fn suggest_near_duplicates(
    conn: &Connection,
    picture_id: Uuid,
    hash: u64,
    known: &[(Uuid, u64)],
) -> Result<()> {
    let mut best: Vec<(Uuid, u32)> = Vec::new();
    for (other, other_hash) in known {
        if *other == picture_id {
            continue;
        }
        let distance = perceptual::hamming(hash, *other_hash);
        if distance > NEAR_DUPLICATE_MAX {
            continue;
        }
        if let Some(found) = best.iter_mut().find(|(id, _)| id == other) {
            found.1 = found.1.min(distance);
        } else {
            best.push((*other, distance));
        }
    }
    best.sort_by_key(|(_, distance)| *distance);
    for (other, distance) in best.into_iter().take(3) {
        catalog::insert_near_duplicate(conn, picture_id, other, distance)?;
        tracing::debug!(%picture_id, %other, distance, "near-duplicate suggested");
    }
    Ok(())
}

/// Computes perceptual hashes for versions imported before they were tracked.
/// HEIC files are skipped (they can't be decoded here).
pub fn backfill_perceptual_hashes(root: &Path, conn: &Connection) -> Result<()> {
    let missing = catalog::versions_without_perceptual_hash(conn)?;
    if missing.is_empty() {
        return Ok(());
    }
    let started = std::time::Instant::now();
    tracing::info!(count = missing.len(), "computing perceptual hashes");
    let next = AtomicUsize::new(0);
    let found = Mutex::new(Vec::new());
    std::thread::scope(|scope| {
        for _ in 0..4 {
            scope.spawn(|| {
                while let Some((version_id, path)) =
                    missing.get(next.fetch_add(1, Ordering::Relaxed))
                {
                    let full = layout::library_path(root, path);
                    if let Some(hash) = hash_of_file(&full) {
                        found
                            .lock()
                            .unwrap_or_else(|p| p.into_inner())
                            .push((*version_id, hash));
                    }
                }
            });
        }
    });
    let found = found.into_inner().unwrap_or_else(|p| p.into_inner());
    for (version_id, hash) in &found {
        catalog::set_perceptual_hash(conn, *version_id, &perceptual::format_hash(*hash))?;
    }
    tracing::info!(
        stored = found.len(),
        elapsed_ms = started.elapsed().as_millis() as u64,
        "perceptual hashes stored"
    );
    Ok(())
}

fn hash_of_file(path: &Path) -> Option<u64> {
    let bytes = std::fs::read(path).ok()?;
    let format = formats::detect(&bytes)?;
    let image = decode(format, &bytes, path)?;
    let orientation = metadata::read(&bytes).orientation;
    Some(perceptual::dhash(&image, orientation))
}

fn prepare(path: &Path) -> Result<Prepared> {
    let bytes = std::fs::read(path).map_err(|e| CoreError::io(path, e))?;
    let format =
        formats::detect(&bytes).ok_or_else(|| CoreError::UnsupportedPicture(path.to_path_buf()))?;
    let metadata = metadata::read(&bytes);
    let image = decode(format, &bytes, path);
    let structural = fingerprint::structural_image_hash(format, &bytes);
    let image_hash = structural
        .or_else(|| {
            image
                .as_ref()
                .map(|img| fingerprint::pixel_hash(img.width(), img.height(), img.as_bytes()))
        })
        .unwrap_or_else(|| fingerprint::whole_file_image_hash(&bytes));
    Ok(Prepared {
        format,
        file_hash: fingerprint::file_hash(&bytes),
        size: bytes.len() as u64,
        dimensions: image.as_ref().map(|img| (img.width(), img.height())),
        perceptual_hash: image
            .as_ref()
            .map(|img| perceptual::dhash(img, metadata.orientation)),
        thumbnail: image
            .as_ref()
            .map(|img| thumbnails::make_thumbnail(img, metadata.orientation)),
        orientation: metadata.orientation,
        image_hash,
    })
}

fn ensure_outside_library(root: &Path, source: &Path) -> Result<()> {
    let root = root.canonicalize().unwrap_or_else(|_| root.to_path_buf());
    let source = source
        .canonicalize()
        .map_err(|e| CoreError::io(source, e))?;
    if source.starts_with(&root) {
        return Err(CoreError::ImportSourceInsideLibrary(source));
    }
    Ok(())
}

/// Writes the group id and each file's version type. Picture edits keep those types
/// (see [`metadata::write`]).
fn stamp_group(root: &Path, conn: &mut Connection, picture_id: Uuid) -> Result<()> {
    let mode = settings::metadata_writing(conn)?.write_mode();
    let Some(mode) = mode else {
        return Ok(());
    };
    let details = catalog::picture_details(conn, picture_id)?;
    for version in &details.versions {
        let mut metadata = details.writable();
        metadata.version_kind = Some(version.kind.clone());
        metadata.version_tool = version.tool.clone();
        metadata.version_notes = version.notes.clone();
        let path = layout::library_path(root, &version.path);
        match metadata::write(&path, &metadata, mode) {
            Ok(result) => catalog::update_version_file(
                conn,
                version.id,
                &result.file_hash,
                None,
                result.file_size,
                metadata::file_stamp(&path),
            )?,
            Err(error) => {
                tracing::error!(path = %path.display(), %error, "could not write the version group id");
                return Err(error);
            }
        }
    }
    Ok(())
}

fn anchor_version(versions: &[VersionInfo]) -> &VersionInfo {
    versions
        .iter()
        .find(|v| v.kind == VersionKind::Original.as_str())
        .or_else(|| versions.iter().find(|v| v.is_primary))
        .unwrap_or(&versions[0])
}

fn parent_folder(relative: &str) -> &str {
    relative.rsplit_once('/').map_or("", |(folder, _)| folder)
}

fn file_name(relative: &str) -> &str {
    relative.rsplit('/').next().unwrap_or(relative)
}

fn join_folder(folder: &str, name: &str) -> String {
    if folder.is_empty() {
        name.to_owned()
    } else {
        format!("{folder}/{name}")
    }
}

/// File-name suffix for a linked version. A custom name replaces the kind suffix.
fn version_suffix(kind: VersionKind, name: Option<&str>) -> Result<String> {
    let kind_suffix = kind.suffix().ok_or(CoreError::InvalidVersionKind)?;
    let Some(name) = cleaned_name(name)? else {
        return Ok(kind_suffix.to_owned());
    };
    let sanitized = layout::sanitize_file_name(&name);
    if sanitized == "_" {
        return Err(CoreError::InvalidName);
    }
    Ok(sanitized)
}

fn cleaned_name(name: Option<&str>) -> Result<Option<String>> {
    let Some(name) = name.map(str::trim).filter(|name| !name.is_empty()) else {
        return Ok(None);
    };
    if name.chars().count() > 80 {
        return Err(CoreError::InvalidName);
    }
    Ok(Some(name.to_owned()))
}

fn unique_version_name(directory: &Path, original: &str, suffix: &str, extension: &str) -> String {
    let base = version_file_name(original, suffix, extension);
    layout::unique_file_name(&base, |name| directory.join(name).exists())
}

fn copy_verified(source: &Path, destination: &Path, expected_hash: &str) -> Result<()> {
    let name = destination
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("picture");
    let temporary = destination.with_file_name(format!(".{name}.memora-tmp"));
    std::fs::copy(source, &temporary).map_err(|e| CoreError::io(source, e))?;
    let copied = std::fs::read(&temporary).map_err(|e| CoreError::io(&temporary, e))?;
    if fingerprint::file_hash(&copied) != expected_hash {
        let _ = std::fs::remove_file(&temporary);
        return Err(CoreError::io(
            destination,
            std::io::Error::other("copy does not match the original"),
        ));
    }
    std::fs::rename(&temporary, destination).map_err(|e| {
        let _ = std::fs::remove_file(&temporary);
        CoreError::io(destination, e)
    })
}

fn move_with_sidecars(source: &Path, destination: &Path) -> Result<()> {
    std::fs::rename(source, destination).map_err(|e| CoreError::io(source, e))?;
    let pairs = [
        (
            metadata::sidecar_path(source),
            metadata::sidecar_path(destination),
        ),
        (
            source.with_extension("xmp"),
            destination.with_extension("xmp"),
        ),
    ];
    for (from, to) in pairs.iter().filter(|(from, _)| from.is_file()) {
        std::fs::rename(from, to).map_err(|e| CoreError::io(from, e))?;
    }
    Ok(())
}

/// Keeps a copy of the gallery thumbnail under the version's own id before replacing it.
fn preserve_thumbnail(dir: &Path, picture_id: Uuid, version: &VersionInfo) {
    copy_thumbnail(dir, picture_id, version.id);
}

fn copy_thumbnail(dir: &Path, from: Uuid, to: Uuid) {
    if from == to {
        return;
    }
    let source = thumbnails::thumbnail_path(dir, from);
    let destination = thumbnails::thumbnail_path(dir, to);
    if !source.is_file() || destination.is_file() {
        return;
    }
    if let Some(parent) = destination.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Err(error) = std::fs::copy(&source, &destination) {
        tracing::warn!(%error, "could not copy thumbnail");
    }
}

fn save_thumbnail(
    dir: &Path,
    picture_id: Uuid,
    version_id: Uuid,
    thumbnail: Option<&DynamicImage>,
    primary: bool,
    conn: &Connection,
) -> Result<()> {
    let Some(thumbnail) = thumbnail else {
        return Ok(());
    };
    let path = thumbnails::thumbnail_path(dir, version_id);
    if thumbnails::save(thumbnail, &path).is_err() {
        return Ok(());
    }
    if primary {
        copy_thumbnail(dir, version_id, picture_id);
        catalog::set_has_thumbnail(conn, picture_id, true)?;
    }
    Ok(())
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

/// Reads a version type written by Memora. Unknown text is ignored.
pub fn kind_from_metadata(metadata: &ImageMetadata) -> Option<VersionKind> {
    metadata
        .version_kind
        .as_deref()
        .and_then(VersionKind::parse)
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_custom_name_becomes_the_file_suffix() {
        assert_eq!(
            super::version_suffix(super::VersionKind::Other, Some("HD")).unwrap(),
            "HD"
        );
        assert_eq!(
            super::version_suffix(super::VersionKind::Restored, Some("  ")).unwrap(),
            "restored"
        );
        assert!(super::version_suffix(super::VersionKind::Original, None).is_err());
        assert!(super::version_suffix(super::VersionKind::Other, Some("...")).is_err());
    }

    use std::path::PathBuf;
    use std::sync::atomic::AtomicBool;

    use image::{Rgb, RgbImage};

    use super::*;
    use crate::db;
    use crate::import::{LibraryPaths, run_import};

    struct Fixture {
        _dir: tempfile::TempDir,
        source: PathBuf,
        library: PathBuf,
        thumbnails: PathBuf,
        conn: Connection,
    }

    impl Fixture {
        fn new() -> Self {
            let dir = tempfile::tempdir().unwrap();
            let source = dir.path().join("source");
            let library = dir.path().join("library");
            std::fs::create_dir_all(&source).unwrap();
            std::fs::create_dir_all(&library).unwrap();
            Self {
                thumbnails: library.join(".memora").join("thumbnails"),
                conn: db::open(&dir.path().join("test.db")).unwrap(),
                source,
                library,
                _dir: dir,
            }
        }

        fn write(&self, relative: &str, shift: u32) -> PathBuf {
            let path = layout::library_path(&self.source, relative);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            let mut image = RgbImage::new(32, 32);
            for (x, y, pixel) in image.enumerate_pixels_mut() {
                let value = ((x + shift) * 8) as u8;
                *pixel = Rgb([value, value, (y * 4) as u8]);
            }
            image.save(&path).unwrap();
            path
        }

        fn import_all(&mut self) {
            let paths = LibraryPaths {
                root: &self.library,
                thumbnails_dir: &self.thumbnails,
            };
            let source = self.source.clone();
            run_import(
                &paths,
                &mut self.conn,
                &[source],
                &AtomicBool::new(false),
                &mut |_| {},
            )
            .unwrap();
        }
    }

    #[test]
    fn adding_a_version_names_it_next_to_the_original_and_shares_the_group_id() {
        let mut f = Fixture::new();
        f.write("scan.png", 0);
        f.import_all();
        let picture = catalog::gallery(&f.conn).unwrap()[0].pictures[0].id;
        let colorized = f.write("color.png", 1);

        let added = add_version(
            &f.library,
            &f.thumbnails,
            &mut f.conn,
            picture,
            VersionFile {
                source: &colorized,
                kind: VersionKind::Colorized,
                tool: Some("tool X"),
                notes: None,
                make_primary: true,
            },
        )
        .unwrap();

        assert!(added.path.ends_with(".colorized.png"));
        assert!(layout::library_path(&f.library, &added.path).is_file());
        assert!(added.is_primary);
        let details = catalog::picture_details(&f.conn, picture).unwrap();
        assert_eq!(details.versions.len(), 2);
        let bytes = std::fs::read(layout::library_path(&f.library, &added.path)).unwrap();
        assert_eq!(metadata::read(&bytes).picture_id, Some(picture));
        assert_eq!(
            metadata::read(&bytes).version_kind.as_deref(),
            Some("colorized")
        );
        let original = details
            .versions
            .iter()
            .find(|v| v.kind == "original")
            .unwrap();
        let original_bytes =
            std::fs::read(layout::library_path(&f.library, &original.path)).unwrap();
        assert_eq!(metadata::read(&original_bytes).picture_id, Some(picture));
    }

    #[test]
    fn the_original_cannot_be_removed() {
        let mut f = Fixture::new();
        f.write("scan.png", 0);
        f.import_all();
        let picture = catalog::gallery(&f.conn).unwrap()[0].pictures[0].id;
        let version = catalog::versions(&f.conn, picture).unwrap()[0].id;
        let result = remove_version(&f.library, &f.thumbnails, &mut f.conn, version);
        assert!(matches!(result, Err(CoreError::CannotRemoveOriginal)));
    }

    #[test]
    fn near_duplicates_can_be_linked() {
        let mut f = Fixture::new();
        f.write("a.png", 0);
        f.write("b.png", 1);
        f.import_all();
        let suggestions = catalog::near_duplicates(&f.conn).unwrap();
        assert_eq!(
            suggestions.len(),
            1,
            "a shifted copy stays under the distance limit"
        );

        let linked = link_as_version(
            &f.library,
            &f.thumbnails,
            &mut f.conn,
            suggestions[0].picture_id,
            suggestions[0].other_id,
            VersionPlacement {
                kind: VersionKind::Restored,
                name: Some("HD"),
                make_primary: false,
            },
        )
        .unwrap();

        assert!(linked.path.contains(".HD."));
        assert_eq!(linked.notes.as_deref(), Some("HD"));
        assert_eq!(catalog::picture_count(&f.conn).unwrap(), 1);
        assert!(catalog::near_duplicates(&f.conn).unwrap().is_empty());
        let details = catalog::picture_details(&f.conn, suggestions[0].other_id).unwrap();
        assert_eq!(details.versions.len(), 2);
        let original = details
            .versions
            .iter()
            .find(|version| version.kind == "original")
            .unwrap();
        assert_eq!(original.notes, None);
    }
}
