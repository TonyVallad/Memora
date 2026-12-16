import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";

import { api, type GalleryEvent, type GalleryView, type PictureThumb } from "../api";
import { formatPartialDate } from "../dates";
import { useLanguage, useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { ErrorText } from "./ErrorText";
import { Thumbnail } from "./Thumbnail";
import { useAction } from "../useAction";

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

export function GallerySection() {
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
  return <GalleryGrid view={view} />;
}

function GalleryGrid({ view }: { view: GalleryView }) {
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
                  />
                ) : (
                  <div className="thumb-row" style={{ gap: GAP }}>
                    {row.pictures.map((p) => (
                      <div key={p.id} className="tile" style={{ width: TILE, height: TILE }}>
                        <Thumbnail picture={p} thumbnailsDir={view.thumbnailsDir} />
                      </div>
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

function EventHeader({ event, dateText }: { event: GalleryEvent; dateText: string }) {
  const t = useT();
  return (
    <div className="event-header">
      <h3>{event.label ?? dateText}</h3>
      <span className="muted">
        {event.label ? `${dateText} · ` : ""}
        {t("picture-count", { count: event.pictures.length })}
      </span>
    </div>
  );
}
