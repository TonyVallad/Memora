import { useState } from "react";

import { api, type BulkTimeMode, type PartialDate } from "../api";
import { useT } from "../i18n";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { PartialDatePicker } from "./PartialDatePicker";

type Mode = "set" | "clear";

/** Choose a date (or clear) for many pictures, then confirm before applying. */
export function BulkDateDialog({
  pictureIds,
  onClose,
  onApplied,
}: {
  pictureIds: string[];
  onClose: () => void;
  onApplied: () => void;
}) {
  const t = useT();
  const { run, busy, error } = useAction();
  const [mode, setMode] = useState<Mode>("set");
  const [date, setDate] = useState<PartialDate | null>(null);
  const [timeMode, setTimeMode] = useState<BulkTimeMode>("keep");
  const [confirm, setConfirm] = useState(false);

  const canApply = mode === "clear" || date != null;

  const apply = () =>
    void run(async () => {
      await api.editPicturesDate({
        pictureIds,
        date: mode === "clear" ? null : date,
        time: mode === "set" ? timeMode : "clear",
      });
      setConfirm(false);
      onApplied();
    });

  if (confirm) {
    const clearing = mode === "clear";
    return (
      <div className="modal-backdrop" onClick={() => !busy && setConfirm(false)}>
        <div
          className="modal"
          role="dialog"
          aria-modal="true"
          onClick={(event) => event.stopPropagation()}
        >
          <h3>{t(clearing ? "bulk-date-confirm-clear-title" : "bulk-date-confirm-set-title")}</h3>
          <p>
            {t(clearing ? "bulk-date-confirm-clear-body" : "bulk-date-confirm-set-body", {
              count: pictureIds.length,
            })}
          </p>
          <ErrorText error={error} />
          <div className="row">
            <button
              type="button"
              className={clearing ? "danger" : "primary"}
              disabled={busy}
              onClick={apply}
            >
              {t(clearing ? "bulk-date-confirm-clear" : "bulk-date-confirm-set")}
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirm(false)}>
              {t("cancel")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={t("bulk-date-title")}
        onClick={(event) => event.stopPropagation()}
      >
        <h3>{t("bulk-date-title")}</h3>
        <p className="muted">{t("bulk-date-count", { count: pictureIds.length })}</p>
        <div className="bulk-date-modes" role="radiogroup" aria-label={t("bulk-date-title")}>
          <label className="check">
            <input
              type="radio"
              name="bulk-date-mode"
              checked={mode === "set"}
              onChange={() => setMode("set")}
            />
            <span>{t("bulk-date-set")}</span>
          </label>
          <label className="check">
            <input
              type="radio"
              name="bulk-date-mode"
              checked={mode === "clear"}
              onChange={() => setMode("clear")}
            />
            <span>{t("bulk-date-clear")}</span>
          </label>
        </div>
        {mode === "set" && (
          <>
            <label className="field">
              <span>{t("details-date")}</span>
              <PartialDatePicker value={date} onChange={setDate} />
            </label>
            <fieldset className="bulk-date-time">
              <legend>{t("bulk-date-time")}</legend>
              <label className="check">
                <input
                  type="radio"
                  name="bulk-date-time"
                  checked={timeMode === "keep"}
                  onChange={() => setTimeMode("keep")}
                />
                <span>{t("bulk-date-time-keep")}</span>
              </label>
              <label className="check">
                <input
                  type="radio"
                  name="bulk-date-time"
                  checked={timeMode === "clear"}
                  onChange={() => setTimeMode("clear")}
                />
                <span>{t("bulk-date-time-clear")}</span>
              </label>
            </fieldset>
          </>
        )}
        {mode === "clear" && <p className="muted">{t("bulk-date-clear-tip")}</p>}
        <ErrorText error={error} />
        <div className="row">
          <button
            type="button"
            className="primary"
            disabled={!canApply || busy}
            onClick={() => setConfirm(true)}
          >
            {t("bulk-date-apply")}
          </button>
          <button type="button" disabled={busy} onClick={onClose}>
            {t("cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}
