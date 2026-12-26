import { useEffect, useMemo, useRef, useState } from "react";

import {
  api,
  type AlbumDetails,
  type FaceView,
  type ImportPicture,
  type ImportReview as Review,
  type NearDuplicate,
  type SearchHit,
} from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { SizeSlider, faceReviewStyle, usePreviewSizes } from "../previewSize";
import { groupBestMatch, groupSuggestedFaces } from "../suggestedFaces";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { AddPersonIcon } from "./AddPersonIcon";
import { CheckIcon, CrossIcon, FaceActionRow } from "./FaceActionRow";
import { PersonPhoto } from "./Portrait";
import { usePeople } from "./NameField";
import { PersonName } from "./PersonName";
import { PersonPicker } from "./PersonPicker";
import { Thumbnail } from "./Thumbnail";
import { AlbumCover } from "./AlbumCover";
import { CoverPicker } from "./CollectionView";
import { ImportedPeople } from "./ImportedPeople";
import { ImportAlbums } from "./ImportAlbums";
import { ImportDates } from "./ImportDates";
import { IMPORT_PHASES, ImportStepBar, type ImportPhase } from "./ImportStepBar";
import { ImportVersions } from "./ImportVersions";
import { Viewer } from "./Viewer";

interface Props {
  review: Review;
  thumbnailsDir: string;
  libraryPath: string;
  profileId: string;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenPerson: (id: string) => void;
  onChanged: () => void;
  onFinished: () => void;
}

export function ImportReview({
  review,
  thumbnailsDir,
  profileId,
  onChanged,
  onFinished,
  onOpenPerson,
  libraryPath,
  registerVersionDrop,
}: Props) {
  const { run, error } = useAction();
  const go = (phase: ImportPhase) => {
    void run(() => api.setImportPhase(review.batchId, phase).then(onChanged));
  };
  const current = (
    review.phase === "recap"
      ? "people"
      : IMPORT_PHASES.includes(review.phase as ImportPhase)
        ? review.phase
        : "versions"
  ) as ImportPhase;
  const finish = () =>
    void run(async () => {
      await api.dismissImportReview(review.batchId);
      onFinished();
    });

  return (
    <div className="import-review">
      {current === "versions" && (
        <VersionsStep
          profileId={profileId}
          pictures={review.pictures}
          thumbnailsDir={thumbnailsDir}
          onChanged={onChanged}
          onDone={() => go("organize")}
          onGo={go}
        />
      )}
      {current === "organize" && (
        <ImportAlbums
          batchId={review.batchId}
          pictures={review.pictures}
          thumbnailsDir={thumbnailsDir}
          onBack={() => go("versions")}
          onContinue={() => go("dates")}
          onGo={go}
        />
      )}
      {current === "dates" && (
        <ImportDates
          batchId={review.batchId}
          onBack={() => go("organize")}
          onContinue={() => go("suggest")}
          onGo={go}
        />
      )}
      {current === "suggest" && (
        <SuggestStep
          review={review}
          thumbnailsDir={thumbnailsDir}
          onOpen={onOpenPerson}
          onChanged={onChanged}
          onBack={() => go("dates")}
          onContinue={() => go("tag")}
          onGo={go}
        />
      )}
      {current === "tag" && (
        <ManualStep
          review={review}
          thumbnailsDir={thumbnailsDir}
          libraryPath={libraryPath}
          registerVersionDrop={registerVersionDrop}
          onOpenPerson={onOpenPerson}
          onBack={() => go("suggest")}
          onContinue={() => go("people")}
          onGo={go}
        />
      )}
      {current === "people" && (
        <ImportedPeople
          batchId={review.batchId}
          onBack={() => go("tag")}
          onContinue={finish}
          onGo={go}
          lastStep
        />
      )}
      <ErrorText error={error} />
    </div>
  );
}

