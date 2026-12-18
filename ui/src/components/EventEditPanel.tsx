import { useEffect, useState, type ReactNode } from "react";

import {
  api,
  type BulkEditSummary,
  type EventLocation,
  type GalleryEvent,
  type LocationPrecision,
  type PlaceHit,
  type PlaceName,
} from "../api";
import { fromDateDraft, toDateDraft } from "../dates";
import {
  bulkEditPatch,
  emptyBulkDraft,
  isEmptyPatch,
  type BulkDraft,
  type BulkField,
  type DraftError,
} from "../editing";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { useAction } from "../useAction";
import { DateInput } from "./DateInput";
import { ErrorText } from "./ErrorText";
import { MetadataFields, type MetadataFieldName } from "./MetadataFields";

export type EventPanelMode = "event" | "pictures";

interface Props {
  event: GalleryEvent;
  mode: EventPanelMode;
  onModeChange: (mode: EventPanelMode) => void;
  onClose: () => void;
  extra?: ReactNode;
}

export function EventEditPanel({ event, mode, onModeChange, onClose, extra }: Props) {
  const t = useT();
  return (
    <aside className="side-panel">
      <div className="side-panel-header">
        <h3>{t("event-edit-title")}</h3>
        <button onClick={onClose}>{t("details-close")}</button>
      </div>
      <div className="tabs">
        {(["event", "pictures"] as const).map((m) => (
          <button
            key={m}
            className={m === mode ? "tab active" : "tab"}
            onClick={() => onModeChange(m)}
          >
            {t(`event-edit-tab-${m}`)}
          </button>
        ))}
      </div>
      {mode === "event" ? (
        <>
          <EventForm key={event.id} event={event} onDone={onClose} />
          <EventEndForm key={`${event.id}-end`} event={event} />
          <EventLocationFields key={`${event.id}-location`} eventId={event.id} />
          <EventAssignment key={`${event.id}-people`} eventId={event.id} />
          {extra}
        </>
      ) : (
        <BulkForm key={event.id} event={event} />
      )}
    </aside>
  );
}

