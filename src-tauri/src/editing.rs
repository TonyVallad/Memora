//! Picture details, metadata editing and library settings.
//!
//! Edits write picture files, which can be slow, so they run on a blocking thread with their
//! own database connection.

use std::path::Path;

use memora_core::catalog::{self, NearDuplicate, PictureDetails};
use memora_core::editing::{self, BulkEditSummary, EventChange, EventEditResult, MetadataPatch};
use memora_core::rescan::{self, LibraryChanges};
use memora_core::settings::{self, MetadataWriting};
use memora_core::versions::{self, VersionFile, VersionKind};
use tauri::{AppHandle, State};
use uuid::Uuid;

use crate::error::{CommandError, CommandResult};
use crate::file_job::{self, FileJobs};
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
    app: AppHandle,
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    writes: State<'_, FileJobs>,
    id: Uuid,
    patch: MetadataPatch,
) -> CommandResult<PictureDetails> {
    let access = prepare(&state, &imports, &rescans)?;
    let writes = writes.inner().clone();
    run_blocking(access, move |a| {
        file_job::run(&app, &writes, "metadata", || {
            editing::edit_picture(&a.root, &mut a.conn, id, &patch)
        })
    })
    .await
}

#[tauri::command]
pub async fn edit_event_pictures(
    app: AppHandle,
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    writes: State<'_, FileJobs>,
    event_id: Uuid,
    patch: MetadataPatch,
) -> CommandResult<BulkEditSummary> {
    let access = prepare(&state, &imports, &rescans)?;
    let writes = writes.inner().clone();
    run_blocking(access, move |a| {
        file_job::run(&app, &writes, "metadata", || {
            editing::edit_event_pictures(&a.root, &mut a.conn, event_id, &patch)
        })
    })
    .await
}

#[tauri::command]
pub async fn edit_pictures_date(
    app: AppHandle,
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    writes: State<'_, FileJobs>,
    edit: editing::BulkDateEdit,
) -> CommandResult<BulkEditSummary> {
    let access = prepare(&state, &imports, &rescans)?;
    let writes = writes.inner().clone();
    run_blocking(access, move |a| {
        file_job::run(&app, &writes, "metadata", || {
            editing::edit_pictures_date(&a.root, &mut a.conn, &edit)
        })
    })
    .await
}

#[tauri::command]
pub async fn edit_event(
    app: AppHandle,
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    writes: State<'_, FileJobs>,
    event_id: Uuid,
    change: EventChange,
) -> CommandResult<EventEditResult> {
    let access = prepare(&state, &imports, &rescans)?;
    let writes = writes.inner().clone();
    run_blocking(access, move |a| {
        file_job::run(&app, &writes, "metadata", || {
            editing::edit_event(&a.root, &mut a.conn, event_id, &change)
        })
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

#[tauri::command]
pub fn get_video_library(state: State<'_, AppState>) -> CommandResult<Option<String>> {
    let inner = state.lock();
    Ok(settings::video_library(inner.library()?.conn())?.map(|path| path.display().to_string()))
}

#[tauri::command]
pub fn set_video_library(state: State<'_, AppState>, path: String) -> CommandResult<String> {
    let inner = state.lock();
    let library = inner.library()?;
    let saved = settings::choose_video_library(library.conn(), library.root(), Path::new(&path))?;
    Ok(saved.display().to_string())
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NewVersionRequest {
    picture_id: Uuid,
    source: String,
    kind: VersionKind,
    tool: Option<String>,
    notes: Option<String>,
    make_primary: bool,
}

#[tauri::command]
pub async fn add_version(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    request: NewVersionRequest,
) -> CommandResult<memora_core::catalog::VersionInfo> {
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |a| {
        let path = std::path::PathBuf::from(&request.source);
        versions::add_version(
            &a.root,
            &a.thumbnails_dir,
            &mut a.conn,
            request.picture_id,
            VersionFile {
                source: &path,
                kind: request.kind,
                tool: request.tool.as_deref(),
                notes: request.notes.as_deref(),
                make_primary: request.make_primary,
            },
        )
    })
    .await
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LinkVersionRequest {
    picture_id: Uuid,
    other_id: Uuid,
    kind: VersionKind,
    name: Option<String>,
    make_primary: bool,
}

#[tauri::command]
pub async fn link_near_duplicate(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    request: LinkVersionRequest,
) -> CommandResult<memora_core::catalog::VersionInfo> {
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |a| {
        versions::link_as_version(
            &a.root,
            &a.thumbnails_dir,
            &mut a.conn,
            request.picture_id,
            request.other_id,
            versions::VersionPlacement {
                kind: request.kind,
                name: request.name.as_deref(),
                make_primary: request.make_primary,
            },
        )
    })
    .await
}

#[tauri::command]
pub async fn set_primary_version(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    version_id: Uuid,
) -> CommandResult<()> {
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |a| {
        versions::set_primary(&a.root, &a.thumbnails_dir, &mut a.conn, version_id)
    })
    .await
}

#[tauri::command]
pub async fn remove_version(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    version_id: Uuid,
) -> CommandResult<()> {
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |a| {
        versions::remove_version(&a.root, &a.thumbnails_dir, &mut a.conn, version_id)
    })
    .await
}

#[tauri::command]
pub async fn unlink_version(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    version_id: Uuid,
) -> CommandResult<Uuid> {
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |a| {
        versions::unlink_version(&a.root, &a.thumbnails_dir, &mut a.conn, version_id)
    })
    .await
}