function VersionsStep({
  profileId,
  pictures,
  thumbnailsDir,
  onChanged,
  onDone,
  onGo,
}: {
  profileId: string;
  pictures: ImportPicture[];
  thumbnailsDir: string;
  onChanged: () => void;
  onDone: () => void;
  onGo: (phase: ImportPhase) => void;
}) {
  const t = useT();
  const { libraryVersion } = useImport();
  const [nearItems, setNearItems] = useState<NearDuplicate[] | null>(null);
  const idKey = pictures
    .map((picture) => picture.id)
    .slice()
    .sort()
    .join("\0");

  useEffect(() => {
    let cancelled = false;
    const allowed = new Set(idKey === "" ? [] : idKey.split("\0"));
    api
      .nearDuplicates()
      .then((view) => {
        if (cancelled) return;
        setNearItems(
          view.items.filter((item) => allowed.has(item.pictureId) && allowed.has(item.otherId)),
        );
      })
      .catch((error: unknown) => console.error("[near-duplicates]", error));
    return () => {
      cancelled = true;
    };
  }, [libraryVersion, idKey]);

  if (nearItems === null) {
    return (
      <div className="import-step">
        <div className="import-step-body">
          <p className="muted">{t("loading")}</p>
        </div>
        <ImportStepBar
          actionLabel={t("import-continue")}
          onAction={onDone}
          actionDisabled
          current="versions"
          onGo={onGo}
        />
      </div>
    );
  }

  return (
    <ImportVersions
      profileId={profileId}
      pictures={pictures}
      thumbnailsDir={thumbnailsDir}
      nearItems={nearItems}
      onChanged={onChanged}
      onDone={onDone}
      onGo={onGo}
    />
  );
}

