import { useEffect, useState } from "react";

import {
  api,
  type CollectionTab,
  type DeletePreview,
  type GalleryEvent,
  type MapStyle,
  type SearchHit,
} from "../api";
import { formatPartialDate } from "../dates";
import { useLanguage, useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { cardStyle, SizeSlider, usePreviewSizes } from "../previewSize";
import { useAction } from "../useAction";
import { CollectionView, eventCover } from "./CollectionView";
import { ConfirmDialog } from "./ConfirmDialog";
import { ErrorText } from "./ErrorText";
import { EventEditPanel, type EventPanelMode } from "./EventEditPanel";
import { Thumbnail } from "./Thumbnail";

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

export function EventsSection(props: Props) {
  const t = useT();
  const language = useLanguage();
  const { cards } = usePreviewSizes();
  const { libraryVersion } = useImport();
  const [events, setEvents] = useState<GalleryEvent[] | null>(null);
  const [dir, setDir] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const { run, error } = useAction();

  useEffect(() => {
    let cancelled = false;
    void run(async () => {
      const gallery = await api.getGallery();
      if (cancelled) return;
      setDir(gallery.thumbnailsDir);
      setEvents(gallery.events);
    });
    return () => {
      cancelled = true;
    };
  }, [libraryVersion, run]);

  if (error) return <ErrorText error={error} />;
  if (!events) return <p className="muted">{t("loading")}</p>;

  const selected = events.find((event) => event.id === openId) ?? null;
  if (selected) {
    return (
      <EventPage
        {...props}
        event={selected}
        events={events}
        thumbnailsDir={dir}
        onBack={() => setOpenId(null)}
      />
    );
  }
  const named = events.filter((event) => (event.label ?? "").trim().length > 0);
  if (named.length === 0) return <p className="muted">{t("event-empty")}</p>;

  return (
    <div className="collection-page">
      <div className="page-tools">
        <SizeSlider kind="cards" />
      </div>
      <div className="event-years">
        {groupEvents(named).map((group) => (
          <section key={group.key}>
            <h3>{group.key === "undated" ? t("date-undated") : group.key}</h3>
            <div className="card-grid" style={cardStyle(cards)}>
              {group.events.map((event) => {
                const cover = eventCover(event.pictures, event.coverPictureId);
                return (
                  <button
                    key={event.id}
                    type="button"
                    className="preview-card"
                    onClick={() => setOpenId(event.id)}
                  >
                    <span className="preview-frame">
                      {cover && <Thumbnail picture={cover} thumbnailsDir={dir} />}
                    </span>
                    <span>{eventTitle(event, language, t)}</span>
                    <span className="muted">
                      {t("picture-count", { count: event.pictures.length })}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function EventPage({
  event,
  events,
  thumbnailsDir,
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
}: Props & {
  event: GalleryEvent;
  events: GalleryEvent[];
  thumbnailsDir: string;
  onBack: () => void;
}) {
  const t = useT();
  const language = useLanguage();
  const { libraryVersion, refresh } = useImport();
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [dir, setDir] = useState(thumbnailsDir);
  const [names, setNames] = useState<Record<string, string>>({});
  const [albums, setAlbums] = useState<Awaited<ReturnType<typeof api.listAlbums>>>([]);
  const [mode, setMode] = useState<EventPanelMode>("event");
  const [preview, setPreview] = useState<DeletePreview | null>(null);
  const { run, error, busy } = useAction();

  useEffect(() => {
    let cancelled = false;
    void run(async () => {
      const [found, people, listed] = await Promise.all([
        api.searchPictures({ people: [], matchAllPeople: false, eventId: event.id }),
        api.listPeople(),
        api.listAlbums(),
      ]);
      if (cancelled) return;
      setHits(found.hits);
      setDir(found.thumbnailsDir);
      setNames(Object.fromEntries(people.items.map((person) => [person.id, person.displayName])));
      setAlbums(listed);
    });
    return () => {
      cancelled = true;
    };
  }, [run, event.id, libraryVersion]);

  const dates = eventDates(event, language, t);
  return (
    <div className="collection-page open">
      {error && <ErrorText error={error} />}
      <CollectionView
        kind="event"
        title={eventTitle(event, language, t)}
        description={event.description}
        dates={dates}
        cover={eventCover(event.pictures, event.coverPictureId)}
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
        events={events
          .filter((item) => item.id !== event.id)
          .map((item) => ({ id: item.id, title: eventTitle(item, language, t) }))}
        albumId={null}
        eventId={event.id}
        removableIds={null}
        initialTab={collectionTab}
        onCover={async (pictureId) => {
          await api.setEventCover(event.id, pictureId);
        }}
        onRemove={async (ids) => {
          await api.releasePictures(ids);
        }}
        settings={(close) => (
          <EventEditPanel
            event={event}
            mode={mode}
            onModeChange={setMode}
            onClose={close}
            extra={
              <>
                {event.coverPictureId && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await api.setEventCover(event.id, null);
                        refresh();
                      })
                    }
                  >
                    {t("collection-cover-latest")}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () =>
                      setPreview(await api.previewDelete({ kind: "event", id: event.id })),
                    )
                  }
                >
                  {t("event-delete")}
                </button>
              </>
            }
          />
        )}
      />
      {preview && (
        <ConfirmDialog
          title={t("delete-title")}
          confirmLabel={t("delete-confirm")}
          busy={busy}
          onCancel={() => setPreview(null)}
          onConfirm={() =>
            void run(async () => {
              await api.deleteLibraryItems({ kind: "event", id: event.id });
              setPreview(null);
              refresh();
              onBack();
            })
          }
          body={<p>{t("delete-pictures", { count: preview.pictures })}</p>}
        />
      )}
    </div>
  );
}

function groupEvents(events: GalleryEvent[]): { key: string; events: GalleryEvent[] }[] {
  const groups: { key: string; events: GalleryEvent[] }[] = [];
  for (const event of events) {
    const key = yearKey(event);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.events.push(event);
    else groups.push({ key, events: [event] });
  }
  const undated = groups.findIndex((group) => group.key === "undated");
  if (undated > 0) {
    const [group] = groups.splice(undated, 1);
    if (group) groups.unshift(group);
  }
  return groups;
}

function yearKey(event: GalleryEvent): string {
  const date = event.date;
  if (!date) return "undated";
  if (date.precision === "decade") return `${date.decade}s`;
  return String(date.year);
}

function eventTitle(
  event: GalleryEvent,
  language: ReturnType<typeof useLanguage>,
  t: ReturnType<typeof useT>,
): string {
  const date = event.date ? formatPartialDate(event.date, language, t) : "";
  if (event.label && date) return `${date} ${event.label}`;
  if (event.label) return event.label;
  return date || t("date-undated");
}

function eventDates(
  event: GalleryEvent,
  language: ReturnType<typeof useLanguage>,
  t: ReturnType<typeof useT>,
): string | null {
  if (!event.date && !event.end) return null;
  const start = event.date ? formatPartialDate(event.date, language, t) : "";
  const end = event.end ? formatPartialDate(event.end, language, t) : "";
  if (start && end && start !== end) return `${start} – ${end}`;
  return start || end || null;
}
