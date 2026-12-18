import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";

/** A thin strip for whichever background job is running. Hidden when nothing is. */
export function ActivityBar() {
  const t = useT();
  const { progress, cancel, rescan, faces, writes } = useImport();

  if (progress) {
    const scanning = progress.phase === "scanning";
    return (
      <Bar
        label={
          scanning
            ? t("import-scanning")
            : t("import-running-indicator", {
                processed: progress.processed,
                total: progress.total,
              })
        }
        processed={scanning ? 0 : progress.processed}
        total={scanning ? 0 : progress.total}
        onStop={() => void cancel()}
      />
    );
  }
  if (rescan.progress) {
    const scanning = rescan.progress.phase === "scanning";
    return (
      <Bar
        label={
          scanning
            ? t("rescan-scanning")
            : t("import-progress", {
                processed: rescan.progress.processed,
                total: rescan.progress.total,
              })
        }
        processed={scanning ? 0 : rescan.progress.processed}
        total={scanning ? 0 : rescan.progress.total}
        onStop={() => void rescan.cancel()}
      />
    );
  }
  if (writes) {
    return (
      <Bar
        label={t(writes.kind === "people" ? "file-write-people" : "file-write-metadata", {
          processed: writes.processed,
          total: writes.total,
        })}
        processed={writes.processed}
        total={writes.total}
      />
    );
  }
  if (faces.progress) {
    return (
      <Bar
        label={t(faces.progress.kind === "match" ? "face-match-running" : "face-scan-running", {
          processed: faces.progress.processed,
          total: faces.progress.total,
        })}
        processed={faces.progress.processed}
        total={faces.progress.total}
        onStop={() => void faces.cancel()}
      />
    );
  }
  return null;
}

function Bar({
  label,
  processed,
  total,
  onStop,
}: {
  label: string;
  processed: number;
  total: number;
  onStop?: () => void;
}) {
  const t = useT();
  const ratio = total > 0 ? (processed / total) * 100 : 0;
  return (
    <div className="activity-bar">
      <div className={total > 0 ? "scan-track" : "scan-track unknown"} aria-hidden="true">
        <span style={total > 0 ? { width: `${ratio}%` } : undefined} />
      </div>
      <span className="activity-label">{label}</span>
      {onStop && <button onClick={onStop}>{t("cancel")}</button>}
    </div>
  );
}
