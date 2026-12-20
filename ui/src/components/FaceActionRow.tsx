import { useState } from "react";

import { api, type FaceView, type PersonSummary } from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { useAction } from "../useAction";
import { ConfirmDialog } from "./ConfirmDialog";
import { FaceCrop } from "./FaceCrop";
import { PersonName } from "./PersonName";
import { PersonPicker } from "./PersonPicker";

/** One suggested face: crop, profile photo, name, confirm, reject, tag, and remove. */
export function FaceActionRow({
  face,
  people,
  faceDir,
  peopleDir,
  margin,
  onOpen,
  onChanged,
}: {
  face: FaceView;
  people: PersonSummary[];
  faceDir: string;
  peopleDir: string;
  margin: number;
  onOpen: (id: string) => void;
  onChanged: () => void;
}) {
  const t = useT();
  const { refresh, faces: faceJobs } = useImport();
  const { run, busy } = useAction();
  const [tagging, setTagging] = useState(false);
  const [hiddenId, setHiddenId] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const candidate = face.candidates[0];
  const stored = face.personId
    ? { id: face.personId, name: face.personName }
    : candidate
      ? { id: candidate.personId, name: candidate.name }
      : null;
  const offered = stored && stored.id !== hiddenId ? stored : null;
  const person = offered ? people.find((item) => item.id === offered.id) : undefined;

  const settle = (matched: boolean) => {
    setTagging(false);
    onChanged();
    refresh();
    if (matched) void faceJobs.matchAfterTag();
  };

  return (
    <div className="review-entry">
      <div className="review-row">
        <FaceCrop
          pictureId={face.pictureId}
          thumbnailsDir={faceDir}
          x={face.x}
          y={face.y}
          width={face.width}
          height={face.height}
          alt=""
          margin={margin}
          preview
        />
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
            <span>{t("people-unknown")}</span>
          )}
        </div>
        <div className="review-actions">
          {offered ? (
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
          )}
          {face.personId || offered ? (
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
          )}
          <button type="button" className="review-tag" onClick={() => setTagging(true)}>
            {t("people-tag-manual")}
          </button>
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
        </div>
      </div>
      {tagging && (
        <PersonPicker
          people={people}
          thumbnailsDir={peopleDir}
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
  if (!person?.avatar) return null;
  return (
    <FaceCrop
      pictureId={person.avatar.pictureId}
      thumbnailsDir={thumbnailsDir}
      x={person.avatar.x}
      y={person.avatar.y}
      width={person.avatar.width}
      height={person.avatar.height}
      alt=""
      margin={margin}
    />
  );
}

function CheckIcon() {
  return (
    <svg className="mark-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12.5 10 17.5 19 7" />
    </svg>
  );
}

function CrossIcon() {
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
