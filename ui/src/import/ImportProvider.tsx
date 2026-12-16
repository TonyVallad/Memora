import { listen } from "@tauri-apps/api/event";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import {
  api,
  asCommandError,
  IMPORT_FINISHED_EVENT,
  IMPORT_PROGRESS_EVENT,
  type CommandError,
  type ImportFinished,
  type ImportProgress,
  type ImportSummary,
} from "../api";

interface ImportState {
  /** Progress of the running import, or null when none is running. */
  progress: ImportProgress | null;
  /** Result of the last finished import, until dismissed. */
  summary: ImportSummary | null;
  error: CommandError | null;
  /** Increments whenever pictures may have been added, so views can reload. */
  libraryVersion: number;
  start: (sources: string[]) => Promise<void>;
  cancel: () => Promise<void>;
  dismiss: () => void;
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

  useEffect(() => {
    void api.getImportProgress().then((p) => {
      if (p) setProgress(p);
    });
  }, []);

  const onProgress = useCallback((p: ImportProgress) => {
    if (p.phase === "scanning" || p.phase === "importing") setProgress(p);
  }, []);

  const onFinished = useCallback((result: ImportFinished) => {
    setProgress(null);
    setLibraryVersion((v) => v + 1);
    if ("Ok" in result) setSummary(result.Ok);
    else setError(result.Err);
  }, []);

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
    <ImportContext value={{ progress, summary, error, libraryVersion, start, cancel, dismiss }}>
      {children}
    </ImportContext>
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
