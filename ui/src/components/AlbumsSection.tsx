import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

import {
  api,
  type AlbumDateMode,
  type AlbumDetails,
  type AlbumsListGroup,
  type AlbumSummary,
  type DeletePreview,
  type GalleryEvent,
  type LocationPrecision,
  type MapStyle,
  type PlaceHit,
  type CollectionTab,
  type SearchHit,
  type UserProfile,
} from "../api";
import { albumSectionTitle, buildAlbumSections } from "../albumGroups";
import { albumTrail, albumTreeIds } from "../albumTree";
import { formatAlbumDateRange, fromDateDraft, toDateDraft } from "../dates";
import { useLanguage, useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { cardStyle, SizeSlider, usePreviewSizes } from "../previewSize";
import { useAction } from "../useAction";
import { CollectionView, type AlbumFilter } from "./CollectionView";
import { DeleteCollectionDialog } from "./ConfirmDialog";
import { DateInput } from "./DateInput";
import { ErrorText } from "./ErrorText";
import { AlbumCover } from "./AlbumCover";
import { AlbumPicker } from "./AlbumPicker";
import { MoveToAlbumIcon } from "./MoveToAlbumDialog";

const PRECISIONS: LocationPrecision[] = ["exact", "city", "region", "country"];

interface Props {
  profileId: string;
  libraryPath: string;
  mapStyle: MapStyle;
  onMapStyle: (style: MapStyle) => void;
  stripHeight: number;
  onStripHeight: (height: number, commit: boolean) => void;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenPerson: (id: string) => void;
  collectionTab: CollectionTab;
  offTimelineTab: CollectionTab;
  /** Opens this album when the Albums section is shown from somewhere else. */
  focusAlbumId?: string | null;
}

export function AlbumsSection(props: Props) {
  const t = useT();
  const language = useLanguage();
  const { cards } = usePreviewSizes();
  const { libraryVersion } = useImport();
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [dir, setDir] = useState("");
  const [selected, setSelected] = useState<string | null>(props.focusAlbumId ?? null);
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const listRef = useRef<HTMLDivElement>(null);
  const listScroll = useRef(0);
  const { run, error } = useAction();

  useEffect(() => {
    let cancelled = false;
    void run(async () => {
      const [listed, gallery, status] = await Promise.all([
        api.listAlbums(),
        api.getGallery(),
        api.getStatus(),
      ]);
      if (cancelled) return;
      setAlbums(listed);
      setDir(gallery.thumbnailsDir);
      setProfile(status.profiles.find((item) => item.id === props.profileId) ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [run, libraryVersion, props.profileId]);

  const groupMode: AlbumsListGroup = profile?.albumsListGroup === "none" ? "none" : "year";
  const searching = query.trim().length > 0;

  const visibleIds = useMemo(() => visibleAlbumIds(albums, query), [albums, query]);

  const roots = useMemo(
    () => albums.filter((album) => !album.parentId && visibleIds.has(album.id)),
    [albums, visibleIds],
  );

  const sections = useMemo(() => buildAlbumSections(roots, groupMode), [roots, groupMode]);

  const setGroupMode = (next: AlbumsListGroup) => {
    void api.setAlbumsListGroup(props.profileId, next).then(setProfile);
  };

  const openAlbum = (id: string) => {
    if (!selected) listScroll.current = listRef.current?.scrollTop ?? 0;
    setSelected(id);
  };

  useLayoutEffect(() => {
    if (!selected && listRef.current) listRef.current.scrollTop = listScroll.current;
  }, [selected, albums.length]);

  return (
    <>
      {selected && (
        <AlbumPage
          albumId={selected}
          onBack={() => setSelected(null)}
          onOpenAlbum={openAlbum}
          {...props}
        />
      )}
      <div className="collection-page" ref={listRef} hidden={selected !== null}>
        <ErrorText error={error} />
        {albums.length === 0 ? (
          <>
            <div className="people-list-tools">
              <SizeSlider kind="cards" />
            </div>
            <p className="muted">{t("album-empty")}</p>
          </>
        ) : (
          <div className="albums-list">
            <div className="people-list-tools">
              <div className="people-search">
                <input
                  type="search"
                  value={query}
                  placeholder={t("album-search")}
                  aria-label={t("album-search")}
                  onChange={(event) => setQuery(event.target.value)}
                />
                {query && (
                  <button
                    type="button"
                    className="icon-button people-search-clear"
                    aria-label={t("album-search-clear")}
                    title={t("album-search-clear")}
                    onClick={() => setQuery("")}
                  >
                    <ClearIcon />
                  </button>
                )}
              </div>
              <div className="people-group-modes" role="group" aria-label={t("album-group-mode")}>
                <button
                  type="button"
                  className={groupMode === "year" ? "icon-button primary" : "icon-button"}
                  aria-label={t("album-group-year")}
                  title={t("album-group-year")}
                  aria-pressed={groupMode === "year"}
                  onClick={() => setGroupMode("year")}
                >
                  <YearGroupIcon />
                </button>
                <button
                  type="button"
                  className={groupMode === "none" ? "icon-button primary" : "icon-button"}
                  aria-label={t("album-group-none")}
                  title={t("album-group-none")}
                  aria-pressed={groupMode === "none"}
                  onClick={() => setGroupMode("none")}
                >
                  <FlatGroupIcon />
                </button>
              </div>
              <SizeSlider kind="cards" />
            </div>
            {roots.length === 0 ? (
              <p className="muted">{t("album-search-empty")}</p>
            ) : (
              sections.map((section) => {
                const closed = collapsed[section.key] === true;
                const title = albumSectionTitle(section, language, t);
                return (
                  <section
                    key={section.key}
                    className={
                      section.key === "off-timeline"
                        ? "people-section album-off-timeline"
                        : "people-section"
                    }
                  >
                    {title && (
                      <button
                        type="button"
                        className="people-section-head"
                        aria-expanded={!closed}
                        onClick={() =>
                          setCollapsed((current) => ({
                            ...current,
                            [section.key]: !closed,
                          }))
                        }
                      >
                        <span className={closed ? "gallery-chevron" : "gallery-chevron open"}>
                          ▸
                        </span>
                        <span>{title}</span>
                        <span className="muted">{section.albums.length}</span>
                      </button>
                    )}
                    {!closed && (
                      <div className="card-grid" style={cardStyle(cards)}>
                        {section.albums.map((album) => (
                          <AlbumCard
                            key={album.id}
                            album={album}
                            albums={albums}
                            visibleIds={visibleIds}
                            searching={searching}
                            dir={dir}
                            depth={0}
                            onOpen={openAlbum}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                );
              })
            )}
          </div>
        )}
      </div>
    </>
  );
}

function AlbumCard({
  album,
  albums,
  visibleIds,
  searching,
  dir,
  depth,
  onOpen,
}: {
  album: AlbumSummary;
  albums: AlbumSummary[];
  visibleIds: Set<string>;
  searching: boolean;
  dir: string;
  depth: number;
  onOpen: (id: string) => void;
}) {
  const t = useT();
  const language = useLanguage();
  const children = albums.filter((item) => item.parentId === album.id && visibleIds.has(item.id));
  const path = searching ? albumPathLabel(album, albums) : null;
  const dates = formatAlbumDateRange(album.start, album.end, language, t);
  return (
    <>
      <button
        type="button"
        className="preview-card"
        style={{ marginInlineStart: `${depth * 0.75}rem` }}
        onClick={() => onOpen(album.id)}
      >
        <span className="preview-frame">
          <AlbumCover albumId={album.id} picture={album.cover} thumbnailsDir={dir} />
          <span
            className="preview-photo-count"
            aria-label={t("picture-count", { count: album.treePictureCount })}
          >
            {album.treePictureCount}
          </span>
        </span>
        <span>{album.name}</span>
        {path && <span className="muted album-path">{path}</span>}
        {dates && (
          <span className="muted album-dates">
            {album.datesFromAlbum && (
              <span
                className="album-dates-set"
                title={t("album-dates-from-album")}
                aria-label={t("album-dates-from-album")}
              >
                <AlbumStartIcon />
              </span>
            )}
            {dates}
          </span>
        )}
        {children.length > 0 && (
          <span className="muted">{t("album-children", { count: children.length })}</span>
        )}
      </button>
      {searching &&
        children.map((child) => (
          <AlbumCard
            key={child.id}
            album={child}
            albums={albums}
            visibleIds={visibleIds}
            searching={searching}
            dir={dir}
            depth={depth + 1}
            onOpen={onOpen}
          />
        ))}
    </>
  );
}

function visibleAlbumIds(albums: AlbumSummary[], query: string): Set<string> {
  const trimmed = query.trim().toLocaleLowerCase();
  if (!trimmed) return new Set(albums.map((album) => album.id));

  const matches = new Set(
    albums.filter((album) => album.name.toLocaleLowerCase().includes(trimmed)).map((a) => a.id),
  );

  const byId = new Map(albums.map((album) => [album.id, album]));
  const visible = new Set<string>();

  const markAncestors = (id: string) => {
    let current: string | null | undefined = id;
    while (current) {
      if (visible.has(current)) break;
      visible.add(current);
      current = byId.get(current)?.parentId ?? null;
    }
  };

  for (const id of matches) {
    markAncestors(id);
  }
  return visible;
}

function albumPathLabel(album: AlbumSummary, albums: AlbumSummary[]): string | null {
  if (!album.parentId) return null;
  const byId = new Map(albums.map((item) => [item.id, item]));
  const parts: string[] = [];
  let current: string | null = album.parentId;
  let guard = 0;
  while (current && guard < 64) {
    const parent = byId.get(current);
    if (!parent) break;
    parts.unshift(parent.name);
    current = parent.parentId;
    guard += 1;
  }
  return parts.length > 0 ? parts.join(" › ") : null;
}

function AlbumStartIcon() {
  return (
    <svg className="album-dates-icon" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M8 3v4M16 3v4M4 10h16" />
    </svg>
  );
}

function ClearIcon() {
  return (
    <AlbumToolIcon>
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </AlbumToolIcon>
  );
}

function YearGroupIcon() {
  return (
    <svg className="gallery-tool-icon" viewBox="0 0 24 24" aria-hidden="true">
      <text x="12" y="17" textAnchor="middle" fontSize="11" fontWeight="700" fill="currentColor">
        20
      </text>
    </svg>
  );
}

function FlatGroupIcon() {
  return (
    <AlbumToolIcon>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </AlbumToolIcon>
  );
}

function AlbumToolIcon({ children }: { children: ReactNode }) {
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

function AlbumPage({
  albumId,
  onBack,
  onOpenAlbum,
  profileId,
  libraryPath,
  mapStyle,
  onMapStyle,
  stripHeight,
  onStripHeight,
  registerVersionDrop,
  onOpenPerson,
  collectionTab,
  offTimelineTab,
}: Props & { albumId: string; onBack: () => void; onOpenAlbum: (id: string) => void }) {
  const t = useT();
  const { refresh, libraryVersion } = useImport();
  const [album, setAlbum] = useState<AlbumDetails | null>(null);
  const [events, setEvents] = useState<GalleryEvent[]>([]);
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [dir, setDir] = useState("");
  const [names, setNames] = useState<Record<string, string>>({});
  const [filterAlbumId, setFilterAlbumId] = useState(albumId);
  const [albumFilter, setAlbumFilter] = useState<AlbumFilter>({ scope: "all" });
  const [groupByAlbum, setGroupByAlbum] = useState(true);
  const { run, error } = useAction();
  if (filterAlbumId !== albumId) {
    setFilterAlbumId(albumId);
    setAlbumFilter({ scope: "all" });
    setGroupByAlbum(true);
  }

  useEffect(() => {
    let cancelled = false;
    void run(async () => {
      const query = {
        people: [] as string[],
        matchAllPeople: false,
        albumId,
        albumScope: groupByAlbum ? "direct" : albumFilter.scope,
        albumChildId: !groupByAlbum && albumFilter.scope === "child" ? albumFilter.childId : null,
      };
      const [loaded, gallery, found, people, listed] = await Promise.all([
        api.getAlbum(albumId),
        api.getGallery(),
        api.searchPictures(query),
        api.listPeople(),
        api.listAlbums(),
      ]);
      if (cancelled) return;
      setAlbum(loaded);
      setEvents(gallery.events);
      setHits(found.hits);
      setDir(found.thumbnailsDir);
      setNames(Object.fromEntries(people.items.map((person) => [person.id, person.displayName])));
      setAlbums(listed);
    });
    return () => {
      cancelled = true;
    };
  }, [run, albumId, libraryVersion, albumFilter, groupByAlbum]);

  if (error && !album) return <ErrorText error={error} />;
  if (!album) return <p className="muted">{t("loading")}</p>;

  const linked = events.find((event) => event.id === album.eventId) ?? null;
  const rangeStart = album.displayStart ?? linked?.date ?? null;
  const rangeEnd = album.displayEnd ?? album.displayStart ?? linked?.end ?? linked?.date ?? null;

  return (
    <div className="collection-page open">
      <CollectionView
        kind="album"
        title={album.name}
        description={album.description}
        rangeStart={rangeStart}
        rangeEnd={rangeEnd}
        rangeStartTime={album.displayStart ? album.startTime : null}
        rangeEndTime={album.displayStart ? album.endTime : null}
        datesForced={album.dateMode === "manual" && album.start !== null}
        cover={album.cover}
        thumbnailsDir={dir}
        hits={hits}
        names={names}
        profileId={profileId}
        libraryPath={libraryPath}
        mapStyle={mapStyle}
        onMapStyle={onMapStyle}
        stripHeight={stripHeight}
        onStripHeight={onStripHeight}
        registerVersionDrop={registerVersionDrop}
        onOpenPerson={onOpenPerson}
        onBack={() => {
          if (album.parentId) onOpenAlbum(album.parentId);
          else onBack();
        }}
        events={events.map((event) => ({
          id: event.id,
          title: event.label ?? event.id,
        }))}
        albumId={album.id}
        eventId={null}
        removableIds={album.pictures}
        initialTab={album.onTimeline ? collectionTab : offTimelineTab}
        childAlbums={albums.filter((item) => item.parentId === album.id)}
        albumFilter={albumFilter}
        onAlbumFilter={setAlbumFilter}
        groupByAlbum={groupByAlbum}
        onGroupByAlbum={setGroupByAlbum}
        onOpenAlbum={onOpenAlbum}
        onCover={async (pictureId) => {
          setAlbum(await api.setAlbumCover(album.id, pictureId));
        }}
        onRemove={async (ids) => {
          setAlbum(await api.removeAlbumPictures(album.id, ids));
        }}
        settings={(close) => (
          <AlbumSettings
            album={album}
            albums={albums}
            thumbnailsDir={dir}
            events={events}
            onChanged={setAlbum}
            onDeleted={() => {
              refresh();
              onBack();
            }}
            onClose={close}
          />
        )}
      />
    </div>
  );
}

function AlbumSettings({
  album,
  albums,
  thumbnailsDir,
  events,
  onChanged,
  onDeleted,
  onClose,
}: {
  album: AlbumDetails;
  albums: AlbumSummary[];
  thumbnailsDir: string;
  events: GalleryEvent[];
  onChanged: (album: AlbumDetails) => void;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const { refresh } = useImport();
  const [name, setName] = useState(album.name);
  const [description, setDescription] = useState(album.description ?? "");
  const [dateMode, setDateMode] = useState<AlbumDateMode>(
    (album.dateMode as AlbumDateMode) || "from_pictures",
  );
  const [onTimeline, setOnTimeline] = useState(album.onTimeline);
  const [startDraft, setStartDraft] = useState(() => toDateDraft(album.start, null));
  const [endDraft, setEndDraft] = useState(() => toDateDraft(album.end, null));
  const [preview, setPreview] = useState<DeletePreview | null>(null);
  const [choosingPlace, setChoosingPlace] = useState(false);
  const { run, error, busy } = useAction();

  const moveTo = (parentId: string | null) => {
    setChoosingPlace(false);
    void run(async () => {
      const moved = await api.setAlbumParent(album.id, parentId);
      setOnTimeline(moved.onTimeline);
      onChanged(moved);
      refresh();
    });
  };

  const save = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    void run(async () => {
      let next = album;
      if (trimmed !== album.name) next = await api.renameAlbum(album.id, trimmed);
      if ((next.description ?? "") !== description.trim()) {
        next = await api.setAlbumDescription(album.id, description.trim() || null);
      }
      let start = null;
      let end = null;
      if (dateMode === "manual") {
        const parsedStart = fromDateDraft(startDraft);
        const parsedEnd = fromDateDraft(endDraft);
        if (parsedStart === "invalid" || parsedEnd === "invalid") return;
        start = parsedStart.date;
        end = parsedEnd.date;
      }
      next = await api.setAlbumDates(next.id, dateMode, start, end);
      if (next.onTimeline !== onTimeline) {
        next = await api.setAlbumOnTimeline(next.id, onTimeline);
      }
      onChanged(next);
      refresh();
    });
  };

  const toggleEvent = (eventId: string) => {
    const next = album.events.includes(eventId)
      ? album.events.filter((id) => id !== eventId)
      : [...album.events, eventId];
    void run(async () => {
      onChanged(await api.setAlbumEvents(album.id, next));
      refresh();
    });
  };

  return (
    <aside className="side-panel">
      <div className="side-panel-header">
        <h3>{t("album-settings")}</h3>
        <button type="button" onClick={onClose}>
          {t("details-close")}
        </button>
      </div>
      <form
        className="editor"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <label className="field">
          <span>{t("album-name")}</span>
          <input value={name} onChange={(event) => setName(event.target.value)} disabled={busy} />
        </label>
        <label className="field">
          <span>{t("collection-description")}</span>
          <textarea
            value={description}
            maxLength={2000}
            rows={3}
            onChange={(event) => setDescription(event.target.value)}
            disabled={busy}
          />
        </label>
        <label className="field">
          <span>{t("album-date-mode")}</span>
          <select
            value={dateMode}
            disabled={busy}
            onChange={(event) => setDateMode(event.target.value as AlbumDateMode)}
          >
            <option value="manual">{t("import-album-date-manual")}</option>
            <option value="from_pictures">{t("import-album-date-from-pictures")}</option>
            <option value="unknown">{t("import-album-date-unknown")}</option>
          </select>
        </label>
        <label className="check" title={t("album-not-on-timeline-tip")}>
          <input
            type="checkbox"
            checked={!onTimeline}
            disabled={busy}
            onChange={(event) => setOnTimeline(!event.target.checked)}
          />
          <span>{t("album-not-on-timeline")}</span>
        </label>
        {dateMode === "manual" && (
          <>
            <label className="field">
              <span>{t("album-date-start")}</span>
              <DateInput value={startDraft} onChange={setStartDraft} disabled={busy} />
            </label>
            <label className="field">
              <span>{t("album-date-end")}</span>
              <DateInput value={endDraft} onChange={setEndDraft} disabled={busy} />
            </label>
          </>
        )}
        <button type="submit" className="primary" disabled={busy || name.trim().length === 0}>
          {t("settings-save")}
        </button>
      </form>
      <div className="field">
        <span>{t("album-place")}</span>
        <div className="album-place">
          <span className="grow">
            {albumTrail(albums, album.parentId)
              .map((parent) => parent.name)
              .join(" › ") || t("album-place-root")}
          </span>
          <button
            type="button"
            className="icon-button"
            aria-label={t("album-place-move")}
            title={t("album-place-move")}
            disabled={busy}
            onClick={() => setChoosingPlace(true)}
          >
            <MoveToAlbumIcon />
          </button>
        </div>
      </div>
      {choosingPlace && (
        <AlbumPicker
          title={t("album-place-move")}
          albums={albums}
          hiddenIds={albumTreeIds(albums, album.id)}
          thumbnailsDir={thumbnailsDir}
          onClose={() => setChoosingPlace(false)}
          actions={(open) => {
            const target = open?.id ?? null;
            const current = target === album.parentId;
            return (
              <>
                <button
                  type="button"
                  className="primary"
                  disabled={current}
                  onClick={() => moveTo(target)}
                >
                  {t("album-place-here", { name: open?.name ?? t("album-place-root") })}
                </button>
                <span className="muted">
                  {current
                    ? t("album-place-current")
                    : t(open ? "album-place-album-hint" : "album-place-root-hint")}
                </span>
              </>
            );
          }}
        />
      )}
      <label className="field">
        <span>{t("album-link")}</span>
        <select
          value={album.eventId ?? ""}
          disabled={busy}
          onChange={(event) => {
            const eventId = event.target.value || null;
            void run(async () => {
              onChanged(await api.setAlbumLink(album.id, eventId));
              refresh();
            });
          }}
        >
          <option value="">{t("album-link-none")}</option>
          {events.map((event) => (
            <option key={event.id} value={event.id}>
              {event.label ?? event.id}
            </option>
          ))}
        </select>
      </label>
      <p className="muted hint">{t("album-link-hint")}</p>
      <fieldset>
        <legend>{t("album-events")}</legend>
        {events.map((event) => (
          <label key={event.id} className="check">
            <input
              type="checkbox"
              checked={album.events.includes(event.id)}
              disabled={busy}
              onChange={() => toggleEvent(event.id)}
            />
            {event.label ?? event.id}
          </label>
        ))}
      </fieldset>
      {album.coverPictureId && (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              onChanged(await api.setAlbumCover(album.id, null));
              refresh();
            })
          }
        >
          {t("collection-cover-latest")}
        </button>
      )}
      <AlbumPlace album={album} onChanged={onChanged} />
      <button
        type="button"
        className="danger"
        disabled={busy}
        onClick={() =>
          void run(async () => setPreview(await api.previewDelete({ kind: "album", id: album.id })))
        }
      >
        {t("album-delete")}
      </button>
      <ErrorText error={error} />
      {preview && (
        <DeleteCollectionDialog
          kind="album"
          preview={preview}
          busy={busy}
          onCancel={() => setPreview(null)}
          onDelete={(removePictures) =>
            void run(async () => {
              await api.deleteLibraryItems({ kind: "album", id: album.id }, removePictures);
              setPreview(null);
              onDeleted();
            })
          }
        />
      )}
    </aside>
  );
}

function AlbumPlace({
  album,
  onChanged,
}: {
  album: AlbumDetails;
  onChanged: (album: AlbumDetails) => void;
}) {
  const t = useT();
  const { refresh } = useImport();
  const [precision, setPrecision] = useState<LocationPrecision>(album.precision ?? "city");
  const [search, setSearch] = useState("");
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const { run, error, busy } = useAction();

  useEffect(() => {
    const query = search.trim();
    if (query.length < 2) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void api.searchPlaces(query).then(
        (found) => {
          if (!cancelled) setHits(found);
        },
        () => undefined,
      );
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search]);

  const shown = search.trim().length < 2 ? [] : hits;
  const current = [album.place.location, album.place.city, album.place.region, album.place.country]
    .filter((part): part is string => part != null && part.length > 0)
    .join(", ");

  return (
    <div className="editor">
      <label className="field">
        <span>{t("album-location")}</span>
        <select
          value={precision}
          disabled={busy}
          onChange={(event) => setPrecision(event.target.value as LocationPrecision)}
        >
          {PRECISIONS.map((item) => (
            <option key={item} value={item}>
              {t(`map-precision-${item}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="field map-search">
        <span>{t("map-search")}</span>
        <input value={search} disabled={busy} onChange={(event) => setSearch(event.target.value)} />
        {shown.length > 0 && (
          <ul className="map-places">
            {shown.map((hit) => (
              <li key={`${hit.name}-${hit.latitude}`}>
                <button
                  type="button"
                  onClick={() =>
                    void run(async () => {
                      onChanged(
                        await api.placeAlbum({
                          id: album.id,
                          latitude: hit.latitude,
                          longitude: hit.longitude,
                          precision,
                          fromSearch: true,
                        }),
                      );
                      setSearch("");
                      refresh();
                    })
                  }
                >
                  {[hit.name, hit.region, hit.country].filter((part) => part.length > 0).join(", ")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </label>
      {current && <p className="muted">{current}</p>}
      <p className="muted hint">{t("album-location-hint")}</p>
      <ErrorText error={error} />
      {album.latitude != null && (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              onChanged(await api.clearAlbumLocation(album.id));
              refresh();
            })
          }
        >
          {t("event-location-clear")}
        </button>
      )}
    </div>
  );
}
