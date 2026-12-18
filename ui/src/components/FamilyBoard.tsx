import { useEffect, useRef, useState } from "react";

import {
  api,
  type FamilyTree,
  type PersonSummary,
  type RelationKind,
  type RelativeRole,
  type TreeLink,
  type TreePerson,
} from "../api";
import { kinshipLabel } from "../kinship";
import { useT } from "../i18n";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { FaceCrop } from "./FaceCrop";
import { PersonName } from "./PersonName";

const NODE_W = 168;
const NODE_H = 196;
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
  onChanged,
}: Props) {
  const t = useT();
  const [scale, setScale] = useState(compact ? 0.85 : 1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [collapsedUp, setCollapsedUp] = useState<Set<string>>(new Set());
  const [collapsedDown, setCollapsedDown] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState<{ personId: string; role: RelativeRole } | null>(null);
  const [menu, setMenu] = useState<{ personId: string; top: number; left: number } | null>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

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
  const parents = parentMap(tree.links);
  const children = childMap(tree.links);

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
          setMenu(null);
          drag.current = { x: event.clientX, y: event.clientY, px: pan.x, py: pan.y };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (!start) return;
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
          <svg className="tree-lines">
            {tree.links.map((link) => {
              const from = positions.get(link.fromId);
              const to = positions.get(link.toId);
              if (!from || !to) return null;
              const partner = link.kind === "partner";
              return (
                <line
                  key={link.id}
                  x1={from.x}
                  y1={partner ? from.y : from.y + NODE_H / 2}
                  x2={to.x}
                  y2={partner ? to.y : to.y - NODE_H / 2}
                  className={partner ? "tree-link partner" : "tree-link"}
                />
              );
            })}
          </svg>
          {[...positions].map(([id, point]) => {
            const person = peopleById.get(id);
            if (!person) return null;
            const hasParents = (parents.get(id) ?? []).length > 0;
            const hasChildren = (children.get(id) ?? []).length > 0;
            return (
              <article key={id} className="tree-node" style={{ left: point.x, top: point.y }}>
                {hasParents && (
                  <button type="button" className="tree-branch" onClick={() => toggle(id, true)}>
                    {t(collapsedUp.has(id) ? "tree-expand" : "tree-collapse")}
                  </button>
                )}
                <div className="tree-card">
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
                  <button type="button" className="tree-name" onClick={() => onOpenPerson(id)}>
                    <PersonName person={person} />
                  </button>
                  {lifeYears(person) && (
                    <span className="muted tree-years">{lifeYears(person)}</span>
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
                  <button type="button" className="tree-branch" onClick={() => toggle(id, false)}>
                    {t(collapsedDown.has(id) ? "tree-expand" : "tree-collapse")}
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
      {adding && (
        <AddRelativeForm
          key={`${adding.personId}:${adding.role}`}
          focusId={adding.personId}
          role={adding.role}
          people={people}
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
  panel = false,
  onClose,
  onSaved,
}: {
  focusId: string;
  role: RelativeRole;
  people: PersonSummary[];
  panel?: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useT();
  const { run, busy, error } = useAction();
  const [otherId, setOtherId] = useState("");
  const [name, setName] = useState("");
  const [variant, setVariant] = useState("biological");
  const [startYear, setStartYear] = useState("");
  const [endYear, setEndYear] = useState("");
  const choices = people.filter((person) => person.id !== focusId);

  const save = () =>
    void run(async () => {
      const year = (value: string) => {
        const parsed = Number(value);
        return value.trim() && Number.isInteger(parsed) ? parsed : null;
      };
      const start = year(startYear);
      const end = year(endYear);
      await api.addRelative({
        focusId,
        otherId: otherId || null,
        name: otherId ? null : name.trim(),
        role,
        kind: kindFor(role, variant),
        start: start === null ? null : { precision: "year", year: start },
        end: end === null ? null : { precision: "year", year: end },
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
      <label className="field">
        <span>{t("tree-add-existing")}</span>
        <select value={otherId} onChange={(event) => setOtherId(event.target.value)}>
          <option value="">{t("tree-add-new")}</option>
          {choices.map((person) => (
            <option key={person.id} value={person.id}>
              {person.displayName}
            </option>
          ))}
        </select>
      </label>
      {!otherId && (
        <label className="field">
          <span>{t("people-given")}</span>
          <input value={name} onChange={(event) => setName(event.target.value)} />
        </label>
      )}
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
        <button className="primary" disabled={busy || (!otherId && !name.trim())}>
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

function kindFor(role: RelativeRole, variant: string): RelationKind {
  if (role === "partner") return "partner";
  if (role === "sibling") return variant === "half" ? "halfSibling" : "sibling";
  if (variant === "adoptive") return "adoptiveParent";
  if (variant === "step") return "stepParent";
  return "parent";
}

function lifeYears(person: TreePerson): string {
  const { birthYear, deathYear } = person;
  if (birthYear != null && deathYear != null) return `${birthYear} - ${deathYear}`;
  if (birthYear != null) return `${birthYear}`;
  if (deathYear != null) return `- ${deathYear}`;
  return "";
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
  const placed = new Map<string, { x: number; y: number }>();
  for (const [level, row] of rows) {
    row.forEach((id, index) => {
      placed.set(id, {
        x: (index - (row.length - 1) / 2) * (NODE_W + 28),
        y: level * (NODE_H + 56),
      });
    });
  }
  return placed;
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
