import { useEffect, useState, type ReactNode } from "react";

import {
  api,
  type AlbumSummary,
  type DeletePreview,
  type FaceBox,
  type FaceView,
  type MapStyle,
  type PictureThumb,
  type CollectionTab,
  type SearchHit,
} from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { BackButton, SizeSlider, thumbStyle, usePreviewSizes } from "../previewSize";
import { useAction } from "../useAction";
import { ConfirmDialog } from "./ConfirmDialog";
import { ErrorText } from "./ErrorText";
import { dismissPreviews, FaceCrop, PictureHover } from "./FaceCrop";
import { MapView } from "./MapSection";
import { usePeople } from "./NameField";
import { PersonName } from "./PersonName";
import { Thumbnail } from "./Thumbnail";
import { TimelineView } from "./TimelineView";
import { UntaggedFaces, Viewer } from "./Viewer";
import { rememberView } from "./ViewModeBar";

type Tab = CollectionTab;

interface EventChoice {
  id: string;
  title: string;
}

interface Props {
  kind: "album" | "event";
  title: string;
  description: string | null;
  dates: string | null;
  cover: PictureThumb | null;
  thumbnailsDir: string;
  hits: SearchHit[];
  names: Record<string, string>;
  profileId: string;
  libraryPath: string;
  mapStyle: MapStyle;
  onMapStyle: (style: MapStyle) => void;
  stripHeight: number;
  onStripHeight: (height: number, commit: boolean) => void;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenPerson: (id: string) => void;
  onBack: () => void;
  albums: AlbumSummary[];
  events: EventChoice[];
  albumId: string | null;
  eventId: string | null;
  /** Direct album members that can be removed. Every picture can leave an event. */
  removableIds: string[] | null;
  initialTab: CollectionTab;
  onCover: (pictureId: string | null) => Promise<void>;
  onRemove: (ids: string[]) => Promise<void>;
  settings: (close: () => void) => ReactNode;
}

