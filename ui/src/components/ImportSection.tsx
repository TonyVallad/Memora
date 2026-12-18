import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";

import {
  api,
  PICTURE_EXTENSIONS,
  type ImportProgress,
  type ImportReview as Review,
  type ImportSummary,
} from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { ImportReview } from "./ImportReview";

interface Props {
  libraryPath: string;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenPerson: (id: string) => void;
}

function asPaths(selected: string | string[] | null): string[] {
  if (selected === null) return [];
  return Array.isArray(selected) ? selected : [selected];
}

export function ImportSection({ libraryPath, registerVersionDrop, onOpenPerson }: Props) {
  const t = useT();
  const { progress, summary, error, start, cancel, dismiss, libraryVersion, refresh } = useImport();
  const { run, error: reviewError } = useAction();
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
    const filters = [{ name: t("import-file-filter"), extensions: PICTURE_EXTENSIONS }];
    await start(asPaths(await open({ multiple: true, filters })));
  };

  if (!loaded && !running) {
    return reviewError ? (
      <ErrorText error={reviewError} />
    ) : (
      <p className="muted">{t("loading")}</p>
    );
  }

  if (!running && review) {
    return (
      <ImportReview
        review={review}
        thumbnailsDir={thumbs}
        summary={summary}
        libraryPath={libraryPath}
        registerVersionDrop={registerVersionDrop}
        onOpenPerson={onOpenPerson}
        onChanged={refresh}
        onFinished={() => {
          dismiss();
          refresh();
        }}
      />
    );
  }

  return (
    <div className="import">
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
      <ErrorText error={error ?? reviewError} />
    </div>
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
      {summary.failures.length > 0 && (
        <ul className="failures">
          {summary.failures.map((f, i) => (
            <li key={`${i}:${f.path}`}>
              <code>{f.path}</code>
              <span className="muted">{t(`import-failure-${f.reason}`)}</span>
            </li>
          ))}
        </ul>
      )}
      <button onClick={onDismiss}>{t("import-dismiss")}</button>
    </div>
  );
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
