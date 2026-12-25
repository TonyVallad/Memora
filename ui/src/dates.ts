import type { Language, PartialDate, TimeOfDay } from "./api";
import type { Translate } from "./i18n";

export type DatePrecision = "unknown" | "day" | "month" | "year" | "decade";
export const DATE_PRECISIONS: DatePrecision[] = ["day", "month", "year", "decade", "unknown"];

/** Form state of a date input: text fields, as typed. */
export interface DateDraft {
  precision: DatePrecision;
  /** `YYYY-MM-DD`, from a date input. */
  day: string;
  year: string;
  month: string;
  decade: string;
  /** `HH:MM` or `HH:MM:SS`, from a time input; only used with an exact day. */
  time: string;
}

const pad = (n: number, width = 2): string => String(n).padStart(width, "0");

export function toDateDraft(date: PartialDate | null, time: TimeOfDay | null): DateDraft {
  const draft: DateDraft = {
    precision: date?.precision ?? "unknown",
    day: "",
    year: "",
    month: "1",
    decade: "",
    time: time ? `${pad(time.hour)}:${pad(time.minute)}:${pad(time.second)}` : "",
  };
  if (!date) return draft;
  switch (date.precision) {
    case "day":
      return { ...draft, day: `${pad(date.year, 4)}-${pad(date.month)}-${pad(date.day)}` };
    case "month":
      return { ...draft, year: String(date.year), month: String(date.month) };
    case "year":
      return { ...draft, year: String(date.year) };
    case "decade":
      return { ...draft, decade: String(date.decade) };
  }
}

export type DraftResult = { date: PartialDate | null; time: TimeOfDay | null } | "invalid";

/** Reads a draft back. Exact validity (e.g. February 30) is checked by the backend. */
export function fromDateDraft(draft: DateDraft): DraftResult {
  const integer = (text: string): number | null => (/^\d{1,4}$/.test(text) ? Number(text) : null);
  switch (draft.precision) {
    case "unknown":
      return { date: null, time: null };
    case "day": {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(draft.day);
      if (!match) return "invalid";
      const [, year, month, day] = match.map(Number) as [number, number, number, number];
      return { date: { precision: "day", year, month, day }, time: parseTime(draft.time) };
    }
    case "month": {
      const year = integer(draft.year);
      const month = integer(draft.month);
      if (year === null || month === null) return "invalid";
      return { date: { precision: "month", year, month }, time: null };
    }
    case "year": {
      const year = integer(draft.year);
      return year === null ? "invalid" : { date: { precision: "year", year }, time: null };
    }
    case "decade": {
      const decade = integer(draft.decade);
      if (decade === null) return "invalid";
      return { date: { precision: "decade", decade: decade - (decade % 10) }, time: null };
    }
  }
}

/** Completed years from `birth` to `at`. A month or day is used only when both dates have it. */
export function completedAge(birth: PartialDate, at: PartialDate): number | null {
  const birthYear = birth.precision === "decade" ? birth.decade : birth.year;
  const atYear = at.precision === "decade" ? at.decade : at.year;
  let age = atYear - birthYear;
  const birthMonth = birth.precision === "day" || birth.precision === "month" ? birth.month : null;
  const atMonth = at.precision === "day" || at.precision === "month" ? at.month : null;
  if (birthMonth != null && atMonth != null) {
    if (atMonth < birthMonth) age -= 1;
    else if (
      atMonth === birthMonth &&
      birth.precision === "day" &&
      at.precision === "day" &&
      at.day < birth.day
    ) {
      age -= 1;
    }
  }
  if (age < 0 || age > 130) return null;
  return age;
}

function parseTime(text: string): TimeOfDay | null {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text);
  if (!match) return null;
  return { hour: Number(match[1]), minute: Number(match[2]), second: Number(match[3] ?? 0) };
}

export function formatTime(time: TimeOfDay, hour24 = true): string {
  if (hour24) return `${pad(time.hour)}:${pad(time.minute)}:${pad(time.second)}`;
  const suffix = time.hour >= 12 ? "PM" : "AM";
  const hour = time.hour % 12 === 0 ? 12 : time.hour % 12;
  return `${hour}:${pad(time.minute)}:${pad(time.second)} ${suffix}`;
}

/** Birth date on a tree card: `14 March 1981` when the day is known. */
export function formatTreeBirthDate(date: PartialDate, language: Language, t: Translate): string {
  if (date.precision !== "day") return formatPartialDate(date, language, t);
  const month = new Intl.DateTimeFormat(language, { month: "long", timeZone: "UTC" }).format(
    Date.UTC(date.year, date.month - 1, date.day),
  );
  return `${date.day} ${month} ${date.year}`;
}

export function formatPartialDate(
  date: PartialDate | null,
  language: Language,
  t: Translate,
): string {
  if (!date) return t("date-undated");
  switch (date.precision) {
    case "day":
      return new Intl.DateTimeFormat(language, { dateStyle: "long", timeZone: "UTC" }).format(
        Date.UTC(date.year, date.month - 1, date.day),
      );
    case "month":
      return new Intl.DateTimeFormat(language, {
        year: "numeric",
        month: "long",
        timeZone: "UTC",
      }).format(Date.UTC(date.year, date.month - 1, 1));
    case "year":
      return String(date.year);
    case "decade":
      // Passed as a string so Fluent doesn't format it as "1,950".
      return t("date-decade", { decade: String(date.decade) });
  }
}

/** Albums list heading for a start month, such as `December 2026`. */
export function formatAlbumMonthGroup(year: number, month: number, language: Language): string {
  return new Intl.DateTimeFormat(language, {
    year: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(Date.UTC(year, month - 1, 1));
}

/** Album list label: one date, or `start - end` when the ends differ. Empty when undated. */
export function formatAlbumDateRange(
  start: PartialDate | null,
  end: PartialDate | null,
  language: Language,
  t: Translate,
): string {
  if (!start && !end) return "";
  if (!start) return formatPartialDate(end, language, t);
  if (!end || samePartialDate(start, end)) return formatPartialDate(start, language, t);
  return `${formatPartialDate(start, language, t)} - ${formatPartialDate(end, language, t)}`;
}

function samePartialDate(left: PartialDate, right: PartialDate): boolean {
  if (left.precision !== right.precision) return false;
  switch (left.precision) {
    case "day":
      return (
        right.precision === "day" &&
        left.year === right.year &&
        left.month === right.month &&
        left.day === right.day
      );
    case "month":
      return right.precision === "month" && left.year === right.year && left.month === right.month;
    case "year":
      return right.precision === "year" && left.year === right.year;
    case "decade":
      return right.precision === "decade" && left.decade === right.decade;
  }
}
