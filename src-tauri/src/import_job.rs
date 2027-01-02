//! Runs imports on a background thread and reports progress to the UI as events.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use memora_core::import::{self, ImportPhase, ImportProgress, LibraryPaths, SourceFile};
use tauri::{AppHandle, Emitter, State};

use crate::error::{CommandError, CommandResult};
use crate::rescan_job::{RescanJobs, ensure_idle};
use crate::state::{AppState, LibraryAccess};

pub const PROGRESS_EVENT: &str = "import-progress";
pub const FINISHED_EVENT: &str = "import-finished";
const PROGRESS_INTERVAL: Duration = Duration::from_millis(150);

/// The running (or last finished) import.
#[derive(Default)]
pub struct ImportJobs {
    current: Mutex<Option<Job>>,
}

struct Job {
    cancel: Arc<AtomicBool>,
    progress: Arc<Mutex<ImportProgress>>,
}

impl ImportJobs {
    pub fn is_running(&self) -> bool {
        self.lock().as_ref().is_some_and(|job| {
            let phase = job
                .progress
                .lock()
                .map(|p| p.phase)
                .unwrap_or(ImportPhase::Done);
            matches!(phase, ImportPhase::Scanning | ImportPhase::Importing)
        })
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Option<Job>> {
        self.current.lock().unwrap_or_else(|p| p.into_inner())
    }
}

enum Work {
    Sources(Vec<PathBuf>),
    /// Files the library already has, chosen to be imported anyway.
    Known(Vec<SourceFile>),
}

#[tauri::command]
pub fn start_import(
    app: AppHandle,
    state: State<'_, AppState>,
    jobs: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    sources: Vec<String>,
) -> CommandResult<()> {
    let sources = sources.into_iter().map(PathBuf::from).collect();
    start(app, &state, &jobs, &rescans, Work::Sources(sources))
}

#[tauri::command]
pub fn start_import_anyway(
    app: AppHandle,
    state: State<'_, AppState>,
    jobs: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    files: Vec<SourceFile>,
) -> CommandResult<()> {
    start(app, &state, &jobs, &rescans, Work::Known(files))
}

fn start(
    app: AppHandle,
    state: &AppState,
    jobs: &ImportJobs,
    rescans: &RescanJobs,
    work: Work,
) -> CommandResult<()> {
    ensure_idle(jobs, rescans)?;
    let LibraryAccess {
        root,
        thumbnails_dir,
        mut conn,
    } = state.lock().library_access()?;
    let cancel = Arc::new(AtomicBool::new(false));
    let progress = Arc::new(Mutex::new(ImportProgress::scanning()));
    *jobs.lock() = Some(Job {
        cancel: cancel.clone(),
        progress: progress.clone(),
    });

    std::thread::Builder::new()
        .name("import".into())
        .spawn(move || {
            let video_root = memora_core::settings::video_library(&conn).ok().flatten();
            let paths = LibraryPaths {
                root: &root,
                thumbnails_dir: &thumbnails_dir,
                video_root: video_root.as_deref(),
            };
            let mut last_emit = Instant::now() - PROGRESS_INTERVAL;
            let mut last_phase = None;
            let mut report = |p: &ImportProgress| {
                if let Ok(mut shared) = progress.lock() {
                    *shared = p.clone();
                }
                let phase_changed = last_phase != Some(p.phase);
                if phase_changed || last_emit.elapsed() >= PROGRESS_INTERVAL {
                    let _ = app.emit(PROGRESS_EVENT, p);
                    last_emit = Instant::now();
                    last_phase = Some(p.phase);
                }
            };

            let result = match &work {
                Work::Sources(sources) => {
                    import::run_import(&paths, &mut conn, sources, &cancel, &mut report)
                }
                Work::Known(files) => {
                    import::import_anyway(&paths, &mut conn, files, &cancel, &mut report)
                }
            }
            .map_err(CommandError::from);
            if let Err(error) = &result {
                if let Ok(mut shared) = progress.lock() {
                    shared.phase = ImportPhase::Done;
                }
                tracing::error!(?error, "import failed");
            }
            let _ = app.emit(FINISHED_EVENT, &result);
        })
        .map_err(|e| CommandError::Internal {
            message: e.to_string(),
        })?;
    Ok(())
}

#[tauri::command]
pub fn cancel_import(jobs: State<'_, ImportJobs>) {
    if let Some(job) = jobs.lock().as_ref() {
        job.cancel.store(true, Ordering::Relaxed);
        tracing::info!("import cancellation requested");
    }
}

/// Progress of the running import, so the UI can show it again after navigating away.
#[tauri::command]
pub fn get_import_progress(jobs: State<'_, ImportJobs>) -> Option<ImportProgress> {
    if !jobs.is_running() {
        return None;
    }
    let guard = jobs.lock();
    let job = guard.as_ref()?;
    job.progress.lock().ok().map(|p| p.clone())
}
