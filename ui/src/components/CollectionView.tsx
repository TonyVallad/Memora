import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import {
  api,
  type AlbumSummary,
  type CommandError,
  type DeletePreview,
  type FaceBox,
  type CollectionFaces as CollectionFaceGroups,
  type MapStyle,
  type PartialDate,
  type PictureThumb,
  type CollectionTab,
  type SearchHit,
  type TimeOfDay,
} from "../api";
import { formatDateRange, formatTime, sameDay } from "../dates";
import { useLanguage, useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { BackButton, cardStyle, SizeSlider, thumbStyle, usePreviewSizes } from "../previewSize";
import { usePickerHold } from "../pickerHold";
import { useAction } from "../useAction";
import { BulkDateDialog } from "./BulkDateDialog";
import { ConfirmDialog } from "./ConfirmDialog";
import { ErrorText } from "./ErrorText";
import { dismissPreviews, PictureHover } from "./FaceCrop";
import { fileNameFromPath } from "./PictureGallery";
import { MapView } from "./MapSection";
import { usePeople } from "./NameField";
import { PersonName } from "./PersonName";
import { PersonPhoto } from "./Portrait";
import { displayThumbId } from "../thumbnails";
import { PictureGallery } from "./PictureGallery";
import { GalleryGroupToggles } from "./GalleryGroupToggles";
import { MoveToAlbumDialog, MoveToAlbumIcon } from "./MoveToAlbumDialog";
import { AlbumCover } from "./AlbumCover";
import { CollectionFaces } from "./CollectionFaces";
import { Thumbnail } from "./Thumbnail";
import { TimelineView } from "./TimelineView";
import { Viewer } from "./Viewer";
import { rememberView } from "./ViewModeBar";
import { toggleGroupSelection } from "./gallerySelection";

type Tab = CollectionTab;

export type AlbumFilter =
  { scope: "all" } | { scope: "direct" } | { scope: "child"; childId: string };

interface EventChoice {
  id: string;
  title: string;
}

interface Props {
  kind: "album" | "event";
  title: string;
  description: string | null;
  rangeStart: PartialDate | null;
  rangeEnd: PartialDate | null;
  rangeStartTime: TimeOfDay | null;
  rangeEndTime: TimeOfDay | null;
  /** Dates were set on the album, rather than taken from the pictures. */
  datesForced?: boolean;
  cover: PictureThumb | null;
  thumbnailsDir: string;
  hits: SearchHit[];
  names: Record<string, string>;
  profileId: string;
  libraryPath: string;
  mapStyle: MapStyle;
  onMapStyle: (style: MapStyle) => void;
  stripHeight: number;
  onStripHeight: (height: number, commit: boolean) => void;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenPerson: (id: string) => void;
  onBack: () => void;
  events: EventChoice[];
  albumId: string | null;
  eventId: string | null;
  /** Direct album members that can be removed. Every picture can leave an event. */
  removableIds: string[] | null;
  initialTab: CollectionTab;
  /** Direct child albums for the left filter rail (albums only). */
  childAlbums?: AlbumSummary[];
  albumFilter?: AlbumFilter;
  onAlbumFilter?: (filter: AlbumFilter) => void;
  groupByAlbum?: boolean;
  onGroupByAlbum?: (next: boolean) => void;
  onOpenAlbum?: (albumId: string) => void;
  onCover: (pictureId: string | null) => Promise<void>;
  onRemove: (ids: string[]) => Promise<void>;
  settings: (close: () => void) => ReactNode;
}

export function CollectionView({
  kind,
  title,
  description,
  rangeStart,
  rangeEnd,
  rangeStartTime,
  rangeEndTime,
  datesForced = false,
  cover,
  thumbnailsDir,
  hits,
  names,
  profileId,
  libraryPath,
  mapStyle,
  onMapStyle,
  stripHeight,
  onStripHeight,
  registerVersionDrop,
  onOpenPerson,
  onBack,
  events,
  albumId,
  eventId,
  removableIds,
  initialTab,
  childAlbums = [],
  albumFilter = { scope: "all" },
  onAlbumFilter,
  groupByAlbum = false,
  onGroupByAlbum,
  onOpenAlbum,
  onCover,
  onRemove,
  settings,
}: Props) {
  const t = useT();
  const { cards } = usePreviewSizes();
  const { refresh, libraryVersion } = useImport();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [showNames, setShowNames] = useState(false);
  const [showFavorite, setShowFavorite] = useState(true);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [menu, setMenu] = useState<"move" | null>(null);
  const [targetEvent, setTargetEvent] = useState("");
  const [moveAlbumOpen, setMoveAlbumOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [viewerHits, setViewerHits] = useState<SearchHit[]>(hits);
  const [subalbumsOpen, setSubalbumsOpen] = useState(true);
  const [preview, setPreview] = useState<DeletePreview | null>(null);
  const [dateEdit, setDateEdit] = useState(false);
  const [coverPickOpen, setCoverPickOpen] = useState(false);
  const [galleryChromeHost, setGalleryChromeHost] = useState<HTMLDivElement | null>(null);
  const [groupByDate, setGroupByDate] = useState(true);
  const [hour24, setHour24] = useState(true);
  const { run, error, busy } = useAction();
  const language = useLanguage();

  useEffect(() => {
    let cancelled = false;
    void api.getStatus().then((status) => {
      if (cancelled) return;
      const found = status.profiles.find((item) => item.id === profileId);
      if (found) {
        setShowNames(found.galleryShowNames ?? false);
        setShowFavorite(found.galleryShowFavorite ?? true);
        setGroupByDate(found.galleryGroupByDate ?? true);
        setHour24(found.clock24h ?? true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [profileId, libraryVersion]);

  useEffect(() => {
    if (tab !== "people") return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      ) {
        return;
      }
      if (event.key === "n" || event.key === "N") {
        setShowNames((value) => {
          const next = !value;
          void api.setGalleryShowNames(profileId, next);
          return next;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tab, profileId]);

  const chosen = new Set(selected);
  const removable = selected.filter((id) => removableIds === null || removableIds.includes(id));
  const hasSubalbums = kind === "album" && childAlbums.length > 0;
  const chooseTab = (next: Tab) => {
    dismissPreviews();
    setTab(next);
    if (next === "gallery" || next === "timeline" || next === "map") {
      rememberView(profileId, kind, next === "gallery" ? "grid" : next);
    }
  };

  const toggle = (id: string) => {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const toggleGroup = (ids: string[]) => {
    setSelected((current) => toggleGroupSelection(current, ids));
  };

  const finish = async (action: () => Promise<void>) => {
    await action();
    setSelected([]);
    setMenu(null);
    refresh();
  };

  return (
    <div className="collection">
      <header className="collection-head">
        <BackButton onClick={onBack} />
        <Cover
          albumId={kind === "album" ? (albumId ?? null) : null}
          picture={cover}
          thumbnailsDir={thumbnailsDir}
          onEdit={() => setCoverPickOpen(true)}
        />
        <div className="collection-title">
          <div className="collection-heading">
            <h3>{title}</h3>
            <span className="muted">{t("picture-count", { count: hits.length })}</span>
          </div>
          <CollectionRange
            start={rangeStart}
            end={rangeEnd}
            startTime={rangeStartTime}
            endTime={rangeEndTime}
            forced={datesForced}
            language={language}
            hour24={hour24}
          />
          {description && <p>{description}</p>}
        </div>
      </header>

      <div className="collection-bar">
        <div className="tabs">
          {(["gallery", "timeline", "map", "people"] as const).map((item) => (
            <button
              key={item}
              type="button"
              className={item === tab ? "tab active" : "tab"}
              onClick={() => chooseTab(item)}
            >
              {t(
                item === "gallery"
                  ? "nav-gallery"
                  : item === "timeline"
                    ? "view-timeline"
                    : item === "map"
                      ? "nav-map"
                      : "nav-people",
              )}
            </button>
          ))}
        </div>
        {tab === "gallery" && <div ref={setGalleryChromeHost} className="gallery-chrome-slot" />}
        {tab === "gallery" && kind === "album" && onGroupByAlbum && (
          <GalleryGroupToggles
            groupByAlbum={groupByAlbum}
            onGroupByAlbum={onGroupByAlbum}
            groupByDate={groupByDate}
            onGroupByDate={(next) => {
              setGroupByDate(next);
              void api.setGalleryGroupByDate(profileId, next);
            }}
          />
        )}
        {(tab === "gallery" || tab === "timeline") && <SizeSlider kind="pictures" />}
        <div className="row">
          <button
            type="button"
            className={selecting ? "primary" : ""}
            onClick={() => {
              setSelecting((current) => !current);
              setSelected([]);
              setMenu(null);
            }}
          >
            {t(selecting ? "cancel" : "collection-select")}
          </button>
          <button
            type="button"
            className={settingsOpen ? "primary" : ""}
            onClick={() => setSettingsOpen((current) => !current)}
          >
            {t(kind === "album" ? "album-settings" : "event-settings")}
          </button>
        </div>
      </div>

      {selecting && (
        <div className="collection-actions">
          <span className="muted">{t("collection-selected", { count: selected.length })}</span>
          <button
            type="button"
            disabled={busy || removable.length === 0}
            onClick={() => void run(() => finish(() => onRemove(removable)))}
          >
            {t(kind === "album" ? "album-remove-picture" : "collection-remove-event")}
          </button>
          <button
            type="button"
            disabled={busy || selected.length === 0}
            onClick={() => setDateEdit(true)}
          >
            {t("bulk-date-action")}
          </button>
          <button
            type="button"
            className="danger"
            disabled={busy || selected.length === 0}
            onClick={() =>
              void run(async () =>
                setPreview(await api.previewDelete({ kind: "pictures", ids: selected })),
              )
            }
          >
            {t("collection-delete")}
          </button>
          <button
            type="button"
            disabled={busy || selected.length === 0 || events.length === 0}
            onClick={() => setMenu(menu === "move" ? null : "move")}
          >
            {t("collection-move")}
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t("album-move")}
            title={t("album-move")}
            disabled={busy || selected.length === 0}
            onClick={() => setMoveAlbumOpen(true)}
          >
            <MoveToAlbumIcon />
          </button>
        </div>
      )}

      {menu === "move" && (
        <div className="row">
          <select
            value={targetEvent}
            onChange={(event) => setTargetEvent(event.target.value)}
            aria-label={t("collection-move")}
          >
            <option value="">{t("collection-move-choose")}</option>
            {events.map((event) => (
              <option key={event.id} value={event.id}>
                {event.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="primary"
            disabled={busy || targetEvent.length === 0}
            onClick={() =>
              void run(() => finish(() => api.movePicturesToEvent(selected, targetEvent)))
            }
          >
            {t("collection-move")}
          </button>
        </div>
      )}

      {moveAlbumOpen && (
        <MoveToAlbumDialog
          pictureIds={selected}
          currentAlbumId={albumId}
          onClose={() => setMoveAlbumOpen(false)}
          onMoved={() => {
            setMoveAlbumOpen(false);
            setSelected([]);
            setSelecting(false);
            refresh();
          }}
        />
      )}

      <ErrorText error={error} />

      <div className="collection-body">
        {hasSubalbums && tab === "gallery" && onAlbumFilter && !groupByAlbum && (
          <SubalbumBar
            open={subalbumsOpen}
            onToggle={() => setSubalbumsOpen((value) => !value)}
            childrenAlbums={childAlbums}
            filter={albumFilter}
            onFilter={onAlbumFilter}
            thumbnailsDir={thumbnailsDir}
          />
        )}
        <div className={tab === "map" ? "collection-main map" : "collection-main"}>
          {tab === "gallery" && groupByAlbum && childAlbums.length > 0 && onOpenAlbum && (
            <div className="card-grid album-group-cards" style={cardStyle(cards)}>
              {childAlbums.map((album) => (
                <button
                  key={album.id}
                  type="button"
                  className="preview-card"
                  onClick={() => onOpenAlbum(album.id)}
                >
                  <span className="preview-frame">
                    <AlbumCover
                      albumId={album.id}
                      picture={album.cover}
                      thumbnailsDir={thumbnailsDir}
                    />
                    <span
                      className="preview-photo-count"
                      aria-label={t("picture-count", { count: album.treePictureCount })}
                    >
                      {album.treePictureCount}
                    </span>
                  </span>
                  <span>{album.name}</span>
                </button>
              ))}
            </div>
          )}
          {tab === "gallery" && (
            <PictureGallery
              profileId={profileId}
              hits={hits}
              thumbnailsDir={thumbnailsDir}
              selecting={selecting}
              selected={chosen}
              onToggle={toggle}
              onToggleGroup={toggleGroup}
              toolbarHost={galleryChromeHost}
              groupByDate={groupByDate}
              preferChronological={kind === "album" || kind === "event"}
              onOpen={(index, sortedHits) => {
                if (sortedHits[index]?.video) return;
                setViewerHits(sortedHits);
                setOpen(index);
              }}
            />
          )}
          {tab === "timeline" && (
            <TimelineView
              hits={hits}
              thumbnailsDir={thumbnailsDir}
              names={names}
              showFavorite={showFavorite}
              place={kind === "album" ? "album" : "event"}
              albumId={albumId}
              eventId={eventId}
              showEnds={false}
              onOpen={(id, shown) => {
                if (shown.find((hit) => hit.id === id)?.video) return;
                setViewerHits(shown);
                setOpen(shown.findIndex((hit) => hit.id === id));
              }}
              onRange={() => undefined}
            />
          )}
          {tab === "map" && (
            <MapView
              personId={null}
              libraryPath={libraryPath}
              mapStyle={mapStyle}
              onMapStyle={onMapStyle}
              stripHeight={stripHeight}
              onStripHeight={onStripHeight}
              registerVersionDrop={registerVersionDrop}
              onOpenPerson={onOpenPerson}
              albumId={albumId}
              eventId={eventId}
            />
          )}
          {tab === "people" && (
            <CollectionPeople
              hits={hits}
              names={names}
              eventId={eventId}
              albumId={albumId}
              thumbnailsDir={thumbnailsDir}
              showNames={showNames}
              showFavorite={showFavorite}
              onOpenPerson={onOpenPerson}
              onOpenPicture={(id) => {
                setViewerHits(hits);
                setOpen(hits.findIndex((hit) => hit.id === id));
              }}
            />
          )}
        </div>
        {settingsOpen && settings(() => setSettingsOpen(false))}
      </div>

      {open !== null && viewerHits[open] && (
        <Viewer
          pictures={viewerHits}
          startIndex={open}
          thumbnailsDir={thumbnailsDir}
          libraryPath={libraryPath}
          registerVersionDrop={registerVersionDrop}
          onOpenPerson={onOpenPerson}
          onClose={() => setOpen(null)}
        />
      )}
      {dateEdit && (
        <BulkDateDialog
          pictureIds={selected}
          onClose={() => setDateEdit(false)}
          onApplied={() => {
            setDateEdit(false);
            setSelecting(false);
            setSelected([]);
            refresh();
          }}
        />
      )}
      {coverPickOpen && (
        <CollectionCoverPicker
          albumId={kind === "album" ? (albumId ?? null) : null}
          hits={hits}
          currentId={cover?.id ?? null}
          thumbnailsDir={thumbnailsDir}
          busy={busy}
          onClose={() => setCoverPickOpen(false)}
          onPick={(pictureId) =>
            void run(async () => {
              await onCover(pictureId);
              setCoverPickOpen(false);
              refresh();
            })
          }
        />
      )}
      {preview && (
        <ConfirmDialog
          title={t("delete-title")}
          confirmLabel={t("delete-confirm")}
          busy={busy}
          onCancel={() => setPreview(null)}
          onConfirm={() =>
            void run(() =>
              finish(async () => {
                await api.deleteLibraryItems({ kind: "pictures", ids: selected });
                setPreview(null);
              }),
            )
          }
          body={
            <>
              <p>{t("delete-pictures", { count: preview.pictures })}</p>
              {preview.otherAlbums.length > 0 && (
                <p>{t("delete-other-albums", { names: preview.otherAlbums.join(", ") })}</p>
              )}
            </>
          }
        />
      )}
    </div>
  );
}

function Cover({
  albumId,
  picture,
  thumbnailsDir,
  onEdit,
}: {
  albumId: string | null;
  picture: PictureThumb | null;
  thumbnailsDir: string;
  onEdit: () => void;
}) {
  const t = useT();
  return (
    <div className="collection-cover">
      {albumId ? (
        <AlbumCover albumId={albumId} picture={picture} thumbnailsDir={thumbnailsDir} />
      ) : (
        picture && <Thumbnail picture={picture} thumbnailsDir={thumbnailsDir} />
      )}
      <button
        type="button"
        className="icon-button collection-cover-edit"
        aria-label={t("collection-cover-edit")}
        title={t("collection-cover-edit")}
        onClick={onEdit}
      >
        <CoverEditIcon />
      </button>
    </div>
  );
}

/** An album offers the pictures of all its subalbums too, whatever the gallery is showing. */
function CollectionCoverPicker({
  albumId,
  hits,
  ...picker
}: {
  albumId: string | null;
  hits: SearchHit[];
  currentId: string | null;
  thumbnailsDir: string;
  busy: boolean;
  onClose: () => void;
  onPick: (pictureId: string | null) => void;
}) {
  const { run, error } = useAction();
  const [treeHits, setTreeHits] = useState<SearchHit[] | null>(null);

  useEffect(() => {
    if (!albumId) return;
    let cancelled = false;
    void run(async () => {
      const found = await api.searchPictures({
        people: [],
        matchAllPeople: false,
        albumId,
        albumScope: "all",
      });
      if (!cancelled) setTreeHits(found.hits);
    });
    return () => {
      cancelled = true;
    };
  }, [albumId, run]);

  const loading = albumId !== null && treeHits === null && error === null;
  return <CoverPicker {...picker} hits={treeHits ?? hits} loading={loading} error={error} />;
}

export function CoverPicker({
  hits,
  currentId,
  thumbnailsDir,
  busy,
  loading = false,
  error = null,
  onClose,
  onPick,
}: {
  hits: SearchHit[];
  currentId: string | null;
  thumbnailsDir: string;
  busy: boolean;
  loading?: boolean;
  error?: CommandError | null;
  onClose: () => void;
  onPick: (pictureId: string | null) => void;
}) {
  const t = useT();
  const ordered = useMemo(() => sortHitsChronological(hits), [hits]);

  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div
        className="modal cover-picker-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t("collection-cover-pick")}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="side-panel-header">
          <h3>{t("collection-cover-pick")}</h3>
          <button
            type="button"
            className="icon-button"
            aria-label={t("details-close")}
            title={t("details-close")}
            disabled={busy}
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>
        <ErrorText error={error} />
        {loading || ordered.length === 0 ? (
          <p className="muted">{t(loading ? "loading" : "collection-cover-empty")}</p>
        ) : (
          <div className="cover-picker-grid">
            {ordered.map((hit) => {
              const selected = hit.id === currentId;
              return (
                <button
                  key={hit.id}
                  type="button"
                  className={selected ? "cover-pick-cell selected" : "cover-pick-cell"}
                  disabled={busy}
                  aria-label={t("collection-cover")}
                  aria-pressed={selected}
                  onClick={() => onPick(hit.id)}
                >
                  <Thumbnail picture={hitAsThumb(hit)} thumbnailsDir={thumbnailsDir} />
                </button>
              );
            })}
          </div>
        )}
        <div className="row">
          <button type="button" disabled={busy} onClick={() => onPick(null)}>
            {t("collection-cover-latest")}
          </button>
        </div>
      </div>
    </div>
  );
}

function CollectionRange({
  start,
  end,
  startTime,
  endTime,
  forced,
  language,
  hour24,
}: {
  start: PartialDate | null;
  end: PartialDate | null;
  startTime: TimeOfDay | null;
  endTime: TimeOfDay | null;
  forced: boolean;
  language: ReturnType<typeof useLanguage>;
  hour24: boolean;
}) {
  const t = useT();
  const text = formatDateRange(start, end, language, t);
  if (!text) return null;
  const showTimes = sameDay(start, end ?? start) && (startTime !== null || endTime !== null);
  const times = showTimes ? rangeTimes(startTime, endTime, hour24) : null;
  return (
    <p className="collection-range muted">
      <span className="collection-range-date">
        {forced && (
          <span
            className="album-dates-set"
            title={t("album-dates-from-album")}
            aria-label={t("album-dates-from-album")}
          >
            <svg className="album-dates-icon" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="4" y="5" width="16" height="15" rx="2" />
              <path d="M8 3v4M16 3v4M4 10h16" />
            </svg>
          </span>
        )}
        {text}
      </span>
      {times && <span className="collection-range-times">{times}</span>}
    </p>
  );
}

function rangeTimes(
  startTime: TimeOfDay | null,
  endTime: TimeOfDay | null,
  hour24: boolean,
): string | null {
  if (startTime && endTime)
    return `${formatTime(startTime, hour24)} → ${formatTime(endTime, hour24)}`;
  const only = startTime ?? endTime;
  return only ? formatTime(only, hour24) : null;
}

function hitAsThumb(hit: SearchHit): PictureThumb {
  return {
    id: hit.id,
    hasThumbnail: hit.hasThumbnail,
    width: hit.width,
    height: hit.height,
    primaryVersionId: hit.primaryVersionId,
    originalVersionId: hit.originalVersionId,
    video: hit.video,
    fileName: fileNameFromPath(hit.path),
  };
}

function sortHitsChronological(hits: SearchHit[]): SearchHit[] {
  const copy = [...hits];
  copy.sort((a, b) => {
    const aKey = chronologicalKey(a.date, a.time);
    const bKey = chronologicalKey(b.date, b.time);
    if (!aKey && !bKey) return a.id.localeCompare(b.id);
    if (!aKey) return 1;
    if (!bKey) return -1;
    const cmp = aKey.localeCompare(bKey);
    return cmp === 0 ? a.id.localeCompare(b.id) : cmp;
  });
  return copy;
}

function chronologicalKey(date: PartialDate | null, time: TimeOfDay | null): string {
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

function CoverEditIcon() {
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
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function CloseIcon() {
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
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

function SubalbumBar({
  open,
  onToggle,
  childrenAlbums,
  filter,
  onFilter,
  thumbnailsDir,
}: {
  open: boolean;
  onToggle: () => void;
  childrenAlbums: AlbumSummary[];
  filter: AlbumFilter;
  onFilter: (filter: AlbumFilter) => void;
  thumbnailsDir: string;
}) {
  const t = useT();
  const selected =
    filter.scope === "all" ? "all" : filter.scope === "direct" ? "direct" : filter.childId;

  return (
    <aside className={open ? "subalbum-bar" : "subalbum-bar collapsed"}>
      <button
        type="button"
        className="icon-button subalbum-toggle"
        aria-label={t(open ? "gallery-subalbums-collapse" : "gallery-subalbums-expand")}
        title={t(open ? "gallery-subalbums-collapse" : "gallery-subalbums-expand")}
        onClick={onToggle}
      >
        <span className={open ? "gallery-chevron open" : "gallery-chevron"}>▸</span>
      </button>
      {open && (
        <div className="subalbum-list">
          <button
            type="button"
            className={selected === "all" ? "subalbum-item active" : "subalbum-item"}
            onClick={() => onFilter({ scope: "all" })}
          >
            <span className="subalbum-cover placeholder" />
            <span className="subalbum-meta">
              <span>{t("gallery-all-pictures")}</span>
            </span>
          </button>
          {childrenAlbums.map((album) => (
            <button
              key={album.id}
              type="button"
              className={selected === album.id ? "subalbum-item active" : "subalbum-item"}
              onClick={() => onFilter({ scope: "child", childId: album.id })}
            >
              <span className="subalbum-cover">
                <AlbumCover
                  albumId={album.id}
                  picture={album.cover}
                  thumbnailsDir={thumbnailsDir}
                />
              </span>
              <span className="subalbum-meta">
                <span>{album.name}</span>
                <span className="muted">{t("picture-count", { count: album.pictureCount })}</span>
              </span>
            </button>
          ))}
          <button
            type="button"
            className={selected === "direct" ? "subalbum-item active" : "subalbum-item"}
            onClick={() => onFilter({ scope: "direct" })}
          >
            <span className="subalbum-cover placeholder" />
            <span className="subalbum-meta">
              <span>{t("gallery-no-subalbum")}</span>
            </span>
          </button>
        </div>
      )}
    </aside>
  );
}

function CollectionPeople({
  hits,
  names,
  eventId,
  albumId,
  thumbnailsDir,
  showNames,
  showFavorite,
  onOpenPerson,
  onOpenPicture,
}: {
  hits: SearchHit[];
  names: Record<string, string>;
  eventId: string | null;
  albumId: string | null;
  thumbnailsDir: string;
  showNames: boolean;
  showFavorite: boolean;
  onOpenPerson: (id: string) => void;
  onOpenPicture: (id: string) => void;
}) {
  const t = useT();
  const { refresh, libraryVersion, faces: faceJobs } = useImport();
  const { people, thumbnailsDir: peopleDir } = usePeople();
  const { pictures } = usePreviewSizes();
  const tagged = peopleIn(hits, names);
  const [faceLoad, setFaceLoad] = useState<{
    eventId: string | null;
    albumId: string | null;
    groups: CollectionFaceGroups;
  } | null>(null);
  const [reload, setReload] = useState(0);
  const { holding, onPicker } = usePickerHold();
  const [focus, setFocus] = useState<string | null>(null);
  const [marks, setMarks] = useState<{
    personId: string;
    boxes: Record<string, FaceBox>;
  } | null>(null);
  const previousSuggestions = useRef<number | null>(null);
  const faces =
    faceLoad && faceLoad.eventId === eventId && faceLoad.albumId === albumId
      ? faceLoad.groups
      : null;

  useEffect(() => {
    if (holding) return;
    let live = true;
    api.collectionFaces(eventId, albumId).then(
      (rows) => {
        if (live) setFaceLoad({ eventId, albumId, groups: rows });
      },
      (error: unknown) => console.error("[faces]", error),
    );
    return () => {
      live = false;
    };
  }, [eventId, albumId, libraryVersion, reload, holding]);

  useEffect(() => {
    if (faces === null) {
      previousSuggestions.current = null;
      return;
    }
    const count = faces.suggested.length;
    const previous = previousSuggestions.current;
    previousSuggestions.current = count;
    if (previous === null || previous === 0 || count > 0) return;
    const pictureId = hits[0]?.id ?? faces.untagged[0]?.[0]?.pictureId ?? null;
    if (pictureId) void faceJobs.matchNearby(pictureId);
  }, [faces, hits, faceJobs]);

  useEffect(() => {
    if (!focus) return;
    const personId = focus;
    let live = true;
    api.personPictures(personId).then(
      (view) => {
        if (!live) return;
        setMarks({
          personId,
          boxes: Object.fromEntries(view.items.map((face) => [face.pictureId, face])),
        });
      },
      (error: unknown) => console.error("[faces]", error),
    );
    return () => {
      live = false;
    };
  }, [focus]);

  const untaggedCount = faces?.untagged.reduce((sum, group) => sum + group.length, 0) ?? 0;
  const waiting = (faces?.suggested.length ?? 0) + untaggedCount;
  const matchPictureId =
    hits[0]?.id ?? faces?.suggested[0]?.pictureId ?? faces?.untagged[0]?.[0]?.pictureId ?? null;
  const jobRunning = faceJobs.progress !== null;
  const tools = (
    <div className="row collection-faces-tools">
      <button
        type="button"
        className="icon-button"
        aria-label={t("collection-people-rescan")}
        title={t("collection-people-rescan-tip")}
        disabled={jobRunning}
        onClick={() => void faceJobs.startCollectionRescan(albumId, eventId)}
      >
        <RescanFacesIcon />
      </button>
      {waiting > 0 && (
        <button
          type="button"
          className="icon-button"
          aria-label={t("import-tag-match")}
          title={t("import-tag-match")}
          disabled={jobRunning || matchPictureId === null}
          onClick={() => {
            if (matchPictureId) void faceJobs.matchNearby(matchPictureId);
          }}
        >
          <MatchFacesIcon />
        </button>
      )}
    </div>
  );
  if (faces === null && tagged.length === 0) {
    return (
      <div>
        {tools}
        <ErrorText error={faceJobs.error} />
        <p className="muted">{t("loading")}</p>
      </div>
    );
  }
  if (faces !== null && tagged.length === 0 && waiting === 0) {
    return (
      <div>
        {tools}
        <ErrorText error={faceJobs.error} />
        <p className="muted">{t("collection-people-empty")}</p>
      </div>
    );
  }
  const dir = peopleDir || thumbnailsDir;
  const focused = focus ? tagged.find((person) => person.id === focus) : undefined;
  if (focused) {
    const shots = hits.filter((hit) => hit.people.includes(focused.id));
    return (
      <div>
        <div className="row">
          <BackButton onClick={() => setFocus(null)} />
          <PersonName
            person={people.find((item) => item.id === focused.id) ?? { displayName: focused.name }}
          />
        </div>
        <div className="recent-grid sized" style={thumbStyle(pictures)}>
          {shots.map((hit) => {
            const face = marks?.personId === focused.id ? marks.boxes[hit.id] : undefined;
            return (
              <button
                key={hit.id}
                type="button"
                className="tile"
                onClick={() => onOpenPicture(hit.id)}
              >
                {hit.hasThumbnail ? (
                  <PictureHover
                    pictureId={hit.id}
                    thumbId={displayThumbId(hit, showFavorite)}
                    thumbnailsDir={thumbnailsDir}
                    x={face?.x ?? 0}
                    y={face?.y ?? 0}
                    width={face?.width ?? 0}
                    height={face?.height ?? 0}
                    versionId={face?.versionId}
                    mark={face != null}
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
              </button>
            );
          })}
        </div>
      </div>
    );
  }
  return (
    <div>
      {tools}
      <ErrorText error={faceJobs.error} />
      <div className="people-tagged">
        {tagged.map((person) => {
          const summary = people.find((item) => item.id === person.id);
          return (
            <div key={person.id} className="people-tagged-card">
              <button type="button" onClick={() => setFocus(person.id)}>
                {summary ? (
                  <PersonPhoto person={summary} thumbnailsDir={dir} />
                ) : (
                  <span className="face-crop" />
                )}
              </button>
              <button type="button" className="review-name" onClick={() => onOpenPerson(person.id)}>
                <PersonName person={summary ?? { displayName: person.name }} />
              </button>
              <button type="button" className="muted" onClick={() => setFocus(person.id)}>
                {t("collection-person-tags", { count: person.count })}
              </button>
            </div>
          );
        })}
      </div>
      {faces !== null && waiting > 0 && (
        <CollectionFaces
          suggested={faces.suggested}
          untagged={faces.untagged}
          people={people}
          faceDir={dir}
          peopleDir={dir}
          margin={1.6}
          albumId={albumId}
          eventId={eventId}
          onOpen={onOpenPerson}
          onPickerOpen={onPicker}
          onChanged={() => {
            setReload((current) => current + 1);
            refresh();
          }}
        />
      )}
    </div>
  );
}

function RescanFacesIcon() {
  return (
    <svg className="mark-icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16.5 20 20.5" />
      <path d="M11 8.2v5.6M8.2 11h5.6" />
    </svg>
  );
}

function MatchFacesIcon() {
  return (
    <svg className="mark-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 12a8 8 0 1 1-2.2-5.5" />
      <path d="M20 5v5h-5" />
    </svg>
  );
}

function peopleIn(
  hits: SearchHit[],
  names: Record<string, string>,
): { id: string; name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const hit of hits) {
    const seen = new Set<string>();
    for (const id of hit.people) {
      if (seen.has(id)) continue;
      seen.add(id);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return [...counts]
    .map(([id, count]) => ({ id, name: names[id] ?? id, count }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function eventCover(pictures: PictureThumb[], chosen: string | null): PictureThumb | null {
  if (pictures.length === 0) return null;
  return pictures.find((picture) => picture.id === chosen) ?? pictures[pictures.length - 1] ?? null;
}