function EventForm({ event, onDone }: { event: GalleryEvent; onDone: () => void }) {
  const t = useT();
  const { refresh } = useImport();
  const [label, setLabel] = useState(event.label ?? "");
  const [description, setDescription] = useState(event.description ?? "");
  const [date, setDate] = useState(() => toDateDraft(event.date, null));
  const [invalid, setInvalid] = useState(false);
  const { run, error, busy } = useAction();

  const save = () => {
    const parsed = fromDateDraft(date);
    setInvalid(parsed === "invalid");
    if (parsed === "invalid") return;
    void run(async () => {
      await api.editEvent(event.id, { label: label.trim() || null, date: parsed.date });
      await api.setEventDescription(event.id, description.trim() || null);
      refresh();
      onDone();
    });
  };

  return (
    <form
      className="editor"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label className="field">
        <span>{t("event-edit-label")}</span>
        <input value={label} onChange={(e) => setLabel(e.target.value)} disabled={busy} />
      </label>
      <label className="field">
        <span>{t("collection-description")}</span>
        <textarea
          value={description}
          maxLength={2000}
          rows={3}
          onChange={(e) => setDescription(e.target.value)}
          disabled={busy}
        />
      </label>
      <div className="field">
        <span>{t("details-date")}</span>
        <DateInput value={date} onChange={setDate} disabled={busy} />
      </div>
      <p className="muted hint">{t("event-edit-hint")}</p>
      {invalid && <p className="error">{t("edit-error-invalidDate")}</p>}
      <ErrorText error={error} />
      <div className="row">
        <button type="submit" className="primary" disabled={busy}>
          {t("settings-save")}
        </button>
        <button type="button" onClick={onDone} disabled={busy}>
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}

const PRECISIONS: LocationPrecision[] = ["exact", "city", "region", "country"];

function EventLocationFields({ eventId }: { eventId: string }) {
  const t = useT();
  const { refresh } = useImport();
  const [location, setLocation] = useState<EventLocation | null>(null);
  const [precision, setPrecision] = useState<LocationPrecision>("city");
  const [search, setSearch] = useState("");
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const { run, error, busy } = useAction();

  useEffect(() => {
    let cancelled = false;
    void api.eventLocation(eventId).then(
      (found) => {
        if (cancelled) return;
        setLocation(found);
        if (found.precision) setPrecision(found.precision);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [eventId]);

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

  const shownHits = search.trim().length < 2 ? [] : hits;
  const current = location ? placeText(location.place) : "";

  const choose = (hit: PlaceHit) => {
    void run(async () => {
      const next = await api.placeEvent({
        id: eventId,
        latitude: hit.latitude,
        longitude: hit.longitude,
        precision,
        fromSearch: true,
      });
      setLocation(next);
      if (next.precision) setPrecision(next.precision);
      setSearch("");
      setHits([]);
      refresh();
    });
  };

  const clear = () => {
    void run(async () => {
      setLocation(await api.clearEventLocation(eventId));
      refresh();
    });
  };

  return (
    <div className="editor event-location">
      <label className="field">
        <span>{t("event-location")}</span>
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
        {shownHits.length > 0 && (
          <ul className="map-places">
            {shownHits.map((hit) => (
              <li key={`${hit.name}-${hit.latitude}-${hit.longitude}`}>
                <button type="button" onClick={() => choose(hit)}>
                  {[hit.name, hit.region, hit.country].filter((part) => part.length > 0).join(", ")}
                </button>
              </li>
            ))}
          </ul>
        )}
        {search.trim().length >= 2 && shownHits.length === 0 && (
          <p className="muted">{t("map-search-empty")}</p>
        )}
      </label>
      {current && (
        <p className="muted">
          {t("event-location-current")}: {current}
        </p>
      )}
      <p className="muted hint">{t("event-location-hint")}</p>
      <ErrorText error={error} />
      {location?.latitude != null && (
        <button type="button" onClick={clear} disabled={busy}>
          {t("event-location-clear")}
        </button>
      )}
    </div>
  );
}

function EventEndForm({ event }: { event: GalleryEvent }) {
  const t = useT();
  const { refresh } = useImport();
  const [date, setDate] = useState(() => toDateDraft(event.end, null));
  const [invalid, setInvalid] = useState(false);
  const { run, error, busy } = useAction();

  const save = () => {
    const parsed = fromDateDraft(date);
    setInvalid(parsed === "invalid");
    if (parsed === "invalid") return;
    void run(async () => {
      await api.setEventEnd(event.id, parsed.date);
      refresh();
    });
  };

  return (
    <div className="editor">
      <label className="field">
        <span>{t("event-end")}</span>
        <DateInput value={date} onChange={setDate} disabled={busy} />
      </label>
      <p className="muted hint">{t("event-end-hint")}</p>
      {invalid && <p className="error">{t("edit-error-invalidDate")}</p>}
      <ErrorText error={error} />
      <button type="button" onClick={save} disabled={busy}>
        {t("settings-save")}
      </button>
    </div>
  );
}

function EventAssignment({ eventId }: { eventId: string }) {
  const t = useT();
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [chosenPeople, setChosenPeople] = useState<string[]>([]);
  const [chosenGroups, setChosenGroups] = useState<string[]>([]);
  const { run, error, busy } = useAction();

  useEffect(() => {
    void run(async () => {
      const [known, listed, assigned] = await Promise.all([
        api.listPeople(),
        api.listGroups(),
        api.eventAssignments(eventId),
      ]);
      setPeople(known.items.map((person) => ({ id: person.id, name: person.displayName })));
      setGroups(listed.map((group) => ({ id: group.id, name: group.name })));
      setChosenPeople(assigned.people);
      setChosenGroups(assigned.groups);
    });
  }, [run, eventId]);

  const togglePerson = (id: string) => {
    const next = chosenPeople.includes(id)
      ? chosenPeople.filter((item) => item !== id)
      : [...chosenPeople, id];
    setChosenPeople(next);
    void run(async () => api.setEventPeople(eventId, next));
  };

  const toggleGroup = (id: string) => {
    const next = chosenGroups.includes(id)
      ? chosenGroups.filter((item) => item !== id)
      : [...chosenGroups, id];
    setChosenGroups(next);
    void run(async () => api.setEventGroups(eventId, next));
  };

  return (
    <div className="editor">
      <fieldset>
        <legend>{t("event-people")}</legend>
        {people.map((person) => (
          <label key={person.id} className="check">
            <input
              type="checkbox"
              checked={chosenPeople.includes(person.id)}
              disabled={busy}
              onChange={() => togglePerson(person.id)}
            />
            {person.name}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>{t("event-groups")}</legend>
        {groups.map((group) => (
          <label key={group.id} className="check">
            <input
              type="checkbox"
              checked={chosenGroups.includes(group.id)}
              disabled={busy}
              onChange={() => toggleGroup(group.id)}
            />
            {group.name}
          </label>
        ))}
      </fieldset>
      <p className="muted hint">{t("event-assign-hint")}</p>
      <ErrorText error={error} />
    </div>
  );
}

function placeText(place: PlaceName): string {
  return [place.location, place.city, place.region, place.country]
    .filter((part): part is string => part != null && part.length > 0)
    .join(", ");
}

const BULK_FIELDS: Record<MetadataFieldName, BulkField> = {
  date: "date",
  description: "description",
  keywords: "keywordsAdd",
  place: "place",
  gps: "gps",
};

function BulkForm({ event }: { event: GalleryEvent }) {
  const t = useT();
  const { refresh } = useImport();
  const [draft, setDraft] = useState<BulkDraft>(emptyBulkDraft);
  const [draftError, setDraftError] = useState<DraftError | null>(null);
  const [result, setResult] = useState<BulkEditSummary | null>(null);
  const { run, error, busy } = useAction();

  const toggle = (field: BulkField, value: boolean) =>
    setDraft((d) => ({ ...d, apply: { ...d.apply, [field]: value } }));

  const withCheckbox = (field: BulkField, content: ReactNode) => (
    <div className={draft.apply[field] ? "bulk-field" : "bulk-field off"}>
      <label className="bulk-toggle">
        <input
          type="checkbox"
          checked={draft.apply[field]}
          onChange={(e) => toggle(field, e.target.checked)}
          disabled={busy}
        />
        {t("bulk-apply")}
      </label>
      {content}
    </div>
  );

  const save = () => {
    const patch = bulkEditPatch(draft);
    if (typeof patch === "string") return setDraftError(patch);
    setDraftError(null);
    if (isEmptyPatch(patch)) return;
    void run(async () => {
      setResult(await api.editEventPictures(event.id, patch));
      refresh();
    });
  };

  return (
    <form
      className="editor"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <p className="muted hint">{t("bulk-edit-hint", { count: event.pictures.length })}</p>
      <MetadataFields
        draft={draft}
        onChange={(d) => setDraft((current) => ({ ...current, ...d }))}
        disabled={busy}
        keywordsLabel={t("bulk-keywords-add")}
        renderField={(name, field) => withCheckbox(BULK_FIELDS[name], field)}
      />
      {withCheckbox(
        "keywordsRemove",
        <label className="field">
          <span>{t("bulk-keywords-remove")}</span>
          <input
            value={draft.keywordsRemove}
            onChange={(e) => setDraft((d) => ({ ...d, keywordsRemove: e.target.value }))}
            placeholder={t("details-keywords-hint")}
            disabled={busy}
          />
        </label>,
      )}
      {draftError && <p className="error">{t(`edit-error-${draftError}`)}</p>}
      <ErrorText error={error} />
      {result && (
        <p className="muted">
          {t("bulk-edit-result", {
            edited: result.edited,
            unchanged: result.unchanged,
            failed: result.failed,
          })}
        </p>
      )}
      <button type="submit" className="primary" disabled={busy}>
        {t("bulk-edit-save", { count: event.pictures.length })}
      </button>
    </form>
  );
}
