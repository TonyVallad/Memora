import { useState, type ReactNode } from "react";

import { api, type BulkEditSummary, type GalleryEvent } from "../api";
import { fromDateDraft, toDateDraft } from "../dates";
import {
  bulkEditPatch,
  emptyBulkDraft,
  isEmptyPatch,
  type BulkDraft,
  type BulkField,
  type DraftError,
} from "../editing";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { useAction } from "../useAction";
import { DateInput } from "./DateInput";
import { ErrorText } from "./ErrorText";
import { MetadataFields, type MetadataFieldName } from "./MetadataFields";

export type EventPanelMode = "event" | "pictures";

interface Props {
  event: GalleryEvent;
  mode: EventPanelMode;
  onModeChange: (mode: EventPanelMode) => void;
  onClose: () => void;
}

export function EventEditPanel({ event, mode, onModeChange, onClose }: Props) {
  const t = useT();
  return (
    <aside className="side-panel">
      <div className="side-panel-header">
        <h3>{t("event-edit-title")}</h3>
        <button onClick={onClose}>{t("details-close")}</button>
      </div>
      <div className="tabs">
        {(["event", "pictures"] as const).map((m) => (
          <button
            key={m}
            className={m === mode ? "tab active" : "tab"}
            onClick={() => onModeChange(m)}
          >
            {t(`event-edit-tab-${m}`)}
          </button>
        ))}
      </div>
      {mode === "event" ? (
        <EventForm key={event.id} event={event} onDone={onClose} />
      ) : (
        <BulkForm key={event.id} event={event} />
      )}
    </aside>
  );
}

function EventForm({ event, onDone }: { event: GalleryEvent; onDone: () => void }) {
  const t = useT();
  const { refresh } = useImport();
  const [label, setLabel] = useState(event.label ?? "");
  const [date, setDate] = useState(() => toDateDraft(event.date, null));
  const [invalid, setInvalid] = useState(false);
  const { run, error, busy } = useAction();

  const save = () => {
    const parsed = fromDateDraft(date);
    setInvalid(parsed === "invalid");
    if (parsed === "invalid") return;
    void run(async () => {
      await api.editEvent(event.id, { label: label.trim() || null, date: parsed.date });
      refresh();
      onDone();
    });
  };

  return (
    <form
      className="editor"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label className="field">
        <span>{t("event-edit-label")}</span>
        <input value={label} onChange={(e) => setLabel(e.target.value)} disabled={busy} />
      </label>
      <div className="field">
        <span>{t("details-date")}</span>
        <DateInput value={date} onChange={setDate} disabled={busy} />
      </div>
      <p className="muted hint">{t("event-edit-hint")}</p>
      {invalid && <p className="error">{t("edit-error-invalidDate")}</p>}
      <ErrorText error={error} />
      <div className="row">
        <button type="submit" className="primary" disabled={busy}>
          {t("settings-save")}
        </button>
        <button type="button" onClick={onDone} disabled={busy}>
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}

const BULK_FIELDS: Record<MetadataFieldName, BulkField> = {
  date: "date",
  description: "description",
  keywords: "keywordsAdd",
  place: "place",
  gps: "gps",
};

function BulkForm({ event }: { event: GalleryEvent }) {
  const t = useT();
  const { refresh } = useImport();
  const [draft, setDraft] = useState<BulkDraft>(emptyBulkDraft);
  const [draftError, setDraftError] = useState<DraftError | null>(null);
  const [result, setResult] = useState<BulkEditSummary | null>(null);
  const { run, error, busy } = useAction();

  const toggle = (field: BulkField, value: boolean) =>
    setDraft((d) => ({ ...d, apply: { ...d.apply, [field]: value } }));

  const withCheckbox = (field: BulkField, content: ReactNode) => (
    <div className={draft.apply[field] ? "bulk-field" : "bulk-field off"}>
      <label className="bulk-toggle">
        <input
          type="checkbox"
          checked={draft.apply[field]}
          onChange={(e) => toggle(field, e.target.checked)}
          disabled={busy}
        />
        {t("bulk-apply")}
      </label>
      {content}
    </div>
  );

  const save = () => {
    const patch = bulkEditPatch(draft);
    if (typeof patch === "string") return setDraftError(patch);
    setDraftError(null);
    if (isEmptyPatch(patch)) return;
    void run(async () => {
      setResult(await api.editEventPictures(event.id, patch));
      refresh();
    });
  };

  return (
    <form
      className="editor"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <p className="muted hint">{t("bulk-edit-hint", { count: event.pictures.length })}</p>
      <MetadataFields
        draft={draft}
        onChange={(d) => setDraft((current) => ({ ...current, ...d }))}
        disabled={busy}
        keywordsLabel={t("bulk-keywords-add")}
        renderField={(name, field) => withCheckbox(BULK_FIELDS[name], field)}
      />
      {withCheckbox(
        "keywordsRemove",
        <label className="field">
          <span>{t("bulk-keywords-remove")}</span>
          <input
            value={draft.keywordsRemove}
            onChange={(e) => setDraft((d) => ({ ...d, keywordsRemove: e.target.value }))}
            placeholder={t("details-keywords-hint")}
            disabled={busy}
          />
        </label>,
      )}
      {draftError && <p className="error">{t(`edit-error-${draftError}`)}</p>}
      <ErrorText error={error} />
      {result && (
        <p className="muted">
          {t("bulk-edit-result", {
            edited: result.edited,
            unchanged: result.unchanged,
            failed: result.failed,
          })}
        </p>
      )}
      <button type="submit" className="primary" disabled={busy}>
        {t("bulk-edit-save", { count: event.pictures.length })}
      </button>
    </form>
  );
}
