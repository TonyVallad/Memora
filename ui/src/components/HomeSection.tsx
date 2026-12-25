import { useEffect, useState } from "react";

import { api, type HomeBoard, type LibraryChanges, type RecentView } from "../api";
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
  onSearch,
  onOpenPerson,
}: {
  onImport: () => void;
  onPeople: () => void;
  onSearch: (status: "untaggedFaces" | "noLocation" | "noDate") => void;
  onOpenPerson: (id: string) => void;
}) {
  const t = useT();
  const { libraryVersion } = useImport();
  const [view, setView] = useState<RecentView | null>(null);
  const [board, setBoard] = useState<HomeBoard | null>(null);
  const { run, error } = useAction();

  useEffect(() => {
    void run(async () => {
      const [recent, home] = await Promise.all([api.getRecentPictures(), api.homeBoard()]);
      setView(recent);
      setBoard(home);
    });
  }, [run, libraryVersion]);

  if (error) return <ErrorText error={error} />;
  if (!view) return <p className="muted">{t("loading")}</p>;

  return (
    <div className="home">
      <OutsideChanges />
      {board && (
        <div className="home-board">
          <button type="button" onClick={() => onSearch("noDate")}>
            {t("home-missing-date", { count: board.missingDate })}
          </button>
          <button type="button" onClick={() => onSearch("noLocation")}>
            {t("home-missing-location", { count: board.missingLocation })}
          </button>
          <button type="button" onClick={() => onSearch("untaggedFaces")}>
            {t("home-untagged")}
          </button>
          <button type="button" onClick={onPeople}>
            {t("nav-people")}
          </button>
          <button type="button" onClick={onImport}>
            {t("nav-import")}
          </button>
        </div>
      )}
      {board && board.featured.length > 0 && (
        <>
          <h3>{t("home-featured")}</h3>
          <div className="chip-row">
            {board.featured.map((person) => (
              <button
                key={person.id}
                type="button"
                className="chip"
                onClick={() => onOpenPerson(person.id)}
              >
                {person.displayName}
              </button>
            ))}
          </div>
        </>
      )}
      {board && board.recentlyTagged.length > 0 && (
        <>
          <h3>{t("home-recent-people")}</h3>
          <div className="chip-row">
            {board.recentlyTagged.map((person) => (
              <button
                key={person.id}
                type="button"
                className="chip"
                onClick={() => onOpenPerson(person.id)}
              >
                {person.displayName}
              </button>
            ))}
          </div>
        </>
      )}
      {board && view && board.recentVersions.length > 0 && (
        <>
          <h3>{t("home-recent-versions")}</h3>
          <div className="recent-grid">
            {board.recentVersions.map((picture) => (
              <div key={picture.id} className="tile">
                <Thumbnail picture={picture} thumbnailsDir={view.thumbnailsDir} />
              </div>
            ))}
          </div>
        </>
      )}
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

/** Offers a rescan when files in the library folder changed outside Memora. */
function OutsideChanges() {
  const t = useT();
  const { libraryVersion, progress, rescan, refresh } = useImport();
  const [changes, setChanges] = useState<LibraryChanges | null>(null);
  const [layoutPlan, setLayoutPlan] = useState<Awaited<
    ReturnType<typeof api.planReorganize>
  > | null>(null);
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
    api
      .planReorganize()
      .then((plan) => {
        if (!cancelled && (plan.moves.length > 0 || plan.conflicts.length > 0)) {
          setLayoutPlan(plan);
        } else if (!cancelled) {
          setLayoutPlan(null);
        }
      })
      .catch((e: unknown) => console.error("[reorganize]", e));
    return () => {
      cancelled = true;
    };
  }, [libraryVersion, busy]);

  const hasChanges = changes && changes.changed + changes.added + changes.missing > 0;
  const hasLayout = layoutPlan && layoutPlan.moves.length > 0;
  if (!hasChanges && !hasLayout && !rescan.progress && !rescan.summary && !rescan.error) {
    return null;
  }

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
      {hasLayout && (
        <div className="banner">
          <span className="grow">{t("home-reorganize", { count: layoutPlan.moves.length })}</span>
          <button
            className="primary"
            disabled={busy || layoutPlan.conflicts.length > 0}
            onClick={() =>
              void api.applyReorganize(layoutPlan).then(() => {
                setLayoutPlan(null);
                refresh();
              })
            }
          >
            {t("home-reorganize-apply")}
          </button>
          <button type="button" disabled={busy} onClick={() => setLayoutPlan(null)}>
            {t("home-reorganize-deny")}
          </button>
        </div>
      )}
      <RescanStatus />
    </div>
  );
}
