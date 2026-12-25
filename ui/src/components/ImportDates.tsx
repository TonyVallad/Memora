import { useEffect, useState } from "react";

import { api, type PartialDate, type PlanDateView, type TimeOfDay } from "../api";
import { formatPartialDate } from "../dates";
import { useLanguage, useT } from "../i18n";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { ImportStepBar, type ImportPhase } from "./ImportStepBar";
import { PartialDatePicker } from "./PartialDatePicker";

/** Checks picture dates against folder dates, then applies the album plan. */
export function ImportDates({
  batchId,
  onBack,
  onContinue,
  onGo,
}: {
  batchId: string;
  onBack: () => void;
  onContinue: () => void;
  onGo: (phase: ImportPhase) => void;
}) {
  const t = useT();
  const { run, busy, error } = useAction();
  const [albums, setAlbums] = useState<PlanDateView[] | null>(null);

  const reload = () => {
    void run(async () => {
      const board = await api.importDateBoard(batchId);
      setAlbums(board.albums);
    });
  };

  useEffect(() => {
    void run(async () => {
      const board = await api.importDateBoard(batchId);
      setAlbums(board.albums);
    });
  }, [batchId, run]);

  return (
    <div className="import-step">
      <div className="import-step-body">
        <h3>{t("import-dates")}</h3>
        <ErrorText error={error} />
        {albums === null ? (
          <p className="muted">{t("loading")}</p>
        ) : (
          albums.map((album) => (
            <DateCard
              key={`${album.id}:${album.dateMode}:${JSON.stringify(album.start)}:${JSON.stringify(album.end)}:${JSON.stringify(album.startTime)}:${JSON.stringify(album.endTime)}`}
              batchId={batchId}
              album={album}
              onSaved={reload}
            />
          ))
        )}
      </div>
      <ImportStepBar
        onBack={onBack}
        actionLabel={t("import-continue")}
        actionDisabled={busy || albums === null}
        onAction={() =>
          void run(async () => {
            await api.applyImportPlan(batchId);
            onContinue();
          })
        }
        current="dates"
        onGo={onGo}
      />
    </div>
  );
}

function DateCard({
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

  const save = (
    nextMode: string,
    nextStart: PartialDate | null,
    nextEnd: PartialDate | null,
    nextStartTime: string,
    nextEndTime: string,
  ) => {
    void api
      .setImportAlbumDates(batchId, {
        id: album.id,
        dateMode: nextMode,
        start: nextMode === "manual" ? nextStart : null,
        end: nextMode === "manual" ? nextEnd : null,
        startTime: nextMode === "manual" ? parseTime(nextStartTime) : null,
        endTime: nextMode === "manual" ? parseTime(nextEndTime) : null,
      })
      .then(onSaved);
  };

  if (album.existing) {
    return (
      <section className="panel">
        <h4>{album.name}</h4>
        <p className="muted">{t("import-dates-existing")}</p>
      </section>
    );
  }

  return (
    <section className="panel">
      <h4>{album.name}</h4>
      <p className="muted">
        {album.correspond ? t("import-dates-match") : t("import-dates-differ")}
      </p>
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
            save(next, nextStart, nextEnd, startTime, endTime);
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
                save(mode, value, end, startTime, endTime);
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
                save(mode, start, end, event.target.value, endTime);
              }}
            />
          </label>
          <label className="field">
            <span>{t("import-dates-end")}</span>
            <PartialDatePicker
              value={end}
              onChange={(value) => {
                setEnd(value);
                save(mode, start, value, startTime, endTime);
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
                save(mode, start, end, startTime, event.target.value);
              }}
            />
          </label>
        </div>
      )}
    </section>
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
