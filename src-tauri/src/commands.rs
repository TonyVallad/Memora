use std::path::PathBuf;

use std::collections::HashMap;

use memora_core::library::{self, FolderInspection};
use memora_core::lock::LockOwner;
use memora_core::people::{self, PersonSummary};
use memora_core::profiles::{self, Language, MapStyle, Theme, UserProfile};
use memora_core::{CoreError, Library};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use uuid::Uuid;

use crate::error::CommandResult;
use crate::import_job::ImportJobs;
use crate::rescan_job::{RescanJobs, ensure_idle};
use crate::state::{AppState, Inner};

#[derive(Debug, Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum LibraryStatus {
    NotConfigured,
    Open {
        path: String,
    },
    Missing {
        path: String,
    },
    Locked {
        path: String,
        owner: Option<LockOwner>,
    },
    Failed {
        path: String,
        message: String,
    },
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppStatus {
    library: LibraryStatus,
    profiles: Vec<UserProfile>,
    last_profile_id: Option<Uuid>,
    active_profile_id: Option<Uuid>,
    /// Person marked as "me" for each profile that has one, keyed by profile id.
    me_by_profile: HashMap<String, PersonSummary>,
    /// Library thumbnails folder when the library is open.
    thumbnails_dir: Option<String>,
}

/// Returns the current state, opening the configured library first if needed.
#[tauri::command]
pub fn get_status(app: AppHandle, state: State<'_, AppState>) -> CommandResult<AppStatus> {
    let mut inner = state.lock();
    let library = ensure_library_open(&app, &mut inner);
    build_status(&inner, library)
}

#[tauri::command]
pub fn inspect_folder(path: String) -> CommandResult<FolderInspection> {
    Ok(library::inspect_folder(&PathBuf::from(path))?)
}

#[tauri::command]
pub fn open_library(
    app: AppHandle,
    state: State<'_, AppState>,
    jobs: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    path: String,
) -> CommandResult<AppStatus> {
    ensure_idle(&jobs, &rescans)?;
    let path = PathBuf::from(path);
    let mut inner = state.lock();

    // Release the current library (and its lock) before opening another one.
    inner.library = None;
    inner.active_profile = None;

    let library = Library::open(&path, &LockOwner::current())?;
    allow_thumbnails(&app, &library);
    let display_path = display(library.root());
    inner.library = Some(library);

    if inner.config.library_path.as_deref() != Some(path.as_path()) {
        inner.config.library_path = Some(path);
        inner.config.last_profile_id = None;
        state.save_config(&inner.config)?;
    }
    build_status(&inner, LibraryStatus::Open { path: display_path })
}

#[tauri::command]
pub fn create_profile(state: State<'_, AppState>, name: String) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::create(inner.library()?.conn(), &name)?)
}

#[tauri::command]
pub fn rename_profile(
    state: State<'_, AppState>,
    id: Uuid,
    name: String,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::rename(inner.library()?.conn(), id, &name)?)
}

#[tauri::command]
pub fn delete_profile(state: State<'_, AppState>, id: Uuid) -> CommandResult<()> {
    let mut inner = state.lock();
    profiles::delete(inner.library()?.conn(), id)?;

    if inner.active_profile == Some(id) {
        inner.active_profile = None;
    }
    if inner.config.last_profile_id == Some(id) {
        inner.config.last_profile_id = None;
        state.save_config(&inner.config)?;
    }
    Ok(())
}

#[tauri::command]
pub fn select_profile(state: State<'_, AppState>, id: Uuid) -> CommandResult<UserProfile> {
    let mut inner = state.lock();
    let profile = profiles::mark_used(inner.library()?.conn(), id)?;
    inner.active_profile = Some(id);
    inner.config.last_profile_id = Some(id);
    state.save_config(&inner.config)?;
    tracing::info!(%id, "user profile selected");
    Ok(profile)
}

/// Goes back to the profile picker.
#[tauri::command]
pub fn leave_profile(state: State<'_, AppState>) {
    state.lock().active_profile = None;
}

#[tauri::command]
pub fn set_profile_language(
    state: State<'_, AppState>,
    id: Uuid,
    language: Option<Language>,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_language(
        inner.library()?.conn(),
        id,
        language,
    )?)
}

