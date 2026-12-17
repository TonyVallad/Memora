import { useEffect, useState } from "react";

import {
  api,
  type AlbumDetails,
  type AlbumSummary,
  type DeletePreview,
  type GalleryEvent,
  type LocationPrecision,
  type MapStyle,
  type PlaceHit,
  type SearchHit,
  type ViewMode,
} from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { useAction } from "../useAction";
import { ConfirmDialog } from "./ConfirmDialog";
import { ErrorText } from "./ErrorText";
import { MapView } from "./MapSection";
import { Thumbnail } from "./Thumbnail";
import { TimelineView } from "./TimelineView";
import { Viewer } from "./Viewer";
import { rememberView, ViewModeBar } from "./ViewModeBar";

const PRECISIONS: LocationPrecision[] = ["exact", "city", "region", "country"];

interface Props {
  profileId: string;
  libraryPath: string;
  mapStyle: MapStyle;
  onMapStyle: (style: MapStyle) => void;
  stripHeight: number;
  onStripHeight: (height: number, commit: boolean) => void;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenPerson: (id: string) => void;
  initialMode: ViewMode;
}

export function AlbumsSection(props: Props) {
  const t = useT();
  const { libraryVersion, refresh } = useImport();
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [name, setName] = useState("");
  const { run, error, busy } = useAction();

  useEffect(() => {
    void run(async () => setAlbums(await api.listAlbums()));
  }, [run, libraryVersion]);

  return (
    <div className="albums">
      <form
        className="row"
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = name.trim();
          if (!trimmed) return;
          void run(async () => {
            const created = await api.createAlbum(trimmed);
            setName("");
            setSelected(created.id);
            refresh();
          });
        }}
      >
        <input
          value={name}
          placeholder={t("album-name")}
          aria-label={t("album-name")}
          onChange={(event) => setName(event.target.value)}
        />
        <button className="primary" disabled={busy || name.trim().length === 0}>
          {t("album-create")}
        </button>
      </form>
      <ErrorText error={error} />
      {albums.length === 0 ? (
        <p className="muted">{t("album-empty")}</p>
      ) : (
        <ul className="album-list">
          {albums.map((album) => (
            <li key={album.id}>
              <button
                type="button"
                className={album.id === selected ? "primary" : ""}
                onClick={() => setSelected(album.id)}
              >
                {album.name}
                <span className="muted"> {t("picture-count", { count: album.pictureCount })}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected && (
        <AlbumEditor
          key={selected}
          albumId={selected}
          onDeleted={() => setSelected(null)}
          {...props}
        />
      )}
    </div>
  );
}

function AlbumEditor({
  albumId,
  onDeleted,
  profileId,
  libraryPath,
  mapStyle,
  onMapStyle,
  stripHeight,
  onStripHeight,
  registerVersionDrop,
  onOpenPerson,
  initialMode,
}: Props & { albumId: string; onDeleted: () => void }) {
  const t = useT();
  const { refresh, libraryVersion } = useImport();
  const [album, setAlbum] = useState<AlbumDetails | null>(null);
  const [events, setEvents] = useState<GalleryEvent[]>([]);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [dir, setDir] = useState("");
  const [names, setNames] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<ViewMode>(initialMode);
  const [name, setName] = useState("");
  const [preview, setPreview] = useState<DeletePreview | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const { run, error, busy } = useAction();

  useEffect(() => {
    void run(async () => {
      const [loaded, gallery, found, people] = await Promise.all([
        api.getAlbum(albumId),
        api.getGallery(),
        api.searchPictures({ people: [], matchAllPeople: false, albumId }),
        api.listPeople(),
      ]);
      setAlbum(loaded);
      setName(loaded.name);
      setEvents(gallery.events);
      setHits(found.hits);
      setDir(found.thumbnailsDir);
      setNames(Object.fromEntries(people.items.map((person) => [person.id, person.displayName])));
    });
  }, [run, albumId, libraryVersion]);

  if (!album) return <ErrorText error={error} />;

  const saveName = () => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === album.name) return;
    void run(async () => {
      setAlbum(await api.renameAlbum(album.id, trimmed));
      refresh();
    });
  };

  const toggleEvent = (eventId: string) => {
    const next = album.events.includes(eventId)
      ? album.events.filter((id) => id !== eventId)
      : [...album.events, eventId];
    void run(async () => {
      setAlbum(await api.setAlbumEvents(album.id, next));
      refresh();
    });
  };

  const removePicture = (pictureId: string) => {
    void run(async () => {
      setAlbum(
        await api.setAlbumPictures(
          album.id,
          album.pictures.filter((id) => id !== pictureId),
        ),
      );
      refresh();
    });
  };

  return (
    <div className="album-editor">
      <div className="row">
        <input value={name} onChange={(event) => setName(event.target.value)} />
        <button type="button" onClick={saveName} disabled={busy}>
          {t("album-rename")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () =>
              setPreview(await api.previewDelete({ kind: "album", id: album.id })),
            )
          }
        >
          {t("album-delete")}
        </button>
      </div>
      <label className="field">
        <span>{t("album-link")}</span>
        <select
          value={album.eventId ?? ""}
          disabled={busy}
          onChange={(event) => {
            const eventId = event.target.value || null;
            void run(async () => {
              setAlbum(await api.setAlbumLink(album.id, eventId));
              refresh();
            });
          }}
        >
          <option value="">{t("album-link-none")}</option>
          {events.map((event) => (
            <option key={event.id} value={event.id}>
              {event.label ?? event.id}
            </option>
          ))}
        </select>
      </label>
      <p className="muted hint">{t("album-link-hint")}</p>
      <fieldset>
        <legend>{t("album-events")}</legend>
        {events.map((event) => (
          <label key={event.id} className="check">
            <input
              type="checkbox"
              checked={album.events.includes(event.id)}
              disabled={busy}
              onChange={() => toggleEvent(event.id)}
            />
            {event.label ?? event.id}
          </label>
        ))}
      </fieldset>
      <AlbumPlace album={album} onChanged={setAlbum} />
      <ErrorText error={error} />
      <ViewModeBar
        mode={mode}
        onChange={(next) => {
          setMode(next);
          rememberView(profileId, "album", next);
        }}
      />
      {mode === "grid" && (
        <div className="recent-grid">
          {hits.map((hit, index) => (
            <div key={hit.id} className="tile-wrap">
              <button type="button" className="tile" onClick={() => setOpen(index)}>
                <Thumbnail picture={hit} thumbnailsDir={dir} />
              </button>
              {album.pictures.includes(hit.id) && (
                <button type="button" className="small" onClick={() => removePicture(hit.id)}>
                  {t("album-remove-picture")}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {mode === "timeline" && (
        <TimelineView
          hits={hits}
          thumbnailsDir={dir}
          names={names}
          onOpen={(id) => setOpen(hits.findIndex((hit) => hit.id === id))}
          onRange={() => undefined}
        />
      )}
      {mode === "map" && (
        <MapView
          personId={null}
          libraryPath={libraryPath}
          mapStyle={mapStyle}
          onMapStyle={onMapStyle}
          stripHeight={stripHeight}
          onStripHeight={onStripHeight}
          registerVersionDrop={registerVersionDrop}
          onOpenPerson={onOpenPerson}
          albumId={album.id}
        />
      )}
      {open !== null && hits[open] && (
        <Viewer
          pictures={hits}
          startIndex={open}
          thumbnailsDir={dir}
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
            void run(async () => {
              await api.deleteLibraryItems({ kind: "album", id: album.id });
              setPreview(null);
              refresh();
              onDeleted();
            })
          }
          body={<DeleteText preview={preview} />}
        />
      )}
    </div>
  );
}

function AlbumPlace({
  album,
  onChanged,
}: {
  album: AlbumDetails;
  onChanged: (album: AlbumDetails) => void;
}) {
  const t = useT();
  const { refresh } = useImport();
  const [precision, setPrecision] = useState<LocationPrecision>(album.precision ?? "city");
  const [search, setSearch] = useState("");
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const { run, error, busy } = useAction();

  useEffect(() => {
    const query = search.trim();
    if (query.length < 2) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void api.searchPlaces(query).then(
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
  }, [search]);

  const shown = search.trim().length < 2 ? [] : hits;
  const current = [album.place.location, album.place.city, album.place.region, album.place.country]
    .filter((part): part is string => part != null && part.length > 0)
    .join(", ");

  return (
    <div className="editor">
      <label className="field">
        <span>{t("album-location")}</span>
        <select
          value={precision}
          disabled={busy}
          onChange={(event) => setPrecision(event.target.value as LocationPrecision)}
        >
          {PRECISIONS.map((item) => (
            <option key={item} value={item}>
              {t(`map-precision-${item}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="field map-search">
        <span>{t("map-search")}</span>
        <input value={search} disabled={busy} onChange={(event) => setSearch(event.target.value)} />
        {shown.length > 0 && (
          <ul className="map-places">
            {shown.map((hit) => (
              <li key={`${hit.name}-${hit.latitude}`}>
                <button
                  type="button"
                  onClick={() =>
                    void run(async () => {
                      onChanged(
                        await api.placeAlbum({
                          id: album.id,
                          latitude: hit.latitude,
                          longitude: hit.longitude,
                          precision,
                          fromSearch: true,
                        }),
                      );
                      setSearch("");
                      refresh();
                    })
                  }
                >
                  {[hit.name, hit.region, hit.country].filter((part) => part.length > 0).join(", ")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </label>
      {current && <p className="muted">{current}</p>}
      <p className="muted hint">{t("album-location-hint")}</p>
      <ErrorText error={error} />
      {album.latitude != null && (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              onChanged(await api.clearAlbumLocation(album.id));
              refresh();
            })
          }
        >
          {t("event-location-clear")}
        </button>
      )}
    </div>
  );
}

function DeleteText({ preview }: { preview: DeletePreview }) {
  const t = useT();
  return (
    <>
      <p>{t("delete-pictures", { count: preview.pictures })}</p>
      {preview.otherAlbums.length > 0 && (
        <p>{t("delete-other-albums", { names: preview.otherAlbums.join(", ") })}</p>
      )}
      {preview.removedAlbums.length > 0 && (
        <p>{t("delete-removed-albums", { names: preview.removedAlbums.join(", ") })}</p>
      )}
    </>
  );
}
