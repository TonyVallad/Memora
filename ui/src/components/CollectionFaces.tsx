import { useMemo, useState } from "react";

import { api, type FaceView, type PersonSummary } from "../api";
import { useT } from "../i18n";
import { faceReviewStyle, usePreviewSizes } from "../previewSize";
import { groupSuggestedFaces, offeredPerson } from "../suggestedFaces";
import { useAction } from "../useAction";
import { AddPersonIcon } from "./AddPersonIcon";
import { CheckIcon, CrossIcon, FaceActionRow } from "./FaceActionRow";
import { PersonName } from "./PersonName";
import { PersonPicker } from "./PersonPicker";
import { PersonPhoto } from "./Portrait";

/** Suggested names and leftover untagged faces on an album or event People tab. */
export function CollectionFaces({
  suggested,
  untagged,
  people,
  faceDir,
  peopleDir,
  margin,
  albumId = null,
  eventId = null,
  onOpen,
  onChanged,
  onPickerOpen,
}: {
  suggested: FaceView[];
  untagged: FaceView[][];
  people: PersonSummary[];
  faceDir: string;
  peopleDir: string;
  margin: number;
  albumId?: string | null;
  eventId?: string | null;
  onOpen: (id: string) => void;
  onChanged: () => void;
  onPickerOpen?: (open: boolean) => void;
}) {
  const t = useT();
  const { faces: faceSize } = usePreviewSizes();
  const { run, busy } = useAction();
  const groups = useMemo(() => groupSuggestedFaces(suggested), [suggested]);
  const untaggedCount = untagged.reduce((sum, group) => sum + group.length, 0);
  const [suggestedOpen, setSuggestedOpen] = useState(true);
  const [untaggedOpen, setUntaggedOpen] = useState(false);
  const [skipped, setSkipped] = useState<Set<string>>(new Set());

  const toggle = (id: string) => {
    setSkipped((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (suggested.length === 0 && untaggedCount === 0) return null;

  return (
    <div className="collection-faces">
      {suggested.length > 0 && (
        <section className="untagged-section">
          <FaceSectionHead
            title={t("import-tag")}
            count={suggested.length}
            open={suggestedOpen}
            onToggle={() => setSuggestedOpen((value) => !value)}
          />
          {suggestedOpen && (
            <div className="review-list import-face-groups" style={faceReviewStyle(faceSize)}>
              {groups.map((group) => {
                const person = group.personId
                  ? people.find((item) => item.id === group.personId)
                  : undefined;
                const selected = group.faces.filter((face) => !skipped.has(face.id));
                return (
                  <section key={group.personId ?? "unknown"} className="import-face-group">
                    <div className="import-face-group-head">
                      <PersonPhoto person={person} thumbnailsDir={peopleDir} margin={margin} />
                      {group.personId ? (
                        <button
                          type="button"
                          className="review-name"
                          onClick={() => onOpen(group.personId!)}
                        >
                          {person ? (
                            <PersonName person={person} />
                          ) : (
                            (group.name ?? t("people-unknown"))
                          )}
                        </button>
                      ) : (
                        <span className="review-name is-static">{t("people-unknown")}</span>
                      )}
                      <span className="muted">
                        {t("import-tag-group-count", { count: group.faces.length })}
                      </span>
                      {group.personId && (
                        <div className="import-face-group-actions">
                          <button
                            type="button"
                            className="import-face-confirm"
                            aria-label={t("import-tag-confirm-batch")}
                            title={t("import-tag-confirm-batch")}
                            disabled={busy || selected.length === 0}
                            onClick={() =>
                              void run(async () => {
                                const ids = selected.map((face) => face.id);
                                await api.confirmFaces(ids, group.personId!);
                                onChanged();
                              })
                            }
                          >
                            <CheckIcon />
                            {t("import-tag-confirm-batch")}
                          </button>
                          <button
                            type="button"
                            className="icon-cross"
                            aria-label={t("people-reject")}
                            title={t("people-reject")}
                            disabled={busy || selected.length === 0}
                            onClick={() =>
                              void run(async () => {
                                await api.rejectFaces(selected.map((face) => face.id));
                                onChanged();
                              })
                            }
                          >
                            <CrossIcon />
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="import-face-tiles">
                      {group.faces.map((face) => (
                        <FaceActionRow
                          key={face.id}
                          face={face}
                          people={people}
                          faceDir={faceDir}
                          peopleDir={peopleDir}
                          margin={margin}
                          compact
                          hideIdentity
                          batchDecide
                          selectable={group.personId !== null}
                          selected={!skipped.has(face.id)}
                          onToggleSelected={() => toggle(face.id)}
                          onOpen={onOpen}
                          onChanged={onChanged}
                          rematch={false}
                          albumId={albumId}
                          eventId={eventId}
                          onPickerOpen={onPickerOpen}
                        />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </section>
      )}
      {untaggedCount > 0 && (
        <section className="untagged-section">
          <FaceSectionHead
            title={t("import-untagged")}
            count={untaggedCount}
            open={untaggedOpen}
            onToggle={() => setUntaggedOpen((value) => !value)}
          />
          {untaggedOpen && (
            <div className="review-list import-face-groups" style={faceReviewStyle(faceSize)}>
              {untagged.map((faces) => (
                <UntaggedGroup
                  key={faces.map((face) => face.id).join("-")}
                  faces={faces}
                  people={people}
                  faceDir={faceDir}
                  peopleDir={peopleDir}
                  margin={margin}
                  skipped={skipped}
                  busy={busy}
                  onToggle={toggle}
                  onOpen={onOpen}
                  onChanged={onChanged}
                  onPickerOpen={onPickerOpen}
                  albumId={albumId}
                  eventId={eventId}
                  run={run}
                />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function UntaggedGroup({
  faces,
  people,
  faceDir,
  peopleDir,
  margin,
  skipped,
  busy,
  onToggle,
  onOpen,
  onChanged,
  onPickerOpen,
  albumId,
  eventId,
  run,
}: {
  faces: FaceView[];
  people: PersonSummary[];
  faceDir: string;
  peopleDir: string;
  margin: number;
  skipped: ReadonlySet<string>;
  busy: boolean;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
  onChanged: () => void;
  onPickerOpen?: (open: boolean) => void;
  albumId: string | null;
  eventId: string | null;
  run: (action: () => Promise<void>) => Promise<void>;
}) {
  const t = useT();
  const [tagging, setTagging] = useState(false);
  const selected = faces.filter((face) => !skipped.has(face.id));
  const selectable = faces.length > 1;
  const offered = faces[0] ? offeredPerson(faces[0]) : null;
  const person = offered ? people.find((item) => item.id === offered.id) : undefined;

  return (
    <section className="import-face-group">
      <div className="import-face-group-head">
        <PersonPhoto person={person} thumbnailsDir={peopleDir} margin={margin} />
        {offered ? (
          <button type="button" className="review-name" onClick={() => onOpen(offered.id)}>
            {person ? <PersonName person={person} /> : (offered.name ?? t("people-unknown"))}
            {" ?"}
          </button>
        ) : (
          <span className="review-name is-static">{t("people-unknown")}</span>
        )}
        <span className="muted">{t("collection-face-count", { count: faces.length })}</span>
        <div className="import-face-group-actions">
          {offered && (
            <>
              <button
                type="button"
                className="import-face-confirm"
                aria-label={t("import-tag-confirm-batch")}
                title={t("import-tag-confirm-batch")}
                disabled={busy || selected.length === 0}
                onClick={() =>
                  void run(async () => {
                    const ids = selected.map((face) => face.id);
                    await api.confirmFaces(ids, offered.id);
                    onChanged();
                  })
                }
              >
                <CheckIcon />
                {t("import-tag-confirm-batch")}
              </button>
              <button
                type="button"
                className="icon-cross"
                aria-label={t("people-reject")}
                title={t("people-reject")}
                disabled={busy || selected.length === 0}
                onClick={() =>
                  void run(async () => {
                    await api.rejectFacesAs(
                      selected.map((face) => face.id),
                      offered.id,
                    );
                    onChanged();
                  })
                }
              >
                <CrossIcon />
              </button>
            </>
          )}
          <button
            type="button"
            className="icon-tag"
            aria-label={t("people-tag-manual")}
            title={t("people-tag-manual")}
            disabled={busy || selected.length === 0}
            onClick={() => setTagging(true)}
          >
            <AddPersonIcon />
          </button>
        </div>
      </div>
      <div className="import-face-tiles">
        {faces.map((face) => (
          <FaceActionRow
            key={face.id}
            face={face}
            people={people}
            faceDir={faceDir}
            peopleDir={peopleDir}
            margin={margin}
            compact
            hideIdentity
            batchDecide
            selectable={selectable}
            selected={!skipped.has(face.id)}
            onToggleSelected={() => onToggle(face.id)}
            onOpen={onOpen}
            onChanged={onChanged}
            rematch={false}
            albumId={albumId}
            eventId={eventId}
            onPickerOpen={onPickerOpen}
          />
        ))}
      </div>
      {tagging && (
        <PersonPicker
          people={people}
          thumbnailsDir={peopleDir}
          tagFaceIds={selected.map((face) => face.id)}
          albumId={albumId}
          eventId={eventId}
          onOpenChange={onPickerOpen}
          onClose={() => setTagging(false)}
          onPick={(id) =>
            void run(async () => {
              const ids = selected.map((face) => face.id);
              if (ids.length === 0) return;
              await api.nameFaces(ids, id);
              setTagging(false);
              onChanged();
            })
          }
        />
      )}
    </section>
  );
}

function FaceSectionHead({
  title,
  count,
  open,
  onToggle,
}: {
  title: string;
  count: number;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useT();
  return (
    <div className="import-face-section-head">
      <button
        type="button"
        className="import-face-section-toggle"
        aria-expanded={open}
        aria-label={t(open ? "import-section-collapse" : "import-section-expand")}
        onClick={onToggle}
      >
        <span aria-hidden="true">{open ? "▾" : "▸"}</span>
      </button>
      <h4>{title}</h4>
      <span className="muted">{t("collection-face-count", { count })}</span>
    </div>
  );
}
