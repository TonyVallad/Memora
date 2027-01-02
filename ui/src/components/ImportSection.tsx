import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";

import {
  api,
  PICTURE_EXTENSIONS,
  VIDEO_EXTENSIONS,
  type ImportBatchSummary,
  type ImportProgress,
  type ImportReview as Review,
  type ImportSummary,
} from "../api";
import { useLanguage, useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { useAction } from "../useAction";
import { ConfirmDialog } from "./ConfirmDialog";
import { ErrorText } from "./ErrorText";
import { ImportDuplicates } from "./ImportDuplicates";
import { ImportHistoryPictures } from "./ImportHistoryPictures";
import { ImportReview } from "./ImportReview";

interface Props {
  profileId: string;
  libraryPath: string;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenPerson: (id: string) => void;
}

type ImportTab = "import" | "history";

function asPaths(selected: string | string[] | null): string[] {
  if (selected === null) return [];
  return Array.isArray(selected) ? selected : [selected];
}

export function ImportSection({
  profileId,
  libraryPath,
  registerVersionDrop,
  onOpenPerson,
}: Props) {
  const t = useT();
  const {
    progress,
    summary,
    duplicates,
    importAnyway,
    error,
    start,
    lastSources,
    cancel,
    dismiss,
    libraryVersion,
    refresh,
  } = useImport();
  const { run, error: reviewError } = useAction();
  const [tab, setTab] = useState<ImportTab>("import");
  const [review, setReview] = useState<Review | null>(null);
  const [thumbs, setThumbs] = useState("");
  const [loaded, setLoaded] = useState(false);
  const running = progress !== null;

  useEffect(() => {
    let cancelled = false;
    void run(async () => {
      const value = await api.importReview();
      if (cancelled) return;
      setThumbs(value.thumbnailsDir);
      setReview(value.review);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [libraryVersion, run]);

  const importFolders = async () => {
    await start(asPaths(await open({ directory: true, multiple: true })));
  };

  const importFiles = async () => {
    const filters = [
      { name: t("import-file-filter"), extensions: [...PICTURE_EXTENSIONS, ...VIDEO_EXTENSIONS] },
    ];
    await start(asPaths(await open({ multiple: true, filters })));
  };

  if (!loaded && !running) {
    return reviewError ? (
      <ErrorText error={reviewError} />
    ) : (
      <p className="muted">{t("loading")}</p>
    );
  }

  return (
    <div className="import">
      <div className="page-tools">
        <div className="tabs" role="tablist">
          <button
            type="button"
            role="tab"
            className={`tab${tab === "import" ? " active" : ""}`}
            aria-selected={tab === "import"}
            onClick={() => setTab("import")}
          >
            {t("import-tab-import")}
          </button>
          <button
            type="button"
            role="tab"
            className={`tab${tab === "history" ? " active" : ""}`}
            aria-selected={tab === "history"}
            onClick={() => setTab("history")}
          >
            {t("import-tab-history")}
          </button>
        </div>
      </div>

      {tab === "import" && !running && (
        <>
          <ImportDuplicates
            duplicates={duplicates}
            thumbnailsDir={thumbs}
            onImport={(files) => void importAnyway(files)}
          />
          {review && summary && <Failures summary={summary} />}
          {review && <ErrorText error={error} />}
        </>
      )}

      {tab === "history" ? (
        <ImportHistory
          libraryVersion={libraryVersion}
          onChanged={refresh}
          libraryPath={libraryPath}
          registerVersionDrop={registerVersionDrop}
          onOpenPerson={onOpenPerson}
        />
      ) : !running && review ? (
        <ImportReview
          review={review}
          thumbnailsDir={thumbs}
          profileId={profileId}
          libraryPath={libraryPath}
          registerVersionDrop={registerVersionDrop}
          onOpenPerson={onOpenPerson}
          onChanged={refresh}
          onFinished={() => {
            dismiss();
            refresh();
          }}
        />
      ) : (
        <>
          <p className="muted">{t("import-intro")}</p>
          <div className="row">
            <button className="primary" onClick={importFolders} disabled={running}>
              {t("import-folder")}
            </button>
            <button onClick={importFiles} disabled={running}>
              {t("import-files")}
            </button>
          </div>
          <p className="muted hint">{t("import-drop-hint")}</p>

          {progress && <ProgressPanel progress={progress} onCancel={cancel} />}
          {summary && !review && <SummaryPanel summary={summary} onDismiss={dismiss} />}
          {error?.kind === "videoLibraryMissing" && lastSources.length > 0 && (
            <button
              className="primary"
              onClick={() =>
                void open({ directory: true, multiple: false }).then(async (selected) => {
                  if (typeof selected !== "string") return;
                  await api.setVideoLibrary(selected);
                  await start(lastSources);
                })
              }
            >
              {t("import-choose-video-library")}
            </button>
          )}
          <ErrorText error={error ?? reviewError} />
        </>
      )}
    </div>
  );
}

function ImportHistory({
  libraryVersion,
  onChanged,
  libraryPath,
  registerVersionDrop,
  onOpenPerson,
}: {
  libraryVersion: number;
  onChanged: () => void;
} & Pick<Props, "libraryPath" | "registerVersionDrop" | "onOpenPerson">) {
  const t = useT();
  const language = useLanguage();
  const { run, error, busy } = useAction();
  const [batches, setBatches] = useState<ImportBatchSummary[]>([]);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [pending, setPending] = useState<ImportBatchSummary | null>(null);

  useEffect(() => {
    let cancelled = false;
    void run(async () => {
      const listed = await api.listImportBatches();
      if (!cancelled) setBatches(listed);
    });
    return () => {
      cancelled = true;
    };
  }, [libraryVersion, run]);

  const toggle = (id: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const formatWhen = (unix: number): string => {
    try {
      return new Intl.DateTimeFormat(language, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(unix * 1000));
    } catch {
      return String(unix);
    }
  };

  return (
    <div>
      <p className="muted">{t("import-history-hint")}</p>
      <ErrorText error={error} />
      {batches.length === 0 ? (
        <p className="muted">{t("import-history-empty")}</p>
      ) : (
        <ul className="import-history-list">
          {batches.map((batch) => (
            <li key={batch.id} className="import-history-row">
              <div className="import-history-head">
                <div className="grow">
                  <div className="import-history-when">{formatWhen(batch.createdAt)}</div>
                  <div className="muted">
                    {t("import-history-pictures", { count: batch.pictureCount })}
                    {" · "}
                    {t("import-history-in-albums", { count: batch.inAlbumCount })}
                    {batch.looseCount > 0 && (
                      <>
                        {" · "}
                        {t("import-history-loose", { count: batch.looseCount })}
                      </>
                    )}
                  </div>
                  {batch.albums.length > 0 && (
                    <div className="muted">
                      {t("import-history-albums", { names: batch.albums.join(", ") })}
                    </div>
                  )}
                  {batch.status === "active" && (
                    <div className="muted">{t("import-history-active")}</div>
                  )}
                  {batch.pictureCount > 0 && (
                    <button
                      type="button"
                      className="import-history-toggle"
                      aria-expanded={expanded.has(batch.id)}
                      onClick={() => toggle(batch.id)}
                    >
                      <ChevronIcon open={expanded.has(batch.id)} />
                      {t(expanded.has(batch.id) ? "import-history-hide" : "import-history-show")}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  className="icon-bin"
                  aria-label={t("import-history-delete")}
                  title={t("import-history-delete")}
                  disabled={busy}
                  onClick={() => setPending(batch)}
                >
                  <BinIcon />
                </button>
              </div>
              {expanded.has(batch.id) && batch.pictureCount > 0 && (
                <ImportHistoryPictures
                  batchId={batch.id}
                  libraryPath={libraryPath}
                  registerVersionDrop={registerVersionDrop}
                  onOpenPerson={onOpenPerson}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {pending && (
        <ConfirmDialog
          title={t("import-history-delete-title")}
          confirmLabel={t("import-history-delete-confirm")}
          busy={busy}
          onCancel={() => setPending(null)}
          onConfirm={() =>
            void run(async () => {
              await api.deleteImportBatch(pending.id);
              setPending(null);
              setBatches(await api.listImportBatches());
              onChanged();
            })
          }
          body={<p>{t("import-history-delete-body", { pictures: pending.pictureCount })}</p>}
        />
      )}
    </div>
  );
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      className={open ? "open" : undefined}
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M7 10l5 5 5-5" />
    </svg>
  );
}

function BinIcon() {
  return (
    <svg className="mark-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7h16" />
      <path d="M9 7V5h6v2" />
      <path d="M6 7l1 14h10l1-14" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}

function ProgressPanel({
  progress,
  onCancel,
}: {
  progress: ImportProgress;
  onCancel: () => Promise<void>;
}) {
  const t = useT();
  const scanning = progress.phase === "scanning";
  return (
    <div className="panel">
      <p>
        {scanning
          ? t("import-scanning")
          : t("import-progress", { processed: progress.processed, total: progress.total })}
      </p>
      <progress
        max={scanning ? undefined : Math.max(progress.total, 1)}
        value={scanning ? undefined : progress.processed}
      />
      <Stats progress={progress} />
      <button onClick={() => void onCancel()}>{t("import-cancel")}</button>
    </div>
  );
}

function SummaryPanel({ summary, onDismiss }: { summary: ImportSummary; onDismiss: () => void }) {
  const t = useT();
  const cancelled = summary.progress.phase === "cancelled";
  return (
    <div className="panel">
      <h3>{t(cancelled ? "import-cancelled-title" : "import-done-title")}</h3>
      <Stats progress={summary.progress} />
      {summary.skippedFiles.length > 0 && (
        <div className="skipped-files">
          <p>{t("import-skipped-title")}</p>
          <ul className="failures">
            {summary.skippedFiles.map((file) => (
              <li key={file.path}>
                <code>{file.name}</code>
                <span className="muted">
                  {file.modified
                    ? new Date(file.modified * 1000).toLocaleString()
                    : t("import-skipped-no-date")}
                  {" · "}
                  {formatSize(file.size)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Failures summary={summary} />
      <button onClick={onDismiss}>{t("import-dismiss")}</button>
    </div>
  );
}

function Failures({ summary }: { summary: ImportSummary }) {
  const t = useT();
  if (summary.failures.length === 0) return null;
  return (
    <ul className="failures">
      {summary.failures.map((f, i) => (
        <li key={`${i}:${f.path}`}>
          <code>{f.path}</code>
          <span className="muted">{t(`import-failure-${f.reason}`)}</span>
        </li>
      ))}
    </ul>
  );
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function Stats({ progress }: { progress: ImportProgress }) {
  const t = useT();
  const stats = [
    ["import-stat-imported", progress.imported],
    ["import-stat-duplicates", progress.duplicates],
    ["import-stat-skipped", progress.skipped],
    ["import-stat-failed", progress.failed],
  ] as const;
  return (
    <ul className="stats">
      {stats
        .filter(([id, count]) => count > 0 || id === "import-stat-imported")
        .map(([id, count]) => (
          <li key={id}>{t(id, { count })}</li>
        ))}
    </ul>
  );
}