#[tauri::command]
pub async fn set_version_suffix(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    version_id: Uuid,
    name: Option<String>,
) -> CommandResult<memora_core::catalog::VersionInfo> {
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |a| {
        versions::set_version_suffix(&a.root, &mut a.conn, version_id, name.as_deref())
    })
    .await
}

#[tauri::command]
pub async fn rotate_version(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    version_id: Uuid,
    direction: versions::RotateDirection,
) -> CommandResult<memora_core::catalog::VersionInfo> {
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |a| {
        versions::rotate_version(
            &a.root,
            &a.thumbnails_dir,
            &mut a.conn,
            version_id,
            direction,
        )
    })
    .await
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NearDuplicateView {
    thumbnails_dir: String,
    items: Vec<NearDuplicate>,
}

#[tauri::command]
pub fn near_duplicates(state: State<'_, AppState>) -> CommandResult<NearDuplicateView> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(NearDuplicateView {
        thumbnails_dir: library.thumbnails_dir().display().to_string(),
        items: catalog::near_duplicates(library.conn())?,
    })
}

#[tauri::command]
pub fn dismiss_near_duplicate(
    state: State<'_, AppState>,
    picture_id: Uuid,
    other_id: Uuid,
) -> CommandResult<()> {
    let inner = state.lock();
    Ok(catalog::dismiss_near_duplicate(
        inner.library()?.conn(),
        picture_id,
        other_id,
    )?)
}

#[tauri::command]
pub fn dismiss_all_near_duplicates(state: State<'_, AppState>) -> CommandResult<u32> {
    let inner = state.lock();
    Ok(catalog::dismiss_all_near_duplicates(
        inner.library()?.conn(),
    )?)
}

#[tauri::command]
pub fn dismiss_near_duplicates_among(
    state: State<'_, AppState>,
    picture_ids: Vec<Uuid>,
) -> CommandResult<u32> {
    let inner = state.lock();
    Ok(catalog::dismiss_near_duplicates_among(
        inner.library()?.conn(),
        &picture_ids,
    )?)
}

/// Quick check (file sizes and dates only) for changes made outside Memora.
#[tauri::command]
pub async fn check_library_changes(state: State<'_, AppState>) -> CommandResult<LibraryChanges> {
    let access = state.lock().library_access()?;
    run_blocking(access, |a| {
        let video_root = memora_core::settings::video_library(&a.conn)?;
        rescan::check_library_changes(&a.root, video_root.as_deref(), &a.conn)
    })
    .await
}

pub(crate) fn prepare(
    state: &AppState,
    imports: &ImportJobs,
    rescans: &RescanJobs,
) -> CommandResult<LibraryAccess> {
    ensure_idle(imports, rescans)?;
    state.lock().library_access()
}

pub(crate) async fn run_blocking<T: Send + 'static>(
    mut access: LibraryAccess,
    work: impl FnOnce(&mut LibraryAccess) -> memora_core::Result<T> + Send + 'static,
) -> CommandResult<T> {
    tauri::async_runtime::spawn_blocking(move || work(&mut access))
        .await
        .map_err(CommandError::internal)?
        .map_err(CommandError::from)
}
