import { save } from "@tauri-apps/plugin-dialog";
import { useEffect, useState } from "react";

import { api, type FamilyTree, type PersonSummary, type TreeMode } from "../api";
import { kinshipLabel } from "../kinship";
import { useT } from "../i18n";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { FamilyBoard } from "./FamilyBoard";

interface Props {
  profileId: string;
  focusId: string | null;
  onOpenPerson: (id: string) => void;
}

export function TreeSection({ profileId, focusId, onOpenPerson }: Props) {
  const t = useT();
  const { run, error } = useAction();
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const [thumbs, setThumbs] = useState("");
  const [me, setMe] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(focusId);
  const [seenFocus, setSeenFocus] = useState(focusId);
  const [mode, setMode] = useState<TreeMode>("hourglass");
  const [depth, setDepth] = useState(3);
  const [tree, setTree] = useState<FamilyTree | null>(null);
  const [revision, setRevision] = useState(0);
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [compared, setCompared] = useState<string | null>(null);
  if (focusId !== seenFocus) {
    setSeenFocus(focusId);
    if (focusId) setPicked(focusId);
  }

  useEffect(() => {
    let cancelled = false;
    void api.getMe(profileId).then((id) => {
      if (!cancelled) setMe(id);
    });
    void api.listPeople().then((listed) => {
      if (cancelled) return;
      setPeople(listed.items);
      setThumbs(listed.thumbnailsDir);
    });
    return () => {
      cancelled = true;
    };
  }, [profileId, revision]);

  const focus = picked ?? me ?? people[0]?.id ?? null;

  useEffect(() => {
    if (!focus) return;
    let cancelled = false;
    void api.familyTree(focus, mode, depth).then((value) => {
      if (!cancelled) setTree(value);
    });
    return () => {
      cancelled = true;
    };
  }, [focus, mode, depth, revision]);

  const reload = () => setRevision((current) => current + 1);

  return (
    <div className="tree-page">
      <div className="tree-toolbar">
        {(["hourglass", "ancestors", "descendants"] as const).map((item) => (
          <button
            key={item}
            type="button"
            className={mode === item ? "primary" : ""}
            onClick={() => setMode(item)}
          >
            {t(`tree-${item}`)}
          </button>
        ))}
        <label className="field inline">
          <span>{t("tree-generations")}</span>
          <input
            type="number"
            min={1}
            max={6}
            value={depth}
            onChange={(event) =>
              setDepth(Math.min(6, Math.max(1, Number(event.target.value) || 1)))
            }
          />
        </label>
        <label className="field inline">
          <span>{t("tree-pick")}</span>
          <select value={focus ?? ""} onChange={(event) => setPicked(event.target.value || null)}>
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.displayName}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() =>
            void run(async () => {
              const path = await save({
                defaultPath: "memora-family.ged",
                filters: [{ name: "GEDCOM", extensions: ["ged"] }],
              });
              if (typeof path !== "string") return;
              await api.exportGedcom(path);
            })
          }
        >
          {t("tree-export")}
        </button>
      </div>
      {error && <ErrorText error={error} />}
      {!focus || !tree ? (
        <p className="muted">{t("tree-empty")}</p>
      ) : (
        <FamilyBoard
          tree={tree}
          thumbnailsDir={thumbs}
          profileId={profileId}
          meId={me}
          people={people}
          layout="fill"
          onOpenPerson={onOpenPerson}
          onFocusPerson={setPicked}
          onChanged={reload}
        />
      )}
      <form
        className="tree-calculator"
        onSubmit={(event) => {
          event.preventDefault();
          if (!fromId || !toId) return;
          void run(async () => {
            const report = await api.kinshipBetween(fromId, toId);
            setCompared(report.kinship ? kinshipLabel(t, report.kinship) : t("tree-unrelated"));
          });
        }}
      >
        <span className="tree-calculator-label">{t("tree-calculator")}</span>
        <label className="field">
          <span>{t("tree-calculator-from")}</span>
          <select value={fromId} onChange={(event) => setFromId(event.target.value)}>
            <option value="" />
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.displayName}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t("tree-calculator-to")}</span>
          <select value={toId} onChange={(event) => setToId(event.target.value)}>
            <option value="" />
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.displayName}
              </option>
            ))}
          </select>
        </label>
        <button className="primary" disabled={!fromId || !toId}>
          {t("tree-calculator-go")}
        </button>
        {compared && <p>{compared}</p>}
      </form>
    </div>
  );
}
