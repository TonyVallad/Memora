//! Import review: confirm albums and events, then tag people. No business logic here.

use memora_core::catalog::PictureThumb;
use memora_core::import_plan::{
    self, ImportAlbumBoard, ImportDateBoard, PlanAlbumEdit, PlanDateEdit,
};
use memora_core::imported::{self, ImportedNameView, NameChoice};
use memora_core::intake::{self, AssignRequest, ImportBatchSummary, ImportReview};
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
    untagged: Vec<Vec<FaceView>>,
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
pub fn import_album_board(
    state: State<'_, AppState>,
    batch_id: Uuid,
) -> CommandResult<ImportAlbumBoard> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(import_plan::album_board(library.conn(), batch_id)?)
}

#[tauri::command]
pub fn move_import_pictures(
    state: State<'_, AppState>,
    batch_id: Uuid,
    picture_ids: Vec<Uuid>,
    plan_album_id: Option<Uuid>,
) -> CommandResult<()> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(import_plan::move_pictures(
        library.conn(),
        batch_id,
        &picture_ids,
        plan_album_id,
    )?)
}

#[tauri::command]
pub fn create_import_album(
    state: State<'_, AppState>,
    batch_id: Uuid,
    name: String,
    parent_plan_id: Option<Uuid>,
    parent_album_id: Option<Uuid>,
    on_timeline: bool,
    picture_ids: Vec<Uuid>,
) -> CommandResult<Uuid> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(import_plan::create_album(
        library.conn(),
        batch_id,
        &name,
        parent_plan_id,
        parent_album_id,
        on_timeline,
        &picture_ids,
    )?)
}

#[tauri::command]
pub fn use_existing_import_album(
    state: State<'_, AppState>,
    batch_id: Uuid,
    album_id: Uuid,
    picture_ids: Vec<Uuid>,
) -> CommandResult<Uuid> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(import_plan::use_existing_album(
        library.conn(),
        batch_id,
        album_id,
        &picture_ids,
    )?)
}

#[tauri::command]
pub fn set_import_destination(
    state: State<'_, AppState>,
    batch_id: Uuid,
    plan_album_id: Uuid,
    album_id: Option<Uuid>,
    merge: bool,
) -> CommandResult<()> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(import_plan::set_destination(
        library.conn(),
        batch_id,
        plan_album_id,
        album_id,
        merge,
    )?)
}

#[tauri::command]
pub fn update_import_album(
    state: State<'_, AppState>,
    batch_id: Uuid,
    edit: PlanAlbumEdit,
) -> CommandResult<()> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(import_plan::update_album(library.conn(), batch_id, &edit)?)
}

#[tauri::command]
pub fn import_date_board(
    state: State<'_, AppState>,
    batch_id: Uuid,
) -> CommandResult<ImportDateBoard> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(import_plan::date_board(library.conn(), batch_id)?)
}

#[tauri::command]
pub fn set_import_album_dates(
    state: State<'_, AppState>,
    batch_id: Uuid,
    edit: PlanDateEdit,
) -> CommandResult<()> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(import_plan::set_dates(library.conn(), batch_id, &edit)?)
}

#[tauri::command]
pub async fn apply_import_plan(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    batch_id: Uuid,
) -> CommandResult<()> {
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |library| {
        import_plan::apply(&library.root, &mut library.conn, batch_id)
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
pub fn list_import_batches(state: State<'_, AppState>) -> CommandResult<Vec<ImportBatchSummary>> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(intake::list_batches(library.conn())?)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportBatchPictures {
    thumbnails_dir: String,
    pictures: Vec<PictureThumb>,
}

#[tauri::command]
pub async fn import_batch_pictures(
    state: State<'_, AppState>,
    batch_id: Uuid,
) -> CommandResult<ImportBatchPictures> {
    let access = state.lock().library_access()?;
    let thumbnails_dir = access.thumbnails_dir.display().to_string();
    let pictures = run_blocking(access, move |access| {
        memora_core::db::retry_busy(|| intake::batch_pictures(&access.conn, batch_id))
    })
    .await?;
    Ok(ImportBatchPictures {
        thumbnails_dir,
        pictures,
    })
}

#[tauri::command]
pub async fn delete_import_batch(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    batch_id: Uuid,
) -> CommandResult<u32> {
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |library| {
        intake::delete_batch(
            &library.root,
            &library.thumbnails_dir,
            &mut library.conn,
            batch_id,
        )
    })
    .await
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
pub async fn import_faces(
    state: State<'_, AppState>,
    batch_id: Uuid,
) -> CommandResult<ImportFaces> {
    let access = state.lock().library_access()?;
    let thumbnails_dir = access.thumbnails_dir.display().to_string();
    let faces = run_blocking(access, move |access| {
        memora_core::db::retry_busy(|| intake::batch_faces(&access.conn, batch_id))
    })
    .await?;
    Ok(ImportFaces {
        thumbnails_dir,
        faces: faces.suggested,
        untagged: faces.untagged,
        confirmed: faces.confirmed,
    })
}
