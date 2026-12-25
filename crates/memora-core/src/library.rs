//! The library folder: pictures organized by Memora, plus the `.memora` data folder.

use std::path::{Path, PathBuf};

use rusqlite::Connection;

use crate::error::{CoreError, Result};
use crate::lock::{LibraryLock, LockOwner};
use crate::{db, thumbnails};

pub const MEMORA_DIR: &str = ".memora";
const DB_FILE: &str = "memora.db";

/// An open library. Holds the library lock until dropped.
#[derive(Debug)]
pub struct Library {
    root: PathBuf,
    // Field order matters: the connection must close before the lock is released.
    conn: Connection,
    _lock: LibraryLock,
}

impl Library {
    /// Opens the library at `root`, creating its `.memora` folder and database if needed.
    /// The root folder itself must already exist.
    pub fn open(root: &Path, owner: &LockOwner) -> Result<Self> {
        if !root.is_dir() {
            return Err(CoreError::LibraryFolderMissing(root.to_path_buf()));
        }
        let memora_dir = root.join(MEMORA_DIR);
        std::fs::create_dir_all(&memora_dir).map_err(|e| CoreError::io(&memora_dir, e))?;

        let lock = LibraryLock::acquire(&memora_dir, owner)?;
        let conn = db::open(&memora_dir.join(DB_FILE))?;
        crate::faces::adopt_faces_onto_originals(&conn)?;
        crate::album_people::refresh(&conn)?;
        crate::display_crops::ensure(root, &conn)?;
        tracing::info!(root = %root.display(), "library opened");

        Ok(Self {
            root: root.to_path_buf(),
            conn,
            _lock: lock,
        })
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn conn(&self) -> &Connection {
        &self.conn
    }

    pub fn thumbnails_dir(&self) -> PathBuf {
        self.root.join(MEMORA_DIR).join(thumbnails::THUMBNAILS_DIR)
    }

    pub fn covers_dir(&self) -> PathBuf {
        crate::display_crops::covers_dir(&self.root)
    }

    pub fn profiles_dir(&self) -> PathBuf {
        crate::display_crops::profiles_dir(&self.root)
    }

    /// Opens an extra database connection, for background jobs that must not block the
    /// main connection. Only valid while this library (and its lock) is open.
    pub fn open_connection(&self) -> Result<Connection> {
        db::open(&self.root.join(MEMORA_DIR).join(DB_FILE))
    }
}

/// What a folder contains, to warn before using a non-empty folder as a new library.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderInspection {
    pub is_library: bool,
    pub is_empty: bool,
}

pub fn inspect_folder(root: &Path) -> Result<FolderInspection> {
    let mut entries = std::fs::read_dir(root).map_err(|e| CoreError::io(root, e))?;
    Ok(FolderInspection {
        is_library: is_library(root),
        is_empty: entries.next().is_none(),
    })
}

impl Drop for Library {
    fn drop(&mut self) {
        tracing::info!(root = %self.root.display(), "library closed");
    }
}

/// Database file of the library at `root`.
pub fn database_path(root: &Path) -> PathBuf {
    root.join(MEMORA_DIR).join(DB_FILE)
}

/// Whether `root` already contains a Memora library.
pub fn is_library(root: &Path) -> bool {
    database_path(root).is_file()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn open_creates_data_folder_and_database() {
        let dir = tempfile::tempdir().unwrap();
        assert!(!is_library(dir.path()));

        let library = Library::open(dir.path(), &LockOwner::current()).unwrap();

        assert_eq!(library.root(), dir.path());
        assert!(is_library(dir.path()));
    }

    #[test]
    fn missing_root_is_reported() {
        let dir = tempfile::tempdir().unwrap();
        let missing = dir.path().join("nope");
        assert!(matches!(
            Library::open(&missing, &LockOwner::current()),
            Err(CoreError::LibraryFolderMissing(_))
        ));
    }

    #[test]
    fn library_cannot_be_opened_twice() {
        let dir = tempfile::tempdir().unwrap();
        let owner = LockOwner::current();
        let _first = Library::open(dir.path(), &owner).unwrap();
        assert!(matches!(
            Library::open(dir.path(), &owner),
            Err(CoreError::LibraryLocked(_))
        ));
    }
}
