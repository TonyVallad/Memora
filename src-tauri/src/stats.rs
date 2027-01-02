//! Library counts for the Statistics screen.

use memora_core::stats::{self, LibraryStatistics};
use serde::Serialize;
use tauri::State;

use crate::editing::run_blocking;
use crate::error::CommandResult;
use crate::state::AppState;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatisticsView {
    thumbnails_dir: String,
    statistics: LibraryStatistics,
}

#[tauri::command]
pub async fn library_statistics(state: State<'_, AppState>) -> CommandResult<StatisticsView> {
    let access = state.lock().library_access()?;
    let thumbnails_dir = access.thumbnails_dir.display().to_string();
    let statistics = run_blocking(access, |access| {
        memora_core::db::retry_busy(|| stats::library_statistics(&access.conn))
    })
    .await?;
    Ok(StatisticsView {
        thumbnails_dir,
        statistics,
    })
}
