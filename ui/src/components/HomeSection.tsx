import { useEffect, useState } from "react";

import {
  api,
  type HomeBoard,
  type LibraryChanges,
  type RecentView,
  type ReorganizeMove,
} from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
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
  const [showFiles, setShowFiles] = useState(false);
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
        <div className="banner banner-column">
          <div className="banner-row">
            <span className="grow">{t("home-reorganize", { count: layoutPlan.moves.length })}</span>
            <button
              type="button"
              className="reorganize-toggle"
              aria-expanded={showFiles}
              onClick={() => setShowFiles((value) => !value)}
            >
              <ChevronIcon open={showFiles} />
              {showFiles ? t("home-reorganize-hide") : t("home-reorganize-show")}
            </button>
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
          {showFiles && <ReorganizeFileList moves={layoutPlan.moves} />}
        </div>
      )}
      <RescanStatus />
    </div>
  );
}

/** Affected files, grouped by home album and sorted by file name. */
function ReorganizeFileList({ moves }: { moves: ReorganizeMove[] }) {
  const t = useT();
  return (
    <div className="reorganize-files">
      {groupMovesByAlbum(moves).map((group) => (
        <section key={group.album ?? ""} className="reorganize-group">
          <h4>
            {group.album ?? t("home-reorganize-no-album")}{" "}
            <span className="muted">({group.files.length})</span>
          </h4>
          <ul>
            {group.files.map((file) => (
              <li key={`${file.folder}/${file.name}`}>
                {file.name}
                <span className="reorganize-from muted">{file.folder}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

interface ReorganizeGroup {
  album: string | null;
  files: { name: string; folder: string }[];
}

function groupMovesByAlbum(moves: ReorganizeMove[]): ReorganizeGroup[] {
  const byAlbum = new Map<string, ReorganizeGroup>();
  for (const move of moves) {
    const slash = move.fromPath.lastIndexOf("/");
    const file = {
      name: slash === -1 ? move.fromPath : move.fromPath.slice(slash + 1),
      folder: slash === -1 ? "" : move.fromPath.slice(0, slash),
    };
    const key = move.albumName ?? "";
    const group = byAlbum.get(key) ?? { album: move.albumName, files: [] };
    group.files.push(file);
    byAlbum.set(key, group);
  }
  const groups = [...byAlbum.values()];
  groups.sort((a, b) => {
    if (a.album === null) return 1;
    if (b.album === null) return -1;
    return a.album.localeCompare(b.album);
  });
  for (const group of groups) {
    group.files.sort((x, y) => x.name.localeCompare(y.name));
  }
  return groups;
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
