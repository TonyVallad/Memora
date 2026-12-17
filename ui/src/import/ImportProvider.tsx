import { listen } from "@tauri-apps/api/event";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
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
  type ImportFinished,
  type ImportProgress,
  type ImportSummary,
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
  error: CommandError | null;
  /** Increments whenever library content may have changed, so views can reload. */
  libraryVersion: number;
  start: (sources: string[]) => Promise<void>;
  cancel: () => Promise<void>;
  dismiss: () => void;
  /** Tells views to reload (after an edit). */
  refresh: () => void;
  rescan: RescanState;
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
  const [error, setError] = useState<CommandError | null>(null);
  const [libraryVersion, setLibraryVersion] = useState(0);
  const refresh = useCallback(() => setLibraryVersion((v) => v + 1), []);
  const rescan = useRescan(refresh);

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
      if ("Ok" in result) setSummary(result.Ok);
      else setError(result.Err);
    },
    [refresh],
  );

  useTauriEvent(IMPORT_PROGRESS_EVENT, onProgress);
  useTauriEvent(IMPORT_FINISHED_EVENT, onFinished);

  const start = useCallback(async (sources: string[]) => {
    if (sources.length === 0) return;
    setSummary(null);
    setError(null);
    // Set before invoking: a tiny import can finish before `startImport` resolves.
    setProgress((p) => p ?? emptyProgress());
    try {
      await api.startImport(sources);
    } catch (e) {
      const commandError = asCommandError(e);
      setError(commandError);
      if (commandError.kind !== "importRunning") setProgress(null);
    }
  }, []);

  const cancel = useCallback(async () => {
    await api.cancelImport();
  }, []);

  const dismiss = useCallback(() => {
    setSummary(null);
    setError(null);
  }, []);

  return (
    <ImportContext
      value={{ progress, summary, error, libraryVersion, start, cancel, dismiss, refresh, rescan }}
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
      if ("Ok" in result) setSummary(result.Ok);
      else setError(result.Err);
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
