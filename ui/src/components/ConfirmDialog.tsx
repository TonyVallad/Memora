import type { ReactNode } from "react";

import { useT } from "../i18n";

interface Props {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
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

export function ConfirmDialog({ title, body, confirmLabel, busy, onConfirm, onCancel }: Props) {
  const t = useT();
  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true">
        <h3>{title}</h3>
        <div className="modal-body">{body}</div>
        <div className="row">
          <button type="button" className="primary" disabled={busy} onClick={onConfirm}>
            {confirmLabel}
          </button>
          <button type="button" disabled={busy} onClick={onCancel}>
            {t("cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}
