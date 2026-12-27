import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

import {
  api,
  type FaceBox,
  type FaceView,
  type PartialDate,
  type PeopleGroup,
  type PeopleListGroup,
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
  type PersonAlbumBoard,
  type SearchHit,
  type SearchView,
  type UserProfile,
} from "../api";
import { formatAlbumDateRange, formatPartialDate } from "../dates";
import { kinshipLabel } from "../kinship";
import { useLanguage, useT, type Translate } from "../i18n";
import { useImport } from "../import/ImportProvider";
import {
  BackButton,
  cardStyle,
  faceReviewStyle,
  SizeSlider,
  usePreviewSizes,
} from "../previewSize";
import { findNamedPerson, joinedName, personLabel } from "../personLabel";
import { usePickerHold } from "../pickerHold";
import { useAction } from "../useAction";
import { ConfirmDialog, UnsavedDialog } from "./ConfirmDialog";
import { ErrorText } from "./ErrorText";
import { FamilyBoard } from "./FamilyBoard";
import { GroupsSection } from "./GroupsSection";
import { PartialDatePicker } from "./PartialDatePicker";
import { TimelineView } from "./TimelineView";
import { MapView } from "./MapSection";
import { cropThumb, FaceCrop } from "./FaceCrop";
import { ProfileCrop } from "./ProfileCrop";
import { Portrait } from "./Portrait";
import { FaceActionRow } from "./FaceActionRow";
import { GalleryBatchBar } from "./GalleryBatchBar";
import { toggleGroupSelection } from "./gallerySelection";
import { AlbumCover } from "./AlbumCover";
import { PersonAlbums, PersonSubalbumCards } from "./PersonAlbums";
import { GalleryGroupToggles } from "./GalleryGroupToggles";
import { dayGroupKey, PictureGallery } from "./PictureGallery";
import { UntaggedFaces, Viewer } from "./Viewer";
import { AddPersonIcon } from "./AddPersonIcon";
import { NameField, usePeople } from "./NameField";
import { PersonName } from "./PersonName";

type Screen = "list" | "review" | "clusters" | "alone" | "groups";

interface ProfilePageCache {
  person: Person;
  pictures: FaceBox[];
  together: PersonTogether[];
  timeline: { dir: string; hits: SearchHit[] };
  albumBoard: PersonAlbumBoard;
  known: PersonSummary[];
  names: Record<string, string>;
  dir: string;
  me: string | null;
  pins: string[];
}

const profilePageCache = new Map<string, ProfilePageCache>();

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
  showKinship: boolean;
  profileTab: ProfileTab;
  onOpenAlbum: (albumId: string) => void;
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
  showKinship,
  profileTab,
  onOpenAlbum,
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
        showKinship={showKinship}
        profileTab={profileTab}
        onOpenAlbum={onOpenAlbum}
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
          </button>
          <button
            type="button"
            className={screen === "clusters" ? "tab active" : "tab"}
            onClick={() => setScreen("clusters")}
          >
            {t("people-clusters")}
          </button>
          <button
            type="button"
            className={screen === "alone" ? "tab active" : "tab"}
            onClick={() => setScreen("alone")}
          >
            {t("people-alone")}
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
      {screen === "list" && <PeopleList profileId={profileId} onOpen={onOpen} margin={margin} />}
      {screen === "review" && <Review onOpen={onOpen} margin={margin} />}
      {screen === "clusters" && <Clusters margin={margin} />}
      {screen === "alone" && <AloneFaces margin={margin} onOpen={onOpen} />}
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

