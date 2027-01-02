import { useEffect, useMemo, useState } from "react";

import { albumTrail, albumTreeIds } from "../albumTree";
import {
  api,
  type AlbumSummary,
  type ImportAlbumBoard,
  type ImportPicture,
  type PartialDate,
  type PlaceHit,
  type PlanAlbumView,
  type PlanDateView,
  type PlanDayView,
} from "../api";
import { formatPartialDate } from "../dates";
import { useLanguage, useT } from "../i18n";
import { SizeSlider, thumbStyle, usePreviewSizes } from "../previewSize";
import { useAction } from "../useAction";
import { AlbumPicker } from "./AlbumPicker";
import { ErrorText } from "./ErrorText";
import { PictureHover } from "./FaceCrop";
import { ImportAlbumDates } from "./ImportDates";
import { ImportStepBar, type ImportPhase } from "./ImportStepBar";
import { MoveToAlbumIcon } from "./MoveToAlbumDialog";
import { PartialDatePicker } from "./PartialDatePicker";
import { Thumbnail } from "./Thumbnail";

/** Album boxes for the current import, before files are moved. */
export function ImportAlbums({
  batchId,
  pictures,
  thumbnailsDir,
  onBack,
  onContinue,
  onGo,
}: {
  batchId: string;
  pictures: ImportPicture[];
  thumbnailsDir: string;
  onBack: () => void;
  onContinue: () => void;
  onGo: (phase: ImportPhase) => void;
}) {
  const t = useT();
  const { pictures: size } = usePreviewSizes();
  const { run, busy, error } = useAction();
  const [board, setBoard] = useState<ImportAlbumBoard | null>(null);
  const [dates, setDates] = useState<PlanDateView[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<"new" | "existing" | null>(null);
  const byId = useMemo(() => new Map(pictures.map((picture) => [picture.id, picture])), [pictures]);

  const reload = () => {
    void run(async () => {
      setBoard(await api.importAlbumBoard(batchId));
      setDates((await api.importDateBoard(batchId)).albums);
    });
  };

  useEffect(() => {
    void run(async () => {
      setBoard(await api.importAlbumBoard(batchId));
      setDates((await api.importDateBoard(batchId)).albums);
    });
  }, [batchId, run]);

  const toggle = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const addToExisting = (albumId: string) => {
    void run(async () => {
      await api.useExistingImportAlbum(batchId, albumId, [...selected]);
      setSelected(new Set());
      setDialog(null);
      setBoard(await api.importAlbumBoard(batchId));
      setDates((await api.importDateBoard(batchId)).albums);
    });
  };

  const roots = board?.albums.filter((album) => album.parentPlanId === null) ?? [];

  return (
    <div className="import-step">
      <div className="import-step-body">
        <div className="row">
          <h3 className="grow">{t("import-organize")}</h3>
          <SizeSlider kind="pictures" />
        </div>
        <ErrorText error={error} />
        {selected.size > 0 && (
          <div className="row import-album-tools">
            <button type="button" disabled={busy} onClick={() => setDialog("new")}>
              {t("import-album-new")}
            </button>
            <button type="button" disabled={busy} onClick={() => setDialog("existing")}>
              {t("import-album-existing")}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await api.moveImportPictures(batchId, [...selected], null);
                  setSelected(new Set());
                  setBoard(await api.importAlbumBoard(batchId));
                  setDates((await api.importDateBoard(batchId)).albums);
                })
              }
            >
              {t("import-album-remove")}
            </button>
          </div>
        )}
        {board === null ? (
          <p className="muted">{t("loading")}</p>
        ) : (
          <div className="import-album-board" style={thumbStyle(size)}>
            {roots.map((album) => (
              <AlbumBox
                key={album.id}
                album={album}
                albums={board.albums}
                existing={board.existing}
                pictures={byId}
                thumbnailsDir={thumbnailsDir}
                selected={selected}
                onToggle={toggle}
                onSaved={reload}
                batchId={batchId}
                dates={dates}
              />
            ))}
            {board.loose.length > 0 && (
              <section className="import-album-box">
                <h4>{t("import-loose")}</h4>
                <PictureGrid
                  ids={board.loose}
                  pictures={byId}
                  thumbnailsDir={thumbnailsDir}
                  selected={selected}
                  onToggle={toggle}
                />
              </section>
            )}
          </div>
        )}
      </div>
      {dialog === "existing" && board && (
        <AlbumPicker
          title={t("import-album-existing")}
          albums={board.existing}
          thumbnailsDir={thumbnailsDir}
          onClose={() => setDialog(null)}
          actions={(open) => (
            <button
              type="button"
              className="primary"
              disabled={busy || open === null}
              onClick={() => {
                if (open) addToExisting(open.id);
              }}
            >
              {open ? t("import-album-add-here", { name: open.name }) : t("import-album-choose")}
            </button>
          )}
        />
      )}
      {dialog === "new" && board && (
        <NewAlbumDialog
          board={board}
          busy={busy}
          onClose={() => setDialog(null)}
          onNew={(name, parentPlanId, parentAlbumId, onTimeline) =>
            void run(async () => {
              await api.createImportAlbum(batchId, name, parentPlanId, parentAlbumId, onTimeline, [
                ...selected,
              ]);
              setSelected(new Set());
              setDialog(null);
              setBoard(await api.importAlbumBoard(batchId));
              setDates((await api.importDateBoard(batchId)).albums);
            })
          }
        />
      )}
      <ImportStepBar
        onBack={onBack}
        actionLabel={t("import-continue")}
        actionDisabled={busy || board === null || dates === null}
        onAction={() =>
          void run(async () => {
            await api.applyImportPlan(batchId);
            onContinue();
          })
        }
        current="organize"
        onGo={onGo}
      />
    </div>
  );
}

