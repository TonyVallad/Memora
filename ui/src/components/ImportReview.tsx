import { useEffect, useRef, useState } from "react";

import {
  api,
  type AlbumSummary,
  type AssignRequest,
  type EventTarget,
  type FaceView,
  type GroupTarget,
  type ImportEventOption,
  type ImportReview as Review,
  type ImportSuggestion,
  type ImportSummary,
  type PartialDate,
  type PictureThumb,
} from "../api";
import { formatPartialDate } from "../dates";
import { useLanguage, useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { BackButton } from "../previewSize";
import { thumbnailUrl } from "../thumbnails";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { FaceCrop } from "./FaceCrop";
import { Thumbnail } from "./Thumbnail";
import { NearDuplicates } from "./NearDuplicates";
import { Viewer } from "./Viewer";

interface Props {
  review: Review;
  thumbnailsDir: string;
  summary: ImportSummary | null;
  libraryPath: string;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenPerson: (id: string) => void;
  onChanged: () => void;
  onFinished: () => void;
}

export function ImportReview({
  review,
  thumbnailsDir,
  summary,
  onChanged,
  onFinished,
  ...props
}: Props) {
  const { run, error } = useAction();
  const go = (phase: Review["phase"]) => {
    void run(() => api.setImportPhase(review.batchId, phase).then(onChanged));
  };

  return (
    <div className="import-review">
      {review.phase === "versions" && (
        <VersionsStep
          pictureIds={review.pictures.map((picture) => picture.id)}
          onDone={() => go("organize")}
        />
      )}
      {review.phase === "organize" && (
        <Organize
          review={review}
          thumbnailsDir={thumbnailsDir}
          onChanged={onChanged}
          onContinue={() => go("suggest")}
          run={run}
        />
      )}
      {review.phase === "suggest" && (
        <SuggestStep
          review={review}
          thumbnailsDir={thumbnailsDir}
          onChanged={onChanged}
          onBack={() => go("organize")}
          onContinue={() => go("tag")}
        />
      )}
      {review.phase === "tag" && (
        <ManualStep
          {...props}
          review={review}
          thumbnailsDir={thumbnailsDir}
          onBack={() => go("suggest")}
          onContinue={() => go("recap")}
        />
      )}
      {review.phase === "recap" && (
        <Recap
          review={review}
          summary={summary}
          onBack={() => go("tag")}
          onDone={() =>
            void run(async () => {
              await api.dismissImportReview(review.batchId);
              onFinished();
            })
          }
        />
      )}
      <ErrorText error={error} />
    </div>
  );
}

function VersionsStep({ pictureIds, onDone }: { pictureIds: string[]; onDone: () => void }) {
  const t = useT();
  const [count, setCount] = useState<number | null>(null);
  const advanced = useRef(false);

  useEffect(() => {
    if (count !== 0 || advanced.current) return;
    advanced.current = true;
    onDone();
  }, [count, onDone]);

  return (
    <div>
      {count === null && <p className="muted">{t("loading")}</p>}
      <NearDuplicates pictureIds={pictureIds} onCount={setCount} />
      {count !== null && count > 0 && (
        <div className="row">
          <button type="button" className="primary" onClick={onDone}>
            {t("import-continue")}
          </button>
        </div>
      )}
    </div>
  );
}

function Organize({
  review,
  thumbnailsDir,
  onChanged,
  onContinue,
  run,
}: {
  review: Review;
  thumbnailsDir: string;
  onChanged: () => void;
  onContinue: () => void;
  run: ReturnType<typeof useAction>["run"];
}) {
  const t = useT();
  const byId = new Map(review.pictures.map((picture) => [picture.id, picture]));
  return (
    <div className="import-review">
      <h3>{t("import-organize")}</h3>
      {review.suggestions.map((suggestion) => (
        <SuggestionCard
          key={suggestion.id}
          suggestion={suggestion}
          pictures={byId}
          thumbnailsDir={thumbnailsDir}
          albums={review.albums}
          events={review.events}
          onValidate={(request) =>
            void run(async () => {
              await api.assignImport({ ...request, batchId: review.batchId });
              onChanged();
            })
          }
          onSkip={() =>
            void run(async () => {
              await api.skipImportSuggestion(suggestion.id);
              onChanged();
            })
          }
        />
      ))}
      <LooseCard
        key={review.loose.join(",")}
        pictureIds={review.loose}
        pictures={byId}
        thumbnailsDir={thumbnailsDir}
        albums={review.albums}
        events={review.events}
        onValidate={(request) =>
          void run(async () => {
            await api.assignImport({ ...request, batchId: review.batchId, suggestionId: null });
            onChanged();
          })
        }
      />
      <div className="row">
        <button type="button" className="primary" onClick={onContinue}>
          {t("import-continue")}
        </button>
      </div>
    </div>
  );
}

function SuggestionCard({
  suggestion,
  pictures,
  thumbnailsDir,
  albums,
  events,
  onValidate,
  onSkip,
}: {
  suggestion: ImportSuggestion;
  pictures: Map<string, PictureThumb>;
  thumbnailsDir: string;
  albums: AlbumSummary[];
  events: ImportEventOption[];
  onValidate: (request: Omit<AssignRequest, "batchId">) => void;
  onSkip: () => void;
}) {
  const t = useT();
  const coverId = suggestion.pictureIds.find((id) => pictures.get(id)?.hasThumbnail);
  return (
    <section className="panel">
      <div className="suggest-heading">
        {coverId && (
          <img className="suggest-cover" alt="" src={thumbnailUrl(thumbnailsDir, coverId)} />
        )}
        <h3>{suggestion.name}</h3>
      </div>
      <p className="muted">
        {t(suggestion.role === "root" ? "import-role-root" : "import-role-sub")}
      </p>
      <AssignForm
        role={suggestion.role}
        initialName={suggestion.name}
        date={suggestion.date}
        pictureIds={suggestion.pictureIds}
        pictures={pictures}
        thumbnailsDir={thumbnailsDir}
        albums={albums}
        events={events}
        mainEventId={suggestion.mainEventId}
        onValidate={(choice) => onValidate({ ...choice, suggestionId: suggestion.id })}
        onSkip={onSkip}
      />
    </section>
  );
}

function LooseCard({
  pictureIds,
  pictures,
  thumbnailsDir,
  albums,
  events,
  onValidate,
}: {
  pictureIds: string[];
  pictures: Map<string, PictureThumb>;
  thumbnailsDir: string;
  albums: AlbumSummary[];
  events: ImportEventOption[];
  onValidate: (request: Omit<AssignRequest, "batchId" | "suggestionId">) => void;
}) {
  const t = useT();
  return (
    <section className="panel">
      <h3>{t("import-loose")}</h3>
      {pictureIds.length === 0 ? (
        <p className="muted">{t("import-loose-empty")}</p>
      ) : (
        <AssignForm
          role="loose"
          initialName=""
          date={null}
          pictureIds={pictureIds}
          pictures={pictures}
          thumbnailsDir={thumbnailsDir}
          albums={albums}
          events={events}
          mainEventId={null}
          onValidate={onValidate}
        />
      )}
    </section>
  );
}

function AssignForm({
  role,
  initialName,
  date,
  pictureIds,
  pictures,
  thumbnailsDir,
  albums,
  events,
  mainEventId,
  onValidate,
  onSkip,
}: {
  role: "root" | "sub" | "loose";
  initialName: string;
  date: PartialDate | null;
  pictureIds: string[];
  pictures: Map<string, PictureThumb>;
  thumbnailsDir: string;
  albums: AlbumSummary[];
  events: ImportEventOption[];
  mainEventId: string | null;
  onValidate: (request: Omit<AssignRequest, "batchId" | "suggestionId">) => void;
  onSkip?: () => void;
}) {
  const t = useT();
  const language = useLanguage();
  const parts = dateParts(date);
  const [albumOn, setAlbumOn] = useState(true);
  const [eventOn, setEventOn] = useState(role !== "sub");
  const [albumName, setAlbumName] = useState(initialName);
  const [eventName, setEventName] = useState(initialName);
  const [year, setYear] = useState(parts.year);
  const [month, setMonth] = useState(parts.month);
  const [day, setDay] = useState(parts.day);
  const [albumMode, setAlbumMode] = useState<"new" | "existing">("new");
  const [eventMode, setEventMode] = useState<"new" | "existing">("new");
  const [albumId, setAlbumId] = useState("");
  const [eventId, setEventId] = useState("");
  const [link, setLink] = useState(role === "sub" && mainEventId !== null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(pictureIds));

  const album: GroupTarget | null = !albumOn
    ? null
    : albumMode === "new"
      ? { kind: "new", name: albumName.trim() }
      : { kind: "existing", id: albumId };
  const event: EventTarget | null =
    !eventOn || role === "sub"
      ? null
      : eventMode === "new"
        ? { kind: "new", name: eventName.trim(), date: dateFromFields(year, month, day, date) }
        : { kind: "existing", id: eventId };
  const missingName =
    (album?.kind === "new" && album.name === "") || (event?.kind === "new" && event.name === "");
  const missingExisting =
    (album?.kind === "existing" && album.id === "") ||
    (event?.kind === "existing" && event.id === "");
  const ready =
    selected.size > 0 && (album !== null || event !== null) && !missingName && !missingExisting;

  const toggle = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <form
      onSubmit={(formEvent) => {
        formEvent.preventDefault();
        if (!ready) return;
        onValidate({
          pictureIds: [...selected],
          album,
          event,
          linkEventId: role === "sub" && link ? mainEventId : null,
        });
      }}
    >
      {date && (
        <p className="muted">
          {t("import-date-suggested", { date: formatPartialDate(date, language, t) })}
        </p>
      )}
      <div className="import-picks">
        {pictureIds.map((id) => {
          const picture = pictures.get(id);
          if (!picture) return null;
          return (
            <label key={id} className="import-pick">
              <input type="checkbox" checked={selected.has(id)} onChange={() => toggle(id)} />
              <Thumbnail picture={picture} thumbnailsDir={thumbnailsDir} />
            </label>
          );
        })}
      </div>
      {role !== "sub" && (
        <label className="check">
          <input
            type="checkbox"
            checked={eventOn}
            onChange={(input) => setEventOn(input.target.checked)}
          />
          <span>{t("import-as-event")}</span>
        </label>
      )}
      <label className="check">
        <input
          type="checkbox"
          checked={albumOn}
          onChange={(input) => setAlbumOn(input.target.checked)}
        />
        <span>{t("import-as-album")}</span>
      </label>
      {eventOn && role !== "sub" && (
        <TargetFields
          label={t("import-event-target")}
          mode={eventMode}
          onMode={setEventMode}
          name={eventName}
          onName={setEventName}
          existingId={eventId}
          onExisting={setEventId}
          options={events.map((item) => ({
            id: item.id,
            label: eventOptionLabel(item, language, t),
          }))}
        />
      )}
      {eventOn && role !== "sub" && eventMode === "new" && (
        <div className="field-row">
          <label className="field">
            <span>{t("import-date-year")}</span>
            <input value={year} onChange={(input) => setYear(input.target.value)} />
          </label>
          <label className="field">
            <span>{t("import-date-month")}</span>
            <input value={month} onChange={(input) => setMonth(input.target.value)} />
          </label>
          <label className="field">
            <span>{t("import-date-day")}</span>
            <input value={day} onChange={(input) => setDay(input.target.value)} />
          </label>
        </div>
      )}
      {albumOn && (
        <TargetFields
          label={t("import-album-target")}
          mode={albumMode}
          onMode={setAlbumMode}
          name={albumName}
          onName={setAlbumName}
          existingId={albumId}
          onExisting={setAlbumId}
          options={albums.map((albumItem) => ({ id: albumItem.id, label: albumItem.name }))}
        />
      )}
      {role === "sub" && (
        <label className="check">
          <input
            type="checkbox"
            checked={link && mainEventId !== null}
            disabled={mainEventId === null}
            onChange={(input) => setLink(input.target.checked)}
          />
          <span>{mainEventId ? t("import-link-event") : t("import-link-waiting")}</span>
        </label>
      )}
      <div className="row">
        <button className="primary" disabled={!ready}>
          {t("import-validate")}
        </button>
        {onSkip && (
          <button type="button" onClick={onSkip}>
            {t("import-skip")}
          </button>
        )}
      </div>
    </form>
  );
}

