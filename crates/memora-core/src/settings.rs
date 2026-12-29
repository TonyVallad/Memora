//! Library settings: shared by every user profile, stored in the library database.

use std::path::Path;

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

use crate::error::Result;
use crate::metadata::WriteMode;

const METADATA_WRITING: &str = "metadata_writing";
const FACE_MATCH_THRESHOLD: &str = "face_match_threshold";
const FACE_CLUSTER_SEED: &str = "face_cluster_seed";
const FACE_CROP_MARGIN: &str = "face_crop_margin";
const FACE_DETECT_MIN: &str = "face_detect_min";
const FACE_IMPORT_MATCH_EVERY: &str = "face_import_match_every";
const FACE_AGE_YEARS_ONLY_AFTER: &str = "face_age_years_only_after";
const FACE_AGE_MONTHS_AFTER: &str = "face_age_months_after";
const VIDEO_LIBRARY: &str = "video_library";

/// Default SFace cosine score at which a face is suggested as someone already identified.
pub const DEFAULT_FACE_MATCH_THRESHOLD: f32 = 0.36;
pub const DEFAULT_FACE_CLUSTER_SEED: u64 = 1;
/// How much of the picture to show around a face. 1 is the box itself.
pub const DEFAULT_FACE_CROP_MARGIN: f32 = 1.6;
/// YuNet score below which a detection is dropped. Lower keeps more faces.
pub const DEFAULT_FACE_DETECT_MIN: f32 = 0.8;
/// Untagged faces named on Import Faces before matching known people again.
pub const DEFAULT_FACE_IMPORT_MATCH_EVERY: u32 = 25;
const MAX_FACE_IMPORT_MATCH_EVERY: u32 = 999;
/// Older than this many years, a face shows the age in years only.
pub const DEFAULT_FACE_AGE_YEARS_ONLY_AFTER: u32 = 5;
const MAX_FACE_AGE_YEARS_ONLY_AFTER: u32 = 20;
/// Older than this many months, and not yet past the years cutoff, shows years and months.
pub const DEFAULT_FACE_AGE_MONTHS_AFTER: u32 = 1;
const MAX_FACE_AGE_MONTHS_AFTER: u32 = 60;

/// Where edits made in Memora are written.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MetadataWriting {
    /// Inside the picture files, with a sidecar when that isn't possible.
    #[default]
    InFile,
    /// Only in `.xmp` sidecars; picture files are never touched.
    SidecarOnly,
    /// Only in the database. Edits are lost when the database is rebuilt from the files.
    DatabaseOnly,
}

impl MetadataWriting {
    pub fn write_mode(self) -> Option<WriteMode> {
        match self {
            Self::InFile => Some(WriteMode::InFile),
            Self::SidecarOnly => Some(WriteMode::SidecarOnly),
            Self::DatabaseOnly => None,
        }
    }

    fn as_str(self) -> &'static str {
        match self {
            Self::InFile => "inFile",
            Self::SidecarOnly => "sidecarOnly",
            Self::DatabaseOnly => "databaseOnly",
        }
    }

    fn parse(text: &str) -> Option<Self> {
        [Self::InFile, Self::SidecarOnly, Self::DatabaseOnly]
            .into_iter()
            .find(|v| v.as_str() == text)
    }
}

pub fn metadata_writing(conn: &Connection) -> Result<MetadataWriting> {
    let value: Option<String> = conn
        .query_row(
            "SELECT value FROM library_setting WHERE key = ?1",
            params![METADATA_WRITING],
            |r| r.get(0),
        )
        .optional()?;
    Ok(value
        .as_deref()
        .and_then(MetadataWriting::parse)
        .unwrap_or_default())
}

pub fn face_match_threshold(conn: &Connection) -> Result<f32> {
    Ok(setting(conn, FACE_MATCH_THRESHOLD)?
        .and_then(|text| text.parse().ok())
        .map(|value: f32| value.clamp(0.1, 0.95))
        .unwrap_or(DEFAULT_FACE_MATCH_THRESHOLD))
}

pub fn set_face_match_threshold(conn: &Connection, value: f32) -> Result<()> {
    let value = value.clamp(0.1, 0.95);
    put_setting(conn, FACE_MATCH_THRESHOLD, &format!("{value:.3}"))?;
    tracing::info!(threshold = value, "face match threshold changed");
    Ok(())
}

