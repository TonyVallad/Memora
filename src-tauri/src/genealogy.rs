//! Family tree commands. The links and the labels are decided in `memora-core`.

use std::path::PathBuf;

use memora_core::dates::PartialDate;
use memora_core::genealogy::{
    self, FamilyTree, KinshipReport, LifeMarker, PartnershipUpdate, RelationshipView,
    RelativeRequest, Residence, TreeMode,
};
use memora_core::people;
use tauri::State;
use uuid::Uuid;

use crate::error::{CommandError, CommandResult};
use crate::import_job::ImportJobs;
use crate::rescan_job::{RescanJobs, ensure_idle};
use crate::state::{AppState, LibraryAccess};

#[tauri::command]
pub async fn add_relative(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    request: RelativeRequest,
) -> CommandResult<Uuid> {
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |access| {
        genealogy::add_relative(&access.root, &mut access.conn, request)
    })
    .await
}

#[tauri::command]
pub fn set_partnership(
    state: State<'_, AppState>,
    request: PartnershipUpdate,
) -> CommandResult<()> {
    let inner = state.lock();
    Ok(genealogy::set_partnership(
        inner.library()?.conn(),
        request,
    )?)
}

#[tauri::command]
pub fn remove_relationship(state: State<'_, AppState>, id: Uuid) -> CommandResult<()> {
    let inner = state.lock();
    Ok(genealogy::remove_relationship(inner.library()?.conn(), id)?)
}

#[tauri::command]
pub fn relationships_of(
    state: State<'_, AppState>,
    person_id: Uuid,
) -> CommandResult<Vec<RelationshipView>> {
    let inner = state.lock();
    Ok(genealogy::relationships_of(
        inner.library()?.conn(),
        person_id,
    )?)
}

#[tauri::command]
pub fn kinship_between(
    state: State<'_, AppState>,
    from_id: Uuid,
    to_id: Uuid,
) -> CommandResult<KinshipReport> {
    let inner = state.lock();
    Ok(genealogy::kinship_between(
        inner.library()?.conn(),
        from_id,
        to_id,
    )?)
}

#[tauri::command]
pub fn family_tree(
    state: State<'_, AppState>,
    focus_id: Uuid,
    mode: TreeMode,
    depth: u32,
    partner_of_center: bool,
    show_partners: bool,
) -> CommandResult<FamilyTree> {
    let inner = state.lock();
    let conn = inner.library()?.conn();
    let me = me_of(&inner, conn)?;
    Ok(genealogy::family_tree(
        conn,
        focus_id,
        mode,
        depth,
        me,
        genealogy::PartnerBloodlines {
            of_center: partner_of_center,
            show_partners,
        },
    )?)
}

#[tauri::command]
pub fn picture_family(state: State<'_, AppState>, picture_id: Uuid) -> CommandResult<FamilyTree> {
    let inner = state.lock();
    let conn = inner.library()?.conn();
    let me = me_of(&inner, conn)?;
    Ok(genealogy::picture_family(conn, picture_id, me)?)
}

#[tauri::command]
pub fn life_markers(state: State<'_, AppState>, person_id: Uuid) -> CommandResult<Vec<LifeMarker>> {
    let inner = state.lock();
    Ok(genealogy::life_markers(inner.library()?.conn(), person_id)?)
}

#[tauri::command]
pub fn list_residences(
    state: State<'_, AppState>,
    person_id: Uuid,
) -> CommandResult<Vec<Residence>> {
    let inner = state.lock();
    Ok(genealogy::residences(inner.library()?.conn(), person_id)?)
}

#[tauri::command]
pub fn add_residence(
    state: State<'_, AppState>,
    person_id: Uuid,
    place: String,
    date: Option<PartialDate>,
) -> CommandResult<Residence> {
    let inner = state.lock();
    Ok(genealogy::add_residence(
        inner.library()?.conn(),
        person_id,
        &place,
        date,
    )?)
}

#[tauri::command]
pub fn remove_residence(state: State<'_, AppState>, id: Uuid) -> CommandResult<()> {
    let inner = state.lock();
    Ok(genealogy::remove_residence(inner.library()?.conn(), id)?)
}

#[tauri::command]
pub async fn export_gedcom(
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    path: String,
) -> CommandResult<()> {
    let destination = PathBuf::from(&path);
    if path.trim().is_empty() || destination.file_name().is_none() {
        return Err(CommandError::InvalidName);
    }
    let access = prepare(&state, &imports, &rescans)?;
    run_blocking(access, move |access| {
        genealogy::export_gedcom(&access.conn, &destination)
    })
    .await
}

fn me_of(
    inner: &crate::state::Inner,
    conn: &memora_core::Connection,
) -> CommandResult<Option<Uuid>> {
    let Some(profile) = inner.active_profile else {
        return Ok(None);
    };
    Ok(people::me_person(conn, profile)?)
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
