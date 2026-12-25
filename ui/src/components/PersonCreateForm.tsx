import { useState } from "react";

import { api, type PersonSummary } from "../api";
import { useImport } from "../import/ImportProvider";
import { useT } from "../i18n";
import { findNamedPerson, joinedName } from "../personLabel";
import { useAction } from "../useAction";
import { BackButton } from "../previewSize";
import { ErrorText } from "./ErrorText";
import {
  EMPTY_PERSON_CREATE,
  PersonCreateFields,
  type PersonCreateValues,
} from "./PersonCreateFields";

/** Create a person inside the Search people modal. */
export function PersonCreateForm({
  people,
  initialFamily = "",
  onBack,
  onClose,
  onCreated,
}: {
  people: PersonSummary[];
  initialFamily?: string;
  onBack: () => void;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const t = useT();
  const { refresh } = useImport();
  const { run, busy, error } = useAction();
  const [values, setValues] = useState<PersonCreateValues>(() => ({
    ...EMPTY_PERSON_CREATE,
    family: initialFamily,
  }));
  const named = joinedName(values.given, values.family);
  const canSave = Boolean(named);

  const save = () =>
    void run(async () => {
      if (!named) return;
      const existing = findNamedPerson(people, values.given, values.family);
      if (existing) {
        onCreated(existing.id);
        return;
      }
      const nickname = values.nickname.trim();
      const person = await api.savePerson(null, {
        displayName: named,
        givenName: values.given.trim() || null,
        familyName: values.family.trim() || null,
        maidenName: values.maiden.trim() || null,
        nicknames: nickname ? [nickname] : [],
        gender: values.gender || null,
        birth: values.birth,
        birthPlace: values.birthPlace.trim() || null,
        death: values.status === "deceased" ? values.death : null,
        deathPlace: values.status === "deceased" ? values.deathPlace.trim() || null : null,
        notes: null,
      });
      refresh();
      onCreated(person.id);
    });

  return (
    <div
      className="tree-picker tree-picker-create"
      role="dialog"
      aria-label={t("people-new")}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="picker-bar">
        <BackButton onClick={onBack} />
        <button
          type="button"
          className="picker-close"
          aria-label={t("details-close")}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </div>
      <h3 className="picker-title">{t("people-new")}</h3>
      <div className="tree-picker-body">
        <PersonCreateFields values={values} onChange={setValues} />
        {error && <ErrorText error={error} />}
      </div>
      <div className="tree-add-actions">
        <button type="button" className="primary" disabled={busy || !canSave} onClick={save}>
          {t("tree-add-save")}
        </button>
        <span className="tree-add-or">{t("tree-add-or")}</span>
        <button type="button" onClick={onBack}>
          {t("tree-add-cancel")}
        </button>
      </div>
    </div>
  );
}

function CloseIcon() {
  return (
    <svg className="picker-close-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}
