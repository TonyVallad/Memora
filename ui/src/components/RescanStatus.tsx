import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { ErrorText } from "./ErrorText";

/** Progress of the running rescan, or the result of the last one. */
export function RescanStatus() {
  const t = useT();
  const { progress, summary, error, cancel, dismiss } = useImport().rescan;

  if (progress) {
    return (
      <div className="panel">
        <progress
          value={progress.phase === "checking" ? progress.processed : undefined}
          max={Math.max(progress.total, 1)}
        />
        <p className="muted">
          {progress.phase === "scanning"
            ? t("rescan-scanning")
            : t("import-progress", { processed: progress.processed, total: progress.total })}
        </p>
        <button onClick={() => void cancel()}>{t("cancel")}</button>
      </div>
    );
  }
  if (!summary && !error) return null;

  return (
    <div className="panel">
      <ErrorText error={error} />
      {summary && (
        <>
          <p>
            {summary.cancelled
              ? t("rescan-cancelled")
              : t("rescan-result", {
                  updated: summary.updated,
                  moved: summary.moved,
                  added: summary.added,
                  removed: summary.removed,
                })}
          </p>
          {summary.failed.length > 0 && (
            <p className="error">{t("rescan-failed", { count: summary.failed.length })}</p>
          )}
        </>
      )}
      <button onClick={dismiss}>{t("import-dismiss")}</button>
    </div>
  );
}