export function CollectionView({
  kind,
  title,
  description,
  dates,
  cover,
  thumbnailsDir,
  hits,
  names,
  profileId,
  libraryPath,
  mapStyle,
  onMapStyle,
  stripHeight,
  onStripHeight,
  registerVersionDrop,
  onOpenPerson,
  onBack,
  albums,
  events,
  albumId,
  eventId,
  removableIds,
  initialTab,
  onCover,
  onRemove,
  settings,
}: Props) {
  const t = useT();
  const { pictures } = usePreviewSizes();
  const { refresh } = useImport();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [showNames, setShowNames] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [menu, setMenu] = useState<"move" | "add" | null>(null);
  const [targetEvent, setTargetEvent] = useState("");
  const [targetAlbum, setTargetAlbum] = useState("");
  const [newAlbum, setNewAlbum] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [preview, setPreview] = useState<DeletePreview | null>(null);
  const { run, error, busy } = useAction();

  const chosen = new Set(selected);
  const removable = selected.filter((id) => removableIds === null || removableIds.includes(id));
  const chooseTab = (next: Tab) => {
    dismissPreviews();
    setTab(next);
    if (next === "gallery" || next === "timeline" || next === "map") {
      rememberView(profileId, kind, next === "gallery" ? "grid" : next);
    }
  };

  const toggle = (id: string) => {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const finish = async (action: () => Promise<void>) => {
    await action();
    setSelected([]);
    setMenu(null);
    refresh();
  };

  return (
    <div className="collection">
      <header className="collection-head">
        <BackButton onClick={onBack} />
        <Cover picture={cover} thumbnailsDir={thumbnailsDir} />
        <div className="collection-title">
          <div className="collection-heading">
            <h3>{title}</h3>
            <span className="muted">{t("picture-count", { count: hits.length })}</span>
          </div>
          {dates && <p className="muted">{dates}</p>}
          {description && <p>{description}</p>}
        </div>
      </header>

      <div className="collection-bar">
        <div className="tabs">
          {(["gallery", "timeline", "map", "people"] as const).map((item) => (
            <button
              key={item}
              type="button"
              className={item === tab ? "tab active" : "tab"}
              onClick={() => chooseTab(item)}
            >
              {t(
                item === "gallery"
                  ? "nav-gallery"
                  : item === "timeline"
                    ? "view-timeline"
                    : item === "map"
                      ? "nav-map"
                      : "nav-people",
              )}
            </button>
          ))}
        </div>
        {(tab === "gallery" || tab === "timeline") && <SizeSlider kind="pictures" />}
        {tab === "gallery" && (
          <button
            type="button"
            className={showNames ? "primary" : ""}
            aria-pressed={showNames}
            onClick={() => setShowNames((current) => !current)}
          >
            {t("viewer-names")}
          </button>
        )}
        <div className="row">
          <button
            type="button"
            className={selecting ? "primary" : ""}
            onClick={() => {
              setSelecting((current) => !current);
              setSelected([]);
              setMenu(null);
            }}
          >
            {t(selecting ? "cancel" : "collection-select")}
          </button>
          <button
            type="button"
            className={settingsOpen ? "primary" : ""}
            onClick={() => setSettingsOpen((current) => !current)}
          >
            {t(kind === "album" ? "album-settings" : "event-settings")}
          </button>
        </div>
      </div>

      {selecting && (
        <div className="collection-actions">
          <span className="muted">{t("collection-selected", { count: selected.length })}</span>
          <button
            type="button"
            disabled={busy || selected.length !== 1}
            onClick={() => {
              const pictureId = selected[0];
              if (!pictureId) return;
              void run(() => finish(() => onCover(pictureId)));
            }}
          >
            {t("collection-cover")}
          </button>
          <button
            type="button"
            disabled={busy || removable.length === 0}
            onClick={() => void run(() => finish(() => onRemove(removable)))}
          >
            {t(kind === "album" ? "album-remove-picture" : "collection-remove-event")}
          </button>
          <button
            type="button"
            className="danger"
            disabled={busy || selected.length === 0}
            onClick={() =>
              void run(async () =>
                setPreview(await api.previewDelete({ kind: "pictures", ids: selected })),
              )
            }
          >
            {t("collection-delete")}
          </button>
          <button
            type="button"
            disabled={busy || selected.length === 0 || events.length === 0}
            onClick={() => setMenu(menu === "move" ? null : "move")}
          >
            {t("collection-move")}
          </button>
          <button
            type="button"
            disabled={busy || selected.length === 0}
            onClick={() => setMenu(menu === "add" ? null : "add")}
          >
            {t("collection-add")}
          </button>
        </div>
      )}

      {menu === "move" && (
        <div className="row">
          <select
            value={targetEvent}
            onChange={(event) => setTargetEvent(event.target.value)}
            aria-label={t("collection-move")}
          >
            <option value="">{t("collection-move-choose")}</option>
            {events.map((event) => (
              <option key={event.id} value={event.id}>
                {event.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="primary"
            disabled={busy || targetEvent.length === 0}
            onClick={() =>
              void run(() => finish(() => api.movePicturesToEvent(selected, targetEvent)))
            }
          >
            {t("collection-move")}
          </button>
        </div>
      )}

      {menu === "add" && (
        <div className="row">
          <select
            value={targetAlbum}
            onChange={(event) => setTargetAlbum(event.target.value)}
            aria-label={t("collection-add")}
          >
            <option value="">{t("collection-add-choose")}</option>
            {albums
              .filter((album) => album.id !== albumId)
              .map((album) => (
                <option key={album.id} value={album.id}>
                  {album.name}
                </option>
              ))}
          </select>
          <button
            type="button"
            disabled={busy || targetAlbum.length === 0}
            onClick={() =>
              void run(() =>
                finish(async () => {
                  await api.addAlbumPictures(targetAlbum, selected);
                }),
              )
            }
          >
            {t("collection-add")}
          </button>
          <input
            value={newAlbum}
            placeholder={t("collection-new-album")}
            aria-label={t("collection-new-album")}
            onChange={(event) => setNewAlbum(event.target.value)}
          />
          <button
            type="button"
            disabled={busy || newAlbum.trim().length === 0}
            onClick={() =>
              void run(() =>
                finish(async () => {
                  const created = await api.createAlbum(newAlbum.trim());
                  await api.addAlbumPictures(created.id, selected);
                  setNewAlbum("");
                }),
              )
            }
          >
            {t("album-create")}
          </button>
        </div>
      )}

      <ErrorText error={error} />

      <div className="collection-body">
        <div className={tab === "map" ? "collection-main map" : "collection-main"}>
          {tab === "gallery" && (
            <div className="recent-grid sized" style={thumbStyle(pictures)}>
              {hits.map((hit, index) => (
                <div key={hit.id} className="tile-wrap">
                  <button
                    type="button"
                    className={chosen.has(hit.id) ? "tile selected" : "tile"}
                    onClick={() => (selecting ? toggle(hit.id) : setOpen(index))}
                  >
                    {hit.hasThumbnail ? (
                      <PictureHover
                        pictureId={hit.id}
                        thumbnailsDir={thumbnailsDir}
                        x={0}
                        y={0}
                        width={0}
                        height={0}
                        mark={false}
                        names={pictureNames(hit, names, showNames)}
                      >
                        <Thumbnail picture={hit} thumbnailsDir={thumbnailsDir} />
                      </PictureHover>
                    ) : (
                      <Thumbnail picture={hit} thumbnailsDir={thumbnailsDir} />
                    )}
                  </button>
                  {selecting && (
                    <span className={chosen.has(hit.id) ? "tile-mark on" : "tile-mark"} />
                  )}
                </div>
              ))}
            </div>
          )}
          {tab === "timeline" && (
            <TimelineView
              hits={hits}
              thumbnailsDir={thumbnailsDir}
              names={names}
              onOpen={(id) => setOpen(hits.findIndex((hit) => hit.id === id))}
              onRange={() => undefined}
            />
          )}
          {tab === "map" && (
            <MapView
              personId={null}
              libraryPath={libraryPath}
              mapStyle={mapStyle}
              onMapStyle={onMapStyle}
              stripHeight={stripHeight}
              onStripHeight={onStripHeight}
              registerVersionDrop={registerVersionDrop}
              onOpenPerson={onOpenPerson}
              albumId={albumId}
              eventId={eventId}
            />
          )}
          {tab === "people" && (
            <CollectionPeople
              hits={hits}
              names={names}
              eventId={eventId}
              albumId={albumId}
              thumbnailsDir={thumbnailsDir}
              showNames={showNames}
              onOpenPerson={onOpenPerson}
              onOpenPicture={(id) => setOpen(hits.findIndex((hit) => hit.id === id))}
            />
          )}
        </div>
        {settingsOpen && settings(() => setSettingsOpen(false))}
      </div>

      {open !== null && hits[open] && (
        <Viewer
          pictures={hits}
          startIndex={open}
          thumbnailsDir={thumbnailsDir}
          libraryPath={libraryPath}
          registerVersionDrop={registerVersionDrop}
          onOpenPerson={onOpenPerson}
          onClose={() => setOpen(null)}
        />
      )}
      {preview && (
        <ConfirmDialog
          title={t("delete-title")}
          confirmLabel={t("delete-confirm")}
          busy={busy}
          onCancel={() => setPreview(null)}
          onConfirm={() =>
            void run(() =>
              finish(async () => {
                await api.deleteLibraryItems({ kind: "pictures", ids: selected });
                setPreview(null);
              }),
            )
          }
          body={
            <>
              <p>{t("delete-pictures", { count: preview.pictures })}</p>
              {preview.otherAlbums.length > 0 && (
                <p>{t("delete-other-albums", { names: preview.otherAlbums.join(", ") })}</p>
              )}
            </>
          }
        />
      )}
    </div>
  );
}

function Cover({
  picture,
  thumbnailsDir,
}: {
  picture: PictureThumb | null;
  thumbnailsDir: string;
}) {
  if (!picture) return <div className="collection-cover" />;
  return (
    <div className="collection-cover">
      <Thumbnail picture={picture} thumbnailsDir={thumbnailsDir} />
    </div>
  );
}

function pictureNames(hit: SearchHit, names: Record<string, string>, show: boolean): string[] {
  if (!show) return [];
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const id of hit.people) {
    if (seen.has(id)) continue;
    seen.add(id);
    const name = names[id];
    if (name) labels.push(name);
  }
  return labels;
}

function CollectionPeople({
  hits,
  names,
  eventId,
  albumId,
  thumbnailsDir,
  showNames,
  onOpenPerson,
  onOpenPicture,
}: {
  hits: SearchHit[];
  names: Record<string, string>;
  eventId: string | null;
  albumId: string | null;
  thumbnailsDir: string;
  showNames: boolean;
  onOpenPerson: (id: string) => void;
  onOpenPicture: (id: string) => void;
}) {
  const t = useT();
  const { refresh, libraryVersion } = useImport();
  const { people, thumbnailsDir: peopleDir } = usePeople();
  const { pictures } = usePreviewSizes();
  const tagged = peopleIn(hits, names);
  const [untagged, setUntagged] = useState<FaceView[] | null>(null);
  const [reload, setReload] = useState(0);
  const [focus, setFocus] = useState<string | null>(null);
  const [marks, setMarks] = useState<{
    personId: string;
    boxes: Record<string, FaceBox>;
  } | null>(null);

  useEffect(() => {
    let live = true;
    api.untaggedFaces(eventId, albumId).then(
      (rows) => {
        if (live) setUntagged(rows);
      },
      (error: unknown) => console.error("[faces]", error),
    );
    return () => {
      live = false;
    };
  }, [eventId, albumId, libraryVersion, reload]);

  useEffect(() => {
    if (!focus) return;
    const personId = focus;
    let live = true;
    api.personPictures(personId).then(
      (view) => {
        if (!live) return;
        setMarks({
          personId,
          boxes: Object.fromEntries(view.items.map((face) => [face.pictureId, face])),
        });
      },
      (error: unknown) => console.error("[faces]", error),
    );
    return () => {
      live = false;
    };
  }, [focus]);

  if (untagged === null && tagged.length === 0) {
    return <p className="muted">{t("loading")}</p>;
  }
  if (untagged !== null && tagged.length === 0 && untagged.length === 0) {
    return <p className="muted">{t("collection-people-empty")}</p>;
  }
  const dir = peopleDir || thumbnailsDir;
  const focused = focus ? tagged.find((person) => person.id === focus) : undefined;
  if (focused) {
    const shots = hits.filter((hit) => hit.people.includes(focused.id));
    return (
      <div>
        <div className="row">
          <BackButton onClick={() => setFocus(null)} />
          <PersonName
            person={people.find((item) => item.id === focused.id) ?? { displayName: focused.name }}
          />
        </div>
        <div className="recent-grid sized" style={thumbStyle(pictures)}>
          {shots.map((hit) => {
            const face = marks?.personId === focused.id ? marks.boxes[hit.id] : undefined;
            return (
              <button
                key={hit.id}
                type="button"
                className="tile"
                onClick={() => onOpenPicture(hit.id)}
              >
                {hit.hasThumbnail ? (
                  <PictureHover
                    pictureId={hit.id}
                    thumbnailsDir={thumbnailsDir}
                    x={face?.x ?? 0}
                    y={face?.y ?? 0}
                    width={face?.width ?? 0}
                    height={face?.height ?? 0}
                    mark={face != null}
                    names={pictureNames(hit, names, showNames)}
                  >
                    <Thumbnail picture={hit} thumbnailsDir={thumbnailsDir} />
                  </PictureHover>
                ) : (
                  <Thumbnail picture={hit} thumbnailsDir={thumbnailsDir} />
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }
  return (
    <div>
      <div className="people-tagged">
        {tagged.map((person) => {
          const summary = people.find((item) => item.id === person.id);
          return (
            <div key={person.id} className="people-tagged-card">
              <button type="button" onClick={() => setFocus(person.id)}>
                {summary?.avatar && dir ? (
                  <FaceCrop
                    pictureId={summary.avatar.pictureId}
                    thumbnailsDir={dir}
                    x={summary.avatar.x}
                    y={summary.avatar.y}
                    width={summary.avatar.width}
                    height={summary.avatar.height}
                    alt=""
                  />
                ) : (
                  <span className="face-crop" />
                )}
              </button>
              <button type="button" className="review-name" onClick={() => onOpenPerson(person.id)}>
                <PersonName person={summary ?? { displayName: person.name }} />
              </button>
              <button type="button" className="muted" onClick={() => setFocus(person.id)}>
                {t("collection-person-tags", { count: person.count })}
              </button>
            </div>
          );
        })}
      </div>
      {untagged !== null && untagged.length > 0 && (
        <section className="untagged-section">
          <h4>{t("viewer-people-untagged")}</h4>
          <UntaggedFaces
            faces={untagged}
            people={people}
            thumbnailsDir={dir}
            onOpen={onOpenPerson}
            onChanged={() => {
              setReload((current) => current + 1);
              refresh();
            }}
          />
        </section>
      )}
    </div>
  );
}

function peopleIn(
  hits: SearchHit[],
  names: Record<string, string>,
): { id: string; name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const hit of hits) {
    const seen = new Set<string>();
    for (const id of hit.people) {
      if (seen.has(id)) continue;
      seen.add(id);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return [...counts]
    .map(([id, count]) => ({ id, name: names[id] ?? id, count }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function eventCover(pictures: PictureThumb[], chosen: string | null): PictureThumb | null {
  if (pictures.length === 0) return null;
  return pictures.find((picture) => picture.id === chosen) ?? pictures[pictures.length - 1] ?? null;
}