function PeopleList({
  profileId,
  onOpen,
  margin,
}: {
  profileId: string;
  onOpen: (id: string) => void;
  margin: number;
}) {
  const t = useT();
  const { people: cardSize } = usePreviewSizes();
  const { libraryVersion } = useImport();
  const [people, setPeople] = useState<PersonSummary[] | null>(null);
  const [groups, setGroups] = useState<PeopleGroup[]>([]);
  const [pins, setPins] = useState<string[]>([]);
  const [familyIds, setFamilyIds] = useState<Set<string>>(new Set());
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [mePersonId, setMePersonId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [dir, setDir] = useState("");
  const { run, error } = useAction();

  useEffect(() => {
    void run(async () => {
      const status = await api.getStatus();
      const found = status.profiles.find((item) => item.id === profileId) ?? null;
      setProfile(found);
      const [view, listedGroups, listedPins] = await Promise.all([
        api.listPeople(),
        api.listGroups(),
        api.listPersonPins(profileId),
      ]);
      setDir(view.thumbnailsDir);
      setPeople(view.items);
      setGroups(listedGroups);
      setPins(listedPins);

      const me = await api.getMe(profileId);
      setMePersonId(me);
      if (!me || !found) {
        setFamilyIds(new Set());
        return;
      }
      const tree = await api.familyTree(me, "full", 0, {
        showPartners: found.treeShowPartners ?? true,
        partnerOfCenter: found.treeShowPartnerFamily ?? false,
      });
      setFamilyIds(new Set(tree.people.map((person) => person.id)));
    });
  }, [run, libraryVersion, profileId]);

  const groupMode: PeopleListGroup =
    profile?.peopleListGroup === "groups" || profile?.peopleListGroup === "none"
      ? profile.peopleListGroup
      : "letter";
  const showDeceased = profile?.peopleShowDeceased ?? false;
  const searching = query.trim().length > 0;

  const visible = useMemo(() => {
    if (!people) return [];
    return people.filter((person) => {
      if (!personMatchesQuery(person, query)) return false;
      if (!searching && !showDeceased && person.deceased) return false;
      return true;
    });
  }, [people, query, searching, showDeceased]);

  const sections = useMemo(
    () => buildPeopleSections(visible, groupMode, pins, familyIds, groups, mePersonId),
    [visible, groupMode, pins, familyIds, groups, mePersonId],
  );

  const setGroupMode = (next: PeopleListGroup) => {
    void api.setPeopleListGroup(profileId, next).then(setProfile);
  };

  const setShowDeceased = (next: boolean) => {
    void api.setPeopleShowDeceased(profileId, next).then(setProfile);
  };

  if (error) return <ErrorText error={error} />;
  if (!people) return <p className="muted">{t("loading")}</p>;
  if (people.length === 0) return <p className="muted">{t("people-empty")}</p>;

  return (
    <div className="people-list">
      <div className="people-list-tools">
        <div className="people-search">
          <input
            type="search"
            value={query}
            placeholder={t("people-search")}
            aria-label={t("people-search")}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query && (
            <button
              type="button"
              className="icon-button people-search-clear"
              aria-label={t("people-search-clear")}
              title={t("people-search-clear")}
              onClick={() => setQuery("")}
            >
              <ClearIcon />
            </button>
          )}
        </div>
        <label className="check people-deceased-toggle" title={t("people-show-deceased-tip")}>
          <input
            type="checkbox"
            checked={showDeceased}
            onChange={(event) => setShowDeceased(event.target.checked)}
          />
          <span>{t("people-show-deceased")}</span>
        </label>
        <div className="people-group-modes" role="group" aria-label={t("people-group-mode")}>
          <button
            type="button"
            className={groupMode === "letter" ? "icon-button primary" : "icon-button"}
            aria-label={t("people-group-letter")}
            title={t("people-group-letter")}
            aria-pressed={groupMode === "letter"}
            onClick={() => setGroupMode("letter")}
          >
            <LetterGroupIcon />
          </button>
          <button
            type="button"
            className={groupMode === "groups" ? "icon-button primary" : "icon-button"}
            aria-label={t("people-group-saved")}
            title={t("people-group-saved")}
            aria-pressed={groupMode === "groups"}
            onClick={() => setGroupMode("groups")}
          >
            <SavedGroupIcon />
          </button>
          <button
            type="button"
            className={groupMode === "none" ? "icon-button primary" : "icon-button"}
            aria-label={t("people-group-none")}
            title={t("people-group-none")}
            aria-pressed={groupMode === "none"}
            onClick={() => setGroupMode("none")}
          >
            <FlatGroupIcon />
          </button>
        </div>
      </div>
      {visible.length === 0 ? (
        <p className="muted">{t("people-search-empty")}</p>
      ) : (
        sections.map((section) => {
          const closed = collapsed[section.key] === true;
          const title = peopleSectionTitle(section.title, t);
          return (
            <section key={section.key} className="people-section">
              {title && (
                <button
                  type="button"
                  className="people-section-head"
                  aria-expanded={!closed}
                  onClick={() =>
                    setCollapsed((current) => ({ ...current, [section.key]: !closed }))
                  }
                >
                  <span className={closed ? "gallery-chevron" : "gallery-chevron open"}>▸</span>
                  <span>{title}</span>
                  <span className="muted">{section.people.length}</span>
                </button>
              )}
              {!closed && (
                <div className="card-grid" style={cardStyle(cardSize)}>
                  {section.people.map((person) => (
                    <PersonCard
                      key={`${section.key}:${person.id}`}
                      person={person}
                      dir={dir}
                      margin={margin}
                      pinned={pins.includes(person.id)}
                      isMe={person.id === mePersonId}
                      onOpen={onOpen}
                    />
                  ))}
                </div>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}

function PersonCard({
  person,
  dir,
  margin,
  pinned,
  isMe,
  onOpen,
}: {
  person: PersonSummary;
  dir: string;
  margin: number;
  pinned: boolean;
  isMe: boolean;
  onOpen: (id: string) => void;
}) {
  const t = useT();
  return (
    <button type="button" className="preview-card" onClick={() => onOpen(person.id)}>
      <span className="preview-frame">
        {person.avatar ? (
          <ProfileCrop
            personId={person.id}
            avatar={person.avatar}
            thumbnailsDir={dir}
            margin={margin}
          />
        ) : (
          <Portrait gender={person.gender} />
        )}
        {isMe ? (
          <span className="person-me-mark">{t("people-me-badge")}</span>
        ) : (
          pinned && (
            <span className="person-pin-mark" aria-hidden="true">
              ★
            </span>
          )
        )}
      </span>
      <PersonName person={person} />
      <span className="muted">{t("people-pictures", { count: person.pictureCount })}</span>
    </button>
  );
}

interface PeopleSectionGroup {
  key: string;
  title: string | null;
  people: PersonSummary[];
}

function buildPeopleSections(
  people: PersonSummary[],
  mode: PeopleListGroup,
  pins: string[],
  familyIds: Set<string>,
  groups: PeopleGroup[],
  mePersonId: string | null,
): PeopleSectionGroup[] {
  const byId = new Map(people.map((person) => [person.id, person]));
  const favorites = pins
    .map((id) => byId.get(id))
    .filter((person): person is PersonSummary => !!person && person.id !== mePersonId);

  if (mode === "none") {
    return [{ key: "all", title: null, people }];
  }
  if (mode === "letter") {
    const sections: PeopleSectionGroup[] = [];
    if (favorites.length > 0) {
      sections.push({ key: "favorites", title: "favorites", people: favorites });
    }
    const buckets = new Map<string, PersonSummary[]>();
    for (const person of people) {
      const key = letterKey(person.displayName);
      const list = buckets.get(key) ?? [];
      list.push(person);
      buckets.set(key, list);
    }
    for (const key of [...buckets.keys()].sort((a, b) => {
      if (a === "#") return 1;
      if (b === "#") return -1;
      return a.localeCompare(b);
    })) {
      sections.push({
        key: `letter:${key}`,
        title: key,
        people: buckets.get(key) ?? [],
      });
    }
    return sections;
  }

  const used = new Set<string>();
  const sections: PeopleSectionGroup[] = [];

  if (favorites.length > 0) {
    for (const person of favorites) used.add(person.id);
    sections.push({ key: "favorites", title: "favorites", people: favorites });
  }

  const family = people.filter((person) => familyIds.has(person.id));
  if (family.length > 0) {
    for (const person of family) used.add(person.id);
    sections.push({ key: "family", title: "family", people: family });
  }

  for (const group of groups) {
    const members = group.members
      .map((id) => byId.get(id))
      .filter((person): person is PersonSummary => !!person);
    if (members.length === 0) continue;
    for (const person of members) used.add(person.id);
    sections.push({ key: `group:${group.id}`, title: group.name, people: members });
  }

  const ungrouped = people.filter((person) => !used.has(person.id));
  if (ungrouped.length > 0) {
    sections.push({ key: "ungrouped", title: "ungrouped", people: ungrouped });
  }
  return sections;
}

function letterKey(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "#";
  const ch = trimmed[0]!.toLocaleUpperCase();
  if (ch >= "A" && ch <= "Z") return ch;
  if (/^\p{L}/u.test(ch)) return ch;
  return "#";
}

function personMatchesQuery(person: PersonSummary, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  const parts = [
    person.displayName,
    person.givenName ?? "",
    person.familyName ?? "",
    ...person.nicknames,
  ];
  return parts.join(" ").toLocaleLowerCase().includes(needle);
}

function peopleSectionTitle(title: string | null, t: Translate): string | null {
  if (!title) return null;
  if (title === "favorites") return t("people-section-favorites");
  if (title === "family") return t("people-section-family");
  if (title === "ungrouped") return t("people-section-ungrouped");
  return title;
}

function ClearIcon() {
  return (
    <PeopleToolIcon>
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </PeopleToolIcon>
  );
}

function LetterGroupIcon() {
  return (
    <svg className="gallery-tool-icon" viewBox="0 0 24 24" aria-hidden="true">
      <text x="12" y="17" textAnchor="middle" fontSize="14" fontWeight="700" fill="currentColor">
        A
      </text>
    </svg>
  );
}

function SavedGroupIcon() {
  return (
    <PeopleToolIcon>
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </PeopleToolIcon>
  );
}

function FlatGroupIcon() {
  return (
    <PeopleToolIcon>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </PeopleToolIcon>
  );
}

function PeopleToolIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="gallery-tool-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

function Review({ onOpen, margin }: { onOpen: (id: string) => void; margin: number }) {
  const t = useT();
  const { libraryVersion, refresh, faces: faceScan } = useImport();
  const startMatch = faceScan.startMatch;
  const [faces, setFaces] = useState<FaceView[] | null>(null);
  const [dir, setDir] = useState("");
  const { run, error } = useAction();
  const { holding, onPicker } = usePickerHold();

  useEffect(() => {
    void startMatch();
  }, [startMatch]);

  useEffect(() => {
    if (holding) return;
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
  }, [run, libraryVersion, holding]);

  const { people, thumbnailsDir: peopleDir } = usePeople();
  const { faces: faceSize } = usePreviewSizes();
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
    <div>
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <SizeSlider kind="faces" />
      </div>
      <div className="review-list" style={faceReviewStyle(faceSize)}>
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
            onPickerOpen={onPicker}
          />
        ))}
      </div>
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
  const { holding, onPicker } = usePickerHold();

  useEffect(() => {
    if (holding) return;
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
  }, [run, libraryVersion, holding]);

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
      onPickerOpen={onPicker}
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
                    {...cropThumb(face)}
                    thumbnailsDir={dir}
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
  showKinship,
  profileTab,
  onOpenAlbum,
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
  showKinship: boolean;
  profileTab: ProfileTab;
  onOpenAlbum: (albumId: string) => void;
}) {
  const t = useT();
  const language = useLanguage();
  const { refresh, libraryVersion } = useImport();
  const [person, setPerson] = useState<Person | null>(personId === "new" ? blankPerson() : null);
  const [known, setKnown] = useState<PersonSummary[]>([]);
  const [together, setTogether] = useState<PersonTogether[]>([]);
  const [togetherReady, setTogetherReady] = useState(false);
  const [knownReady, setKnownReady] = useState(false);
  const [me, setMe] = useState<string | null>(null);
  const [pins, setPins] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pictures, setPictures] = useState<FaceBox[]>([]);
  const [dir, setDir] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [tab, setTab] = useState<
    "gallery" | "map" | "timeline" | "information" | "tree" | "people"
  >(profileTab);
  const [timeline, setTimeline] = useState<{ dir: string; hits: SearchHit[] } | null>(null);
  const [albumBoard, setAlbumBoard] = useState<PersonAlbumBoard | null>(null);
  const [galleryScope, setGalleryScope] = useState<string | "unorganized" | null>(null);
  const [galleryHits, setGalleryHits] = useState<SearchHit[] | null>(null);
  const [showAlbumAll, setShowAlbumAll] = useState(false);
  const [albumTotal, setAlbumTotal] = useState<number | null>(null);
  const [dayExtras, setDayExtras] = useState<Record<string, SearchHit[]>>({});
  const [galleryChromeHost, setGalleryChromeHost] = useState<HTMLDivElement | null>(null);
  const [groupByAlbum, setGroupByAlbum] = useState(true);
  const [groupByDate, setGroupByDate] = useState(true);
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
  const profileRoot = useRef<HTMLDivElement | null>(null);
  const albumListScroll = useRef(0);
  const restoreAlbumListScroll = useRef(false);
  const loadTicket = useRef(0);
  const profileOpening = useRef(false);
  if (shownId !== personId) {
    const cached = personId === "new" ? undefined : profilePageCache.get(personId);
    setShownId(personId);
    setTab(profileTab);
    setTimeline(cached?.timeline ?? null);
    setAlbumBoard(cached?.albumBoard ?? null);
    setGalleryScope(null);
    setGalleryHits(null);
    setGroupByAlbum(true);
    setChoosingPhoto(false);
    setWithPerson(null);
    setViewer(null);
    setPendingLeave(null);
    setSelecting(false);
    setSelected([]);
    setPerson(cached?.person ?? (personId === "new" ? blankPerson() : null));
    setBaseline(
      cached
        ? editableSnapshot(cached.person)
        : personId === "new"
          ? editableSnapshot(blankPerson())
          : null,
    );
    setPictures(cached?.pictures ?? []);
    setTogether(cached?.together ?? []);
    setTogetherReady(Boolean(cached));
    setKnownReady(Boolean(cached));
    setKnown(cached?.known ?? []);
    setNames(cached?.names ?? {});
    setDir(cached?.dir ?? "");
    setMe(cached?.me ?? null);
    setPins(cached?.pins ?? []);
  }
  const { pictures: tile } = usePreviewSizes();
  const { run, error, busy } = useAction();

  useEffect(() => {
    const ticket = ++loadTicket.current;
    void run(async () => {
      if (personId === "new") {
        const [meId, listed, listedPins] = await Promise.all([
          api.getMe(profileId),
          api.listPeople(),
          api.listPersonPins(profileId),
        ]);
        if (ticket !== loadTicket.current) return;
        setMe(meId);
        setKnown(listed.items);
        setDir(listed.thumbnailsDir);
        setPins(listedPins);
        return;
      }
      profileOpening.current = true;
      try {
        const loaded = await api.getPerson(personId);
        if (ticket !== loadTicket.current) return;
        setPerson(loaded);
        setBaseline(editableSnapshot(loaded));

        const [status, meId, listedPins] = await Promise.all([
          api.getStatus(),
          api.getMe(profileId),
          api.listPersonPins(profileId),
        ]);
        if (ticket !== loadTicket.current) return;
        if (status.thumbnailsDir) setDir(status.thumbnailsDir);
        setMe(meId);
        setPins(listedPins);

        const openTab = profileTab;
        let albums: PersonAlbumBoard | null = null;
        let timeline: { dir: string; hits: SearchHit[] } | null = null;
        let company: PersonTogether[] | null = null;
        let listed: PersonSummary[] | null = null;
        let names: Record<string, string> | null = null;
        let thumbDir = status.thumbnailsDir ?? "";

        if (openTab === "gallery") {
          const board = await api.personAlbums(personId);
          if (ticket !== loadTicket.current) return;
          albums = board.items;
          thumbDir = board.thumbnailsDir;
          setAlbumBoard(board.items);
          setDir(board.thumbnailsDir);
        } else if (openTab === "timeline") {
          const found = await api.searchPictures({ people: [personId], matchAllPeople: true });
          if (ticket !== loadTicket.current) return;
          timeline = { dir: found.thumbnailsDir, hits: found.hits };
          thumbDir = found.thumbnailsDir;
          setTimeline(timeline);
          setDir(found.thumbnailsDir);
        } else if (openTab === "people") {
          const togetherNow = await api.peopleTogether(personId);
          if (ticket !== loadTicket.current) return;
          company = togetherNow.items;
          thumbDir = togetherNow.thumbnailsDir;
          setTogether(togetherNow.items);
          setTogetherReady(true);
          setDir(togetherNow.thumbnailsDir);
        } else if (openTab === "tree") {
          const people = await api.listPeople();
          if (ticket !== loadTicket.current) return;
          listed = people.items;
          names = Object.fromEntries(people.items.map((item) => [item.id, item.displayName]));
          thumbDir = people.thumbnailsDir;
          setKnown(people.items);
          setNames(names);
          setKnownReady(true);
          setDir(people.thumbnailsDir);
        }
        if (ticket === loadTicket.current) profileOpening.current = false;

        const [pics, togetherLater, foundLater, albumsLater, listedLater] = await Promise.all([
          api.personPictures(personId),
          company ? Promise.resolve(null) : api.peopleTogether(personId),
          timeline
            ? Promise.resolve(null)
            : api.searchPictures({ people: [personId], matchAllPeople: true }),
          albums ? Promise.resolve(null) : api.personAlbums(personId),
          listed ? Promise.resolve(null) : api.listPeople(),
        ]);
        if (ticket !== loadTicket.current) return;
        const togetherItems = company ?? togetherLater?.items ?? [];
        const timelineNow = timeline ?? {
          dir: foundLater?.thumbnailsDir ?? thumbDir,
          hits: foundLater?.hits ?? [],
        };
        const albumItems = albums ??
          albumsLater?.items ?? {
            albums: [],
            unorganizedCount: 0,
            unorganizedCover: null,
          };
        const knownItems = listed ?? listedLater?.items ?? [];
        const nameMap =
          names ?? Object.fromEntries(knownItems.map((item) => [item.id, item.displayName]));
        const dirNow = pics.thumbnailsDir || thumbDir;
        setKnown(knownItems);
        setNames(nameMap);
        setKnownReady(true);
        setPictures(pics.items);
        setDir(dirNow);
        setTogether(togetherItems);
        setTogetherReady(true);
        setTimeline(timelineNow);
        setAlbumBoard(albumItems);
        profilePageCache.set(personId, {
          person: loaded,
          pictures: pics.items,
          together: togetherItems,
          timeline: timelineNow,
          albumBoard: albumItems,
          known: knownItems,
          names: nameMap,
          dir: dirNow,
          me: meId,
          pins: listedPins,
        });
      } finally {
        if (ticket === loadTicket.current) profileOpening.current = false;
      }
    });
  }, [run, personId, profileId, profileTab, libraryVersion]);

  useEffect(() => {
    if (personId === "new" || profileOpening.current) return;
    const ticket = loadTicket.current;
    if (tab === "gallery" && groupByAlbum && !albumBoard) {
      void run(async () => {
        const board = await api.personAlbums(personId);
        if (ticket !== loadTicket.current) return;
        setAlbumBoard(board.items);
        setDir(board.thumbnailsDir);
      });
      return;
    }
    if (tab === "timeline" && !timeline) {
      void run(async () => {
        const found = await api.searchPictures({ people: [personId], matchAllPeople: true });
        if (ticket !== loadTicket.current) return;
        setTimeline({ dir: found.thumbnailsDir, hits: found.hits });
        setDir(found.thumbnailsDir);
      });
      return;
    }
    if (tab === "people" && !togetherReady) {
      void run(async () => {
        const company = await api.peopleTogether(personId);
        if (ticket !== loadTicket.current) return;
        setTogether(company.items);
        setTogetherReady(true);
        setDir(company.thumbnailsDir);
      });
      return;
    }
    if (tab === "tree" && !knownReady) {
      void run(async () => {
        const listed = await api.listPeople();
        if (ticket !== loadTicket.current) return;
        setKnown(listed.items);
        setNames(Object.fromEntries(listed.items.map((item) => [item.id, item.displayName])));
        setKnownReady(true);
        setDir(listed.thumbnailsDir);
      });
    }
  }, [
    run,
    tab,
    groupByAlbum,
    albumBoard,
    timeline,
    togetherReady,
    knownReady,
    personId,
    libraryVersion,
  ]);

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

  useLayoutEffect(() => {
    albumListScroll.current = 0;
    restoreAlbumListScroll.current = false;
  }, [personId]);

  useLayoutEffect(() => {
    if (galleryScope || !restoreAlbumListScroll.current) return;
    restoreAlbumListScroll.current = false;
    const scroller = profileRoot.current?.closest(".content");
    if (scroller instanceof HTMLElement) scroller.scrollTop = albumListScroll.current;
  }, [galleryScope, albumBoard]);

  useEffect(() => {
    let cancelled = false;
    void api.getStatus().then((status) => {
      if (cancelled) return;
      const found = status.profiles.find((item) => item.id === profileId);
      setGroupByDate(found?.galleryGroupByDate ?? true);
    });
    return () => {
      cancelled = true;
    };
  }, [profileId]);

  useEffect(() => {
    if (tab !== "gallery" || galleryScope || groupByAlbum || choosingPhoto || personId === "new") {
      return;
    }
    void run(async () => {
      const found = await api.searchPictures({ people: [personId], matchAllPeople: true });
      setGalleryHits(found.hits);
      setDir(found.thumbnailsDir);
    });
  }, [run, tab, galleryScope, groupByAlbum, choosingPhoto, personId, libraryVersion]);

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
  const profilePhoto =
    person.id && person.profileFaceId && dir ? (
      <ProfileCrop
        personId={person.id}
        avatar={profileFace?.id === person.profileFaceId ? profileFace : null}
        thumbnailsDir={dir}
        margin={margin}
        gender={person.gender}
      />
    ) : profileFace ? (
      <FaceCrop {...cropThumb(profileFace)} thumbnailsDir={dir} alt="" margin={margin} />
    ) : (
      <Portrait gender={person.gender} />
    );
  const showGallery = person.id && tab === "gallery";
  const albumOpen = Boolean(showGallery) && galleryScope !== null && galleryScope !== "unorganized";
  const openAlbum =
    albumOpen && albumBoard
      ? (albumBoard.albums.find((album) => album.id === galleryScope) ?? null)
      : null;
  const albumPath = openAlbum && albumBoard ? albumChain(albumBoard.albums, openAlbum.id) : [];
  const shownDays = new Set(Object.keys(dayExtras));
  const displayedHits = galleryHits
    ? mergeHits(galleryHits, Object.values(dayExtras).flat())
    : null;
  const rememberAlbumListScroll = () => {
    const scroller = profileRoot.current?.closest(".content");
    if (scroller instanceof HTMLElement) albumListScroll.current = scroller.scrollTop;
  };
  const closeScope = () => {
    restoreAlbumListScroll.current = true;
    setGalleryScope(null);
    setGalleryHits(null);
    setShowAlbumAll(false);
    setAlbumTotal(null);
    setDayExtras({});
    setSelecting(false);
    setSelected([]);
  };
  const loadScope = (
    scope: string | "unorganized",
    all: boolean,
    albumsGrouped = groupByAlbum,
    clearHits = true,
  ) => {
    if (clearHits) {
      setGalleryHits(null);
      setDayExtras({});
    }
    void run(async () => {
      if (scope === "unorganized") {
        const found = await api.searchPictures({
          people: [personId],
          matchAllPeople: true,
          noAlbum: true,
        });
        setGalleryHits(found.hits);
        setAlbumTotal(null);
        setDir(found.thumbnailsDir);
        return;
      }
      const pictureScope = albumsGrouped ? "direct" : "all";
      const [personFound, albumFound, albumAll] = await Promise.all([
        api.searchPictures({
          people: [personId],
          matchAllPeople: true,
          albumId: scope,
          albumScope: pictureScope,
        }),
        all
          ? api.searchPictures({
              people: [],
              matchAllPeople: true,
              albumId: scope,
              albumScope: pictureScope,
            })
          : Promise.resolve(null),
        api.searchPictures({
          people: [],
          matchAllPeople: true,
          albumId: scope,
          albumScope: "all",
        }),
      ]);
      setAlbumTotal(albumAll.hits.length);
      setGalleryHits(albumFound ? albumFound.hits : personFound.hits);
      setDir(personFound.thumbnailsDir);
    });
  };
  const toggleDay = (date: PartialDate) => {
    const key = dayGroupKey(date);
    if (!key) return;
    if (dayExtras[key]) {
      setDayExtras((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
      return;
    }
    void run(async () => {
      const found = await api.searchPictures({
        people: [],
        matchAllPeople: true,
        day: date,
      });
      setDayExtras((current) => ({ ...current, [key]: found.hits }));
    });
  };
  const showMap = person.id && tab === "map";
  const showTimeline = person.id && tab === "timeline";
  const showPeople = person.id && tab === "people";
  const chooseTab = (next: typeof tab) => {
    setChoosingPhoto(false);
    setTab(next);
  };
  const flatGallery = Boolean(
    showGallery && !galleryScope && !groupByAlbum && !choosingPhoto && person.id,
  );
  const picturesOpen = Boolean(showGallery && galleryScope);
  const profileTabs = person.id ? (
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
      {tab === "gallery" && (
        <GalleryGroupToggles
          groupByAlbum={groupByAlbum}
          onGroupByAlbum={(next) => {
            setGroupByAlbum(next);
            if (galleryScope) loadScope(galleryScope, showAlbumAll, next, false);
            else if (!next) setGalleryHits(null);
          }}
          groupByDate={groupByDate}
          onGroupByDate={(next) => {
            setGroupByDate(next);
            void api.setGalleryGroupByDate(profileId, next);
          }}
        />
      )}
      {(tab === "gallery" || tab === "timeline") && (
        <SizeSlider
          kind={tab === "gallery" && !galleryScope && groupByAlbum ? "cards" : "pictures"}
        />
      )}
    </div>
  ) : null;

  return (
    <div
      ref={profileRoot}
      className={
        showMap
          ? "person-profile profile-map-page"
          : tab === "tree"
            ? "person-profile profile-tree-page"
            : albumOpen
              ? "person-profile profile-album-page profile-pictures-open"
              : picturesOpen
                ? "person-profile profile-pictures-open"
                : "person-profile"
      }
    >
      <div className={picturesOpen ? "profile-chrome" : undefined}>
        {picturesOpen && profileTabs}
        <div>
          <BackButton
            onClick={() => {
              if (tab === "gallery" && galleryScope) {
                closeScope();
                return;
              }
              askLeave(onBack);
            }}
          />
          {albumOpen && openAlbum ? (
            <header className="profile-album-head">
              <button
                type="button"
                className="profile-album-open"
                aria-label={t("people-album-profile")}
                title={t("people-album-profile")}
                onClick={closeScope}
              >
                <span className="profile-hero-frame">{profilePhoto}</span>
                <PersonName person={person} />
              </button>
              {albumPath.map((album) => {
                const current = album.id === openAlbum.id;
                return (
                  <span key={album.id} className="profile-album-step">
                    <span className="profile-album-arrow" aria-hidden="true">
                      ›
                    </span>
                    <span className="profile-album-target">
                      <button
                        type="button"
                        className="profile-album-open"
                        aria-label={t("people-album-open", { name: album.name })}
                        title={t("people-album-open", { name: album.name })}
                        onClick={() => onOpenAlbum(album.id)}
                      >
                        <span className="profile-hero-frame">
                          {album.cover ? (
                            <AlbumCover
                              albumId={album.id}
                              picture={album.cover}
                              thumbnailsDir={dir}
                            />
                          ) : (
                            <span className="thumb" />
                          )}
                        </span>
                        <strong>{album.name}</strong>
                      </button>
                      {current && formatAlbumDateRange(album.start, album.end, language, t) && (
                        <span className="muted album-dates">
                          {album.datesFromAlbum && (
                            <span
                              className="album-dates-set"
                              title={t("album-dates-from-album")}
                              aria-label={t("album-dates-from-album")}
                            >
                              <AlbumStartMark />
                            </span>
                          )}
                          {formatAlbumDateRange(album.start, album.end, language, t)}
                        </span>
                      )}
                      {current && (
                        <span className="muted">
                          {t("people-album-share", {
                            tagged: album.pictureCount,
                            total: albumTotal ?? album.pictureCount,
                          })}
                        </span>
                      )}
                    </span>
                  </span>
                );
              })}
            </header>
          ) : (
            <header className="profile-hero">
              <div className="profile-hero-frame">
                {profilePhoto}
                {person.id && person.id === me && (
                  <span className="profile-me-badge">{t("people-me-badge")}</span>
                )}
                {person.id && person.id !== me && (
                  <button
                    type="button"
                    className={
                      pins.includes(person.id) ? "profile-pin-button on" : "profile-pin-button"
                    }
                    aria-label={t(pins.includes(person.id) ? "people-unpin" : "people-pin")}
                    title={t(pins.includes(person.id) ? "people-unpin" : "people-pin")}
                    aria-pressed={pins.includes(person.id)}
                    onClick={() => {
                      const next = !pins.includes(person.id);
                      void api.setPersonPin(profileId, person.id, next).then(setPins);
                    }}
                  >
                    {pins.includes(person.id) ? "★" : "☆"}
                  </button>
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
          )}
        </div>
        {showGallery && galleryScope && !choosingPhoto && (
          <div className="profile-picture-tools">
            <GalleryBatchBar
              selecting={selecting}
              selected={selected}
              onSelectingChange={setSelecting}
              onSelectedChange={setSelected}
            />
            {albumOpen && (
              <button
                type="button"
                className={showAlbumAll ? "icon-button on" : "icon-button"}
                aria-pressed={showAlbumAll}
                aria-label={t("people-album-all")}
                title={t("people-album-all")}
                onClick={() => {
                  const next = !showAlbumAll;
                  setShowAlbumAll(next);
                  if (galleryScope) loadScope(galleryScope, next);
                }}
              >
                <AlbumPicturesIcon />
              </button>
            )}
            <div className="gallery-chrome-slot" ref={setGalleryChromeHost} />
          </div>
        )}
      </div>
      {!picturesOpen && profileTabs}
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
                onChange={(familyName) => setPerson({ ...person, familyName: rawName(familyName) })}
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
          showKinship={showKinship}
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
      {showTimeline && !timeline && person.id && <p className="muted">{t("loading")}</p>}
      {showTimeline && timeline && person.id && (
        <PersonTimeline
          personId={person.id}
          hits={timeline.hits}
          thumbnailsDir={timeline.dir}
          names={names}
          birth={person.birth}
          onOpen={(id, shown) =>
            askLeave(() => {
              const index = shown.findIndex((hit) => hit.id === id);
              if (index < 0) return;
              setViewer({ pictures: shown, index, dir: timeline.dir });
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
                    <FaceCrop {...cropThumb(face)} thumbnailsDir={dir} alt="" margin={margin} />
                  </span>
                </button>
              ))}
            </div>
          ) : !galleryScope && groupByAlbum ? (
            albumBoard ? (
              <PersonAlbums
                board={albumBoard}
                dir={dir}
                groupByDate={groupByDate}
                onOpenAlbum={(albumId) => {
                  rememberAlbumListScroll();
                  setGalleryScope(albumId);
                  setShowAlbumAll(false);
                  loadScope(albumId, false);
                }}
                onOpenUnorganized={() => {
                  rememberAlbumListScroll();
                  setGalleryScope("unorganized");
                  setShowAlbumAll(false);
                  loadScope("unorganized", false);
                }}
              />
            ) : (
              <p className="muted">{t("loading")}</p>
            )
          ) : displayedHits ? (
            <div className={galleryScope ? "profile-picture-scroll" : undefined}>
              {flatGallery && (
                <div className="profile-picture-tools">
                  <GalleryBatchBar
                    selecting={selecting}
                    selected={selected}
                    onSelectingChange={setSelecting}
                    onSelectedChange={setSelected}
                  />
                  <div className="gallery-chrome-slot" ref={setGalleryChromeHost} />
                </div>
              )}
              {groupByAlbum && galleryScope && galleryScope !== "unorganized" && albumBoard && (
                <PersonSubalbumCards
                  albums={albumBoard.albums}
                  parentId={galleryScope}
                  dir={dir}
                  onOpen={(albumId) => {
                    setGalleryScope(albumId);
                    setShowAlbumAll(false);
                    loadScope(albumId, false);
                  }}
                />
              )}
              <PictureGallery
                profileId={profileId}
                hits={displayedHits}
                thumbnailsDir={dir}
                toolbarHost={galleryChromeHost}
                groupByDate={groupByDate}
                shownDays={galleryScope ? shownDays : undefined}
                onShowDay={galleryScope ? toggleDay : undefined}
                selecting={selecting}
                selected={new Set(selected)}
                onToggle={(id) =>
                  setSelected((current) =>
                    current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
                  )
                }
                onToggleGroup={(ids) =>
                  setSelected((current) => toggleGroupSelection(current, ids))
                }
                markFace={(hit) => {
                  const face = wholePictures(pictures).find((item) => item.pictureId === hit.id);
                  return face
                    ? {
                        x: face.x,
                        y: face.y,
                        width: face.width,
                        height: face.height,
                        versionId: face.versionId,
                      }
                    : null;
                }}
                onOpen={(index, sortedHits) =>
                  askLeave(() => {
                    setViewer({
                      pictures: sortedHits.map((hit) => ({
                        id: hit.id,
                        hasThumbnail: hit.hasThumbnail,
                        width: hit.width,
                        height: hit.height,
                      })),
                      index,
                      dir,
                    });
                  })
                }
              />
            </div>
          ) : (
            <p className="muted">{t("loading")}</p>
          )}
        </>
      )}
      {showPeople && withPerson && person?.id && (
        <SharedPictures
          profileId={profileId}
          personId={person.id}
          otherId={withPerson}
          libraryPath={libraryPath}
          registerVersionDrop={registerVersionDrop}
          onOpenPerson={(id) => askLeave(() => onOpen(id))}
          onBack={() => setWithPerson(null)}
        />
      )}
      {showPeople && !withPerson && !togetherReady && <p className="muted">{t("loading")}</p>}
      {showPeople &&
        !withPerson &&
        togetherReady &&
        (together.length === 0 ? (
          <p className="muted">{t("people-together-empty")}</p>
        ) : (
          <div className="people-grid">
            {together.map((other) => (
              <div key={other.id} className="person-card">
                <button type="button" onClick={() => setWithPerson(other.id)}>
                  {other.avatar ? (
                    <FaceCrop
                      {...cropThumb(other.avatar)}
                      thumbnailsDir={dir}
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
  profileId,
  personId,
  otherId,
  libraryPath,
  registerVersionDrop,
  onOpenPerson,
  onBack,
}: {
  profileId: string;
  personId: string;
  otherId: string;
  libraryPath: string;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenPerson: (id: string) => void;
  onBack: () => void;
}) {
  const t = useT();
  const [view, setView] = useState<SearchView | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [sortedHits, setSortedHits] = useState<SearchHit[] | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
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
      {view && view.hits.length > 0 && (
        <div className="page-tools">
          <GalleryBatchBar
            selecting={selecting}
            selected={selected}
            onSelectingChange={setSelecting}
            onSelectedChange={setSelected}
          />
        </div>
      )}
      {!view ? (
        <p className="muted">{t("loading")}</p>
      ) : view.hits.length === 0 ? (
        <p className="muted">{t("people-together-empty")}</p>
      ) : (
        <PictureGallery
          profileId={profileId}
          hits={view.hits}
          thumbnailsDir={view.thumbnailsDir}
          selecting={selecting}
          selected={new Set(selected)}
          onToggle={(id) =>
            setSelected((current) =>
              current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
            )
          }
          onToggleGroup={(ids) => setSelected((current) => toggleGroupSelection(current, ids))}
          onOpen={(index, nextHits) => {
            setSortedHits(nextHits);
            setViewerIndex(index);
          }}
        />
      )}
      {view && viewerIndex !== null && sortedHits && (
        <Viewer
          pictures={sortedHits}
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
        <PartialDatePicker value={date} onChange={onDate} maxYear={new Date().getFullYear()} />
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
  showKinship,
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
  showKinship: boolean;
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
              showKinship={showKinship}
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
                              {...cropThumb(person.avatar)}
                              thumbnailsDir={thumbnailsDir}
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
  onOpen: (id: string, hits: SearchHit[]) => void;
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
      place="person"
      personId={personId}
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

function albumChain(
  albums: PersonAlbumBoard["albums"],
  albumId: string,
): PersonAlbumBoard["albums"] {
  const byId = new Map(albums.map((album) => [album.id, album]));
  const path: PersonAlbumBoard["albums"] = [];
  let current = byId.get(albumId);
  let guard = 0;
  while (current && guard < 64) {
    path.unshift(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
    guard += 1;
  }
  return path;
}

function mergeHits(base: SearchHit[], extra: SearchHit[]): SearchHit[] {
  const seen = new Set(base.map((hit) => hit.id));
  return [...base, ...extra.filter((hit) => !seen.has(hit.id))];
}

function AlbumStartMark() {
  return (
    <svg className="album-dates-icon" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M8 3v4M16 3v4M4 10h16" />
    </svg>
  );
}

function AlbumPicturesIcon() {
  return (
    <svg
      className="gallery-tool-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="5" width="13" height="13" rx="1.5" />
      <path d="M8 5V4a1.5 1.5 0 0 1 1.5-1.5H20A1.5 1.5 0 0 1 21.5 4v10.5A1.5 1.5 0 0 1 20 16h-1" />
    </svg>
  );
}