function TargetFields({
  label,
  mode,
  onMode,
  name,
  onName,
  existingId,
  onExisting,
  options,
}: {
  label: string;
  mode: "new" | "existing";
  onMode: (mode: "new" | "existing") => void;
  name: string;
  onName: (name: string) => void;
  existingId: string;
  onExisting: (id: string) => void;
  options: { id: string; label: string }[];
}) {
  const t = useT();
  return (
    <div className="field">
      <span>{label}</span>
      <select
        value={mode}
        onChange={(input) => onMode(input.target.value === "existing" ? "existing" : "new")}
      >
        <option value="new">{t("import-target-new")}</option>
        <option value="existing">{t("import-target-existing")}</option>
      </select>
      {mode === "new" ? (
        <input
          value={name}
          aria-label={t("import-name")}
          onChange={(input) => onName(input.target.value)}
        />
      ) : (
        <select value={existingId} onChange={(input) => onExisting(input.target.value)}>
          <option value="" />
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

function SuggestStep({
  review,
  thumbnailsDir,
  onChanged,
  onBack,
  onContinue,
}: {
  review: Review;
  thumbnailsDir: string;
  onChanged: () => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  const t = useT();
  const { faces } = useImport();
  const { run, error, busy } = useAction();
  const [list, setList] = useState<FaceView[]>([]);
  const scanning = faces.progress !== null;
  const startIfPending = faces.startIfPending;
  const started = useRef(false);

  useEffect(() => {
    if (started.current || scanning) return;
    started.current = true;
    void startIfPending();
  }, [startIfPending, scanning]);

  useEffect(() => {
    let cancelled = false;
    void api.importFaces(review.batchId).then((value) => {
      if (!cancelled) setList(value.faces);
    });
    return () => {
      cancelled = true;
    };
  }, [review.batchId, review.pictures, scanning]);

  return (
    <div>
      <h3>{t("import-tag")}</h3>
      <p className="muted">{t("import-tag-hint")}</p>
      {scanning && <p className="muted">{t("import-tag-scanning")}</p>}
      {!scanning && list.length === 0 && <p className="muted">{t("import-tag-empty")}</p>}
      {list.length > 0 && (
        <div className="review-list">
          {list.map((face) => {
            const personId = face.personId;
            return (
              <div key={face.id} className="review-row">
                <FaceCrop
                  pictureId={face.pictureId}
                  thumbnailsDir={thumbnailsDir}
                  x={face.x}
                  y={face.y}
                  width={face.width}
                  height={face.height}
                  alt=""
                />
                <span className="grow">{face.personName ?? t("people-unknown")}</span>
                {personId && (
                  <button
                    type="button"
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await api.confirmFace(face.id, personId);
                        onChanged();
                        void faces.matchAfterTag();
                      })
                    }
                  >
                    {t("people-confirm")}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await api.rejectFace(face.id);
                      onChanged();
                    })
                  }
                >
                  {t("people-reject")}
                </button>
              </div>
            );
          })}
        </div>
      )}
      <ErrorText error={error ?? faces.error} />
      <div className="row">
        <BackButton onClick={onBack} />
        <button type="button" className="primary" onClick={onContinue}>
          {t("import-continue")}
        </button>
      </div>
    </div>
  );
}

function ManualStep({
  review,
  thumbnailsDir,
  libraryPath,
  registerVersionDrop,
  onOpenPerson,
  onBack,
  onContinue,
}: Omit<Props, "summary" | "onChanged" | "onFinished"> & {
  onBack: () => void;
  onContinue: () => void;
}) {
  const t = useT();
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div>
      <h3>{t("import-tag-manual")}</h3>
      <p className="muted">{t("import-tag-manual-hint")}</p>
      <div className="recent-grid">
        {review.pictures.map((picture, index) => (
          <button key={picture.id} type="button" className="tile" onClick={() => setOpen(index)}>
            <Thumbnail picture={picture} thumbnailsDir={thumbnailsDir} />
          </button>
        ))}
      </div>
      <div className="row">
        <BackButton onClick={onBack} />
        <button type="button" className="primary" onClick={onContinue}>
          {t("import-continue")}
        </button>
      </div>
      {open !== null && review.pictures.length > 0 && (
        <Viewer
          pictures={review.pictures}
          startIndex={open}
          thumbnailsDir={thumbnailsDir}
          libraryPath={libraryPath}
          registerVersionDrop={registerVersionDrop}
          onOpenPerson={onOpenPerson}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

function Recap({
  review,
  summary,
  onBack,
  onDone,
}: {
  review: Review;
  summary: ImportSummary | null;
  onBack: () => void;
  onDone: () => void;
}) {
  const t = useT();
  const [confirmed, setConfirmed] = useState(0);
  const [suggested, setSuggested] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void api.importFaces(review.batchId).then((value) => {
      if (cancelled) return;
      setConfirmed(value.confirmed);
      setSuggested(value.faces.length);
    });
    return () => {
      cancelled = true;
    };
  }, [review.batchId]);

  const lines: string[] = [];
  if (summary) {
    const progress = summary.progress;
    lines.push(t("import-stat-imported", { count: progress.imported }));
    if (progress.duplicates > 0)
      lines.push(t("import-stat-duplicates", { count: progress.duplicates }));
    if (progress.skipped > 0) lines.push(t("import-stat-skipped", { count: progress.skipped }));
    if (progress.failed > 0) lines.push(t("import-stat-failed", { count: progress.failed }));
  } else {
    lines.push(t("import-recap-pictures", { count: review.pictures.length }));
  }
  if (review.suggestions.length > 0) {
    lines.push(t("import-recap-open", { count: review.suggestions.length }));
  }
  if (review.loose.length > 0) lines.push(t("import-recap-loose", { count: review.loose.length }));
  if (confirmed > 0) lines.push(t("import-recap-confirmed", { count: confirmed }));
  if (suggested > 0) lines.push(t("import-recap-suggested", { count: suggested }));

  return (
    <div>
      <h3>{t("import-recap-title")}</h3>
      <ul className="import-recap">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {summary && summary.failures.length > 0 && (
        <ul className="failures">
          {summary.failures.map((failure, index) => (
            <li key={`${index}:${failure.path}`}>
              <code>{failure.path}</code>
              <span className="muted">{t(`import-failure-${failure.reason}`)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="row">
        <BackButton onClick={onBack} />
        <button type="button" className="primary" onClick={onDone}>
          {t("import-tag-done")}
        </button>
      </div>
    </div>
  );
}

function dateParts(date: PartialDate | null): { year: string; month: string; day: string } {
  if (!date) return { year: "", month: "", day: "" };
  if (date.precision === "decade") return { year: String(date.decade), month: "", day: "" };
  return {
    year: String(date.year),
    month: date.precision === "year" ? "" : String(date.month),
    day: date.precision === "day" ? String(date.day) : "",
  };
}

function dateFromFields(
  year: string,
  month: string,
  day: string,
  original: PartialDate | null,
): PartialDate | null {
  const parsedYear = Number(year);
  if (!year.trim() || !Number.isInteger(parsedYear)) return null;
  const parsedMonth = Number(month);
  const parsedDay = Number(day);
  if (month.trim() && day.trim() && Number.isInteger(parsedMonth) && Number.isInteger(parsedDay)) {
    return { precision: "day", year: parsedYear, month: parsedMonth, day: parsedDay };
  }
  if (month.trim() && Number.isInteger(parsedMonth)) {
    return { precision: "month", year: parsedYear, month: parsedMonth };
  }
  if (
    !month.trim() &&
    !day.trim() &&
    original?.precision === "decade" &&
    original.decade === parsedYear
  ) {
    return original;
  }
  return { precision: "year", year: parsedYear };
}

function eventOptionLabel(
  event: ImportEventOption,
  language: ReturnType<typeof useLanguage>,
  t: ReturnType<typeof useT>,
): string {
  const date = formatPartialDate(event.date, language, t);
  if (event.label && event.date) return `${date} ${event.label}`;
  if (event.label) return event.label;
  return date;
}
