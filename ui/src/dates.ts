import type { Language, PartialDate } from "./api";
import type { Translate } from "./i18n";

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
