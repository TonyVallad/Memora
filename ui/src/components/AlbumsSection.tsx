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
  type CollectionTab,
  type SearchHit,
} from "../api";
import { formatPartialDate } from "../dates";
import { useLanguage, useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { cardStyle, SizeSlider, usePreviewSizes } from "../previewSize";
import { useAction } from "../useAction";
import { CollectionView } from "./CollectionView";
import { ConfirmDialog } from "./ConfirmDialog";
import { ErrorText } from "./ErrorText";
import { Thumbnail } from "./Thumbnail";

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
  collectionTab: CollectionTab;
}

export function AlbumsSection(props: Props) {
  const t = useT();
  const { cards } = usePreviewSizes();
  const { libraryVersion, refresh } = useImport();
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [dir, setDir] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [name, setName] = useState("");
  const { run, error, busy } = useAction();

  useEffect(() => {
    let cancelled = false;
    void run(async () => {
      const [listed, gallery] = await Promise.all([api.listAlbums(), api.getGallery()]);
      if (cancelled) return;
      setAlbums(listed);
      setDir(gallery.thumbnailsDir);
    });
    return () => {
      cancelled = true;
    };
  }, [run, libraryVersion]);

  if (selected) {
    return <AlbumPage albumId={selected} onBack={() => setSelected(null)} {...props} />;
  }

  return (
    <div className="collection-page">
      <div className="page-tools">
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
        <SizeSlider kind="cards" />
      </div>
      <ErrorText error={error} />
      {albums.length === 0 ? (
        <p className="muted">{t("album-empty")}</p>
      ) : (
        <div className="card-grid" style={cardStyle(cards)}>
          {albums.map((album) => (
            <button
              key={album.id}
              type="button"
              className="preview-card"
              onClick={() => setSelected(album.id)}
            >
              <span className="preview-frame">
                {album.cover && <Thumbnail picture={album.cover} thumbnailsDir={dir} />}
              </span>
              <span>{album.name}</span>
              <span className="muted">{t("picture-count", { count: album.pictureCount })}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function AlbumPage({
  albumId,
  onBack,
  profileId,
  libraryPath,
  mapStyle,
  onMapStyle,
  stripHeight,
  onStripHeight,
  registerVersionDrop,
  onOpenPerson,
  collectionTab,
}: Props & { albumId: string; onBack: () => void }) {
  const t = useT();
  const language = useLanguage();
  const { refresh, libraryVersion } = useImport();
  const [album, setAlbum] = useState<AlbumDetails | null>(null);
  const [events, setEvents] = useState<GalleryEvent[]>([]);
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [dir, setDir] = useState("");
  const [names, setNames] = useState<Record<string, string>>({});
  const { run, error } = useAction();

  useEffect(() => {
    let cancelled = false;
    void run(async () => {
      const [loaded, gallery, found, people, listed] = await Promise.all([
        api.getAlbum(albumId),
        api.getGallery(),
        api.searchPictures({ people: [], matchAllPeople: false, albumId }),
        api.listPeople(),
        api.listAlbums(),
      ]);
      if (cancelled) return;
      setAlbum(loaded);
      setEvents(gallery.events);
      setHits(found.hits);
      setDir(found.thumbnailsDir);
      setNames(Object.fromEntries(people.items.map((person) => [person.id, person.displayName])));
      setAlbums(listed);
    });
    return () => {
      cancelled = true;
    };
  }, [run, albumId, libraryVersion]);

  if (error && !album) return <ErrorText error={error} />;
  if (!album) return <p className="muted">{t("loading")}</p>;

  const linked = events.find((event) => event.id === album.eventId) ?? null;
  const dates = linked?.date ? formatPartialDate(linked.date, language, t) : null;

  return (
    <div className="collection-page open">
      <CollectionView
        kind="album"
        title={album.name}
        description={album.description}
        dates={dates}
        cover={album.cover}
        thumbnailsDir={dir}
        hits={hits}
        names={names}
        profileId={profileId}
        libraryPath={libraryPath}
        mapStyle={mapStyle}
        onMapStyle={onMapStyle}
        stripHeight={stripHeight}
        onStripHeight={onStripHeight}
        registerVersionDrop={registerVersionDrop}
        onOpenPerson={onOpenPerson}
        onBack={onBack}
        albums={albums}
        events={events.map((event) => ({
          id: event.id,
          title: event.label ?? event.id,
        }))}
        albumId={album.id}
        eventId={null}
        removableIds={album.pictures}
        initialTab={collectionTab}
        onCover={async (pictureId) => {
          setAlbum(await api.setAlbumCover(album.id, pictureId));
        }}
        onRemove={async (ids) => {
          setAlbum(await api.removeAlbumPictures(album.id, ids));
        }}
        settings={(close) => (
          <AlbumSettings
            album={album}
            events={events}
            onChanged={setAlbum}
            onDeleted={() => {
              refresh();
              onBack();
            }}
            onClose={close}
          />
        )}
      />
    </div>
  );
}

function AlbumSettings({
  album,
  events,
  onChanged,
  onDeleted,
  onClose,
}: {
  album: AlbumDetails;
  events: GalleryEvent[];
  onChanged: (album: AlbumDetails) => void;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const { refresh } = useImport();
  const [name, setName] = useState(album.name);
  const [description, setDescription] = useState(album.description ?? "");
  const [preview, setPreview] = useState<DeletePreview | null>(null);
  const { run, error, busy } = useAction();

  const save = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    void run(async () => {
      let next = album;
      if (trimmed !== album.name) next = await api.renameAlbum(album.id, trimmed);
      if ((next.description ?? "") !== description.trim()) {
        next = await api.setAlbumDescription(album.id, description.trim() || null);
      }
      onChanged(next);
      refresh();
    });
  };

  const toggleEvent = (eventId: string) => {
    const next = album.events.includes(eventId)
      ? album.events.filter((id) => id !== eventId)
      : [...album.events, eventId];
    void run(async () => {
      onChanged(await api.setAlbumEvents(album.id, next));
      refresh();
    });
  };

  return (
    <aside className="side-panel">
      <div className="side-panel-header">
        <h3>{t("album-settings")}</h3>
        <button type="button" onClick={onClose}>
          {t("details-close")}
        </button>
      </div>
      <form
        className="editor"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <label className="field">
          <span>{t("album-name")}</span>
          <input value={name} onChange={(event) => setName(event.target.value)} disabled={busy} />
        </label>
        <label className="field">
          <span>{t("collection-description")}</span>
          <textarea
            value={description}
            maxLength={2000}
            rows={3}
            onChange={(event) => setDescription(event.target.value)}
            disabled={busy}
          />
        </label>
        <button type="submit" className="primary" disabled={busy || name.trim().length === 0}>
          {t("settings-save")}
        </button>
      </form>
      <label className="field">
        <span>{t("album-link")}</span>
        <select
          value={album.eventId ?? ""}
          disabled={busy}
          onChange={(event) => {
            const eventId = event.target.value || null;
            void run(async () => {
              onChanged(await api.setAlbumLink(album.id, eventId));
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
      {album.coverPictureId && (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              onChanged(await api.setAlbumCover(album.id, null));
              refresh();
            })
          }
        >
          {t("collection-cover-latest")}
        </button>
      )}
      <AlbumPlace album={album} onChanged={onChanged} />
      <button
        type="button"
        disabled={busy}
        onClick={() =>
          void run(async () => setPreview(await api.previewDelete({ kind: "album", id: album.id })))
        }
      >
        {t("album-delete")}
      </button>
      <ErrorText error={error} />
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
              onDeleted();
            })
          }
          body={
            <>
              <p>{t("delete-pictures", { count: preview.pictures })}</p>
              {preview.otherAlbums.length > 0 && (
                <p>{t("delete-other-albums", { names: preview.otherAlbums.join(", ") })}</p>
              )}
              {preview.removedAlbums.length > 0 && (
                <p>{t("delete-removed-albums", { names: preview.removedAlbums.join(", ") })}</p>
              )}
            </>
          }
        />
      )}
    </aside>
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
