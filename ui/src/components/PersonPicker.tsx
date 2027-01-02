import { useEffect, useState, type ReactNode } from "react";

import { api, type PersonSummary, type TagPickerPeople, type TagPickerScope } from "../api";
import { useT, type Translate } from "../i18n";
import { personMatchesAnyName } from "../personLabel";
import { BackButton } from "../previewSize";
import { AddPersonIcon } from "./AddPersonIcon";
import { cropThumb, FaceCrop } from "./FaceCrop";
import { PersonCreateForm } from "./PersonCreateForm";
import { PersonName } from "./PersonName";
import { Portrait } from "./Portrait";

/** Shared Search people dialog: pick someone, or create a new person. */
export function PersonPicker({
  people,
  thumbnailsDir,
  onClose,
  onPick,
  label,
  excludeIds = [],
  preferIds = [],
  tagFaceIds,
  albumId = null,
  eventId = null,
  onOpenChange,
}: {
  people: PersonSummary[];
  thumbnailsDir: string;
  onClose: () => void;
  onPick: (id: string) => void;
  /** Dialog label; defaults to Search people. */
  label?: string;
  excludeIds?: string[];
  /** People already tagged nearby (same album or import batch), listed first. */
  preferIds?: string[];
  /** When set, the picker loads album tags and best matches instead of every person. */
  tagFaceIds?: string[];
  albumId?: string | null;
  eventId?: string | null;
  onOpenChange?: (open: boolean) => void;
}) {
  const tagging = tagFaceIds != null && tagFaceIds.length > 0;
  useEffect(() => {
    onOpenChange?.(true);
    return () => onOpenChange?.(false);
  }, [onOpenChange]);

  if (tagging) {
    return (
      <TagPersonPicker
        faceIds={tagFaceIds}
        albumId={albumId}
        eventId={eventId}
        people={people}
        thumbnailsDir={thumbnailsDir}
        onClose={onClose}
        onPick={onPick}
        label={label}
        excludeIds={excludeIds}
      />
    );
  }
  return (
    <FullPersonPicker
      people={people}
      thumbnailsDir={thumbnailsDir}
      onClose={onClose}
      onPick={onPick}
      label={label}
      excludeIds={excludeIds}
      preferIds={preferIds}
    />
  );
}

