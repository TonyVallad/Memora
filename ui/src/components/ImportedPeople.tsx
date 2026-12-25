import { useCallback, useEffect, useRef, useState } from "react";

import { api, type ImportedName, type PersonSummary } from "../api";
import { useT } from "../i18n";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { ImportStepBar, type ImportPhase } from "./ImportStepBar";

interface Props {
  batchId: string;
  onBack: () => void;
  onContinue: () => void;
  onGo: (phase: ImportPhase) => void;
  lastStep?: boolean;
}

/** Names already stored in the imported files, added or merged one person at a time. */
export function ImportedPeople({ batchId, onBack, onContinue, onGo, lastStep = false }: Props) {
  const t = useT();
  const [names, setNames] = useState<ImportedName[] | null>(null);
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const advanced = useRef(false);
  const { run, error } = useAction();

  const load = useCallback(() => {
    void api.importedNames(batchId).then(setNames);
    void api.listPeople().then((listed) => setPeople(listed.items));
  }, [batchId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!names || names.length > 0 || advanced.current) return;
    advanced.current = true;
    onContinue();
  }, [names, onContinue]);

  return (
    <div className="import-step">
      <div className="import-step-body">
        <h3>{t("import-people")}</h3>
        <p className="muted">{t("import-people-hint")}</p>
        {names === null && <p className="muted">{t("loading")}</p>}
        {names?.map((item) => (
          <NameCard
            key={item.id}
            item={item}
            people={people}
            onSaved={() => void run(async () => load())}
          />
        ))}
        <ErrorText error={error} />
      </div>
      <ImportStepBar
        onBack={onBack}
        actionLabel={t(lastStep ? "import-tag-done" : "import-continue")}
        onAction={onContinue}
        actionDisabled={names === null}
        current="people"
        onGo={onGo}
      />
    </div>
  );
}

