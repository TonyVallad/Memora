import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";

import {
  api,
  type DeletePreview,
  type GalleryEvent,
  type GalleryView,
  type MapStyle,
  type PictureThumb,
  type SearchHit,
  type ViewMode,
} from "../api";
import { formatPartialDate } from "../dates";
import { useLanguage, useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { useAction } from "../useAction";
import { DeleteCollectionDialog } from "./ConfirmDialog";
import { ErrorText } from "./ErrorText";
import { EventEditPanel, type EventPanelMode } from "./EventEditPanel";
import { MapView } from "./MapSection";
import { Thumbnail } from "./Thumbnail";
import { TimelineView } from "./TimelineView";
import { Viewer } from "./Viewer";
import { SizeSlider, usePreviewSizes } from "../previewSize";
import { rememberView, ViewModeBar } from "./ViewModeBar";

const GAP = 6;
const HEADER_HEIGHT = 56;

type Row =
  | { kind: "header"; event: GalleryEvent }
  | { kind: "pictures"; key: string; pictures: PictureThumb[] };

/** Width of one picture at a fixed height, using its real proportions. */
export function pictureSpan(picture: PictureThumb, tile: number): number {
  const width = picture.width ?? 0;
  const height = picture.height ?? 0;
  if (width <= 0 || height <= 0) return tile;
  return Math.max(48, Math.round((tile * width) / height));
}

/** Flattens events into header rows and rows that fill `rowWidth`. */
export function buildRows(events: GalleryEvent[], rowWidth: number, tile: number): Row[] {
  const rows: Row[] = [];
  const limit = Math.max(tile, rowWidth);
  for (const event of events) {
    rows.push({ kind: "header", event });
    let batch: PictureThumb[] = [];
    let used = 0;
    const flush = () => {
      if (batch.length === 0) return;
      rows.push({ kind: "pictures", key: `${event.id}:${rows.length}`, pictures: batch });
      batch = [];
      used = 0;
    };
    for (const picture of event.pictures) {
      const span = pictureSpan(picture, tile);
      if (batch.length > 0 && used + GAP + span > limit) flush();
      used += batch.length === 0 ? span : GAP + span;
      batch.push(picture);
    }
    flush();
  }
  return rows;
}

function useElementWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

interface GalleryProps {
  profileId: string;
  libraryPath: string;
  mapStyle: MapStyle;
  onMapStyle: (style: MapStyle) => void;
  stripHeight: number;
  onStripHeight: (height: number, commit: boolean) => void;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenPerson: (id: string, pictureId: string) => void;
  /** Picture to show again after closing a profile that was opened from the viewer. */
  reopenPictureId: string | null;
  onReopenHandled: () => void;
}

export function GallerySection({
  profileId,
  libraryPath,
  mapStyle,
  onMapStyle,
  stripHeight,
  onStripHeight,
  registerVersionDrop,
  onOpenPerson,
  reopenPictureId,
  onReopenHandled,
}: GalleryProps) {
  const t = useT();
  const { libraryVersion } = useImport();
  const [view, setView] = useState<GalleryView | null>(null);
  const [mode, setMode] = useState<ViewMode>("grid");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const { run, error } = useAction();

  useEffect(() => {
    void run(async () => {
      const [gallery, found, people, modes] = await Promise.all([
        api.getGallery(),
        api.searchPictures({ people: [], matchAllPeople: false }),
        api.listPeople(),
        api.viewModes(profileId),
      ]);
      setView(gallery);
      setHits(found.hits);
      setNames(Object.fromEntries(people.items.map((person) => [person.id, person.displayName])));
      const saved = modes.gallery;
      if (saved === "grid" || saved === "map" || saved === "timeline") setMode(saved);
    });
  }, [run, libraryVersion, profileId]);

  if (error) return <ErrorText error={error} />;
  if (!view) return <p className="muted">{t("loading")}</p>;
  if (view.events.length === 0) return <p className="muted">{t("gallery-empty")}</p>;
  return (
    <GalleryWithPanel
      view={view}
      hits={hits}
      names={names}
      mode={mode}
      onMode={(next) => {
        setMode(next);
        rememberView(profileId, "gallery", next);
      }}
      profileId={profileId}
      libraryPath={libraryPath}
      mapStyle={mapStyle}
      onMapStyle={onMapStyle}
      stripHeight={stripHeight}
      onStripHeight={onStripHeight}
      registerVersionDrop={registerVersionDrop}
      onOpenPerson={onOpenPerson}
      reopenPictureId={reopenPictureId}
      onReopenHandled={onReopenHandled}
    />
  );
}

type Selection = { kind: "event"; id: string; mode: EventPanelMode } | null;

function GalleryWithPanel({
  view,
  hits,
  names,
  mode,
  onMode,
  profileId,
  libraryPath,
  mapStyle,
  onMapStyle,
  stripHeight,
  onStripHeight,
  registerVersionDrop,
  onOpenPerson,
  reopenPictureId,
  onReopenHandled,
}: GalleryProps & {
  view: GalleryView;
  hits: SearchHit[];
  names: Record<string, string>;
  mode: ViewMode;
  onMode: (mode: ViewMode) => void;
}) {
  const [selection, setSelection] = useState<Selection>(null);
  const [showFavorite, setShowFavorite] = useState(true);
  const pictures = view.events.flatMap((event) => event.pictures);

  useEffect(() => {
    let cancelled = false;
    void api.getStatus().then((status) => {
      if (cancelled) return;
      const found = status.profiles.find((item) => item.id === profileId);
      if (found) setShowFavorite(found.galleryShowFavorite ?? true);
    });
    return () => {
      cancelled = true;
    };
  }, [profileId]);
  const reopenIndex = reopenPictureId
    ? pictures.findIndex((picture) => picture.id === reopenPictureId)
    : -1;
  const [viewerIndex, setViewerIndex] = useState<number | null>(
    reopenIndex >= 0 ? reopenIndex : null,
  );
  const { refresh } = useImport();
  const { run, error, busy } = useAction();
  const [preview, setPreview] = useState<DeletePreview | null>(null);
  const [pendingEvent, setPendingEvent] = useState<string | null>(null);
  const { pictures: tile } = usePreviewSizes();
  const close = () => setSelection(null);
  const selectedEvent =
    selection?.kind === "event" ? view.events.find((e) => e.id === selection.id) : undefined;

  return (
    <div className="gallery-screen">
      <div className="page-tools">
        <ViewModeBar mode={mode} onChange={onMode} />
        {(mode === "grid" || mode === "timeline") && <SizeSlider kind="pictures" />}
      </div>
      <div className={mode === "map" ? "gallery-layout map-page" : "gallery-layout"}>
        <div className="gallery-main">
          {mode === "grid" && (
            <GalleryGrid
              key={tile}
              tile={tile}
              view={view}
              showFavorite={showFavorite}
              selectedPictureId={null}
              onSelectPicture={(id) => {
                const picture = pictures.find((item) => item.id === id);
                if (!picture || picture.video) return;
                setViewerIndex(pictures.findIndex((item) => item.id === id));
              }}
              onEditEvent={(id) => setSelection({ kind: "event", id, mode: "event" })}
              onDeleteEvent={(id) =>
                void run(async () => {
                  setPendingEvent(id);
                  setPreview(await api.previewDelete({ kind: "event", id }));
                })
              }
            />
          )}
          {mode === "timeline" && (
            <TimelineView
              hits={hits}
              events={view.events}
              thumbnailsDir={view.thumbnailsDir}
              names={names}
              showFavorite={showFavorite}
              place="library"
              onOpen={(id) => {
                const picture = pictures.find((item) => item.id === id);
                if (!picture || picture.video) return;
                setViewerIndex(pictures.findIndex((item) => item.id === id));
              }}
              onRange={() => undefined}
            />
          )}
          {mode === "map" && (
            <MapView
              personId={null}
              libraryPath={libraryPath}
              mapStyle={mapStyle}
              onMapStyle={onMapStyle}
              stripHeight={stripHeight}
              onStripHeight={onStripHeight}
              registerVersionDrop={registerVersionDrop}
              onOpenPerson={(id) => onOpenPerson(id, pictures[viewerIndex ?? 0]?.id ?? "")}
            />
          )}
        </div>
        {viewerIndex !== null && pictures.length > 0 && (
          <Viewer
            pictures={pictures}
            startIndex={viewerIndex}
            thumbnailsDir={view.thumbnailsDir}
            libraryPath={libraryPath}
            registerVersionDrop={registerVersionDrop}
            onOpenPerson={(id) => {
              const picture = pictures[viewerIndex ?? -1];
              if (picture) onOpenPerson(id, picture.id);
            }}
            onClose={() => {
              setViewerIndex(null);
              onReopenHandled();
            }}
          />
        )}
        {selection?.kind === "event" && selectedEvent && (
          <EventEditPanel
            event={selectedEvent}
            mode={selection.mode}
            onModeChange={(next) => setSelection({ ...selection, mode: next })}
            onClose={close}
          />
        )}
        <ErrorText error={error} />
        {preview && pendingEvent && (
          <DeleteCollectionDialog
            kind="event"
            preview={preview}
            busy={busy}
            onCancel={() => {
              setPreview(null);
              setPendingEvent(null);
            }}
            onDelete={(removePictures) =>
              void run(async () => {
                await api.deleteLibraryItems({ kind: "event", id: pendingEvent }, removePictures);
                setPreview(null);
                setPendingEvent(null);
                refresh();
              })
            }
          />
        )}
      </div>
    </div>
  );
}

interface GridProps {
  view: GalleryView;
  tile: number;
  showFavorite: boolean;
  selectedPictureId: string | null;
  onSelectPicture: (id: string) => void;
  onEditEvent: (id: string) => void;
  onDeleteEvent: (id: string) => void;
}

function GalleryGrid({
  view,
  tile,
  showFavorite,
  selectedPictureId,
  onSelectPicture,
  onEditEvent,
  onDeleteEvent,
}: GridProps) {
  const t = useT();
  const language = useLanguage();
  const scrollRef = useRef<HTMLDivElement>(null);
  const width = useElementWidth(scrollRef);
  const rows = useMemo(() => buildRows(view.events, width, tile), [view.events, width, tile]);

  // eslint-disable-next-line react-hooks/incompatible-library -- the virtualizer is read during render only
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) => (rows[i]?.kind === "header" ? HEADER_HEIGHT : tile + GAP),
    getItemKey: (i) => {
      const row = rows[i];
      if (!row) return i;
      return row.kind === "header" ? row.event.id : row.key;
    },
    overscan: 4,
  });

  return (
    <>
      <p className="muted">{t("picture-count", { count: view.total })}</p>
      <div className="gallery" ref={scrollRef}>
        <div className="gallery-inner" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((item) => {
            const row = rows[item.index];
            if (!row) return null;
            return (
              <div
                key={item.key}
                className="gallery-row"
                style={{ height: item.size, transform: `translateY(${item.start}px)` }}
              >
                {row.kind === "header" ? (
                  <EventHeader
                    event={row.event}
                    dateText={formatPartialDate(row.event.date, language, t)}
                    onEdit={() => onEditEvent(row.event.id)}
                    onDelete={() => onDeleteEvent(row.event.id)}
                  />
                ) : (
                  <div className="thumb-row" style={{ gap: GAP }}>
                    {row.pictures.map((p) => (
                      <button
                        key={p.id}
                        className={p.id === selectedPictureId ? "tile selected" : "tile"}
                        style={{ width: pictureSpan(p, tile), height: tile }}
                        onClick={() => onSelectPicture(p.id)}
                      >
                        <Thumbnail
                          picture={p}
                          thumbnailsDir={view.thumbnailsDir}
                          showFavorite={showFavorite}
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

interface EventHeaderProps {
  event: GalleryEvent;
  dateText: string;
  onEdit: () => void;
  onDelete: () => void;
}

function EventHeader({ event, dateText, onEdit, onDelete }: EventHeaderProps) {
  const t = useT();
  const language = useLanguage();
  const end = event.end ? formatPartialDate(event.end, language, t) : "";
  return (
    <div className="event-header">
      <h3>{event.label ?? dateText}</h3>
      <span className="muted grow">
        {event.label ? `${dateText}${end ? ` – ${end}` : ""} · ` : ""}
        {t("picture-count", { count: event.pictures.length })}
      </span>
      <button className="small" onClick={onEdit}>
        {t("event-edit")}
      </button>
      <button className="small danger" onClick={onDelete}>
        {t("event-delete")}
      </button>
    </div>
  );
}
