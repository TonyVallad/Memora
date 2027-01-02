//! Albums, people groups, search, and deleting library pictures.

use memora_core::dates::PartialDate;
use memora_core::editing::{self, BulkEditSummary};
use memora_core::geo::{self, PlaceRequest};
use memora_core::organize::{
    self, AlbumDetails, AlbumSummary, DeletePreview, KeywordCount, PeopleGroup, PictureAlbum,
};
use memora_core::search::{self, HomeBoard, PictureQuery, SearchHit, Suggestion};
use memora_core::timeline::{self, TimelineBoard, TimelinePlace};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};
use uuid::Uuid;

use crate::editing::{prepare, run_blocking};
use crate::error::CommandResult;
use crate::file_job::{self, FileJobs};
use crate::import_job::ImportJobs;
use crate::rescan_job::RescanJobs;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupDraft {
    pub name: String,
    pub note: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum DeleteTarget {
    Pictures { ids: Vec<Uuid> },
    Album { id: Uuid },
    Event { id: Uuid },
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchView {
    thumbnails_dir: String,
    hits: Vec<SearchHit>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EventAssignments {
    people: Vec<Uuid>,
    groups: Vec<Uuid>,
}

#[tauri::command]
pub fn list_groups(state: State<'_, AppState>) -> CommandResult<Vec<PeopleGroup>> {
    let inner = state.lock();
    Ok(organize::list_groups(inner.library()?.conn())?)
}

#[tauri::command]
pub fn create_group(state: State<'_, AppState>, draft: GroupDraft) -> CommandResult<PeopleGroup> {
    let inner = state.lock();
    Ok(organize::create_group(
        inner.library()?.conn(),
        &draft.name,
        draft.note.as_deref(),
    )?)
}

#[tauri::command]
pub fn update_group(
    state: State<'_, AppState>,
    id: Uuid,
    draft: GroupDraft,
) -> CommandResult<PeopleGroup> {
    let inner = state.lock();
    Ok(organize::update_group(
        inner.library()?.conn(),
        id,
        &draft.name,
        draft.note.as_deref(),
    )?)
}

#[tauri::command]
pub fn set_group_members(
    state: State<'_, AppState>,
    id: Uuid,
    members: Vec<Uuid>,
) -> CommandResult<PeopleGroup> {
    let inner = state.lock();
    Ok(organize::set_group_members(
        inner.library()?.conn(),
        id,
        &members,
    )?)
}

#[tauri::command]
pub fn delete_group(state: State<'_, AppState>, id: Uuid) -> CommandResult<()> {
    let inner = state.lock();
    Ok(organize::delete_group(inner.library()?.conn(), id)?)
}

#[tauri::command]
pub fn event_assignments(state: State<'_, AppState>, id: Uuid) -> CommandResult<EventAssignments> {
    let inner = state.lock();
    let conn = inner.library()?.conn();
    Ok(EventAssignments {
        people: organize::event_people(conn, id)?,
        groups: organize::event_groups(conn, id)?,
    })
}

#[tauri::command]
pub fn set_event_people(
    state: State<'_, AppState>,
    id: Uuid,
    people: Vec<Uuid>,
) -> CommandResult<()> {
    let inner = state.lock();
    Ok(organize::set_event_people(
        inner.library()?.conn(),
        id,
        &people,
    )?)
}

#[tauri::command]
pub fn set_event_groups(
    state: State<'_, AppState>,
    id: Uuid,
    groups: Vec<Uuid>,
) -> CommandResult<()> {
    let inner = state.lock();
    Ok(organize::set_event_groups(
        inner.library()?.conn(),
        id,
        &groups,
    )?)
}

#[tauri::command]
pub fn set_event_end(
    state: State<'_, AppState>,
    id: Uuid,
    end: Option<PartialDate>,
) -> CommandResult<()> {
    let inner = state.lock();
    Ok(memora_core::catalog::set_event_end(
        inner.library()?.conn(),
        id,
        end,
    )?)
}

#[tauri::command]
pub fn list_albums(state: State<'_, AppState>) -> CommandResult<Vec<AlbumSummary>> {
    let inner = state.lock();
    let library = inner.library()?;
    memora_core::display_crops::ensure(library.root(), library.conn())?;
    Ok(organize::list_albums(library.conn())?)
}

#[tauri::command]
pub fn get_album(state: State<'_, AppState>, id: Uuid) -> CommandResult<AlbumDetails> {
    let inner = state.lock();
    let library = inner.library()?;
    memora_core::display_crops::ensure(library.root(), library.conn())?;
    Ok(organize::album(library.conn(), id)?)
}

#[tauri::command]
pub fn picture_albums(
    state: State<'_, AppState>,
    picture_id: Uuid,
) -> CommandResult<Vec<PictureAlbum>> {
    let inner = state.lock();
    Ok(organize::picture_albums(
        inner.library()?.conn(),
        picture_id,
    )?)
}

#[tauri::command]
pub fn create_album(state: State<'_, AppState>, name: String) -> CommandResult<AlbumDetails> {
    let inner = state.lock();
    Ok(organize::create_album(inner.library()?.conn(), &name)?)
}

#[tauri::command]
pub fn create_child_album(
    state: State<'_, AppState>,
    name: String,
    parent_id: Option<Uuid>,
) -> CommandResult<AlbumDetails> {
    let inner = state.lock();
    Ok(organize::create_child_album(
        inner.library()?.conn(),
        &name,
        parent_id,
    )?)
}

#[tauri::command]
pub fn set_album_parent(
    state: State<'_, AppState>,
    id: Uuid,
    parent_id: Option<Uuid>,
) -> CommandResult<AlbumDetails> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(organize::set_album_parent(
        library.root(),
        library.conn(),
        id,
        parent_id,
    )?)
}

#[tauri::command]
pub fn set_album_on_timeline(
    state: State<'_, AppState>,
    id: Uuid,
    on_timeline: bool,
) -> CommandResult<AlbumDetails> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(organize::set_album_on_timeline(
        library.root(),
        library.conn(),
        id,
        on_timeline,
    )?)
}

#[tauri::command]
pub fn set_album_dates(
    state: State<'_, AppState>,
    id: Uuid,
    mode: String,
    start: Option<memora_core::dates::PartialDate>,
    end: Option<memora_core::dates::PartialDate>,
) -> CommandResult<AlbumDetails> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(organize::set_album_dates(
        library.root(),
        library.conn(),
        id,
        &mode,
        start,
        end,
    )?)
}