function NameCard({
  item,
  people,
  onSaved,
}: {
  item: ImportedName;
  people: PersonSummary[];
  onSaved: () => void;
}) {
  const t = useT();
  const [order, setOrder] = useState(0);
  const [personId, setPersonId] = useState(item.matches[0]?.id ?? "");
  const others = people.filter((person) => !item.matches.some((match) => match.id === person.id));
  const listed = [
    ...item.matches.map((match) => people.find((person) => person.id === match.id) ?? null),
    ...others,
  ].filter((person): person is PersonSummary => person !== null);
  const existing = people.find((person) => person.id === personId);

  return (
    <section className="panel">
      <h3>{item.rawName}</h3>
      <p className="muted">{t("import-people-count", { count: item.pictures })}</p>
      {item.orders.length > 1 && (
        <label className="field">
          <span>{t("import-people-order")}</span>
          <select value={order} onChange={(event) => setOrder(Number(event.target.value))}>
            {item.orders.map((value, index) => (
              <option key={index} value={index}>
                {joined(value.given, value.family, item.rawName)}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        <span>{t("import-people-person")}</span>
        <select value={personId} onChange={(event) => setPersonId(event.target.value)}>
          <option value="">{t("import-people-new")}</option>
          {listed.map((person) => (
            <option key={person.id} value={person.id}>
              {person.displayName}
            </option>
          ))}
        </select>
      </label>
      <NameFields
        key={`${order}:${personId}`}
        item={item}
        order={order}
        personId={personId}
        existing={existing}
        onSaved={onSaved}
      />
    </section>
  );
}

function NameFields({
  item,
  order,
  personId,
  existing,
  onSaved,
}: {
  item: ImportedName;
  order: number;
  personId: string;
  existing: PersonSummary | undefined;
  onSaved: () => void;
}) {
  const t = useT();
  const { run, error, busy } = useAction();
  const file = item.orders[order] ?? { given: item.rawName, family: "" };
  const [capitalize, setCapitalize] = useState(true);
  const [given, setGiven] = useState(capitalizeFirst(file.given));
  const [family, setFamily] = useState(capitalizeFirst(file.family));
  const [display, setDisplay] = useState(
    joined(capitalizeFirst(file.given), capitalizeFirst(file.family), item.rawName),
  );
  const [givenChoice, setGivenChoice] = useState<Choice>(
    defaultChoice(existing?.givenName ?? "", file.given),
  );
  const [familyChoice, setFamilyChoice] = useState<Choice>(
    defaultChoice(existing?.familyName ?? "", file.family),
  );
  const [displayChoice, setDisplayChoice] = useState<Choice>(
    defaultChoice(existing?.displayName ?? "", joined(file.given, file.family, item.rawName)),
  );

  const save = () =>
    run(async () => {
      const creating = personId === "";
      await api.resolveImportedName({
        id: item.id,
        personId: creating ? null : personId,
        givenName: empty(creating ? given : picked(givenChoice, existing?.givenName ?? "", given)),
        familyName: empty(
          creating ? family : picked(familyChoice, existing?.familyName ?? "", family),
        ),
        displayName: creating
          ? display.trim() || joined(given, family, item.rawName)
          : picked(displayChoice, existing?.displayName ?? "", display),
      });
      onSaved();
    });

  const toggleCase = (on: boolean) => {
    const nextGiven = cased(on, given, file.given);
    const nextFamily = cased(on, family, file.family);
    const built = joined(given, family, item.rawName);
    const nextDisplay =
      display.trim() === built.trim()
        ? joined(nextGiven, nextFamily, item.rawName)
        : on
          ? capitalizeFirst(display)
          : display;
    setCapitalize(on);
    setGiven(nextGiven);
    setFamily(nextFamily);
    setDisplay(nextDisplay);
  };

  return (
    <>
      <label className="check">
        <input
          type="checkbox"
          checked={capitalize}
          disabled={busy}
          onChange={(event) => toggleCase(event.target.checked)}
        />
        <span>{t("import-people-capitalize")}</span>
      </label>
      {personId === "" ? (
        <>
          <label className="field">
            <span>{t("import-people-given")}</span>
            <input
              value={given}
              disabled={busy}
              onChange={(event) => {
                const next = typedName(event.target.value, capitalize);
                setGiven(next);
                setDisplay(joined(next, family, item.rawName));
              }}
            />
          </label>
          <label className="field">
            <span>{t("import-people-family")}</span>
            <input
              value={family}
              disabled={busy}
              onChange={(event) => {
                const next = typedName(event.target.value, capitalize);
                setFamily(next);
                setDisplay(joined(given, next, item.rawName));
              }}
            />
          </label>
          <label className="field">
            <span>{t("import-people-display")}</span>
            <input
              value={display}
              disabled={busy}
              onChange={(event) => setDisplay(event.target.value)}
            />
          </label>
        </>
      ) : (
        <>
          <FieldChoice
            label={t("import-people-given")}
            current={existing?.givenName ?? ""}
            file={given}
            value={givenChoice}
            onChange={setGivenChoice}
          />
          <FieldChoice
            label={t("import-people-family")}
            current={existing?.familyName ?? ""}
            file={family}
            value={familyChoice}
            onChange={setFamilyChoice}
          />
          <FieldChoice
            label={t("import-people-display")}
            current={existing?.displayName ?? ""}
            file={display}
            value={displayChoice}
            onChange={setDisplayChoice}
          />
        </>
      )}
      <div className="row">
        <button type="button" className="primary" disabled={busy} onClick={() => void save()}>
          {t("import-people-save")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(async () => api.skipImportedName(item.id).then(onSaved))}
        >
          {t("import-people-skip")}
        </button>
      </div>
      <ErrorText error={error} />
    </>
  );
}

type Choice = "current" | "file";

function FieldChoice({
  label,
  current,
  file,
  value,
  onChange,
}: {
  label: string;
  current: string;
  file: string;
  value: Choice;
  onChange: (value: Choice) => void;
}) {
  const t = useT();
  if (current.trim() === file.trim()) return null;
  return (
    <fieldset className="field">
      <legend>{label}</legend>
      <label className="check">
        <input type="radio" checked={value === "current"} onChange={() => onChange("current")} />
        <span>
          {t("import-people-keep", { value: current.trim() || t("import-people-blank") })}
        </span>
      </label>
      <label className="check">
        <input type="radio" checked={value === "file"} onChange={() => onChange("file")} />
        <span>
          {t("import-people-from-file", { value: file.trim() || t("import-people-blank") })}
        </span>
      </label>
    </fieldset>
  );
}

function defaultChoice(current: string, file: string): Choice {
  if (!current.trim() && file.trim()) return "file";
  return "current";
}

function picked(choice: Choice, current: string, file: string): string {
  return choice === "file" ? file : current;
}

function empty(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function capitalizeFirst(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return trimmed.charAt(0).toLocaleUpperCase() + trimmed.slice(1);
}

function typedName(value: string, capitalize: boolean): string {
  return capitalize ? capitalizeFirst(value) : value;
}

/** Keeps a hand-edited name, and otherwise follows the file's own letters. */
function cased(capitalize: boolean, current: string, file: string): string {
  if (capitalize) return capitalizeFirst(current);
  return current === capitalizeFirst(file) ? file : current;
}

function joined(given: string, family: string, raw: string): string {
  const name = [given, family]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");
  return name || raw;
}