function AlbumBox({
  album,
  albums,
  existing,
  pictures,
  thumbnailsDir,
  selected,
  onToggle,
  onSaved,
  batchId,
  dates,
}: {
  album: PlanAlbumView;
  albums: PlanAlbumView[];
  existing: AlbumSummary[];
  pictures: Map<string, ImportPicture>;
  thumbnailsDir: string;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onSaved: () => void;
  batchId: string;
  dates: PlanDateView[] | null;
}) {
  const t = useT();
  const children = albums.filter((item) => item.parentPlanId === album.id);
  const date = dates?.find((item) => item.id === album.id);
  const [editGroup, setEditGroup] = useState<PlanDayView | null>(null);
  return (
    <section className="import-album-box">
      <div className="import-album-head">
        {album.cover?.hasThumbnail && (
          <Thumbnail picture={album.cover} thumbnailsDir={thumbnailsDir} />
        )}
        <h4>{album.name}</h4>
        {album.adding && (
          <span className="import-album-plus" title={t("import-album-adding")}>
            +
          </span>
        )}
        {!album.onTimeline && <span className="muted">{t("album-not-on-timeline")}</span>}
      </div>
      {album.parentPlanId === null && (album.existingAlbumId === null || album.merged) && (
        <Destination
          album={album}
          albums={albums}
          existing={existing}
          batchId={batchId}
          thumbnailsDir={thumbnailsDir}
          onSaved={onSaved}
        />
      )}
      {!album.existingAlbumId && (
        <AlbumMeta
          key={`${album.id}:${album.name}:${album.onTimeline}:${album.latitude}:${album.longitude}`}
          album={album}
          batchId={batchId}
          onSaved={onSaved}
        />
      )}
      {date && date.pictureCount > 0 && (
        <ImportAlbumDates
          key={`${date.id}:${date.dateMode}:${date.clearTimes}:${date.fileDateMode}:${JSON.stringify(date.days)}`}
          batchId={batchId}
          album={date}
          onSaved={onSaved}
        />
      )}
      {date && date.pictureCount > 0 ? (
        <DateGroups
          date={date}
          pictures={pictures}
          thumbnailsDir={thumbnailsDir}
          selected={selected}
          onToggle={onToggle}
          onEdit={setEditGroup}
        />
      ) : (
        <PictureGrid
          ids={album.pictureIds}
          pictures={pictures}
          thumbnailsDir={thumbnailsDir}
          selected={selected}
          onToggle={onToggle}
        />
      )}
      {editGroup !== null && date !== undefined && (
        <GroupDateDialog
          batchId={batchId}
          date={date}
          pictureIds={editGroup.pictureIds}
          initial={editGroup.forcedDate ?? editGroup.date}
          onClose={() => setEditGroup(null)}
          onSaved={onSaved}
        />
      )}
      {children.map((child) => (
        <AlbumBox
          key={child.id}
          album={child}
          albums={albums}
          existing={existing}
          pictures={pictures}
          thumbnailsDir={thumbnailsDir}
          selected={selected}
          onToggle={onToggle}
          onSaved={onSaved}
          batchId={batchId}
          dates={dates}
        />
      ))}
    </section>
  );
}