#[tauri::command]
pub fn set_profile_theme(
    state: State<'_, AppState>,
    id: Uuid,
    theme: Theme,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_theme(inner.library()?.conn(), id, theme)?)
}

#[tauri::command]
pub fn set_profile_map_style(
    state: State<'_, AppState>,
    id: Uuid,
    map_style: MapStyle,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_map_style(
        inner.library()?.conn(),
        id,
        map_style,
    )?)
}

#[tauri::command]
pub fn set_picture_gap(
    state: State<'_, AppState>,
    id: Uuid,
    gap: i64,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_picture_gap(inner.library()?.conn(), id, gap)?)
}

#[tauri::command]
pub fn set_clock_24h(
    state: State<'_, AppState>,
    id: Uuid,
    clock_24h: bool,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_clock_24h(
        inner.library()?.conn(),
        id,
        clock_24h,
    )?)
}

#[tauri::command]
pub fn set_date_order(
    state: State<'_, AppState>,
    id: Uuid,
    date_order: String,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_date_order(
        inner.library()?.conn(),
        id,
        &date_order,
    )?)
}

#[tauri::command]
pub fn set_preview_size(
    state: State<'_, AppState>,
    id: Uuid,
    kind: String,
    size: i64,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_preview_size(
        inner.library()?.conn(),
        id,
        &kind,
        size,
    )?)
}

#[tauri::command]
pub fn set_collection_tab(
    state: State<'_, AppState>,
    id: Uuid,
    tab: String,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_collection_tab(
        inner.library()?.conn(),
        id,
        &tab,
    )?)
}

#[tauri::command]
pub fn set_off_timeline_tab(
    state: State<'_, AppState>,
    id: Uuid,
    tab: String,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_off_timeline_tab(
        inner.library()?.conn(),
        id,
        &tab,
    )?)
}

#[tauri::command]
pub fn set_profile_tab(
    state: State<'_, AppState>,
    id: Uuid,
    tab: String,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_profile_tab(
        inner.library()?.conn(),
        id,
        &tab,
    )?)
}

#[tauri::command]
pub fn set_tree_zoom(
    state: State<'_, AppState>,
    id: Uuid,
    zoom: String,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_tree_zoom(inner.library()?.conn(), id, &zoom)?)
}

#[tauri::command]
pub fn set_tree_mode(
    state: State<'_, AppState>,
    id: Uuid,
    mode: String,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_tree_mode(inner.library()?.conn(), id, &mode)?)
}

#[tauri::command]
pub fn set_profile_tree_mode(
    state: State<'_, AppState>,
    id: Uuid,
    mode: String,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_profile_tree_mode(
        inner.library()?.conn(),
        id,
        &mode,
    )?)
}

#[tauri::command]
pub fn set_tree_depth(
    state: State<'_, AppState>,
    id: Uuid,
    depth: i64,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_tree_depth(
        inner.library()?.conn(),
        id,
        depth,
    )?)
}

#[tauri::command]
pub fn set_sibling_order(
    state: State<'_, AppState>,
    id: Uuid,
    order: String,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_sibling_order(
        inner.library()?.conn(),
        id,
        &order,
    )?)
}

#[tauri::command]
pub fn set_family_tree_depth(
    state: State<'_, AppState>,
    id: Uuid,
    depth: i64,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_family_tree_depth(
        inner.library()?.conn(),
        id,
        depth,
    )?)
}

#[tauri::command]
pub fn set_tree_show_partners(
    state: State<'_, AppState>,
    id: Uuid,
    show: bool,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_tree_show_partners(
        inner.library()?.conn(),
        id,
        show,
    )?)
}

#[tauri::command]
pub fn set_tree_show_partner_family(
    state: State<'_, AppState>,
    id: Uuid,
    show: bool,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_tree_show_partner_family(
        inner.library()?.conn(),
        id,
        show,
    )?)
}

#[tauri::command]
pub fn set_tree_show_kinship(
    state: State<'_, AppState>,
    id: Uuid,
    show: bool,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_tree_show_kinship(
        inner.library()?.conn(),
        id,
        show,
    )?)
}

