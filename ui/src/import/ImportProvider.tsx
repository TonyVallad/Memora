import { listen } from "@tauri-apps/api/event";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  api,
  asCommandError,
  IMPORT_FINISHED_EVENT,
  IMPORT_PROGRESS_EVENT,
  RESCAN_FINISHED_EVENT,
  RESCAN_PROGRESS_EVENT,
  type CommandError,
  type ImportDuplicate,
  type ImportFinished,
  type ImportProgress,
  type ImportSummary,
  FACE_SCAN_FINISHED_EVENT,
  FACE_SCAN_PROGRESS_EVENT,
  FILE_WRITE_FINISHED_EVENT,
  FILE_WRITE_PROGRESS_EVENT,
  type FaceScanFinished,
  type FaceScanProgress,
  type FileWriteProgress,
  type RescanFinished,
  type RescanProgress,
  type RescanSummary,
} from "../api";

interface RescanState {
  /** Progress of the running rescan, or null when none is running. */
  progress: RescanProgress | null;
  /** Result of the last finished rescan, until dismissed. */
  summary: RescanSummary | null;
  error: CommandError | null;
  start: () => Promise<void>;
  cancel: () => Promise<void>;
  dismiss: () => void;
}

interface ImportState {
  /** Progress of the running import, or null when none is running. */
  progress: ImportProgress | null;
  /** Result of the last finished import, until dismissed. */
  summary: ImportSummary | null;
  /** Files left out as already in the library, until imported anyway or dismissed. */
  duplicates: ImportDuplicate[];
  importAnyway: (files: ImportDuplicate[]) => Promise<void>;
  error: CommandError | null;
  /** Increments whenever library content may have changed, so views can reload. */
  libraryVersion: number;
  /** True while an import review is still open. */
  reviewPending: boolean;
  start: (sources: string[]) => Promise<void>;
  /** Sources of the last import start, so a missing video folder can be chosen and retried. */
  lastSources: string[];
  cancel: () => Promise<void>;
  dismiss: () => void;
  /** Tells views to reload (after an edit). */
  refresh: () => void;
  rescan: RescanState;
  faces: FaceScanState;
  /** Pictures being updated on disk, or null when none are. */
  writes: FileWriteProgress | null;
}

interface FaceScanState {
  progress: FaceScanProgress | null;
  error: CommandError | null;
  start: () => Promise<void>;
  /** Looks again for faces on the pictures of one album or event. */
  startCollectionRescan: (albumId: string | null, eventId: string | null) => Promise<void>;
  /** Starts a scan when pictures have not been looked at yet. */
  startIfPending: () => Promise<void>;
  /** Matches faces already found to people who have been tagged, across the whole library. */
  startMatch: () => Promise<void>;
  /** Matches unnamed faces near a picture: its album, or its import batch. */
  matchNearby: (pictureId: string) => Promise<void>;
  /** Matches only the unnamed faces of one picture, as the viewer does when it opens one. */
  matchPicture: (pictureId: string) => Promise<void>;
  cancel: () => Promise<void>;
}

const ImportContext = createContext<ImportState | null>(null);

export function useImport(): ImportState {
  const state = useContext(ImportContext);
  if (!state) throw new Error("useImport must be used inside ImportProvider");
  return state;
}

function useTauriEvent<T>(event: string, handler: (payload: T) => void) {
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen<T>(event, (e) => handler(e.payload)).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [event, handler]);
}

