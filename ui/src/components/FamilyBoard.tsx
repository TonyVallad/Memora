import { useEffect, useLayoutEffect, useRef, useState } from "react";

import {
  api,
  type FamilyTree,
  type PersonSummary,
  type RelationKind,
  type RelativeRole,
  type TreeLink,
  type PartialDate,
  type TreePerson,
  type UnionKind,
} from "../api";
import { completedAge } from "../dates";
import { kinshipLabel } from "../kinship";
import { useT } from "../i18n";
import { findNamedPerson, joinedName } from "../personLabel";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { Portrait } from "./Portrait";
import { dismissPreviews, FaceCrop } from "./FaceCrop";
import { NameField } from "./NameField";
import { PersonName } from "./PersonName";

const NODE_W = 168;
/** Used until each card has been measured. Photo plus one line of each caption. */
const NODE_FALLBACK = 192;
/** From the bottom of the names to the couple bar. */
const AFTER_CARD = 14;
/** From the couple bar down to the rail the children hang from. */
const BAR_TO_RAIL = 20;
/** Air between that rail and the next photo. */
const RAIL_GAP = 32;
const MIN_SCALE = 0.08;
const MAX_SCALE = 2.2;
const PERSON_GAP = 36;
const FAMILY_GAP = 96;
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
  /** Wheel zoom moves toward the pointer. Off keeps the middle of the view. */
  cursorZoom?: boolean;
  /** Fit the whole graph in the view. Used for the full family tree. */
  fit?: boolean;
  onOpenPerson: (id: string) => void;
  /** Rebuild the tree around this person. */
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
  cursorZoom = true,
  fit = false,
  onOpenPerson,
  onFocusPerson,
  onChanged,
}: Props) {
  const t = useT();
  const [scale, setScale] = useState(compact ? 0.85 : 1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const camera = useRef({ scale, pan });
  useEffect(() => {
    camera.current = { scale, pan };
  }, [scale, pan]);
  const [adding, setAdding] = useState<{ personId: string; role: RelativeRole } | null>(null);
  const [unionId, setUnionId] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ personId: string; top: number; left: number } | null>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const [cardHeights, setCardHeights] = useState<Map<string, number>>(() => new Map());
  const canvasRef = useRef<HTMLDivElement>(null);
  const [shownFocus, setShownFocus] = useState(tree.focusId);
  if (shownFocus !== tree.focusId) {
    setShownFocus(tree.focusId);
    if (!fit) setPan({ x: 0, y: 0 });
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

  const ready = Boolean(tree.focusId) && tree.people.length > 0;
  const visible = ready ? shownIds(tree) : new Set<string>();
  const peopleById = new Map(tree.people.map((person) => [person.id, person]));
  const positions = ready
    ? layout(
        tree.people.filter((person) => visible.has(person.id)),
        tree.links,
        tree.focusId ?? "",
        cardHeights,
      )
    : new Map<string, { x: number; y: number }>();
  if (ready && tree.focusId) centerOn(positions, tree.focusId);
  const box = extent(positions);
  const minX = box?.minX ?? 0;
  const maxX = box?.maxX ?? 0;
  const minY = box?.minY ?? 0;
  const maxY = box?.maxY ?? 0;
  const hasBox = box !== null;
  const hang =
    cardHeights.size === 0 ? NODE_FALLBACK : Math.max(...cardHeights.values(), NODE_FALLBACK);
  const viewportRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = canvasRef.current;
    if (!root) return;
    const next = new Map<string, number>();
    for (const node of root.querySelectorAll<HTMLElement>("[data-person]")) {
      const id = node.dataset.person;
      if (id) next.set(id, Math.ceil(node.offsetHeight));
    }
    setCardHeights((current) => (sameHeights(current, next) ? current : next));
  }, [tree]);
  const fitted = useRef(false);
  useEffect(() => {
    const node = viewportRef.current;
    if (!fit || !hasBox) {
      if (fitted.current) {
        fitted.current = false;
        const reset = { x: 0, y: 0 };
        camera.current = { scale: 1, pan: reset };
        setScale(1);
        setPan(reset);
      }
      return;
    }
    if (!node) return;
    let done = false;
    const apply = () => {
      if (done) return;
      const rect = node.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 40) return;
      done = true;
      const contentW = maxX - minX + NODE_W + 96;
      const contentH = maxY - minY + hang + RAIL_GAP + 24;
      const next = Math.min(1.35, (rect.width - 24) / contentW, (rect.height - 24) / contentH);
      const fittedScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, next));
      const moved = {
        x: -((minX + maxX) / 2) * fittedScale,
        y: -((minY - RAIL_GAP + maxY + hang) / 2) * fittedScale,
      };
      fitted.current = true;
      camera.current = { scale: fittedScale, pan: moved };
      setScale(fittedScale);
      setPan(moved);
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(node);
    return () => observer.disconnect();
  }, [fit, hasBox, minX, maxX, minY, maxY, hang]);

  if (!ready || !tree.focusId) {
    return <p className="muted">{t("tree-empty")}</p>;
  }

  const unionLink = tree.links.find((link) => link.id === unionId);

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
        ref={viewportRef}
        onWheel={(event) => {
          event.preventDefault();
          const { scale: current, pan: origin } = camera.current;
          const next = Math.min(
            MAX_SCALE,
            Math.max(MIN_SCALE, current * (event.deltaY > 0 ? 0.9 : 1.1)),
          );
          if (cursorZoom && current > 0) {
            const rect = event.currentTarget.getBoundingClientRect();
            const cx = event.clientX - rect.left - rect.width / 2;
            const cy = event.clientY - rect.top - rect.height / 2;
            const worldX = (cx - origin.x) / current;
            const worldY = (cy - origin.y) / current;
            const moved = { x: cx - worldX * next, y: cy - worldY * next };
            camera.current = { scale: next, pan: moved };
            setPan(moved);
          } else {
            camera.current = { ...camera.current, scale: next };
          }
          setScale(next);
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
          ref={canvasRef}
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})` }}
        >
          <svg
            className="tree-lines"
            viewBox="-8000 -8000 16000 16000"
            width={16000}
            height={16000}
            style={{ left: -8000, top: -8000 }}
          >
            {familyLines(tree.links, positions, cardHeights).map((line) => (
              <path
                key={line.id}
                d={line.d}
                className={line.partner ? "tree-link partner" : "tree-link"}
              />
            ))}
          </svg>
          {coupleMarks(tree.links, positions, cardHeights).map((mark) => (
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
            const years = lifeYears(person, t("tree-present"));
            const age = lifeAge(person);
            return (
              <article
                key={id}
                className="tree-node"
                data-person={id}
                style={{ left: point.x, top: point.y }}
              >
                <div className="tree-card">
                  <button
                    type="button"
                    className={id === tree.focusId ? "tree-photo is-focus" : "tree-photo"}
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
                      <Portrait gender={person.gender} />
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
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        <div className="tree-zoom">
          <button
            type="button"
            aria-label={t("tree-zoom-in")}
            title={t("tree-zoom-in")}
            onClick={() => setScale((current) => Math.min(MAX_SCALE, current * 1.15))}
          >
            +
          </button>
          <button
            type="button"
            aria-label={t("tree-zoom-out")}
            title={t("tree-zoom-out")}
            onClick={() => setScale((current) => Math.max(MIN_SCALE, current / 1.15))}
          >
            −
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
                  <Portrait gender={person.gender} />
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
  const birthYear = yearOf(person.birth, person.birthYear);
  const deathYear = yearOf(person.death, person.deathYear);
  if (birthYear != null && deathYear != null) return `${birthYear} - ${deathYear}`;
  if (birthYear != null) return `${birthYear} - ${present}`;
  if (deathYear != null) return `${deathYear}`;
  return "";
}

/** Years lived so far, or the age at death. Uses the month and day when both dates have them. */
function lifeAge(person: TreePerson): number | null {
  const birth = person.birth ?? yearDate(person.birthYear);
  if (!birth) return null;
  const end = person.death ?? yearDate(person.deathYear) ?? today();
  return completedAge(birth, end);
}

function yearOf(date: PartialDate | null, fallback: number | null): number | null {
  if (!date) return fallback;
  return date.precision === "decade" ? date.decade : date.year;
}

function yearDate(year: number | null): PartialDate | null {
  return year == null ? null : { precision: "year", year };
}

function today(): PartialDate {
  const now = new Date();
  return {
    precision: "day",
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
}

function ends(values: number[]): { first: number; last: number } | null {
  const sorted = [...values].sort((a, b) => a - b);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (first === undefined || last === undefined) return null;
  return { first, last };
}

function coupleMarks(
  links: TreeLink[],
  positions: Map<string, { x: number; y: number }>,
  heights: Map<string, number>,
): { id: string; x: number; y: number; kind: UnionKind | null; year: number | null }[] {
  const at = (id: string) => positions.get(id);
  const marks = [];
  for (const link of links) {
    if (link.kind !== "partner") continue;
    const from = at(link.fromId);
    const to = at(link.toId);
    if (!from || !to) continue;
    const y =
      Math.max(nodeBottom(link.fromId, from.y, heights), nodeBottom(link.toId, to.y, heights)) +
      AFTER_CARD;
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
  heights: Map<string, number>,
): { id: string; d: string; partner: boolean }[] {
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
      return point ? [{ id, ...point }] : [];
    });
    const children = group.children.flatMap((id) => {
      const point = at(id);
      return point ? [{ id, ...point }] : [];
    });
    if (parents.length === 0 || children.length === 0) continue;
    const parentBottom = Math.max(
      ...parents.map((point) => nodeBottom(point.id, point.y, heights)),
    );
    const childTop = Math.min(...children.map((point) => point.y));
    const joinY = parentBottom + AFTER_CARD;
    const railY = Math.max(joinY + BAR_TO_RAIL, childTop - RAIL_GAP);
    const parentSpan = ends(parents.map((point) => point.x));
    const childSpan = ends(children.map((point) => point.x));
    if (!parentSpan || !childSpan) continue;
    const couple: string[] = [];
    for (const point of parents) {
      couple.push(`M ${point.x} ${nodeBottom(point.id, point.y, heights)} V ${joinY}`);
    }
    const parentMid = (parentSpan.first + parentSpan.last) / 2;
    if (parentSpan.first !== parentSpan.last) {
      couple.push(`M ${parentSpan.first} ${joinY} H ${parentSpan.last}`);
    }
    const down: string[] = [`M ${parentMid} ${joinY} V ${railY}`];
    if (childSpan.first !== childSpan.last || childSpan.first !== parentMid) {
      const left = Math.min(childSpan.first, parentMid);
      const right = Math.max(childSpan.last, parentMid);
      down.push(`M ${left} ${railY} H ${right}`);
    }
    for (const point of children) down.push(`M ${point.x} ${railY} V ${point.y - 8}`);
    if (group.parents.length > 1) {
      joined.add([...group.parents].sort().join("|"));
      lines.push({ id: `${key}-couple`, d: couple.join(" "), partner: true });
    } else {
      down.unshift(...couple);
    }
    lines.push({ id: key, d: down.join(" "), partner: false });
  }

  for (const link of links) {
    if (link.kind !== "partner") continue;
    const from = at(link.fromId);
    const to = at(link.toId);
    if (!from || !to) continue;
    const pair = [link.fromId, link.toId].sort().join("|");
    if (joined.has(pair)) continue;
    const y =
      Math.max(nodeBottom(link.fromId, from.y, heights), nodeBottom(link.toId, to.y, heights)) +
      AFTER_CARD;
    lines.push({
      id: link.id,
      d: `M ${from.x} ${nodeBottom(link.fromId, from.y, heights)} V ${y} H ${to.x} V ${nodeBottom(link.toId, to.y, heights)}`,
      partner: true,
    });
  }
  return lines;
}

function nodeHeight(id: string, heights: Map<string, number>): number {
  return heights.get(id) ?? NODE_FALLBACK;
}

function nodeBottom(id: string, y: number, heights: Map<string, number>): number {
  return y + nodeHeight(id, heights);
}

function sameHeights(current: Map<string, number>, next: Map<string, number>): boolean {
  if (current.size !== next.size) return false;
  for (const [id, height] of next) {
    if (current.get(id) !== height) return false;
  }
  return true;
}

function shownIds(tree: FamilyTree): Set<string> {
  const focus = tree.focusId;
  if (!focus) return new Set();
  const parents = parentMap(tree.links);
  const children = childMap(tree.links);
  const show = new Set<string>([focus]);
  const guard = new Set<string>([focus]);
  let frontier = [focus];
  const add = (id: string, following: string[]) => {
    if (guard.has(id)) return;
    guard.add(id);
    show.add(id);
    following.push(id);
  };
  for (let step = 0; step < 64 && frontier.length > 0; step += 1) {
    const following: string[] = [];
    for (const id of frontier) {
      for (const parent of parents.get(id) ?? []) add(parent, following);
      for (const child of children.get(id) ?? []) add(child, following);
      for (const link of tree.links) {
        if (link.kind !== "partner" && link.kind !== "sibling" && link.kind !== "halfSibling") {
          continue;
        }
        const other = link.fromId === id ? link.toId : link.toId === id ? link.fromId : null;
        if (other) add(other, following);
      }
    }
    frontier = following;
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
  heights: Map<string, number>,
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
      if (!placed.has(id)) placed.set(id, { x, y: level });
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
  assignRows(placed, heights);
  return placed;
}

/** Stacks each generation just below the measured cards of the one above. */
function assignRows(
  placed: Map<string, { x: number; y: number }>,
  heights: Map<string, number>,
): void {
  const levels = new Map<number, string[]>();
  for (const [id, point] of placed) {
    const list = levels.get(point.y) ?? [];
    list.push(id);
    levels.set(point.y, list);
  }
  const yAt = new Map<number, number>();
  let cursor = 0;
  for (const level of [...levels.keys()].sort((a, b) => a - b)) {
    yAt.set(level, cursor);
    let bottom = cursor;
    for (const id of levels.get(level) ?? []) {
      bottom = Math.max(bottom, cursor + nodeHeight(id, heights));
    }
    cursor = bottom + AFTER_CARD + BAR_TO_RAIL + RAIL_GAP;
  }
  for (const point of placed.values()) {
    point.y = yAt.get(point.y) ?? point.y;
  }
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

function extent(positions: Map<string, { x: number; y: number }>): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} | null {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const point of positions.values()) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, maxX, minY, maxY };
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
