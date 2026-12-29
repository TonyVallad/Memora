import { useState } from "react";

import { api, type PartialDate, type PlanDateView, type TimeOfDay } from "../api";
import { formatPartialDate } from "../dates";
import { useLanguage, useT } from "../i18n";
import { PartialDatePicker } from "./PartialDatePicker";

/** Date check and file-date choices for one import album. */
export function ImportAlbumDates({
  batchId,
  album,
  onSaved,
}: {
  batchId: string;
  album: PlanDateView;
  onSaved: () => void;
}) {
  const t = useT();
  const language = useLanguage();
  const [mode, setMode] = useState(album.dateMode);
  const [start, setStart] = useState<PartialDate | null>(album.start ?? album.folderStart);
  const [end, setEnd] = useState<PartialDate | null>(album.end ?? album.folderEnd);
  const [startTime, setStartTime] = useState(timeText(album.startTime));
  const [endTime, setEndTime] = useState(timeText(album.endTime));
  const [clearTimes, setClearTimes] = useState(album.clearTimes);
  const [fileMode, setFileMode] = useState(album.fileDateMode);
  const [fileDate, setFileDate] = useState<PartialDate | null>(
    album.fileDate ?? album.folderStart ?? album.pictureStart,
  );
  const [open, setOpen] = useState(!album.correspond);

  const save = (next: {
    mode?: string;
    start?: PartialDate | null;
    end?: PartialDate | null;
    startTime?: string;
    endTime?: string;
    clearTimes?: boolean;
    fileMode?: string;
    fileDate?: PartialDate | null;
    clearDayDates?: boolean;
    dayPictureIds?: string[];
    dayDate?: PartialDate | null;
  }) => {
    const nextMode = next.mode ?? mode;
    const nextStart = next.start === undefined ? start : next.start;
    const nextEnd = next.end === undefined ? end : next.end;
    const nextStartTime = next.startTime ?? startTime;
    const nextEndTime = next.endTime ?? endTime;
    const nextClear = next.clearTimes ?? clearTimes;
    const nextFileMode = next.fileMode ?? fileMode;
    const nextFileDate = next.fileDate === undefined ? fileDate : next.fileDate;
    void api
      .setImportAlbumDates(batchId, {
        id: album.id,
        dateMode: nextMode,
        start: nextMode === "manual" ? nextStart : null,
        end: nextMode === "manual" ? nextEnd : null,
        startTime: nextMode === "manual" ? parseTime(nextStartTime) : null,
        endTime: nextMode === "manual" ? parseTime(nextEndTime) : null,
        clearTimes: nextClear,
        fileDateMode: nextFileMode,
        fileDate: nextFileMode === "force" ? nextFileDate : null,
        clearDayDates: next.clearDayDates ?? false,
        dayPictureIds: next.dayPictureIds ?? [],
        dayDate: next.dayDate ?? null,
      })
      .then(onSaved);
  };

  return (
    <div className="import-album-dates">
      {album.existing ? (
        <p className="muted">{t("import-dates-existing")}</p>
      ) : (
        <>
          <button
            type="button"
            className="import-dates-summary"
            aria-expanded={open}
            onClick={() => setOpen((current) => !current)}
          >
            {album.correspond ? <CheckIcon /> : <WarnIcon />}
            <span className="import-dates-summary-text">
              {album.correspond ? t("import-dates-match") : t("import-dates-differ")}
            </span>
            <ChevronIcon open={open} />
          </button>
          {open && (
            <>
              {album.folderStart && (
                <p className="muted">
                  {t("import-dates-folder", {
                    date: rangeText(album.folderStart, album.folderEnd, language, t),
                  })}
                </p>
              )}
              {album.pictureStart && (
                <p className="muted">
                  {t("import-dates-pictures", {
                    date: rangeText(album.pictureStart, album.pictureEnd, language, t),
                  })}
                </p>
              )}
              <label className="field">
                <span>{t("import-album-date-mode")}</span>
                <select
                  value={mode}
                  onChange={(event) => {
                    const next = event.target.value;
                    const nextStart = start ?? album.folderStart ?? album.pictureStart;
                    const nextEnd = end ?? album.folderEnd ?? album.pictureEnd ?? nextStart;
                    setMode(next);
                    setStart(nextStart);
                    setEnd(nextEnd);
                    save({ mode: next, start: nextStart, end: nextEnd });
                  }}
                >
                  <option value="from_pictures">{t("import-album-date-from-pictures")}</option>
                  <option value="manual">{t("import-album-date-force")}</option>
                  <option value="unknown">{t("import-album-date-unknown")}</option>
                </select>
              </label>
              {mode === "manual" && (
                <div className="import-date-force">
                  <label className="field">
                    <span>{t("import-dates-start")}</span>
                    <PartialDatePicker
                      value={start}
                      onChange={(value) => {
                        setStart(value);
                        save({ start: value });
                      }}
                    />
                  </label>
                  <label className="field">
                    <span>{t("import-dates-start-time")}</span>
                    <input
                      type="time"
                      step={1}
                      value={startTime}
                      onChange={(event) => {
                        setStartTime(event.target.value);
                        save({ startTime: event.target.value });
                      }}
                    />
                  </label>
                  <label className="field">
                    <span>{t("import-dates-end")}</span>
                    <PartialDatePicker
                      value={end}
                      onChange={(value) => {
                        setEnd(value);
                        save({ end: value });
                      }}
                    />
                  </label>
                  <label className="field">
                    <span>{t("import-dates-end-time")}</span>
                    <input
                      type="time"
                      step={1}
                      value={endTime}
                      onChange={(event) => {
                        setEndTime(event.target.value);
                        save({ endTime: event.target.value });
                      }}
                    />
                  </label>
                </div>
              )}
              <p className="muted">{t("import-dates-midnight", { count: album.midnightCount })}</p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={clearTimes}
                  onChange={(event) => {
                    setClearTimes(event.target.checked);
                    save({ clearTimes: event.target.checked });
                  }}
                />
                <span>{t("import-dates-clear-times")}</span>
              </label>
              <label className="field">
                <span>{t("import-dates-files")}</span>
                <select
                  value={fileMode}
                  onChange={(event) => {
                    const next = event.target.value;
                    setFileMode(next);
                    save({ fileMode: next, clearDayDates: true });
                  }}
                >
                  <option value="keep">{t("import-dates-files-keep")}</option>
                  <option value="force">{t("import-dates-files-force")}</option>
                </select>
              </label>
              {fileMode === "force" && (
                <label className="field">
                  <span>{t("import-dates-files-date")}</span>
                  <PartialDatePicker
                    value={fileDate}
                    onChange={(value) => {
                      setFileDate(value);
                      save({ fileDate: value, clearDayDates: true });
                    }}
                  />
                </label>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function CheckIcon() {
  return (
    <svg
      className="dates-status-icon ok"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 12.5l5 5L20 6.5" />
    </svg>
  );
}

function WarnIcon() {
  return (
    <svg
      className="dates-status-icon warn"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 3l10 18H2z" />
      <path d="M12 10v4.5" />
      <path d="M12 18v.5" />
    </svg>
  );
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      className={`dates-chevron${open ? " open" : ""}`}
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M7 10l5 5 5-5" />
    </svg>
  );
}

function rangeText(
  start: PartialDate,
  end: PartialDate | null,
  language: ReturnType<typeof useLanguage>,
  t: ReturnType<typeof useT>,
): string {
  const from = formatPartialDate(start, language, t);
  if (!end) return from;
  const to = formatPartialDate(end, language, t);
  return from === to ? from : `${from} – ${to}`;
}

function timeText(value: TimeOfDay | null): string {
  if (!value) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${pad(value.hour)}:${pad(value.minute)}:${pad(value.second)}`;
}

function parseTime(text: string): TimeOfDay | null {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text);
  if (!match) return null;
  return {
    hour: Number(match[1]),
    minute: Number(match[2]),
    second: Number(match[3] ?? "0"),
  };
}
