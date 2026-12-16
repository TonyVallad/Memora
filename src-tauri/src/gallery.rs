use memora_core::catalog::{self, GalleryEvent, PictureThumb};
use serde::Serialize;
use tauri::State;

use crate::error::CommandResult;
use crate::state::AppState;

const RECENT_LIMIT: u32 = 24;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GalleryView {
    /// Thumbnails are at `<thumbnailsDir>/<first 2 chars of id>/<id>.jpg`.
    thumbnails_dir: String,
    total: u64,
    events: Vec<GalleryEvent>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentView {
    thumbnails_dir: String,
    total: u64,
    pictures: Vec<PictureThumb>,
}

#[tauri::command]
pub fn get_gallery(state: State<'_, AppState>) -> CommandResult<GalleryView> {
    let inner = state.lock();
    let library = inner.library()?;
    let started = std::time::Instant::now();
    let events = catalog::gallery(library.conn())?;
    let total = events.iter().map(|e| e.pictures.len() as u64).sum();
    tracing::debug!(
        events = events.len(),
        total,
        elapsed_ms = started.elapsed().as_millis() as u64,
        "gallery loaded"
    );
    Ok(GalleryView {
        thumbnails_dir: library.thumbnails_dir().display().to_string(),
        total,
        events,
    })
}

#[tauri::command]
pub fn get_recent_pictures(state: State<'_, AppState>) -> CommandResult<RecentView> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(RecentView {
        thumbnails_dir: library.thumbnails_dir().display().to_string(),
        total: catalog::picture_count(library.conn())?,
        pictures: catalog::recent_pictures(library.conn(), RECENT_LIMIT)?,
    })
}
