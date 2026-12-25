import { useEffect, useMemo, useRef, useState } from "react";

import { api, VERSION_KINDS, type ImportPicture, type VersionKind } from "../api";
import { useT } from "../i18n";
import { thumbnailUrl } from "../thumbnails";
import type { CommandError } from "../api";
import { ErrorText } from "./ErrorText";

function fileName(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] || path;
}

/** Pick a leftover batch picture to link as verso or version (grid/list remembered). */
export function ImportBatchPicker({
  profileId,
  pictures,
  anchor,
  thumbnailsDir,
  title,
  defaultKind,
  kindFixed,
  initialSelected = null,
  busy,
  error,
  onClose,
  onPick,
}: {
  profileId: string;
  /** Candidates that can be linked (excludes the anchor). */
  pictures: ImportPicture[];
  /** The picture this verso/version will attach to — shown on the left and in the list. */
  anchor: ImportPicture;
  thumbnailsDir: string;
  title: string;
  defaultKind: VersionKind;
  /** When set, kind cannot be changed (verso slot). */
  kindFixed?: boolean;
  initialSelected?: string | null;
  busy: boolean;
  error: CommandError | null;
  onClose: () => void;
  onPick: (pictureId: string, kind: VersionKind, suffix: string) => void;
}) {
  const t = useT();
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [selected, setSelected] = useState<string | null>(
    initialSelected && initialSelected !== anchor.id ? initialSelected : null,
  );
  const [kind, setKind] = useState<VersionKind>(defaultKind);
  const [suffix, setSuffix] = useState("");
  const anchorRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    void api.getStatus().then((status) => {
      if (cancelled) return;
      const profile = status.profiles.find((item) => item.id === profileId);
      if (profile?.importPickerLayout === "list" || profile?.importPickerLayout === "grid") {
        setLayout(profile.importPickerLayout);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [profileId]);

  const ordered = useMemo(() => {
    const byId = new Map<string, ImportPicture>();
    byId.set(anchor.id, anchor);
    for (const picture of pictures) {
      byId.set(picture.id, picture);
    }
    return [...byId.values()].sort((a, b) =>
      fileName(a.path).localeCompare(fileName(b.path), undefined, { sensitivity: "base" }),
    );
  }, [pictures, anchor]);

  useEffect(() => {
    const node = anchorRef.current;
    if (!node) return;
    node.scrollIntoView({ block: "center", inline: "nearest" });
  }, [layout, ordered]);

  const setLayoutRemembered = (next: "grid" | "list") => {
    setLayout(next);
    void api.setImportPickerLayout(profileId, next);
  };

  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div
        className="modal cover-picker-modal import-batch-picker"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="side-panel-header">
          <h3>{title}</h3>
          <div className="row">
            <div className="people-group-modes" role="group" aria-label={t("gallery-layout-grid")}>
              <button
                type="button"
                className={layout === "grid" ? "icon-button primary" : "icon-button"}
                aria-label={t("gallery-layout-grid")}
                title={t("gallery-layout-grid")}
                aria-pressed={layout === "grid"}
                disabled={busy}
                onClick={() => setLayoutRemembered("grid")}
              >
                <GridIcon />
              </button>
              <button
                type="button"
                className={layout === "list" ? "icon-button primary" : "icon-button"}
                aria-label={t("gallery-layout-list")}
                title={t("gallery-layout-list")}
                aria-pressed={layout === "list"}
                disabled={busy}
                onClick={() => setLayoutRemembered("list")}
              >
                <ListIcon />
              </button>
            </div>
            <button
              type="button"
              className="icon-button"
              aria-label={t("details-close")}
              title={t("details-close")}
              disabled={busy}
              onClick={onClose}
            >
              <CloseIcon />
            </button>
          </div>
        </div>

        <div className="import-batch-body">
          <aside className="import-batch-anchor" aria-label={t("import-versions-picker-original")}>
            <p className="import-batch-anchor-label muted">
              {t("import-versions-picker-original")}
            </p>
            <div className="import-batch-anchor-frame">
              <BatchThumb picture={anchor} thumbnailsDir={thumbnailsDir} max={220} />
            </div>
            <p className="import-batch-anchor-name">{fileName(anchor.path)}</p>
          </aside>

          <div className="import-batch-choices">
            {ordered.length === 0 ? (
              <p className="muted">{t("import-versions-picker-empty")}</p>
            ) : layout === "grid" ? (
              <div className="import-batch-grid">
                {ordered.map((picture) => {
                  const isAnchor = picture.id === anchor.id;
                  if (isAnchor) {
                    return (
                      <div
                        key={picture.id}
                        ref={(node) => {
                          anchorRef.current = node;
                        }}
                        className="import-batch-grid-cell is-anchor"
                        title={t("import-versions-picker-current")}
                        aria-label={t("import-versions-picker-current")}
                      >
                        <BatchThumb picture={picture} thumbnailsDir={thumbnailsDir} max={112} />
                        <span className="import-batch-current-mark">
                          {t("import-versions-picker-current")}
                        </span>
                      </div>
                    );
                  }
                  return (
                    <button
                      key={picture.id}
                      type="button"
                      className={
                        selected === picture.id
                          ? "import-batch-grid-cell selected"
                          : "import-batch-grid-cell"
                      }
                      disabled={busy}
                      onClick={() => setSelected(picture.id)}
                    >
                      <BatchThumb picture={picture} thumbnailsDir={thumbnailsDir} max={112} />
                    </button>
                  );
                })}
              </div>
            ) : (
              <ul className="import-batch-list">
                {ordered.map((picture) => {
                  const isAnchor = picture.id === anchor.id;
                  if (isAnchor) {
                    return (
                      <li key={picture.id}>
                        <div
                          ref={(node) => {
                            anchorRef.current = node;
                          }}
                          className="import-batch-list-row is-anchor"
                          title={t("import-versions-picker-current")}
                          aria-label={t("import-versions-picker-current")}
                        >
                          <span className="import-batch-list-thumb">
                            <BatchThumb picture={picture} thumbnailsDir={thumbnailsDir} max={52} />
                          </span>
                          <span className="import-batch-list-meta">
                            <span>{fileName(picture.path)}</span>
                            <span className="muted">{t("import-versions-picker-current")}</span>
                          </span>
                        </div>
                      </li>
                    );
                  }
                  return (
                    <li key={picture.id}>
                      <button
                        type="button"
                        className={
                          selected === picture.id
                            ? "import-batch-list-row selected"
                            : "import-batch-list-row"
                        }
                        disabled={busy}
                        onClick={() => setSelected(picture.id)}
                      >
                        <span className="import-batch-list-thumb">
                          <BatchThumb picture={picture} thumbnailsDir={thumbnailsDir} max={52} />
                        </span>
                        <span>{fileName(picture.path)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <div className="import-batch-picker-fields">
          {!kindFixed && (
            <label className="field">
              <span>{t("version-add-kind")}</span>
              <select
                value={kind}
                disabled={busy}
                onChange={(event) => setKind(event.target.value as VersionKind)}
              >
                {VERSION_KINDS.map((item) => (
                  <option key={item} value={item}>
                    {t(`version-kind-${item}`)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            <span>{t("import-versions-suffix")}</span>
            <input
              value={suffix}
              disabled={busy}
              placeholder={t("import-versions-suffix-hint")}
              onChange={(event) => setSuffix(event.target.value)}
            />
          </label>
        </div>
        <ErrorText error={error} />
        <div className="row">
          <button
            type="button"
            className="primary"
            disabled={busy || !selected || selected === anchor.id}
            onClick={() => {
              if (!selected || selected === anchor.id) return;
              onPick(selected, kindFixed ? defaultKind : kind, suffix.trim());
            }}
          >
            {t("import-versions-link")}
          </button>
          <button type="button" disabled={busy} onClick={onClose}>
            {t("cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}

function BatchThumb({
  picture,
  thumbnailsDir,
  max,
}: {
  picture: ImportPicture;
  thumbnailsDir: string;
  max: number;
}) {
  const t = useT();
  if (!picture.hasThumbnail) {
    return (
      <span className="thumb placeholder" style={{ width: max * 0.7, height: max }}>
        {t("thumbnail-unavailable")}
      </span>
    );
  }
  return (
    <img
      className="thumb"
      src={thumbnailUrl(thumbnailsDir, picture.id)}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      style={{ maxWidth: max, maxHeight: max, width: "auto", height: "auto" }}
    />
  );
}

function GridIcon() {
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
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  );
}

function ListIcon() {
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
      <line x1="8" y1="6" x2="21" y2="6" />
      <line x1="8" y1="12" x2="21" y2="12" />
      <line x1="8" y1="18" x2="21" y2="18" />
      <line x1="3" y1="6" x2="3.01" y2="6" />
      <line x1="3" y1="12" x2="3.01" y2="12" />
      <line x1="3" y1="18" x2="3.01" y2="18" />
    </svg>
  );
}

function CloseIcon() {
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
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}
