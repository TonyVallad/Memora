import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";

import { api, type GalleryEvent, type GalleryView, type PictureThumb } from "../api";
import { formatPartialDate } from "../dates";
import { useLanguage, useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { EventEditPanel, type EventPanelMode } from "./EventEditPanel";
import { Thumbnail } from "./Thumbnail";
import { Viewer } from "./Viewer";

const TILE = 180;
const GAP = 6;
const HEADER_HEIGHT = 56;

type Row =
  | { kind: "header"; event: GalleryEvent }
  | { kind: "pictures"; key: string; pictures: PictureThumb[] };

/** Flattens events into header rows and rows of at most `columns` pictures. */
export function buildRows(events: GalleryEvent[], columns: number): Row[] {
  const rows: Row[] = [];
  for (const event of events) {
    rows.push({ kind: "header", event });
    for (let i = 0; i < event.pictures.length; i += columns) {
      rows.push({
        kind: "pictures",
        key: `${event.id}:${i}`,
        pictures: event.pictures.slice(i, i + columns),
      });
    }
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
  libraryPath: string;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenPerson: (id: string, pictureId: string) => void;
  /** Picture to show again after closing a profile that was opened from the viewer. */
  reopenPictureId: string | null;
  onReopenHandled: () => void;
}

export function GallerySection({
  libraryPath,
  registerVersionDrop,
  onOpenPerson,
  reopenPictureId,
  onReopenHandled,
}: GalleryProps) {
  const t = useT();
  const { libraryVersion } = useImport();
  const [view, setView] = useState<GalleryView | null>(null);
  const { run, error } = useAction();

  useEffect(() => {
    void run(async () => setView(await api.getGallery()));
  }, [run, libraryVersion]);

  if (error) return <ErrorText error={error} />;
  if (!view) return <p className="muted">{t("loading")}</p>;
  if (view.total === 0) return <p className="muted">{t("gallery-empty")}</p>;
  return (
    <GalleryWithPanel
      view={view}
      libraryPath={libraryPath}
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
  libraryPath,
  registerVersionDrop,
  onOpenPerson,
  reopenPictureId,
  onReopenHandled,
}: GalleryProps & { view: GalleryView }) {
  const [selection, setSelection] = useState<Selection>(null);
  const pictures = view.events.flatMap((event) => event.pictures);
  const reopenIndex = reopenPictureId
    ? pictures.findIndex((picture) => picture.id === reopenPictureId)
    : -1;
  const [viewerIndex, setViewerIndex] = useState<number | null>(
    reopenIndex >= 0 ? reopenIndex : null,
  );
  const close = () => setSelection(null);
  const selectedEvent =
    selection?.kind === "event" ? view.events.find((e) => e.id === selection.id) : undefined;

  return (
    <div className="gallery-layout">
      <div className="gallery-main">
        <GalleryGrid
          view={view}
          selectedPictureId={null}
          onSelectPicture={(id) =>
            setViewerIndex(pictures.findIndex((picture) => picture.id === id))
          }
          onEditEvent={(id) => setSelection({ kind: "event", id, mode: "event" })}
        />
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
          onModeChange={(mode) => setSelection({ ...selection, mode })}
          onClose={close}
        />
      )}
    </div>
  );
}

interface GridProps {
  view: GalleryView;
  selectedPictureId: string | null;
  onSelectPicture: (id: string) => void;
  onEditEvent: (id: string) => void;
}

function GalleryGrid({ view, selectedPictureId, onSelectPicture, onEditEvent }: GridProps) {
  const t = useT();
  const language = useLanguage();
  const scrollRef = useRef<HTMLDivElement>(null);
  const width = useElementWidth(scrollRef);
  const columns = Math.max(1, Math.floor((width + GAP) / (TILE + GAP)));
  const rows = useMemo(() => buildRows(view.events, columns), [view.events, columns]);

  // eslint-disable-next-line react-hooks/incompatible-library -- the virtualizer is read during render only
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) => (rows[i]?.kind === "header" ? HEADER_HEIGHT : TILE + GAP),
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
                  />
                ) : (
                  <div className="thumb-row" style={{ gap: GAP }}>
                    {row.pictures.map((p) => (
                      <button
                        key={p.id}
                        className={p.id === selectedPictureId ? "tile selected" : "tile"}
                        style={{ width: TILE, height: TILE }}
                        onClick={() => onSelectPicture(p.id)}
                      >
                        <Thumbnail picture={p} thumbnailsDir={view.thumbnailsDir} />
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
}

function EventHeader({ event, dateText, onEdit }: EventHeaderProps) {
  const t = useT();
  return (
    <div className="event-header">
      <h3>{event.label ?? dateText}</h3>
      <span className="muted grow">
        {event.label ? `${dateText} · ` : ""}
        {t("picture-count", { count: event.pictures.length })}
      </span>
      <button className="small" onClick={onEdit}>
        {t("event-edit")}
      </button>
    </div>
  );
}