function FullPersonPicker({
  people,
  thumbnailsDir,
  onClose,
  onPick,
  label,
  excludeIds,
  preferIds,
}: {
  people: PersonSummary[];
  thumbnailsDir: string;
  onClose: () => void;
  onPick: (id: string) => void;
  label?: string;
  excludeIds: string[];
  preferIds: string[];
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const excluded = new Set(excludeIds);
  const matches = people.filter(
    (person) => !excluded.has(person.id) && personMatchesAnyName(person, query),
  );
  const preferred = new Set(preferIds);
  const ordered = [
    ...preferIds
      .map((id) => matches.find((person) => person.id === id))
      .filter((person): person is PersonSummary => person != null),
    ...matches.filter((person) => !preferred.has(person.id)),
  ];
  const title = label ?? t("people-search");

  return (
    <div className="modal-backdrop" onClick={onClose}>
      {creating ? (
        <PersonCreateForm
          people={people}
          onBack={() => setCreating(false)}
          onClose={onClose}
          onCreated={(id) => onPick(id)}
        />
      ) : (
        <PickerShell title={title} onClose={onClose}>
          <PickerSearch query={query} onQuery={setQuery} onCreate={() => setCreating(true)} />
          <div className="tree-picker-grid">
            {ordered.map((person) => (
              <PersonChoice
                key={person.id}
                person={person}
                thumbnailsDir={thumbnailsDir}
                onPick={onPick}
              />
            ))}
          </div>
        </PickerShell>
      )}
    </div>
  );
}

function TagPersonPicker({
  faceIds,
  albumId,
  eventId,
  people,
  thumbnailsDir,
  onClose,
  onPick,
  label,
  excludeIds,
}: {
  faceIds: string[];
  albumId: string | null;
  eventId: string | null;
  people: PersonSummary[];
  thumbnailsDir: string;
  onClose: () => void;
  onPick: (id: string) => void;
  label?: string;
  excludeIds: string[];
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [listed, setListed] = useState<TagPickerPeople | null>(null);
  const [found, setFound] = useState<PersonSummary[]>([]);
  const [createPeople, setCreatePeople] = useState<PersonSummary[]>(people);
  const faceKey = faceIds.join(",");

  useEffect(() => {
    let cancelled = false;
    const ids = faceKey.split(",").filter((id) => id.length > 0);
    void api
      .tagPickerPeople(ids, albumId, eventId)
      .then((listedPeople) => {
        if (!cancelled) setListed(listedPeople.items);
      })
      .catch((error: unknown) => console.error("[tag picker]", error));
    return () => {
      cancelled = true;
    };
  }, [faceKey, albumId, eventId]);

  useEffect(() => {
    const needle = query.trim();
    if (!needle) return;
    let cancelled = false;
    void api
      .searchPeople(needle)
      .then((listedPeople) => {
        if (!cancelled) setFound(listedPeople.items);
      })
      .catch((error: unknown) => console.error("[tag picker]", error));
    return () => {
      cancelled = true;
    };
  }, [query]);

  const excluded = new Set(excludeIds);
  const tagged = (listed?.tagged ?? []).filter(
    (person) => !excluded.has(person.id) && personMatchesAnyName(person, query),
  );
  const matches = (listed?.matches ?? []).filter(
    (person) => !excluded.has(person.id) && personMatchesAnyName(person, query),
  );
  const shown = new Set([...tagged, ...matches].map((person) => person.id));
  const rest =
    query.trim().length === 0
      ? []
      : found.filter(
          (person) =>
            !excluded.has(person.id) &&
            !shown.has(person.id) &&
            personMatchesAnyName(person, query),
        );
  const title = label ?? t("people-search");

  const openCreate = () => {
    setCreating(true);
    if (createPeople.length > 0) return;
    void api
      .listPeople()
      .then((listedPeople) => setCreatePeople(listedPeople.items))
      .catch((error: unknown) => console.error("[tag picker]", error));
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      {creating ? (
        <PersonCreateForm
          people={createPeople}
          onBack={() => setCreating(false)}
          onClose={onClose}
          onCreated={(id) => onPick(id)}
        />
      ) : (
        <PickerShell title={title} onClose={onClose}>
          <PickerSearch query={query} onQuery={setQuery} onCreate={openCreate} />
          <div className="tree-picker-scroll">
            <PickerGroup
              title={listed ? taggedTitle(listed.scope, t) : null}
              people={tagged}
              thumbnailsDir={thumbnailsDir}
              onPick={onPick}
            />
            <PickerGroup
              title={matches.length > 0 ? t("picker-best-matches") : null}
              people={matches}
              thumbnailsDir={thumbnailsDir}
              onPick={onPick}
            />
            {rest.length > 0 && (
              <div className="tree-picker-grid">
                {rest.map((person) => (
                  <PersonChoice
                    key={person.id}
                    person={person}
                    thumbnailsDir={thumbnailsDir}
                    onPick={onPick}
                  />
                ))}
              </div>
            )}
          </div>
        </PickerShell>
      )}
    </div>
  );
}

function taggedTitle(scope: TagPickerScope, t: Translate): string {
  if (scope === "event") return t("picker-tagged-event");
  if (scope === "import") return t("picker-tagged-import");
  return t("picker-tagged-album");
}

function PickerGroup({
  title,
  people,
  thumbnailsDir,
  onPick,
}: {
  title: string | null;
  people: PersonSummary[];
  thumbnailsDir: string;
  onPick: (id: string) => void;
}) {
  if (people.length === 0) return null;
  return (
    <section className="picker-group">
      {title && <h2>{title}</h2>}
      <div className="tree-picker-grid">
        {people.map((person) => (
          <PersonChoice
            key={person.id}
            person={person}
            thumbnailsDir={thumbnailsDir}
            onPick={onPick}
          />
        ))}
      </div>
    </section>
  );
}

/** Frame shared by the person and album pickers. Back closes it unless `onBack` is given. */
export function PickerShell({
  title,
  onBack,
  onClose,
  children,
}: {
  title: string;
  onBack?: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <div
      className="tree-picker"
      role="dialog"
      aria-label={title}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="picker-bar">
        <BackButton onClick={onBack ?? onClose} />
        <button
          type="button"
          className="picker-close"
          aria-label={t("details-close")}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </div>
      {children}
    </div>
  );
}

function PickerSearch({
  query,
  onQuery,
  onCreate,
}: {
  query: string;
  onQuery: (value: string) => void;
  onCreate: () => void;
}) {
  const t = useT();
  return (
    <div className="picker-search-row">
      <input
        autoFocus
        value={query}
        placeholder={t("tree-pick-search")}
        onChange={(event) => onQuery(event.target.value)}
      />
      <button
        type="button"
        className="add-person primary"
        aria-label={t("people-new")}
        title={t("people-new")}
        onClick={onCreate}
      >
        <AddPersonIcon />
      </button>
    </div>
  );
}

function PersonChoice({
  person,
  thumbnailsDir,
  onPick,
}: {
  person: PersonSummary;
  thumbnailsDir: string;
  onPick: (id: string) => void;
}) {
  return (
    <button type="button" onClick={() => onPick(person.id)}>
      {person.avatar ? (
        <FaceCrop {...cropThumb(person.avatar)} thumbnailsDir={thumbnailsDir} alt="" />
      ) : (
        <Portrait gender={person.gender} />
      )}
      <PersonName person={person} />
    </button>
  );
}

function CloseIcon() {
  return (
    <svg className="picker-close-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}
