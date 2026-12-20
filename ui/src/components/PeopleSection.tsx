import { useEffect, useState } from "react";

import {
  api,
  type FaceBox,
  type FaceView,
  type PartialDate,
  type Person,
  type PersonDraft,
  type MapStyle,
  type PictureThumb,
  type ProfileTab,
  type Kinship,
  type LifeMarker,
  type PersonSummary,
  type PersonTogether,
  type SiblingOrder,
  type TreeMode,
  type TreeView,
  type RelationshipView,
  type Residence,
  type SearchHit,
  type SearchView,
} from "../api";
import { formatPartialDate } from "../dates";
import { kinshipLabel } from "../kinship";
import { useLanguage, useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { BackButton, cardStyle, SizeSlider, thumbStyle, usePreviewSizes } from "../previewSize";
import { findNamedPerson, joinedName, personLabel } from "../personLabel";
import { thumbnailUrl } from "../thumbnails";
import { useAction } from "../useAction";
import { ConfirmDialog, UnsavedDialog } from "./ConfirmDialog";
import { ErrorText } from "./ErrorText";
import { FamilyBoard } from "./FamilyBoard";
import { GroupsSection } from "./GroupsSection";
import { PartialDatePicker } from "./PartialDatePicker";
import { TimelineView } from "./TimelineView";
import { MapView } from "./MapSection";
import { FaceCrop, PictureHover } from "./FaceCrop";
import { Portrait } from "./Portrait";
import { useFaceAttention } from "./FaceStatus";
import { FaceActionRow } from "./FaceActionRow";
import { UntaggedFaces, Viewer } from "./Viewer";
import { AddPersonIcon } from "./AddPersonIcon";
import { NameField, usePeople } from "./NameField";
import { PersonName } from "./PersonName";
import { Thumbnail } from "./Thumbnail";

type Screen = "list" | "review" | "clusters" | "alone" | "groups";

interface NameDraft {
  nickname: string;
  given: string;
  family: string;
  personId: string | null;
}

const EMPTY_NAME: NameDraft = { nickname: "", given: "", family: "", personId: null };

interface Props {
  profileId: string;
  focusId: string | null;
  /** Opens someone from the people lists. Clears any return to a picture. */
  onOpen: (id: string) => void;
  /** Opens someone from inside a profile, keeping where Close will return. */
  onOpenRelated: (id: string) => void;
  onClose: () => void;
  libraryPath: string;
  mapStyle: MapStyle;
  onMapStyle: (style: MapStyle) => void;
  stripHeight: number;
  onStripHeight: (height: number, commit: boolean) => void;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenTree: (personId: string) => void;
  /** Asks before a sidebar or header action leaves a profile that still has edits. */
  registerLeaveGuard: (guard: ((go: () => void) => void) | null) => void;
  cursorZoom: boolean;
  treeDepth: number;
  profileTreeMode: TreeView;
  siblingOrder: SiblingOrder;
  profileTab: ProfileTab;
}

export function PeopleSection({
  profileId,
  focusId,
  onOpen,
  onOpenRelated,
  onClose,
  libraryPath,
  mapStyle,
  onMapStyle,
  stripHeight,
  onStripHeight,
  registerVersionDrop,
  onOpenTree,
  registerLeaveGuard,
  cursorZoom,
  treeDepth,
  profileTreeMode,
  siblingOrder,
  profileTab,
}: Props) {
  const t = useT();
  const [screen, setScreen] = useState<Screen>("list");
  const margin = useCropMargin();
  const attention = useFaceAttention();
  if (focusId) {
    return (
      <PersonProfile
        profileId={profileId}
        personId={focusId}
        margin={margin}
        onBack={onClose}
        onOpen={onOpenRelated}
        libraryPath={libraryPath}
        mapStyle={mapStyle}
        onMapStyle={onMapStyle}
        stripHeight={stripHeight}
        onStripHeight={onStripHeight}
        registerVersionDrop={registerVersionDrop}
        onOpenTree={onOpenTree}
        registerLeaveGuard={registerLeaveGuard}
        cursorZoom={cursorZoom}
        treeDepth={treeDepth}
        profileTreeMode={profileTreeMode}
        siblingOrder={siblingOrder}
        profileTab={profileTab}
      />
    );
  }
  return (
    <div className="people">
      <div className="people-bar">
        <div className="tabs">
          <button
            type="button"
            className={screen === "list" ? "tab active" : "tab"}
            onClick={() => setScreen("list")}
          >
            {t("nav-people")}
          </button>
          <button
            type="button"
            className={screen === "review" ? "tab active" : "tab"}
            onClick={() => setScreen("review")}
          >
            {t("people-review")}
            <AttentionMark
              count={attention?.suggested ?? 0}
              label={t("people-attention-suggested", { count: attention?.suggested ?? 0 })}
            />
          </button>
          <button
            type="button"
            className={screen === "clusters" ? "tab active" : "tab"}
            onClick={() => setScreen("clusters")}
          >
            {t("people-clusters")}
            <AttentionMark
              count={attention?.clusters ?? 0}
              label={t("people-attention-clusters", { count: attention?.clusters ?? 0 })}
            />
          </button>
          <button
            type="button"
            className={screen === "alone" ? "tab active" : "tab"}
            onClick={() => setScreen("alone")}
          >
            {t("people-alone")}
            <AttentionMark
              count={attention?.alone ?? 0}
              label={t("people-attention-alone", { count: attention?.alone ?? 0 })}
            />
          </button>
          <button
            type="button"
            className={screen === "groups" ? "tab active" : "tab"}
            onClick={() => setScreen("groups")}
          >
            {t("nav-groups")}
          </button>
        </div>
        {screen === "list" && (
          <>
            <SizeSlider kind="people" />
            <button
              type="button"
              className="add-person primary"
              aria-label={t("people-new")}
              title={t("people-new")}
              onClick={() => onOpen("new")}
            >
              <AddPersonIcon />
            </button>
          </>
        )}
      </div>
      {screen === "list" && <PeopleList onOpen={onOpen} margin={margin} />}
      {screen === "review" && <Review onOpen={onOpen} margin={margin} />}
      {screen === "clusters" && <Clusters margin={margin} />}
      {screen === "alone" && <AloneFaces margin={margin} onOpen={onOpen} />}
      {screen === "groups" && <GroupsSection />}
    </div>
  );
}

function AttentionMark({ count, label }: { count: number; label: string }) {
  if (count <= 0) return null;
  return (
    <span className="attention-mark" title={label}>
      <span className="attention-count">({count})</span>
      <span className="attention-dot" />
    </span>
  );
}

function useCropMargin(): number {
  const [margin, setMargin] = useState(1.6);
  useEffect(() => {
    let cancelled = false;
    api
      .getFaceSettings()
      .then((value) => {
        if (!cancelled && Number.isFinite(value.cropMargin)) setMargin(value.cropMargin);
      })
      .catch((error: unknown) => console.error("[faces]", error));
    return () => {
      cancelled = true;
    };
  }, []);
  return margin;
}

function PeopleList({ onOpen, margin }: { onOpen: (id: string) => void; margin: number }) {
  const t = useT();
  const { people: cardSize } = usePreviewSizes();
  const { libraryVersion } = useImport();
  const [people, setPeople] = useState<PersonSummary[] | null>(null);
  const [dir, setDir] = useState("");
  const { run, error } = useAction();

  useEffect(() => {
    void run(async () => {
      const view = await api.listPeople();
      setDir(view.thumbnailsDir);
      setPeople(view.items);
    });
  }, [run, libraryVersion]);

  if (error) return <ErrorText error={error} />;
  if (!people) return <p className="muted">{t("loading")}</p>;
  if (people.length === 0) return <p className="muted">{t("people-empty")}</p>;
  return (
    <div className="card-grid" style={cardStyle(cardSize)}>
      {people.map((person) => (
        <button key={person.id} className="preview-card" onClick={() => onOpen(person.id)}>
          <span className="preview-frame">
            {person.avatar ? (
              <FaceCrop
                pictureId={person.avatar.pictureId}
                thumbnailsDir={dir}
                x={person.avatar.x}
                y={person.avatar.y}
                width={person.avatar.width}
                height={person.avatar.height}
                alt=""
                margin={margin}
              />
            ) : (
              <Portrait gender={person.gender} />
            )}
          </span>
          <PersonName person={person} />
          <span className="muted">{t("people-pictures", { count: person.pictureCount })}</span>
        </button>
      ))}
    </div>
  );
}

function Review({ onOpen, margin }: { onOpen: (id: string) => void; margin: number }) {
  const t = useT();
  const { libraryVersion, refresh, faces: faceScan } = useImport();
  const startMatch = faceScan.startMatch;
  const [faces, setFaces] = useState<FaceView[] | null>(null);
  const [dir, setDir] = useState("");
  const { run, error } = useAction();

  useEffect(() => {
    void startMatch();
  }, [startMatch]);

  useEffect(() => {
    let current = true;
    void run(async () => {
      const view = await api.reviewFaces();
      if (!current) return;
      setDir(view.thumbnailsDir);
      setFaces(view.items);
    });
    return () => {
      current = false;
    };
  }, [run, libraryVersion]);

  const { people, thumbnailsDir: peopleDir } = usePeople();
  if (error) return <ErrorText error={error} />;
  if (!faces) return <p className="muted">{t("loading")}</p>;
  if (faces.length === 0) {
    return (
      <p className="muted">
        {t(faceScan.progress?.kind === "match" ? "people-review-matching" : "people-review-empty")}
      </p>
    );
  }
  return (
    <div className="review-list">
      {faces.map((face) => (
        <FaceActionRow
          key={face.id}
          face={face}
          people={people}
          faceDir={dir}
          peopleDir={peopleDir}
          margin={margin}
          onOpen={onOpen}
          onChanged={() => refresh()}
        />
      ))}
    </div>
  );
}

function AloneFaces({ margin, onOpen }: { margin: number; onOpen: (id: string) => void }) {
  const t = useT();
  const { libraryVersion, refresh } = useImport();
  const { people } = usePeople();
  const [faces, setFaces] = useState<FaceView[] | null>(null);
  const [dir, setDir] = useState("");
  const { run, error } = useAction();

  useEffect(() => {
    let current = true;
    void run(async () => {
      const view = await api.aloneFaces();
      if (!current) return;
      setDir(view.thumbnailsDir);
      setFaces(view.items);
    });
    return () => {
      current = false;
    };
  }, [run, libraryVersion]);

  if (error) return <ErrorText error={error} />;
  if (!faces) return <p className="muted">{t("loading")}</p>;
  if (faces.length === 0) return <p className="muted">{t("people-alone-empty")}</p>;
  return (
    <UntaggedFaces
      faces={faces}
      people={people}
      thumbnailsDir={dir}
      margin={margin}
      onOpen={onOpen}
      onChanged={() => refresh()}
    />
  );
}

function Clusters({ margin }: { margin: number }) {
  const t = useT();
  const { libraryVersion, refresh } = useImport();
  const [groups, setGroups] = useState<FaceBox[][] | null>(null);
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const [dir, setDir] = useState("");
  const [names, setNames] = useState<Record<number, NameDraft>>({});
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const { run, error, busy } = useAction();

  useEffect(() => {
    void run(async () => {
      const [clusters, listed] = await Promise.all([api.faceClusters(), api.listPeople()]);
      setDir(clusters.thumbnailsDir);
      setGroups(clusters.items);
      setPeople(listed.items);
    });
  }, [run, libraryVersion]);

  const chosen = (id: string) => picked[id] !== false;
  const nameGroup = (index: number, faces: FaceBox[]) =>
    run(async () => {
      const draft = names[index] ?? EMPTY_NAME;
      const ids = faces.filter((face) => chosen(face.id)).map((face) => face.id);
      const joined = joinedName(draft.given, draft.family);
      if (ids.length === 0 || (!draft.personId && !joined)) return;
      const pickedPerson = draft.personId
        ? people.find((person) => person.id === draft.personId)
        : undefined;
      const person =
        pickedPerson ??
        findNamedPerson(people, draft.given, draft.family) ??
        (await api.savePerson(null, {
          ...emptyDraft(joined),
          givenName: emptyToNull(draft.given),
          familyName: emptyToNull(draft.family),
          nicknames: emptyToNull(draft.nickname) ? [draft.nickname.trim()] : [],
        }));
      await api.nameFaces(ids, person.id);
      refresh();
    });

  if (error) return <ErrorText error={error} />;
  if (!groups) return <p className="muted">{t("loading")}</p>;
  if (groups.length === 0) return <p className="muted">{t("people-clusters-empty")}</p>;
  return (
    <div className="cluster-list">
      {groups.map((faces, index) => {
        const selected = faces.filter((face) => chosen(face.id));
        return (
          <section key={faces.map((face) => face.id).join("-")}>
            <div className="people-grid">
              {faces.map((face) => (
                <button
                  key={face.id}
                  type="button"
                  className={chosen(face.id) ? "face-pick selected" : "face-pick"}
                  onClick={() =>
                    setPicked((current) => ({ ...current, [face.id]: !chosen(face.id) }))
                  }
                >
                  <FaceCrop
                    pictureId={face.pictureId}
                    thumbnailsDir={dir}
                    x={face.x}
                    y={face.y}
                    width={face.width}
                    height={face.height}
                    alt=""
                    margin={margin}
                    preview
                  />
                </button>
              ))}
            </div>
            <div className="field-row">
              <button
                type="button"
                onClick={() =>
                  setPicked((current) => {
                    const next = { ...current };
                    for (const face of faces) next[face.id] = true;
                    return next;
                  })
                }
              >
                {t("people-select-all")}
              </button>
              <span className="muted">{t("people-selected", { count: selected.length })}</span>
              <TagNames
                draft={names[index] ?? EMPTY_NAME}
                people={people}
                thumbnailsDir={dir}
                margin={margin}
                onEdit={(part, value) =>
                  setNames((current) => ({
                    ...current,
                    [index]: { ...(current[index] ?? EMPTY_NAME), [part]: value, personId: null },
                  }))
                }
                onPick={(person) =>
                  void run(async () => {
                    const ids = faces.filter((face) => chosen(face.id)).map((face) => face.id);
                    if (ids.length === 0) return;
                    await api.nameFaces(ids, person.id);
                    refresh();
                  })
                }
              />
              <button
                className="primary"
                disabled={
                  busy ||
                  selected.length === 0 ||
                  (!(names[index] ?? EMPTY_NAME).personId &&
                    !joinedName(
                      (names[index] ?? EMPTY_NAME).given,
                      (names[index] ?? EMPTY_NAME).family,
                    ))
                }
                onClick={() => void nameGroup(index, faces)}
              >
                {t("people-save")}
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}

function wholePictures(faces: FaceBox[]): FaceBox[] {
  const seen = new Set<string>();
  return faces.filter((face) => {
    if (seen.has(face.pictureId)) return false;
    seen.add(face.pictureId);
    return true;
  });
}

function PersonProfile({
  profileId,
  personId,
  margin,
  onBack,
  onOpen,
  libraryPath,
  mapStyle,
  onMapStyle,
  stripHeight,
  onStripHeight,
  registerVersionDrop,
  onOpenTree,
  registerLeaveGuard,
  cursorZoom,
  treeDepth,
  profileTreeMode,
  siblingOrder,
  profileTab,
}: {
  profileId: string;
  personId: string;
  margin: number;
  onBack: () => void;
  onOpen: (id: string) => void;
  libraryPath: string;
  mapStyle: MapStyle;
  onMapStyle: (style: MapStyle) => void;
  stripHeight: number;
  onStripHeight: (height: number, commit: boolean) => void;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenTree: (personId: string) => void;
  registerLeaveGuard: (guard: ((go: () => void) => void) | null) => void;
  cursorZoom: boolean;
  treeDepth: number;
  profileTreeMode: TreeView;
  siblingOrder: SiblingOrder;
  profileTab: ProfileTab;
}) {
  const t = useT();
  const { refresh } = useImport();
  const [person, setPerson] = useState<Person | null>(personId === "new" ? blankPerson() : null);
  const [known, setKnown] = useState<PersonSummary[]>([]);
  const [together, setTogether] = useState<PersonTogether[]>([]);
  const [me, setMe] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pictures, setPictures] = useState<FaceBox[]>([]);
  const [dir, setDir] = useState("");
  const [tab, setTab] = useState<
    "gallery" | "map" | "timeline" | "information" | "tree" | "people"
  >(profileTab);
  const [timeline, setTimeline] = useState<{ dir: string; hits: SearchHit[] } | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [choosingPhoto, setChoosingPhoto] = useState(false);
  const [withPerson, setWithPerson] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{
    pictures: PictureThumb[];
    index: number;
    dir: string;
  } | null>(null);
  const [shownId, setShownId] = useState(personId);
  const [baseline, setBaseline] = useState<string | null>(
    personId === "new" ? editableSnapshot(blankPerson()) : null,
  );
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  if (shownId !== personId) {
    setShownId(personId);
    setTab(profileTab);
    setTimeline(null);
    setChoosingPhoto(false);
    setWithPerson(null);
    setViewer(null);
    setPendingLeave(null);
    setPerson(personId === "new" ? blankPerson() : null);
    setBaseline(personId === "new" ? editableSnapshot(blankPerson()) : null);
    setPictures([]);
    setTogether([]);
  }
  const { pictures: tile } = usePreviewSizes();
  const { run, error, busy } = useAction();

  useEffect(() => {
    void run(async () => {
      setMe(await api.getMe(profileId));
      const listed = await api.listPeople();
      setKnown(listed.items);
      setDir(listed.thumbnailsDir);
      if (personId === "new") return;
      const [loaded, pics, company, found] = await Promise.all([
        api.getPerson(personId),
        api.personPictures(personId),
        api.peopleTogether(personId),
        api.searchPictures({ people: [personId], matchAllPeople: true }),
      ]);
      setPerson(loaded);
      setBaseline(editableSnapshot(loaded));
      setPictures(pics.items);
      setDir(pics.thumbnailsDir);
      setTogether(company.items);
      setTimeline({ dir: found.thumbnailsDir, hits: found.hits });
      setNames(Object.fromEntries(listed.items.map((person) => [person.id, person.displayName])));
    });
  }, [run, personId, profileId]);

  useEffect(() => {
    registerLeaveGuard((go) => {
      if (!person || baseline === null || editableSnapshot(person) === baseline) {
        go();
        return;
      }
      setPendingLeave(() => go);
    });
    return () => registerLeaveGuard(null);
  }, [baseline, person, registerLeaveGuard]);

  if (error) return <ErrorText error={error} />;
  if (!person) return <p className="muted">{t("loading")}</p>;

  const save = () =>
    run(async () => {
      if (!person.id) {
        const match = findNamedPerson(known, person.givenName ?? "", person.familyName ?? "");
        if (match) {
          onOpen(match.id);
          return;
        }
      }
      const saved = await api.savePerson(person.id || null, draftOf(person));
      setPerson(saved);
      setBaseline(editableSnapshot(saved));
      refresh();
      if (personId === "new") onBack();
    });

  const askLeave = (go: () => void) => {
    if (baseline !== null && editableSnapshot(person) === baseline) {
      go();
      return;
    }
    setPendingLeave(() => go);
  };
  const saveAndLeave = () => {
    const go = pendingLeave;
    void run(async () => {
      if (!person.id) {
        const match = findNamedPerson(known, person.givenName ?? "", person.familyName ?? "");
        if (match) {
          setPendingLeave(null);
          onOpen(match.id);
          return;
        }
      }
      const saved = await api.savePerson(person.id || null, draftOf(person));
      setPerson(saved);
      setBaseline(editableSnapshot(saved));
      refresh();
      setPendingLeave(null);
      go?.();
    });
  };

  const profileFace =
    pictures.find((face) => face.id === person.profileFaceId) ?? pictures[0] ?? null;
  const showGallery = person.id && tab === "gallery";
  const showMap = person.id && tab === "map";
  const showTimeline = person.id && tab === "timeline";
  const showPeople = person.id && tab === "people";
  const chooseTab = (next: typeof tab) => {
    setChoosingPhoto(false);
    setTab(next);
  };

  return (
    <div
      className={
        showMap
          ? "person-profile profile-map-page"
          : tab === "tree"
            ? "person-profile profile-tree-page"
            : "person-profile"
      }
    >
      <BackButton onClick={() => askLeave(onBack)} />
      <header className="profile-hero">
        <div className="profile-hero-frame">
          {profileFace ? (
            <FaceCrop
              pictureId={profileFace.pictureId}
              thumbnailsDir={dir}
              x={profileFace.x}
              y={profileFace.y}
              width={profileFace.width}
              height={profileFace.height}
              alt=""
              margin={margin}
            />
          ) : (
            <Portrait gender={person.gender} />
          )}
          {person.id && pictures.length > 0 && (
            <button
              type="button"
              className="profile-photo-edit"
              aria-label={t("people-profile-face")}
              onClick={() => {
                setTab("gallery");
                setChoosingPhoto(true);
              }}
            >
              {t("details-edit")}
            </button>
          )}
        </div>
        <h3>
          <PersonName person={person} />
          {!personLabel(person) && t("people-new")}
        </h3>
        {person.id && <ProfileKinship me={me} personId={person.id} />}
      </header>
      {person.id && (
        <div className="page-tools">
          <div className="tabs">
            <button
              type="button"
              className={tab === "gallery" ? "tab active" : "tab"}
              onClick={() => chooseTab("gallery")}
            >
              {t("people-tab-gallery")}
            </button>
            <button
              type="button"
              className={tab === "map" ? "tab active" : "tab"}
              onClick={() => chooseTab("map")}
            >
              {t("nav-map")}
            </button>
            <button
              type="button"
              className={tab === "timeline" ? "tab active" : "tab"}
              onClick={() => chooseTab("timeline")}
            >
              {t("view-timeline")}
            </button>
            <button
              type="button"
              className={tab === "information" ? "tab active" : "tab"}
              onClick={() => chooseTab("information")}
            >
              {t("people-tab-information")}
            </button>
            <button
              type="button"
              className={tab === "tree" ? "tab active" : "tab"}
              onClick={() => chooseTab("tree")}
            >
              {t("people-tab-tree")}
            </button>
            <button
              type="button"
              className={tab === "people" ? "tab active" : "tab"}
              onClick={() => chooseTab("people")}
            >
              {t("people-tab-people")}
            </button>
          </div>
          {(tab === "gallery" || tab === "timeline") && <SizeSlider kind="pictures" />}
        </div>
      )}
      {(tab === "information" || !person.id) && (
        <div className="settings">
          <label className="field">
            <span>{t("people-given")}</span>
            {person.id ? (
              <input
                value={person.givenName ?? ""}
                onChange={(event) =>
                  setPerson({ ...person, givenName: rawName(event.target.value) })
                }
              />
            ) : (
              <NameField
                part="given"
                value={person.givenName ?? ""}
                people={known}
                thumbnailsDir={dir}
                margin={margin}
                placeholder={t("people-given")}
                onChange={(givenName) => setPerson({ ...person, givenName: rawName(givenName) })}
                onPick={(picked) => askLeave(() => onOpen(picked.id))}
              />
            )}
          </label>
          <label className="field">
            <span>{t("people-family")}</span>
            {person.id ? (
              <input
                value={person.familyName ?? ""}
                onChange={(event) =>
                  setPerson({ ...person, familyName: rawName(event.target.value) })
                }
              />
            ) : (
              <NameField
                part="family"
                value={person.familyName ?? ""}
                people={known}
                thumbnailsDir={dir}
                margin={margin}
                placeholder={t("people-family")}
                onChange={(familyName) =>
                  setPerson({ ...person, familyName: rawName(familyName) })
                }
                onPick={(picked) => askLeave(() => onOpen(picked.id))}
              />
            )}
          </label>
          <label className="field">
            <span>{t("people-maiden")}</span>
            <input
              value={person.maidenName ?? ""}
              onChange={(event) =>
                setPerson({ ...person, maidenName: rawName(event.target.value) })
              }
            />
          </label>
          <label className="field">
            <span>{t("people-nicknames")}</span>
            <input
              value={person.nicknames.join(", ")}
              onChange={(event) =>
                setPerson({
                  ...person,
                  nicknames: event.target.value.split(","),
                })
              }
            />
          </label>
          <label className="field">
            <span>{t("people-gender")}</span>
            <select
              value={person.gender === "other" ? "" : (person.gender ?? "")}
              onChange={(event) =>
                setPerson({
                  ...person,
                  gender: (event.target.value || null) as Person["gender"],
                })
              }
            >
              <option value="">{t("people-gender-none")}</option>
              <option value="female">{t("people-gender-female")}</option>
              <option value="male">{t("people-gender-male")}</option>
            </select>
          </label>
          <LifeDate
            key={`${person.id}-birth`}
            label={t("people-birth")}
            place={person.birthPlace}
            date={person.birth}
            onDate={(birth) => setPerson({ ...person, birth })}
            onPlace={(birthPlace) => setPerson({ ...person, birthPlace })}
          />
          <LifeDate
            key={`${person.id}-death`}
            label={t("people-death")}
            place={person.deathPlace}
            date={person.death}
            onDate={(death) => setPerson({ ...person, death })}
            onPlace={(deathPlace) => setPerson({ ...person, deathPlace })}
          />
          <label className="field profile-wide">
            <span>{t("people-notes")}</span>
            <textarea
              value={person.notes ?? ""}
              onChange={(event) => setPerson({ ...person, notes: emptyToNull(event.target.value) })}
            />
          </label>
          <div className="field-row profile-wide">
            <button
              className="primary"
              disabled={
                busy ||
                (!joinedName(person.givenName, person.familyName) && !person.displayName.trim())
              }
              onClick={() => void save()}
            >
              {t("people-save")}
            </button>
            {person.id && (
              <button
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const next = me === person.id ? null : person.id;
                    await api.setMe(profileId, next);
                    setMe(next);
                    refresh();
                  })
                }
              >
                {t(me === person.id ? "people-me-clear" : "people-me")}
              </button>
            )}
            {person.id && (
              <button className="danger" disabled={busy} onClick={() => setConfirmDelete(true)}>
                {t("people-delete")}
              </button>
            )}
          </div>
          {person.id && (
            <div className="profile-wide">
              <ProfileResidences personId={person.id} />
            </div>
          )}
        </div>
      )}
      {tab === "tree" && person.id && (
        <ProfileFamily
          personId={person.id}
          profileId={profileId}
          meId={me}
          people={known}
          thumbnailsDir={dir}
          onOpen={(id) => askLeave(() => onOpen(id))}
          onOpenTree={(id) => askLeave(() => onOpenTree(id))}
          cursorZoom={cursorZoom}
          treeDepth={treeDepth}
          treeMode={profileTreeMode}
          siblingOrder={siblingOrder}
        />
      )}
      {confirmDelete && person?.id && (
        <ConfirmDialog
          title={t("people-delete")}
          confirmLabel={t("delete-confirm")}
          busy={busy}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() =>
            void run(async () => {
              await api.deletePerson(person.id);
              setConfirmDelete(false);
              refresh();
              onBack();
            })
          }
          body={<p>{t("people-delete-confirm", { name: person.displayName })}</p>}
        />
      )}
      {showTimeline && timeline && person.id && (
        <PersonTimeline
          personId={person.id}
          hits={timeline.hits}
          thumbnailsDir={timeline.dir}
          names={names}
          birth={person.birth}
          onOpen={(id) =>
            askLeave(() => {
              const index = timeline.hits.findIndex((hit) => hit.id === id);
              if (index < 0) return;
              setViewer({ pictures: timeline.hits, index, dir: timeline.dir });
            })
          }
        />
      )}
      {showMap && (
        <MapView
          key={person.id}
          personId={person.id}
          libraryPath={libraryPath}
          mapStyle={mapStyle}
          onMapStyle={onMapStyle}
          stripHeight={stripHeight}
          onStripHeight={onStripHeight}
          registerVersionDrop={registerVersionDrop}
          onOpenPerson={onOpen}
          embedded
        />
      )}
      {showGallery && (
        <>
          {choosingPhoto && (
            <div className="row">
              <span className="muted">{t("people-choose-photo")}</span>
              <button type="button" onClick={() => setChoosingPhoto(false)}>
                {t("cancel")}
              </button>
            </div>
          )}
          {choosingPhoto ? (
            <div className="card-grid" style={cardStyle(tile)}>
              {pictures.map((face) => (
                <button
                  key={face.id}
                  type="button"
                  className={
                    face.id === person.profileFaceId ? "preview-card selected" : "preview-card"
                  }
                  onClick={() =>
                    void run(async () => {
                      await api.setProfileFace(person.id, face.id);
                      setPerson({ ...person, profileFaceId: face.id });
                      setChoosingPhoto(false);
                    })
                  }
                >
                  <span className="preview-frame">
                    <FaceCrop
                      pictureId={face.pictureId}
                      thumbnailsDir={dir}
                      x={face.x}
                      y={face.y}
                      width={face.width}
                      height={face.height}
                      alt=""
                      margin={margin}
                    />
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="recent-grid sized" style={thumbStyle(tile)}>
              {wholePictures(pictures).map((face) => (
                <button
                  key={face.pictureId}
                  type="button"
                  className="tile"
                  onClick={() =>
                    askLeave(() => {
                      const list = wholePictures(pictures).map((item) => ({
                        id: item.pictureId,
                        hasThumbnail: true,
                      }));
                      const index = list.findIndex((item) => item.id === face.pictureId);
                      if (index < 0) return;
                      setViewer({ pictures: list, index, dir });
                    })
                  }
                >
                  <PictureHover
                    pictureId={face.pictureId}
                    thumbnailsDir={dir}
                    x={face.x}
                    y={face.y}
                    width={face.width}
                    height={face.height}
                  >
                    <img src={thumbnailUrl(dir, face.pictureId)} alt="" className="thumb" />
                  </PictureHover>
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {showPeople && withPerson && person?.id && (
        <SharedPictures
          personId={person.id}
          otherId={withPerson}
          libraryPath={libraryPath}
          registerVersionDrop={registerVersionDrop}
          onOpenPerson={(id) => askLeave(() => onOpen(id))}
          onBack={() => setWithPerson(null)}
        />
      )}
      {showPeople &&
        !withPerson &&
        (together.length === 0 ? (
          <p className="muted">{t("people-together-empty")}</p>
        ) : (
          <div className="people-grid">
            {together.map((other) => (
              <div key={other.id} className="person-card">
                <button type="button" onClick={() => setWithPerson(other.id)}>
                  {other.avatar ? (
                    <FaceCrop
                      pictureId={other.avatar.pictureId}
                      thumbnailsDir={dir}
                      x={other.avatar.x}
                      y={other.avatar.y}
                      width={other.avatar.width}
                      height={other.avatar.height}
                      alt=""
                      margin={margin}
                    />
                  ) : (
                    <Portrait gender={other.gender} />
                  )}
                </button>
                <button
                  type="button"
                  className="review-name"
                  onClick={() => askLeave(() => onOpen(other.id))}
                >
                  <PersonName person={other} />
                </button>
                <button type="button" className="muted" onClick={() => setWithPerson(other.id)}>
                  {t("collection-person-tags", { count: other.together })}
                </button>
              </div>
            ))}
          </div>
        ))}
      {pendingLeave && (
        <UnsavedDialog
          busy={busy}
          onSave={saveAndLeave}
          onDiscard={() => {
            const go = pendingLeave;
            setPendingLeave(null);
            go();
          }}
          onStay={() => setPendingLeave(null)}
        />
      )}
      {viewer && (
        <Viewer
          pictures={viewer.pictures}
          startIndex={viewer.index}
          thumbnailsDir={viewer.dir}
          libraryPath={libraryPath}
          registerVersionDrop={registerVersionDrop}
          onOpenPerson={(id) => askLeave(() => onOpen(id))}
          onClose={() => setViewer(null)}
        />
      )}
    </div>
  );
}

function SharedPictures({
  personId,
  otherId,
  libraryPath,
  registerVersionDrop,
  onOpenPerson,
  onBack,
}: {
  personId: string;
  otherId: string;
  libraryPath: string;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenPerson: (id: string) => void;
  onBack: () => void;
}) {
  const t = useT();
  const { pictures } = usePreviewSizes();
  const [view, setView] = useState<SearchView | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    void api.searchPictures({ people: [personId, otherId], matchAllPeople: true }).then((found) => {
      if (!cancelled) setView(found);
    });
    return () => {
      cancelled = true;
    };
  }, [personId, otherId]);
  return (
    <div>
      <BackButton onClick={onBack} />
      {!view ? (
        <p className="muted">{t("loading")}</p>
      ) : view.hits.length === 0 ? (
        <p className="muted">{t("people-together-empty")}</p>
      ) : (
        <div className="recent-grid sized" style={thumbStyle(pictures)}>
          {view.hits.map((hit, index) => (
            <button
              key={hit.id}
              type="button"
              className="tile"
              onClick={() => setViewerIndex(index)}
            >
              <Thumbnail picture={hit} thumbnailsDir={view.thumbnailsDir} />
            </button>
          ))}
        </div>
      )}
      {view && viewerIndex !== null && (
        <Viewer
          pictures={view.hits}
          startIndex={viewerIndex}
          thumbnailsDir={view.thumbnailsDir}
          libraryPath={libraryPath}
          registerVersionDrop={registerVersionDrop}
          onOpenPerson={onOpenPerson}
          onClose={() => setViewerIndex(null)}
        />
      )}
    </div>
  );
}

function LifeDate({
  label,
  date,
  place,
  onDate,
  onPlace,
}: {
  label: string;
  date: PartialDate | null;
  place: string | null;
  onDate: (date: PartialDate | null) => void;
  onPlace: (place: string | null) => void;
}) {
  const t = useT();
  return (
    <div className="field profile-wide">
      <span>{label}</span>
      <div className="field-row life-date-edit">
        <PartialDatePicker
          value={date}
          onChange={onDate}
          maxYear={new Date().getFullYear()}
        />
        <input
          placeholder={t("people-place")}
          value={place ?? ""}
          onChange={(event) => onPlace(emptyToNull(event.target.value))}
        />
      </div>
    </div>
  );
}

function blankPerson(): Person {
  return {
    id: "",
    displayName: "",
    givenName: null,
    familyName: null,
    maidenName: null,
    nicknames: [],
    gender: null,
    birth: null,
    birthPlace: null,
    death: null,
    deathPlace: null,
    notes: null,
    profileFaceId: null,
  };
}

function TagNames({
  draft,
  people,
  thumbnailsDir,
  margin,
  onEdit,
  onPick,
}: {
  draft: NameDraft;
  people: PersonSummary[];
  thumbnailsDir: string;
  margin: number;
  onEdit: (part: "nickname" | "given" | "family", value: string) => void;
  onPick: (person: PersonSummary) => void;
}) {
  const t = useT();
  return (
    <>
      <NameField
        part="nickname"
        value={draft.nickname}
        people={people}
        thumbnailsDir={thumbnailsDir}
        margin={margin}
        placeholder={t("people-nickname")}
        onChange={(value) => onEdit("nickname", value)}
        onPick={onPick}
      />
      <NameField
        part="given"
        value={draft.given}
        people={people}
        thumbnailsDir={thumbnailsDir}
        margin={margin}
        placeholder={t("people-given")}
        onChange={(value) => onEdit("given", value)}
        onPick={onPick}
      />
      <NameField
        part="family"
        value={draft.family}
        people={people}
        thumbnailsDir={thumbnailsDir}
        margin={margin}
        placeholder={t("people-family")}
        onChange={(value) => onEdit("family", value)}
        onPick={onPick}
      />
    </>
  );
}

function editableSnapshot(person: Person): string {
  return JSON.stringify(draftOf(person));
}

function draftOf(person: Person): PersonDraft {
  const givenName = emptyToNull(person.givenName ?? "");
  const familyName = emptyToNull(person.familyName ?? "");
  const joined = joinedName(givenName, familyName);
  return {
    displayName: joined || person.displayName.trim(),
    givenName,
    familyName,
    maidenName: emptyToNull(person.maidenName ?? ""),
    nicknames: person.nicknames.map((name) => name.trim()).filter(Boolean),
    gender: person.gender === "other" ? null : person.gender,
    birth: person.birth,
    birthPlace: emptyToNull(person.birthPlace ?? ""),
    death: person.death,
    deathPlace: emptyToNull(person.deathPlace ?? ""),
    notes: emptyToNull(person.notes ?? ""),
  };
}

function emptyDraft(displayName: string): PersonDraft {
  return { ...draftOf(blankPerson()), displayName };
}

/** Keep spaces while typing; empty string becomes null. */
function rawName(value: string): string | null {
  return value === "" ? null : value;
}

function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function ProfileKinship({ me, personId }: { me: string | null; personId: string }) {
  const t = useT();
  const key = `${me ?? ""}:${personId}`;
  const [shown, setShown] = useState(key);
  const [kinship, setKinship] = useState<Kinship | null>(null);
  if (shown !== key) {
    setShown(key);
    setKinship(null);
  }
  useEffect(() => {
    if (!me || me === personId) return;
    let cancelled = false;
    void api.kinshipBetween(me, personId).then((report) => {
      if (!cancelled) setKinship(report.kinship);
    });
    return () => {
      cancelled = true;
    };
  }, [me, personId]);
  if (!me) return null;
  const label = me === personId ? t("kin-you") : kinship ? kinshipLabel(t, kinship) : null;
  if (!label) return null;
  return <p className="profile-kin">{label}</p>;
}

const TREE_DEPTHS = [1, 2, 3, 4, 5, 6, 8];

const LINK_GROUPS = ["partners", "parents", "children", "siblings"] as const;
type LinkGroup = (typeof LINK_GROUPS)[number];

function ProfileFamily({
  personId,
  profileId,
  meId,
  people,
  thumbnailsDir,
  onOpen,
  onOpenTree,
  cursorZoom,
  treeDepth,
  treeMode,
  siblingOrder,
}: {
  personId: string;
  profileId: string;
  meId: string | null;
  people: PersonSummary[];
  thumbnailsDir: string;
  onOpen: (id: string) => void;
  onOpenTree: (id: string) => void;
  cursorZoom: boolean;
  treeDepth: number;
  treeMode: TreeView;
  siblingOrder: SiblingOrder;
}) {
  const t = useT();
  const { run, error, busy } = useAction();
  const [focusId, setFocusId] = useState(personId);
  const [seenPerson, setSeenPerson] = useState(personId);
  const [mode, setMode] = useState<TreeMode>(treeMode);
  const [depth, setDepth] = useState(treeDepth > 0 ? treeDepth : 2);
  const [everyone, setEveryone] = useState(treeDepth === 0);
  const [partnerOfCenter, setPartnerOfCenter] = useState(false);
  const [showPartners, setShowPartners] = useState(true);
  const [panel, setPanel] = useState<"links" | "settings" | null>(null);
  const [tree, setTree] = useState<Awaited<ReturnType<typeof api.familyTree>> | null>(null);
  const [links, setLinks] = useState<RelationshipView[]>([]);
  const [revision, setRevision] = useState(0);
  const [removing, setRemoving] = useState<RelationshipView | null>(null);
  if (seenPerson !== personId) {
    setSeenPerson(personId);
    setFocusId(personId);
    setTree(null);
    setPanel(null);
  }
  const reload = () => setRevision((current) => current + 1);
  const togglePanel = (next: "links" | "settings") =>
    setPanel((current) => (current === next ? null : next));

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      api.familyTree(focusId, mode, everyone ? 0 : depth, {
        partnerOfCenter,
        showPartners,
      }),
      api.relationshipsOf(personId),
    ]).then(([family, relatives]) => {
      if (cancelled) return;
      setTree(family);
      setLinks(relatives);
    });
    return () => {
      cancelled = true;
    };
  }, [personId, focusId, mode, depth, everyone, partnerOfCenter, showPartners, revision]);

  const byId = new Map(people.map((person) => [person.id, person]));
  const grouped = LINK_GROUPS.map((group) => ({
    group,
    items: links.filter((link) => linkGroupOf(link.role) === group),
  })).filter((entry) => entry.items.length > 0);

  return (
    <div className="profile-tree">
      <div className="profile-tree-stage">
        <div className="profile-tree-board">
          <div className="profile-tree-tools">
            <select
              value={mode}
              title={t("tree-view-hint")}
              onChange={(event) => setMode(event.target.value as TreeMode)}
            >
              {(["hourglass", "full", "ancestors", "descendants"] as const).map((item) => (
                <option key={item} value={item}>
                  {t(`tree-${item}`)}
                </option>
              ))}
            </select>
            <label className="field inline">
              <span>{t("tree-generations")}</span>
              <select
                value={everyone ? "all" : String(depth)}
                onChange={(event) => {
                  if (event.target.value === "all") {
                    setEveryone(true);
                    return;
                  }
                  setEveryone(false);
                  setDepth(Number(event.target.value));
                }}
              >
                {TREE_DEPTHS.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
                <option value="all">{t("tree-generations-all")}</option>
              </select>
            </label>
          </div>
          {tree && (
            <FamilyBoard
              tree={tree}
              thumbnailsDir={thumbnailsDir}
              profileId={profileId}
              meId={meId}
              people={people}
              layout="fill"
              cursorZoom={cursorZoom}
              fit
              siblingOrder={siblingOrder}
              onFocusPerson={setFocusId}
              onOpenPerson={onOpen}
              onChanged={reload}
              zoomBefore={
                <button
                  type="button"
                  className={panel === "links" ? "primary" : undefined}
                  onClick={() => togglePanel("links")}
                >
                  {t("people-links")}
                </button>
              }
              zoomAfter={
                <>
                  <button
                    type="button"
                    className={panel === "settings" ? "primary icon-button" : "icon-button"}
                    aria-label={t("tree-settings")}
                    title={t("tree-settings")}
                    onClick={() => togglePanel("settings")}
                  >
                    <SettingsGearIcon />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={t("tree-open")}
                    title={t("tree-open")}
                    onClick={() => onOpenTree(personId)}
                  >
                    <OpenTreeIcon />
                  </button>
                </>
              }
            />
          )}
        </div>
        {panel === "settings" && (
          <aside className="side-panel">
            <header className="side-panel-header">
              <h3>{t("tree-settings")}</h3>
              <ClosePanelButton onClick={() => setPanel(null)} />
            </header>
            <div className="tree-show-options">
              <label className="check" title={t("tree-show-partners-hint")}>
                <input
                  type="checkbox"
                  checked={showPartners}
                  onChange={(event) => setShowPartners(event.target.checked)}
                />
                <span>{t("tree-show-partners")}</span>
              </label>
              <label className="check" title={t("tree-show-partner-hint")}>
                <input
                  type="checkbox"
                  checked={partnerOfCenter}
                  onChange={(event) => setPartnerOfCenter(event.target.checked)}
                />
                <span>{t("tree-show-partner")}</span>
              </label>
            </div>
          </aside>
        )}
        {panel === "links" && (
          <aside className="side-panel">
            <header className="side-panel-header">
              <h3>{t("people-links")}</h3>
              <ClosePanelButton onClick={() => setPanel(null)} />
            </header>
            {grouped.length === 0 && <p className="muted">{t("tree-empty")}</p>}
            {grouped.map(({ group, items }) => (
              <section key={group} className="profile-link-group">
                <h4>{t(`people-links-${group}`)}</h4>
                <ul className="profile-link-list">
                  {items.map((link) => {
                    const person = byId.get(link.personId);
                    return (
                      <li key={link.id} className="profile-link-row">
                        <button
                          type="button"
                          className="profile-link-person"
                          onClick={() => onOpen(link.personId)}
                        >
                          {person?.avatar ? (
                            <FaceCrop
                              pictureId={person.avatar.pictureId}
                              thumbnailsDir={thumbnailsDir}
                              x={person.avatar.x}
                              y={person.avatar.y}
                              width={person.avatar.width}
                              height={person.avatar.height}
                              alt=""
                            />
                          ) : (
                            <Portrait gender={person?.gender ?? null} />
                          )}
                          <span className="profile-link-text">
                            <span className="profile-link-name">
                              {person ? <PersonName person={person} /> : link.role}
                            </span>
                            <span className="muted">{t(roleKey(link.role))}</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          className="icon-bin"
                          aria-label={t("people-delete")}
                          title={t("people-delete")}
                          onClick={() => setRemoving(link)}
                        >
                          <BinIcon />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            {error && <ErrorText error={error} />}
          </aside>
        )}
      </div>
      {removing && (
        <ConfirmDialog
          title={t("people-links")}
          confirmLabel={t("people-delete")}
          busy={busy}
          onCancel={() => setRemoving(null)}
          onConfirm={() =>
            void run(async () => {
              await api.removeRelationship(removing.id);
              setRemoving(null);
              reload();
            })
          }
          body={
            <p>
              {t("tree-remove", {
                name: byId.get(removing.personId)?.displayName ?? "",
              })}
            </p>
          }
        />
      )}
    </div>
  );
}

function linkGroupOf(role: string): LinkGroup {
  switch (role) {
    case "partner":
      return "partners";
    case "parent":
    case "adoptiveParent":
    case "stepParent":
      return "parents";
    case "child":
    case "adoptiveChild":
    case "stepChild":
      return "children";
    default:
      return "siblings";
  }
}

function ClosePanelButton({ onClick }: { onClick: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      className="picker-close"
      aria-label={t("details-close")}
      title={t("details-close")}
      onClick={onClick}
    >
      <CloseIcon />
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

function SettingsGearIcon() {
  return (
    <svg className="profile-tree-icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function OpenTreeIcon() {
  return (
    <svg className="profile-tree-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 4v7M8 8l4-4 4 4M5 14h14v6H5z" />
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

function ProfileResidences({ personId }: { personId: string }) {
  const t = useT();
  const language = useLanguage();
  const { run, error } = useAction();
  const [homes, setHomes] = useState<Residence[]>([]);
  const [place, setPlace] = useState("");
  const [year, setYear] = useState("");
  const [revision, setRevision] = useState(0);
  const reload = () => setRevision((current) => current + 1);

  useEffect(() => {
    let cancelled = false;
    void api.listResidences(personId).then((residences) => {
      if (!cancelled) setHomes(residences);
    });
    return () => {
      cancelled = true;
    };
  }, [personId, revision]);

  return (
    <div className="profile-residences">
      <h3>{t("people-residences")}</h3>
      {homes.map((home) => (
        <div key={home.id} className="field-row">
          <span>
            {home.place}
            {home.date ? ` (${formatPartialDate(home.date, language, t)})` : ""}
          </span>
          <button
            type="button"
            className="danger"
            onClick={() =>
              void run(async () => {
                await api.removeResidence(home.id);
                reload();
              })
            }
          >
            {t("people-delete")}
          </button>
        </div>
      ))}
      <div className="field-row">
        <input
          value={place}
          placeholder={t("people-residence-place")}
          onChange={(event) => setPlace(event.target.value)}
        />
        <input
          value={year}
          placeholder={t("people-residence-year")}
          onChange={(event) => setYear(event.target.value)}
        />
        <button
          type="button"
          disabled={!place.trim()}
          onClick={() =>
            void run(async () => {
              const parsed = Number(year);
              await api.addResidence(
                personId,
                place.trim(),
                year.trim() && Number.isInteger(parsed)
                  ? { precision: "year", year: parsed }
                  : null,
              );
              setPlace("");
              setYear("");
              reload();
            })
          }
        >
          {t("people-residence-add")}
        </button>
      </div>
      {error && <ErrorText error={error} />}
    </div>
  );
}

function PersonTimeline({
  personId,
  hits,
  thumbnailsDir,
  names,
  birth,
  onOpen,
}: {
  personId: string;
  hits: SearchHit[];
  thumbnailsDir: string;
  names: Record<string, string>;
  birth: PartialDate | null;
  onOpen: (id: string) => void;
}) {
  const t = useT();
  const [markers, setMarkers] = useState<LifeMarker[]>([]);
  useEffect(() => {
    let cancelled = false;
    void api.lifeMarkers(personId).then((items) => {
      if (!cancelled) setMarkers(items);
    });
    return () => {
      cancelled = true;
    };
  }, [personId]);
  return (
    <TimelineView
      hits={hits}
      events={markers.map((marker) => ({
        id: marker.id,
        label: lifeLabel(t, marker),
        date: marker.date,
        end: marker.end,
      }))}
      thumbnailsDir={thumbnailsDir}
      names={names}
      birth={birth}
      onOpen={onOpen}
      onRange={() => undefined}
    />
  );
}

function roleKey(role: string): string {
  switch (role) {
    case "adoptiveParent":
      return "tree-role-adoptive-parent";
    case "adoptiveChild":
      return "tree-role-adoptive-child";
    case "stepParent":
      return "tree-role-step-parent";
    case "stepChild":
      return "tree-role-step-child";
    case "halfSibling":
      return "tree-role-half-sibling";
    default:
      return `tree-role-${role}`;
  }
}

function lifeLabel(t: ReturnType<typeof useT>, marker: LifeMarker): string {
  const name = marker.name ?? "";
  switch (marker.kind) {
    case "birth":
      return name ? t("life-birth-place", { place: name }) : t("life-birth");
    case "death":
      return name ? t("life-death-place", { place: name }) : t("life-death");
    case "marriage":
      return t("life-marriage", { name });
    case "separation":
      return t("life-separation", { name });
    case "child":
      return t("life-child", { name });
    case "move":
      return t("life-move", { place: name });
    default:
      return name || t("life-event");
  }
}
