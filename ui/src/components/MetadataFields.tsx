import type { ReactNode } from "react";

import { PLACE_FIELDS, type MetadataDraft } from "../editing";
import { useT } from "../i18n";
import { DateInput } from "./DateInput";

export type MetadataFieldName = "date" | "description" | "keywords" | "place" | "gps";

interface Props {
  draft: MetadataDraft;
  onChange: (draft: MetadataDraft) => void;
  disabled?: boolean;
  /** Wraps each field, e.g. to add an "apply" checkbox in bulk editing. */
  renderField?: (name: MetadataFieldName, field: ReactNode) => ReactNode;
  keywordsLabel?: string;
}

export function MetadataFields({ draft, onChange, disabled, renderField, keywordsLabel }: Props) {
  const t = useT();
  const set = (changes: Partial<MetadataDraft>) => onChange({ ...draft, ...changes });
  const wrap = renderField ?? ((_: MetadataFieldName, field: ReactNode) => field);

  return (
    <>
      {wrap(
        "date",
        <div className="field">
          <span>{t("details-date")}</span>
          <DateInput
            value={draft.date}
            onChange={(date) => set({ date })}
            withTime
            disabled={disabled}
          />
        </div>,
      )}
      {wrap(
        "description",
        <label className="field">
          <span>{t("details-description")}</span>
          <textarea
            rows={3}
            value={draft.description}
            onChange={(e) => set({ description: e.target.value })}
            disabled={disabled}
          />
        </label>,
      )}
      {wrap(
        "keywords",
        <label className="field">
          <span>{keywordsLabel ?? t("details-keywords")}</span>
          <input
            value={draft.keywords}
            onChange={(e) => set({ keywords: e.target.value })}
            placeholder={t("details-keywords-hint")}
            disabled={disabled}
          />
        </label>,
      )}
      {wrap(
        "place",
        <fieldset className="field" disabled={disabled}>
          <legend>{t("details-place")}</legend>
          {PLACE_FIELDS.map((name) => (
            <input
              key={name}
              value={draft.place[name]}
              placeholder={t(`details-place-${name}`)}
              aria-label={t(`details-place-${name}`)}
              onChange={(e) => set({ place: { ...draft.place, [name]: e.target.value } })}
            />
          ))}
        </fieldset>,
      )}
      {wrap(
        "gps",
        <fieldset className="field" disabled={disabled}>
          <legend>{t("details-gps")}</legend>
          <div className="row">
            <input
              className="grow"
              inputMode="decimal"
              value={draft.latitude}
              placeholder={t("details-latitude")}
              aria-label={t("details-latitude")}
              onChange={(e) => set({ latitude: e.target.value })}
            />
            <input
              className="grow"
              inputMode="decimal"
              value={draft.longitude}
              placeholder={t("details-longitude")}
              aria-label={t("details-longitude")}
              onChange={(e) => set({ longitude: e.target.value })}
            />
          </div>
        </fieldset>,
      )}
    </>
  );
}
