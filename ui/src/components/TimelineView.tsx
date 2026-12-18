import { useMemo, useState } from "react";

import { api, type PartialDate, type SearchHit } from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { thumbStyle, usePreviewSizes } from "../previewSize";
import { Thumbnail } from "./Thumbnail";

type Zoom = "decade" | "year" | "month" | "day";

interface Column {
  key: string;
  label: string;
  fromYear: number;
  toYear: number;
  date: PartialDate;
}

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
  onOpen: (id: string) => void;
  onRange: (from: number | null, to: number | null) => void;
}

export function TimelineView({
  hits,
  events = [],
  thumbnailsDir,
  names,
  birth = null,
  lanes = false,
  onOpen,
  onRange,
}: Props) {
  const t = useT();
  const { pictures } = usePreviewSizes();
  const { refresh } = useImport();
  const [zoom, setZoom] = useState<Zoom>("year");
  const [focusYear, setFocusYear] = useState(() => latestYear(hits) ?? new Date().getFullYear());
  const [focusMonth, setFocusMonth] = useState(1);
  const [range, setRange] = useState<{ from: number; to: number } | null>(null);
  const people = distinctPeople(hits);

  const columns = useMemo(
    () => buildColumns(hits, events, zoom, focusYear, focusMonth),
    [hits, events, zoom, focusYear, focusMonth],
  );
  const undated = hits.filter((hit) => pictureDate(hit) === null);

  const dropDate = (id: string, date: PartialDate) => {
    void api
      .editPicture(id, { date: { op: "set", value: { date, time: null } } })
      .then(() => refresh())
      .catch((error: unknown) => console.error("[timeline date]", error));
  };

  const selectColumn = (column: Column, extend: boolean) => {
    const next =
      extend && range
        ? { from: Math.min(range.from, column.fromYear), to: Math.max(range.to, column.toYear) }
        : { from: column.fromYear, to: column.toYear };
    setRange(next);
    onRange(next.from, next.to);
  };

  return (
    <div className="timeline" style={thumbStyle(pictures)}>
      <div className="viewer-toolbar">
        {(["decade", "year", "month", "day"] as const).map((item) => (
          <button
            key={item}
            type="button"
            className={zoom === item ? "primary" : ""}
            onClick={() => setZoom(item)}
          >
            {t(`timeline-zoom-${item}`)}
          </button>
        ))}
        {(zoom === "month" || zoom === "day") && (
          <label className="field inline">
            <span>{t("timeline-year")}</span>
            <input
              type="number"
              value={focusYear}
              onChange={(event) => setFocusYear(Number(event.target.value) || focusYear)}
            />
          </label>
        )}
        {zoom === "day" && (
          <label className="field inline">
            <span>{t("timeline-month")}</span>
            <input
              type="number"
              min={1}
              max={12}
              value={focusMonth}
              onChange={(event) => setFocusMonth(clampMonth(Number(event.target.value)))}
            />
          </label>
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
      <div className="timeline-scroll">
        {lanes && people.length >= 2 ? (
          people.map((personId) => (
            <Lane
              key={personId}
              title={names[personId] ?? t("timeline-person")}
              hits={hits.filter((hit) => hit.people.includes(personId))}
              events={events}
              columns={columns}
              thumbnailsDir={thumbnailsDir}
              birth={birth}
              range={range}
              onOpen={onOpen}
              onSelect={selectColumn}
              onDrop={dropDate}
            />
          ))
        ) : (
          <Lane
            title=""
            hits={hits}
            events={events}
            columns={columns}
            thumbnailsDir={thumbnailsDir}
            birth={birth}
            range={range}
            onOpen={onOpen}
            onSelect={selectColumn}
            onDrop={dropDate}
          />
        )}
      </div>
      <div className="timeline-undated">
        <h3>{t("timeline-undated", { count: undated.length })}</h3>
        <p className="muted">{t("timeline-undated-hint")}</p>
        <div className="timeline-tray">
          {undated.map((hit) => (
            <button
              key={hit.id}
              type="button"
              className="tile"
              draggable
              onDragStart={(event) => event.dataTransfer.setData("text/plain", hit.id)}
              onClick={() => onOpen(hit.id)}
            >
              <Thumbnail picture={hit} thumbnailsDir={thumbnailsDir} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Lane({
  title,
  hits,
  events,
  columns,
  thumbnailsDir,
  birth = null,
  range,
  onOpen,
  onSelect,
  onDrop,
}: {
  title: string;
  hits: SearchHit[];
  events: TimelineEvent[];
  columns: Column[];
  thumbnailsDir: string;
  birth?: PartialDate | null;
  range: { from: number; to: number } | null;
  onOpen: (id: string) => void;
  onSelect: (column: Column, extend: boolean) => void;
  onDrop: (id: string, date: PartialDate) => void;
}) {
  return (
    <div className="timeline-lane">
      {title && <div className="timeline-lane-title">{title}</div>}
      <div className="timeline-columns">
        {columns.map((column) => {
          const pictures = hits.filter((hit) => overlaps(hit, column));
          const selected =
            range !== null && column.fromYear <= range.to && column.toYear >= range.from;
          return (
            <div
              key={column.key}
              className={selected ? "timeline-column selected" : "timeline-column"}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const id = event.dataTransfer.getData("text/plain");
                if (id) onDrop(id, column.date);
              }}
            >
              <button
                type="button"
                className="timeline-label"
                onClick={(event) => onSelect(column, event.shiftKey)}
              >
                {column.label}
              </button>
              {eventBands(hits, events, column)}
              <div className="timeline-pictures">
                {pictures.map((hit) => (
                  <button
                    key={hit.id}
                    type="button"
                    className={approximate(hit, column) ? "tile approximate" : "tile"}
                    onClick={() => onOpen(hit.id)}
                  >
                    <Thumbnail picture={hit} thumbnailsDir={thumbnailsDir} />
                    <AgeCaption birth={birth ?? null} hit={hit} />
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function eventBands(hits: SearchHit[], events: TimelineEvent[], column: Column) {
  const seen = new Set<string>();
  const bands = [];
  for (const hit of hits) {
    if (
      !hit.eventDate ||
      seen.has(hit.eventId) ||
      !spanOverlaps(hit.eventDate, hit.eventEnd, column)
    ) {
      continue;
    }
    seen.add(hit.eventId);
    bands.push(
      <div key={hit.eventId} className="timeline-band" title={hit.eventLabel ?? ""}>
        {hit.eventLabel ?? ""}
      </div>,
    );
  }
  for (const event of events) {
    if (!event.date || seen.has(event.id) || !spanOverlaps(event.date, event.end, column)) continue;
    seen.add(event.id);
    bands.push(
      <div key={event.id} className="timeline-band" title={event.label ?? ""}>
        {event.label ?? ""}
      </div>,
    );
  }
  return bands;
}

function buildColumns(
  hits: SearchHit[],
  events: TimelineEvent[],
  zoom: Zoom,
  focusYear: number,
  focusMonth: number,
): Column[] {
  const years = [
    ...hits.flatMap((hit) => {
      const date = pictureDate(hit);
      return date ? [spanOf(date)[0], spanOf(date)[1]] : [];
    }),
    ...events.flatMap((event) =>
      event.date ? [spanOf(event.date)[0], spanOf(event.end ?? event.date)[1]] : [],
    ),
  ];
  const min = years.length > 0 ? Math.min(...years) : focusYear;
  const max = years.length > 0 ? Math.max(...years) : focusYear;
  if (zoom === "decade") {
    const start = Math.floor(min / 10) * 10;
    const end = Math.floor(max / 10) * 10;
    return range(start, end, 10).map((decade) => ({
      key: `d${decade}`,
      label: String(decade),
      fromYear: decade,
      toYear: decade + 9,
      date: { precision: "decade", decade },
    }));
  }
  if (zoom === "year") {
    return range(min, max, 1).map((year) => ({
      key: `y${year}`,
      label: String(year),
      fromYear: year,
      toYear: year,
      date: { precision: "year", year },
    }));
  }
  if (zoom === "month") {
    return range(1, 12, 1).map((month) => ({
      key: `m${focusYear}-${month}`,
      label: String(month),
      fromYear: focusYear,
      toYear: focusYear,
      date: { precision: "month", year: focusYear, month },
    }));
  }
  const days = new Date(focusYear, focusMonth, 0).getDate();
  return range(1, days, 1).map((day) => ({
    key: `day${focusYear}-${focusMonth}-${day}`,
    label: String(day),
    fromYear: focusYear,
    toYear: focusYear,
    date: { precision: "day", year: focusYear, month: focusMonth, day },
  }));
}

function overlaps(hit: SearchHit, column: Column): boolean {
  const date = pictureDate(hit);
  if (!date) return false;
  if (column.date.precision === "month" || column.date.precision === "day") {
    return contains(date, column.date);
  }
  const [from, to] = spanOf(date);
  return from <= column.toYear && to >= column.fromYear;
}

function spanOverlaps(start: PartialDate, end: PartialDate | null, column: Column): boolean {
  const [from] = spanOf(start);
  const [, to] = spanOf(end ?? start);
  return from <= column.toYear && to >= column.fromYear;
}

function approximate(hit: SearchHit, column: Column): boolean {
  const date = pictureDate(hit);
  if (!date) return false;
  return date.precision !== "day" && column.date.precision === "day";
}

function pictureDate(hit: SearchHit): PartialDate | null {
  return hit.date ?? hit.eventDate;
}

function spanOf(date: PartialDate): [number, number] {
  if (date.precision === "decade") return [date.decade, date.decade + 9];
  return [date.year, date.year];
}

function contains(date: PartialDate, point: PartialDate): boolean {
  if (point.precision !== "month" && point.precision !== "day") return false;
  if (date.precision === "decade")
    return point.year >= date.decade && point.year <= date.decade + 9;
  if (date.precision === "year") return date.year === point.year;
  if (date.precision === "month") {
    return date.year === point.year && date.month === point.month;
  }
  if (point.precision === "month") return date.year === point.year && date.month === point.month;
  return date.year === point.year && date.month === point.month && date.day === point.day;
}

function distinctPeople(hits: SearchHit[]): string[] {
  return [...new Set(hits.flatMap((hit) => hit.people))];
}

function latestYear(hits: SearchHit[]): number | null {
  const years = hits.flatMap((hit) => {
    const date = pictureDate(hit);
    return date ? [spanOf(date)[1]] : [];
  });
  return years.length > 0 ? Math.max(...years) : null;
}

function range(from: number, to: number, step: number): number[] {
  const values: number[] = [];
  for (let value = from; value <= to; value += step) values.push(value);
  return values;
}

function clampMonth(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(12, Math.max(1, Math.trunc(value)));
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
