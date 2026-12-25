import { save } from "@tauri-apps/plugin-dialog";
import { useEffect, useState } from "react";

import {
  api,
  type FamilyTree,
  type PersonSummary,
  type SiblingOrder,
  type TreeMode,
  type TreeView,
} from "../api";
import { kinshipLabel } from "../kinship";
import { useT } from "../i18n";
import { personLabel } from "../personLabel";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { FamilyBoard } from "./FamilyBoard";
import { PersonPicker } from "./PersonPicker";

const VIEWS = ["full", "hourglass", "ancestors", "descendants"] as const;

interface Props {
  profileId: string;
  focusId: string | null;
  cursorZoom: boolean;
  defaultMode: TreeView;
  defaultDepth: number;
  defaultShowPartners: boolean;
  defaultPartnerOfCenter: boolean;
  siblingOrder: SiblingOrder;
  showKinship: boolean;
  onOpenPerson: (id: string) => void;
}

export function TreeSection({
  profileId,
  focusId,
  cursorZoom,
  defaultMode,
  defaultDepth,
  defaultShowPartners,
  defaultPartnerOfCenter,
  siblingOrder,
  showKinship,
  onOpenPerson,
}: Props) {
  const t = useT();
  const { run, error } = useAction();
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const [thumbs, setThumbs] = useState("");
  const [me, setMe] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(focusId);
  const [seenFocus, setSeenFocus] = useState(focusId);
  const [mode, setMode] = useState<TreeMode>(defaultMode);
  const [depth, setDepth] = useState(defaultDepth > 0 ? defaultDepth : 3);
  const [everyone, setEveryone] = useState(defaultDepth === 0);
  const [partnerOfCenter, setPartnerOfCenter] = useState(defaultPartnerOfCenter);
  const [showPartners, setShowPartners] = useState(defaultShowPartners);
  const [tree, setTree] = useState<FamilyTree | null>(null);
  const [revision, setRevision] = useState(0);
  const [picker, setPicker] = useState<null | "focus" | "from" | "to">(null);
  const [panel, setPanel] = useState<null | "related" | "settings">(null);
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
    void api
      .familyTree(focus, mode, everyone ? 0 : depth, {
        partnerOfCenter,
        showPartners,
      })
      .then((value) => {
        if (!cancelled) setTree(value);
      });
    return () => {
      cancelled = true;
    };
  }, [focus, mode, depth, everyone, partnerOfCenter, showPartners, revision]);

  const reload = () => setRevision((current) => current + 1);
  const centered = people.find((person) => person.id === focus);
  const personButton = (id: string) => {
    const person = people.find((item) => item.id === id);
    return person ? personLabel(person) : t("tree-pick-search");
  };
  const togglePanel = (next: "related" | "settings") => {
    setPanel((current) => (current === next ? null : next));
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
          <button type="button" onClick={() => setPicker("focus")}>
            {centered ? personLabel(centered) : t("tree-pick")}
          </button>
        </label>
        <button
          type="button"
          className={panel === "related" ? "primary" : ""}
          onClick={() => togglePanel("related")}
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
            siblingOrder={siblingOrder}
            showKinship={showKinship}
            onOpenPerson={onOpenPerson}
            onFocusPerson={setPicked}
            onChanged={reload}
            zoomAfter={
              <button
                type="button"
                className={panel === "settings" ? "primary icon-button" : "icon-button"}
                aria-label={t("tree-settings")}
                title={t("tree-settings")}
                onClick={() => togglePanel("settings")}
              >
                <SettingsGearIcon />
              </button>
            }
          />
        )}
        {panel === "settings" && (
          <aside className="side-panel">
            <header className="side-panel-header">
              <h3>{t("tree-settings")}</h3>
              <ClosePanelButton onClick={() => setPanel(null)} />
            </header>
            <div className="tree-show-options">
              <label className="check" title={t("tree-show-partners-hint")}>
                <input
                  type="checkbox"
                  checked={showPartners}
                  onChange={(event) => setShowPartners(event.target.checked)}
                />
                <span>{t("tree-show-partners")}</span>
              </label>
              <label className="check" title={t("tree-show-partner-hint")}>
                <input
                  type="checkbox"
                  checked={partnerOfCenter}
                  onChange={(event) => setPartnerOfCenter(event.target.checked)}
                />
                <span>{t("tree-show-partner")}</span>
              </label>
            </div>
          </aside>
        )}
        {panel === "related" && (
          <aside className="side-panel">
            <header className="side-panel-header">
              <h3>{t("tree-calculator")}</h3>
              <ClosePanelButton onClick={() => setPanel(null)} />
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
                <button type="button" onClick={() => setPicker("from")}>
                  {personButton(fromId)}
                </button>
              </label>
              <label className="field">
                <span>{t("tree-calculator-to")}</span>
                <button type="button" onClick={() => setPicker("to")}>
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
          label={picker === "focus" ? t("tree-pick") : t("people-search")}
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

function ClosePanelButton({ onClick }: { onClick: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      className="picker-close"
      aria-label={t("details-close")}
      title={t("details-close")}
      onClick={onClick}
    >
      <CloseIcon />
    </button>
  );
}

function CloseIcon() {
  return (
    <svg className="picker-close-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function SettingsGearIcon() {
  return (
    <svg className="profile-tree-icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}
