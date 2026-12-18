import { useEffect, useRef, useState } from "react";

import {
  api,
  type FamilyTree,
  type PersonSummary,
  type RelationKind,
  type RelativeRole,
  type TreeLink,
  type TreePerson,
  type UnionKind,
} from "../api";
import { kinshipLabel } from "../kinship";
import { useT } from "../i18n";
import { findNamedPerson, joinedName } from "../personLabel";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { dismissPreviews, FaceCrop } from "./FaceCrop";
import { NameField } from "./NameField";
import { PersonName } from "./PersonName";

const NODE_W = 168;
const NODE_H = 196;
const PERSON_GAP = 36;
const FAMILY_GAP = 96;
const ROW_GAP = 64;
const ADD_ROLES = ["parent", "partner", "child", "sibling"] as const;

interface Props {
  tree: FamilyTree;
  thumbnailsDir: string;
  profileId: string;
  meId: string | null;
  people: PersonSummary[];
  compact?: boolean;
  /** `fill` gives the graph the page and opens the add form beside it. */
  layout?: "fill" | "stack";
  onOpenPerson: (id: string) => void;
  /** Rebuild the tree around this person, the same as the Show list. */
  onFocusPerson?: (id: string) => void;
  onChanged: () => void;
}

export function FamilyBoard({
  tree,
  thumbnailsDir,
  profileId,
  meId,
  people,
  compact = false,
  layout: frame = "stack",
  onOpenPerson,
  onFocusPerson,
  onChanged,
}: Props) {
  const t = useT();
  const [scale, setScale] = useState(compact ? 0.85 : 1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [collapsedUp, setCollapsedUp] = useState<Set<string>>(new Set());
  const [collapsedDown, setCollapsedDown] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState<{ personId: string; role: RelativeRole } | null>(null);
  const [unionId, setUnionId] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ personId: string; top: number; left: number } | null>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const [shownFocus, setShownFocus] = useState(tree.focusId);
  if (shownFocus !== tree.focusId) {
    setShownFocus(tree.focusId);
    setPan({ x: 0, y: 0 });
  }

  useEffect(() => {
    if (!menu) return;
    const close = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".tree-menu, .tree-plus")) return;
      setMenu(null);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [menu]);

  if (!tree.focusId || tree.people.length === 0) {
    return <p className="muted">{t("tree-empty")}</p>;
  }

  const visible = shownIds(tree, collapsedUp, collapsedDown);
  const peopleById = new Map(tree.people.map((person) => [person.id, person]));
  const positions = layout(
    tree.people.filter((person) => visible.has(person.id)),
    tree.links,
    tree.focusId,
  );
  centerOn(positions, tree.focusId);
  const parents = parentMap(tree.links);
  const children = childMap(tree.links);
  const unionLink = tree.links.find((link) => link.id === unionId);

  const toggle = (id: string, up: boolean) => {
    const update = (current: Set<string>) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    };
    if (up) setCollapsedUp(update);
    else setCollapsedDown(update);
  };

  const openMenu = (personId: string, anchor: HTMLElement) => {
    const rect = anchor.getBoundingClientRect();
    const height = 240;
    const top =
      rect.bottom + 6 + height > window.innerHeight
        ? Math.max(8, rect.top - height)
        : rect.bottom + 6;
    const left = Math.min(rect.left, window.innerWidth - 180);
    setMenu({ personId, top, left: Math.max(8, left) });
  };

  const boardClass = ["tree-board", frame, compact ? "compact" : ""].filter(Boolean).join(" ");

  return (
    <div className={boardClass}>
      <div
        className="tree-viewport"
        onWheel={(event) => {
          event.preventDefault();
          setScale((current) =>
            Math.min(2.2, Math.max(0.4, current * (event.deltaY > 0 ? 0.9 : 1.1))),
          );
        }}
        onPointerDown={(event) => {
          if ((event.target as HTMLElement).closest("button, input, select, a")) return;
          event.preventDefault();
          setMenu(null);
          drag.current = { x: event.clientX, y: event.clientY, px: pan.x, py: pan.y };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (!start) return;
          dismissPreviews();
          setPan({ x: start.px + event.clientX - start.x, y: start.py + event.clientY - start.y });
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
      >
        <div
          className="tree-canvas"
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})` }}
        >
          <svg
            className="tree-lines"
            viewBox="-8000 -8000 16000 16000"
            width={16000}
            height={16000}
            style={{ left: -8000, top: -8000 }}
          >
            {familyLines(tree.links, positions).map((line) => (
              <path
                key={line.id}
                d={line.d}
                className={line.partner ? "tree-link partner" : "tree-link"}
              />
            ))}
          </svg>
          {coupleMarks(tree.links, positions).map((mark) => (
            <button
              key={mark.id}
              type="button"
              className={mark.kind ? "tree-union" : "tree-union empty"}
              style={{ left: mark.x, top: mark.y }}
              aria-label={t(unionLabel(mark.kind))}
              title={t(unionLabel(mark.kind))}
              onClick={() => {
                setMenu(null);
                setAdding(null);
                setUnionId(mark.id);
              }}
            >
              <UnionIcon kind={mark.kind} />
              {mark.kind && mark.year != null && <span>{mark.year}</span>}
            </button>
          ))}
          {[...positions].map(([id, point]) => {
            const person = peopleById.get(id);
            if (!person) return null;
            const hasParents = (parents.get(id) ?? []).length > 0;
            const hasChildren = (children.get(id) ?? []).length > 0;
            const years = lifeYears(person, t("tree-present"));
            const age = lifeAge(person);
            return (
              <article key={id} className="tree-node" style={{ left: point.x, top: point.y }}>
                {hasParents && (
                  <button
                    type="button"
                    className="tree-branch"
                    aria-label={t(collapsedUp.has(id) ? "tree-expand" : "tree-collapse")}
                    title={t(collapsedUp.has(id) ? "tree-expand" : "tree-collapse")}
                    onClick={() => toggle(id, true)}
                  >
                    <BranchIcon open={!collapsedUp.has(id)} up />
                  </button>
                )}
                <div className="tree-card">
                  <button
                    type="button"
                    className="tree-photo"
                    aria-label={t("tree-center")}
                    onClick={() => {
                      dismissPreviews();
                      if (onFocusPerson && id !== tree.focusId) {
                        onFocusPerson(id);
                        return;
                      }
                      setPan({ x: -point.x * scale, y: -point.y * scale });
                    }}
                  >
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
                      <div className="thumb placeholder" />
                    )}
                  </button>
                  <span className="tree-name-row">
                    <button type="button" className="tree-name" onClick={() => onOpenPerson(id)}>
                      <PersonName person={person} />
                    </button>
                    <GenderMark gender={person.gender} />
                  </span>
                  {years && <span className="muted tree-years">{years}</span>}
                  {age != null && (
                    <span className="muted tree-years">{t("tree-age", { years: age })}</span>
                  )}
                  {person.kinship && (
                    <span className="tree-kin">{kinshipLabel(t, person.kinship)}</span>
                  )}
                  <button
                    type="button"
                    className="tree-plus"
                    aria-haspopup="menu"
                    aria-expanded={menu?.personId === id}
                    aria-label={t("tree-add-menu")}
                    onClick={(event) => {
                      if (menu?.personId === id) {
                        setMenu(null);
                        return;
                      }
                      openMenu(id, event.currentTarget);
                    }}
                  >
                    +
                  </button>
                </div>
                {hasChildren && (
                  <button
                    type="button"
                    className="tree-branch"
                    aria-label={t(collapsedDown.has(id) ? "tree-expand" : "tree-collapse")}
                    title={t(collapsedDown.has(id) ? "tree-expand" : "tree-collapse")}
                    onClick={() => toggle(id, false)}
                  >
                    <BranchIcon open={!collapsedDown.has(id)} up={false} />
                  </button>
                )}
              </article>
            );
          })}
        </div>
        <div className="tree-zoom">
          <button
            type="button"
            onClick={() => setScale((current) => Math.min(2.2, current * 1.15))}
          >
            {t("tree-zoom-in")}
          </button>
          <button
            type="button"
            onClick={() => setScale((current) => Math.max(0.4, current / 1.15))}
          >
            {t("tree-zoom-out")}
          </button>
        </div>
      </div>
      {menu && (
        <div className="tree-menu" role="menu" style={{ top: menu.top, left: menu.left }}>
          {ADD_ROLES.map((role) => (
            <button
              key={role}
              type="button"
              role="menuitem"
              onClick={() => {
                setUnionId(null);
                setAdding({ personId: menu.personId, role });
                setMenu(null);
              }}
            >
              {t(`tree-add-${role}`)}
            </button>
          ))}
          {profileId && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const personId = menu.personId;
                setMenu(null);
                void api.setMe(profileId, meId === personId ? null : personId).then(onChanged);
              }}
            >
              {t(meId === menu.personId ? "people-me-clear" : "people-me")}
            </button>
          )}
        </div>
      )}
      {unionLink && (
        <UnionForm
          link={unionLink}
          panel={frame === "fill"}
          onClose={() => setUnionId(null)}
          onSaved={() => {
            setUnionId(null);
            onChanged();
          }}
        />
      )}
      {adding && (
        <AddRelativeForm
          key={`${adding.personId}:${adding.role}`}
          focusId={adding.personId}
          role={adding.role}
          people={people}
          links={tree.links}
          thumbnailsDir={thumbnailsDir}
          panel={frame === "fill"}
          onClose={() => setAdding(null)}
          onSaved={() => {
            setAdding(null);
            onChanged();
          }}
        />
      )}
    </div>
  );
}

export function AddRelativeForm({
  focusId,
  role,
  people,
  links,
  thumbnailsDir,
  panel = false,
  onClose,
  onSaved,
}: {
  focusId: string;
  role: RelativeRole;
  people: PersonSummary[];
  links: TreeLink[];
  thumbnailsDir: string;
  panel?: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useT();
  const { run, busy, error } = useAction();
  const [otherId, setOtherId] = useState<string | null>(null);
  const [given, setGiven] = useState("");
  const [family, setFamily] = useState("");
  const [variant, setVariant] = useState("biological");
  const [startYear, setStartYear] = useState("");
  const [endYear, setEndYear] = useState("");
  const [unionKind, setUnionKind] = useState<"" | UnionKind>("");
  const suggestions = linkSuggestions(role, focusId, links, people);

  const pick = (person: PersonSummary) => {
    setOtherId(person.id);
    setGiven(person.givenName ?? person.displayName);
    setFamily(person.familyName ?? "");
  };

  const save = () =>
    void run(async () => {
      const year = (value: string) => {
        const parsed = Number(value);
        return value.trim() && Number.isInteger(parsed) ? parsed : null;
      };
      const start = year(startYear);
      const end = year(endYear);
      const joined = joinedName(given, family);
      const chosen =
        otherId ??
        findNamedPerson(people, given, family)?.id ??
        (joined
          ? (
              await api.savePerson(null, {
                displayName: joined,
                givenName: given.trim() || null,
                familyName: family.trim() || null,
                maidenName: null,
                nicknames: [],
                gender: null,
                birth: null,
                birthPlace: null,
                death: null,
                deathPlace: null,
                notes: null,
              })
            ).id
          : null);
      if (!chosen) return;
      await api.addRelative({
        focusId,
        otherId: chosen,
        name: null,
        role,
        kind: kindFor(role, variant),
        start: start === null ? null : { precision: "year", year: start },
        end: end === null ? null : { precision: "year", year: end },
        unionKind: role === "partner" && unionKind ? unionKind : null,
      });
      onSaved();
    });

  return (
    <form
      className={panel ? "side-panel tree-editor" : "tree-add"}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div className={panel ? "side-panel-header" : undefined}>
        <h3>{t("tree-add-title")}</h3>
        {panel && (
          <button type="button" onClick={onClose}>
            {t("details-close")}
          </button>
        )}
      </div>
      {suggestions.length > 0 && (
        <div className="field">
          <span>{t("tree-add-suggested")}</span>
          <div className="tree-suggest">
            {suggestions.map((person) => (
              <button
                key={person.id}
                type="button"
                className={
                  person.id === otherId ? "tree-suggest-person selected" : "tree-suggest-person"
                }
                onClick={() => pick(person)}
              >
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
                  <span className="thumb placeholder" />
                )}
                <PersonName person={person} />
              </button>
            ))}
          </div>
        </div>
      )}
      <label className="field">
        <span>{t("people-given")}</span>
        <NameField
          part="given"
          value={given}
          people={people.filter((person) => person.id !== focusId)}
          placeholder={t("people-given")}
          thumbnailsDir={thumbnailsDir}
          onChange={(value) => {
            setGiven(value);
            setOtherId(null);
          }}
          onPick={pick}
        />
      </label>
      <label className="field">
        <span>{t("people-family")}</span>
        <NameField
          part="family"
          value={family}
          people={people.filter((person) => person.id !== focusId)}
          placeholder={t("people-family")}
          thumbnailsDir={thumbnailsDir}
          onChange={(value) => {
            setFamily(value);
            setOtherId(null);
          }}
          onPick={pick}
        />
      </label>
      {role === "sibling" ? (
        <label className="field">
          <span>{t("tree-add-sibling")}</span>
          <select value={variant} onChange={(event) => setVariant(event.target.value)}>
            <option value="biological">{t("tree-add-full")}</option>
            <option value="half">{t("tree-add-half")}</option>
          </select>
        </label>
      ) : role !== "partner" ? (
        <label className="field">
          <span>{t("tree-add-parent")}</span>
          <select value={variant} onChange={(event) => setVariant(event.target.value)}>
            <option value="biological">{t("tree-add-biological")}</option>
            <option value="adoptive">{t("tree-add-adoptive")}</option>
            <option value="step">{t("tree-add-step")}</option>
          </select>
        </label>
      ) : (
        <div className="field-row">
          <label className="field">
            <span>{t("tree-union")}</span>
            <select
              value={unionKind}
              onChange={(event) => setUnionKind(event.target.value as "" | UnionKind)}
            >
              <option value="">{t("tree-union-none")}</option>
              <option value="marriage">{t("tree-union-marriage")}</option>
              <option value="pacs">{t("tree-union-pacs")}</option>
            </select>
          </label>
          <label className="field">
            <span>{t("tree-add-start")}</span>
            <input value={startYear} onChange={(event) => setStartYear(event.target.value)} />
          </label>
          <label className="field">
            <span>{t("tree-add-end")}</span>
            <input value={endYear} onChange={(event) => setEndYear(event.target.value)} />
          </label>
        </div>
      )}
      {error && <ErrorText error={error} />}
      <div className="field-row">
        <button className="primary" disabled={busy || (!otherId && !joinedName(given, family))}>
          {t("tree-add-save")}
        </button>
        {!panel && (
          <button type="button" onClick={onClose}>
            {t("details-close")}
          </button>
        )}
      </div>
    </form>
  );
}

function UnionForm({
  link,
  panel = false,
  onClose,
  onSaved,
}: {
  link: TreeLink;
  panel?: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useT();
  const { run, busy, error } = useAction();
  const [kind, setKind] = useState<"" | UnionKind>(link.unionKind ?? "");
  const [year, setYear] = useState(link.unionYear == null ? "" : String(link.unionYear));

  const save = () =>
    void run(async () => {
      const parsed = Number(year);
      const start = year.trim() && Number.isInteger(parsed) ? parsed : null;
      await api.setPartnership({
        id: link.id,
        unionKind: kind || null,
        start: start === null ? null : { precision: "year", year: start },
      });
      onSaved();
    });

  return (
    <form
      className={panel ? "side-panel tree-editor" : "tree-add"}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div className={panel ? "side-panel-header" : undefined}>
        <h3>{t("tree-union")}</h3>
        {panel && (
          <button type="button" onClick={onClose}>
            {t("details-close")}
          </button>
        )}
      </div>
      <label className="field">
        <span>{t("tree-union")}</span>
        <select value={kind} onChange={(event) => setKind(event.target.value as "" | UnionKind)}>
          <option value="">{t("tree-union-none")}</option>
          <option value="marriage">{t("tree-union-marriage")}</option>
          <option value="pacs">{t("tree-union-pacs")}</option>
        </select>
      </label>
      <label className="field">
        <span>{t("tree-union-year")}</span>
        <input value={year} onChange={(event) => setYear(event.target.value)} />
      </label>
      {error && <ErrorText error={error} />}
      <div className="field-row">
        <button className="primary" disabled={busy}>
          {t("tree-union-save")}
        </button>
        {!panel && (
          <button type="button" onClick={onClose}>
            {t("details-close")}
          </button>
        )}
      </div>
    </form>
  );
}

function GenderMark({ gender }: { gender: string | null }) {
  const t = useT();
  if (gender !== "female" && gender !== "male" && gender !== "other") return null;
  const mark = gender === "female" ? "♀" : gender === "male" ? "♂" : "⚬";
  return (
    <span className={`gender ${gender}`} title={t(`people-gender-${gender}`)}>
      {mark}
    </span>
  );
}

function linkSuggestions(
  role: RelativeRole,
  focusId: string,
  links: TreeLink[],
  people: PersonSummary[],
): PersonSummary[] {
  const byId = new Map(people.map((person) => [person.id, person]));
  const parentLike = (kind: TreeLink["kind"]) =>
    kind === "parent" || kind === "adoptiveParent" || kind === "stepParent";
  const other = (link: TreeLink, id: string) => (link.fromId === id ? link.toId : link.fromId);
  const ids = new Set<string>();
  const add = (id: string) => {
    if (id !== focusId && byId.has(id)) ids.add(id);
  };
  const partners = links
    .filter((link) => link.kind === "partner" && (link.fromId === focusId || link.toId === focusId))
    .map((link) => other(link, focusId));
  const parents = links
    .filter((link) => parentLike(link.kind) && link.toId === focusId)
    .map((link) => link.fromId);
  const children = links
    .filter((link) => parentLike(link.kind) && link.fromId === focusId)
    .map((link) => link.toId);
  if (role === "parent" || role === "partner") {
    for (const id of partners) add(id);
  }
  if (role === "sibling") {
    for (const parent of parents) {
      for (const link of links) {
        if (parentLike(link.kind) && link.fromId === parent) add(link.toId);
      }
    }
  }
  if (role === "child" || role === "partner") {
    for (const child of children) {
      for (const link of links) {
        if (parentLike(link.kind) && link.toId === child) add(link.fromId);
      }
    }
    for (const partner of partners) {
      for (const link of links) {
        if (parentLike(link.kind) && link.fromId === partner) add(link.toId);
      }
    }
  }
  const family = (byId.get(focusId)?.familyName ?? "").trim().toLocaleLowerCase();
  if (family) {
    for (const person of people) {
      if ((person.familyName ?? "").trim().toLocaleLowerCase() === family) add(person.id);
    }
  }
  return [...ids]
    .flatMap((id) => {
      const person = byId.get(id);
      return person ? [person] : [];
    })
    .slice(0, 6);
}

function kindFor(role: RelativeRole, variant: string): RelationKind {
  if (role === "partner") return "partner";
  if (role === "sibling") return variant === "half" ? "halfSibling" : "sibling";
  if (variant === "adoptive") return "adoptiveParent";
  if (variant === "step") return "stepParent";
  return "parent";
}

function lifeYears(person: TreePerson, present: string): string {
  const { birthYear, deathYear } = person;
  if (birthYear != null && deathYear != null) return `${birthYear} - ${deathYear}`;
  if (birthYear != null) return `${birthYear} - ${present}`;
  if (deathYear != null) return `${deathYear}`;
  return "";
}

/** Years lived so far, or the age at death. Year precision only. */
function lifeAge(person: TreePerson): number | null {
  if (person.birthYear == null) return null;
  const end = person.deathYear ?? new Date().getFullYear();
  const age = end - person.birthYear;
  if (age < 0 || age > 130) return null;
  return age;
}

function ends(values: number[]): { first: number; last: number } | null {
  const sorted = [...values].sort((a, b) => a - b);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (first === undefined || last === undefined) return null;
  return { first, last };
}

function BranchIcon({ open, up }: { open: boolean; up: boolean }) {
  return (
    <svg className="branch-icon" viewBox="0 0 24 24" aria-hidden="true">
      {open ? <path d={up ? "M6 14l6-6 6 6" : "M6 10l6 6 6-6"} /> : <path d="M12 6v12M6 12h12" />}
    </svg>
  );
}

function coupleMarks(
  links: TreeLink[],
  positions: Map<string, { x: number; y: number }>,
): { id: string; x: number; y: number; kind: UnionKind | null; year: number | null }[] {
  const half = NODE_H / 2;
  const at = (id: string) => positions.get(id);
  const marks = [];
  for (const link of links) {
    if (link.kind !== "partner") continue;
    const from = at(link.fromId);
    const to = at(link.toId);
    if (!from || !to) continue;
    const childYs: number[] = [];
    const seen = new Set<string>();
    for (const item of links) {
      if (!directed(item.kind) || seen.has(item.toId)) continue;
      const parentIds = links
        .filter((other) => directed(other.kind) && other.toId === item.toId && at(other.fromId))
        .map((other) => other.fromId);
      if (!parentIds.includes(link.fromId) || !parentIds.includes(link.toId)) continue;
      const point = at(item.toId);
      if (!point) continue;
      seen.add(item.toId);
      childYs.push(point.y);
    }
    const parentBottom = Math.max(from.y, to.y) + half;
    const y =
      childYs.length === 0
        ? parentBottom + 16
        : parentBottom + Math.max(Math.min(...childYs) - half - parentBottom, 24) / 3;
    marks.push({
      id: link.id,
      x: (from.x + to.x) / 2,
      y,
      kind: link.unionKind,
      year: link.unionYear,
    });
  }
  return marks;
}

function unionLabel(kind: UnionKind | null): string {
  if (kind === "marriage") return "tree-union-marriage";
  if (kind === "pacs") return "tree-union-pacs";
  return "tree-union-none";
}

function UnionIcon({ kind }: { kind: UnionKind | null }) {
  if (kind === "marriage") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="9" cy="12" r="4.5" />
        <circle cx="15" cy="12" r="4.5" />
      </svg>
    );
  }
  if (kind === "pacs") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 3.5h7l4 4V20.5H7z" />
        <path d="M14 3.5v4h4" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 6v12M6 12h12" />
    </svg>
  );
}

/** Couple bar under the parents, then one rail the children hang from. */
function familyLines(
  links: TreeLink[],
  positions: Map<string, { x: number; y: number }>,
): { id: string; d: string; partner: boolean }[] {
  const half = NODE_H / 2;
  const at = (id: string) => positions.get(id);
  const groups = new Map<string, { parents: string[]; children: string[] }>();
  for (const link of links) {
    if (!directed(link.kind) || !at(link.fromId) || !at(link.toId)) continue;
    const parents = links
      .filter((item) => directed(item.kind) && item.toId === link.toId && at(item.fromId))
      .map((item) => item.fromId)
      .sort();
    const key = parents.join("|");
    const group = groups.get(key) ?? { parents, children: [] };
    if (!group.children.includes(link.toId)) group.children.push(link.toId);
    groups.set(key, group);
  }

  const joined = new Set<string>();
  const lines: { id: string; d: string; partner: boolean }[] = [];
  for (const [key, group] of groups) {
    const parents = group.parents.flatMap((id) => {
      const point = at(id);
      return point ? [point] : [];
    });
    const children = group.children.flatMap((id) => {
      const point = at(id);
      return point ? [point] : [];
    });
    if (parents.length === 0 || children.length === 0) continue;
    const parentBottom = Math.max(...parents.map((point) => point.y)) + half;
    const childTop = Math.min(...children.map((point) => point.y)) - half;
    const gap = Math.max(childTop - parentBottom, 24);
    const joinY = parentBottom + gap / 3;
    const railY = childTop - gap / 3;
    const parentSpan = ends(parents.map((point) => point.x));
    const childSpan = ends(children.map((point) => point.x));
    if (!parentSpan || !childSpan) continue;
    const parts: string[] = [];
    for (const point of parents) parts.push(`M ${point.x} ${point.y + half} V ${joinY}`);
    const parentMid = (parentSpan.first + parentSpan.last) / 2;
    if (parentSpan.first !== parentSpan.last) {
      parts.push(`M ${parentSpan.first} ${joinY} H ${parentSpan.last}`);
    }
    parts.push(`M ${parentMid} ${joinY} V ${railY}`);
    if (childSpan.first !== childSpan.last || childSpan.first !== parentMid) {
      const left = Math.min(childSpan.first, parentMid);
      const right = Math.max(childSpan.last, parentMid);
      parts.push(`M ${left} ${railY} H ${right}`);
    }
    for (const point of children) parts.push(`M ${point.x} ${railY} V ${point.y - half}`);
    if (group.parents.length > 1) joined.add([...group.parents].sort().join("|"));
    lines.push({ id: key, d: parts.join(" "), partner: false });
  }

  for (const link of links) {
    if (link.kind !== "partner") continue;
    const from = at(link.fromId);
    const to = at(link.toId);
    if (!from || !to) continue;
    const pair = [link.fromId, link.toId].sort().join("|");
    if (joined.has(pair)) continue;
    const y = Math.max(from.y, to.y) + half + 16;
    lines.push({
      id: link.id,
      d: `M ${from.x} ${from.y + half} V ${y} H ${to.x} V ${to.y + half}`,
      partner: true,
    });
  }
  return lines;
}

function shownIds(
  tree: FamilyTree,
  collapsedUp: Set<string>,
  collapsedDown: Set<string>,
): Set<string> {
  const focus = tree.focusId;
  if (!focus) return new Set();
  const parents = parentMap(tree.links);
  const children = childMap(tree.links);
  const show = new Set<string>([focus]);
  const walk = (next: Map<string, string[]>, blocked: Set<string>) => {
    let frontier = [focus];
    const guard = new Set([focus]);
    for (let step = 0; step < 8 && frontier.length > 0; step += 1) {
      const following: string[] = [];
      for (const id of frontier) {
        if (blocked.has(id)) continue;
        for (const relative of next.get(id) ?? []) {
          if (guard.has(relative)) continue;
          guard.add(relative);
          show.add(relative);
          following.push(relative);
        }
      }
      frontier = following;
    }
  };
  walk(parents, collapsedUp);
  walk(children, collapsedDown);
  for (const parent of parents.get(focus) ?? []) {
    for (const child of children.get(parent) ?? []) show.add(child);
  }
  for (const link of tree.links) {
    if (link.kind !== "sibling" && link.kind !== "halfSibling") continue;
    if (link.fromId === focus) show.add(link.toId);
    if (link.toId === focus) show.add(link.fromId);
  }
  const parentsOfFocus = (parents.get(focus) ?? []).filter((id) => show.has(id));
  const aunts = new Set<string>();
  for (const parent of parentsOfFocus) {
    for (const grand of parents.get(parent) ?? []) {
      if (!show.has(grand) || collapsedDown.has(grand)) continue;
      for (const child of children.get(grand) ?? []) {
        if (child !== focus && !parentsOfFocus.includes(child)) aunts.add(child);
      }
    }
  }
  for (const aunt of aunts) show.add(aunt);
  const lateral = new Set<string>(aunts);
  for (const parent of parentsOfFocus) {
    for (const child of children.get(parent) ?? []) {
      if (child !== focus && show.has(child)) lateral.add(child);
    }
  }
  for (const person of lateral) {
    if (collapsedDown.has(person)) continue;
    for (const child of children.get(person) ?? []) show.add(child);
  }
  for (const link of tree.links) {
    if (link.kind !== "partner") continue;
    if (show.has(link.fromId)) show.add(link.toId);
    if (show.has(link.toId)) show.add(link.fromId);
  }
  return show;
}

function parentMap(links: TreeLink[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const link of links) {
    if (!directed(link.kind)) continue;
    const list = map.get(link.toId) ?? [];
    list.push(link.fromId);
    map.set(link.toId, list);
  }
  return map;
}

function childMap(links: TreeLink[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const link of links) {
    if (!directed(link.kind)) continue;
    const list = map.get(link.fromId) ?? [];
    list.push(link.toId);
    map.set(link.fromId, list);
  }
  return map;
}

function directed(kind: RelationKind): boolean {
  return kind === "parent" || kind === "adoptiveParent" || kind === "stepParent";
}

function layout(
  people: TreePerson[],
  links: TreeLink[],
  focus: string,
): Map<string, { x: number; y: number }> {
  const parents = parentMap(links);
  const children = childMap(links);
  const partners = new Map<string, string[]>();
  for (const link of links) {
    if (link.kind !== "partner") continue;
    partners.set(link.fromId, [...(partners.get(link.fromId) ?? []), link.toId]);
    partners.set(link.toId, [...(partners.get(link.toId) ?? []), link.fromId]);
  }
  const generation = new Map<string, number>([[focus, 0]]);
  const queue = [focus];
  while (queue.length > 0) {
    const id = queue.shift();
    if (!id) break;
    const level = generation.get(id) ?? 0;
    for (const parent of parents.get(id) ?? []) {
      if (!generation.has(parent)) {
        generation.set(parent, level - 1);
        queue.push(parent);
      }
    }
    for (const child of children.get(id) ?? []) {
      if (!generation.has(child)) {
        generation.set(child, level + 1);
        queue.push(child);
      }
    }
  }
  for (const person of people) {
    if (generation.has(person.id)) continue;
    const partner = (partners.get(person.id) ?? []).find((id) => generation.has(id));
    generation.set(person.id, partner ? (generation.get(partner) ?? 0) : 0);
  }
  const names = new Map(people.map((person) => [person.id, person.displayName]));
  const rows = new Map<number, string[]>();
  for (const person of people) {
    const level = generation.get(person.id) ?? 0;
    rows.set(level, [...(rows.get(level) ?? []), person.id]);
  }
  const levels = [...rows.keys()];
  const ordered = [
    ...levels.filter((level) => level === 0),
    ...levels.filter((level) => level < 0).sort((a, b) => b - a),
    ...levels.filter((level) => level > 0).sort((a, b) => a - b),
  ];
  for (const level of ordered) {
    const row = rows.get(level) ?? [];
    row.sort((a, b) => (names.get(a) ?? "").localeCompare(names.get(b) ?? ""));
    if (level > 0) {
      row.sort(
        (a, b) =>
          rank(parents.get(a) ?? [], rows.get(level - 1) ?? []) -
          rank(parents.get(b) ?? [], rows.get(level - 1) ?? []),
      );
    }
    if (level < 0) {
      row.sort(
        (a, b) =>
          rank(children.get(a) ?? [], rows.get(level + 1) ?? []) -
          rank(children.get(b) ?? [], rows.get(level + 1) ?? []),
      );
    }
    rows.set(level, cluster(row, partners));
  }
  const widthOf = new Map<string, number>();
  const measure = (unit: string[], level: number): number => {
    const key = unitKey(unit);
    const cached = widthOf.get(key);
    if (cached != null) return cached;
    const kids = childUnits(unit, level, rows, parents, partners);
    const kidsWidth = kids.reduce(
      (sum, kid, index) => sum + measure(kid, level + 1) + (index > 0 ? FAMILY_GAP : 0),
      0,
    );
    const own = unit.length * NODE_W + Math.max(0, unit.length - 1) * PERSON_GAP;
    const width = Math.max(own, kidsWidth);
    widthOf.set(key, width);
    return width;
  };

  const placed = new Map<string, { x: number; y: number }>();
  const place = (unit: string[], level: number, left: number) => {
    const width = measure(unit, level);
    const own = unit.length * NODE_W + Math.max(0, unit.length - 1) * PERSON_GAP;
    let x = left + (width - own) / 2 + NODE_W / 2;
    for (const id of unit) {
      if (!placed.has(id)) placed.set(id, { x, y: level * (NODE_H + ROW_GAP) });
      x += NODE_W + PERSON_GAP;
    }
    const kids = childUnits(unit, level, rows, parents, partners);
    const used = kids.reduce(
      (sum, kid, index) => sum + measure(kid, level + 1) + (index > 0 ? FAMILY_GAP : 0),
      0,
    );
    let childLeft = left + (width - used) / 2;
    for (const kid of kids) {
      place(kid, level + 1, childLeft);
      childLeft += measure(kid, level + 1) + FAMILY_GAP;
    }
  };

  const top = Math.min(...levels);
  const topUnits = unitsOf(rows.get(top) ?? [], partners);
  const total = topUnits.reduce(
    (sum, unit, index) => sum + measure(unit, top) + (index > 0 ? FAMILY_GAP : 0),
    0,
  );
  let left = -total / 2;
  for (const unit of topUnits) {
    place(unit, top, left);
    left += measure(unit, top) + FAMILY_GAP;
  }
  for (const level of [...rows.keys()].sort((a, b) => a - b)) {
    for (const unit of unitsOf(rows.get(level) ?? [], partners)) {
      if (unit.some((id) => placed.has(id))) continue;
      const edge = Math.max(0, ...[...placed.values()].map((point) => point.x));
      place(unit, level, edge + FAMILY_GAP);
    }
  }
  return placed;
}

function unitsOf(ids: string[], partners: Map<string, string[]>): string[][] {
  const inRow = new Set(ids);
  const seen = new Set<string>();
  const units: string[][] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    const unit = [id];
    seen.add(id);
    for (const partner of partners.get(id) ?? []) {
      if (!inRow.has(partner) || seen.has(partner)) continue;
      unit.push(partner);
      seen.add(partner);
    }
    units.push(unit);
  }
  return units;
}

function unitKey(unit: string[]): string {
  return [...unit].sort().join("|");
}

function childUnits(
  unit: string[],
  level: number,
  rows: Map<number, string[]>,
  parents: Map<string, string[]>,
  partners: Map<string, string[]>,
): string[][] {
  const next = rows.get(level + 1) ?? [];
  const key = unitKey(unit);
  return unitsOf(next, partners).filter((candidate) =>
    candidate.some((id) => ownerKey(id, level + 1, rows, parents, partners) === key),
  );
}

function ownerKey(
  id: string,
  level: number,
  rows: Map<number, string[]>,
  parents: Map<string, string[]>,
  partners: Map<string, string[]>,
  seen = new Set<string>(),
): string | null {
  if (seen.has(id)) return null;
  seen.add(id);
  const previous = unitsOf(rows.get(level - 1) ?? [], partners);
  const parentIds = parents.get(id) ?? [];
  for (const parentUnit of previous) {
    if (parentUnit.some((parent) => parentIds.includes(parent))) return unitKey(parentUnit);
  }
  for (const partner of partners.get(id) ?? []) {
    const via = ownerKey(partner, level, rows, parents, partners, seen);
    if (via) return via;
  }
  return null;
}

function centerOn(positions: Map<string, { x: number; y: number }>, focusId: string): void {
  const origin = positions.get(focusId);
  if (!origin || (origin.x === 0 && origin.y === 0)) return;
  const { x, y } = origin;
  for (const point of positions.values()) {
    point.x -= x;
    point.y -= y;
  }
}

function rank(relatives: string[], row: string[]): number {
  const indexes = relatives.map((id) => row.indexOf(id)).filter((index) => index >= 0);
  if (indexes.length === 0) return row.length;
  return indexes.reduce((sum, index) => sum + index, 0) / indexes.length;
}

function cluster(row: string[], partners: Map<string, string[]>): string[] {
  const placed: string[] = [];
  const seen = new Set<string>();
  for (const id of row) {
    if (seen.has(id)) continue;
    placed.push(id);
    seen.add(id);
    for (const partner of partners.get(id) ?? []) {
      if (!row.includes(partner) || seen.has(partner)) continue;
      placed.push(partner);
      seen.add(partner);
    }
  }
  return placed;
}
