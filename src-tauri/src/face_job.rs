//! Finds faces in the background and reports progress to the UI.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use memora_core::faces::{self, NMS_THRESHOLD};
use memora_core::people;
use memora_core::settings;
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use crate::error::{CommandError, CommandResult};
use crate::import_job::ImportJobs;
use crate::rescan_job::{RescanJobs, ensure_idle};
use crate::state::AppState;

pub const PROGRESS_EVENT: &str = "face-scan-progress";
pub const FINISHED_EVENT: &str = "face-scan-finished";
const PROGRESS_INTERVAL: Duration = Duration::from_millis(200);

static RUNNING: AtomicBool = AtomicBool::new(false);

pub fn is_face_scan_running() -> bool {
    RUNNING.load(Ordering::Relaxed)
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum FaceJobKind {
    Scan,
    Match,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FaceScanProgress {
    pub kind: FaceJobKind,
    pub total: u32,
    pub processed: u32,
}

#[derive(Default)]
pub struct FaceJobs {
    progress: Arc<Mutex<Option<FaceScanProgress>>>,
    cancel: Arc<Mutex<Option<Arc<AtomicBool>>>>,
}

struct RunningGuard;

impl Drop for RunningGuard {
    fn drop(&mut self) {
        RUNNING.store(false, Ordering::Relaxed);
    }
}

#[tauri::command]
pub fn start_face_scan(
    app: AppHandle,
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    faces: State<'_, FaceJobs>,
) -> CommandResult<()> {
    ensure_idle(&imports, &rescans)?;
    if is_face_scan_running() {
        return Err(CommandError::FaceScanRunning);
    }
    let access = state.lock().library_access()?;
    let cancel = Arc::new(AtomicBool::new(false));
    let progress = faces.progress.clone();
    let cancel_slot = faces.cancel.clone();
    RUNNING.store(true, Ordering::Relaxed);
    *cancel_slot.lock().unwrap_or_else(|p| p.into_inner()) = Some(cancel.clone());
    *progress.lock().unwrap_or_else(|p| p.into_inner()) = Some(FaceScanProgress {
        kind: FaceJobKind::Scan,
        total: 0,
        processed: 0,
    });

    std::thread::Builder::new()
        .name("face-scan".into())
        .spawn(move || {
            let _guard = RunningGuard;
            let result = run(&app, &access.root, &access.conn, &cancel, |update| {
                *progress.lock().unwrap_or_else(|p| p.into_inner()) = Some(update.clone());
            });
            if let Err(error) = &result {
                tracing::error!(?error, "face scan failed");
            }
            *progress.lock().unwrap_or_else(|p| p.into_inner()) = None;
            *cancel_slot.lock().unwrap_or_else(|p| p.into_inner()) = None;
            let _ = app.emit(FINISHED_EVENT, &result);
        })
        .map_err(|error| {
            RUNNING.store(false, Ordering::Relaxed);
            CommandError::internal(error)
        })?;
    Ok(())
}

fn run(
    app: &AppHandle,
    root: &std::path::Path,
    conn: &memora_core::Connection,
    cancel: &AtomicBool,
    mut report: impl FnMut(&FaceScanProgress) + Send,
) -> CommandResult<()> {
    let threshold = memora_core::db::retry_busy(|| settings::face_match_threshold(conn))?;
    let seed = memora_core::db::retry_busy(|| settings::face_cluster_seed(conn))?;
    let detect_min = memora_core::db::retry_busy(|| settings::face_detect_min(conn))?;
    let pending = memora_core::db::retry_busy(|| people::pending_versions(conn))?;
    let workers = faces::scan_workers();
    tracing::info!(
        versions = pending.len(),
        workers,
        model_detector = "yunet-2023mar",
        model_recognizer = "sface-2021dec",
        detect_min_score = detect_min,
        nms = NMS_THRESHOLD,
        match_threshold = threshold,
        cluster_seed = seed,
        "face scan started"
    );
    let progress = FaceScanProgress {
        kind: FaceJobKind::Scan,
        total: pending.len() as u32,
        processed: 0,
    };
    report(&progress);
    let _ = app.emit(PROGRESS_EVENT, &progress);
    let report = Mutex::new(report);
    let last_emit = Mutex::new(Instant::now());
    faces::scan_library(root, conn, cancel, |processed, total| {
        let progress = FaceScanProgress {
            kind: FaceJobKind::Scan,
            total,
            processed,
        };
        report.lock().unwrap_or_else(|poison| poison.into_inner())(&progress);
        let mut last = last_emit
            .lock()
            .unwrap_or_else(|poison| poison.into_inner());
        if last.elapsed() >= PROGRESS_INTERVAL || processed == total {
            let _ = app.emit(PROGRESS_EVENT, &progress);
            *last = Instant::now();
        }
    })?;
    if cancel.load(Ordering::Relaxed) {
        tracing::info!("face scan cancelled");
    }
    memora_core::db::retry_busy(|| memora_core::album_people::refresh(conn))?;
    let left = memora_core::db::retry_busy(|| people::unscanned_count(conn))?;
    tracing::info!(left, "face scan finished");
    Ok(())
}

/// Looks again for faces on the pictures of one album or event.
#[tauri::command]
pub fn start_collection_face_rescan(
    app: AppHandle,
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    faces: State<'_, FaceJobs>,
    album_id: Option<uuid::Uuid>,
    event_id: Option<uuid::Uuid>,
) -> CommandResult<()> {
    ensure_idle(&imports, &rescans)?;
    if is_face_scan_running() {
        return Err(CommandError::FaceScanRunning);
    }
    if album_id.is_none() && event_id.is_none() {
        return Err(CommandError::internal(
            "a face rescan needs an album or an event",
        ));
    }
    let access = state.lock().library_access()?;
    let cancel = Arc::new(AtomicBool::new(false));
    let progress = faces.progress.clone();
    let cancel_slot = faces.cancel.clone();
    RUNNING.store(true, Ordering::Relaxed);
    *cancel_slot.lock().unwrap_or_else(|p| p.into_inner()) = Some(cancel.clone());
    *progress.lock().unwrap_or_else(|p| p.into_inner()) = Some(FaceScanProgress {
        kind: FaceJobKind::Scan,
        total: 0,
        processed: 0,
    });

    std::thread::Builder::new()
        .name("face-rescan".into())
        .spawn(move || {
            let _guard = RunningGuard;
            let result = run_collection_rescan(
                &app,
                &access.root,
                &access.conn,
                album_id,
                event_id,
                &cancel,
                |update| {
                    *progress.lock().unwrap_or_else(|p| p.into_inner()) = Some(update.clone());
                },
            );
            if let Err(error) = &result {
                tracing::error!(?error, "collection face rescan failed");
            }
            *progress.lock().unwrap_or_else(|p| p.into_inner()) = None;
            *cancel_slot.lock().unwrap_or_else(|p| p.into_inner()) = None;
            let _ = app.emit(FINISHED_EVENT, &result);
        })
        .map_err(|error| {
            RUNNING.store(false, Ordering::Relaxed);
            CommandError::internal(error)
        })?;
    Ok(())
}

fn run_collection_rescan(
    app: &AppHandle,
    root: &std::path::Path,
    conn: &memora_core::Connection,
    album_id: Option<uuid::Uuid>,
    event_id: Option<uuid::Uuid>,
    cancel: &AtomicBool,
    mut report: impl FnMut(&FaceScanProgress) + Send,
) -> CommandResult<()> {
    let picture_ids =
        memora_core::db::retry_busy(|| people::collection_picture_ids(conn, event_id, album_id))?;
    let last_emit = Mutex::new(Instant::now());
    faces::rescan_collection(root, conn, &picture_ids, cancel, |processed, total| {
        let progress = FaceScanProgress {
            kind: FaceJobKind::Scan,
            total,
            processed,
        };
        report(&progress);
        let mut last = last_emit
            .lock()
            .unwrap_or_else(|poison| poison.into_inner());
        if last.elapsed() >= PROGRESS_INTERVAL || processed == total {
            let progress = FaceScanProgress {
                kind: FaceJobKind::Scan,
                total,
                processed,
            };
            let _ = app.emit(PROGRESS_EVENT, &progress);
            *last = Instant::now();
        }
    })?;
    memora_core::db::retry_busy(|| memora_core::album_people::refresh(conn))?;
    Ok(())
}

/// What a known-face match run covers.
enum MatchScope {
    /// Every unnamed face in the library.
    Library,
    /// Only the unnamed faces of one picture.
    Picture(uuid::Uuid),
    /// The unnamed faces near a picture: its album, or its import batch.
    Near(uuid::Uuid),
}

/// Matches faces that are already detected to people who have been tagged.
/// When `picture_id` is set, only unnamed faces near that picture (same album or import batch).
#[tauri::command]
pub fn start_face_match(
    app: AppHandle,
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    faces: State<'_, FaceJobs>,
    picture_id: Option<uuid::Uuid>,
) -> CommandResult<()> {
    let scope = match picture_id {
        Some(id) => MatchScope::Near(id),
        None => MatchScope::Library,
    };
    launch_match(app, &state, &imports, &rescans, &faces, scope)
}

/// Matches the unnamed faces of one picture to people who have been tagged.
/// The viewer starts this when it opens a picture that still has unnamed faces.
#[tauri::command]
pub fn start_picture_face_match(
    app: AppHandle,
    state: State<'_, AppState>,
    imports: State<'_, ImportJobs>,
    rescans: State<'_, RescanJobs>,
    faces: State<'_, FaceJobs>,
    picture_id: uuid::Uuid,
) -> CommandResult<()> {
    launch_match(
        app,
        &state,
        &imports,
        &rescans,
        &faces,
        MatchScope::Picture(picture_id),
    )
}

fn launch_match(
    app: AppHandle,
    state: &AppState,
    imports: &ImportJobs,
    rescans: &RescanJobs,
    faces: &FaceJobs,
    scope: MatchScope,
) -> CommandResult<()> {
    ensure_idle(imports, rescans)?;
    if is_face_scan_running() {
        return Err(CommandError::FaceScanRunning);
    }
    let access = state.lock().library_access()?;
    let cancel = Arc::new(AtomicBool::new(false));
    let progress = faces.progress.clone();
    let cancel_slot = faces.cancel.clone();
    RUNNING.store(true, Ordering::Relaxed);
    *cancel_slot.lock().unwrap_or_else(|p| p.into_inner()) = Some(cancel.clone());
    *progress.lock().unwrap_or_else(|p| p.into_inner()) = Some(FaceScanProgress {
        kind: FaceJobKind::Match,
        total: 0,
        processed: 0,
    });

    std::thread::Builder::new()
        .name("face-match".into())
        .spawn(move || {
            let _guard = RunningGuard;
            let result = run_match(&app, &access.conn, scope, &cancel, |update| {
                *progress.lock().unwrap_or_else(|p| p.into_inner()) = Some(update.clone());
            });
            if let Err(error) = &result {
                tracing::error!(?error, "face match failed");
            }
            *progress.lock().unwrap_or_else(|p| p.into_inner()) = None;
            *cancel_slot.lock().unwrap_or_else(|p| p.into_inner()) = None;
            let _ = app.emit(FINISHED_EVENT, &result);
        })
        .map_err(|error| {
            RUNNING.store(false, Ordering::Relaxed);
            CommandError::internal(error)
        })?;
    Ok(())
}

fn run_match(
    app: &AppHandle,
    conn: &memora_core::Connection,
    scope: MatchScope,
    cancel: &AtomicBool,
    mut report: impl FnMut(&FaceScanProgress),
) -> CommandResult<()> {
    let mut last_emit = Instant::now();
    let on_progress = |processed, total| {
        if cancel.load(Ordering::Relaxed) {
            return;
        }
        let progress = FaceScanProgress {
            kind: FaceJobKind::Match,
            total,
            processed,
        };
        report(&progress);
        if last_emit.elapsed() >= PROGRESS_INTERVAL || processed == total {
            let _ = app.emit(PROGRESS_EVENT, &progress);
            last_emit = Instant::now();
        }
    };
    match scope {
        MatchScope::Library => {
            people::match_known_faces(conn, on_progress)?;
        }
        MatchScope::Picture(id) => {
            people::match_known_faces_on_picture(conn, id, on_progress)?;
        }
        MatchScope::Near(id) => {
            people::match_known_faces_near(conn, id, on_progress)?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn cancel_face_scan(faces: State<'_, FaceJobs>) {
    if let Some(cancel) = faces
        .cancel
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .as_ref()
    {
        cancel.store(true, Ordering::Relaxed);
        tracing::info!("face scan cancellation requested");
    }
}

#[tauri::command]
pub fn get_face_scan_progress(faces: State<'_, FaceJobs>) -> Option<FaceScanProgress> {
    if !is_face_scan_running() {
        return None;
    }
    faces
        .progress
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .clone()
}
