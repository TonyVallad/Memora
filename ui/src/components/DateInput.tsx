import { DATE_PRECISIONS, type DateDraft } from "../dates";
import { useLanguage, useT } from "../i18n";

interface Props {
  value: DateDraft;
  onChange: (value: DateDraft) => void;
  /** Shows a time field when the date is an exact day. */
  withTime?: boolean;
  disabled?: boolean;
}

export function DateInput({ value, onChange, withTime = false, disabled }: Props) {
  const t = useT();
  const language = useLanguage();
  const set = (changes: Partial<DateDraft>) => onChange({ ...value, ...changes });
  const monthNames = Array.from({ length: 12 }, (_, i) =>
    new Intl.DateTimeFormat(language, { month: "long", timeZone: "UTC" }).format(
      Date.UTC(2000, i, 1),
    ),
  );

  return (
    <div className="date-input">
      <select
        value={value.precision}
        onChange={(e) => set({ precision: e.target.value as DateDraft["precision"] })}
        disabled={disabled}
        aria-label={t("date-precision")}
      >
        {DATE_PRECISIONS.map((p) => (
          <option key={p} value={p}>
            {t(`date-precision-${p}`)}
          </option>
        ))}
      </select>

      {value.precision === "day" && (
        <>
          <input
            type="date"
            value={value.day}
            onChange={(e) => set({ day: e.target.value })}
            disabled={disabled}
          />
          {withTime && (
            <input
              type="time"
              step={1}
              value={value.time}
              onChange={(e) => set({ time: e.target.value })}
              disabled={disabled}
              aria-label={t("details-time")}
            />
          )}
        </>
      )}

      {value.precision === "month" && (
        <select
          value={value.month}
          onChange={(e) => set({ month: e.target.value })}
          disabled={disabled}
          aria-label={t("date-month")}
        >
          {monthNames.map((name, i) => (
            <option key={name} value={String(i + 1)}>
              {name}
            </option>
          ))}
        </select>
      )}

      {(value.precision === "month" || value.precision === "year") && (
        <input
          className="year-input"
          inputMode="numeric"
          placeholder={t("date-year")}
          value={value.year}
          onChange={(e) => set({ year: e.target.value.trim() })}
          disabled={disabled}
          aria-label={t("date-year")}
        />
      )}

      {value.precision === "decade" && (
        <input
          className="year-input"
          inputMode="numeric"
          placeholder="1950"
          value={value.decade}
          onChange={(e) => set({ decade: e.target.value.trim() })}
          disabled={disabled}
          aria-label={t("date-precision-decade")}
        />
      )}
    </div>
  );
}
