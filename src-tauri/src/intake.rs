//! Import review: confirm albums and events, then tag people. No business logic here.

use memora_core::imported::{self, ImportedNameView, NameChoice};
use memora_core::intake::{self, AssignRequest, ImportReview};
use memora_core::people::FaceView;
use serde::Serialize;
use tauri::State;
use uuid::Uuid;

use crate::editing::{prepare, run_blocking};
use crate::error::CommandResult;
use crate::import_job::ImportJobs;
use crate::rescan_job::RescanJobs;
use crate::state::AppState;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportFaces {
    thumbnails_dir: String,
    faces: Vec<FaceView>,
    confirmed: usize,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportReviewView {
    thumbnails_dir: String,
    review: Option<ImportReview>,
}

#[tauri::command]
pub fn import_review(state: State<'_, AppState>) -> CommandResult<ImportReviewView> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(ImportReviewView {
        thumbnails_dir: library.thumbnails_dir().display().to_string(),
        review: intake::review(library.conn())?,
    })
}

#[tauri::command]
pub async fn assign_import(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    request: AssignRequest,
) -> CommandResult<()> {
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |library| {
        intake::assign(&library.root, &mut library.conn, &request)
    })
    .await
}

#[tauri::command]
pub fn skip_import_suggestion(
    state: State<'_, AppState>,
    suggestion_id: Uuid,
) -> CommandResult<()> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(intake::skip(library.conn(), suggestion_id)?)
}

#[tauri::command]
pub fn set_import_phase(
    state: State<'_, AppState>,
    batch_id: Uuid,
    phase: String,
) -> CommandResult<()> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(intake::set_phase(library.conn(), batch_id, &phase)?)
}

#[tauri::command]
pub fn dismiss_import_review(state: State<'_, AppState>, batch_id: Uuid) -> CommandResult<()> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(intake::dismiss(library.conn(), batch_id)?)
}

#[tauri::command]
pub fn imported_names(
    state: State<'_, AppState>,
    batch_id: Uuid,
) -> CommandResult<Vec<ImportedNameView>> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(imported::pending_names(library.conn(), batch_id)?)
}

#[tauri::command]
pub async fn resolve_imported_name(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    choice: NameChoice,
) -> CommandResult<()> {
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |library| {
        imported::resolve_name(&library.root, &mut library.conn, &choice)
    })
    .await
}

#[tauri::command]
pub fn skip_imported_name(state: State<'_, AppState>, id: Uuid) -> CommandResult<()> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(imported::skip_name(library.conn(), id)?)
}

#[tauri::command]
pub fn import_faces(state: State<'_, AppState>, batch_id: Uuid) -> CommandResult<ImportFaces> {
    let inner = state.lock();
    let library = inner.library()?;
    let faces = intake::batch_faces(library.conn(), batch_id)?;
    Ok(ImportFaces {
        thumbnails_dir: library.thumbnails_dir().display().to_string(),
        faces: faces.suggested,
        confirmed: faces.confirmed,
    })
}