pub fn face_cluster_seed(conn: &Connection) -> Result<u64> {
    Ok(setting(conn, FACE_CLUSTER_SEED)?
        .and_then(|text| text.parse().ok())
        .filter(|seed: &u64| *seed != 0)
        .unwrap_or(DEFAULT_FACE_CLUSTER_SEED))
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FaceSettings {
    pub match_threshold: f32,
    pub cluster_seed: u64,
    /// Extra picture shown around a face crop. 1 is tight; higher zooms out.
    pub crop_margin: f32,
    /// Smallest detector score kept. Lower finds more faces.
    pub detect_min_score: f32,
    /// Named untagged faces on Import Faces before matching known people.
    pub import_match_every: u32,
    /// Older than this many years, a picture shows the age in years only.
    pub age_years_only_after: u32,
    /// Older than this many months, a picture shows years and months.
    pub age_months_after: u32,
}

pub fn face_settings(conn: &Connection) -> Result<FaceSettings> {
    Ok(FaceSettings {
        match_threshold: face_match_threshold(conn)?,
        cluster_seed: face_cluster_seed(conn)?,
        crop_margin: face_crop_margin(conn)?,
        detect_min_score: face_detect_min(conn)?,
        import_match_every: face_import_match_every(conn)?,
        age_years_only_after: face_age_years_only_after(conn)?,
        age_months_after: face_age_months_after(conn)?,
    })
}

pub fn face_age_years_only_after(conn: &Connection) -> Result<u32> {
    Ok(setting(conn, FACE_AGE_YEARS_ONLY_AFTER)?
        .and_then(|text| text.parse().ok())
        .map(|value: u32| value.min(MAX_FACE_AGE_YEARS_ONLY_AFTER))
        .unwrap_or(DEFAULT_FACE_AGE_YEARS_ONLY_AFTER))
}

pub fn set_face_age_years_only_after(conn: &Connection, value: u32) -> Result<()> {
    let value = value.min(MAX_FACE_AGE_YEARS_ONLY_AFTER);
    put_setting(conn, FACE_AGE_YEARS_ONLY_AFTER, &value.to_string())?;
    tracing::info!(years = value, "picture age years cutoff changed");
    Ok(())
}

pub fn face_age_months_after(conn: &Connection) -> Result<u32> {
    Ok(setting(conn, FACE_AGE_MONTHS_AFTER)?
        .and_then(|text| text.parse().ok())
        .map(|value: u32| value.min(MAX_FACE_AGE_MONTHS_AFTER))
        .unwrap_or(DEFAULT_FACE_AGE_MONTHS_AFTER))
}

pub fn set_face_age_months_after(conn: &Connection, value: u32) -> Result<()> {
    let value = value.min(MAX_FACE_AGE_MONTHS_AFTER);
    put_setting(conn, FACE_AGE_MONTHS_AFTER, &value.to_string())?;
    tracing::info!(months = value, "picture age months cutoff changed");
    Ok(())
}

pub fn face_import_match_every(conn: &Connection) -> Result<u32> {
    Ok(setting(conn, FACE_IMPORT_MATCH_EVERY)?
        .and_then(|text| text.parse().ok())
        .map(clamp_import_match_every)
        .unwrap_or(DEFAULT_FACE_IMPORT_MATCH_EVERY))
}

pub fn set_face_import_match_every(conn: &Connection, value: u32) -> Result<()> {
    let value = clamp_import_match_every(value);
    put_setting(conn, FACE_IMPORT_MATCH_EVERY, &value.to_string())?;
    tracing::info!(
        import_match_every = value,
        "import face match interval changed"
    );
    Ok(())
}

fn clamp_import_match_every(value: u32) -> u32 {
    if value == 0 {
        DEFAULT_FACE_IMPORT_MATCH_EVERY
    } else {
        value.min(MAX_FACE_IMPORT_MATCH_EVERY)
    }
}

pub fn face_detect_min(conn: &Connection) -> Result<f32> {
    Ok(setting(conn, FACE_DETECT_MIN)?
        .and_then(|text| text.parse().ok())
        .map(clamp_detect_min)
        .unwrap_or(DEFAULT_FACE_DETECT_MIN))
}

pub fn set_face_detect_min(conn: &Connection, value: f32) -> Result<()> {
    let value = clamp_detect_min(value);
    put_setting(conn, FACE_DETECT_MIN, &format!("{value:.3}"))?;
    tracing::info!(detect_min_score = value, "face detection threshold changed");
    Ok(())
}

/// Video library folder, when one has been chosen.
pub fn video_library(conn: &Connection) -> Result<Option<std::path::PathBuf>> {
    Ok(setting(conn, VIDEO_LIBRARY)?
        .filter(|text| !text.is_empty())
        .map(|text| std::path::PathBuf::from(plain_path_text(&text))))
}

pub fn set_video_library(conn: &Connection, path: &Path) -> Result<()> {
    let text = plain_path(path);
    put_setting(conn, VIDEO_LIBRARY, &text)?;
    tracing::info!(path = %text, "video library folder saved");
    Ok(())
}

/// Folder text without a Windows verbatim prefix, so Settings can show `E:\Videos\Memora`.
pub fn plain_path(path: &Path) -> String {
    plain_path_text(&path.to_string_lossy())
}

fn plain_path_text(text: &str) -> String {
    if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
        return format!(r"\\{rest}");
    }
    if let Some(rest) = text.strip_prefix(r"\\?\") {
        return rest.to_owned();
    }
    text.to_owned()
}

