//! Domain logic for Memora. Has no dependency on the UI or on Tauri.

pub mod app_config;
pub mod catalog;
pub mod dates;
pub mod db;
pub mod error;
pub mod fingerprint;
pub mod formats;
pub mod import;
pub mod layout;
pub mod library;
pub mod lock;
pub mod metadata;
pub mod profiles;
pub mod thumbnails;

mod time;

pub use error::{CoreError, Result};
pub use library::Library;
