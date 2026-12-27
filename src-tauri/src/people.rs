//! People, face tags and the review queue. Decisions are made in `memora-core`.

use memora_core::album_people::{self, PersonAlbumBoard};
use memora_core::align;
use memora_core::faces;
use memora_core::people::{
    self, Attention, CollectionFaces, FaceBox, FaceView, Person, PersonDraft, PersonSummary,
    PersonTogether, TagPickerPeople,
};
use memora_core::settings::{self, FaceSettings};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};
use uuid::Uuid;

use crate::error::{CommandError, CommandResult};
use crate::file_job::{self, FileJobs};
use crate::import_job::ImportJobs;
use crate::rescan_job::{RescanJobs, ensure_idle};
use crate::state::{AppState, LibraryAccess};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManualFace {
    version_id: Uuid,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NamedFaces {
    face_ids: Vec<Uuid>,
    person_id: Uuid,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct WithThumbs<T> {
    thumbnails_dir: String,
    items: T,
}

fn with_thumbs<T>(state: &crate::state::Inner, items: T) -> CommandResult<WithThumbs<T>> {
    let library = state.library()?;
    Ok(WithThumbs {
        thumbnails_dir: library.thumbnails_dir().display().to_string(),
        items,
    })
}

#[tauri::command]
pub async fn list_people(
    state: State<'_, AppState>,
) -> CommandResult<WithThumbs<Vec<PersonSummary>>> {
    let access = library_access(&state)?;
    let thumbnails_dir = access.thumbnails_dir.display().to_string();
    let people = run_blocking(access, |access| {
        memora_core::db::retry_busy(|| {
            memora_core::display_crops::ensure(&access.root, &access.conn)?;
            people::list_people(&access.conn)
        })
    })
    .await?;
    Ok(WithThumbs {
        thumbnails_dir,
        items: people,
    })
}

#[tauri::command]
pub async fn tag_picker_people(
    state: State<'_, AppState>,
    face_ids: Vec<Uuid>,
    album_id: Option<Uuid>,
    event_id: Option<Uuid>,
) -> CommandResult<WithThumbs<TagPickerPeople>> {
    let access = library_access(&state)?;
    let thumbnails_dir = access.thumbnails_dir.display().to_string();
    let people = run_blocking(access, move |access| {
        memora_core::db::retry_busy(|| {
            people::tag_picker_people(&access.conn, &face_ids, album_id, event_id)
        })
    })
    .await?;
    Ok(WithThumbs {
        thumbnails_dir,
        items: people,
    })
}

#[tauri::command]
pub async fn search_people(
    state: State<'_, AppState>,
    query: String,
) -> CommandResult<WithThumbs<Vec<PersonSummary>>> {
    let access = library_access(&state)?;
    let thumbnails_dir = access.thumbnails_dir.display().to_string();
    let people = run_blocking(access, move |access| {
        memora_core::db::retry_busy(|| people::search_people(&access.conn, &query))
    })
    .await?;
    Ok(WithThumbs {
        thumbnails_dir,
        items: people,
    })
}

#[tauri::command]
pub fn preferred_tag_people(
    state: State<'_, AppState>,
    picture_id: Uuid,
) -> CommandResult<Vec<Uuid>> {
    let inner = state.lock();
    Ok(people::preferred_tag_people(
        inner.library()?.conn(),
        picture_id,
    )?)
}

#[tauri::command]
pub fn get_person(state: State<'_, AppState>, id: Uuid) -> CommandResult<Person> {
    let inner = state.lock();
    Ok(people::get_person(inner.library()?.conn(), id)?)
}

#[tauri::command]
pub async fn save_person(
    app: AppHandle,
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    writes: State<'_, FileJobs>,
    id: Option<Uuid>,
    draft: PersonDraft,
) -> CommandResult<Person> {
    let access = prepare(&state, &imports, &rescans)?;
    let writes = writes.inner().clone();
    run_blocking(access, move |a| {
        file_job::run(&app, &writes, "people", || {
            people::save_person(&a.root, &mut a.conn, id, draft)
        })
    })
    .await
}

#[tauri::command]
pub async fn delete_person(
    app: AppHandle,
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    writes: State<'_, FileJobs>,
    id: Uuid,
) -> CommandResult<()> {
    let access = prepare(&state, &imports, &rescans)?;
    let writes = writes.inner().clone();
    run_blocking(access, move |a| {
        file_job::run(&app, &writes, "people", || {
            people::delete_person(&a.root, &mut a.conn, id)
        })
    })
    .await
}

#[tauri::command]
pub fn set_profile_face(
    state: State<'_, AppState>,
    person_id: Uuid,
    face_id: Option<Uuid>,
) -> CommandResult<()> {
    let inner = state.lock();
    Ok(people::set_profile_face(
        inner.library()?.conn(),
        person_id,
        face_id,
    )?)
}

#[tauri::command]
pub fn get_me(state: State<'_, AppState>, profile_id: Uuid) -> CommandResult<Option<Uuid>> {
    let inner = state.lock();
    Ok(people::me_person(inner.library()?.conn(), profile_id)?)
}

#[tauri::command]
pub fn get_me_summary(
    state: State<'_, AppState>,
    profile_id: Uuid,
) -> CommandResult<Option<PersonSummary>> {
    let inner = state.lock();
    Ok(people::me_summary(inner.library()?.conn(), profile_id)?)
}

#[tauri::command]
pub fn set_me(
    state: State<'_, AppState>,
    profile_id: Uuid,
    person_id: Option<Uuid>,
) -> CommandResult<()> {
    let inner = state.lock();
    Ok(people::set_me(
        inner.library()?.conn(),
        profile_id,
        person_id,
    )?)
}

#[tauri::command]
pub fn untagged_faces(
    state: State<'_, AppState>,
    event_id: Option<Uuid>,
    album_id: Option<Uuid>,
) -> CommandResult<Vec<FaceView>> {
    let inner = state.lock();
    Ok(people::untagged_faces(
        inner.library()?.conn(),
        event_id,
        album_id,
    )?)
}

#[tauri::command]
pub async fn collection_faces(
    state: State<'_, AppState>,
    event_id: Option<Uuid>,
    album_id: Option<Uuid>,
) -> CommandResult<CollectionFaces> {
    let access = library_access(&state)?;
    run_blocking(access, move |access| {
        memora_core::db::retry_busy(|| people::collection_faces(&access.conn, event_id, album_id))
    })
    .await
}

#[tauri::command]
pub async fn picture_faces(
    state: State<'_, AppState>,
    picture_id: Uuid,
) -> CommandResult<Vec<FaceView>> {
    let access = library_access(&state)?;
    run_blocking(access, move |access| {
        memora_core::db::retry_busy(|| people::faces_for_picture(&access.conn, picture_id))
    })
    .await
}

#[tauri::command]
pub fn people_together(
    state: State<'_, AppState>,
    person_id: Uuid,
) -> CommandResult<WithThumbs<Vec<PersonTogether>>> {
    let inner = state.lock();
    let people = people::people_together(inner.library()?.conn(), person_id)?;
    with_thumbs(&inner, people)
}

#[tauri::command]
pub fn person_pictures(
    state: State<'_, AppState>,
    person_id: Uuid,
) -> CommandResult<WithThumbs<Vec<FaceBox>>> {
    let inner = state.lock();
    let pictures = people::pictures_of_person(inner.library()?.conn(), person_id)?;
    with_thumbs(&inner, pictures)
}

#[tauri::command]
pub fn person_albums(
    state: State<'_, AppState>,
    person_id: Uuid,
) -> CommandResult<WithThumbs<PersonAlbumBoard>> {
    let inner = state.lock();
    let library = inner.library()?;
    memora_core::display_crops::ensure(library.root(), library.conn())?;
    let board = album_people::person_albums(library.conn(), person_id)?;
    with_thumbs(&inner, board)
}

#[tauri::command]
pub async fn confirm_face(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    face_id: Uuid,
    person_id: Uuid,
) -> CommandResult<FaceView> {
    let access = prepare_faces(&state, &imports, &rescans)?;
    run_blocking(access, move |a| {
        people::confirm_face(&a.root, &a.conn, face_id, person_id)
    })
    .await
}

#[tauri::command]
pub async fn confirm_faces(
    app: AppHandle,
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    writes: State<'_, FileJobs>,
    request: NamedFaces,
) -> CommandResult<()> {
    let access = prepare_faces(&state, &imports, &rescans)?;
    let writes = writes.inner().clone();
    run_blocking(access, move |a| {
        file_job::run(&app, &writes, "people", || {
            people::confirm_faces(&a.root, &a.conn, &request.face_ids, request.person_id)
        })
    })
    .await
}

#[tauri::command]
pub async fn reject_face(state: State<'_, AppState>, face_id: Uuid) -> CommandResult<FaceView> {
    let access = library_access(&state)?;
    run_blocking(access, move |access| {
        people::reject_suggestion(&access.conn, face_id)
    })
    .await
}

#[tauri::command]
pub async fn reject_faces(state: State<'_, AppState>, face_ids: Vec<Uuid>) -> CommandResult<()> {
    let access = library_access(&state)?;
    run_blocking(access, move |access| {
        people::reject_faces(&access.conn, &face_ids)
    })
    .await
}

#[tauri::command]
pub async fn reject_faces_as(
    state: State<'_, AppState>,
    face_ids: Vec<Uuid>,
    person_id: Uuid,
) -> CommandResult<()> {
    let access = library_access(&state)?;
    run_blocking(access, move |access| {
        people::reject_faces_as(&access.conn, &face_ids, person_id)
    })
    .await
}

#[tauri::command]
pub async fn clear_face(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    face_id: Uuid,
) -> CommandResult<FaceView> {
    let access = prepare_faces(&state, &imports, &rescans)?;
    run_blocking(access, move |a| {
        people::clear_face(&a.root, &a.conn, face_id)
    })
    .await
}

#[tauri::command]
pub async fn remove_face(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    face_id: Uuid,
) -> CommandResult<()> {
    let access = prepare_faces(&state, &imports, &rescans)?;
    run_blocking(access, move |a| {
        people::remove_face(&a.root, &a.conn, face_id)
    })
    .await
}

#[tauri::command]
pub async fn add_manual_face(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    request: ManualFace,
) -> CommandResult<FaceView> {
    let access = prepare_faces(&state, &imports, &rescans)?;
    run_blocking(access, move |a| {
        people::add_manual_face(
            &a.root,
            &a.conn,
            request.version_id,
            request.x,
            request.y,
            request.width,
            request.height,
        )
    })
    .await
}

#[tauri::command]
pub async fn name_faces(
    app: AppHandle,
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    writes: State<'_, FileJobs>,
    request: NamedFaces,
) -> CommandResult<()> {
    let access = prepare_faces(&state, &imports, &rescans)?;
    let writes = writes.inner().clone();
    run_blocking(access, move |a| {
        file_job::run(&app, &writes, "people", || {
            people::name_faces(&a.root, &a.conn, &request.face_ids, request.person_id)
        })
    })
    .await
}

#[tauri::command]
pub async fn review_faces(state: State<'_, AppState>) -> CommandResult<WithThumbs<Vec<FaceView>>> {
    let access = library_access(&state)?;
    let thumbnails_dir = access.thumbnails_dir.display().to_string();
    let faces = run_blocking(access, |access| {
        memora_core::db::retry_busy(|| people::review(&access.conn))
    })
    .await?;
    Ok(WithThumbs {
        thumbnails_dir,
        items: faces,
    })
}

#[tauri::command]
pub fn alone_faces(state: State<'_, AppState>) -> CommandResult<WithThumbs<Vec<FaceView>>> {
    let inner = state.lock();
    let faces = people::alone_faces(inner.library()?.conn())?;
    with_thumbs(&inner, faces)
}

#[tauri::command]
pub fn face_clusters(state: State<'_, AppState>) -> CommandResult<WithThumbs<Vec<Vec<FaceBox>>>> {
    let inner = state.lock();
    let groups = people::unknown_groups(inner.library()?.conn())?;
    with_thumbs(&inner, groups)
}

#[tauri::command]
pub fn unscanned_faces(state: State<'_, AppState>) -> CommandResult<u32> {
    let inner = state.lock();
    Ok(people::unscanned_count(inner.library()?.conn())?)
}

#[tauri::command]
pub fn face_attention(state: State<'_, AppState>) -> CommandResult<Attention> {
    let inner = state.lock();
    Ok(people::attention(inner.library()?.conn())?)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlignmentUpdate {
    version_id: Uuid,
    x: f64,
    y: f64,
    scale: f64,
}

#[tauri::command]
pub async fn align_picture(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    picture_id: Uuid,
    force: bool,
) -> CommandResult<()> {
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |a| {
        align::align_picture(&a.root, &a.conn, picture_id, force)
    })
    .await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlignmentPointUpdate {
    version_id: Uuid,
    index: u8,
    x: f64,
    y: f64,
}

#[tauri::command]
pub fn set_alignment_point(
    state: State<'_, AppState>,
    update: AlignmentPointUpdate,
) -> CommandResult<()> {
    let inner = state.lock();
    Ok(align::set_alignment_point(
        inner.library()?.conn(),
        update.version_id,
        update.index,
        update.x,
        update.y,
    )?)
}

#[tauri::command]
pub fn set_version_alignment(
    state: State<'_, AppState>,
    update: AlignmentUpdate,
) -> CommandResult<()> {
    let inner = state.lock();
    Ok(align::set_alignment(
        inner.library()?.conn(),
        update.version_id,
        update.x,
        update.y,
        update.scale,
    )?)
}

#[tauri::command]
pub async fn rescan_picture_faces(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    picture_id: Uuid,
) -> CommandResult<u32> {
    if crate::face_job::is_face_scan_running() {
        return Err(CommandError::FaceScanRunning);
    }
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |a| {
        faces::rescan_picture(&a.root, &a.conn, picture_id)
    })
    .await
}

#[tauri::command]
pub fn get_face_settings(state: State<'_, AppState>) -> CommandResult<FaceSettings> {
    let inner = state.lock();
    Ok(settings::face_settings(inner.library()?.conn())?)
}

#[tauri::command]
pub fn set_face_settings(state: State<'_, AppState>, value: FaceSettings) -> CommandResult<()> {
    let inner = state.lock();
    let library = inner.library()?;
    settings::set_face_settings(library.conn(), value)?;
    memora_core::display_crops::ensure(library.root(), library.conn())?;
    Ok(())
}

fn library_access(state: &AppState) -> CommandResult<LibraryAccess> {
    state.lock().library_access()
}

fn prepare(
    state: &AppState,
    imports: &ImportJobs,
    rescans: &RescanJobs,
) -> CommandResult<LibraryAccess> {
    ensure_idle(imports, rescans)?;
    state.lock().library_access()
}

/// Tagging and removing a face stay available while a face scan or a match is running.
fn prepare_faces(
    state: &AppState,
    imports: &ImportJobs,
    rescans: &RescanJobs,
) -> CommandResult<LibraryAccess> {
    if imports.is_running() {
        return Err(CommandError::ImportRunning);
    }
    if rescans.is_running() {
        return Err(CommandError::RescanRunning);
    }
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
