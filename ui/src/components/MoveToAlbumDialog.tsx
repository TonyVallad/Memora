import { useEffect, useState } from "react";

import { api, type AlbumSummary } from "../api";
import { useT } from "../i18n";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";

type MoveMode = "existing" | "new" | "sub";

export function MoveToAlbumDialog({
  pictureIds,
  currentAlbumId = null,
  onClose,
  onMoved,
}: {
  pictureIds: string[];
  currentAlbumId?: string | null;
  onClose: () => void;
  onMoved: () => void;
}) {
  const t = useT();
  const { run, busy, error } = useAction();
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [mode, setMode] = useState<MoveMode>("existing");
  const [targetId, setTargetId] = useState("");
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState(currentAlbumId ?? "");

  useEffect(() => {
    let cancelled = false;
    void api.listAlbums().then((listed) => {
      if (cancelled) return;
      setAlbums(listed);
      if (listed.every((album) => album.id === currentAlbumId)) setMode("new");
    });
    return () => {
      cancelled = true;
    };
  }, [currentAlbumId]);

  const choices = albums.filter((album) => album.id !== currentAlbumId);
  const canMove =
    pictureIds.length > 0 &&
    (mode === "existing"
      ? targetId.length > 0
      : mode === "new"
        ? name.trim().length > 0
        : name.trim().length > 0 && parentId.length > 0);

  const move = () => {
    void run(async () => {
      let albumId = targetId;
      if (mode === "new") {
        const created = await api.createAlbum(name.trim());
        albumId = created.id;
      } else if (mode === "sub") {
        const created = await api.createChildAlbum(name.trim(), parentId);
        albumId = created.id;
      }
      await api.addAlbumPictures(albumId, pictureIds);
      onMoved();
    });
  };

  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="album-move-title">
        <h3 id="album-move-title">{t("album-move")}</h3>
        <div className="album-move-choices">
          <label className="check">
            <input
              type="radio"
              name="album-move-mode"
              checked={mode === "existing"}
              disabled={choices.length === 0}
              onChange={() => setMode("existing")}
            />
            {t("album-move-existing")}
          </label>
          {mode === "existing" && (
            <select
              value={targetId}
              aria-label={t("collection-add-choose")}
              onChange={(event) => setTargetId(event.target.value)}
            >
              <option value="">{t("collection-add-choose")}</option>
              {choices.map((album) => (
                <option key={album.id} value={album.id}>
                  {albumLabel(album, albums)}
                </option>
              ))}
            </select>
          )}
          <label className="check">
            <input
              type="radio"
              name="album-move-mode"
              checked={mode === "new"}
              onChange={() => setMode("new")}
            />
            {t("album-move-new")}
          </label>
          {mode === "new" && (
            <input
              value={name}
              placeholder={t("collection-new-album")}
              aria-label={t("collection-new-album")}
              onChange={(event) => setName(event.target.value)}
            />
          )}
          <label className="check">
            <input
              type="radio"
              name="album-move-mode"
              checked={mode === "sub"}
              disabled={albums.length === 0}
              onChange={() => setMode("sub")}
            />
            {t("album-move-sub")}
          </label>
          {mode === "sub" && (
            <>
              <select
                value={parentId}
                aria-label={t("album-move-parent")}
                onChange={(event) => setParentId(event.target.value)}
              >
                <option value="">{t("album-move-parent")}</option>
                {albums.map((album) => (
                  <option key={album.id} value={album.id}>
                    {albumLabel(album, albums)}
                  </option>
                ))}
              </select>
              <input
                value={name}
                placeholder={t("album-child-name")}
                aria-label={t("album-child-name")}
                onChange={(event) => setName(event.target.value)}
              />
            </>
          )}
        </div>
        <ErrorText error={error} />
        <div className="row">
          <button type="button" className="primary" disabled={busy || !canMove} onClick={move}>
            {t("album-move")}
          </button>
          <button type="button" disabled={busy} onClick={onClose}>
            {t("cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}

export function MoveToAlbumIcon() {
  return (
    <svg
      className="gallery-tool-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 7h6l2 2h8v10H4z" />
      <path d="M12 13h6" />
      <path d="M16 11l2 2-2 2" />
    </svg>
  );
}

function albumLabel(album: AlbumSummary, albums: AlbumSummary[]): string {
  const byId = new Map(albums.map((item) => [item.id, item]));
  const parts = [album.name];
  let current = album.parentId;
  let guard = 0;
  while (current && guard < 64) {
    const parent = byId.get(current);
    if (!parent) break;
    parts.unshift(parent.name);
    current = parent.parentId;
    guard += 1;
  }
  return parts.join(" › ");
}
