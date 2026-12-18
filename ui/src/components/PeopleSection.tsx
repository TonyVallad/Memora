import { useEffect, useState } from "react";

import {
  api,
  type FaceBox,
  type FaceView,
  type PartialDate,
  type Person,
  type PersonDraft,
  type MapStyle,
  type Kinship,
  type LifeMarker,
  type PersonSummary,
  type PersonTogether,
  type RelationshipView,
  type Residence,
  type SearchHit,
} from "../api";
import { formatPartialDate } from "../dates";
import { kinshipLabel } from "../kinship";
import { useLanguage, useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { findNamedPerson, joinedName, personLabel } from "../personLabel";
import { thumbnailUrl } from "../thumbnails";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { FamilyBoard } from "./FamilyBoard";
import { GroupsSection } from "./GroupsSection";
import { TimelineView } from "./TimelineView";
import { rememberView } from "./ViewModeBar";
import { MapView } from "./MapSection";
import { FaceCrop } from "./FaceCrop";
import { FaceAttention } from "./FaceStatus";
import { NameField } from "./NameField";
import { PersonName } from "./PersonName";

type Screen = "list" | "review" | "clusters" | "groups";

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
  /** Opens a picture from a profile gallery. */
  onOpenPicture: (pictureId: string) => void;
  onOpenTree: (personId: string) => void;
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
  onOpenPicture,
  onOpenTree,
}: Props) {
  const t = useT();
  const [screen, setScreen] = useState<Screen>("list");
  const margin = useCropMargin();
  if (focusId) {
    return (
      <PersonProfile
        profileId={profileId}
        personId={focusId}
        margin={margin}
        onBack={onClose}
        onOpen={onOpenRelated}
        onOpenPicture={onOpenPicture}
        libraryPath={libraryPath}
        mapStyle={mapStyle}
        onMapStyle={onMapStyle}
        stripHeight={stripHeight}
        onStripHeight={onStripHeight}
        registerVersionDrop={registerVersionDrop}
        onOpenTree={onOpenTree}
      />
    );
  }
  return (
    <div className="people">
      <FaceAttention
        onReview={() => {
          setScreen("review");
        }}
      />
      <div className="viewer-toolbar">
        <button className={screen === "list" ? "primary" : ""} onClick={() => setScreen("list")}>
          {t("nav-people")}
        </button>
        <button
          className={screen === "review" ? "primary" : ""}
          onClick={() => setScreen("review")}
        >
          {t("people-review")}
        </button>
        <button
          className={screen === "clusters" ? "primary" : ""}
          onClick={() => setScreen("clusters")}
        >
          {t("people-clusters")}
        </button>
        <button
          className={screen === "groups" ? "primary" : ""}
          onClick={() => setScreen("groups")}
        >
          {t("nav-groups")}
        </button>
        <button onClick={() => onOpen("new")}>{t("people-new")}</button>
      </div>
      {screen === "list" && <PeopleList onOpen={onOpen} margin={margin} />}
      {screen === "review" && <Review onOpen={onOpen} margin={margin} />}
      {screen === "clusters" && <Clusters margin={margin} />}
      {screen === "groups" && <GroupsSection />}
    </div>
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
    <div className="people-grid">
      {people.map((person) => (
        <button key={person.id} className="person-card" onClick={() => onOpen(person.id)}>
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
            <div className="thumb placeholder" />
          )}
          <span>
            <PersonName person={person} />
          </span>
          <span className="muted">{t("people-pictures", { count: person.pictureCount })}</span>
        </button>
      ))}
    </div>
  );
}

function Review({ onOpen, margin }: { onOpen: (id: string) => void; margin: number }) {
  const t = useT();
  const { libraryVersion, refresh } = useImport();
  const [faces, setFaces] = useState<FaceView[] | null>(null);
  const [dir, setDir] = useState("");
  const { run, error, busy } = useAction();

  useEffect(() => {
    void run(async () => {
      const view = await api.reviewFaces();
      setDir(view.thumbnailsDir);
      setFaces(view.items);
    });
  }, [run, libraryVersion]);

  if (error) return <ErrorText error={error} />;
  if (!faces) return <p className="muted">{t("loading")}</p>;
  if (faces.length === 0) return <p className="muted">{t("people-review-empty")}</p>;
  return (
    <div className="review-list">
      {faces.map((face) => (
        <div key={face.id} className="review-row">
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
          <div className="grow">
            <strong>{face.personName ?? t("people-unknown")}</strong>
            {face.personId && (
              <button className="link" onClick={() => onOpen(face.personId!)}>
                {t("people-open")}
              </button>
            )}
          </div>
          {face.personId && (
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await api.confirmFace(face.id, face.personId!);
                  refresh();
                })
              }
            >
              {t("people-confirm")}
            </button>
          )}
          <button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await api.rejectFace(face.id);
                refresh();
              })
            }
          >
            {t("people-reject")}
          </button>
        </div>
      ))}
    </div>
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

