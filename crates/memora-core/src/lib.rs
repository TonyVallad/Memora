//! Domain logic for Memora. Has no dependency on the UI or on Tauri.

pub mod album_cache;
pub mod album_people;
pub mod align;
pub mod app_config;
pub mod catalog;
pub mod dates;
pub mod db;
pub mod display_crops;
pub mod editing;
pub mod error;
pub mod faces;
pub mod fingerprint;
pub mod formats;
pub mod genealogy;
pub mod geo;
pub mod import;
pub mod import_plan;
pub mod imported;
pub mod intake;
pub mod layout;
pub mod library;
pub mod lock;
pub mod metadata;
pub mod names;
pub mod organize;
pub mod people;
pub mod perceptual;
pub mod profiles;
pub mod progress;
pub mod reorganize;
pub mod rescan;
pub mod search;
pub mod settings;
pub mod stats;
pub mod thumbnails;
pub mod timeline;
pub mod versions;
pub mod video;

mod time;

pub use error::{CoreError, Result};
pub use library::Library;
pub use rusqlite::Connection;
