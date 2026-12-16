//! Prevents a library from being opened by two Memora instances at once.
//!
//! The lock is an OS file lock on `.memora/library.lock`, released automatically when the
//! process exits (even after a crash). Who holds it is written to a separate file, because
//! on Windows a locked file can't be read by other processes.

use std::fmt;
use std::fs::{File, OpenOptions, TryLockError};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::{CoreError, Result};

const LOCK_FILE: &str = "library.lock";
const OWNER_FILE: &str = "library.lock.owner.json";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LockOwner {
    pub user: String,
    pub machine: String,
    pub pid: u32,
}

impl LockOwner {
    pub fn current() -> Self {
        Self {
            user: current_user(),
            machine: current_machine(),
            pid: std::process::id(),
        }
    }
}

impl fmt::Display for LockOwner {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{} on {}", self.user, self.machine)
    }
}

/// Held for as long as the library is open.
#[derive(Debug)]
pub struct LibraryLock {
    _file: File,
    owner_path: PathBuf,
}

impl LibraryLock {
    pub fn acquire(memora_dir: &Path, owner: &LockOwner) -> Result<Self> {
        let lock_path = memora_dir.join(LOCK_FILE);
        let owner_path = memora_dir.join(OWNER_FILE);

        let file = OpenOptions::new()
            .create(true)
            .read(true)
            .write(true)
            .truncate(false)
            .open(&lock_path)
            .map_err(|e| CoreError::io(&lock_path, e))?;

        match file.try_lock() {
            Ok(()) => {}
            Err(TryLockError::WouldBlock) => {
                return Err(CoreError::LibraryLocked(read_owner(&owner_path)));
            }
            Err(TryLockError::Error(e)) => return Err(CoreError::io(&lock_path, e)),
        }

        let json = serde_json::to_vec_pretty(owner).map_err(|e| CoreError::Json {
            path: owner_path.clone(),
            source: e,
        })?;
        std::fs::write(&owner_path, json).map_err(|e| CoreError::io(&owner_path, e))?;
        tracing::debug!(path = %lock_path.display(), %owner, "library lock acquired");

        Ok(Self {
            _file: file,
            owner_path,
        })
    }
}

impl Drop for LibraryLock {
    fn drop(&mut self) {
        if let Err(e) = std::fs::remove_file(&self.owner_path) {
            tracing::warn!(path = %self.owner_path.display(), error = %e, "could not remove lock owner file");
        }
        tracing::debug!("library lock released");
    }
}

fn read_owner(owner_path: &Path) -> Option<LockOwner> {
    let bytes = std::fs::read(owner_path).ok()?;
    serde_json::from_slice(&bytes).ok()
}

fn current_user() -> String {
    std::env::var("USERNAME")
        .or_else(|_| std::env::var("USER"))
        .unwrap_or_else(|_| "unknown".to_owned())
}

fn current_machine() -> String {
    if let Ok(name) = std::env::var("COMPUTERNAME").or_else(|_| std::env::var("HOSTNAME")) {
        return name;
    }
    std::fs::read_to_string("/etc/hostname")
        .map(|s| s.trim().to_owned())
        .ok()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "unknown".to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn second_acquire_fails_and_reports_owner() {
        let dir = tempfile::tempdir().unwrap();
        let owner = LockOwner::current();
        let _first = LibraryLock::acquire(dir.path(), &owner).unwrap();

        let second = LibraryLock::acquire(dir.path(), &owner);

        match second {
            Err(CoreError::LibraryLocked(Some(found))) => assert_eq!(found, owner),
            other => panic!("expected LibraryLocked, got {other:?}"),
        }
    }

    #[test]
    fn lock_is_released_on_drop() {
        let dir = tempfile::tempdir().unwrap();
        let owner = LockOwner::current();
        drop(LibraryLock::acquire(dir.path(), &owner).unwrap());

        assert!(!dir.path().join(OWNER_FILE).exists());
        assert!(LibraryLock::acquire(dir.path(), &owner).is_ok());
    }
}