export function ImportProvider({ children }: { children: ReactNode }) {
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [duplicates, setDuplicates] = useState<ImportDuplicate[]>([]);
  const [error, setError] = useState<CommandError | null>(null);
  const [libraryVersion, setLibraryVersion] = useState(0);
  const [reviewPending, setReviewPending] = useState(false);
  const refresh = useCallback(() => setLibraryVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    void api.importReview().then((value) => {
      if (!cancelled) setReviewPending(value.review !== null);
    });
    return () => {
      cancelled = true;
    };
  }, [libraryVersion]);
  const rescan = useRescan(refresh);
  const faces = useFaceScan(refresh);
  const writes = useFileWrites();

  useEffect(() => {
    void api.getImportProgress().then((p) => {
      if (p) setProgress(p);
    });
  }, []);

  const onProgress = useCallback((p: ImportProgress) => {
    if (p.phase === "scanning" || p.phase === "importing") setProgress(p);
  }, []);

  const onFinished = useCallback(
    (result: ImportFinished) => {
      setProgress(null);
      refresh();
      if ("Err" in result) {
        setError(result.Err);
        return;
      }
      const finished = result.Ok;
      setSummary(finished);
      const done = new Set(finished.importedAnyway);
      setDuplicates((current) => [
        ...current.filter((file) => !done.has(file.path)),
        ...finished.duplicates,
      ]);
    },
    [refresh],
  );

  useTauriEvent(IMPORT_PROGRESS_EVENT, onProgress);
  useTauriEvent(IMPORT_FINISHED_EVENT, onFinished);

  const [lastSources, setLastSources] = useState<string[]>([]);

  const begin = useCallback(async (launch: () => Promise<void>) => {
    setSummary(null);
    setError(null);
    // Set before invoking: a tiny import can finish before `startImport` resolves.
    setProgress((p) => p ?? emptyProgress());
    try {
      await launch();
    } catch (e) {
      const commandError = asCommandError(e);
      setError(commandError);
      if (commandError.kind !== "importRunning") setProgress(null);
    }
  }, []);

  const start = useCallback(
    async (sources: string[]) => {
      if (sources.length === 0) return;
      setLastSources(sources);
      setDuplicates([]);
      await begin(() => api.startImport(sources));
    },
    [begin],
  );

  const importAnyway = useCallback(
    async (files: ImportDuplicate[]) => {
      if (files.length === 0) return;
      await begin(() =>
        api.startImportAnyway(files.map(({ path, sourceRoot }) => ({ path, sourceRoot }))),
      );
    },
    [begin],
  );

  const cancel = useCallback(async () => {
    await api.cancelImport();
  }, []);

  const dismiss = useCallback(() => {
    setSummary(null);
    setDuplicates([]);
    setError(null);
  }, []);

  return (
    <ImportContext
      value={{
        progress,
        summary,
        duplicates,
        importAnyway,
        error,
        libraryVersion,
        reviewPending,
        start,
        lastSources,
        cancel,
        dismiss,
        refresh,
        rescan,
        faces,
        writes,
      }}
    >
      {children}
    </ImportContext>
  );
}

function useRescan(onFinished: () => void): RescanState {
  const [progress, setProgress] = useState<RescanProgress | null>(null);
  const [summary, setSummary] = useState<RescanSummary | null>(null);
  const [error, setError] = useState<CommandError | null>(null);

  useEffect(() => {
    void api.getRescanProgress().then((p) => {
      if (p) setProgress(p);
    });
  }, []);

  const handleProgress = useCallback((p: RescanProgress) => {
    if (p.phase === "scanning" || p.phase === "checking") setProgress(p);
  }, []);

  const handleFinished = useCallback(
    (result: RescanFinished) => {
      setProgress(null);
      onFinished();
      if ("Ok" in result) {
        setSummary(result.Ok);
        void api
          .unscannedFaces()
          .then((count) => {
            if (count > 0) return api.startFaceScan();
          })
          .catch((e: unknown) => console.error("[face scan]", e));
      } else setError(result.Err);
    },
    [onFinished],
  );

  useTauriEvent(RESCAN_PROGRESS_EVENT, handleProgress);
  useTauriEvent(RESCAN_FINISHED_EVENT, handleFinished);

  const start = useCallback(async () => {
    setSummary(null);
    setError(null);
    setProgress((p) => p ?? { phase: "scanning", total: 0, processed: 0 });
    try {
      await api.startRescan();
    } catch (e) {
      const commandError = asCommandError(e);
      setError(commandError);
      if (commandError.kind !== "rescanRunning") setProgress(null);
    }
  }, []);

  const cancel = useCallback(async () => {
    await api.cancelRescan();
  }, []);

  const dismiss = useCallback(() => {
    setSummary(null);
    setError(null);
  }, []);

  return useMemo(
    () => ({ progress, summary, error, start, cancel, dismiss }),
    [progress, summary, error, start, cancel, dismiss],
  );
}

