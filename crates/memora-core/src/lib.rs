//! Domain logic for Memora. Has no dependency on the UI or on Tauri.

pub mod app_config;
pub mod db;
pub mod error;
pub mod library;
pub mod lock;
pub mod profiles;

mod time;

pub use error::{CoreError, Result};
pub use library::Library;
