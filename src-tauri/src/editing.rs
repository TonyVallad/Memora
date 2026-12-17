//! Picture details, metadata editing and library settings.
//!
//! Edits write picture files, which can be slow, so they run on a blocking thread with their
//! own database connection.

use memora_core::catalog::{self, PictureDetails};
use memora_core::editing::{self, BulkEditSummary, EventChange, EventEditResult, MetadataPatch};
use memora_core::rescan::{self, LibraryChanges};
use memora_core::settings::{self, MetadataWriting};
use tauri::State;
use uuid::Uuid;

use crate::error::{CommandError, CommandResult};
use crate::import_job::ImportJobs;
use crate::rescan_job::{RescanJobs, ensure_idle};
use crate::state::{AppState, LibraryAccess};

#[tauri::command]
pub fn get_picture_details(state: State<'_, AppState>, id: Uuid) -> CommandResult<PictureDetails> {
    let inner = state.lock();
    Ok(catalog::picture_details(inner.library()?.conn(), id)?)
}

#[tauri::command]
pub async fn edit_picture(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    id: Uuid,
    patch: MetadataPatch,
) -> CommandResult<PictureDetails> {
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |a| {
        editing::edit_picture(&a.root, &mut a.conn, id, &patch)
    })
    .await
}

#[tauri::command]
pub async fn edit_event_pictures(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    event_id: Uuid,
    patch: MetadataPatch,
) -> CommandResult<BulkEditSummary> {
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |a| {
        editing::edit_event_pictures(&a.root, &mut a.conn, event_id, &patch)
    })
    .await
}

#[tauri::command]
pub async fn edit_event(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    event_id: Uuid,
    change: EventChange,
) -> CommandResult<EventEditResult> {
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |a| {
        editing::edit_event(&a.root, &mut a.conn, event_id, &change)
    })
    .await
}

#[tauri::command]
pub fn get_metadata_writing(state: State<'_, AppState>) -> CommandResult<MetadataWriting> {
    let inner = state.lock();
    Ok(settings::metadata_writing(inner.library()?.conn())?)
}

#[tauri::command]
pub fn set_metadata_writing(
    state: State<'_, AppState>,
    value: MetadataWriting,
) -> CommandResult<()> {
    let inner = state.lock();
    Ok(settings::set_metadata_writing(
        inner.library()?.conn(),
        value,
    )?)
}

/// Quick check (file sizes and dates only) for changes made outside Memora.
#[tauri::command]
pub async fn check_library_changes(state: State<'_, AppState>) -> CommandResult<LibraryChanges> {
    let access = state.lock().library_access()?;
    run_blocking(access, |a| rescan::check_library_changes(&a.root, &a.conn)).await
}

fn prepare(
    state: &AppState,
    imports: &ImportJobs,
    rescans: &RescanJobs,
) -> CommandResult<LibraryAccess> {
    ensure_idle(imports, rescans)?;
    state.lock().library_access()
}

async fn run_blocking<T: Send + 'static>(
    mut access: LibraryAccess,
    work: impl FnOnce(&mut LibraryAccess) -> memora_core::Result<T> + Send + 'static,
) -> CommandResult<T> {
    tauri::async_runtime::spawn_blocking(move || work(&mut access))
        .await
        .map_err(CommandError::internal)?
        .map_err(CommandError::from)
}
