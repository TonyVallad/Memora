import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { api, type PartialDate, type SearchHit, type UserProfile } from "../api";
import { formatPartialDate } from "../dates";
import { useLanguage, useT, type Translate } from "../i18n";
import { thumbStyle, usePreviewSizes } from "../previewSize";
import { displayThumbId } from "../thumbnails";
import { dismissPreviews, PictureHover } from "./FaceCrop";
import { Thumbnail } from "./Thumbnail";

/** Gallery thumb file id: favorite (primary) version or original version. */
export function galleryThumbId(hit: SearchHit, showFavorite: boolean): string {
  return displayThumbId(hit, showFavorite);
}

export function fileNameFromPath(path: string): string {
  const relative = path.startsWith("video:") ? path.slice("video:".length) : path;
  const parts = relative.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] || path;
}

export function dayGroupKey(date: PartialDate | null): string | null {
  if (!date) return null;
  switch (date.precision) {
    case "day":
      return `${date.year}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;
    case "month":
      return `${date.year}-${String(date.month).padStart(2, "0")}`;
    case "year":
      return String(date.year);
    case "decade":
      return `${date.decade}s`;
  }
}

function dateSortValue(date: PartialDate | null, time: SearchHit["time"]): string {
  if (!date) return "";
  let day: string;
  switch (date.precision) {
    case "day":
      day = `${date.year}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;
      break;
    case "month":
      day = `${date.year}-${String(date.month).padStart(2, "0")}-00`;
      break;
    case "year":
      day = `${date.year}-00-00`;
      break;
    case "decade":
      day = `${date.decade}-00-00`;
      break;
  }
  if (!time) return `${day}T00:00:00`;
  return `${day}T${String(time.hour).padStart(2, "0")}:${String(time.minute).padStart(2, "0")}:${String(time.second).padStart(2, "0")}`;
}

function sortHits(hits: SearchHit[], sort: "date" | "name", descending: boolean): SearchHit[] {
  const copy = [...hits];
  copy.sort((a, b) => {
    let cmp: number;
    if (sort === "name") {
      cmp = fileNameFromPath(a.path).localeCompare(fileNameFromPath(b.path), undefined, {
        sensitivity: "base",
      });
    } else {
      const aKey = dateSortValue(a.date, a.time);
      const bKey = dateSortValue(b.date, b.time);
      if (!aKey && !bKey) cmp = a.id.localeCompare(b.id);
      else if (!aKey) cmp = 1;
      else if (!bKey) cmp = -1;
      else cmp = aKey.localeCompare(bKey);
    }
    if (cmp === 0) cmp = a.id.localeCompare(b.id);
    return descending ? -cmp : cmp;
  });
  return copy;
}

type GalleryGroup =
  | { kind: "undated"; hits: SearchHit[] }
  | { kind: "day"; key: string; label: string; hits: SearchHit[] };

function buildGroups(
  sorted: SearchHit[],
  groupByDate: boolean,
  descending: boolean,
  language: Parameters<typeof formatPartialDate>[1],
  t: Translate,
): GalleryGroup[] {
  if (!groupByDate) {
    return [{ kind: "day", key: "all", label: "", hits: sorted }];
  }
  const undated: SearchHit[] = [];
  const byDay = new Map<string, SearchHit[]>();
  for (const hit of sorted) {
    const key = dayGroupKey(hit.date);
    if (!key || !hit.date) {
      undated.push(hit);
      continue;
    }
    const list = byDay.get(key) ?? [];
    list.push(hit);
    byDay.set(key, list);
  }
  const groups: GalleryGroup[] = [];
  if (undated.length > 0) {
    groups.push({ kind: "undated", hits: undated });
  }
  const keys = [...byDay.keys()].sort((a, b) =>
    descending ? b.localeCompare(a) : a.localeCompare(b),
  );
  for (const key of keys) {
    const hits = byDay.get(key) ?? [];
    const sample = hits[0]?.date ?? null;
    groups.push({
      kind: "day",
      key,
      label: sample ? formatPartialDate(sample, language, t) : key,
      hits,
    });
  }
  return groups;
}