#[tauri::command]
pub fn rename_album(
    state: State<'_, AppState>,
    id: Uuid,
    name: String,
) -> CommandResult<AlbumDetails> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(organize::rename_album(
        library.root(),
        library.conn(),
        id,
        &name,
    )?)
}

#[tauri::command]
pub fn set_album_link(
    state: State<'_, AppState>,
    id: Uuid,
    event_id: Option<Uuid>,
) -> CommandResult<AlbumDetails> {
    let inner = state.lock();
    Ok(organize::set_album_link(
        inner.library()?.conn(),
        id,
        event_id,
    )?)
}

#[tauri::command]
pub fn set_album_pictures(
    state: State<'_, AppState>,
    id: Uuid,
    pictures: Vec<Uuid>,
) -> CommandResult<AlbumDetails> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(organize::set_album_pictures(
        library.root(),
        library.conn(),
        id,
        &pictures,
    )?)
}

#[tauri::command]
pub fn set_album_events(
    state: State<'_, AppState>,
    id: Uuid,
    events: Vec<Uuid>,
) -> CommandResult<AlbumDetails> {
    let inner = state.lock();
    Ok(organize::set_album_events(
        inner.library()?.conn(),
        id,
        &events,
    )?)
}

#[tauri::command]
pub fn add_album_pictures(
    state: State<'_, AppState>,
    id: Uuid,
    pictures: Vec<Uuid>,
) -> CommandResult<AlbumDetails> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(organize::add_album_pictures(
        library.root(),
        library.conn(),
        id,
        &pictures,
    )?)
}

#[tauri::command]
pub fn remove_album_pictures(
    state: State<'_, AppState>,
    id: Uuid,
    pictures: Vec<Uuid>,
) -> CommandResult<AlbumDetails> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(organize::remove_album_pictures(
        library.root(),
        library.conn(),
        id,
        &pictures,
    )?)
}

#[tauri::command]
pub fn set_album_description(
    state: State<'_, AppState>,
    id: Uuid,
    description: Option<String>,
) -> CommandResult<AlbumDetails> {
    let inner = state.lock();
    Ok(organize::set_album_description(
        inner.library()?.conn(),
        id,
        description.as_deref(),
    )?)
}

#[tauri::command]
pub fn set_album_cover(
    state: State<'_, AppState>,
    id: Uuid,
    picture_id: Option<Uuid>,
) -> CommandResult<AlbumDetails> {
    let inner = state.lock();
    let library = inner.library()?;
    let details = organize::set_album_cover(library.conn(), id, picture_id)?;
    memora_core::display_crops::ensure(library.root(), library.conn())?;
    Ok(details)
}

#[tauri::command]
pub fn set_event_description(
    state: State<'_, AppState>,
    id: Uuid,
    description: Option<String>,
) -> CommandResult<()> {
    let inner = state.lock();
    Ok(organize::set_event_description(
        inner.library()?.conn(),
        id,
        description.as_deref(),
    )?)
}

#[tauri::command]
pub fn set_event_cover(
    state: State<'_, AppState>,
    id: Uuid,
    picture_id: Option<Uuid>,
) -> CommandResult<()> {
    let inner = state.lock();
    Ok(organize::set_event_cover(
        inner.library()?.conn(),
        id,
        picture_id,
    )?)
}

#[tauri::command]
pub async fn move_pictures_to_event(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    pictures: Vec<Uuid>,
    event_id: Uuid,
) -> CommandResult<()> {
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |a| {
        memora_core::intake::move_to_event(&a.root, &mut a.conn, &pictures, event_id)
    })
    .await
}

#[tauri::command]
pub async fn release_pictures(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    pictures: Vec<Uuid>,
) -> CommandResult<()> {
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |a| {
        memora_core::intake::release_pictures(&a.root, &mut a.conn, &pictures)
    })
    .await
}

