import { save } from "@tauri-apps/plugin-dialog";
import { useEffect, useState } from "react";

import { api, type FamilyTree, type PersonSummary, type TreeMode, type TreeView } from "../api";
import { kinshipLabel } from "../kinship";
import { useT } from "../i18n";
import { personLabel, personMatchesAnyName } from "../personLabel";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { FaceCrop } from "./FaceCrop";
import { FamilyBoard } from "./FamilyBoard";
import { PersonName } from "./PersonName";
import { Portrait } from "./Portrait";

const VIEWS = ["full", "hourglass", "ancestors", "descendants"] as const;

interface Props {
  profileId: string;
  focusId: string | null;
  cursorZoom: boolean;
  defaultMode: TreeView;
  onOpenPerson: (id: string) => void;
}

export function TreeSection({ profileId, focusId, cursorZoom, defaultMode, onOpenPerson }: Props) {
  const t = useT();
  const { run, error } = useAction();
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const [thumbs, setThumbs] = useState("");
  const [me, setMe] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(focusId);
  const [seenFocus, setSeenFocus] = useState(focusId);
  const [mode, setMode] = useState<TreeMode>(defaultMode);
  const [depth, setDepth] = useState(3);
  const [everyone, setEveryone] = useState(false);
  const [tree, setTree] = useState<FamilyTree | null>(null);
  const [revision, setRevision] = useState(0);
  const [picker, setPicker] = useState<null | "focus" | "from" | "to">(null);
  const [query, setQuery] = useState("");
  const [related, setRelated] = useState(false);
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
    void api.familyTree(focus, mode, everyone ? 0 : depth).then((value) => {
      if (!cancelled) setTree(value);
    });
    return () => {
      cancelled = true;
    };
  }, [focus, mode, depth, everyone, revision]);

  const reload = () => setRevision((current) => current + 1);
  const centered = people.find((person) => person.id === focus);
  const personButton = (id: string) => {
    const person = people.find((item) => item.id === id);
    return person ? personLabel(person) : t("tree-pick-search");
  };

  return (
    <div className="tree-page">
      <div className="tree-toolbar">
        <select
          value={mode}
          title={t("tree-view-hint")}
          onChange={(event) => setMode(event.target.value as TreeMode)}
        >
          {VIEWS.map((item) => (
            <option key={item} value={item}>
              {t(`tree-${item}`)}
            </option>
          ))}
        </select>
        <label className="field inline">
          <span>{t("tree-generations")}</span>
          <select
            value={everyone ? "all" : String(depth)}
            onChange={(event) => {
              if (event.target.value === "all") {
                setEveryone(true);
                return;
              }
              setEveryone(false);
              setDepth(Number(event.target.value));
            }}
          >
            {[1, 2, 3, 4, 5, 6, 8].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
            <option value="all">{t("tree-generations-all")}</option>
          </select>
        </label>
        <label className="field inline" title={t("tree-pick-hint")}>
          <span>{t("tree-pick")}</span>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setPicker("focus");
            }}
          >
            {centered ? personLabel(centered) : t("tree-pick")}
          </button>
        </label>
        <button
          type="button"
          className={related ? "primary" : ""}
          onClick={() => setRelated((open) => !open)}
        >
          {t("tree-calculator")}
        </button>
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
      <div className="tree-stage">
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
            cursorZoom={cursorZoom}
            fit
            onOpenPerson={onOpenPerson}
            onFocusPerson={setPicked}
            onChanged={reload}
          />
        )}
        {related && (
          <aside className="side-panel">
            <header className="side-panel-header">
              <h3>{t("tree-calculator")}</h3>
              <button type="button" onClick={() => setRelated(false)}>
                {t("details-close")}
              </button>
            </header>
            <form
              className="tree-related"
              onSubmit={(event) => {
                event.preventDefault();
                if (!fromId || !toId) return;
                void run(async () => {
                  const report = await api.kinshipBetween(fromId, toId);
                  setCompared(
                    report.kinship ? kinshipLabel(t, report.kinship) : t("tree-unrelated"),
                  );
                });
              }}
            >
              <label className="field">
                <span>{t("tree-calculator-from")}</span>
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setPicker("from");
                  }}
                >
                  {personButton(fromId)}
                </button>
              </label>
              <label className="field">
                <span>{t("tree-calculator-to")}</span>
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setPicker("to");
                  }}
                >
                  {personButton(toId)}
                </button>
              </label>
              <button className="primary" disabled={!fromId || !toId}>
                {t("tree-calculator-go")}
              </button>
              {compared && <p>{compared}</p>}
            </form>
          </aside>
        )}
      </div>
      {picker && (
        <PersonPicker
          people={people}
          thumbnailsDir={thumbs}
          query={query}
          onQuery={setQuery}
          onClose={() => setPicker(null)}
          onPick={(id) => {
            if (picker === "from") setFromId(id);
            else if (picker === "to") setToId(id);
            else setPicked(id);
            setPicker(null);
          }}
        />
      )}
    </div>
  );
}

function PersonPicker({
  people,
  thumbnailsDir,
  query,
  onQuery,
  onClose,
  onPick,
}: {
  people: PersonSummary[];
  thumbnailsDir: string;
  query: string;
  onQuery: (value: string) => void;
  onClose: () => void;
  onPick: (id: string) => void;
}) {
  const t = useT();
  const matches = people.filter((person) => personMatchesAnyName(person, query));
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="tree-picker"
        role="dialog"
        aria-label={t("tree-pick")}
        onClick={(event) => event.stopPropagation()}
      >
        <input
          autoFocus
          value={query}
          placeholder={t("tree-pick-search")}
          onChange={(event) => onQuery(event.target.value)}
        />
        <div className="tree-picker-grid">
          {matches.map((person) => (
            <button key={person.id} type="button" onClick={() => onPick(person.id)}>
              {person.avatar ? (
                <FaceCrop
                  pictureId={person.avatar.pictureId}
                  thumbnailsDir={thumbnailsDir}
                  x={person.avatar.x}
                  y={person.avatar.y}
                  width={person.avatar.width}
                  height={person.avatar.height}
                  alt=""
                />
              ) : (
                <Portrait gender={person.gender} />
              )}
              <PersonName person={person} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