interface Props {
  profileId: string;
  hits: SearchHit[];
  thumbnailsDir: string;
  /** Face highlight box for person-profile galleries. */
  markFace?: (
    hit: SearchHit,
  ) => { x: number; y: number; width: number; height: number; versionId?: string } | null;
  selecting?: boolean;
  selected?: Set<string>;
  onToggle?: (id: string) => void;
  /** Select or clear every picture in a day / Undated group. */
  onToggleGroup?: (ids: string[]) => void;
  onOpen: (sortedIndex: number, sortedHits: SearchHit[]) => void;
  /** Extra toolbar controls after layout/sort (e.g. size slider already outside). */
  toolbarExtra?: ReactNode;
  /** When false, hide the built-in chrome (parent owns the bar). Default true. */
  showToolbar?: boolean;
  /** Render chrome into this element (e.g. collection tab bar) instead of above the grid. */
  toolbarHost?: HTMLElement | null;
  /**
   * Albums/events: open on date ascending (oldest first). The sort menu can still
   * choose newest-first for this visit; other galleries keep the profile default.
   */
  preferChronological?: boolean;
  /** Days whose library pictures are already shown. */
  shownDays?: ReadonlySet<string>;
  /** Adds every library picture from that exact day. */
  onShowDay?: (date: PartialDate) => void;
  /** When set, overrides the profile's group-by-date preference for this gallery. */
  groupByDate?: boolean;
}

