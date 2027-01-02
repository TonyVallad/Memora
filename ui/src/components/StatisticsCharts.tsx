import { useState, type ReactNode } from "react";

import { useLanguage, useT } from "../i18n";

export function StatTile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="stat-tile">
      <span className="muted">{label}</span>
      <span className="stat-value">{value}</span>
      {note && <span className="muted">{note}</span>}
    </div>
  );
}

export interface Column {
  key: string;
  label: string;
  /** Shorter text under the axis. Defaults to the label. */
  tick?: string;
  value: number;
}

/** Most axis labels that fit under a chart without touching. */
const MAX_TICKS = 14;

/** Vertical bars. The line above names the column being pointed at, or the selected one. */
export function ColumnChart({
  columns,
  title,
  selected = null,
  tickEvery,
  onSelect,
}: {
  columns: Column[];
  title: string;
  selected?: string | null;
  /** Labels one column out of this many. By default, as many as fit. */
  tickEvery?: number;
  onSelect?: (key: string) => void;
}) {
  const t = useT();
  const language = useLanguage();
  const [pointed, setPointed] = useState<string | null>(null);
  const top = Math.max(1, ...columns.map((column) => column.value));
  const every = tickEvery ?? tickStep(columns.length);
  const named =
    columns.find((column) => column.key === pointed) ??
    columns.find((column) => column.key === selected) ??
    null;
  const describe = (column: Column) =>
    t("statistics-column", { label: column.label, count: column.value });

  return (
    <div className="column-chart" role="group" aria-label={title}>
      <div className="column-chart-readout" aria-hidden="true">
        {named ? describe(named) : "\u00a0"}
      </div>
      <div className="column-chart-plot" onMouseLeave={() => setPointed(null)}>
        <span className="column-chart-top muted" aria-hidden="true">
          {top.toLocaleString(language)}
        </span>
        {columns.map((column) => {
          const fill = (
            <span
              className="column-chart-bar"
              style={{ height: column.value > 0 ? `max(2px, ${(column.value / top) * 100}%)` : 0 }}
            />
          );
          const shared = {
            className: `column-chart-column${column.key === selected ? " selected" : ""}`,
            "aria-label": describe(column),
            onMouseEnter: () => setPointed(column.key),
          };
          if (!onSelect || column.value === 0) {
            return (
              <div key={column.key} role="img" {...shared}>
                {fill}
              </div>
            );
          }
          return (
            <button
              key={column.key}
              type="button"
              aria-pressed={column.key === selected}
              onFocus={() => setPointed(column.key)}
              onBlur={() => setPointed(null)}
              onClick={() => onSelect(column.key)}
              {...shared}
            >
              {fill}
            </button>
          );
        })}
      </div>
      <div className="column-chart-axis muted" aria-hidden="true">
        {columns.map((column, index) => (
          <span key={column.key}>
            {showsTick(column, index, every) && <span>{column.tick ?? column.label}</span>}
          </span>
        ))}
      </div>
    </div>
  );
}

function tickStep(count: number): number {
  return [1, 2, 5, 10, 20, 50].find((step) => count / step <= MAX_TICKS) ?? 100;
}

/** Years are labeled on round numbers (1950, 1960); other columns from the first one. */
function showsTick(column: Column, index: number, every: number): boolean {
  if (every === 1) return true;
  const year = Number(column.label);
  return (Number.isInteger(year) ? year : index) % every === 0;
}

export interface BarRow {
  key: string;
  label: ReactNode;
  icon?: ReactNode;
  value: number;
  text: string;
  onOpen?: () => void;
}