#[tauri::command]
pub fn place_album(
    state: State<'_, AppState>,
    request: PlaceRequest,
) -> CommandResult<AlbumDetails> {
    let inner = state.lock();
    Ok(geo::place_album(inner.library()?.conn(), &request)?)
}

#[tauri::command]
pub fn clear_album_location(state: State<'_, AppState>, id: Uuid) -> CommandResult<AlbumDetails> {
    let inner = state.lock();
    Ok(geo::clear_album_location(inner.library()?.conn(), id)?)
}

#[tauri::command]
pub fn preview_delete(
    state: State<'_, AppState>,
    target: DeleteTarget,
) -> CommandResult<DeletePreview> {
    let inner = state.lock();
    let conn = inner.library()?.conn();
    Ok(match target {
        DeleteTarget::Pictures { ids } => organize::preview_pictures(conn, &ids)?,
        DeleteTarget::Album { id } => organize::preview_album(conn, id)?,
        DeleteTarget::Event { id } => organize::preview_event(conn, id)?,
    })
}

#[tauri::command]
pub async fn delete_library_items(
    app: AppHandle,
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    writes: State<'_, FileJobs>,
    target: DeleteTarget,
    remove_pictures: bool,
) -> CommandResult<u32> {
    let access = prepare(&state, &imports, &rescans)?;
    let writes = writes.inner().clone();
    run_blocking(access, move |a| {
        file_job::run(&app, &writes, "metadata", || match target {
            DeleteTarget::Pictures { ids } => {
                organize::delete_pictures(&a.root, &a.thumbnails_dir, &mut a.conn, &ids)
            }
            DeleteTarget::Album { id } => {
                organize::delete_album(&a.root, &a.thumbnails_dir, &mut a.conn, id, remove_pictures)
            }
            DeleteTarget::Event { id } => {
                if remove_pictures {
                    organize::delete_event(&a.root, &a.thumbnails_dir, &mut a.conn, id)
                } else {
                    memora_core::intake::delete_event_keeping_pictures(&a.root, &mut a.conn, id)?;
                    Ok(0)
                }
            }
        })
    })
    .await
}

#[tauri::command]
pub fn list_keywords(state: State<'_, AppState>) -> CommandResult<Vec<KeywordCount>> {
    let inner = state.lock();
    Ok(organize::keywords(inner.library()?.conn())?)
}

#[tauri::command]
pub async fn rename_keyword(
    app: AppHandle,
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    writes: State<'_, FileJobs>,
    from: String,
    to: String,
) -> CommandResult<BulkEditSummary> {
    let access = prepare(&state, &imports, &rescans)?;
    let writes = writes.inner().clone();
    run_blocking(access, move |a| {
        file_job::run(&app, &writes, "metadata", || {
            editing::rename_keyword(&a.root, &mut a.conn, &from, &to)
        })
    })
    .await
}

#[tauri::command]
pub async fn remove_keyword(
    app: AppHandle,
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    writes: State<'_, FileJobs>,
    keyword: String,
) -> CommandResult<BulkEditSummary> {
    let access = prepare(&state, &imports, &rescans)?;
    let writes = writes.inner().clone();
    run_blocking(access, move |a| {
        file_job::run(&app, &writes, "metadata", || {
            editing::remove_keyword(&a.root, &mut a.conn, &keyword)
        })
    })
    .await
}

#[tauri::command]
pub fn timeline_board(
    state: State<'_, AppState>,
    picture_ids: Vec<Uuid>,
    place: TimelinePlace,
    album_id: Option<Uuid>,
    event_id: Option<Uuid>,
    person_id: Option<Uuid>,
    today: PartialDate,
) -> CommandResult<TimelineBoard> {
    let inner = state.lock();
    let library = inner.library()?;
    memora_core::display_crops::ensure(library.root(), library.conn())?;
    Ok(timeline::board(
        library.conn(),
        &timeline::TimelineQuery {
            picture_ids,
            place,
            album_id,
            event_id,
            person_id,
            today,
        },
    )?)
}

#[tauri::command]
pub fn search_pictures(
    state: State<'_, AppState>,
    query: PictureQuery,
) -> CommandResult<SearchView> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(SearchView {
        thumbnails_dir: library.thumbnails_dir().display().to_string(),
        hits: search::search(library.conn(), &query)?,
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SearchSuggestions {
    thumbnails_dir: String,
    items: Vec<Suggestion>,
}

#[tauri::command]
pub fn suggest_search(
    state: State<'_, AppState>,
    text: String,
) -> CommandResult<SearchSuggestions> {
    let inner = state.lock();
    let library = inner.library()?;
    memora_core::display_crops::ensure(library.root(), library.conn())?;
    Ok(SearchSuggestions {
        thumbnails_dir: library.thumbnails_dir().display().to_string(),
        items: search::suggest(library.conn(), &text)?,
    })
}

#[tauri::command]
pub fn home_board(state: State<'_, AppState>) -> CommandResult<HomeBoard> {
    let inner = state.lock();
    Ok(search::home_board(inner.library()?.conn())?)
}
