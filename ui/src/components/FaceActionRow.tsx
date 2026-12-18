import { useState, type ReactNode } from "react";

import { api, type FaceView, type PersonSummary } from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { useAction } from "../useAction";
import { FaceCrop } from "./FaceCrop";
import { PersonName } from "./PersonName";

/** One suggested face: crop, profile photo, name, confirm, reject, and tag manually. */
export function FaceActionRow({
  face,
  people,
  faceDir,
  peopleDir,
  margin,
  onOpen,
  onChanged,
  renderTag,
}: {
  face: FaceView;
  people: PersonSummary[];
  faceDir: string;
  peopleDir: string;
  margin: number;
  onOpen: (id: string) => void;
  onChanged: () => void;
  renderTag: (done: () => void) => ReactNode;
}) {
  const t = useT();
  const { refresh, faces: faceJobs } = useImport();
  const { run, busy } = useAction();
  const [tagging, setTagging] = useState(false);
  const [hiddenId, setHiddenId] = useState<string | null>(null);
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
        {offered && (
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
        )}
        {(face.personId || offered) && (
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
        )}
        <button type="button" onClick={() => setTagging((current) => !current)}>
          {t("people-tag-manual")}
        </button>
      </div>
      {tagging && renderTag(() => setTagging(false))}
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
  if (!person?.avatar || !thumbnailsDir) return null;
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
      preview="crop"
    />
  );
}

function CheckIcon() {
  return (
    <svg className="mark-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12.5 9.5 17 19 7" />
    </svg>
  );
}

function CrossIcon() {
  return (
    <svg className="mark-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 7l10 10M17 7 7 17" />
    </svg>
  );
}