/** Horizontal bars, each with its name and number. */
export function BarList({ rows }: { rows: BarRow[] }) {
  const top = Math.max(1, ...rows.map((row) => row.value));
  return (
    <ul className="bar-list">
      {rows.map((row) => {
        const content = (
          <>
            {row.icon && <span className="bar-list-icon">{row.icon}</span>}
            <span className="bar-list-label">{row.label}</span>
            <span className="bar-list-track" aria-hidden="true">
              <span className="bar-list-fill" style={{ width: `${(row.value / top) * 100}%` }} />
            </span>
            <span className="bar-list-value">{row.text}</span>
          </>
        );
        return (
          <li key={row.key}>
            {row.onOpen ? (
              <button type="button" className="bar-list-row" onClick={row.onOpen}>
                {content}
              </button>
            ) : (
              <div className="bar-list-row">{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** One bar split into parts of a whole, with a legend that carries every number. */
export function ShareBar({
  parts,
}: {
  parts: { key: "tagged" | "suggested" | "rest"; label: string; value: number }[];
}) {
  const language = useLanguage();
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const percent = new Intl.NumberFormat(language, { style: "percent", maximumFractionDigits: 1 });
  return (
    <div className="share-bar">
      <div className="share-bar-track" aria-hidden="true">
        {parts
          .filter((part) => part.value > 0)
          .map((part) => (
            <span key={part.key} className={`share-${part.key}`} style={{ flexGrow: part.value }} />
          ))}
      </div>
      <ul className="share-bar-legend">
        {parts.map((part) => (
          <li key={part.key}>
            <span className={`share-bar-swatch share-${part.key}`} aria-hidden="true" />
            {part.label}
            <strong>{part.value.toLocaleString(language)}</strong>
            <span className="muted">{percent.format(total > 0 ? part.value / total : 0)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** `step-*` are shades of one hue for ordered parts, `series-*` are unrelated names. */
type RingTone =
  | "step-1"
  | "step-2"
  | "step-3"
  | "step-4"
  | "series-1"
  | "series-2"
  | "series-3"
  | "series-4"
  | "series-5"
  | "rest";

export interface RingPart {
  key: string;
  label: string;
  value: number;
  tone: RingTone;
}

const RING_RADIUS = 40;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
/** Space left between two parts, in the units of the 100-wide drawing. */
const RING_GAP = 1.2;

/** A circular chart. The middle shows the total, or the part being pointed at. */
export function RingChart({ parts, caption }: { parts: RingPart[]; caption: string }) {
  const language = useLanguage();
  const [pointed, setPointed] = useState<string | null>(null);
  const shown = parts.filter((part) => part.value > 0);
  const total = shown.reduce((sum, part) => sum + part.value, 0);
  const percent = new Intl.NumberFormat(language, { style: "percent", maximumFractionDigits: 1 });
  const named = shown.find((part) => part.key === pointed) ?? null;
  const arcs = shown.map((part, index) => {
    const before = shown.slice(0, index).reduce((sum, other) => sum + other.value, 0);
    const length = (part.value / total) * RING_LENGTH;
    const gap = shown.length > 1 ? RING_GAP : 0;
    return { part, start: (before / total) * RING_LENGTH, drawn: Math.max(0.6, length - gap) };
  });
  const faded = (key: string) => (named && named.key !== key ? " faded" : "");

  return (
    <div className="ring-chart" onMouseLeave={() => setPointed(null)}>
      <div className="ring-chart-figure" aria-hidden="true">
        <svg viewBox="0 0 100 100">
          {arcs.map(({ part, start, drawn }) => (
            <circle
              key={part.key}
              className={`ring-chart-arc tone-${part.tone}${faded(part.key)}`}
              cx="50"
              cy="50"
              r={RING_RADIUS}
              strokeDasharray={`${drawn} ${RING_LENGTH - drawn}`}
              strokeDashoffset={-start}
              transform="rotate(-90 50 50)"
              onMouseEnter={() => setPointed(part.key)}
            />
          ))}
        </svg>
        <div className="ring-chart-middle">
          <strong>{(named?.value ?? total).toLocaleString(language)}</strong>
          <span className="muted">{named ? percent.format(named.value / total) : caption}</span>
        </div>
      </div>
      <ul className="ring-chart-legend">
        {shown.map((part) => (
          <li
            key={part.key}
            className={faded(part.key).trim()}
            onMouseEnter={() => setPointed(part.key)}
          >
            <span className={`ring-chart-swatch tone-${part.tone}`} aria-hidden="true" />
            <span className="ring-chart-name" title={part.label}>
              {part.label}
            </span>
            <strong>{part.value.toLocaleString(language)}</strong>
            <span className="muted">{percent.format(part.value / total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