function PersonProfile({
  profileId,
  personId,
  margin,
  onBack,
  onOpen,
  onOpenPicture,
  libraryPath,
  mapStyle,
  onMapStyle,
  stripHeight,
  onStripHeight,
  registerVersionDrop,
  onOpenTree,
}: {
  profileId: string;
  personId: string;
  margin: number;
  onBack: () => void;
  onOpen: (id: string) => void;
  onOpenPicture: (pictureId: string) => void;
  libraryPath: string;
  mapStyle: MapStyle;
  onMapStyle: (style: MapStyle) => void;
  stripHeight: number;
  onStripHeight: (height: number, commit: boolean) => void;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenTree: (personId: string) => void;
}) {
  const t = useT();
  const { refresh } = useImport();
  const [person, setPerson] = useState<Person | null>(personId === "new" ? blankPerson() : null);
  const [known, setKnown] = useState<PersonSummary[]>([]);
  const [together, setTogether] = useState<PersonTogether[]>([]);
  const [me, setMe] = useState<string | null>(null);
  const [pictures, setPictures] = useState<FaceBox[]>([]);
  const [dir, setDir] = useState("");
  const [crops, setCrops] = useState(true);
  const [tab, setTab] = useState<"gallery" | "map" | "timeline" | "information" | "people">(
    "gallery",
  );
  const [timeline, setTimeline] = useState<{ dir: string; hits: SearchHit[] } | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [choosingPhoto, setChoosingPhoto] = useState(false);
  const [shownId, setShownId] = useState(personId);
  if (shownId !== personId) {
    setShownId(personId);
    setTab("gallery");
    setTimeline(null);
    setChoosingPhoto(false);
    setPerson(personId === "new" ? blankPerson() : null);
    setPictures([]);
    setTogether([]);
  }
  const { run, error, busy } = useAction();

  useEffect(() => {
    void run(async () => {
      setMe(await api.getMe(profileId));
      const listed = await api.listPeople();
      setKnown(listed.items);
      setDir(listed.thumbnailsDir);
      if (personId === "new") return;
      const [loaded, pics, company, found, modes] = await Promise.all([
        api.getPerson(personId),
        api.personPictures(personId),
        api.peopleTogether(personId),
        api.searchPictures({ people: [personId], matchAllPeople: true }),
        api.viewModes(profileId),
      ]);
      setPerson(loaded);
      setPictures(pics.items);
      setDir(pics.thumbnailsDir);
      setTogether(company.items);
      setTimeline({ dir: found.thumbnailsDir, hits: found.hits });
      setNames(Object.fromEntries(listed.items.map((person) => [person.id, person.displayName])));
      const saved = modes.person;
      if (saved === "map") setTab("map");
      if (saved === "timeline") setTab("timeline");
      if (saved === "grid") setTab("gallery");
    });
  }, [run, personId, profileId]);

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
      refresh();
      if (personId === "new") onBack();
    });

  const profileFace =
    pictures.find((face) => face.id === person.profileFaceId) ?? pictures[0] ?? null;
  const showGallery = person.id && tab === "gallery";
  const showMap = person.id && tab === "map";
  const showTimeline = person.id && tab === "timeline";
  const showPeople = person.id && tab === "people";
  const chooseTab = (next: typeof tab) => {
    setChoosingPhoto(false);
    setTab(next);
    if (person.id && (next === "gallery" || next === "map" || next === "timeline")) {
      rememberView(profileId, "person", next === "gallery" ? "grid" : next);
    }
  };

  return (
    <div className={showMap ? "person-profile profile-map-page" : "person-profile"}>
      <header className="profile-hero">
        <button className="profile-close" onClick={onBack} aria-label={t("people-close")}>
          ×
        </button>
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
            <div className="thumb placeholder profile-hero-photo" />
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
        <div className="viewer-toolbar profile-tabs">
          <button
            className={tab === "gallery" ? "primary" : ""}
            onClick={() => chooseTab("gallery")}
          >
            {t("people-tab-gallery")}
          </button>
          <button className={tab === "map" ? "primary" : ""} onClick={() => chooseTab("map")}>
            {t("nav-map")}
          </button>
          <button
            className={tab === "timeline" ? "primary" : ""}
            onClick={() => chooseTab("timeline")}
          >
            {t("view-timeline")}
          </button>
          <button
            className={tab === "information" ? "primary" : ""}
            onClick={() => chooseTab("information")}
          >
            {t("people-tab-information")}
          </button>
          <button className={tab === "people" ? "primary" : ""} onClick={() => chooseTab("people")}>
            {t("people-tab-people")}
          </button>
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
                  setPerson({ ...person, givenName: emptyToNull(event.target.value) })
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
                onChange={(givenName) =>
                  setPerson({ ...person, givenName: emptyToNull(givenName) })
                }
                onPick={(picked) => onOpen(picked.id)}
              />
            )}
          </label>
          <label className="field">
            <span>{t("people-family")}</span>
            {person.id ? (
              <input
                value={person.familyName ?? ""}
                onChange={(event) =>
                  setPerson({ ...person, familyName: emptyToNull(event.target.value) })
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
                  setPerson({ ...person, familyName: emptyToNull(familyName) })
                }
                onPick={(picked) => onOpen(picked.id)}
              />
            )}
          </label>
          <label className="field">
            <span>{t("people-maiden")}</span>
            <input
              value={person.maidenName ?? ""}
              onChange={(event) =>
                setPerson({ ...person, maidenName: emptyToNull(event.target.value) })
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
                  nicknames: event.target.value
                    .split(",")
                    .map((name) => name.trim())
                    .filter(Boolean),
                })
              }
            />
          </label>
          <label className="field">
            <span>{t("people-gender")}</span>
            <select
              value={person.gender ?? ""}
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
              <option value="other">{t("people-gender-other")}</option>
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
                  })
                }
              >
                {t(me === person.id ? "people-me-clear" : "people-me")}
              </button>
            )}
            {person.id && (
              <button
                disabled={busy}
                onClick={() => {
                  if (!window.confirm(t("people-delete-confirm", { name: person.displayName })))
                    return;
                  void run(async () => {
                    await api.deletePerson(person.id);
                    refresh();
                    onBack();
                  });
                }}
              >
                {t("people-delete")}
              </button>
            )}
          </div>
          {person.id && (
            <ProfileFamily
              personId={person.id}
              profileId={profileId}
              meId={me}
              people={known}
              thumbnailsDir={dir}
              onOpen={onOpen}
              onOpenTree={onOpenTree}
            />
          )}
        </div>
      )}
      {showTimeline && timeline && person.id && (
        <PersonTimeline
          personId={person.id}
          hits={timeline.hits}
          thumbnailsDir={timeline.dir}
          names={names}
          birth={person.birth}
          onOpen={onOpenPicture}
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
          <div className="viewer-toolbar">
            <button className={crops ? "primary" : ""} onClick={() => setCrops(true)}>
              {t("people-crops")}
            </button>
            <button className={crops ? "" : "primary"} onClick={() => setCrops(false)}>
              {t("people-full")}
            </button>
            {choosingPhoto && (
              <>
                <span className="muted">{t("people-choose-photo")}</span>
                <button type="button" onClick={() => setChoosingPhoto(false)}>
                  {t("cancel")}
                </button>
              </>
            )}
          </div>
          <div className="people-grid">
            {pictures.map((face) => (
              <button
                key={face.id}
                className={
                  choosingPhoto && face.id === person.profileFaceId
                    ? "person-card face-pick selected"
                    : "person-card"
                }
                onClick={() => {
                  if (!choosingPhoto) {
                    onOpenPicture(face.pictureId);
                    return;
                  }
                  void run(async () => {
                    await api.setProfileFace(person.id, face.id);
                    setPerson({ ...person, profileFaceId: face.id });
                    setChoosingPhoto(false);
                  });
                }}
              >
                {crops ? (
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
                ) : (
                  <img src={thumbnailUrl(dir, face.pictureId)} alt="" className="thumb" />
                )}
              </button>
            ))}
          </div>
        </>
      )}
      {showPeople &&
        (together.length === 0 ? (
          <p className="muted">{t("people-together-empty")}</p>
        ) : (
          <div className="people-grid">
            {together.map((other) => (
              <button key={other.id} className="person-card" onClick={() => onOpen(other.id)}>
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
                  <div className="thumb placeholder" />
                )}
                <span>
                  <PersonName person={other} /> ({other.together})
                </span>
              </button>
            ))}
          </div>
        ))}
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
  const language = useLanguage();
  const [editing, setEditing] = useState(false);
  const year = date ? ("decade" in date ? date.decade : date.year) : "";
  const month = date && "month" in date ? date.month : "";
  const day = date && "day" in date ? date.day : "";
  const change = (nextYear: string, nextMonth: string, nextDay: string) => {
    const y = Number(nextYear);
    if (!nextYear || !Number.isInteger(y)) return onDate(null);
    if (!nextMonth) return onDate({ precision: "year", year: y });
    const m = Number(nextMonth);
    if (!nextDay) return onDate({ precision: "month", year: y, month: m });
    onDate({ precision: "day", year: y, month: m, day: Number(nextDay) });
  };
  const summary = date
    ? [formatPartialDate(date, language, t), place].filter(Boolean).join(" · ")
    : (place ?? t("people-date-unknown"));
  return (
    <div className="field profile-wide">
      <span>{label}</span>
      {editing ? (
        <div className="field-row">
          <input
            inputMode="numeric"
            placeholder={t("people-year")}
            value={year}
            onChange={(event) => change(event.target.value, String(month), String(day))}
          />
          <input
            inputMode="numeric"
            placeholder={t("people-month")}
            value={month}
            onChange={(event) => change(String(year), event.target.value, String(day))}
          />
          <input
            inputMode="numeric"
            placeholder={t("people-day")}
            value={day}
            onChange={(event) => change(String(year), String(month), event.target.value)}
          />
          <input
            placeholder={t("people-place")}
            value={place ?? ""}
            onChange={(event) => onPlace(emptyToNull(event.target.value))}
          />
          <button type="button" onClick={() => setEditing(false)}>
            {t("people-date-done")}
          </button>
        </div>
      ) : (
        <div className="life-date">
          <span className={date || place ? undefined : "muted"}>{summary}</span>
          <button type="button" onClick={() => setEditing(true)}>
            {t("details-edit")}
          </button>
        </div>
      )}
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

function draftOf(person: Person): PersonDraft {
  const joined = joinedName(person.givenName, person.familyName);
  return {
    displayName: joined || person.displayName,
    givenName: person.givenName,
    familyName: person.familyName,
    maidenName: person.maidenName,
    nicknames: person.nicknames,
    gender: person.gender,
    birth: person.birth,
    birthPlace: person.birthPlace,
    death: person.death,
    deathPlace: person.deathPlace,
    notes: person.notes,
  };
}

function emptyDraft(displayName: string): PersonDraft {
  return { ...draftOf(blankPerson()), displayName };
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

function ProfileFamily({
  personId,
  profileId,
  meId,
  people,
  thumbnailsDir,
  onOpen,
  onOpenTree,
}: {
  personId: string;
  profileId: string;
  meId: string | null;
  people: PersonSummary[];
  thumbnailsDir: string;
  onOpen: (id: string) => void;
  onOpenTree: (id: string) => void;
}) {
  const t = useT();
  const language = useLanguage();
  const { run, error } = useAction();
  const [tree, setTree] = useState<Awaited<ReturnType<typeof api.familyTree>> | null>(null);
  const [links, setLinks] = useState<RelationshipView[]>([]);
  const [homes, setHomes] = useState<Residence[]>([]);
  const [place, setPlace] = useState("");
  const [year, setYear] = useState("");
  const [revision, setRevision] = useState(0);
  const reload = () => setRevision((current) => current + 1);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      api.familyTree(personId, "cropped", 2),
      api.relationshipsOf(personId),
      api.listResidences(personId),
    ]).then(([family, relatives, residences]) => {
      if (cancelled) return;
      setTree(family);
      setLinks(relatives);
      setHomes(residences);
    });
    return () => {
      cancelled = true;
    };
  }, [personId, revision]);

  const names = new Map(people.map((person) => [person.id, person.displayName]));

  return (
    <div className="profile-family">
      {tree && (
        <>
          <FamilyBoard
            tree={tree}
            thumbnailsDir={thumbnailsDir}
            profileId={profileId}
            meId={meId}
            people={people}
            compact
            onOpenPerson={onOpen}
            onChanged={reload}
          />
          <button type="button" onClick={() => onOpenTree(personId)}>
            {t("tree-open")}
          </button>
        </>
      )}
      <h3>{t("people-links")}</h3>
      {links.length === 0 && <p className="muted">{t("tree-empty")}</p>}
      {links.map((link) => (
        <div key={link.id} className="field-row">
          <button type="button" onClick={() => onOpen(link.personId)}>
            {names.get(link.personId) ?? link.role}
          </button>
          <span className="muted">{t(roleKey(link.role))}</span>
          <button
            type="button"
            onClick={() => {
              const name = names.get(link.personId) ?? "";
              if (!window.confirm(t("tree-remove", { name }))) return;
              void run(async () => {
                await api.removeRelationship(link.id);
                reload();
              });
            }}
          >
            {t("people-delete")}
          </button>
        </div>
      ))}
      <h3>{t("people-residences")}</h3>
      {homes.map((home) => (
        <div key={home.id} className="field-row">
          <span>
            {home.place}
            {home.date ? ` (${formatPartialDate(home.date, language, t)})` : ""}
          </span>
          <button
            type="button"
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