/// Saves the video library after checking it does not overlap the picture library.
pub fn choose_video_library(
    conn: &Connection,
    picture_root: &Path,
    path: &Path,
) -> Result<std::path::PathBuf> {
    std::fs::create_dir_all(path).map_err(|error| crate::error::CoreError::io(path, error))?;
    let video = path
        .canonicalize()
        .map_err(|error| crate::error::CoreError::io(path, error))?;
    let picture = picture_root
        .canonicalize()
        .map_err(|error| crate::error::CoreError::io(picture_root, error))?;
    if crate::video::folders_overlap(&picture, &video) {
        return Err(crate::error::CoreError::VideoLibraryOverlap);
    }
    let saved = std::path::PathBuf::from(plain_path(&video));
    set_video_library(conn, &saved)?;
    Ok(saved)
}

fn clamp_detect_min(value: f32) -> f32 {
    if value.is_finite() {
        value.clamp(0.3, 0.95)
    } else {
        DEFAULT_FACE_DETECT_MIN
    }
}

pub fn face_crop_margin(conn: &Connection) -> Result<f32> {
    Ok(setting(conn, FACE_CROP_MARGIN)?
        .and_then(|text| text.parse().ok())
        .map(clamp_crop_margin)
        .unwrap_or(DEFAULT_FACE_CROP_MARGIN))
}

pub fn set_face_crop_margin(conn: &Connection, value: f32) -> Result<()> {
    let value = clamp_crop_margin(value);
    put_setting(conn, FACE_CROP_MARGIN, &format!("{value:.2}"))?;
    tracing::info!(margin = value, "face crop margin changed");
    Ok(())
}

fn clamp_crop_margin(value: f32) -> f32 {
    if value.is_finite() {
        value.clamp(1.0, 3.0)
    } else {
        DEFAULT_FACE_CROP_MARGIN
    }
}

pub fn set_face_settings(conn: &Connection, value: FaceSettings) -> Result<()> {
    set_face_match_threshold(conn, value.match_threshold)?;
    set_face_cluster_seed(conn, value.cluster_seed)?;
    set_face_crop_margin(conn, value.crop_margin)?;
    set_face_detect_min(conn, value.detect_min_score)?;
    set_face_import_match_every(conn, value.import_match_every)?;
    set_face_age_years_only_after(conn, value.age_years_only_after)?;
    set_face_age_months_after(conn, value.age_months_after)
}

pub fn set_face_cluster_seed(conn: &Connection, seed: u64) -> Result<()> {
    let seed = if seed == 0 {
        DEFAULT_FACE_CLUSTER_SEED
    } else {
        seed
    };
    put_setting(conn, FACE_CLUSTER_SEED, &seed.to_string())?;
    tracing::info!(seed, "face cluster seed changed");
    Ok(())
}

fn setting(conn: &Connection, key: &str) -> Result<Option<String>> {
    Ok(conn
        .query_row(
            "SELECT value FROM library_setting WHERE key = ?1",
            params![key],
            |row| row.get(0),
        )
        .optional()?)
}

