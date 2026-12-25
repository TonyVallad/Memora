import { useEffect, useState } from "react";

import { api, type FaceView, type PersonSummary } from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { offeredPerson } from "../suggestedFaces";
import { useAction } from "../useAction";
import { AddPersonIcon } from "./AddPersonIcon";
import { ConfirmDialog } from "./ConfirmDialog";
import { cropThumb, FaceCrop } from "./FaceCrop";
import { PersonName } from "./PersonName";
import { PersonPicker } from "./PersonPicker";
import { PersonPhoto } from "./Portrait";

/** One suggested face: crop, profile photo, name, confirm, reject, tag, and remove. */
export function FaceActionRow({
  face,
  people,
  faceDir,
  peopleDir,
  margin,
  preview = true,
  compact = false,
  hideIdentity = false,
  selectable = false,
  selected = true,
  batchDecide = false,
  rematch = true,
  onToggleSelected,
  onOpen,
  onChanged,
  onNamed,
  onHighlightFace,
}: {
  face: FaceView;
  people: PersonSummary[];
  faceDir: string;
  peopleDir: string;
  margin: number;
  /** Hover preview of the whole picture; off when the viewer highlights the face box instead. */
  preview?: boolean;
  /** Tile layout used when suggestions are grouped by person. */
  compact?: boolean;
  hideIdentity?: boolean;
  selectable?: boolean;
  selected?: boolean;
  /** Import Faces tiles keep only Tag manually and Remove face; confirm/reject sit on the group. */
  batchDecide?: boolean;
  /** When false, tagging does not start a known-face match; the parent decides when to match. */
  rematch?: boolean;
  onToggleSelected?: () => void;
  onOpen: (id: string) => void;
  onChanged: () => void;
  /** Called after this face is named. Import Faces uses it to count untagged tags. */
  onNamed?: () => void;
  onHighlightFace?: (id: string | null) => void;
}) {
  const t = useT();
  const { refresh, faces: faceJobs } = useImport();
  const { run, busy } = useAction();
  const [tagging, setTagging] = useState(false);
  const [preferIds, setPreferIds] = useState<string[]>([]);
  const [hiddenId, setHiddenId] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    if (!tagging) return;
    let cancelled = false;
    void api
      .preferredTagPeople(face.pictureId)
      .then((ids) => {
        if (!cancelled) setPreferIds(ids);
      })
      .catch(() => {
        if (!cancelled) setPreferIds([]);
      });
    return () => {
      cancelled = true;
    };
  }, [tagging, face.pictureId]);
  const stored = offeredPerson(face);
  const offered = stored && stored.id !== hiddenId ? stored : null;
  const person = offered ? people.find((item) => item.id === offered.id) : undefined;

  const settle = (matched: boolean) => {
    setTagging(false);
    onChanged();
    refresh();
    if (matched) onNamed?.();
    if (matched && rematch) void faceJobs.matchAfterTag(face.pictureId);
  };

  return (
    <div
      className={compact ? "review-entry is-compact" : "review-entry"}
      onMouseEnter={onHighlightFace ? () => onHighlightFace(face.id) : undefined}
      onMouseLeave={onHighlightFace ? () => onHighlightFace(null) : undefined}
    >
      {!batchDecide && (
        <button
          type="button"
          className="icon-bin review-bin"
          aria-label={t("people-remove")}
          title={t("people-remove")}
          disabled={busy}
          onClick={() => setConfirmRemove(true)}
        >
          <BinIcon />
        </button>
      )}
      <div className="review-row">
        {selectable ? (
          <button
            type="button"
            className={selected ? "face-pick selected" : "face-pick"}
            aria-pressed={selected}
            aria-label={t(selected ? "import-tag-unselect" : "import-tag-select")}
            title={t(selected ? "import-tag-unselect" : "import-tag-select")}
            onClick={onToggleSelected}
          >
            <FaceCrop
              {...cropThumb(face)}
              thumbnailsDir={faceDir}
              alt=""
              margin={margin}
              preview={preview}
            />
          </button>
        ) : (
          <FaceCrop
            {...cropThumb(face)}
            thumbnailsDir={faceDir}
            alt=""
            margin={margin}
            preview={preview}
          />
        )}
        {!hideIdentity && (
          <div className="review-identity">
            {offered && (
              <span className="suggest-person">
                <PersonAvatar person={person} thumbnailsDir={peopleDir} margin={margin} />
              </span>
            )}
            {offered ? (
              <button type="button" className="review-name" onClick={() => onOpen(offered.id)}>
                {person ? <PersonName person={person} /> : (offered.name ?? t("people-unknown"))}
              </button>
            ) : (
              <span className="review-name is-static">{t("people-unknown")}</span>
            )}
          </div>
        )}
        <div className={batchDecide ? "review-actions is-batch" : "review-actions"}>
          {!batchDecide &&
            (offered ? (
              <button
                type="button"
                className="icon-check"
                aria-label={t("people-confirm")}
                title={t("people-confirm")}
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await api.confirmFace(face.id, offered.id);
                    settle(true);
                  })
                }
              >
                <CheckIcon />
              </button>
            ) : (
              <span className="review-slot" aria-hidden="true" />
            ))}
          {!batchDecide &&
            (face.personId || offered ? (
              <button
                type="button"
                className="icon-cross"
                aria-label={t("people-reject")}
                title={t("people-reject")}
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    if (face.personId) {
                      await api.rejectFace(face.id);
                      settle(false);
                      return;
                    }
                    setHiddenId(offered?.id ?? null);
                  })
                }
              >
                <CrossIcon />
              </button>
            ) : (
              <span className="review-slot" aria-hidden="true" />
            ))}
          <button
            type="button"
            className="icon-tag"
            aria-label={t("people-tag-manual")}
            title={t("people-tag-manual")}
            onClick={() => setTagging(true)}
          >
            <AddPersonIcon />
          </button>
          {batchDecide && (
            <button
              type="button"
              className="icon-bin"
              aria-label={t("people-remove")}
              title={t("people-remove")}
              disabled={busy}
              onClick={() => setConfirmRemove(true)}
            >
              <BinIcon />
            </button>
          )}
        </div>
      </div>
      {tagging && (
        <PersonPicker
          people={people}
          thumbnailsDir={peopleDir}
          preferIds={preferIds}
          onClose={() => setTagging(false)}
          onPick={(id) =>
            void run(async () => {
              await api.confirmFace(face.id, id);
              settle(true);
            })
          }
        />
      )}
      {confirmRemove && (
        <ConfirmDialog
          title={t("people-remove")}
          confirmLabel={t("delete-confirm")}
          busy={busy}
          onCancel={() => setConfirmRemove(false)}
          onConfirm={() =>
            void run(async () => {
              await api.removeFace(face.id);
              setConfirmRemove(false);
              settle(false);
            })
          }
          body={<p>{t("people-remove-confirm")}</p>}
        />
      )}
    </div>
  );
}

function PersonAvatar({
  person,
  thumbnailsDir,
  margin,
}: {
  person: PersonSummary | undefined;
  thumbnailsDir: string;
  margin: number;
}) {
  if (!person) return null;
  return <PersonPhoto person={person} thumbnailsDir={thumbnailsDir} margin={margin} />;
}

export function CheckIcon() {
  return (
    <svg className="mark-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12.5 10 17.5 19 7" />
    </svg>
  );
}

export function CrossIcon() {
  return (
    <svg className="mark-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function BinIcon() {
  return (
    <svg className="mark-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7h16M9 7V5h6v2M8 7l1 12h6l1-12" />
    </svg>
  );
}
