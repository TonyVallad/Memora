//! Checks GitHub Releases and installs a newer signed build.
//!
//! A debug build reports the installed version and does not contact GitHub.
//! A failed check leaves the running version in place.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::error::{CommandError, CommandResult};

const STATUS_EVENT: &str = "update-status";
const PROGRESS_INTERVAL: Duration = Duration::from_millis(200);

/// Update waiting to be downloaded or installed.
#[derive(Default)]
pub struct UpdateState {
    pending: Mutex<Option<PendingUpdate>>,
}

struct PendingUpdate {
    update: Update,
    bytes: Option<Vec<u8>>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheck {
    current_version: String,
    available_version: Option<String>,
    release_build: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateStatus {
    phase: &'static str,
    version: String,
    downloaded: u64,
    total: Option<u64>,
}

/// Installed Memora version.
#[tauri::command]
pub fn app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

/// Looks for a newer GitHub release. A debug build does not check.
#[tauri::command]
pub async fn check_for_update(
    app: AppHandle,
    state: State<'_, UpdateState>,
) -> CommandResult<UpdateCheck> {
    let current_version = app_version();
    if cfg!(debug_assertions) {
        tracing::debug!("skipping update check in a debug build");
        return Ok(UpdateCheck {
            current_version,
            available_version: None,
            release_build: false,
        });
    }

    let update = match app.updater() {
        Ok(updater) => updater.check().await,
        Err(error) => Err(error),
    };
    let update = match update {
        Ok(update) => update,
        Err(error) => {
            tracing::warn!(%error, "update check failed");
            return Err(CommandError::UpdateCheckFailed);
        }
    };

    let available_version = update.as_ref().map(|item| item.version.clone());
    if let Some(version) = &available_version {
        tracing::info!(version = %version, "newer release available");
    } else {
        tracing::debug!("no newer release");
    }
    store_update(&state, update)?;
    Ok(UpdateCheck {
        current_version,
        available_version,
        release_build: true,
    })
}

/// Downloads the update found by the last check.
#[tauri::command]
pub async fn download_update(app: AppHandle, state: State<'_, UpdateState>) -> CommandResult<()> {
    if cfg!(debug_assertions) {
        return Err(CommandError::UpdateReleaseOnly);
    }
    let update = pending_update(&state)?;
    let version = update.version.clone();
    tracing::info!(version = %version, "downloading update");
    emit(
        &app,
        UpdateStatus {
            phase: "downloading",
            version: version.clone(),
            downloaded: 0,
            total: None,
        },
    );

    let downloaded = Mutex::new(0_u64);
    let last_emit = Mutex::new(Instant::now() - PROGRESS_INTERVAL);
    let bytes = update
        .download(
            |chunk, total| {
                let mut downloaded = downloaded.lock().unwrap_or_else(|error| error.into_inner());
                *downloaded += chunk as u64;
                let mut last_emit = last_emit.lock().unwrap_or_else(|error| error.into_inner());
                if last_emit.elapsed() < PROGRESS_INTERVAL {
                    return;
                }
                *last_emit = Instant::now();
                tracing::debug!(downloaded = *downloaded, total, "update download progress");
                emit(
                    &app,
                    UpdateStatus {
                        phase: "downloading",
                        version: version.clone(),
                        downloaded: *downloaded,
                        total,
                    },
                );
            },
            || {
                tracing::info!(version = %version, "update downloaded");
            },
        )
        .await
        .map_err(|error| {
            tracing::error!(%error, "update download failed");
            emit_failed(&app, &version);
            CommandError::UpdateDownloadFailed
        })?;

    store_bytes(&state, bytes)?;
    emit(
        &app,
        UpdateStatus {
            phase: "downloaded",
            version,
            downloaded: 0,
            total: None,
        },
    );
    Ok(())
}

/// Installs the update downloaded by [`download_update`].
#[tauri::command]
pub fn install_update(app: AppHandle, state: State<'_, UpdateState>) -> CommandResult<()> {
    if cfg!(debug_assertions) {
        return Err(CommandError::UpdateReleaseOnly);
    }
    let (update, bytes) = pending_bytes(&state)?;
    let version = update.version.clone();
    tracing::info!(version = %version, "installing update");
    emit(
        &app,
        UpdateStatus {
            phase: "installing",
            version: version.clone(),
            downloaded: 0,
            total: None,
        },
    );
    update.install(bytes).map_err(|error| {
        tracing::error!(%error, "update install failed");
        emit_failed(&app, &version);
        CommandError::UpdateInstallFailed
    })?;
    tracing::info!(version = %version, "update installed");
    app.restart();
}

fn store_update(state: &UpdateState, update: Option<Update>) -> CommandResult<()> {
    let mut pending = state.pending.lock().map_err(CommandError::internal)?;
    *pending = update.map(|update| PendingUpdate {
        update,
        bytes: None,
    });
    Ok(())
}

fn pending_update(state: &UpdateState) -> CommandResult<Update> {
    let pending = state.pending.lock().map_err(CommandError::internal)?;
    pending
        .as_ref()
        .map(|item| item.update.clone())
        .ok_or(CommandError::UpdateNotReady)
}

fn store_bytes(state: &UpdateState, bytes: Vec<u8>) -> CommandResult<()> {
    let mut pending = state.pending.lock().map_err(CommandError::internal)?;
    let Some(item) = pending.as_mut() else {
        return Err(CommandError::UpdateNotReady);
    };
    item.bytes = Some(bytes);
    Ok(())
}

fn pending_bytes(state: &UpdateState) -> CommandResult<(Update, Vec<u8>)> {
    let pending = state.pending.lock().map_err(CommandError::internal)?;
    let Some(item) = pending.as_ref() else {
        return Err(CommandError::UpdateNotReady);
    };
    let Some(bytes) = item.bytes.clone() else {
        return Err(CommandError::UpdateNotReady);
    };
    Ok((item.update.clone(), bytes))
}

fn emit(app: &AppHandle, status: UpdateStatus) {
    let _ = app.emit(STATUS_EVENT, status);
}

fn emit_failed(app: &AppHandle, version: &str) {
    emit(
        app,
        UpdateStatus {
            phase: "failed",
            version: version.to_string(),
            downloaded: 0,
            total: None,
        },
    );
}
