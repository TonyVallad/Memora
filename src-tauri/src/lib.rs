//! Tauri shell: exposes `memora-core` to the UI as commands. No business logic here.

mod commands;
mod editing;
mod error;
mod gallery;
mod import_job;
mod rescan_job;
mod state;

use tauri::Manager;
use tracing::Level;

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
            import_job::start_import,
            import_job::cancel_import,
            import_job::get_import_progress,
            gallery::get_gallery,
            gallery::get_recent_pictures,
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