function SuggestStep({
  review,
  thumbnailsDir,
  onOpen,
  onChanged,
  onBack,
  onContinue,
  onGo,
}: {
  review: Review;
  thumbnailsDir: string;
  onOpen: (id: string) => void;
  onChanged: () => void;
  onBack: () => void;
  onContinue: () => void;
  onGo: (phase: ImportPhase) => void;
}) {
  const t = useT();
  const { faces, refresh } = useImport();
  const { people, thumbnailsDir: peopleDir } = usePeople();
  const { faces: faceSize } = usePreviewSizes();
  const { run, busy } = useAction();
  const [list, setList] = useState<FaceView[]>([]);
  const [untagged, setUntagged] = useState<FaceView[][]>([]);
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [reload, setReload] = useState(0);
  const scanning = faces.progress?.kind === "scan";
  const matching = faces.progress?.kind === "match";
  const startIfPending = faces.startIfPending;
  const matchAfterTag = faces.matchAfterTag;
  const started = useRef(false);
  const [scanChecked, setScanChecked] = useState(false);
  const [facesLoaded, setFacesLoaded] = useState(false);
  const untaggedNamed = useRef(0);
  const [namedTick, setNamedTick] = useState(0);
  const [matchEvery, setMatchEvery] = useState(25);
  const groups = useMemo(() => groupSuggestedFaces(list), [list]);
  const ready = scanChecked;
  const [suggestedOpen, toggleSuggested] = useSectionOpen(list.length > 0);
  const [untaggedOpen, toggleUntagged] = useSectionOpen(list.length === 0);
  const changed = () => {
    onChanged();
    setReload((value) => value + 1);
  };
  const namedUntagged = (count: number) => {
    untaggedNamed.current += count;
    setNamedTick((value) => value + 1);
  };
  const runMatch = () => {
    const pictureId = review.pictures[0]?.id;
    if (!pictureId || scanning || matching) return;
    untaggedNamed.current = 0;
    void matchAfterTag(pictureId);
  };

  const jobRunning = faces.progress !== null;
  useEffect(() => {
    if (started.current || jobRunning) return;
    started.current = true;
    void startIfPending().finally(() => setScanChecked(true));
  }, [startIfPending, jobRunning]);

  useEffect(() => {
    let cancelled = false;
    void api
      .importFaces(review.batchId)
      .then((value) => {
        if (!cancelled) {
          setList(value.faces);
          setUntagged(value.untagged);
          setFacesLoaded(true);
          setSkipped((current) => {
            const ids = new Set([
              ...value.faces.map((face) => face.id),
              ...value.untagged.flat().map((face) => face.id),
            ]);
            const next = new Set([...current].filter((id) => ids.has(id)));
            return next.size === current.size ? current : next;
          });
        }
      })
      .catch((error: unknown) => console.error("[import faces]", error));
    return () => {
      cancelled = true;
    };
  }, [review.batchId, review.pictures, scanning, reload]);

  useEffect(() => {
    let cancelled = false;
    void api.getFaceSettings().then((value) => {
      if (!cancelled && value.importMatchEvery >= 1) setMatchEvery(value.importMatchEvery);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!ready || !facesLoaded || scanning || matching) return;
    if (list.length > 0 || untaggedNamed.current < matchEvery) return;
    const pictureId = review.pictures[0]?.id;
    if (!pictureId) return;
    untaggedNamed.current = 0;
    void matchAfterTag(pictureId);
  }, [
    ready,
    facesLoaded,
    scanning,
    matching,
    list.length,
    namedTick,
    matchEvery,
    review.pictures,
    matchAfterTag,
  ]);

  const toggle = (id: string) => {
    setSkipped((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="import-step">
      <div className="import-step-body">
        <div className="row">
          <div className="grow">
            <FaceSectionHead
              title={t("import-tag")}
              open={suggestedOpen}
              onToggle={toggleSuggested}
              done={ready && !scanning && list.length === 0}
              doneLabel={t("import-tag-none")}
            />
            {suggestedOpen && <p className="muted">{t("import-tag-hint")}</p>}
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label={t("import-tag-match")}
            title={t("import-tag-match")}
            disabled={!ready || scanning || matching || busy}
            onClick={runMatch}
          >
            <MatchFacesIcon />
          </button>
          {(list.length > 0 || untagged.length > 0) && <SizeSlider kind="faces" />}
        </div>
        {ready && !scanning && list.length === 0 && untagged.length === 0 && (
          <p className="muted">{t("import-tag-empty")}</p>
        )}
        {suggestedOpen && list.length > 0 && (
          <div className="review-list import-face-groups" style={faceReviewStyle(faceSize)}>
            {groups.map((group) => {
              const person = group.personId
                ? people.find((item) => item.id === group.personId)
                : undefined;
              const selected = group.faces.filter((face) => !skipped.has(face.id));
              return (
                <section key={group.personId ?? "unknown"} className="import-face-group">
                  <div className="import-face-group-head">
                    <PersonPhoto
                      person={person}
                      thumbnailsDir={peopleDir || thumbnailsDir}
                      margin={1.6}
                    />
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
                              changed();
                              refresh();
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
                              changed();
                              refresh();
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
                        faceDir={thumbnailsDir}
                        peopleDir={peopleDir || thumbnailsDir}
                        margin={1.6}
                        compact
                        hideIdentity
                        batchDecide
                        selectable={group.personId !== null}
                        selected={!skipped.has(face.id)}
                        onToggleSelected={() => toggle(face.id)}
                        onOpen={onOpen}
                        onChanged={changed}
                        rematch={false}
                      />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
        {untagged.length > 0 && (
          <div className="import-untagged">
            <FaceSectionHead
              title={t("import-untagged")}
              open={untaggedOpen}
              onToggle={toggleUntagged}
            />
            {untaggedOpen && (
              <>
                <p className="muted">{t("import-untagged-hint")}</p>
                <div className="review-list import-face-groups" style={faceReviewStyle(faceSize)}>
                  {untagged.map((faces) => (
                    <UntaggedGroup
                      key={faces.map((face) => face.id).join("-")}
                      faces={faces}
                      people={people}
                      faceDir={thumbnailsDir}
                      peopleDir={peopleDir || thumbnailsDir}
                      skipped={skipped}
                      busy={busy}
                      onToggle={toggle}
                      onOpen={onOpen}
                      onChanged={changed}
                      onNamed={namedUntagged}
                      run={run}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        <ErrorText error={faces.error} />
      </div>
      <ImportStepBar
        onBack={onBack}
        actionLabel={t("import-continue")}
        onAction={onContinue}
        actionDisabled={!scanChecked}
        current="suggest"
        onGo={onGo}
      />
    </div>
  );
}

function ManualStep({
  review,
  thumbnailsDir,
  libraryPath,
  registerVersionDrop,
  onOpenPerson,
  onBack,
  onContinue,
  onGo,
}: {
  review: Review;
  thumbnailsDir: string;
  libraryPath: string;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenPerson: (id: string) => void;
  onBack: () => void;
  onContinue: () => void;
  onGo: (phase: ImportPhase) => void;
}) {
  const t = useT();
  const [albumIndex, setAlbumIndex] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const [groups, setGroups] = useState<
    { id: string; name: string; pictures: typeof review.pictures }[]
  >([]);
  const [coverLoad, setCoverLoad] = useState<{
    albumId: string;
    album: AlbumDetails;
    hits: SearchHit[];
  } | null>(null);
  const [coverOpen, setCoverOpen] = useState(false);
  const { run, busy, error } = useAction();

  useEffect(() => {
    let cancelled = false;
    void api.listAlbums().then(async (albums) => {
      const pictureById = new Map(review.pictures.map((picture) => [picture.id, picture]));
      const claimed = new Set<string>();
      const next: { id: string; name: string; pictures: typeof review.pictures }[] = [];
      for (const summary of albums) {
        const details = await api.getAlbum(summary.id).catch(() => null);
        if (!details) continue;
        const pictures = details.pictures
          .map((id) => pictureById.get(id))
          .filter((picture): picture is (typeof review.pictures)[number] => picture != null);
        if (pictures.length === 0) continue;
        for (const picture of pictures) claimed.add(picture.id);
        next.push({ id: summary.id, name: summary.name, pictures });
      }
      const loose = review.pictures.filter((picture) => !claimed.has(picture.id));
      if (loose.length > 0) {
        next.push({ id: "", name: t("import-loose"), pictures: loose });
      }
      if (cancelled) return;
      setGroups(
        next.length > 0 ? next : [{ id: "", name: t("import-loose"), pictures: review.pictures }],
      );
      setAlbumIndex(0);
    });
    return () => {
      cancelled = true;
    };
  }, [review, t]);

  const current = groups[albumIndex] ?? null;
  const pictures = current?.pictures ?? review.pictures;
  const albumId = current?.id ?? "";
  const album = coverLoad?.albumId === albumId ? coverLoad.album : null;
  const coverHits = coverLoad?.albumId === albumId ? coverLoad.hits : [];

  useEffect(() => {
    if (!albumId) return;
    let cancelled = false;
    void Promise.all([
      api.getAlbum(albumId),
      api.searchPictures({
        people: [],
        matchAllPeople: false,
        albumId,
        albumScope: "direct",
      }),
    ]).then(
      ([loaded, found]) => {
        if (cancelled) return;
        setCoverLoad({ albumId, album: loaded, hits: found.hits });
      },
      (loadError: unknown) => console.error("[import-review-cover]", loadError),
    );
    return () => {
      cancelled = true;
    };
  }, [albumId]);

  return (
    <div className="import-step">
      <div className="import-step-body">
        <h3>{t("import-tag-manual")}</h3>
        <p className="muted">{t("import-tag-manual-hint")}</p>
        <ErrorText error={error} />
        {album && (
          <div className="import-review-cover">
            <div className="collection-cover">
              <AlbumCover albumId={album.id} picture={album.cover} thumbnailsDir={thumbnailsDir} />
              <button
                type="button"
                className="icon-button collection-cover-edit"
                aria-label={t("collection-cover-edit")}
                title={t("collection-cover-edit")}
                onClick={() => setCoverOpen(true)}
              >
                <CoverEditMark />
              </button>
            </div>
          </div>
        )}
        {groups.length > 1 && (
          <div className="row">
            <button
              type="button"
              disabled={albumIndex <= 0}
              onClick={() => {
                setCoverOpen(false);
                setAlbumIndex((value) => Math.max(0, value - 1));
              }}
            >
              {t("import-album-prev")}
            </button>
            <span className="grow">
              {t("import-album-review", {
                name: current?.name ?? "",
                index: albumIndex + 1,
                total: groups.length,
              })}
            </span>
            <button
              type="button"
              disabled={albumIndex >= groups.length - 1}
              onClick={() => {
                setCoverOpen(false);
                setAlbumIndex((value) => Math.min(groups.length - 1, value + 1));
              }}
            >
              {t("import-album-next")}
            </button>
          </div>
        )}
        <div className="recent-grid">
          {pictures.map((picture, index) => (
            <button key={picture.id} type="button" className="tile" onClick={() => setOpen(index)}>
              <Thumbnail picture={picture} thumbnailsDir={thumbnailsDir} />
            </button>
          ))}
        </div>
      </div>
      <ImportStepBar
        onBack={onBack}
        actionLabel={t("import-continue")}
        onAction={onContinue}
        current="tag"
        onGo={onGo}
      />
      {open !== null && pictures.length > 0 && (
        <Viewer
          pictures={pictures}
          startIndex={open}
          thumbnailsDir={thumbnailsDir}
          libraryPath={libraryPath}
          registerVersionDrop={registerVersionDrop}
          onOpenPerson={onOpenPerson}
          openPeople
          onClose={() => setOpen(null)}
        />
      )}
      {coverOpen && album && (
        <CoverPicker
          hits={coverHits}
          currentId={album.cover?.id ?? null}
          thumbnailsDir={thumbnailsDir}
          busy={busy}
          onClose={() => setCoverOpen(false)}
          onPick={(pictureId) =>
            void run(async () => {
              const loaded = await api.setAlbumCover(album.id, pictureId);
              setCoverLoad({ albumId: album.id, album: loaded, hits: coverHits });
              setCoverOpen(false);
            })
          }
        />
      )}
    </div>
  );
}

function CoverEditMark() {
  return (
    <svg className="gallery-tool-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 20h4l10-10-4-4L4 16v4z" />
      <path d="M13 7l4 4" />
    </svg>
  );
}

function UntaggedGroup({
  faces,
  people,
  faceDir,
  peopleDir,
  skipped,
  busy,
  onToggle,
  onOpen,
  onChanged,
  onNamed,
  run,
}: {
  faces: FaceView[];
  people: ReturnType<typeof usePeople>["people"];
  faceDir: string;
  peopleDir: string;
  skipped: ReadonlySet<string>;
  busy: boolean;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
  onChanged: () => void;
  onNamed: (count: number) => void;
  run: (action: () => Promise<void>) => Promise<void>;
}) {
  const t = useT();
  const { refresh } = useImport();
  const [tagging, setTagging] = useState(false);
  const [preferIds, setPreferIds] = useState<string[]>([]);
  const selected = faces.filter((face) => !skipped.has(face.id));
  const selectable = faces.length > 1;
  const preferPicture = selected[0]?.pictureId;
  const offered = groupBestMatch(faces);
  const person = offered ? people.find((item) => item.id === offered.id) : undefined;

  useEffect(() => {
    if (!tagging || !preferPicture) return;
    let cancelled = false;
    void api
      .preferredTagPeople(preferPicture)
      .then((ids) => {
        if (!cancelled) setPreferIds(ids);
      })
      .catch(() => {
        if (!cancelled) setPreferIds([]);
      });
    return () => {
      cancelled = true;
    };
  }, [tagging, preferPicture]);

  return (
    <section className="import-face-group">
      <div className="import-face-group-head">
        <PersonPhoto person={person} thumbnailsDir={peopleDir} margin={1.6} />
        {offered ? (
          <button type="button" className="review-name" onClick={() => onOpen(offered.id)}>
            {person ? <PersonName person={person} /> : (offered.name ?? t("people-unknown"))}
            {" ?"}
          </button>
        ) : (
          <span className="review-name is-static">{t("people-unknown")}</span>
        )}
        <span className="muted">{t("import-tag-group-count", { count: faces.length })}</span>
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
                    setTagging(false);
                    onNamed(ids.length);
                    onChanged();
                    refresh();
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
                    refresh();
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
            margin={1.6}
            compact
            hideIdentity
            batchDecide
            selectable={selectable}
            selected={!skipped.has(face.id)}
            onToggleSelected={() => onToggle(face.id)}
            onOpen={onOpen}
            onChanged={onChanged}
            onNamed={() => onNamed(1)}
            rematch={false}
          />
        ))}
      </div>
      {tagging && (
        <PersonPicker
          people={people}
          thumbnailsDir={peopleDir}
          preferIds={preferIds}
          onClose={() => setTagging(false)}
          onPick={(id) =>
            void run(async () => {
              const ids = selected.map((face) => face.id);
              if (ids.length === 0) return;
              await api.nameFaces(ids, id);
              setTagging(false);
              onNamed(ids.length);
              onChanged();
              refresh();
            })
          }
        />
      )}
    </section>
  );
}

function useSectionOpen(defaultOpen: boolean): [boolean, () => void] {
  const [open, setOpen] = useState(defaultOpen);
  const previous = useRef(defaultOpen);
  useEffect(() => {
    if (previous.current === defaultOpen) return;
    previous.current = defaultOpen;
    setOpen(defaultOpen);
  }, [defaultOpen]);
  return [open, () => setOpen((value) => !value)];
}

function MatchFacesIcon() {
  return (
    <svg className="mark-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 12a8 8 0 1 1-2.2-5.5" />
      <path d="M20 5v5h-5" />
    </svg>
  );
}

function FaceSectionHead({
  title,
  open,
  onToggle,
  done = false,
  doneLabel,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  done?: boolean;
  doneLabel?: string;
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
      <h3>{title}</h3>
      {done && doneLabel && (
        <span className="import-face-section-done">
          <CheckIcon />
          {doneLabel}
        </span>
      )}
    </div>
  );
}