/** Where a main album of the import goes, with a picker to change it. */
function Destination({
  album,
  albums,
  existing,
  batchId,
  thumbnailsDir,
  onSaved,
}: {
  album: PlanAlbumView;
  albums: PlanAlbumView[];
  existing: AlbumSummary[];
  batchId: string;
  thumbnailsDir: string;
  onSaved: () => void;
}) {
  const t = useT();
  const { run, busy, error } = useAction();
  const [choosing, setChoosing] = useState(false);
  const path = albumTrail(existing, album.parentAlbumId)
    .map((parent) => parent.name)
    .join(" › ");

  const choose = (albumId: string | null, merge: boolean) => {
    void run(async () => {
      await api.setImportDestination(batchId, album.id, albumId, merge);
      setChoosing(false);
      onSaved();
    });
  };

  return (
    <>
      <div className="field">
        <span>{t("import-destination")}</span>
        <div className="album-place">
          <span>
            {album.parentAlbumId === null
              ? t("import-destination-root")
              : t(album.merged ? "import-destination-merged" : "import-destination-inside", {
                  name: path,
                })}
          </span>
          <button
            type="button"
            className="icon-button"
            aria-label={t("import-destination-change")}
            title={t("import-destination-change")}
            disabled={busy}
            onClick={() => setChoosing(true)}
          >
            <MoveToAlbumIcon />
          </button>
        </div>
      </div>
      {choosing && (
        <AlbumPicker
          title={t("import-destination-change")}
          albums={existing}
          hiddenIds={createdTreeIds(albums, existing, album.id)}
          thumbnailsDir={thumbnailsDir}
          onClose={() => setChoosing(false)}
          actions={(open) =>
            open === null ? (
              <>
                <button
                  type="button"
                  className="primary"
                  disabled={busy || album.parentAlbumId === null}
                  onClick={() => choose(null, false)}
                >
                  {t("import-destination-create-root", { album: album.name })}
                </button>
                <span className="muted">{t("import-destination-hint")}</span>
                <ErrorText error={error} />
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="primary"
                  disabled={busy || (album.parentAlbumId === open.id && !album.merged)}
                  onClick={() => choose(open.id, false)}
                >
                  {t("import-destination-create", { album: album.name, name: open.name })}
                </button>
                <button
                  type="button"
                  disabled={busy || (album.parentAlbumId === open.id && album.merged)}
                  onClick={() => choose(open.id, true)}
                >
                  {t("import-destination-add", { name: open.name })}
                </button>
                <ErrorText error={error} />
              </>
            )
          }
        />
      )}
    </>
  );
}

/** Library albums already created for a planned album and its subalbums. */
function createdTreeIds(
  albums: PlanAlbumView[],
  existing: AlbumSummary[],
  id: string,
): Set<string> {
  const ids = new Set<string>();
  for (const album of albums) {
    if (album.id === id && album.createdAlbumId !== null) {
      for (const found of albumTreeIds(existing, album.createdAlbumId)) ids.add(found);
    }
    if (album.parentPlanId === id) {
      for (const found of createdTreeIds(albums, existing, album.id)) ids.add(found);
    }
  }
  return ids;
}

