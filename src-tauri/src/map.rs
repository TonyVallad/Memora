//! Map pictures, offline place search, and saving a location onto a picture.

use memora_core::catalog::PictureDetails;
use memora_core::geo::{self, EventLocation, MapFilter, MapPicture, PlaceHit, PlaceRequest};
use serde::Serialize;
use tauri::{AppHandle, State};
use uuid::Uuid;

use crate::editing::{prepare, run_blocking};
use crate::error::CommandResult;
use crate::file_job::{self, FileJobs};
use crate::import_job::ImportJobs;
use crate::rescan_job::RescanJobs;
use crate::state::AppState;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MapPayload {
    thumbnails_dir: String,
    year_min: Option<i32>,
    year_max: Option<i32>,
    pictures: Vec<MapPicture>,
}

#[tauri::command]
pub fn map_pictures(state: State<'_, AppState>, filter: MapFilter) -> CommandResult<MapPayload> {
    let inner = state.lock();
    let library = inner.library()?;
    let view = geo::map_pictures(library.conn(), &filter)?;
    Ok(MapPayload {
        thumbnails_dir: library.thumbnails_dir().display().to_string(),
        year_min: view.year_min,
        year_max: view.year_max,
        pictures: view.pictures,
    })
}

#[tauri::command]
pub fn search_places(query: String) -> Vec<PlaceHit> {
    geo::search_places(&query)
}

#[tauri::command]
pub async fn place_picture(
    app: AppHandle,
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    writes: State<'_, FileJobs>,
    request: PlaceRequest,
) -> CommandResult<PictureDetails> {
    let access = prepare(&state, &imports, &rescans)?;
    let writes = writes.inner().clone();
    run_blocking(access, move |a| {
        file_job::run(&app, &writes, "metadata", || {
            geo::place_picture(&a.root, &mut a.conn, &request)
        })
    })
    .await
}

#[tauri::command]
pub fn event_location(state: State<'_, AppState>, id: Uuid) -> CommandResult<EventLocation> {
    let inner = state.lock();
    Ok(geo::event_location(inner.library()?.conn(), id)?)
}

#[tauri::command]
pub fn place_event(
    state: State<'_, AppState>,
    request: PlaceRequest,
) -> CommandResult<EventLocation> {
    let inner = state.lock();
    Ok(geo::place_event(inner.library()?.conn(), &request)?)
}

#[tauri::command]
pub fn clear_event_location(state: State<'_, AppState>, id: Uuid) -> CommandResult<EventLocation> {
    let inner = state.lock();
    Ok(geo::clear_event_location(inner.library()?.conn(), id)?)
}
