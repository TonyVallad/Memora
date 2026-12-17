import { open } from "@tauri-apps/plugin-dialog";

import { PICTURE_EXTENSIONS, type ImportProgress, type ImportSummary } from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { ErrorText } from "./ErrorText";
import { NearDuplicates } from "./NearDuplicates";

function asPaths(selected: string | string[] | null): string[] {
  if (selected === null) return [];
  return Array.isArray(selected) ? selected : [selected];
}

export function ImportSection() {
  const t = useT();
  const { progress, summary, error, start, cancel, dismiss } = useImport();
  const running = progress !== null;

  const importFolders = async () => {
    await start(asPaths(await open({ directory: true, multiple: true })));
  };

  const importFiles = async () => {
    const filters = [{ name: t("import-file-filter"), extensions: PICTURE_EXTENSIONS }];
    await start(asPaths(await open({ multiple: true, filters })));
  };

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
      {summary && <SummaryPanel summary={summary} onDismiss={dismiss} />}
      <NearDuplicates />
      <ErrorText error={error} />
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
