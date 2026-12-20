import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import {
  api,
  type FamilyTree,
  type PersonSummary,
  type RelationKind,
  type RelativeRole,
  type SiblingOrder,
  type TreeLink,
  type PartialDate,
  type TreePerson,
  type UnionKind,
} from "../api";
import { completedAge } from "../dates";
import { kinshipLabel } from "../kinship";
import { useT, type Translate } from "../i18n";
import { findNamedPerson, joinedName, personLabel } from "../personLabel";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { PartialDatePicker } from "./PartialDatePicker";
import { Portrait } from "./Portrait";
import { dismissPreviews, FaceCrop } from "./FaceCrop";
import {
  EMPTY_PERSON_CREATE,
  PersonCreateFields,
  type PersonCreateValues,
} from "./PersonCreateFields";
import { PersonName } from "./PersonName";
import { PersonPicker } from "./PersonPicker";
import { BackButton } from "../previewSize";

const NODE_W = 168;
/** Profile photo on a tree card (matches `.tree-card .face-crop`). */
const PHOTO_SIZE = 80;
const PHOTO_HALF = PHOTO_SIZE / 2;
/** Used until each card has been measured. Photo plus one line of each caption. */
const NODE_FALLBACK = 192;
/** Extra space below a card before the next generation's photos. */
const AFTER_CARD = 14;
/** From a couple join down to the rail the children hang from. */
const BAR_TO_RAIL = 28;
/** Air between that rail and the next photo. */
const RAIL_GAP = 32;
const MIN_SCALE = 0.08;
const MAX_SCALE = 2.2;
/** Gap between non-partner people in a row. */
const PERSON_GAP = 36;
/** Gap between facing edges of partner cards (centers are NODE_W + this apart). */
const COUPLE_GAP = 28;
const FAMILY_GAP = 96;
/** Minimum center-to-center distance for a couple. */
const COUPLE_SPAN = NODE_W + COUPLE_GAP;
/** Minimum center-to-center distance for non-partners. */
const PERSON_SPAN = NODE_W + PERSON_GAP;
const ADD_ROLES = ["parent", "partner", "child", "sibling"] as const;

