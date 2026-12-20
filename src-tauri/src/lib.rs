//! Tauri shell: exposes `memora-core` to the UI as commands. No business logic here.

mod commands;
mod editing;
mod error;
mod face_job;
mod file_job;
mod gallery;
mod genealogy;
mod import_job;
mod intake;
mod map;
mod organize;
mod people;
mod rescan_job;
mod state;

use tauri::Manager;
use tracing::Level;

use crate::face_job::FaceJobs;
use crate::file_job::FileJobs;
use crate::import_job::ImportJobs;
use crate::rescan_job::RescanJobs;
use crate::state::AppState;

const CONFIG_FILE: &str = "config.json";

pub fn run() {
    init_tracing();
    tracing::info!(version = env!("CARGO_PKG_VERSION"), "starting Memora");

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let config_path = app.path().app_config_dir()?.join(CONFIG_FILE);
            tracing::debug!(path = %config_path.display(), "app config location");
            app.manage(AppState::load(config_path));
            app.manage(ImportJobs::default());
            app.manage(RescanJobs::default());
            app.manage(FaceJobs::default());
            app.manage(FileJobs::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_status,
            commands::inspect_folder,
            commands::open_library,
            commands::create_profile,
            commands::rename_profile,
            commands::delete_profile,
            commands::select_profile,
            commands::leave_profile,
            commands::set_profile_language,
            commands::set_profile_theme,
            commands::set_profile_map_style,
            commands::set_profile_map_strip_height,
            commands::set_preview_size,
            commands::set_collection_tab,
            commands::set_profile_tab,
            commands::set_tree_zoom,
            commands::set_tree_mode,
            commands::set_profile_tree_mode,
            commands::set_tree_depth,
            commands::set_sibling_order,
            commands::set_family_tree_depth,
            commands::set_tree_show_partners,
            commands::set_tree_show_partner_family,
            commands::set_viewer_show_hud,
            import_job::start_import,
            import_job::cancel_import,
            import_job::get_import_progress,
            intake::import_review,
            intake::assign_import,
            intake::skip_import_suggestion,
            intake::set_import_phase,
            intake::dismiss_import_review,
            intake::import_faces,
            intake::imported_names,
            intake::resolve_imported_name,
            intake::skip_imported_name,
            gallery::get_gallery,
            gallery::get_recent_pictures,
            map::map_pictures,
            map::search_places,
            map::place_picture,
            map::event_location,
            map::place_event,
            map::clear_event_location,
            editing::get_picture_details,
            editing::edit_picture,
            editing::edit_event_pictures,
            editing::edit_event,
            editing::get_metadata_writing,
            editing::set_metadata_writing,
            editing::check_library_changes,
            editing::add_version,
            editing::link_near_duplicate,
            editing::set_primary_version,
            editing::remove_version,
            editing::near_duplicates,
            editing::dismiss_near_duplicate,
            rescan_job::start_rescan,
            rescan_job::cancel_rescan,
            rescan_job::get_rescan_progress,
            face_job::start_face_scan,
            face_job::start_face_match,
            face_job::cancel_face_scan,
            face_job::get_face_scan_progress,
            file_job::get_file_write_progress,
            people::list_people,
            people::get_person,
            people::save_person,
            people::delete_person,
            people::set_profile_face,
            people::get_me,
            people::get_me_summary,
            people::set_me,
            people::untagged_faces,
            people::picture_faces,
            people::align_picture,
            people::set_version_alignment,
            people::rescan_picture_faces,
            people::person_pictures,
            people::people_together,
            people::confirm_face,
            people::reject_face,
            people::clear_face,
            people::remove_face,
            people::add_manual_face,
            people::name_faces,
            people::review_faces,
            people::alone_faces,
            people::face_clusters,
            people::unscanned_faces,
            people::face_attention,
            people::get_face_settings,
            people::set_face_settings,
            commands::view_modes,
            commands::set_view_mode,
            organize::list_groups,
            organize::create_group,
            organize::update_group,
            organize::set_group_members,
            organize::delete_group,
            organize::event_assignments,
            organize::set_event_people,
            organize::set_event_groups,
            organize::set_event_end,
            organize::list_albums,
            organize::get_album,
            organize::create_album,
            organize::rename_album,
            organize::set_album_link,
            organize::set_album_pictures,
            organize::set_album_events,
            organize::add_album_pictures,
            organize::remove_album_pictures,
            organize::set_album_description,
            organize::set_album_cover,
            organize::set_event_description,
            organize::set_event_cover,
            organize::move_pictures_to_event,
            organize::release_pictures,
            organize::place_album,
            organize::clear_album_location,
            organize::preview_delete,
            organize::delete_library_items,
            organize::list_keywords,
            organize::rename_keyword,
            organize::remove_keyword,
            organize::search_pictures,
            organize::suggest_search,
            organize::home_board,
            genealogy::add_relative,
            genealogy::set_partnership,
            genealogy::remove_relationship,
            genealogy::relationships_of,
            genealogy::kinship_between,
            genealogy::family_tree,
            genealogy::picture_family,
            genealogy::life_markers,
            genealogy::list_residences,
            genealogy::add_residence,
            genealogy::remove_residence,
            genealogy::export_gedcom,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Memora");
}

fn init_tracing() {
    let level = if cfg!(debug_assertions) {
        Level::DEBUG
    } else {
        Level::INFO
    };
    tracing_subscriber::fmt().with_max_level(level).init();
}
