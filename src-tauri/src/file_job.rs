//! Progress for commands that rewrite picture files on a blocking thread.

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

pub const PROGRESS_EVENT: &str = "file-write-progress";
pub const FINISHED_EVENT: &str = "file-write-finished";
const INTERVAL: Duration = Duration::from_millis(200);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileWriteProgress {
    /// `people` when names are written back, `metadata` for other picture details.
    pub kind: &'static str,
    pub processed: u32,
    pub total: u32,
}

#[derive(Clone)]
pub struct FileJobs {
    progress: Arc<Mutex<Option<FileWriteProgress>>>,
}

impl Default for FileJobs {
    fn default() -> Self {
        Self {
            progress: Arc::new(Mutex::new(None)),
        }
    }
}

#[tauri::command]
pub fn get_file_write_progress(writes: State<'_, FileJobs>) -> Option<FileWriteProgress> {
    writes
        .progress
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .clone()
}

/// Runs `work` and emits progress while it rewrites files. The bar is cleared when `work` returns.
pub fn run<T>(
    app: &AppHandle,
    jobs: &FileJobs,
    kind: &'static str,
    work: impl FnOnce() -> memora_core::Result<T>,
) -> memora_core::Result<T> {
    struct Clear<'a> {
        app: &'a AppHandle,
        jobs: &'a FileJobs,
    }
    impl Drop for Clear<'_> {
        fn drop(&mut self) {
            *self
                .jobs
                .progress
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner()) = None;
            let _ = self.app.emit(FINISHED_EVENT, ());
        }
    }

    let shared = jobs.progress.clone();
    let emitter = app.clone();
    let mut last = Instant::now() - INTERVAL;
    let _clear = Clear { app, jobs };
    memora_core::progress::listen(
        move |processed, total| {
            let update = FileWriteProgress {
                kind,
                processed,
                total,
            };
            *shared
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner()) = Some(update.clone());
            if processed == 0 || processed == total || last.elapsed() >= INTERVAL {
                let _ = emitter.emit(PROGRESS_EVENT, &update);
                last = Instant::now();
            }
        },
        work,
    )
}
