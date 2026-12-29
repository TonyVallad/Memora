//! Runs library rescans on a background thread and reports progress to the UI as events.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use memora_core::import::LibraryPaths;
use memora_core::rescan::{self, RescanPhase, RescanProgress};
use tauri::{AppHandle, Emitter, State};

use crate::error::{CommandError, CommandResult};
use crate::import_job::ImportJobs;
use crate::state::AppState;

pub const PROGRESS_EVENT: &str = "rescan-progress";
pub const FINISHED_EVENT: &str = "rescan-finished";
const PROGRESS_INTERVAL: Duration = Duration::from_millis(150);

#[derive(Default)]
pub struct RescanJobs {
    current: Mutex<Option<Job>>,
}

struct Job {
    cancel: Arc<AtomicBool>,
    progress: Arc<Mutex<RescanProgress>>,
}

impl RescanJobs {
    pub fn is_running(&self) -> bool {
        self.lock().as_ref().is_some_and(|job| {
            job.progress
                .lock()
                .is_ok_and(|p| matches!(p.phase, RescanPhase::Scanning | RescanPhase::Checking))
        })
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Option<Job>> {
        self.current.lock().unwrap_or_else(|p| p.into_inner())
    }
}

/// Imports, rescans and edits all change the library; only one may run at a time.
pub fn ensure_idle(imports: &ImportJobs, rescans: &RescanJobs) -> CommandResult<()> {
    if imports.is_running() {
        return Err(CommandError::ImportRunning);
    }
    if rescans.is_running() {
        return Err(CommandError::RescanRunning);
    }
    if crate::face_job::is_face_scan_running() {
        return Err(CommandError::FaceScanRunning);
    }
    Ok(())
}

#[tauri::command]
pub fn start_rescan(
    app: AppHandle,
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
) -> CommandResult<()> {
    ensure_idle(&imports, &rescans)?;
    let mut access = state.lock().library_access()?;
    let cancel = Arc::new(AtomicBool::new(false));
    let progress = Arc::new(Mutex::new(RescanProgress {
        phase: RescanPhase::Scanning,
        total: 0,
        processed: 0,
    }));
    *rescans.lock() = Some(Job {
        cancel: cancel.clone(),
        progress: progress.clone(),
    });

    std::thread::Builder::new()
        .name("rescan".into())
        .spawn(move || {
            let video_root = memora_core::settings::video_library(&access.conn)
                .ok()
                .flatten();
            let paths = LibraryPaths {
                root: &access.root,
                thumbnails_dir: &access.thumbnails_dir,
                video_root: video_root.as_deref(),
            };
            let mut last_emit = Instant::now() - PROGRESS_INTERVAL;
            let mut last_phase = None;
            let mut report = |p: &RescanProgress| {
                if let Ok(mut shared) = progress.lock() {
                    *shared = p.clone();
                }
                if last_phase != Some(p.phase) || last_emit.elapsed() >= PROGRESS_INTERVAL {
                    let _ = app.emit(PROGRESS_EVENT, p);
                    last_emit = Instant::now();
                    last_phase = Some(p.phase);
                }
            };
            let result = rescan::rescan(&paths, &mut access.conn, &cancel, &mut report)
                .map_err(CommandError::from);
            if let Err(error) = &result {
                if let Ok(mut shared) = progress.lock() {
                    shared.phase = RescanPhase::Done;
                }
                tracing::error!(?error, "rescan failed");
            }
            let _ = app.emit(FINISHED_EVENT, &result);
        })
        .map_err(CommandError::internal)?;
    Ok(())
}

#[tauri::command]
pub fn cancel_rescan(rescans: State<'_, RescanJobs>) {
    if let Some(job) = rescans.lock().as_ref() {
        job.cancel.store(true, Ordering::Relaxed);
        tracing::info!("rescan cancellation requested");
    }
}

#[tauri::command]
pub fn get_rescan_progress(rescans: State<'_, RescanJobs>) -> Option<RescanProgress> {
    if !rescans.is_running() {
        return None;
    }
    let guard = rescans.lock();
    let job = guard.as_ref()?;
    job.progress.lock().ok().map(|p| p.clone())
}
