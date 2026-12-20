import type { PartialDate } from "../api";
import { useT } from "../i18n";
import { GenderMark } from "./GenderMark";
import { PartialDatePicker } from "./PartialDatePicker";

const THIS_YEAR = new Date().getFullYear();

export type LifeStatus = "living" | "deceased" | "unknown";
export type PersonGender = "" | "female" | "male";

export interface PersonCreateValues {
  given: string;
  family: string;
  maiden: string;
  nickname: string;
  gender: PersonGender;
  status: LifeStatus;
  birth: PartialDate | null;
  birthPlace: string;
  death: PartialDate | null;
  deathPlace: string;
}

export const EMPTY_PERSON_CREATE: PersonCreateValues = {
  given: "",
  family: "",
  maiden: "",
  nickname: "",
  gender: "",
  status: "unknown",
  birth: null,
  birthPlace: "",
  death: null,
  deathPlace: "",
};

/** Names, gender, living status, and birth/death used when creating a person. */
export function PersonCreateFields({
  values,
  onChange,
  title,
}: {
  values: PersonCreateValues;
  onChange: (next: PersonCreateValues) => void;
  title?: string;
}) {
  const t = useT();
  const deathEnabled = values.status === "deceased";

  const set = (patch: Partial<PersonCreateValues>) => onChange({ ...values, ...patch });

  const setLifeStatus = (status: LifeStatus) => {
    if (status !== "deceased") {
      set({ status, death: null, deathPlace: "" });
      return;
    }
    set({ status });
  };

  return (
    <>
      {title && <h4 className="tree-add-section">{title}</h4>}
      <div className="field">
        <span>
          {t("people-display-name")}
          <span className="muted"> · {t("people-required")}</span>
        </span>
        <div className="field-row">
          <label className="field">
            <span>{t("people-given")}</span>
            <input
              value={values.given}
              placeholder={t("people-given")}
              onChange={(event) => set({ given: event.target.value })}
            />
          </label>
          <label className="field">
            <span>{t("people-family")}</span>
            <input
              value={values.family}
              placeholder={t("people-family")}
              onChange={(event) => set({ family: event.target.value })}
            />
          </label>
        </div>
      </div>
      <div className="field-row">
        <label className="field">
          <span>{t("people-maiden")}</span>
          <input
            value={values.maiden}
            placeholder={t("people-maiden")}
            onChange={(event) => set({ maiden: event.target.value })}
          />
        </label>
        <label className="field">
          <span>{t("people-nickname")}</span>
          <input
            value={values.nickname}
            placeholder={t("people-nickname")}
            onChange={(event) => set({ nickname: event.target.value })}
          />
        </label>
      </div>
      <fieldset className="field">
        <legend>{t("people-gender")}</legend>
        <div className="tree-add-radios">
          {(
            [
              ["male", "people-gender-male"],
              ["female", "people-gender-female"],
              ["", "people-gender-none"],
            ] as const
          ).map(([value, label]) => (
            <label key={label} className="check">
              <input
                type="radio"
                name="person-create-gender"
                checked={values.gender === value}
                onChange={() => set({ gender: value })}
              />
              <GenderMark gender={value || null} />
              <span>{t(label)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="field">
        <legend>{t("people-status")}</legend>
        <div className="tree-add-radios">
          {(
            [
              ["living", "people-status-living"],
              ["deceased", "people-status-deceased"],
              ["unknown", "people-status-unknown"],
            ] as const
          ).map(([value, label]) => (
            <label key={label} className="check">
              <input
                type="radio"
                name="person-create-status"
                checked={values.status === value}
                onChange={() => setLifeStatus(value)}
              />
              <span>{t(label)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <span>{t("people-birth")}</span>
        <div className="tree-add-life">
          <PartialDatePicker
            value={values.birth}
            onChange={(birth) => set({ birth })}
            maxYear={THIS_YEAR}
          />
          <input
            placeholder={t("people-place")}
            value={values.birthPlace}
            onChange={(event) => set({ birthPlace: event.target.value })}
          />
        </div>
      </div>
      <div className="field">
        <span>{t("people-death")}</span>
        <div className="tree-add-life">
          <PartialDatePicker
            value={values.death}
            onChange={(death) => set({ death })}
            disabled={!deathEnabled}
            maxYear={THIS_YEAR}
          />
          <input
            placeholder={t("people-place")}
            value={values.deathPlace}
            disabled={!deathEnabled}
            onChange={(event) => set({ deathPlace: event.target.value })}
          />
        </div>
      </div>
    </>
  );
}
