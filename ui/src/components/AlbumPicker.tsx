import { useState, type ReactNode } from "react";

import { albumTrail } from "../albumTree";
import type { AlbumSummary } from "../api";
import { useT } from "../i18n";
import { AlbumCover } from "./AlbumCover";
import { PickerShell } from "./PersonPicker";

/** Browse albums and subalbums to choose one. `null` is the library root. */
export function AlbumPicker({
  title,
  albums,
  hiddenIds,
  thumbnailsDir,
  onClose,
  actions,
}: {
  title: string;
  albums: AlbumSummary[];
  /** Albums that cannot be chosen. */
  hiddenIds?: ReadonlySet<string>;
  thumbnailsDir: string;
  onClose: () => void;
  /** Buttons for the album that is open. */
  actions: (open: AlbumSummary | null) => ReactNode;
}) {
  const t = useT();
  const [openId, setOpenId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const trail = albumTrail(albums, openId);
  const needle = query.trim().toLocaleLowerCase();
  const shown = albums.filter((album) => {
    if (hiddenIds?.has(album.id)) return false;
    return needle ? album.name.toLocaleLowerCase().includes(needle) : album.parentId === openId;
  });

  const open = (id: string | null) => {
    setQuery("");
    setOpenId(id);
  };
  const back = () => {
    if (needle) setQuery("");
    else if (openId !== null) open(trail.at(-2)?.id ?? null);
    else onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <PickerShell title={title} onBack={back} onClose={onClose}>
        <div className="picker-search-row">
          <input
            type="search"
            autoFocus
            value={query}
            placeholder={t("album-search")}
            aria-label={t("album-search")}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <nav className="album-picker-trail" aria-label={t("album-place")}>
          <button type="button" onClick={() => open(null)}>
            {t("album-place-root")}
          </button>
          {trail.map((album) => (
            <span key={album.id}>
              <span aria-hidden="true">› </span>
              <button type="button" onClick={() => open(album.id)}>
                {album.name}
              </button>
            </span>
          ))}
        </nav>
        {shown.length === 0 ? (
          <p className="muted">{t(needle ? "album-search-empty" : "album-place-empty")}</p>
        ) : (
          <div className="tree-picker-grid">
            {shown.map((album) => (
              <AlbumChoice
                key={album.id}
                album={album}
                path={
                  needle
                    ? albumTrail(albums, album.parentId)
                        .map((parent) => parent.name)
                        .join(" › ")
                    : ""
                }
                childCount={
                  albums.filter((item) => item.parentId === album.id && !hiddenIds?.has(item.id))
                    .length
                }
                thumbnailsDir={thumbnailsDir}
                onOpen={open}
              />
            ))}
          </div>
        )}
        {!needle && <div className="album-picker-actions">{actions(trail.at(-1) ?? null)}</div>}
      </PickerShell>
    </div>
  );
}

function AlbumChoice({
  album,
  path,
  childCount,
  thumbnailsDir,
  onOpen,
}: {
  album: AlbumSummary;
  path: string;
  childCount: number;
  thumbnailsDir: string;
  onOpen: (id: string) => void;
}) {
  const t = useT();
  return (
    <button type="button" onClick={() => onOpen(album.id)}>
      <span className="album-picker-cover">
        <AlbumCover albumId={album.id} picture={album.cover} thumbnailsDir={thumbnailsDir} />
      </span>
      <span>{album.name}</span>
      {path && <span className="muted album-path">{path}</span>}
      {childCount > 0 && (
        <span className="muted album-path">{t("album-children", { count: childCount })}</span>
      )}
    </button>
  );
}
