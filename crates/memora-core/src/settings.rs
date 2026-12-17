//! Library settings: shared by every user profile, stored in the library database.

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

use crate::error::Result;
use crate::metadata::WriteMode;

const METADATA_WRITING: &str = "metadata_writing";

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
