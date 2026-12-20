import type { ReactNode } from "react";

import type { DeletePreview } from "../api";
import { useT } from "../i18n";

interface Props {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  alternateLabel?: string;
  onAlternate?: () => void;
}

export function UnsavedDialog({
  busy,
  onSave,
  onDiscard,
  onStay,
}: {
  busy: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onStay: () => void;
}) {
  const t = useT();
  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true">
        <h3>{t("unsaved-title")}</h3>
        <p>{t("unsaved-body")}</p>
        <div className="row">
          <button type="button" className="primary" disabled={busy} onClick={onSave}>
            {t("unsaved-save")}
          </button>
          <button type="button" disabled={busy} onClick={onDiscard}>
            {t("unsaved-discard")}
          </button>
          <button type="button" disabled={busy} onClick={onStay}>
            {t("cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  busy,
  onConfirm,
  onCancel,
  alternateLabel,
  onAlternate,
}: Props) {
  const t = useT();
  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true">
        <h3>{title}</h3>
        <div className="modal-body">{body}</div>
        <div className="row">
          <button
            type="button"
            className={alternateLabel && onAlternate ? "danger outline" : "danger"}
            disabled={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
          {alternateLabel && onAlternate && (
            <button type="button" className="danger" disabled={busy} onClick={onAlternate}>
              {alternateLabel}
            </button>
          )}
          <button type="button" disabled={busy} onClick={onCancel}>
            {t("cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Asks whether an album or an event goes away alone, or with its pictures. */
export function DeleteCollectionDialog({
  kind,
  preview,
  busy,
  onCancel,
  onDelete,
}: {
  kind: "album" | "event";
  preview: DeletePreview;
  busy: boolean;
  onCancel: () => void;
  onDelete: (removePictures: boolean) => void;
}) {
  const t = useT();
  return (
    <ConfirmDialog
      title={t(kind === "album" ? "delete-album-title" : "delete-event-title")}
      confirmLabel={t(kind === "album" ? "delete-album-only" : "delete-event-only")}
      alternateLabel={t(kind === "album" ? "delete-album-pictures" : "delete-event-pictures")}
      busy={busy}
      onCancel={onCancel}
      onConfirm={() => onDelete(false)}
      onAlternate={() => onDelete(true)}
      body={
        <>
          <p>
            {t(kind === "album" ? "delete-album-choice" : "delete-event-choice", {
              count: preview.pictures,
            })}
          </p>
          {kind === "event" && <p className="muted">{t("delete-event-keep-note")}</p>}
          {preview.otherAlbums.length > 0 && (
            <p>{t("delete-other-albums", { names: preview.otherAlbums.join(", ") })}</p>
          )}
          {preview.removedAlbums.length > 0 && (
            <p>{t("delete-removed-albums", { names: preview.removedAlbums.join(", ") })}</p>
          )}
        </>
      }
    />
  );
}