interface Props {
  tree: FamilyTree;
  thumbnailsDir: string;
  profileId: string;
  meId: string | null;
  people: PersonSummary[];
  compact?: boolean;
  /** `fill` gives the graph the page. */
  layout?: "fill" | "stack";
  /** Wheel zoom moves toward the pointer. Off keeps the middle of the view. */
  cursorZoom?: boolean;
  /** Fit the whole graph in the view. Used for the full family tree. */
  fit?: boolean;
  /** Oldest first by default. Youngest first when Settings says so. */
  siblingOrder?: SiblingOrder;
  /** Controls rendered before the zoom +/- buttons. */
  zoomBefore?: ReactNode;
  /** Controls rendered after the zoom +/- buttons. */
  zoomAfter?: ReactNode;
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
  siblingOrder = "oldest",
  zoomBefore,
  zoomAfter,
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
        siblingOrder,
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
                    aria-label={`${t("tree-center")}. ${t("picture-count", { count: person.pictureCount })}`}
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
                    <span className="tree-photo-count" aria-hidden="true">
                      {person.pictureCount}
                    </span>
                  </button>
                  <span className="tree-name-row">
                    <button type="button" className="tree-name" onClick={() => onOpenPerson(id)}>
                      <PersonName person={person} gender={person.gender} />
                    </button>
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
          {zoomBefore}
          <button
            type="button"
            className="tree-zoom-btn"
            aria-label={t("tree-zoom-in")}
            title={t("tree-zoom-in")}
            onClick={() => setScale((current) => Math.min(MAX_SCALE, current * 1.15))}
          >
            +
          </button>
          <button
            type="button"
            className="tree-zoom-btn"
            aria-label={t("tree-zoom-out")}
            title={t("tree-zoom-out")}
            onClick={() => setScale((current) => Math.max(MIN_SCALE, current / 1.15))}
          >
            −
          </button>
          {zoomAfter}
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
  onClose,
  onSaved,
  onRoleChange,
}: {
  focusId: string;
  role: RelativeRole;
  people: PersonSummary[];
  links: TreeLink[];
  thumbnailsDir: string;
  onClose: () => void;
  onSaved: () => void;
  /** When set, role tabs appear so the caller can switch parent/partner/child/sibling. */
  onRoleChange?: (role: RelativeRole) => void;
}) {
  const t = useT();
  const { run, busy, error } = useAction();
  const focus = people.find((person) => person.id === focusId) ?? null;
  const [mode, setMode] = useState<"create" | "existing">("create");
  const [picking, setPicking] = useState(false);
  const [otherId, setOtherId] = useState<string | null>(null);
  const [picked, setPicked] = useState<PersonSummary | null>(null);
  const [create, setCreate] = useState<PersonCreateValues>(() => ({
    ...EMPTY_PERSON_CREATE,
    family: role === "partner" ? "" : (focus?.familyName ?? ""),
  }));
  const [variant, setVariant] = useState("biological");
  const [start, setStart] = useState<PartialDate | null>(null);
  const [end, setEnd] = useState<PartialDate | null>(null);
  const [unionKind, setUnionKind] = useState<"" | UnionKind>("");
  const suggestions = linkSuggestions(role, focusId, links, people);
  const who = relativeWho(role, create.gender, t);
  const chosen =
    picked ?? (otherId ? (people.find((person) => person.id === otherId) ?? null) : null);
  const namedMatch = findNamedPerson(people, create.given, create.family);
  const canSave =
    mode === "existing" ? otherId != null : Boolean(joinedName(create.given, create.family));

  const pick = (person: PersonSummary) => {
    setMode("existing");
    setOtherId(person.id);
    setPicked(person);
    setPicking(false);
  };

  const save = () =>
    void run(async () => {
      const createdName = joinedName(create.given, create.family);
      const nextId =
        mode === "existing"
          ? otherId
          : (namedMatch?.id ??
            (createdName
              ? (
                  await api.savePerson(null, {
                    displayName: createdName,
                    givenName: create.given.trim() || null,
                    familyName: create.family.trim() || null,
                    maidenName: create.maiden.trim() || null,
                    nicknames: create.nickname.trim() ? [create.nickname.trim()] : [],
                    gender: create.gender || null,
                    birth: create.birth,
                    birthPlace: create.birthPlace.trim() || null,
                    death: create.status === "deceased" ? create.death : null,
                    deathPlace:
                      create.status === "deceased" ? create.deathPlace.trim() || null : null,
                    notes: null,
                  })
                ).id
              : null));
      if (!nextId) return;
      await api.addRelative({
        focusId,
        otherId: nextId,
        name: null,
        role,
        kind: kindFor(role, variant),
        start: role === "partner" ? start : null,
        end: role === "partner" ? end : null,
        unionKind: role === "partner" && unionKind ? unionKind : null,
      });
      onSaved();
    });

  return (
    <>
      <div className="modal-backdrop" onClick={onClose}>
        <form
          className="tree-picker tree-add-modal"
          role="dialog"
          aria-label={t("tree-add-title", { who })}
          onClick={(event) => event.stopPropagation()}
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <div className="picker-bar">
            <BackButton onClick={onClose} />
            <button
              type="button"
              className="picker-close"
              aria-label={t("details-close")}
              onClick={onClose}
            >
              <CloseIcon />
            </button>
          </div>
          <div>
            <h3 className="picker-title">{t("tree-add-title", { who })}</h3>
            {focus && (
              <p className="tree-add-for">{t("tree-add-for", { name: personLabel(focus) })}</p>
            )}
          </div>
          {onRoleChange && (
            <div className="tree-add-mode">
              {ADD_ROLES.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={role === item ? "primary" : undefined}
                  onClick={() => onRoleChange(item)}
                >
                  {t(`tree-add-${item}`)}
                </button>
              ))}
            </div>
          )}
          {mode === "existing" && chosen ? (
            <div className="tree-add-chosen">
              <button type="button" className="tree-suggest-person selected" disabled>
                {chosen.avatar ? (
                  <FaceCrop
                    pictureId={chosen.avatar.pictureId}
                    thumbnailsDir={thumbnailsDir}
                    x={chosen.avatar.x}
                    y={chosen.avatar.y}
                    width={chosen.avatar.width}
                    height={chosen.avatar.height}
                    alt=""
                  />
                ) : (
                  <Portrait gender={chosen.gender} />
                )}
                <PersonName person={chosen} />
              </button>
              <button type="button" className="primary tree-add-pick" onClick={() => setPicking(true)}>
                <PickLibraryIcon />
                {t("tree-add-existing")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("create");
                  setOtherId(null);
                  setPicked(null);
                }}
              >
                {t("tree-add-clear-pick")}
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                className="primary tree-add-pick"
                onClick={() => setPicking(true)}
              >
                <PickLibraryIcon />
                {t("tree-add-existing")}
              </button>
              {suggestions.length > 0 && (
                <div className="field">
                  <span>{t("tree-add-suggested")}</span>
                  <div className="tree-suggest">
                    {suggestions.map((person) => (
                      <button
                        key={person.id}
                        type="button"
                        className={
                          person.id === otherId
                            ? "tree-suggest-person selected"
                            : "tree-suggest-person"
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
              <PersonCreateFields
                values={create}
                onChange={setCreate}
                title={t("tree-add-create", { who })}
              />
            </>
          )}
          {role === "sibling" ? (
            <fieldset className="field">
              <legend>{t("tree-add-sibling")}</legend>
              <div className="tree-add-radios">
                {(
                  [
                    ["biological", "tree-add-full"],
                    ["half", "tree-add-half"],
                  ] as const
                ).map(([value, label]) => (
                  <label key={value} className="check">
                    <input
                      type="radio"
                      name="tree-add-sibling-kind"
                      checked={variant === value}
                      onChange={() => setVariant(value)}
                    />
                    <span>{t(label)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : role !== "partner" ? (
            <fieldset className="field">
              <legend>{t("tree-add-parent")}</legend>
              <div className="tree-add-radios">
                {(
                  [
                    ["biological", "tree-add-biological"],
                    ["adoptive", "tree-add-adoptive"],
                    ["step", "tree-add-step"],
                  ] as const
                ).map(([value, label]) => (
                  <label key={value} className="check">
                    <input
                      type="radio"
                      name="tree-add-parent-kind"
                      checked={variant === value}
                      onChange={() => setVariant(value)}
                    />
                    <span>{t(label)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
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
                <PartialDatePicker value={start} onChange={setStart} />
              </label>
              <label className="field">
                <span>{t("tree-add-end")}</span>
                <PartialDatePicker value={end} onChange={setEnd} />
              </label>
            </div>
          )}
          {error && <ErrorText error={error} />}
          <div className="tree-add-actions">
            <button className="primary" disabled={busy || !canSave}>
              {t("tree-add-save-relation")}
            </button>
            <span className="tree-add-or">{t("tree-add-or")}</span>
            <button type="button" onClick={onClose}>
              {t("tree-add-cancel")}
            </button>
          </div>
        </form>
      </div>
      {picking && (
        <PersonPicker
          people={people}
          thumbnailsDir={thumbnailsDir}
          excludeIds={[focusId]}
          onClose={() => setPicking(false)}
          onPick={(id) => {
            void (async () => {
              const listed = people.find((item) => item.id === id);
              if (listed) {
                pick(listed);
                return;
              }
              const full = await api.getPerson(id);
              pick({
                id: full.id,
                displayName: full.displayName,
                givenName: full.givenName,
                familyName: full.familyName,
                nicknames: full.nicknames,
                pictureCount: 0,
                avatar: null,
                gender: full.gender,
              });
            })();
          }}
        />
      )}
    </>
  );
}

function CloseIcon() {
  return (
    <svg className="picker-close-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function PickLibraryIcon() {
  return (
    <svg className="tree-add-pick-icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="9" cy="8" r="2.8" />
      <path d="M4.2 18v-0.9a3.8 3.8 0 0 1 3.8-3.8h1.9a3.8 3.8 0 0 1 3.5 2.3" />
      <circle cx="16.5" cy="9.5" r="2.2" />
      <path d="M20.8 18v-0.7a3.2 3.2 0 0 0-2.6-3.1" />
    </svg>
  );
}

function relativeWho(
  role: RelativeRole,
  gender: "" | "female" | "male" | "other",
  t: Translate,
): string {
  if (role === "parent" && gender === "male") return t("tree-add-father");
  if (role === "parent" && gender === "female") return t("tree-add-mother");
  return t(`tree-add-${role}`);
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
): { id: string; x: number; y: number; kind: UnionKind | null; year: number | null }[] {
  const at = (id: string) => positions.get(id);
  const marks = [];
  for (const link of links) {
    if (link.kind !== "partner") continue;
    const from = at(link.fromId);
    const to = at(link.toId);
    if (!from || !to) continue;
    marks.push({
      id: link.id,
      x: (from.x + to.x) / 2,
      y: couplePhotoY(from, to),
      kind: link.unionKind,
      year: link.unionYear,
    });
  }
  return marks;
}

/** Vertical centre of the profile photos (not the whole card). */
function couplePhotoY(left: { y: number }, right: { y: number }): number {
  return (left.y + right.y) / 2 + PHOTO_HALF;
}

/** The partner pair among a child's parents, if those two are linked as partners. */
function partnerPairAmong(
  parents: { id: string; x: number; y: number }[],
  links: TreeLink[],
): {
  left: { id: string; x: number; y: number };
  right: { id: string; x: number; y: number };
} | null {
  if (parents.length < 2) return null;
  const byId = new Map(parents.map((point) => [point.id, point]));
  for (const link of links) {
    if (link.kind !== "partner") continue;
    const a = byId.get(link.fromId);
    const b = byId.get(link.toId);
    if (!a || !b) continue;
    return a.x <= b.x ? { left: a, right: b } : { left: b, right: a };
  }
  return null;
}

/** Gap between a partner join and each profile photo (same idea as child drops). */
const COUPLE_LINE_GAP = 8;

/** Horizontal segment joining two partner photos, with a small gap at each end. */
function coupleJoinPath(left: { x: number }, right: { x: number }, y: number): string {
  const span = Math.abs(left.x - right.x);
  const inset = Math.min(PHOTO_HALF + COUPLE_LINE_GAP, Math.max(0, (span - 8) / 2));
  const x1 = Math.min(left.x, right.x) + inset;
  const x2 = Math.max(left.x, right.x) - inset;
  if (x2 <= x1) {
    const mid = (left.x + right.x) / 2;
    return `M ${mid - 4} ${y} H ${mid + 4}`;
  }
  return `M ${x1} ${y} H ${x2}`;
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

/**
 * Partners get a short straight join between their cards. Children hang from
 * the midpoint of that join (or from under a lone parent).
 */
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
    const childTop = Math.min(...children.map((point) => point.y));
    const parentSpan = ends(parents.map((point) => point.x));
    if (!parentSpan) continue;
    const parentMid = (parentSpan.first + parentSpan.last) / 2;
    let joinY: number;
    const partnerPair = partnerPairAmong(parents, links);
    if (partnerPair) {
      joinY = couplePhotoY(partnerPair.left, partnerPair.right);
      joined.add([partnerPair.left.id, partnerPair.right.id].sort().join("|"));
      lines.push({
        id: `${key}-couple`,
        d: coupleJoinPath(partnerPair.left, partnerPair.right, joinY),
        partner: true,
      });
    } else if (parents.length === 1) {
      const only = parents[0]!;
      joinY = nodeBottom(only.id, only.y, heights);
    } else {
      joinY = Math.max(...parents.map((point) => nodeBottom(point.id, point.y, heights)));
    }
    const parentBottom = Math.max(
      ...parents.map((point) => nodeBottom(point.id, point.y, heights)),
    );
    // Keep the rail in the gap under the parents so it never crosses a card.
    const railY = Math.max(parentBottom + AFTER_CARD, joinY + BAR_TO_RAIL, childTop - RAIL_GAP);
    const gapLimit = NODE_W + FAMILY_GAP;
    const sortedKids = [...children].sort((a, b) => a.x - b.x);
    const clusters: (typeof children)[] = [];
    for (const child of sortedKids) {
      const last = clusters[clusters.length - 1];
      if (!last || child.x - last[last.length - 1]!.x > gapLimit) {
        clusters.push([child]);
      } else {
        last.push(child);
      }
    }
    clusters.forEach((cluster, index) => {
      const span = ends(cluster.map((point) => point.x));
      if (!span) return;
      const hub = Math.min(Math.max(parentMid, span.first), span.last);
      const down: string[] = [`M ${parentMid} ${joinY} V ${railY}`];
      if (parentMid < span.first || parentMid > span.last) {
        down.push(`M ${parentMid} ${railY} H ${hub}`);
      }
      if (span.first !== span.last) {
        down.push(`M ${span.first} ${railY} H ${span.last}`);
      }
      for (const point of cluster) down.push(`M ${point.x} ${railY} V ${point.y - 8}`);
      lines.push({ id: `${key}-${index}`, d: down.join(" "), partner: false });
    });
  }

  for (const link of links) {
    if (link.kind !== "partner") continue;
    const from = at(link.fromId);
    const to = at(link.toId);
    if (!from || !to) continue;
    const pair = [link.fromId, link.toId].sort().join("|");
    if (joined.has(pair)) continue;
    const y = couplePhotoY(from, to);
    lines.push({
      id: link.id,
      d: coupleJoinPath(from, to, y),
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
  siblingOrder: SiblingOrder,
): Map<string, { x: number; y: number }> {
  const parents = parentMap(links);
  const children = childMap(links);
  const partners = new Map<string, string[]>();
  const siblingOf = new Map<string, string[]>();
  for (const link of links) {
    if (link.kind === "partner") {
      partners.set(link.fromId, [...(partners.get(link.fromId) ?? []), link.toId]);
      partners.set(link.toId, [...(partners.get(link.toId) ?? []), link.fromId]);
      continue;
    }
    if (link.kind !== "sibling" && link.kind !== "halfSibling") continue;
    siblingOf.set(link.fromId, [...(siblingOf.get(link.fromId) ?? []), link.toId]);
    siblingOf.set(link.toId, [...(siblingOf.get(link.toId) ?? []), link.fromId]);
  }
  // Walk the whole graph: parents up, children down, partners and siblings
  // beside. Starting from an in-law used to leave everyone at generation 0.
  const inTree = new Set(people.map((person) => person.id));
  const generation = new Map<string, number>([[focus, 0]]);
  const queue = [focus];
  const place = (id: string, level: number) => {
    if (!inTree.has(id) || generation.has(id)) return;
    generation.set(id, level);
    queue.push(id);
  };
  while (queue.length > 0) {
    const id = queue.shift();
    if (!id) break;
    const level = generation.get(id) ?? 0;
    for (const parent of parents.get(id) ?? []) place(parent, level - 1);
    for (const child of children.get(id) ?? []) place(child, level + 1);
    for (const sibling of siblingOf.get(id) ?? []) place(sibling, level);
    for (const partner of partners.get(id) ?? []) place(partner, level);
    // Siblings inferred from a shared parent already on the graph.
    for (const parent of parents.get(id) ?? []) {
      for (const child of children.get(parent) ?? []) place(child, level);
    }
  }
  for (const person of people) {
    if (!generation.has(person.id)) generation.set(person.id, 0);
  }
  const names = new Map(people.map((person) => [person.id, person.displayName]));
  const births = new Map(people.map((person) => [person.id, birthSortKey(person)]));
  const byBirth = (left: string, right: string): number =>
    compareBirth(
      births.get(left),
      births.get(right),
      names.get(left),
      names.get(right),
      siblingOrder,
    );
  const rows = new Map<number, string[]>();
  for (const person of people) {
    const level = generation.get(person.id) ?? 0;
    rows.set(level, [...(rows.get(level) ?? []), person.id]);
  }
  orderGenerations(rows, parents, children, partners, siblingOf, byBirth, focus);
  const focusParents = (parents.get(focus) ?? []).filter((id) => inTree.has(id));
  const focusPartner = (partners.get(focus) ?? []).find((id) => inTree.has(id)) ?? null;
  const partnerNatal =
    focusPartner != null && hasNatalFamily(focusPartner, parents, siblingOf, inTree);
  // When the partner's own relatives are on the graph, keep each spouse's
  // bloodline on that spouse's side. Otherwise split by the focus's parents.
  const coupleSides =
    partnerNatal && focusPartner ? coupleSidesFromRow(focus, focusPartner, rows) : null;
  const parentSides = coupleSides ? null : parentSidesFromRow(focusParents, rows, byBirth);
  const sides = coupleSides ?? parentSides;
  const placed =
    sides != null
      ? layoutSplitClans(
          rows,
          parents,
          partners,
          siblingOf,
          children,
          generation,
          inTree,
          coupleSides ? null : focus,
          sides,
        )
      : layoutFromTop(rows, parents, partners, inTree);
  snapCouples(placed, links);
  snapLonePartners(placed, links, parents, inTree);
  snapCouples(placed, links);
  resolveOverlaps(placed, links);
  assignRows(placed, heights);
  return placed;
}

/** Keep every partner pair at a fixed center-to-center distance on their row. */
function snapCouples(placed: Map<string, { x: number; y: number }>, links: TreeLink[]): void {
  const half = COUPLE_SPAN / 2;
  for (const link of links) {
    if (link.kind !== "partner") continue;
    const from = placed.get(link.fromId);
    const to = placed.get(link.toId);
    if (!from || !to || from.y !== to.y) continue;
    const mid = (from.x + to.x) / 2;
    if (from.x <= to.x) {
      from.x = mid - half;
      to.x = mid + half;
    } else {
      to.x = mid - half;
      from.x = mid + half;
    }
  }
}

/**
 * Push people apart on each row so cards never overlap. Couples keep the
 * tighter span; everyone else gets the normal person gap.
 */
function resolveOverlaps(placed: Map<string, { x: number; y: number }>, links: TreeLink[]): void {
  const coupleOf = new Map<string, string>();
  for (const link of links) {
    if (link.kind !== "partner") continue;
    if (!placed.has(link.fromId) || !placed.has(link.toId)) continue;
    coupleOf.set(link.fromId, link.toId);
    coupleOf.set(link.toId, link.fromId);
  }
  const rows = new Map<number, string[]>();
  for (const [id, point] of placed) {
    const row = rows.get(point.y) ?? [];
    row.push(id);
    rows.set(point.y, row);
  }
  for (const ids of rows.values()) {
    ids.sort((a, b) => (placed.get(a)?.x ?? 0) - (placed.get(b)?.x ?? 0));
    for (let index = 1; index < ids.length; index += 1) {
      const prevId = ids[index - 1]!;
      const id = ids[index]!;
      const prev = placed.get(prevId);
      const point = placed.get(id);
      if (!prev || !point) continue;
      const partners = coupleOf.get(prevId) === id;
      const minSpan = partners ? COUPLE_SPAN : PERSON_SPAN;
      const need = prev.x + minSpan;
      if (point.x >= need - 0.5) continue;
      const delta = need - point.x;
      for (let shift = index; shift < ids.length; shift += 1) {
        const target = placed.get(ids[shift]!);
        if (target) target.x += delta;
      }
    }
  }
}

/** Top-down placement when the focus does not have two parents on the graph. */
function layoutFromTop(
  rows: Map<number, string[]>,
  parents: Map<string, string[]>,
  partners: Map<string, string[]>,
  inTree: Set<string>,
): Map<string, { x: number; y: number }> {
  const widthOf = new Map<string, number>();
  const measure = (unit: string[], level: number): number => {
    const key = unitKey(unit);
    const cached = widthOf.get(key);
    if (cached != null) return cached;
    const kids = childUnits(unit, level, rows, parents, partners, inTree);
    const kidsWidth = kids.reduce(
      (sum, kid, index) => sum + measure(kid, level + 1) + (index > 0 ? FAMILY_GAP : 0),
      0,
    );
    const gap = unit.length === 2 ? COUPLE_GAP : PERSON_GAP;
    const own = unit.length * NODE_W + Math.max(0, unit.length - 1) * gap;
    const width = Math.max(own, kidsWidth);
    widthOf.set(key, width);
    return width;
  };
  const placed = new Map<string, { x: number; y: number }>();
  const place = (unit: string[], level: number, left: number) => {
    const width = measure(unit, level);
    const span = unit.length === 2 ? COUPLE_SPAN : PERSON_SPAN;
    const own = unit.length === 0 ? 0 : NODE_W + Math.max(0, unit.length - 1) * span;
    let x = left + (width - own) / 2 + NODE_W / 2;
    for (const id of unit) {
      if (!placed.has(id)) placed.set(id, { x, y: level });
      x += span;
    }
    const kids = childUnits(unit, level, rows, parents, partners, inTree);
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
  if (rows.size === 0) return placed;
  const top = Math.min(...rows.keys());
  const topUnits = unitsOf(rows.get(top) ?? [], partners, parents, inTree);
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
    for (const unit of unitsOf(rows.get(level) ?? [], partners, parents, inTree)) {
      if (unit.some((id) => placed.has(id))) continue;
      const edge = Math.max(0, ...[...placed.values()].map((point) => point.x));
      place(unit, level, edge + FAMILY_GAP);
    }
  }
  return placed;
}

/**
 * Left clan as one block, right clan as another, the two side people as a
 * couple in the middle, shared descendants underneath — so clans cannot
 * interleave. `focus` is set when splitting by the focus's parents; null when
 * splitting by the focus and their partner.
 */
function layoutSplitClans(
  rows: Map<number, string[]>,
  parents: Map<string, string[]>,
  partners: Map<string, string[]>,
  siblingOf: Map<string, string[]>,
  children: Map<string, string[]>,
  generation: Map<string, number>,
  inTree: Set<string>,
  focus: string | null,
  sides: { left: string; right: string },
): Map<string, { x: number; y: number }> {
  const leftClan =
    focus != null
      ? clanFromParent(sides.left, focus, parents, children, siblingOf)
      : natalClan(sides.left, sides.right, parents, children, siblingOf);
  const rightClan =
    focus != null
      ? clanFromParent(sides.right, focus, parents, children, siblingOf)
      : natalClan(sides.right, sides.left, parents, children, siblingOf);
  const leftBlock = new Set<string>();
  const rightBlock = new Set<string>();
  for (const id of leftClan) {
    if (!rightClan.has(id) && id !== sides.left) leftBlock.add(id);
  }
  for (const id of rightClan) {
    if (!leftClan.has(id) && id !== sides.right) rightBlock.add(id);
  }
  expandBlockWithPartners(leftBlock, partners, inTree, rightBlock, sides.right);
  expandBlockWithPartners(rightBlock, partners, inTree, leftBlock, sides.left);
  if (focus != null) {
    // Focus siblings belong under the parents with the focus, not in a side clan.
    pullFocusSiblingsIntoRest(leftBlock, rightBlock, focus, sides, children, partners);
  } else {
    // Shared children of the couple stay in the middle group.
    pullSharedChildrenIntoRest(leftBlock, rightBlock, sides, children, partners);
  }

  const leftPlaced = layoutFromTop(filterRows(rows, leftBlock), parents, partners, inTree);
  const rightPlaced = layoutFromTop(filterRows(rows, rightBlock), parents, partners, inTree);
  shiftBlock(leftPlaced, 0);
  const leftExt = extent(leftPlaced);
  const leftEdge = leftExt ? leftExt.maxX + NODE_W / 2 : 0;
  const coupleGen = generation.get(sides.left) ?? generation.get(sides.right) ?? 0;
  const coupleLeft = leftEdge + (leftExt ? FAMILY_GAP : 0);
  const placed = new Map<string, { x: number; y: number }>(leftPlaced);
  placed.set(sides.left, { x: coupleLeft + NODE_W / 2, y: coupleGen });
  placed.set(sides.right, {
    x: coupleLeft + NODE_W / 2 + COUPLE_SPAN,
    y: coupleGen,
  });
  const coupleRight = coupleLeft + NODE_W + COUPLE_SPAN;
  shiftBlock(rightPlaced, coupleRight + FAMILY_GAP + NODE_W / 2);
  for (const [id, point] of rightPlaced) placed.set(id, point);

  const used = new Set(placed.keys());
  const rest = new Set([...inTree].filter((id) => !used.has(id)));
  expandBlockWithPartners(rest, partners, inTree, new Set(), "");
  const restPlaced = layoutFromTop(filterRows(rows, rest), parents, partners, inTree);
  const mid = ((placed.get(sides.left)?.x ?? 0) + (placed.get(sides.right)?.x ?? 0)) / 2;
  const restExt = extent(restPlaced);
  if (restExt) {
    const restMid = (restExt.minX + restExt.maxX) / 2;
    shiftBlock(restPlaced, mid - restMid);
  }
  for (const [id, point] of restPlaced) {
    if (!placed.has(id)) placed.set(id, point);
  }
  return placed;
}

function filterRows(rows: Map<number, string[]>, keep: Set<string>): Map<number, string[]> {
  const filtered = new Map<number, string[]>();
  for (const [level, row] of rows) {
    const next = row.filter((id) => keep.has(id));
    if (next.length > 0) filtered.set(level, next);
  }
  return filtered;
}

/** Move the focus's brothers, sisters, and their partners out of the side clans. */
function pullFocusSiblingsIntoRest(
  leftBlock: Set<string>,
  rightBlock: Set<string>,
  focus: string,
  sides: { left: string; right: string },
  children: Map<string, string[]>,
  partners: Map<string, string[]>,
): void {
  const siblings = new Set<string>();
  for (const parent of [sides.left, sides.right]) {
    for (const child of children.get(parent) ?? []) {
      if (child !== focus) siblings.add(child);
    }
  }
  removeFromBlocks(leftBlock, rightBlock, siblings, partners);
}

/** Children of both spouses stay under the couple, not in a natal side clan. */
function pullSharedChildrenIntoRest(
  leftBlock: Set<string>,
  rightBlock: Set<string>,
  sides: { left: string; right: string },
  children: Map<string, string[]>,
  partners: Map<string, string[]>,
): void {
  const leftKids = new Set(children.get(sides.left) ?? []);
  const shared = new Set<string>();
  for (const child of children.get(sides.right) ?? []) {
    if (leftKids.has(child)) shared.add(child);
  }
  removeFromBlocks(leftBlock, rightBlock, shared, partners);
}

function removeFromBlocks(
  leftBlock: Set<string>,
  rightBlock: Set<string>,
  people: Set<string>,
  partners: Map<string, string[]>,
): void {
  const remove = new Set<string>(people);
  for (const id of people) {
    for (const partner of partners.get(id) ?? []) remove.add(partner);
  }
  for (const id of remove) {
    leftBlock.delete(id);
    rightBlock.delete(id);
  }
}

/** True when this person has a parent or sibling on the graph. */
function hasNatalFamily(
  id: string,
  parents: Map<string, string[]>,
  siblingOf: Map<string, string[]>,
  inTree: Set<string>,
): boolean {
  if ((parents.get(id) ?? []).some((parent) => inTree.has(parent))) return true;
  return (siblingOf.get(id) ?? []).some((sibling) => inTree.has(sibling));
}

/** Left/right from where the two spouses already sit in their row. */
function coupleSidesFromRow(
  focus: string,
  partner: string,
  rows: Map<number, string[]>,
): { left: string; right: string } {
  for (const row of rows.values()) {
    const focusIndex = row.indexOf(focus);
    const partnerIndex = row.indexOf(partner);
    if (focusIndex < 0 || partnerIndex < 0) continue;
    if (focusIndex === partnerIndex) break;
    return focusIndex < partnerIndex
      ? { left: focus, right: partner }
      : { left: partner, right: focus };
  }
  return { left: focus, right: partner };
}

/**
 * Blood relatives of `person` (ancestors, siblings, cousins, …) excluding
 * anything that belongs only to `other` (the spouse).
 */
function natalClan(
  person: string,
  other: string,
  parents: Map<string, string[]>,
  children: Map<string, string[]>,
  siblingOf: Map<string, string[]>,
): Set<string> {
  const clan = new Set<string>();
  const seed = new Set<string>([person]);
  const climb = [person];
  while (climb.length > 0) {
    const id = climb.pop();
    if (!id || id === other) continue;
    for (const ancestor of parents.get(id) ?? []) {
      if (ancestor === other || seed.has(ancestor)) continue;
      seed.add(ancestor);
      clan.add(ancestor);
      climb.push(ancestor);
    }
  }
  let grew = true;
  while (grew) {
    grew = false;
    for (const id of [...seed]) {
      if (id === other) continue;
      for (const sibling of siblingOf.get(id) ?? []) {
        if (sibling === other || sibling === person || seed.has(sibling)) continue;
        seed.add(sibling);
        clan.add(sibling);
        grew = true;
      }
      for (const parentId of parents.get(id) ?? []) {
        for (const child of children.get(parentId) ?? []) {
          if (child === other || child === person || seed.has(child)) continue;
          if (!sameSiblings(id, child, parents, siblingOf)) continue;
          seed.add(child);
          clan.add(child);
          grew = true;
        }
      }
      for (const child of children.get(id) ?? []) {
        if (child === other || child === person || seed.has(child)) continue;
        // Shared children of the couple are placed under the couple, not here.
        if ((parents.get(child) ?? []).includes(other)) continue;
        seed.add(child);
        clan.add(child);
        grew = true;
      }
    }
  }
  clan.delete(person);
  clan.delete(other);
  return clan;
}

function expandBlockWithPartners(
  block: Set<string>,
  partners: Map<string, string[]>,
  inTree: Set<string>,
  otherBlock: Set<string>,
  otherParent: string,
): void {
  let grew = true;
  while (grew) {
    grew = false;
    for (const id of [...block]) {
      for (const partner of partners.get(id) ?? []) {
        if (!inTree.has(partner) || block.has(partner)) continue;
        if (otherBlock.has(partner) || partner === otherParent) continue;
        block.add(partner);
        grew = true;
      }
    }
  }
}

function shiftBlock(placed: Map<string, { x: number; y: number }>, originX: number): void {
  if (placed.size === 0) return;
  const box = extent(placed);
  if (!box) return;
  const delta = originX - box.minX;
  if (Math.abs(delta) < 0.01) return;
  for (const point of placed.values()) point.x += delta;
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

function unitsOf(
  ids: string[],
  partners: Map<string, string[]>,
  parents: Map<string, string[]> = new Map(),
  inTree: Set<string> = new Set(),
): string[][] {
  const inRow = new Set(ids);
  const seen = new Set<string>();
  const units: string[][] = [];
  const claimPartners = (id: string, unit: string[]) => {
    for (const partner of partners.get(id) ?? []) {
      if (!inRow.has(partner) || seen.has(partner)) continue;
      unit.push(partner);
      seen.add(partner);
    }
  };
  // Blood relatives claim their partners first so a spouse is not a lone unit.
  for (const id of ids) {
    if (seen.has(id) || !hasParentInTree(id, parents, inTree)) continue;
    const unit = [id];
    seen.add(id);
    claimPartners(id, unit);
    units.push(unit);
  }
  for (const id of ids) {
    if (seen.has(id)) continue;
    const unit = [id];
    seen.add(id);
    claimPartners(id, unit);
    units.push(unit);
  }
  return units;
}

function hasParentInTree(id: string, parents: Map<string, string[]>, inTree: Set<string>): boolean {
  return (parents.get(id) ?? []).some((parent) => inTree.has(parent));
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
  inTree: Set<string>,
): string[][] {
  const next = rows.get(level + 1) ?? [];
  const key = unitKey(unit);
  return unitsOf(next, partners, parents, inTree).filter((candidate) =>
    candidate.some((id) => ownerKey(id, level + 1, rows, parents, partners, inTree) === key),
  );
}

function ownerKey(
  id: string,
  level: number,
  rows: Map<number, string[]>,
  parents: Map<string, string[]>,
  partners: Map<string, string[]>,
  inTree: Set<string>,
  seen = new Set<string>(),
): string | null {
  if (seen.has(id)) return null;
  seen.add(id);
  const previous = unitsOf(rows.get(level - 1) ?? [], partners, parents, inTree);
  const parentIds = parents.get(id) ?? [];
  for (const parentUnit of previous) {
    if (parentUnit.some((parent) => parentIds.includes(parent))) return unitKey(parentUnit);
  }
  // Parents exist in the database but not on this graph — sit with the spouse.
  if (hasParentInTree(id, parents, inTree)) return null;
  for (const partner of partners.get(id) ?? []) {
    const via = ownerKey(partner, level, rows, parents, partners, inTree, seen);
    if (via) return via;
  }
  return null;
}

/** Pull a spouse with no parents on this graph next to their partner. */
function snapLonePartners(
  placed: Map<string, { x: number; y: number }>,
  links: TreeLink[],
  parents: Map<string, string[]>,
  inTree: Set<string>,
): void {
  for (const link of links) {
    if (link.kind !== "partner") continue;
    const from = placed.get(link.fromId);
    const to = placed.get(link.toId);
    if (!from || !to || from.y !== to.y) continue;
    if (Math.abs(from.x - to.x) <= COUPLE_SPAN + 0.5) continue;
    const fromLone = !hasParentInTree(link.fromId, parents, inTree);
    const toLone = !hasParentInTree(link.toId, parents, inTree);
    if (fromLone === toLone) continue;
    const movingId = fromLone ? link.fromId : link.toId;
    const anchorId = fromLone ? link.toId : link.fromId;
    const moving = placed.get(movingId);
    const anchor = placed.get(anchorId);
    if (!moving || !anchor) continue;
    const occupied = [...placed.entries()]
      .filter(([id, point]) => id !== movingId && point.y === anchor.y)
      .map(([, point]) => point.x);
    const right = anchor.x + COUPLE_SPAN;
    const left = anchor.x - COUPLE_SPAN;
    const clear = (slot: number) => occupied.every((x) => Math.abs(x - slot) >= NODE_W * 0.9);
    if (moving.x >= anchor.x && clear(right)) {
      moving.x = right;
      continue;
    }
    if (moving.x < anchor.x && clear(left)) {
      moving.x = left;
      continue;
    }
    if (clear(right)) moving.x = right;
    else if (clear(left)) moving.x = left;
  }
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

function sameSiblings(
  left: string,
  right: string,
  parents: Map<string, string[]>,
  siblingOf: Map<string, string[]>,
): boolean {
  if (left === right) return true;
  if ((siblingOf.get(left) ?? []).includes(right)) return true;
  const leftParents = parents.get(left) ?? [];
  const rightParents = parents.get(right) ?? [];
  if (leftParents.length === 0 || rightParents.length === 0) return false;
  return leftParents.some((parent) => rightParents.includes(parent));
}

/** Keeps each parent's clan on the same side as that parent. */
const SIDE_SPAN = 10_000;

/**
 * Order each generation to keep couples and sibling packs together and to
 * cut crossings between generations. Birth order is only a weak tie-break.
 * When both parents of the focus are on the graph, each parent's clan is
 * biased to that parent's side (whichever side the parent sits on).
 */
function orderGenerations(
  rows: Map<number, string[]>,
  parents: Map<string, string[]>,
  children: Map<string, string[]>,
  partners: Map<string, string[]>,
  siblingOf: Map<string, string[]>,
  byBirth: (left: string, right: string) => number,
  focus: string,
): void {
  const focusParents = (parents.get(focus) ?? []).filter((id) =>
    [...rows.values()].some((row) => row.includes(id)),
  );
  const levels = [...rows.keys()].sort((a, b) => a - b);
  // One open pass so the two parents settle, then lock clans to those sides.
  for (let index = 1; index < levels.length; index += 1) {
    const level = levels[index];
    if (level == null) continue;
    rows.set(
      level,
      orderLevel(
        rows.get(level) ?? [],
        rows.get(levels[index - 1]!) ?? [],
        parents,
        children,
        partners,
        siblingOf,
        byBirth,
        "parents",
        new Map(),
      ),
    );
  }
  const sides = parentSidesFromRow(focusParents, rows, byBirth);
  const sideBias = sides
    ? clanSideBias(focus, sides.left, sides.right, parents, children, siblingOf)
    : new Map<string, number>();
  const pinParentRow = () => {
    if (!sides) return;
    const parentLevel = [...rows.entries()].find(
      ([, row]) => row.includes(sides.left) && row.includes(sides.right),
    )?.[0];
    if (parentLevel == null) return;
    rows.set(
      parentLevel,
      pinParents(rows.get(parentLevel) ?? [], sides.left, sides.right, sideBias),
    );
  };
  pinParentRow();
  for (let pass = 0; pass < 8; pass += 1) {
    for (let index = 1; index < levels.length; index += 1) {
      const level = levels[index];
      if (level == null) continue;
      rows.set(
        level,
        orderLevel(
          rows.get(level) ?? [],
          rows.get(levels[index - 1]!) ?? [],
          parents,
          children,
          partners,
          siblingOf,
          byBirth,
          "parents",
          sideBias,
        ),
      );
    }
    for (let index = levels.length - 2; index >= 0; index -= 1) {
      const level = levels[index];
      if (level == null) continue;
      rows.set(
        level,
        orderLevel(
          rows.get(level) ?? [],
          rows.get(levels[index + 1]!) ?? [],
          parents,
          children,
          partners,
          siblingOf,
          byBirth,
          "children",
          sideBias,
        ),
      );
    }
    pinParentRow();
  }
}

/** Left/right from where the two parents already sit in their row. */
function parentSidesFromRow(
  focusParents: string[],
  rows: Map<number, string[]>,
  byBirth: (left: string, right: string) => number,
): { left: string; right: string } | null {
  if (focusParents.length < 2) return null;
  const a = focusParents[0]!;
  const b = focusParents[1]!;
  for (const row of rows.values()) {
    const leftIndex = row.indexOf(a);
    const rightIndex = row.indexOf(b);
    if (leftIndex < 0 || rightIndex < 0) continue;
    if (leftIndex === rightIndex) break;
    return leftIndex < rightIndex ? { left: a, right: b } : { left: b, right: a };
  }
  return byBirth(a, b) <= 0 ? { left: a, right: b } : { left: b, right: a };
}

/** `[left clan…][left parent][right parent][right clan…]`. */
function pinParents(
  row: string[],
  left: string,
  right: string,
  sideBias: Map<string, number>,
): string[] {
  const rest = row.filter((id) => id !== left && id !== right);
  const leftClan = rest
    .filter((id) => (sideBias.get(id) ?? SIDE_SPAN / 2) < SIDE_SPAN / 2)
    .sort(
      (a, b) => (sideBias.get(a) ?? 0) - (sideBias.get(b) ?? 0) || row.indexOf(a) - row.indexOf(b),
    );
  const rightClan = rest
    .filter((id) => !leftClan.includes(id))
    .sort(
      (a, b) => (sideBias.get(a) ?? 0) - (sideBias.get(b) ?? 0) || row.indexOf(a) - row.indexOf(b),
    );
  return [...leftClan, left, right, ...rightClan];
}

/**
 * People reached only through the left parent get a low bias; only through the
 * right parent a high one. Shared people sit in the middle.
 */
function clanSideBias(
  focus: string,
  leftParent: string,
  rightParent: string,
  parents: Map<string, string[]>,
  children: Map<string, string[]>,
  siblingOf: Map<string, string[]>,
): Map<string, number> {
  const leftClan = clanFromParent(leftParent, focus, parents, children, siblingOf);
  const rightClan = clanFromParent(rightParent, focus, parents, children, siblingOf);
  const bias = new Map<string, number>();
  for (const id of leftClan) {
    if (!rightClan.has(id)) bias.set(id, 0);
  }
  for (const id of rightClan) {
    if (!leftClan.has(id)) bias.set(id, SIDE_SPAN);
  }
  bias.set(leftParent, 0);
  bias.set(rightParent, SIDE_SPAN);
  bias.set(focus, SIDE_SPAN / 2);
  return bias;
}

function clanFromParent(
  parent: string,
  focus: string,
  parents: Map<string, string[]>,
  children: Map<string, string[]>,
  siblingOf: Map<string, string[]>,
): Set<string> {
  const clan = new Set<string>([parent]);
  const climb = [parent];
  while (climb.length > 0) {
    const id = climb.pop();
    if (!id) break;
    for (const ancestor of parents.get(id) ?? []) {
      if (clan.has(ancestor)) continue;
      clan.add(ancestor);
      climb.push(ancestor);
    }
  }
  let grew = true;
  while (grew) {
    grew = false;
    for (const id of [...clan]) {
      for (const other of siblingOf.get(id) ?? []) {
        if (other === focus || clan.has(other)) continue;
        clan.add(other);
        grew = true;
      }
      for (const parentId of parents.get(id) ?? []) {
        for (const child of children.get(parentId) ?? []) {
          if (child === focus || child === id || clan.has(child)) continue;
          if (!sameSiblings(id, child, parents, siblingOf)) continue;
          clan.add(child);
          grew = true;
        }
      }
      for (const child of children.get(id) ?? []) {
        if (child === focus || clan.has(child)) continue;
        clan.add(child);
        grew = true;
      }
    }
  }
  clan.delete(focus);
  return clan;
}

function orderLevel(
  row: string[],
  reference: string[],
  parents: Map<string, string[]>,
  children: Map<string, string[]>,
  partners: Map<string, string[]>,
  siblingOf: Map<string, string[]>,
  byBirth: (left: string, right: string) => number,
  toward: "parents" | "children",
  sideBias: Map<string, number>,
): string[] {
  if (row.length <= 1) return row;
  const score = new Map<string, number>();
  for (const id of row) {
    const related = toward === "parents" ? (parents.get(id) ?? []) : (children.get(id) ?? []);
    const partnerRelated = (partners.get(id) ?? []).flatMap((partner) =>
      toward === "parents" ? (parents.get(partner) ?? []) : (children.get(partner) ?? []),
    );
    const barycentric = rank([...related, ...partnerRelated], reference);
    const bias = sideBias.size === 0 ? 0 : (sideBias.get(id) ?? SIDE_SPAN / 2);
    score.set(id, barycentric + bias);
  }
  const packs = siblingPacks(row, parents, siblingOf, partners);
  packs.sort((left, right) => {
    const leftScore = average(left.map((id) => score.get(id) ?? 0));
    const rightScore = average(right.map((id) => score.get(id) ?? 0));
    if (leftScore !== rightScore) return leftScore - rightScore;
    return byBirth(left[0] ?? "", right[0] ?? "");
  });
  const ordered: string[] = [];
  for (const pack of packs) {
    ordered.push(
      ...orderSiblingPack(pack, score, parents, siblingOf, partners, byBirth, reference),
    );
  }
  return ordered;
}

function siblingPacks(
  row: string[],
  parents: Map<string, string[]>,
  siblingOf: Map<string, string[]>,
  partners: Map<string, string[]>,
): string[][] {
  const pending = new Set(row);
  const packs: string[][] = [];
  for (const start of row) {
    if (!pending.has(start)) continue;
    const blood: string[] = [];
    const queue = [start];
    pending.delete(start);
    while (queue.length > 0) {
      const id = queue.pop();
      if (!id) break;
      blood.push(id);
      for (const other of row) {
        if (!pending.has(other)) continue;
        if (!sameSiblings(id, other, parents, siblingOf)) continue;
        pending.delete(other);
        queue.push(other);
      }
    }
    if (blood.length > 1) {
      packs.push(blood);
      continue;
    }
    pending.add(start);
  }
  for (const id of [...pending]) {
    if (!pending.has(id)) continue;
    const partner = (partners.get(id) ?? []).find((other) =>
      packs.some((pack) => pack.includes(other)),
    );
    if (partner) {
      const pack = packs.find((items) => items.includes(partner));
      if (pack) {
        pack.push(id);
        pending.delete(id);
        continue;
      }
    }
    const other = (partners.get(id) ?? []).find((item) => pending.has(item));
    if (other) {
      packs.push([id, other]);
      pending.delete(id);
      pending.delete(other);
      continue;
    }
    packs.push([id]);
    pending.delete(id);
  }
  return packs;
}

function orderSiblingPack(
  pack: string[],
  score: Map<string, number>,
  parents: Map<string, string[]>,
  siblingOf: Map<string, string[]>,
  partners: Map<string, string[]>,
  byBirth: (left: string, right: string) => number,
  reference: string[],
): string[] {
  const blood = pack.filter((id) =>
    pack.some((other) => other !== id && sameSiblings(id, other, parents, siblingOf)),
  );
  if (blood.length === 0) {
    return [...pack].sort(
      (left, right) => (score.get(left) ?? 0) - (score.get(right) ?? 0) || byBirth(left, right),
    );
  }
  const external = pack.filter((id) => !blood.includes(id));
  const byScore = (left: string, right: string) =>
    (score.get(left) ?? 0) - (score.get(right) ?? 0) || byBirth(left, right);
  const withInLaw = blood.filter((id) =>
    (partners.get(id) ?? []).some((partner) => external.includes(partner)),
  );
  const plain = blood.filter((id) => !withInLaw.includes(id)).sort(byScore);
  const leftEdge: string[] = [];
  const rightEdge: string[] = [];
  for (const id of withInLaw) {
    const partner = (partners.get(id) ?? []).find((other) => external.includes(other));
    if (!partner) {
      rightEdge.push(id);
      continue;
    }
    const own = rank(parents.get(id) ?? [], reference);
    const theirs = rank(parents.get(partner) ?? [], reference);
    if (theirs < own || (score.get(partner) ?? 0) < (score.get(id) ?? 0)) leftEdge.push(id);
    else rightEdge.push(id);
  }
  leftEdge.sort(byScore);
  rightEdge.sort(byScore);
  const result: string[] = [];
  const takePartners = (id: string) => {
    for (const partner of partners.get(id) ?? []) {
      if (!external.includes(partner) || result.includes(partner)) continue;
      result.push(partner);
    }
  };
  for (const id of leftEdge) {
    takePartners(id);
    result.push(id);
  }
  for (const id of plain) result.push(id);
  for (const id of rightEdge) {
    result.push(id);
    takePartners(id);
  }
  for (const id of external) {
    if (!result.includes(id)) result.push(id);
  }
  return result;
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Same shape as Rust `PartialDate::sort_key`, so year-only and full dates line up. */
function birthSortKey(person: TreePerson): string | null {
  if (person.birth) return dateSortKey(person.birth);
  if (person.birthYear != null) return `${String(person.birthYear).padStart(4, "0")}-00-00`;
  return null;
}

function dateSortKey(date: PartialDate): string {
  const year = date.precision === "decade" ? date.decade : date.year;
  const month = date.precision === "day" || date.precision === "month" ? date.month : 0;
  const day = date.precision === "day" ? date.day : 0;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function compareBirth(
  left: string | null | undefined,
  right: string | null | undefined,
  leftName: string | undefined,
  rightName: string | undefined,
  order: SiblingOrder,
): number {
  if (left == null && right == null) {
    return (leftName ?? "").localeCompare(rightName ?? "");
  }
  if (left == null) return 1;
  if (right == null) return -1;
  const compared = left.localeCompare(right);
  return order === "oldest" ? compared : -compared;
}