export function PictureGallery({
  profileId,
  hits,
  thumbnailsDir,
  markFace,
  selecting = false,
  selected,
  onToggle,
  onToggleGroup,
  onOpen,
  toolbarExtra,
  showToolbar = true,
  toolbarHost = null,
  preferChronological = false,
  shownDays,
  onShowDay,
  groupByDate: groupByDateProp,
}: Props) {
  const t = useT();
  const language = useLanguage();
  const { pictures } = usePreviewSizes();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [showNames, setShowNames] = useState(false);
  const [showHud, setShowHud] = useState(true);
  const [sortMenu, setSortMenu] = useState(false);
  const [undatedCollapsed, setUndatedCollapsed] = useState(false);
  const [sortChoice, setSortChoice] = useState<{
    sort: "date" | "name";
    descending: boolean;
  } | null>(null);
  const sortScope = `${profileId ?? ""}:${preferChronological ? "1" : "0"}`;
  const [seenSortScope, setSeenSortScope] = useState(sortScope);
  if (seenSortScope !== sortScope) {
    setSeenSortScope(sortScope);
    setSortChoice(null);
  }

  useEffect(() => {
    let cancelled = false;
    void api.getStatus().then((status) => {
      if (cancelled) return;
      const found = status.profiles.find((item) => item.id === profileId) ?? null;
      setProfile(found);
      if (found) {
        setShowHud(found.viewerShowHud);
        setShowNames(found.galleryShowNames ?? false);
        setUndatedCollapsed(found.galleryUndatedCollapsed);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [profileId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      ) {
        return;
      }
      if (event.key === "n" || event.key === "N") {
        event.preventDefault();
        setShowNames((value) => {
          const next = !value;
          void api.setGalleryShowNames(profileId, next).then((updated) => setProfile(updated));
          return next;
        });
      }
      if (event.key === "h" || event.key === "H") {
        event.preventDefault();
        setShowHud((value) => {
          const next = !value;
          void api.setViewerShowHud(profileId, next).then((updated) => setProfile(updated));
          return next;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [profileId]);

  const profileSort = profile?.gallerySort === "name" ? "name" : "date";
  const profileDescending = profile?.gallerySortDesc ?? true;
  const sort = sortChoice?.sort ?? profileSort;
  const descending =
    sortChoice?.descending ?? (preferChronological && sort === "date" ? false : profileDescending);
  const layout = profile?.galleryLayout === "list" ? "list" : "grid";
  const groupByDate = groupByDateProp ?? profile?.galleryGroupByDate ?? true;
  const showFavorite = profile?.galleryShowFavorite ?? true;

  const sorted = useMemo(() => sortHits(hits, sort, descending), [hits, sort, descending]);
  const groups = useMemo(
    () => buildGroups(sorted, groupByDate, descending, language, t),
    [sorted, groupByDate, descending, language, t],
  );

  const flatIndex = (hitId: string): number => sorted.findIndex((hit) => hit.id === hitId);

  const setLayout = (next: "grid" | "list") => {
    dismissPreviews();
    void api.setGalleryLayout(profileId, next).then(setProfile);
  };

  const setSort = (next: "date" | "name", desc: boolean) => {
    dismissPreviews();
    setSortMenu(false);
    setSortChoice({ sort: next, descending: desc });
    void api.setGallerySort(profileId, next, desc).then(setProfile);
  };

  const toolbar = showToolbar && (
    <div className="gallery-chrome">
      <button
        type="button"
        className={layout === "grid" ? "icon-button primary" : "icon-button"}
        aria-label={t("gallery-layout-grid")}
        title={t("gallery-layout-grid")}
        aria-pressed={layout === "grid"}
        onClick={() => setLayout("grid")}
      >
        <GridIcon />
      </button>
      <button
        type="button"
        className={layout === "list" ? "icon-button primary" : "icon-button"}
        aria-label={t("gallery-layout-list")}
        title={t("gallery-layout-list")}
        aria-pressed={layout === "list"}
        onClick={() => setLayout("list")}
      >
        <ListIcon />
      </button>
      <div className="gallery-sort-wrap">
        <button
          type="button"
          className={sortMenu ? "icon-button primary" : "icon-button"}
          aria-label={t("gallery-sort")}
          title={t("gallery-sort")}
          aria-expanded={sortMenu}
          onClick={() => setSortMenu((open) => !open)}
        >
          <SortIcon />
        </button>
        {sortMenu && (
          <div className="gallery-sort-menu" role="menu">
            <button type="button" role="menuitem" onClick={() => setSort("date", true)}>
              {t("gallery-sort-date-newest")}
            </button>
            <button type="button" role="menuitem" onClick={() => setSort("date", false)}>
              {t("gallery-sort-date-oldest")}
            </button>
            <button type="button" role="menuitem" onClick={() => setSort("name", false)}>
              {t("gallery-sort-name-az")}
            </button>
            <button type="button" role="menuitem" onClick={() => setSort("name", true)}>
              {t("gallery-sort-name-za")}
            </button>
          </div>
        )}
      </div>
      {toolbarExtra}
    </div>
  );

  const renderHit = (hit: SearchHit) => {
    const index = flatIndex(hit.id);
    const chosen = selected?.has(hit.id) ?? false;
    const mark = markFace?.(hit) ?? null;
    const thumbId = galleryThumbId(hit, showFavorite);
    const gridHud =
      layout === "grid" && showHud ? (
        <>
          {hit.width && hit.height ? (
            <span className="gallery-tile-hud left">
              {hit.width}×{hit.height}
            </span>
          ) : null}
          {hit.date ? (
            <span className="gallery-tile-hud right">
              {formatPartialDate(hit.date, language, t)}
            </span>
          ) : null}
        </>
      ) : null;

    if (layout === "list") {
      return (
        <div key={hit.id} className={chosen ? "gallery-list-row selected" : "gallery-list-row"}>
          <button
            type="button"
            className="gallery-list-main"
            onClick={() =>
              selecting && onToggle
                ? onToggle(hit.id)
                : hit.video
                  ? undefined
                  : onOpen(index, sorted)
            }
          >
            <span className="gallery-list-thumb">
              {hit.needsAlignment ? <AlignMark /> : null}
              {hit.hasThumbnail ? (
                <PictureHover
                  pictureId={hit.id}
                  thumbId={thumbId}
                  thumbnailsDir={thumbnailsDir}
                  x={mark?.x ?? 0}
                  y={mark?.y ?? 0}
                  width={mark?.width ?? 0}
                  height={mark?.height ?? 0}
                  versionId={mark?.versionId}
                  mark={!!mark}
                  showNames={showNames}
                >
                  <Thumbnail
                    picture={hit}
                    thumbnailsDir={thumbnailsDir}
                    showFavorite={showFavorite}
                  />
                </PictureHover>
              ) : (
                <Thumbnail
                  picture={hit}
                  thumbnailsDir={thumbnailsDir}
                  showFavorite={showFavorite}
                />
              )}
            </span>
            <span className="gallery-list-meta">
              <span className="gallery-list-name">
                {fileNameFromPath(hit.path)}
                {hit.versoVersionId ? (
                  <VersoMark
                    pictureId={hit.id}
                    versoId={hit.versoVersionId}
                    thumbnailsDir={thumbnailsDir}
                    className="gallery-list-verso"
                  />
                ) : null}
              </span>
              <span className="muted">
                {hit.date ? formatPartialDate(hit.date, language, t) : t("gallery-undated")}
              </span>
            </span>
          </button>
          {selecting && <span className={chosen ? "tile-mark on" : "tile-mark"} />}
        </div>
      );
    }

    return (
      <div key={hit.id} className="tile-wrap">
        <button
          type="button"
          className={chosen ? "tile selected" : "tile"}
          onClick={() =>
            selecting && onToggle ? onToggle(hit.id) : hit.video ? undefined : onOpen(index, sorted)
          }
        >
          {hit.hasThumbnail ? (
            <PictureHover
              pictureId={hit.id}
              thumbId={thumbId}
              thumbnailsDir={thumbnailsDir}
              x={mark?.x ?? 0}
              y={mark?.y ?? 0}
              width={mark?.width ?? 0}
              height={mark?.height ?? 0}
              versionId={mark?.versionId}
              mark={!!mark}
              showNames={showNames}
            >
              <Thumbnail picture={hit} thumbnailsDir={thumbnailsDir} showFavorite={showFavorite} />
            </PictureHover>
          ) : (
            <Thumbnail picture={hit} thumbnailsDir={thumbnailsDir} showFavorite={showFavorite} />
          )}
        </button>
        {hit.needsAlignment ? <AlignMark /> : null}
        {hit.versoVersionId ? (
          <VersoMark
            pictureId={hit.id}
            versoId={hit.versoVersionId}
            thumbnailsDir={thumbnailsDir}
            className="gallery-tile-verso"
          />
        ) : null}
        {gridHud}
        {selecting && <span className={chosen ? "tile-mark on" : "tile-mark"} />}
      </div>
    );
  };

  const chrome =
    showToolbar && toolbar ? (toolbarHost ? createPortal(toolbar, toolbarHost) : toolbar) : null;

  return (
    <div className="picture-gallery">
      {chrome}
      {groups.map((group, groupIndex) => {
        const divider = groupIndex > 0 ? <div className="gallery-group-divider" /> : null;
        if (group.kind === "undated") {
          const ids = group.hits.map((hit) => hit.id);
          return (
            <section key="undated" className="gallery-group">
              {divider}
              <div className="gallery-group-toolbar">
                <button
                  type="button"
                  className="gallery-group-head"
                  aria-expanded={!undatedCollapsed}
                  onClick={() => setUndatedCollapsed((value) => !value)}
                >
                  <span className={undatedCollapsed ? "gallery-chevron" : "gallery-chevron open"}>
                    ▸
                  </span>
                  <span>{t("gallery-undated")}</span>
                  <span className="muted">{t("picture-count", { count: group.hits.length })}</span>
                </button>
                {selecting && onToggleGroup && (
                  <GroupSelectButton ids={ids} selected={selected} onToggleGroup={onToggleGroup} />
                )}
              </div>
              {!undatedCollapsed && (
                <div
                  className={layout === "list" ? "gallery-list" : "recent-grid sized"}
                  style={layout === "grid" ? thumbStyle(pictures) : undefined}
                >
                  {group.hits.map(renderHit)}
                </div>
              )}
            </section>
          );
        }
        const ids = group.hits.map((hit) => hit.id);
        const day = group.hits[0]?.date;
        const dayButton =
          groupByDate && onShowDay && day && day.precision === "day" ? (
            <button
              type="button"
              className={shownDays?.has(group.key) ? "icon-button on" : "icon-button"}
              aria-pressed={shownDays?.has(group.key) === true}
              aria-label={t("people-day-all")}
              title={t("people-day-all")}
              onClick={() => onShowDay(day)}
            >
              <DayPicturesIcon />
            </button>
          ) : null;
        return (
          <section key={group.key} className="gallery-group">
            {divider}
            {(group.label || dayButton || (selecting && onToggleGroup)) && (
              <div className="gallery-group-toolbar">
                {group.label ? <h4 className="gallery-group-label">{group.label}</h4> : <span />}
                {dayButton}
                {selecting && onToggleGroup && (
                  <GroupSelectButton ids={ids} selected={selected} onToggleGroup={onToggleGroup} />
                )}
              </div>
            )}
            <div
              className={layout === "list" ? "gallery-list" : "recent-grid sized"}
              style={layout === "grid" ? thumbStyle(pictures) : undefined}
            >
              {group.hits.map(renderHit)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function GroupSelectButton({
  ids,
  selected,
  onToggleGroup,
}: {
  ids: string[];
  selected?: Set<string>;
  onToggleGroup: (ids: string[]) => void;
}) {
  const t = useT();
  const allSelected = ids.length > 0 && ids.every((id) => selected?.has(id));
  return (
    <button
      type="button"
      className={allSelected ? "icon-button primary" : "icon-button"}
      aria-label={t(allSelected ? "gallery-deselect-group" : "gallery-select-group")}
      title={t(allSelected ? "gallery-deselect-group" : "gallery-select-group")}
      aria-pressed={allSelected}
      onClick={() => onToggleGroup(ids)}
    >
      <SelectGroupIcon />
    </button>
  );
}

function SelectGroupIcon() {
  return (
    <GalleryIcon>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M14 17l2 2 4-4" />
    </GalleryIcon>
  );
}

/** Orange A badge when a version still needs alignment. */
function AlignMark() {
  const t = useT();
  return (
    <span
      className="gallery-tile-align"
      title={t("gallery-needs-alignment")}
      aria-label={t("gallery-needs-alignment")}
    >
      A
    </span>
  );
}

/** Black V badge; hover enlarges the verso version, not the gallery favorite. */
function VersoMark({
  pictureId,
  versoId,
  thumbnailsDir,
  className,
}: {
  pictureId: string;
  versoId: string;
  thumbnailsDir: string;
  className: string;
}) {
  const t = useT();
  return (
    <span className={className}>
      <PictureHover
        pictureId={pictureId}
        thumbId={versoId}
        fallbackId={versoId}
        thumbnailsDir={thumbnailsDir}
        x={0}
        y={0}
        width={0}
        height={0}
        mark={false}
        showNames={false}
      >
        <span title={t("gallery-has-verso")} aria-label={t("gallery-has-verso")}>
          V
        </span>
      </PictureHover>
    </span>
  );
}

function DayPicturesIcon() {
  return (
    <GalleryIcon>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18" />
      <path d="M8 3v4" />
      <path d="M16 3v4" />
    </GalleryIcon>
  );
}

function GalleryIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="gallery-tool-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

function GridIcon() {
  return (
    <GalleryIcon>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </GalleryIcon>
  );
}

function ListIcon() {
  return (
    <GalleryIcon>
      <line x1="8" y1="6" x2="21" y2="6" />
      <line x1="8" y1="12" x2="21" y2="12" />
      <line x1="8" y1="18" x2="21" y2="18" />
      <line x1="3" y1="6" x2="3.01" y2="6" />
      <line x1="3" y1="12" x2="3.01" y2="12" />
      <line x1="3" y1="18" x2="3.01" y2="18" />
    </GalleryIcon>
  );
}

function SortIcon() {
  return (
    <GalleryIcon>
      <line x1="4" y1="6" x2="14" y2="6" />
      <line x1="4" y1="12" x2="11" y2="12" />
      <line x1="4" y1="18" x2="8" y2="18" />
      <polyline points="15 9 18 6 21 9" />
      <line x1="18" y1="6" x2="18" y2="18" />
    </GalleryIcon>
  );
}