#[tauri::command]
pub fn set_viewer_show_hud(
    state: State<'_, AppState>,
    id: Uuid,
    show: bool,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_viewer_show_hud(
        inner.library()?.conn(),
        id,
        show,
    )?)
}

#[tauri::command]
pub fn set_viewer_show_verso(
    state: State<'_, AppState>,
    id: Uuid,
    show: bool,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_viewer_show_verso(
        inner.library()?.conn(),
        id,
        show,
    )?)
}

#[tauri::command]
pub fn set_gallery_group_by_date(
    state: State<'_, AppState>,
    id: Uuid,
    group: bool,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_gallery_group_by_date(
        inner.library()?.conn(),
        id,
        group,
    )?)
}

#[tauri::command]
pub fn set_gallery_undated_collapsed(
    state: State<'_, AppState>,
    id: Uuid,
    collapsed: bool,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_gallery_undated_collapsed(
        inner.library()?.conn(),
        id,
        collapsed,
    )?)
}

#[tauri::command]
pub fn set_gallery_sort(
    state: State<'_, AppState>,
    id: Uuid,
    sort: String,
    descending: bool,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_gallery_sort(
        inner.library()?.conn(),
        id,
        &sort,
        descending,
    )?)
}

#[tauri::command]
pub fn set_gallery_layout(
    state: State<'_, AppState>,
    id: Uuid,
    layout: String,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_gallery_layout(
        inner.library()?.conn(),
        id,
        &layout,
    )?)
}

#[tauri::command]
pub fn set_gallery_show_favorite(
    state: State<'_, AppState>,
    id: Uuid,
    show: bool,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_gallery_show_favorite(
        inner.library()?.conn(),
        id,
        show,
    )?)
}

#[tauri::command]
pub fn set_gallery_show_names(
    state: State<'_, AppState>,
    id: Uuid,
    show: bool,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_gallery_show_names(
        inner.library()?.conn(),
        id,
        show,
    )?)
}

#[tauri::command]
pub fn set_people_list_group(
    state: State<'_, AppState>,
    id: Uuid,
    group: String,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_people_list_group(
        inner.library()?.conn(),
        id,
        &group,
    )?)
}

#[tauri::command]
pub fn set_people_show_deceased(
    state: State<'_, AppState>,
    id: Uuid,
    show: bool,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_people_show_deceased(
        inner.library()?.conn(),
        id,
        show,
    )?)
}

#[tauri::command]
pub fn set_albums_list_group(
    state: State<'_, AppState>,
    id: Uuid,
    group: String,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_albums_list_group(
        inner.library()?.conn(),
        id,
        &group,
    )?)
}

#[tauri::command]
pub fn set_import_picker_layout(
    state: State<'_, AppState>,
    id: Uuid,
    layout: String,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_import_picker_layout(
        inner.library()?.conn(),
        id,
        &layout,
    )?)
}

#[tauri::command]
pub fn list_person_pins(state: State<'_, AppState>, profile_id: Uuid) -> CommandResult<Vec<Uuid>> {
    let inner = state.lock();
    Ok(profiles::list_person_pins(
        inner.library()?.conn(),
        profile_id,
    )?)
}

#[tauri::command]
pub fn set_person_pin(
    state: State<'_, AppState>,
    profile_id: Uuid,
    person_id: Uuid,
    pinned: bool,
) -> CommandResult<Vec<Uuid>> {
    let inner = state.lock();
    Ok(profiles::set_person_pin(
        inner.library()?.conn(),
        profile_id,
        person_id,
        pinned,
    )?)
}

#[tauri::command]
pub fn plan_reorganize(
    state: State<'_, AppState>,
) -> CommandResult<memora_core::reorganize::ReorganizePlan> {
    let inner = state.lock();
    let library = inner.library()?;
    let _ = memora_core::reorganize::repair_stale_folders(library.root(), library.conn())?;
    Ok(memora_core::reorganize::plan_reorganize(
        library.root(),
        library.conn(),
    )?)
}

