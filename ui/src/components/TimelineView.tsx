import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";

import {
  api,
  type PartialDate,
  type SearchHit,
  type TimeOfDay,
  type TimelineAlbum,
  type TimelineBoard,
  type TimelineBound,
  type TimelinePlace,
} from "../api";
import { formatPartialDate, formatTime } from "../dates";
import { useLanguage, useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { thumbStyle, usePreviewSizes } from "../previewSize";
import { displayThumbId } from "../thumbnails";
import { AlbumCover } from "./AlbumCover";
import { dayGroupKey } from "./PictureGallery";
import { dismissPreviews, PictureHover } from "./FaceCrop";
import { Thumbnail } from "./Thumbnail";

export interface TimelineEvent {
  id: string;
  label: string | null;
  date: PartialDate | null;
  end: PartialDate | null;
}

interface Props {
  hits: SearchHit[];
  events?: TimelineEvent[];
  thumbnailsDir: string;
  names: Record<string, string>;
  birth?: PartialDate | null;
  lanes?: boolean;
  showFavorite?: boolean;
  place?: TimelinePlace;
  albumId?: string | null;
  eventId?: string | null;
  personId?: string | null;
  onOpen: (id: string, hits: SearchHit[]) => void;
  onRange: (from: number | null, to: number | null) => void;
  showEnds?: boolean;
  onEnds?: (start: string, end: string) => void;
}

interface Span {
  start: number;
  end: number;
}

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const AXIS_PAD = 0.04;

export function TimelineView({
  hits,
  events = [],
  thumbnailsDir,
  names,
  birth = null,
  lanes = false,
  showFavorite = true,
  place = "library",
  albumId = null,
  eventId = null,
  personId = null,
  onOpen,
  onRange,
  showEnds = true,
  onEnds,
}: Props) {
  const t = useT();
  const language = useLanguage();
  const { pictures } = usePreviewSizes();
  const { libraryVersion } = useImport();
  const [albumHits, setAlbumHits] = useState<SearchHit[] | null>(null);
  const [dir, setDir] = useState(thumbnailsDir);
  const [board, setBoard] = useState<TimelineBoard | null>(null);
  const [selectedAlbum, setSelectedAlbum] = useState<string | null>(null);
  const [marked, setMarked] = useState<string | null>(null);
  const [showNames, setShowNames] = useState(false);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [fullLifespan, setFullLifespan] = useState(false);
  const [hour24, setHour24] = useState(true);
  const [graphWidth, setGraphWidth] = useState(0);
  const graphRef = useRef<HTMLDivElement | null>(null);
  const [range, setRange] = useState<Span | null>(null);
  const [drag, setDrag] = useState<Span | null>(null);
  const pictureNodes = useRef(new Map<string, HTMLButtonElement>());

  const sourceHits = albumId && albumHits ? albumHits : hits;
  const sourceDir = albumId && albumHits ? dir : thumbnailsDir;

  useEffect(() => {
    if (!albumId) return;
    let cancelled = false;
    void api
      .searchPictures({
        people: personId ? [personId] : [],
        matchAllPeople: false,
        albumId,
        albumScope: "all",
      })
      .then((found) => {
        if (cancelled) return;
        setAlbumHits(found.hits);
        setDir(found.thumbnailsDir);
      })
      .catch((error: unknown) => console.error("[timeline album]", error));
    return () => {
      cancelled = true;
    };
  }, [albumId, personId, libraryVersion]);

  useEffect(() => {
    let cancelled = false;
    const pictureIds = sourceHits.map((hit) => hit.id);
    void api
      .timelineBoard(pictureIds, place, albumId, eventId, personId, localToday())
      .then((next) => {
        if (!cancelled) setBoard(next);
      })
      .catch((error: unknown) => console.error("[timeline board]", error));
    return () => {
      cancelled = true;
    };
  }, [sourceHits, place, albumId, eventId, personId, libraryVersion]);

  const axis = useMemo(
    () => axisOf(board, sourceHits, events, place, fullLifespan),
    [board, sourceHits, events, place, fullLifespan],
  );
  const display = padAxis(axis);
  const albums = board?.albums ?? [];
  const selected = albums.find((album) => album.id === selectedAlbum) ?? null;
  const dated = sourceHits.filter((hit) => pictureDate(hit) !== null);
  const visible = dated
    .filter((hit) => !selected || selected.pictureIds.includes(hit.id))
    .filter((hit) => !range || overlapsRange(hit, range))
    .toSorted(compareHits);
  const people = distinctPeople(dated);
  const groups = groupByDate(visible, language, t);
  const firstVisible = visible[0] ?? null;
  const lastVisible = visible[visible.length - 1] ?? null;
  const pictureStart = firstVisible ? pictureDate(firstVisible) : null;
  const pictureEnd = lastVisible ? pictureDate(lastVisible) : null;
  const pictureStartTime = exactTime(firstVisible);
  const pictureEndTime = exactTime(lastVisible);
  const lifeSpan = place === "person" && fullLifespan;
  const showToolbar = place === "person" || selected !== null || range !== null;
  const startLabel = boundLabel(
    t,
    language,
    lifeSpan ? (board?.startKind ?? "pictures") : "pictures",
    lifeSpan ? (board?.start ?? null) : (pictureStart ?? board?.start ?? null),
    false,
    lifeSpan ? (board?.startTime ?? null) : pictureStartTime,
    hour24,
  );
  const endLabel = boundLabel(
    t,
    language,
    lifeSpan ? (board?.endKind ?? "pictures") : "pictures",
    lifeSpan ? (board?.end ?? null) : (pictureEnd ?? board?.end ?? null),
    true,
    lifeSpan ? (board?.endTime ?? null) : pictureEndTime,
    hour24,
  );

  useEffect(() => {
    onEnds?.(startLabel, endLabel);
  }, [onEnds, startLabel, endLabel]);

  useEffect(() => {
    let cancelled = false;
    void api.getStatus().then((status) => {
      if (cancelled) return;
      const found = status.profiles.find((item) => item.id === status.activeProfileId) ?? null;
      setProfileId(found?.id ?? null);
      setShowNames(found?.galleryShowNames ?? false);
      setHour24(found?.clock24h ?? true);
    });
    return () => {
      cancelled = true;
    };
  }, [libraryVersion]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      ) {
        return;
      }
      if ((event.key !== "n" && event.key !== "N") || !profileId) return;
      event.preventDefault();
      setShowNames((value) => {
        const next = !value;
        void api.setGalleryShowNames(profileId, next);
        return next;
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [profileId]);

  useEffect(() => {
    const node = graphRef.current;
    if (!node) return;
    const update = () => setGraphWidth(node.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!marked) return;
    pictureNodes.current.get(marked)?.scrollIntoView({
      block: "nearest",
      behavior: "smooth",
    });
  }, [marked, visible]);

  const chooseAlbum = (album: TimelineAlbum) => {
    setSelectedAlbum((current) => (current === album.id ? null : album.id));
  };

  const hoverPicture = (id: string) => {
    if (selected && !selected.pictureIds.includes(id)) setSelectedAlbum(null);
    setMarked(id);
  };

  return (
    <div className="timeline" style={thumbStyle(pictures)}>
      {showToolbar && (
        <div className="viewer-toolbar">
          {place === "person" && (
            <button
              type="button"
              className={fullLifespan ? "icon-button on" : "icon-button"}
              aria-pressed={fullLifespan}
              aria-label={t("timeline-lifespan")}
              title={t("timeline-lifespan-tip")}
              onClick={() => setFullLifespan((value) => !value)}
            >
              <LifespanIcon />
            </button>
          )}
          {selected && (
            <button type="button" onClick={() => setSelectedAlbum(null)}>
              {t("timeline-show-all")}
            </button>
          )}
          {range && (
            <button
              type="button"
              onClick={() => {
                setRange(null);
                onRange(null, null);
              }}
            >
              {t("timeline-clear-range")}
            </button>
          )}
        </div>
      )}
      {showEnds && (
        <div className="timeline-ends">
          <span>{startLabel}</span>
          <span>{endLabel}</span>
        </div>
      )}
      <div className="timeline-graph-scroll">
        <div className="timeline-graph" ref={graphRef}>
          <div className="timeline-ticks">
            {ticks(axis, display, language, hour24).map((tick) => (
              <span key={tick.key} className="timeline-tick" style={{ left: `${tick.at * 100}%` }}>
                {tick.label}
              </span>
            ))}
            {dayTicks(axis, display, language).map((tick) => (
              <span
                key={tick.key}
                className="timeline-tick day"
                style={{ left: `${tick.at * 100}%` }}
              >
                {tick.label}
              </span>
            ))}
            {fineTicks(axis, display, graphWidth, language, hour24).map((tick) => (
              <span
                key={tick.key}
                className="timeline-tick fine"
                style={{ left: `${tick.at * 100}%` }}
              >
                {tick.label}
              </span>
            ))}
          </div>
          {lanes && people.length >= 2 ? (
            people.map((personId) => (
              <Track
                key={personId}
                title={names[personId] ?? t("timeline-person")}
                hits={dated.filter((hit) => hit.people.includes(personId))}
                albums={albums}
                events={events}
                axis={display}
                bounds={axis}
                thumbnailsDir={sourceDir}
                selectedAlbum={selectedAlbum}
                marked={marked}
                hour24={hour24}
                graphWidth={graphWidth}
                range={drag ?? range}
                onAlbum={chooseAlbum}
                onHover={hoverPicture}
                onOpen={(id) => onOpen(id, visible)}
                onDrag={setDrag}
                onRange={(next) => {
                  setDrag(null);
                  setRange(next);
                  onRange(yearOf(next.start), yearOf(next.end));
                }}
              />
            ))
          ) : (
            <Track
              title=""
              hits={dated}
              albums={albums}
              events={events}
              axis={display}
              bounds={axis}
              thumbnailsDir={sourceDir}
              selectedAlbum={selectedAlbum}
              marked={marked}
              hour24={hour24}
              graphWidth={graphWidth}
              range={drag ?? range}
              onAlbum={chooseAlbum}
              onHover={hoverPicture}
              onOpen={(id) => onOpen(id, visible)}
              onDrag={setDrag}
              onRange={(next) => {
                setDrag(null);
                setRange(next);
                onRange(yearOf(next.start), yearOf(next.end));
              }}
            />
          )}
        </div>
      </div>
      <div className="timeline-pictures-scroll" onScroll={() => dismissPreviews()}>
        {groups.map((group) => (
          <section key={group.key} className="timeline-day">
            <h4 className="gallery-group-label">{group.label}</h4>
            <div className="timeline-strip">
              {group.hits.map((hit) => (
                <button
                  key={hit.id}
                  type="button"
                  ref={(node) => {
                    if (node) pictureNodes.current.set(hit.id, node);
                    else pictureNodes.current.delete(hit.id);
                  }}
                  className={
                    marked === hit.id ? "tile timeline-picture hot" : "tile timeline-picture"
                  }
                  onMouseEnter={() => hoverPicture(hit.id)}
                  onClick={() => onOpen(hit.id, visible)}
                >
                  {hit.hasThumbnail ? (
                    <PictureHover
                      pictureId={hit.id}
                      thumbId={displayThumbId(hit, showFavorite)}
                      thumbnailsDir={sourceDir}
                      x={0}
                      y={0}
                      width={0}
                      height={0}
                      mark={false}
                      showNames={showNames}
                    >
                      <Thumbnail
                        picture={hit}
                        thumbnailsDir={sourceDir}
                        showFavorite={showFavorite}
                      />
                    </PictureHover>
                  ) : (
                    <Thumbnail
                      picture={hit}
                      thumbnailsDir={sourceDir}
                      showFavorite={showFavorite}
                    />
                  )}
                  <AgeCaption birth={birth} hit={hit} />
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function Track({
  title,
  hits,
  albums,
  events,
  axis,
  bounds,
  thumbnailsDir,
  selectedAlbum,
  marked,
  hour24,
  graphWidth,
  range,
  onAlbum,
  onHover,
  onOpen,
  onDrag,
  onRange,
}: {
  title: string;
  hits: SearchHit[];
  albums: TimelineAlbum[];
  events: TimelineEvent[];
  axis: Span;
  bounds: Span;
  thumbnailsDir: string;
  selectedAlbum: string | null;
  marked: string | null;
  hour24: boolean;
  graphWidth: number;
  range: Span | null;
  onAlbum: (album: TimelineAlbum) => void;
  onHover: (id: string) => void;
  onOpen: (id: string) => void;
  onDrag: (range: Span | null) => void;
  onRange: (range: Span) => void;
}) {
  const t = useT();
  const language = useLanguage();
  const startDrag = useRef<number | null>(null);

  const at = (event: MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = rect.width <= 0 ? 0 : (event.clientX - rect.left) / rect.width;
    return axis.start + Math.min(1, Math.max(0, ratio)) * (axis.end - axis.start);
  };

  return (
    <div className="timeline-track">
      {title && <div className="timeline-lane-title">{title}</div>}
      <div
        className="timeline-track-body"
        style={{ height: 72 }}
        onMouseDown={(event) => {
          if (event.button !== 0) return;
          startDrag.current = at(event);
        }}
        onMouseMove={(event) => {
          if (startDrag.current === null) return;
          const now = at(event);
          onDrag({
            start: Math.min(startDrag.current, now),
            end: Math.max(startDrag.current, now),
          });
        }}
        onMouseUp={(event) => {
          if (startDrag.current === null) return;
          const now = at(event);
          const next = {
            start: Math.min(startDrag.current, now),
            end: Math.max(startDrag.current, now),
          };
          startDrag.current = null;
          if (next.end - next.start < DAY_MS / 2) {
            onDrag(null);
            return;
          }
          onRange(next);
        }}
      >
        <div className="timeline-axis" />
        {scaleMarkers(axis, bounds, graphWidth).map((marker) => (
          <div
            key={marker.key}
            className={`timeline-marker ${marker.unit}`}
            style={{ left: `${marker.at * 100}%`, opacity: marker.fade }}
          />
        ))}
        <div
          className="timeline-marker bound"
          style={{ left: `${ratio(bounds.start, axis) * 100}%` }}
        />
        <div
          className="timeline-marker bound"
          style={{ left: `${ratio(bounds.end, axis) * 100}%` }}
        />
        {marked &&
          (() => {
            const hit = hits.find((item) => item.id === marked);
            if (!hit) return null;
            return <PictureMark hit={hit} axis={axis} language={language} hour24={hour24} t={t} />;
          })()}
        {range && (
          <div
            className="timeline-range"
            style={{
              left: `${ratio(range.start, axis) * 100}%`,
              width: `${Math.max(0.4, (ratio(range.end, axis) - ratio(range.start, axis)) * 100)}%`,
            }}
          />
        )}
        {albums.map((album) => {
          const span = albumSpan(album, axis);
          return (
            <button
              key={album.id}
              type="button"
              className={selectedAlbum === album.id ? "timeline-album selected" : "timeline-album"}
              style={{
                left: `${span.left * 100}%`,
                width: `${Math.max(span.width * 100, 2)}%`,
                top: 8,
              }}
              title={album.name}
              onMouseDown={(event) => event.stopPropagation()}
              onClick={() => onAlbum(album)}
            >
              <AlbumCover
                albumId={album.id}
                picture={album.cover}
                thumbnailsDir={thumbnailsDir}
                className="timeline-album-cover"
              />
              <span>{album.name}</span>
            </button>
          );
        })}
        {eventBands(hits, events).map((event) => {
          const span = dateSpan(event.date, event.end, null, null, axis);
          if (!span) return null;
          return (
            <div
              key={event.id}
              className="timeline-event"
              title={event.label ?? ""}
              style={{ left: `${span.left * 100}%`, width: `${Math.max(span.width * 100, 0.4)}%` }}
            >
              {event.label ?? ""}
            </div>
          );
        })}
        {hits.map((hit) => {
          const date = pictureDate(hit);
          if (!date) return null;
          const span = pictureSpan(date, hit.time, axis);
          return (
            <button
              key={hit.id}
              type="button"
              className={marked === hit.id ? "timeline-bar hot" : "timeline-bar"}
              style={{
                left: `${span.left * 100}%`,
                width: span.width > 0.002 ? `${span.width * 100}%` : 2,
              }}
              aria-label={hit.path}
              onMouseEnter={() => onHover(hit.id)}
              onMouseDown={(event) => event.stopPropagation()}
              onClick={() => onOpen(hit.id)}
            />
          );
        })}
      </div>
    </div>
  );
}

function eventBands(hits: SearchHit[], events: TimelineEvent[]): TimelineEvent[] {
  const seen = new Set<string>();
  const bands: TimelineEvent[] = [];
  for (const hit of hits) {
    if (!hit.eventDate || seen.has(hit.eventId)) continue;
    seen.add(hit.eventId);
    bands.push({
      id: hit.eventId,
      label: hit.eventLabel,
      date: hit.eventDate,
      end: hit.eventEnd,
    });
  }
  for (const event of events) {
    if (!event.date || seen.has(event.id)) continue;
    seen.add(event.id);
    bands.push(event);
  }
  return bands;
}

function padAxis(axis: Span): Span {
  const span = Math.max(axis.end - axis.start, 1);
  const pad = span * AXIS_PAD;
  return { start: axis.start - pad, end: axis.end + pad };
}

function axisOf(
  board: TimelineBoard | null,
  hits: SearchHit[],
  events: TimelineEvent[],
  place: TimelinePlace,
  fullLifespan: boolean,
): Span {
  if (place !== "person" || !fullLifespan) {
    const points = hits.flatMap((hit) => {
      const date = pictureDate(hit);
      if (!date) return [];
      if (hit.time && date.precision === "day") {
        const at = startMs(date, hit.time);
        return [at, at];
      }
      return [startMs(date, null), endMs(date, null)];
    });
    if (points.length > 0) {
      const start = Math.min(...points);
      const end = Math.max(...points);
      return end > start ? { start, end } : { start, end: start + 3_600_000 };
    }
  }
  const start = board?.start ? startMs(board.start, board.startTime) : null;
  const end = board?.end ? endMs(board.end, board.endTime) : null;
  if (start !== null && end !== null && end > start) return { start, end };
  const dates = [
    ...hits.flatMap((hit) => {
      const date = pictureDate(hit);
      return date ? [startMs(date, hit.time), endMs(date, hit.time)] : [];
    }),
    ...events.flatMap((event) =>
      event.date ? [startMs(event.date, null), endMs(event.end ?? event.date, null)] : [],
    ),
  ];
  if (dates.length === 0) {
    const now = Date.now();
    return { start: now - DAY_MS, end: now + DAY_MS };
  }
  const from = Math.min(...dates);
  const to = Math.max(...dates);
  return to > from ? { start: from, end: to } : { start: from, end: from + 3_600_000 };
}

type MarkerUnit =
  "decade" | "year" | "month" | "week" | "day" | "hour" | "min30" | "min15" | "min5";

const MARKER_RANK: Record<MarkerUnit, number> = {
  decade: 8,
  year: 7,
  month: 6,
  week: 5,
  day: 4,
  hour: 3,
  min30: 2,
  min15: 1,
  min5: 0,
};

function scaleMarkers(
  axis: Span,
  bounds: Span,
  width: number,
): { key: string; at: number; unit: MarkerUnit; fade: number }[] {
  const markers: { key: string; at: number; unit: MarkerUnit; fade: number }[] = [];
  const span = bounds.end - bounds.start;
  const minor = minorStep(span);
  const major = majorStep(span, minor);
  const seen = new Map<number, number>();
  const add = (time: number, step: number) => {
    if (time < axis.start || time > axis.end) return;
    const unit = unitOf(time, step);
    const existing = seen.get(time);
    if (existing !== undefined) {
      if (MARKER_RANK[unit] > MARKER_RANK[markers[existing]!.unit]) {
        markers[existing]!.unit = unit;
      }
      return;
    }
    seen.set(time, markers.length);
    markers.push({
      key: String(time),
      at: ratio(time, axis),
      unit,
      fade: edgeFade(time, bounds, axis),
    });
  };
  if (minor !== null) {
    for (const time of stepTimes(axis, minor)) add(time, minor);
  }
  for (const time of stepTimes(axis, major)) add(time, major);
  if (width > 0) {
    const displaySpan = axis.end - axis.start;
    if (displaySpan > 0) {
      const px = (step: number) => (width * step) / displaySpan;
      const days = span / DAY_MS;
      if (days > 3 && px(HOUR_MS) >= 22) {
        for (const time of stepTimes(axis, HOUR_MS)) add(time, HOUR_MS);
      }
      const minuteStep =
        px(15 * MINUTE_MS) >= 16
          ? 15 * MINUTE_MS
          : px(30 * MINUTE_MS) >= 18
            ? 30 * MINUTE_MS
            : null;
      if (minuteStep !== null && px(HOUR_MS) >= 36) {
        for (const time of stepTimes(axis, minuteStep)) add(time, minuteStep);
      }
    }
  }
  return markers;
}

function unitOf(time: number, step: number): MarkerUnit {
  const date = new Date(time);
  const midnight =
    date.getUTCHours() === 0 && date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0;
  if (midnight && date.getUTCMonth() === 0 && date.getUTCDate() === 1) {
    return date.getUTCFullYear() % 10 === 0 ? "decade" : "year";
  }
  if (midnight && date.getUTCDate() === 1) return "month";
  if (midnight) return step === 7 * DAY_MS ? "week" : "day";
  if (date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0) return "hour";
  if (date.getUTCMinutes() % 30 === 0) return "min30";
  if (date.getUTCMinutes() % 15 === 0) return "min15";
  return "min5";
}

function PictureMark({
  hit,
  axis,
  language,
  hour24,
  t,
}: {
  hit: SearchHit;
  axis: Span;
  language: ReturnType<typeof useLanguage>;
  hour24: boolean;
  t: ReturnType<typeof useT>;
}) {
  const date = pictureDate(hit);
  if (!date) return null;
  const span = pictureSpan(date, hit.time, axis);
  const side = span.left < 0.08 ? "start" : span.left > 0.92 ? "end" : "middle";
  return (
    <>
      <div className="timeline-mark" style={{ left: `${span.left * 100}%` }} />
      <div
        className={side === "middle" ? "timeline-mark-label" : `timeline-mark-label ${side}`}
        style={{ left: `${span.left * 100}%` }}
      >
        {pictureWhen(hit, date, language, t, hour24)}
      </div>
    </>
  );
}

function pictureWhen(
  hit: SearchHit,
  date: PartialDate,
  language: ReturnType<typeof useLanguage>,
  t: ReturnType<typeof useT>,
  hour24: boolean,
): string {
  const shown = formatPartialDate(date, language, t);
  const time = exactTime(hit);
  if (!time) return shown;
  return `${shown} · ${formatTime(time, hour24)}`;
}

function minorStep(span: number): number | null {
  const steps = [
    5 * MINUTE_MS,
    15 * MINUTE_MS,
    30 * MINUTE_MS,
    HOUR_MS,
    3 * HOUR_MS,
    6 * HOUR_MS,
    DAY_MS,
    7 * DAY_MS,
  ];
  for (const step of steps) {
    const count = span / step;
    if (count >= 6 && count <= 72) return step;
  }
  const months = span / (30 * DAY_MS);
  if (months >= 6 && months <= 72) return 30 * DAY_MS;
  const years = span / (365 * DAY_MS);
  if (years >= 6 && years <= 72) return 365 * DAY_MS;
  return null;
}

function majorStep(span: number, minor: number | null): number {
  const days = span / DAY_MS;
  if (days <= 2) return minor !== null && minor < HOUR_MS ? HOUR_MS : DAY_MS;
  if (days <= 45) return DAY_MS;
  if (days <= 400) return 30 * DAY_MS;
  if (days <= 365 * 20) return 365 * DAY_MS;
  return 3650 * DAY_MS;
}

function stepTimes(axis: Span, step: number): number[] {
  const times: number[] = [];
  if (step >= 28 * DAY_MS && step < 300 * DAY_MS) {
    const cursor = new Date(
      Date.UTC(new Date(axis.start).getUTCFullYear(), new Date(axis.start).getUTCMonth(), 1),
    );
    for (let guard = 0; guard < 800; guard += 1) {
      const time = cursor.getTime();
      if (time > axis.end) break;
      times.push(time);
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
    return times;
  }
  if (step >= 300 * DAY_MS) {
    const years = step >= 3000 * DAY_MS ? 10 : 1;
    const first = Math.floor(new Date(axis.start).getUTCFullYear() / years) * years;
    const last = new Date(axis.end).getUTCFullYear();
    for (let year = first; year <= last; year += years) times.push(Date.UTC(year, 0, 1));
    return times;
  }
  const start = Math.floor(axis.start / step) * step;
  for (let time = start; time <= axis.end; time += step) times.push(time);
  return times;
}

function edgeFade(time: number, bounds: Span, axis: Span): number {
  if (time >= bounds.start && time <= bounds.end) return 1;
  const pad = Math.max(bounds.start - axis.start, axis.end - bounds.end, 1);
  const dist = time < bounds.start ? bounds.start - time : time - bounds.end;
  return Math.max(0, 1 - dist / pad);
}

function groupByDate(
  hits: SearchHit[],
  language: ReturnType<typeof useLanguage>,
  t: ReturnType<typeof useT>,
): { key: string; label: string; hits: SearchHit[] }[] {
  const groups: { key: string; label: string; hits: SearchHit[] }[] = [];
  for (const hit of hits) {
    const date = pictureDate(hit);
    const key = dayGroupKey(date) ?? "dated";
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.hits.push(hit);
      continue;
    }
    groups.push({
      key,
      label: date ? formatPartialDate(date, language, t) : key,
      hits: [hit],
    });
  }
  return groups;
}

function LifespanIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        d="M4 12h16M4 8v8M20 8v8M9 12v-3M15 12v3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ticks(
  bounds: Span,
  axis: Span,
  language: string,
  hour24: boolean,
): { key: string; at: number; label: string }[] {
  const items: { key: string; at: number; label: string }[] = [];
  const span = bounds.end - bounds.start;
  const days = span / DAY_MS;
  const step = tickStep(span);
  for (const time of stepTimes(bounds, step)) {
    if (time < bounds.start || time > bounds.end) continue;
    if (days <= 3 && isUtcMidnight(time)) continue;
    items.push({
      key: String(time),
      at: ratio(time, axis),
      label: tickLabel(time, days, language, hour24),
    });
  }
  return thinTicks(items);
}

function dayTicks(
  bounds: Span,
  axis: Span,
  language: string,
): { key: string; at: number; label: string }[] {
  const days = (bounds.end - bounds.start) / DAY_MS;
  if (days <= 0 || days > 3) return [];
  const items: { key: string; at: number; label: string }[] = [];
  const first = new Date(bounds.start);
  let time = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate());
  if (time < bounds.start) time += DAY_MS;
  for (; time <= bounds.end; time += DAY_MS) {
    items.push({
      key: `day:${time}`,
      at: ratio(time, axis),
      label: new Intl.DateTimeFormat(language, {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }).format(time),
    });
  }
  return items;
}

function isUtcMidnight(time: number): boolean {
  const date = new Date(time);
  return date.getUTCHours() === 0 && date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0;
}

function tickStep(span: number): number {
  const days = span / DAY_MS;
  if (days <= 1 / 6) return 15 * MINUTE_MS;
  if (days <= 1) return HOUR_MS;
  if (days <= 3) return 6 * HOUR_MS;
  if (days <= 21) return DAY_MS;
  if (days <= 120) return 7 * DAY_MS;
  if (days <= 800) return 30 * DAY_MS;
  if (days <= 365 * 25) return 365 * DAY_MS;
  return 3650 * DAY_MS;
}

function tickLabel(time: number, days: number, language: string, hour24: boolean): string {
  if (days <= 3) {
    return new Intl.DateTimeFormat(language, {
      hour: "numeric",
      minute: "2-digit",
      hour12: !hour24,
      timeZone: "UTC",
    }).format(time);
  }
  if (days <= 120) {
    return new Intl.DateTimeFormat(language, {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }).format(time);
  }
  if (days <= 800) {
    return new Intl.DateTimeFormat(language, {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(time);
  }
  return String(new Date(time).getUTCFullYear());
}

function fineTicks(
  bounds: Span,
  axis: Span,
  width: number,
  language: string,
  hour24: boolean,
): { key: string; at: number; label: string }[] {
  if (width <= 0) return [];
  const span = axis.end - axis.start;
  if (span <= 0) return [];
  const px = (step: number) => (width * step) / span;
  const items: { key: string; at: number; label: string }[] = [];
  const add = (step: number, label: (time: number) => string, skip: (time: number) => boolean) => {
    const start = Math.ceil(bounds.start / step) * step;
    for (let time = start; time <= bounds.end; time += step) {
      if (skip(time)) continue;
      items.push({ key: `${step}:${time}`, at: ratio(time, axis), label: label(time) });
    }
  };
  const days = (bounds.end - bounds.start) / DAY_MS;
  if (days > 3 && px(HOUR_MS) >= 22) {
    add(
      HOUR_MS,
      (time) => hourLabel(time, language, hour24),
      (time) => new Date(time).getUTCHours() === 0 && new Date(time).getUTCMinutes() === 0,
    );
  }
  const minuteStep =
    px(15 * MINUTE_MS) >= 16 ? 15 * MINUTE_MS : px(30 * MINUTE_MS) >= 18 ? 30 * MINUTE_MS : null;
  if (minuteStep !== null && px(HOUR_MS) >= 36) {
    add(
      minuteStep,
      (time) => `:${String(new Date(time).getUTCMinutes()).padStart(2, "0")}`,
      (time) => new Date(time).getUTCMinutes() === 0,
    );
  }
  return items;
}

function hourLabel(time: number, language: string, hour24: boolean): string {
  return new Intl.DateTimeFormat(language, {
    hour: "numeric",
    hour12: !hour24,
    timeZone: "UTC",
  }).format(time);
}

function thinTicks(
  items: { key: string; at: number; label: string }[],
): { key: string; at: number; label: string }[] {
  if (items.length <= 8) return items;
  const stride = Math.ceil(items.length / 8);
  return items.filter((_, index) => index % stride === 0);
}

function albumSpan(album: TimelineAlbum, axis: Span): { left: number; width: number } {
  return (
    dateSpan(album.start, album.end, album.startTime, album.endTime, axis) ?? {
      left: 0,
      width: 0.02,
    }
  );
}

function pictureSpan(
  date: PartialDate,
  time: TimeOfDay | null,
  axis: Span,
): { left: number; width: number } {
  const at = startMs(date, date.precision === "day" ? time : null);
  return { left: ratio(at, axis), width: 0 };
}

function dateSpan(
  start: PartialDate | null,
  end: PartialDate | null,
  startTime: TimeOfDay | null,
  endTime: TimeOfDay | null,
  axis: Span,
): { left: number; width: number } | null {
  if (!start) return null;
  const from = startMs(start, startTime);
  const to = endMs(end ?? start, endTime);
  const left = ratio(from, axis);
  const right = ratio(Math.max(to, from + DAY_MS / 24), axis);
  return { left, width: Math.max(0, right - left) };
}

function startMs(date: PartialDate, time: TimeOfDay | null): number {
  const day = dayStart(date, false);
  if (!time || date.precision !== "day") return day;
  return day + ((time.hour * 60 + time.minute) * 60 + time.second) * 1000;
}

function endMs(date: PartialDate, time: TimeOfDay | null): number {
  if (time && date.precision === "day") return startMs(date, time);
  return dayStart(date, true);
}

function dayStart(date: PartialDate, end: boolean): number {
  if (date.precision === "day") {
    const start = Date.UTC(date.year, date.month - 1, date.day);
    return end ? start + DAY_MS : start;
  }
  if (date.precision === "month") {
    const start = Date.UTC(date.year, date.month - 1, 1);
    return end ? Date.UTC(date.year, date.month, 1) : start;
  }
  if (date.precision === "year") {
    return end ? Date.UTC(date.year + 1, 0, 1) : Date.UTC(date.year, 0, 1);
  }
  return end ? Date.UTC(date.decade + 10, 0, 1) : Date.UTC(date.decade, 0, 1);
}

function ratio(time: number, axis: Span): number {
  const span = axis.end - axis.start;
  if (span <= 0) return 0;
  return Math.min(1, Math.max(0, (time - axis.start) / span));
}

function yearOf(time: number): number {
  return new Date(time).getUTCFullYear();
}

function pictureDate(hit: SearchHit): PartialDate | null {
  return hit.date ?? hit.eventDate;
}

function overlapsRange(hit: SearchHit, range: Span): boolean {
  const date = pictureDate(hit);
  if (!date) return false;
  return endMs(date, hit.time) >= range.start && startMs(date, hit.time) <= range.end;
}

function compareHits(left: SearchHit, right: SearchHit): number {
  const leftDate = pictureDate(left);
  const rightDate = pictureDate(right);
  if (!leftDate || !rightDate) return 0;
  const byDate = startMs(leftDate, left.time) - startMs(rightDate, right.time);
  if (byDate !== 0) return byDate;
  return left.path.localeCompare(right.path);
}

function distinctPeople(hits: SearchHit[]): string[] {
  return [...new Set(hits.flatMap((hit) => hit.people))];
}

function localToday(): PartialDate {
  const now = new Date();
  return {
    precision: "day",
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
}

function exactTime(hit: SearchHit | null): TimeOfDay | null {
  if (!hit?.time) return null;
  const date = pictureDate(hit);
  return date?.precision === "day" ? hit.time : null;
}

function boundLabel(
  t: ReturnType<typeof useT>,
  language: ReturnType<typeof useLanguage>,
  kind: TimelineBound,
  date: PartialDate | null,
  end: boolean,
  time: TimeOfDay | null,
  hour24: boolean,
): string {
  if (!date) return "";
  const label =
    kind === "albumStart"
      ? t("timeline-album-start")
      : kind === "albumEnd"
        ? t("timeline-album-end")
        : kind === "eventStart"
          ? t("timeline-event-start")
          : kind === "eventEnd"
            ? t("timeline-event-end")
            : kind === "born"
              ? t("timeline-born")
              : kind === "died"
                ? t("timeline-died")
                : kind === "today"
                  ? t("timeline-today")
                  : end
                    ? t("timeline-range-end")
                    : t("timeline-range-start");
  const shown =
    time && date.precision === "day"
      ? `${formatPartialDate(date, language, t)} · ${formatTime(time, hour24)}`
      : formatPartialDate(date, language, t);
  return t("timeline-bound", { label, date: shown });
}

function AgeCaption({ birth, hit }: { birth: PartialDate | null; hit: SearchHit }) {
  const t = useT();
  const taken = pictureDate(hit);
  const age = birth && taken ? ageAt(birth, taken) : null;
  if (age === null) return null;
  return <span className="timeline-age">{t("timeline-age", { age })}</span>;
}

function ageAt(birth: PartialDate, at: PartialDate): number | null {
  const birthYear = birth.precision === "decade" ? birth.decade : birth.year;
  const atYear = at.precision === "decade" ? at.decade : at.year;
  let age = atYear - birthYear;
  if (birth.precision === "day" && (at.precision === "day" || at.precision === "month")) {
    if (at.month < birth.month) age -= 1;
    else if (at.precision === "day" && at.month === birth.month && at.day < birth.day) age -= 1;
  }
  if (age < 0 || age > 130) return null;
  return age;
}