fn put_setting(conn: &Connection, key: &str, value: &str) -> Result<()> {
    conn.execute(
        "INSERT INTO library_setting (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

pub fn set_metadata_writing(conn: &Connection, value: MetadataWriting) -> Result<()> {
    conn.execute(
        "INSERT INTO library_setting (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![METADATA_WRITING, value.as_str()],
    )?;
    tracing::info!(?value, "metadata writing setting changed");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    #[test]
    fn plain_path_drops_a_windows_verbatim_prefix() {
        assert_eq!(
            plain_path(Path::new(r"\\?\E:\Videos\Memora")),
            r"E:\Videos\Memora"
        );
        assert_eq!(
            plain_path(Path::new(r"\\?\UNC\server\share\Memora")),
            r"\\server\share\Memora"
        );
        assert_eq!(
            plain_path(Path::new(r"E:\Videos\Memora")),
            r"E:\Videos\Memora"
        );
        assert_eq!(
            plain_path(Path::new("/home/tony/videos")),
            "/home/tony/videos"
        );
    }

    #[test]
    fn defaults_to_in_file_and_remembers_changes() {
        let conn = open_in_memory().unwrap();
        assert_eq!(metadata_writing(&conn).unwrap(), MetadataWriting::InFile);
        set_metadata_writing(&conn, MetadataWriting::SidecarOnly).unwrap();
        set_metadata_writing(&conn, MetadataWriting::DatabaseOnly).unwrap();
        assert_eq!(
            metadata_writing(&conn).unwrap(),
            MetadataWriting::DatabaseOnly
        );
    }

    #[test]
    fn face_crop_margin_defaults_and_clamps() {
        let conn = open_in_memory().unwrap();
        assert_eq!(face_crop_margin(&conn).unwrap(), DEFAULT_FACE_CROP_MARGIN);
        set_face_crop_margin(&conn, 0.2).unwrap();
        assert_eq!(face_crop_margin(&conn).unwrap(), 1.0);
        set_face_crop_margin(&conn, 9.0).unwrap();
        assert_eq!(face_crop_margin(&conn).unwrap(), 3.0);
        set_face_settings(
            &conn,
            FaceSettings {
                match_threshold: 0.5,
                cluster_seed: 1,
                crop_margin: 2.0,
                detect_min_score: 0.5,
                import_match_every: 25,
                age_years_only_after: 5,
                age_months_after: 1,
            },
        )
        .unwrap();
        assert_eq!(face_settings(&conn).unwrap().crop_margin, 2.0);
    }

    #[test]
    fn import_match_every_defaults_and_clamps() {
        let conn = open_in_memory().unwrap();
        assert_eq!(
            face_import_match_every(&conn).unwrap(),
            DEFAULT_FACE_IMPORT_MATCH_EVERY
        );
        set_face_import_match_every(&conn, 0).unwrap();
        assert_eq!(
            face_import_match_every(&conn).unwrap(),
            DEFAULT_FACE_IMPORT_MATCH_EVERY
        );
        set_face_import_match_every(&conn, 4000).unwrap();
        assert_eq!(face_import_match_every(&conn).unwrap(), 999);
        set_face_import_match_every(&conn, 10).unwrap();
        assert_eq!(face_import_match_every(&conn).unwrap(), 10);
    }

    #[test]
    fn picture_age_cutoffs_default_and_clamp() {
        let conn = open_in_memory().unwrap();
        assert_eq!(
            face_age_years_only_after(&conn).unwrap(),
            DEFAULT_FACE_AGE_YEARS_ONLY_AFTER
        );
        assert_eq!(
            face_age_months_after(&conn).unwrap(),
            DEFAULT_FACE_AGE_MONTHS_AFTER
        );
        set_face_age_years_only_after(&conn, 40).unwrap();
        assert_eq!(face_age_years_only_after(&conn).unwrap(), 20);
        set_face_age_months_after(&conn, 90).unwrap();
        assert_eq!(face_age_months_after(&conn).unwrap(), 60);
        set_face_age_years_only_after(&conn, 8).unwrap();
        set_face_age_months_after(&conn, 3).unwrap();
        assert_eq!(face_age_years_only_after(&conn).unwrap(), 8);
        assert_eq!(face_age_months_after(&conn).unwrap(), 3);
    }
}
