import { useEffect, useRef, useState } from "react";

import type { PartialDate } from "../api";
import { useLanguage, useT } from "../i18n";

interface Props {
  value: PartialDate | null;
  onChange: (value: PartialDate | null) => void;
  disabled?: boolean;
  /** Highest year offered (birth/death). Omit for dates that may be in the future. */
  maxYear?: number;
}

type Step = "closed" | "year" | "month" | "day";

/** Calendar picker with optional typed entry (DD/MM/YYYY, MM/YYYY, or YYYY). */
export function PartialDatePicker({ value, onChange, disabled, maxYear }: Props) {
  const t = useT();
  const language = useLanguage();
  const [step, setStep] = useState<Step>("closed");
  const [draftYear, setDraftYear] = useState<number | null>(null);
  const [draftMonth, setDraftMonth] = useState<number | null>(null);
  const [decade, setDecade] = useState(() => decadeOf(value, maxYear) ?? currentDecade(maxYear));
  const [editing, setEditing] = useState(false);
  const [typed, setTyped] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const shown = editing ? typed : formatTyped(value);

  useEffect(() => {
    if (step === "closed") return;
    const close = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setStep("closed");
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [step]);

  const open = () => {
    if (disabled) return;
    setDraftYear(yearOf(value));
    setDraftMonth(monthOf(value));
    setDecade(decadeOf(value, maxYear) ?? currentDecade(maxYear));
    setStep("year");
  };

  const apply = (next: PartialDate | null) => {
    if (next && maxYear != null && yearOf(next) != null && yearOf(next)! > maxYear) return;
    onChange(next);
    setEditing(false);
  };

  const pickYear = (year: number) => {
    if (maxYear != null && year > maxYear) return;
    setDraftYear(year);
    setDraftMonth(null);
    setStep("month");
  };

  const pickMonth = (month: number) => {
    setDraftMonth(month);
    setStep("day");
  };

  const pickDay = (day: number) => {
    if (draftYear == null || draftMonth == null) return;
    apply({ precision: "day", year: draftYear, month: draftMonth, day });
    setStep("closed");
  };

  const useYearOnly = () => {
    if (draftYear == null) return;
    apply({ precision: "year", year: draftYear });
    setStep("closed");
  };

  const useMonthOnly = () => {
    if (draftYear == null || draftMonth == null) return;
    apply({ precision: "month", year: draftYear, month: draftMonth });
    setStep("closed");
  };

  const clear = () => {
    apply(null);
    setStep("closed");
  };

  const commitTyped = () => {
    const parsed = parseTyped(typed, maxYear);
    if (parsed === "invalid") {
      setEditing(false);
      return;
    }
    apply(parsed);
  };

  const monthNames = Array.from({ length: 12 }, (_, i) =>
    new Intl.DateTimeFormat(language, { month: "short", timeZone: "UTC" }).format(
      Date.UTC(2000, i, 1),
    ),
  );
  const years = yearsInDecade(decade, maxYear);
  const canGoForward = maxYear == null || decade + 20 <= maxYear;

  return (
    <div className="partial-date" ref={root}>
      <div className="partial-date-field">
        <input
          className="partial-date-input"
          value={shown}
          disabled={disabled}
          placeholder={t("people-date-type")}
          aria-label={t("people-date-type")}
          onFocus={() => {
            setEditing(true);
            setTyped(formatTyped(value));
          }}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={commitTyped}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commitTyped();
            }
          }}
        />
        <button
          type="button"
          className="partial-date-calendar"
          disabled={disabled}
          aria-label={t("people-date-pick")}
          title={t("people-date-pick")}
          onClick={open}
        >
          <CalendarIcon />
        </button>
      </div>
      {step !== "closed" && (
        <div className="partial-date-panel" role="dialog">
          {step === "year" && (
            <>
              <div className="partial-date-nav">
                <button type="button" onClick={() => setDecade(decade - 20)}>
                  ←
                </button>
                <span>
                  {decade}–{Math.min(decade + 19, maxYear ?? decade + 19)}
                </span>
                <button
                  type="button"
                  disabled={!canGoForward}
                  onClick={() => setDecade(decade + 20)}
                >
                  →
                </button>
              </div>
              <div className="partial-date-grid years">
                {years.map((year) => (
                  <button
                    key={year}
                    type="button"
                    className={draftYear === year ? "selected" : undefined}
                    onClick={() => pickYear(year)}
                  >
                    {year}
                  </button>
                ))}
              </div>
            </>
          )}
          {step === "month" && draftYear != null && (
            <>
              <div className="partial-date-nav">
                <button type="button" onClick={() => setStep("year")}>
                  ← {draftYear}
                </button>
                <button type="button" className="primary" onClick={useYearOnly}>
                  {t("date-use-year")}
                </button>
              </div>
              <div className="partial-date-grid months">
                {monthNames.map((name, index) => (
                  <button
                    key={name}
                    type="button"
                    className={draftMonth === index + 1 ? "selected" : undefined}
                    onClick={() => pickMonth(index + 1)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </>
          )}
          {step === "day" && draftYear != null && draftMonth != null && (
            <>
              <div className="partial-date-nav">
                <button type="button" onClick={() => setStep("month")}>
                  ← {monthNames[draftMonth - 1]} {draftYear}
                </button>
                <button type="button" className="primary" onClick={useMonthOnly}>
                  {t("date-use-month")}
                </button>
              </div>
              <div className="partial-date-grid days">
                {Array.from({ length: daysInMonth(draftYear, draftMonth) }, (_, i) => i + 1).map(
                  (day) => (
                    <button
                      key={day}
                      type="button"
                      disabled={isFutureDay(draftYear, draftMonth, day, maxYear)}
                      onClick={() => pickDay(day)}
                    >
                      {day}
                    </button>
                  ),
                )}
              </div>
            </>
          )}
          <div className="partial-date-actions">
            <button type="button" onClick={clear}>
              {t("people-date-unknown")}
            </button>
            <button type="button" onClick={() => setStep("closed")}>
              {t("details-close")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function CalendarIcon() {
  return (
    <svg className="partial-date-calendar-icon" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
      <path d="M8 3.5v3M16 3.5v3M3.5 9.5h17" />
    </svg>
  );
}

function formatTyped(date: PartialDate | null): string {
  if (!date) return "";
  switch (date.precision) {
    case "day":
      return `${pad(date.day)}/${pad(date.month)}/${date.year}`;
    case "month":
      return `${pad(date.month)}/${date.year}`;
    case "year":
      return String(date.year);
    case "decade":
      return String(date.decade);
  }
}

function parseTyped(text: string, maxYear?: number): PartialDate | null | "invalid" {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const dayMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (dayMatch) {
    const day = Number(dayMatch[1]);
    const month = Number(dayMatch[2]);
    const year = Number(dayMatch[3]);
    if (!validDay(year, month, day) || (maxYear != null && year > maxYear)) return "invalid";
    return { precision: "day", year, month, day };
  }
  const monthMatch = /^(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (monthMatch) {
    const month = Number(monthMatch[1]);
    const year = Number(monthMatch[2]);
    if (month < 1 || month > 12 || (maxYear != null && year > maxYear)) return "invalid";
    return { precision: "month", year, month };
  }
  const yearMatch = /^(\d{4})$/.exec(trimmed);
  if (yearMatch) {
    const year = Number(yearMatch[1]);
    if (maxYear != null && year > maxYear) return "invalid";
    return { precision: "year", year };
  }
  return "invalid";
}

function validDay(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= daysInMonth(year, month);
}

function isFutureDay(year: number, month: number, day: number, maxYear?: number): boolean {
  if (maxYear == null) return false;
  const now = new Date();
  if (year < now.getFullYear()) return false;
  if (year > now.getFullYear()) return true;
  const monthNow = now.getMonth() + 1;
  if (month < monthNow) return false;
  if (month > monthNow) return true;
  return day > now.getDate();
}

function yearOf(date: PartialDate | null): number | null {
  if (!date) return null;
  if (date.precision === "decade") return date.decade;
  return date.year;
}

function monthOf(date: PartialDate | null): number | null {
  if (!date) return null;
  if (date.precision === "day" || date.precision === "month") return date.month;
  return null;
}

function decadeOf(date: PartialDate | null, maxYear?: number): number | null {
  const year = yearOf(date);
  if (year == null) return null;
  const start = year - (year % 20);
  if (maxYear != null && start > maxYear) return maxYear - (maxYear % 20);
  return start;
}

function currentDecade(maxYear?: number): number {
  const year = maxYear ?? new Date().getFullYear();
  const now = Math.min(new Date().getFullYear(), year);
  return now - (now % 20);
}

function yearsInDecade(decade: number, maxYear?: number): number[] {
  return Array.from({ length: 20 }, (_, i) => decade + i).filter(
    (year) => maxYear == null || year <= maxYear,
  );
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}
