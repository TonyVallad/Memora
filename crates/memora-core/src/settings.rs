//! Library settings: shared by every user profile, stored in the library database.

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

use crate::error::Result;
use crate::metadata::WriteMode;

const METADATA_WRITING: &str = "metadata_writing";
const FACE_MATCH_THRESHOLD: &str = "face_match_threshold";
const FACE_CLUSTER_SEED: &str = "face_cluster_seed";

/// Default SFace cosine score at which a face is suggested as someone already identified.
pub const DEFAULT_FACE_MATCH_THRESHOLD: f32 = 0.36;
pub const DEFAULT_FACE_CLUSTER_SEED: u64 = 1;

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
}

pub fn face_settings(conn: &Connection) -> Result<FaceSettings> {
    Ok(FaceSettings {
        match_threshold: face_match_threshold(conn)?,
        cluster_seed: face_cluster_seed(conn)?,
    })
}

pub fn set_face_settings(conn: &Connection, value: FaceSettings) -> Result<()> {
    set_face_match_threshold(conn, value.match_threshold)?;
    set_face_cluster_seed(conn, value.cluster_seed)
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
}
