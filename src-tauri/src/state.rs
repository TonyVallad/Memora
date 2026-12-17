use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};

use memora_core::app_config::{self, AppConfig};
use memora_core::{Connection, Library};
use uuid::Uuid;

use crate::error::{CommandError, CommandResult};

pub struct AppState {
    config_path: PathBuf,
    inner: Mutex<Inner>,
}

pub struct Inner {
    pub config: AppConfig,
    pub library: Option<Library>,
    pub active_profile: Option<Uuid>,
}

impl Inner {
    pub fn library(&self) -> CommandResult<&Library> {
        self.library.as_ref().ok_or(CommandError::NoLibrary)
    }

    /// Everything a background task needs, so it doesn't hold the state lock while working.
    pub fn library_access(&self) -> CommandResult<LibraryAccess> {
        let library = self.library()?;
        Ok(LibraryAccess {
            root: library.root().to_path_buf(),
            thumbnails_dir: library.thumbnails_dir(),
            conn: library.open_connection()?,
        })
    }
}

pub struct LibraryAccess {
    pub root: PathBuf,
    pub thumbnails_dir: PathBuf,
    pub conn: Connection,
}

impl AppState {
    pub fn load(config_path: PathBuf) -> Self {
        let config = app_config::load(&config_path);
        Self {
            config_path,
            inner: Mutex::new(Inner {
                config,
                library: None,
                active_profile: None,
            }),
        }
    }

    pub fn lock(&self) -> MutexGuard<'_, Inner> {
        // A panic in a previous command must not make the app unusable.
        self.inner
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn save_config(&self, config: &AppConfig) -> CommandResult<()> {
        app_config::save(&self.config_path, config).map_err(CommandError::from)
    }
}
