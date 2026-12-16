//! App-level config stored in the OS app-data folder (not in the library):
//! which library to open and which profile was used last.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{CoreError, Result};

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    pub library_path: Option<PathBuf>,
    pub last_profile_id: Option<Uuid>,
}

/// Loads the config, or returns the default if the file doesn't exist or is unreadable.
pub fn load(path: &Path) -> AppConfig {
    let bytes = match std::fs::read(path) {
        Ok(bytes) => bytes,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            tracing::debug!(path = %path.display(), "no app config yet, using defaults");
            return AppConfig::default();
        }
        Err(e) => {
            tracing::warn!(path = %path.display(), error = %e, "could not read app config, using defaults");
            return AppConfig::default();
        }
    };
    serde_json::from_slice(&bytes).unwrap_or_else(|e| {
        tracing::warn!(path = %path.display(), error = %e, "invalid app config, using defaults");
        AppConfig::default()
    })
}

/// Writes the config atomically (temporary file + rename).
pub fn save(path: &Path, config: &AppConfig) -> Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| CoreError::io(parent, e))?;
    }
    let json = serde_json::to_vec_pretty(config).map_err(|e| CoreError::Json {
        path: path.to_path_buf(),
        source: e,
    })?;
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, json).map_err(|e| CoreError::io(&tmp, e))?;
    std::fs::rename(&tmp, path).map_err(|e| CoreError::io(path, e))?;
    tracing::debug!(path = %path.display(), "app config saved");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_file_gives_default() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(load(&dir.path().join("config.json")), AppConfig::default());
    }

    #[test]
    fn save_then_load_round_trips() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("nested").join("config.json");
        let config = AppConfig {
            library_path: Some(dir.path().to_path_buf()),
            last_profile_id: Some(Uuid::new_v4()),
        };

        save(&path, &config).unwrap();

        assert_eq!(load(&path), config);
    }

    #[test]
    fn corrupt_file_gives_default() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.json");
        std::fs::write(&path, "not json").unwrap();
        assert_eq!(load(&path), AppConfig::default());
    }
}