function AlbumMeta({
  album,
  batchId,
  onSaved,
}: {
  album: PlanAlbumView;
  batchId: string;
  onSaved: () => void;
}) {
  const t = useT();
  const [name, setName] = useState(album.name);
  const [onTimeline, setOnTimeline] = useState(album.onTimeline);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<PlaceHit[]>([]);

  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void api.searchPlaces(text).then(
        (found) => {
          if (!cancelled) setHits(found);
        },
        () => undefined,
      );
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const save = (place: PlaceHit | null, timeline = onTimeline) => {
    void api
      .updateImportAlbum(batchId, {
        id: album.id,
        name: name.trim() || album.name,
        onTimeline: timeline,
        latitude: place?.latitude ?? album.latitude,
        longitude: place?.longitude ?? album.longitude,
        precision: place ? "city" : album.precision,
      })
      .then(onSaved);
  };

  return (
    <div className="import-album-meta">
      <label className="field">
        <span>{t("import-name")}</span>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => save(null)}
        />
      </label>
      {album.parentPlanId === null && album.parentAlbumId === null && (
        <label className="check">
          <input
            type="checkbox"
            checked={!onTimeline}
            onChange={(event) => {
              const next = !event.target.checked;
              setOnTimeline(next);
              save(null, next);
            }}
          />
          <span>{t("album-not-on-timeline")}</span>
        </label>
      )}
      {album.joinedAlbumId !== null ? (
        <p className="muted">{t("import-destination-joined")}</p>
      ) : (
        <label className="field">
          <span>{t("album-location")}</span>
          <input
            value={query}
            placeholder={t("map-search")}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      )}
      {album.latitude !== null && album.longitude !== null && query.trim().length < 2 && (
        <p className="muted">{t("import-album-location-set")}</p>
      )}
      {query.trim().length >= 2 && hits.length > 0 && (
        <ul className="import-album-places">
          {hits.map((hit) => (
            <li key={`${hit.name}-${hit.latitude}-${hit.longitude}`}>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setHits([]);
                  save(hit);
                }}
              >
                {[hit.name, hit.region, hit.country].filter((part) => part.length > 0).join(", ")}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PictureGrid({
  ids,
  pictures,
  thumbnailsDir,
  selected,
  onToggle,
}: {
  ids: string[];
  pictures: Map<string, ImportPicture>;
  thumbnailsDir: string;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
}) {
  return (
    <div className="import-album-pictures">
      {ids.map((id) => {
        const picture = pictures.get(id);
        if (!picture) return null;
        return (
          <button
            key={id}
            type="button"
            className={selected.has(id) ? "import-album-picture selected" : "import-album-picture"}
            aria-pressed={selected.has(id)}
            onClick={() => onToggle(id)}
          >
            <PictureHover
              pictureId={picture.id}
              thumbId={picture.id}
              thumbnailsDir={thumbnailsDir}
              x={0}
              y={0}
              width={0}
              height={0}
              mark={false}
              showNames={false}
            >
              <Thumbnail picture={picture} thumbnailsDir={thumbnailsDir} />
            </PictureHover>
          </button>
        );
      })}
    </div>
  );
}

/** Album pictures grouped by date, oldest first; undated pictures last, by filename. */
function DateGroups({
  date,
  pictures,
  thumbnailsDir,
  selected,
  onToggle,
  onEdit,
}: {
  date: PlanDateView;
  pictures: Map<string, ImportPicture>;
  thumbnailsDir: string;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onEdit: (group: PlanDayView) => void;
}) {
  const t = useT();
  const language = useLanguage();
  const groups = useMemo(
    () =>
      date.days.map((group) =>
        group.date === null
          ? {
              ...group,
              pictureIds: [...group.pictureIds].sort((a, b) =>
                fileName(pictures.get(a)).localeCompare(fileName(pictures.get(b))),
              ),
            }
          : group,
      ),
    [date, pictures],
  );
  return (
    <>
      {groups.map((group) => (
        <div
          className="import-date-group"
          key={group.date ? JSON.stringify(group.date) : "undated"}
        >
          <div className="import-date-group-head">
            <span className="import-date-group-label">
              {t("import-dates-day", {
                date: group.date ? formatPartialDate(group.date, language, t) : t("date-undated"),
                count: group.pictureIds.length,
              })}
            </span>
            <button
              type="button"
              className="import-date-group-edit"
              title={t("import-dates-group-edit")}
              aria-label={t("import-dates-group-edit")}
              onClick={() => onEdit(group)}
            >
              <PencilIcon />
            </button>
          </div>
          <PictureGrid
            ids={group.pictureIds}
            pictures={pictures}
            thumbnailsDir={thumbnailsDir}
            selected={selected}
            onToggle={onToggle}
          />
        </div>
      ))}
    </>
  );
}

/** Sets one date for every picture of one date group. */
function GroupDateDialog({
  batchId,
  date,
  pictureIds,
  initial,
  onClose,
  onSaved,
}: {
  batchId: string;
  date: PlanDateView;
  pictureIds: string[];
  initial: PartialDate | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useT();
  const { run, busy, error } = useAction();
  const [value, setValue] = useState<PartialDate | null>(initial);

  const apply = () => {
    void run(async () => {
      await api.setImportAlbumDates(batchId, {
        id: date.id,
        dateMode: date.dateMode,
        start: date.dateMode === "manual" ? date.start : null,
        end: date.dateMode === "manual" ? date.end : null,
        startTime: date.dateMode === "manual" ? date.startTime : null,
        endTime: date.dateMode === "manual" ? date.endTime : null,
        clearTimes: date.clearTimes,
        fileDateMode: date.fileDateMode,
        fileDate: date.fileDateMode === "force" ? date.fileDate : null,
        clearDayDates: false,
        dayPictureIds: pictureIds,
        dayDate: value,
      });
      onSaved();
      onClose();
    });
  };

  return (
    <div className="modal-backdrop">
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-date-group-title"
      >
        <h3 id="import-date-group-title">{t("import-dates-group-title")}</h3>
        <label className="field">
          <span>{t("import-dates-group-date")}</span>
          <PartialDatePicker value={value} onChange={setValue} />
        </label>
        <ErrorText error={error} />
        <div className="row">
          <button type="button" className="primary" disabled={busy} onClick={apply}>
            {t("save")}
          </button>
          <button type="button" disabled={busy} onClick={onClose}>
            {t("cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}

function fileName(picture: ImportPicture | undefined): string {
  return picture?.fileName ?? picture?.path ?? "";
}

function PencilIcon() {
  return (
    <svg
      className="gallery-tool-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 20l1.5-4.5L16 5l3 3L8.5 18.5z" />
      <path d="M13.5 7.5l3 3" />
    </svg>
  );
}

function NewAlbumDialog({
  board,
  busy,
  onClose,
  onNew,
}: {
  board: ImportAlbumBoard;
  busy: boolean;
  onClose: () => void;
  onNew: (
    name: string,
    parentPlanId: string | null,
    parentAlbumId: string | null,
    onTimeline: boolean,
  ) => void;
}) {
  const t = useT();
  const [name, setName] = useState("");
  const [parent, setParent] = useState("");
  const [onTimeline, setOnTimeline] = useState(true);
  const parentPlanId = parent.startsWith("plan:") ? parent.slice(5) : null;
  const parentAlbumId = parent.startsWith("album:") ? parent.slice(6) : null;
  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true">
        <h3>{t("import-album-new")}</h3>
        <label className="field">
          <span>{t("import-name")}</span>
          <input value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="field">
          <span>{t("import-album-parent")}</span>
          <select value={parent} onChange={(event) => setParent(event.target.value)}>
            <option value="">{t("import-album-no-parent")}</option>
            {board.albums.map((album) => (
              <option key={album.id} value={`plan:${album.id}`}>
                {album.name}
              </option>
            ))}
            {board.existing
              .filter((album) => !board.albums.some((plan) => plan.existingAlbumId === album.id))
              .map((album) => (
                <option key={album.id} value={`album:${album.id}`}>
                  {album.name}
                </option>
              ))}
          </select>
        </label>
        {parent === "" && (
          <label className="check">
            <input
              type="checkbox"
              checked={!onTimeline}
              onChange={(event) => setOnTimeline(!event.target.checked)}
            />
            <span>{t("album-not-on-timeline")}</span>
          </label>
        )}
        <div className="row">
          <button type="button" onClick={onClose}>
            {t("cancel")}
          </button>
          <button
            type="button"
            className="primary"
            disabled={busy || name.trim() === ""}
            onClick={() => onNew(name.trim(), parentPlanId, parentAlbumId, onTimeline)}
          >
            {t("import-album-move")}
          </button>
        </div>
      </div>
    </div>
  );
}