function useFaceScan(onFinished: () => void): FaceScanState {
  const [progress, setProgress] = useState<FaceScanProgress | null>(null);
  const [error, setError] = useState<CommandError | null>(null);
  const jobKind = useRef<FaceScanProgress["kind"] | null>(null);
  const libraryScan = useRef(false);
  const scanAgain = useRef(false);
  useEffect(() => {
    void api.getFaceScanProgress().then((current) => {
      if (current) {
        jobKind.current = current.kind;
        setProgress(current);
      }
    });
  }, []);

  const handleProgress = useCallback((next: FaceScanProgress) => {
    jobKind.current = next.kind;
    setProgress(next);
  }, []);
  const beginMatch = useCallback(
    async (launch: () => Promise<void>): Promise<"started" | "busy" | "failed"> => {
      libraryScan.current = false;
      jobKind.current = "match";
      setError(null);
      setProgress((current) => current ?? { kind: "match", total: 0, processed: 0 });
      try {
        await launch();
        return "started";
      } catch (e) {
        const commandError = asCommandError(e);
        if (commandError.kind === "faceScanRunning") return "busy";
        setError(commandError);
        setProgress(null);
        return "failed";
      }
    },
    [],
  );

  const beginScan = useCallback(async (again: boolean) => {
    if (!again) scanAgain.current = false;
    libraryScan.current = true;
    jobKind.current = "scan";
    setError(null);
    setProgress((current) => current ?? { kind: "scan", total: 0, processed: 0 });
    try {
      await api.startFaceScan();
    } catch (e) {
      const commandError = asCommandError(e);
      setError(commandError);
      if (commandError.kind !== "faceScanRunning") setProgress(null);
    }
  }, []);

  const start = useCallback(async () => {
    await beginScan(false);
  }, [beginScan]);

  const handleFinished = useCallback(
    (result: FaceScanFinished) => {
      const finishedScan = jobKind.current === "scan" && libraryScan.current;
      jobKind.current = null;
      setProgress(null);
      onFinished();
      if ("Err" in result) {
        setError(result.Err);
        return;
      }
      if (!finishedScan || scanAgain.current) return;
      scanAgain.current = true;
      void api.unscannedFaces().then((count) => {
        if (count > 0) void beginScan(true);
      });
    },
    [beginScan, onFinished],
  );
  useTauriEvent(FACE_SCAN_PROGRESS_EVENT, handleProgress);
  useTauriEvent(FACE_SCAN_FINISHED_EVENT, handleFinished);

  const startCollectionRescan = useCallback(
    async (albumId: string | null, eventId: string | null) => {
      libraryScan.current = false;
      jobKind.current = "scan";
      setError(null);
      setProgress((current) => current ?? { kind: "scan", total: 0, processed: 0 });
      try {
        await api.startCollectionFaceRescan(albumId, eventId);
      } catch (e) {
        const commandError = asCommandError(e);
        setError(commandError);
        if (commandError.kind !== "faceScanRunning") setProgress(null);
      }
    },
    [],
  );

  const startIfPending = useCallback(async () => {
    const count = await api.unscannedFaces();
    if (count > 0) await start();
  }, [start]);

  const startMatch = useCallback(async () => {
    await beginMatch(() => api.startFaceMatch(null));
  }, [beginMatch]);

  const matchNearby = useCallback(
    async (pictureId: string) => {
      await beginMatch(() => api.startFaceMatch(pictureId));
    },
    [beginMatch],
  );

  const matchPicture = useCallback(
    async (pictureId: string) => {
      await beginMatch(() => api.startPictureFaceMatch(pictureId));
    },
    [beginMatch],
  );

  const cancel = useCallback(async () => {
    await api.cancelFaceScan();
  }, []);

  return useMemo(
    () => ({
      progress,
      error,
      start,
      startCollectionRescan,
      startIfPending,
      startMatch,
      matchNearby,
      matchPicture,
      cancel,
    }),
    [
      progress,
      error,
      start,
      startCollectionRescan,
      startIfPending,
      startMatch,
      matchNearby,
      matchPicture,
      cancel,
    ],
  );
}

function useFileWrites(): FileWriteProgress | null {
  const [progress, setProgress] = useState<FileWriteProgress | null>(null);

  useEffect(() => {
    void api.getFileWriteProgress().then((current) => {
      if (current) setProgress(current);
    });
  }, []);

  const handleProgress = useCallback((next: FileWriteProgress) => setProgress(next), []);
  const handleFinished = useCallback(() => setProgress(null), []);
  useTauriEvent(FILE_WRITE_PROGRESS_EVENT, handleProgress);
  useTauriEvent(FILE_WRITE_FINISHED_EVENT, handleFinished);
  return progress;
}

function emptyProgress(): ImportProgress {
  return {
    phase: "scanning",
    total: 0,
    processed: 0,
    imported: 0,
    duplicates: 0,
    failed: 0,
    skipped: 0,
  };
}
