import { useEffect, useState } from "react";

import { api, type Attention, type LibraryChanges, type RecentView } from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { NearDuplicates } from "./NearDuplicates";
import { RescanStatus } from "./RescanStatus";
import { Thumbnail } from "./Thumbnail";

export function HomeSection({
  onImport,
  onPeople,
}: {
  onImport: () => void;
  onPeople: () => void;
}) {
  const t = useT();
  const { libraryVersion } = useImport();
  const [view, setView] = useState<RecentView | null>(null);
  const { run, error } = useAction();

  useEffect(() => {
    void run(async () => setView(await api.getRecentPictures()));
  }, [run, libraryVersion]);

  if (error) return <ErrorText error={error} />;
  if (!view) return <p className="muted">{t("loading")}</p>;

  return (
    <div className="home">
      <OutsideChanges />
      <NeedsAttention onPeople={onPeople} />
      <FaceScanStatus />
      <NearDuplicates />
      {view.total === 0 ? (
        <div className="empty-state">
          <p className="muted">{t("home-empty")}</p>
          <button className="primary" onClick={onImport}>
            {t("nav-import")}
          </button>
        </div>
      ) : (
        <>
          <p className="muted">{t("picture-count", { count: view.total })}</p>
          <h3>{t("home-recent-title")}</h3>
          <div className="recent-grid">
            {view.pictures.map((p) => (
              <div key={p.id} className="tile">
                <Thumbnail picture={p} thumbnailsDir={view.thumbnailsDir} />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function NeedsAttention({ onPeople }: { onPeople: () => void }) {
  const t = useT();
  const { libraryVersion } = useImport();
  const [attention, setAttention] = useState<Attention | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .faceAttention()
      .then((value) => {
        if (!cancelled) setAttention(value);
      })
      .catch((error: unknown) => console.error("[faces]", error));
    return () => {
      cancelled = true;
    };
  }, [libraryVersion]);

  if (!attention || attention.unknown + attention.suggested === 0) return null;
  return (
    <div className="banner">
      <span className="grow">
        {attention.unknown > 0 && t("people-attention-unknown", { count: attention.unknown })}
        {attention.unknown > 0 && attention.suggested > 0 && " · "}
        {attention.suggested > 0 && t("people-attention-suggested", { count: attention.suggested })}
      </span>
      <button className="primary" onClick={onPeople}>
        {t("people-attention-open")}
      </button>
    </div>
  );
}

function FaceScanStatus() {
  const t = useT();
  const { faces } = useImport();
  if (faces.error) return <ErrorText error={faces.error} />;
  if (!faces.progress) return null;
  return (
    <div className="banner">
      <span className="grow">
        {t("face-scan-running", {
          processed: faces.progress.processed,
          total: faces.progress.total,
        })}
      </span>
      <button onClick={() => void faces.cancel()}>{t("face-scan-cancel")}</button>
    </div>
  );
}

/** Offers a rescan when files in the library folder changed outside Memora. */
function OutsideChanges() {
  const t = useT();
  const { libraryVersion, progress, rescan } = useImport();
  const [changes, setChanges] = useState<LibraryChanges | null>(null);
  const busy = progress !== null || rescan.progress !== null;

  useEffect(() => {
    if (busy) return;
    let cancelled = false;
    api
      .checkLibraryChanges()
      .then((c) => {
        if (!cancelled) setChanges(c);
      })
      .catch((e: unknown) => console.error("[library changes]", e));
    return () => {
      cancelled = true;
    };
  }, [libraryVersion, busy]);

  const hasChanges = changes && changes.changed + changes.added + changes.missing > 0;
  if (!hasChanges && !rescan.progress && !rescan.summary && !rescan.error) return null;

  return (
    <div className="home-banner">
      {hasChanges && !rescan.progress && (
        <div className="banner">
          <span className="grow">{t("home-changes", { ...changes })}</span>
          <button className="primary" onClick={() => void rescan.start()} disabled={busy}>
            {t("home-changes-rescan")}
          </button>
        </div>
      )}
      <RescanStatus />
    </div>
  );
}
