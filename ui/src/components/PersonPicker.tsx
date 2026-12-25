import { useState } from "react";

import type { PersonSummary } from "../api";
import { useT } from "../i18n";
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
        <div
          className="tree-picker"
          role="dialog"
          aria-label={title}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="picker-bar">
            <BackButton onClick={onClose} />
            <button
              type="button"
              className="picker-close"
              aria-label={t("details-close")}
              onClick={onClose}
            >
              <CloseIcon />
            </button>
          </div>
          <div className="picker-search-row">
            <input
              autoFocus
              value={query}
              placeholder={t("tree-pick-search")}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button
              type="button"
              className="add-person primary"
              aria-label={t("people-new")}
              title={t("people-new")}
              onClick={() => setCreating(true)}
            >
              <AddPersonIcon />
            </button>
          </div>
          <div className="tree-picker-grid">
            {ordered.map((person) => (
              <button key={person.id} type="button" onClick={() => onPick(person.id)}>
                {person.avatar ? (
                  <FaceCrop {...cropThumb(person.avatar)} thumbnailsDir={thumbnailsDir} alt="" />
                ) : (
                  <Portrait gender={person.gender} />
                )}
                <PersonName person={person} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function CloseIcon() {
  return (
    <svg className="picker-close-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}