#[tauri::command]
pub fn apply_reorganize(
    state: State<'_, AppState>,
    plan: memora_core::reorganize::ReorganizePlan,
) -> CommandResult<u32> {
    let inner = state.lock();
    let library = inner.library()?;
    Ok(memora_core::reorganize::apply_reorganize(
        library.root(),
        library.conn(),
        &plan,
    )?)
}

#[tauri::command]
pub fn set_profile_map_strip_height(
    state: State<'_, AppState>,
    id: Uuid,
    height: i64,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_map_strip_height(
        inner.library()?.conn(),
        id,
        height,
    )?)
}

#[tauri::command]
pub fn set_people_panel_width(
    state: State<'_, AppState>,
    id: Uuid,
    width: i64,
) -> CommandResult<UserProfile> {
    let inner = state.lock();
    Ok(profiles::set_people_panel_width(
        inner.library()?.conn(),
        id,
        width,
    )?)
}

#[tauri::command]
pub fn view_modes(
    state: State<'_, AppState>,
    id: Uuid,
) -> CommandResult<std::collections::HashMap<String, String>> {
    let inner = state.lock();
    Ok(profiles::view_modes(inner.library()?.conn(), id)?)
}

#[tauri::command]
pub fn set_view_mode(
    state: State<'_, AppState>,
    id: Uuid,
    place: String,
    mode: String,
) -> CommandResult<()> {
    let inner = state.lock();
    Ok(profiles::set_view_mode(
        inner.library()?.conn(),
        id,
        &place,
        &mode,
    )?)
}

/// Lets the UI load thumbnails and the pictures themselves through the asset protocol.
fn allow_thumbnails(app: &AppHandle, library: &Library) {
    for dir in [library.thumbnails_dir(), library.root().to_path_buf()] {
        if let Err(e) = app.asset_protocol_scope().allow_directory(&dir, true) {
            tracing::error!(path = %dir.display(), error = %e, "could not allow picture directory");
        }
    }
}

fn ensure_library_open(app: &AppHandle, inner: &mut Inner) -> LibraryStatus {
    if let Some(library) = &inner.library {
        return LibraryStatus::Open {
            path: display(library.root()),
        };
    }
    let Some(path) = inner.config.library_path.clone() else {
        return LibraryStatus::NotConfigured;
    };

    match Library::open(&path, &LockOwner::current()) {
        Ok(library) => {
            allow_thumbnails(app, &library);
            inner.library = Some(library);
            LibraryStatus::Open {
                path: display(&path),
            }
        }
        Err(CoreError::LibraryFolderMissing(_)) => {
            tracing::warn!(path = %path.display(), "configured library folder is missing");
            LibraryStatus::Missing {
                path: display(&path),
            }
        }
        Err(CoreError::LibraryLocked(owner)) => {
            tracing::warn!(path = %path.display(), ?owner, "library is open in another instance");
            LibraryStatus::Locked {
                path: display(&path),
                owner,
            }
        }
        Err(e) => {
            tracing::error!(path = %path.display(), error = %e, "could not open library");
            LibraryStatus::Failed {
                path: display(&path),
                message: e.to_string(),
            }
        }
    }
}

fn build_status(inner: &Inner, library: LibraryStatus) -> CommandResult<AppStatus> {
    let (profiles, me_by_profile, thumbnails_dir) = match &inner.library {
        Some(lib) => {
            memora_core::display_crops::ensure(lib.root(), lib.conn())?;
            let profiles = profiles::list(lib.conn())?;
            let mut me_by_profile = HashMap::new();
            for profile in &profiles {
                if let Some(person) = people::me_summary(lib.conn(), profile.id)? {
                    me_by_profile.insert(profile.id.to_string(), person);
                }
            }
            (
                profiles,
                me_by_profile,
                Some(display(&lib.thumbnails_dir())),
            )
        }
        None => (Vec::new(), HashMap::new(), None),
    };
    let last_profile_id = inner
        .config
        .last_profile_id
        .filter(|id| profiles.iter().any(|p| p.id == *id));

    Ok(AppStatus {
        library,
        profiles,
        last_profile_id,
        active_profile_id: inner.active_profile,
        me_by_profile,
        thumbnails_dir,
    })
}

fn display(path: &std::path::Path) -> String {
    path.display().to_string()
}
