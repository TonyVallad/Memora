import { invoke } from "@tauri-apps/api/core";

export const LANGUAGES = ["en", "fr", "es", "it"] as const;
export type Language = (typeof LANGUAGES)[number];
export type Theme = "light" | "dark";
export type MapStyle = "map" | "satellite" | "dark" | "grey";
export type CollectionTab = "gallery" | "timeline" | "map" | "people";
export type ProfileTab = "gallery" | "map" | "timeline" | "information" | "tree" | "people";
export type TreeZoom = "cursor" | "center";
export type TreeView = "full" | "hourglass" | "ancestors" | "descendants";
export type SiblingOrder = "oldest" | "youngest";

/** Must match `MAX_NAME_LEN` in `memora-core/src/profiles.rs`. */
export const MAX_PROFILE_NAME_LEN = 50;

export interface UserProfile {
  id: string;
  name: string;
  /** `null` means "follow the system language". */
  language: Language | null;
  theme: Theme;
  mapStyle: MapStyle;
  /** Height, in pixels, of the picture row under the map. */
  mapStripHeight: number;
  /** Square preview size for the album and event lists. */
  cardSize: number;
  /** Square preview size for the people list. */
  peopleCardSize: number;
  /** Thumbnail size in the gallery and the timeline. */
  pictureSize: number;
  /** Tab shown when an album or an event opens. */
  collectionTab: CollectionTab;
  /** Tab shown when a person's profile opens. */
  profileTab: ProfileTab;
  /** `cursor` zooms the tree toward the pointer. `center` zooms the middle. */
  treeZoom: TreeZoom;
  /** The view the Family tree page opens on. */
  treeMode: TreeView;
  /** The view a person's genealogy tree tab opens on. */
  profileTreeMode: TreeView;
  /** How many generations a person's genealogy tree shows. Zero means everyone. */
  treeDepth: number;
  /** Whether siblings on the tree are shown oldest first or youngest first. */
  siblingOrder: SiblingOrder;
  /** How many generations the Family tree page opens with. Zero means everyone. */
  familyTreeDepth: number;
  /** Show panel default: family members' partners. */
  treeShowPartners: boolean;
  /** Show panel default: partner's family. */
  treeShowPartnerFamily: boolean;
  /** Show date and resolution on the picture in the viewer. */
  viewerShowHud: boolean;
  createdAt: number;
  lastUsedAt: number | null;
}

export interface LockOwner {
  user: string;
  machine: string;
  pid: number;
}

export type LibraryStatus =
  | { state: "notConfigured" }
  | { state: "open"; path: string }
  | { state: "missing"; path: string }
  | { state: "locked"; path: string; owner: LockOwner | null }
  | { state: "failed"; path: string; message: string };

export interface AppStatus {
  library: LibraryStatus;
  profiles: UserProfile[];
  lastProfileId: string | null;
  activeProfileId: string | null;
  /** Person marked as "me" for each profile that has one, keyed by profile id. */
  meByProfile: Record<string, PersonSummary>;
  /** Library thumbnails folder when the library is open. */
  thumbnailsDir: string | null;
}

export type CommandError =
  | { kind: "noLibrary" }
  | { kind: "libraryFolderMissing"; path: string }
  | { kind: "libraryLocked"; owner: LockOwner | null }
  | { kind: "databaseTooNew" }
  | { kind: "profileNotFound" }
  | { kind: "invalidProfileName" }
  | { kind: "profileNameTaken" }
  | { kind: "importRunning" }
  | { kind: "importSourceInsideLibrary"; path: string }
  | { kind: "rescanRunning" }
  | { kind: "faceScanRunning" }
  | { kind: "personNotFound" }
  | { kind: "faceNotFound" }
  | { kind: "invalidPersonName" }
  | { kind: "invalidFaceBox" }
  | { kind: "invalidLocation" }
  | { kind: "pictureNotFound" }
  | { kind: "eventNotFound" }
  | { kind: "eventFolderTaken"; folder: string }
  | { kind: "invalidDate" }
  | { kind: "versionNotFound" }
  | { kind: "cannotRemoveOriginal" }
  | { kind: "pictureHasSeveralVersions" }
  | { kind: "imageAlreadyInLibrary" }
  | { kind: "invalidVersionKind" }
  | { kind: "unsupportedPicture" }
  | { kind: "invalidName" }
  | { kind: "importChoice" }
  | { kind: "relationshipCycle" }
  | { kind: "relationshipExists" }
  | { kind: "relationshipInvalid" }
  | { kind: "internal"; message: string };

export interface FolderInspection {
  isLibrary: boolean;
  isEmpty: boolean;
}

export type PartialDate =
  | { precision: "day"; year: number; month: number; day: number }
  | { precision: "month"; year: number; month: number }
  | { precision: "year"; year: number }
  | { precision: "decade"; decade: number };

export interface PictureThumb {
  id: string;
  hasThumbnail: boolean;
  /** Primary version size. Missing means the gallery falls back to a square. */
  width?: number | null;
  height?: number | null;
}

export interface GalleryEvent {
  id: string;
  label: string | null;
  description: string | null;
  coverPictureId: string | null;
  date: PartialDate | null;
  end: PartialDate | null;
  pictures: PictureThumb[];
}

export type ViewPlace = "gallery" | "search" | "album" | "event" | "person";
export type ViewMode = "grid" | "map" | "timeline";

export interface PeopleGroup {
  id: string;
  name: string;
  note: string | null;
  members: string[];
}

export interface EventAssignments {
  people: string[];
  groups: string[];
}

export interface AlbumSummary {
  id: string;
  name: string;
  eventId: string | null;
  pictureCount: number;
  cover: PictureThumb | null;
}

export interface AlbumDetails {
  id: string;
  name: string;
  eventId: string | null;
  pictures: string[];
  events: string[];
  description: string | null;
  coverPictureId: string | null;
  cover: PictureThumb | null;
  latitude: number | null;
  longitude: number | null;
  precision: LocationPrecision | null;
  place: PlaceName;
}

export type DeleteTarget =
  | { kind: "pictures"; ids: string[] }
  | { kind: "album"; id: string }
  | { kind: "event"; id: string };

export interface DeletePreview {
  pictures: number;
  otherAlbums: string[];
  removedAlbums: string[];
}

export interface KeywordCount {
  keyword: string;
  count: number;
}

export interface PictureQuery {
  people: string[];
  matchAllPeople: boolean;
  place?: string | null;
  yearFrom?: number | null;
  yearTo?: number | null;
  keyword?: string | null;
  text?: string | null;
  albumId?: string | null;
  eventId?: string | null;
  versionKind?: string | null;
  untaggedFaces?: boolean;
  noLocation?: boolean;
  noDate?: boolean;
}

export interface SearchHit {
  id: string;
  hasThumbnail: boolean;
  eventId: string;
  eventLabel: string | null;
  eventDate: PartialDate | null;
  eventEnd: PartialDate | null;
  date: PartialDate | null;
  people: string[];
}

export type SearchSuggestion =
  | { kind: "person"; id: string; label: string; avatar: FaceBox | null }
  | { kind: "place"; name: string }
  | { kind: "decade"; year: number }
  | { kind: "year"; year: number }
  | { kind: "keyword"; name: string }
  | { kind: "album"; id: string; name: string; cover: PictureThumb | null }
  | { kind: "version"; versionKind: string }
  | { kind: "status"; status: "untaggedFaces" | "noLocation" | "noDate" };

export interface SearchSuggestions {
  thumbnailsDir: string;
  items: SearchSuggestion[];
}

export interface SearchView {
  thumbnailsDir: string;
  hits: SearchHit[];
}

export interface HomeBoard {
  missingDate: number;
  missingLocation: number;
  recentVersions: PictureThumb[];
  recentlyTagged: PersonSummary[];
  featured: PersonSummary[];
}

export interface GalleryView {
  thumbnailsDir: string;
  total: number;
  events: GalleryEvent[];
}

export interface RecentView {
  thumbnailsDir: string;
  total: number;
  pictures: PictureThumb[];
}

export type ImportPhase = "scanning" | "importing" | "done" | "cancelled";

export interface ImportProgress {
  phase: ImportPhase;
  total: number;
  processed: number;
  imported: number;
  duplicates: number;
  failed: number;
  skipped: number;
}

export type FailureReason =
  "unreadable" | "unsupportedFormat" | "copyFailed" | "copyMismatch" | "database";

export interface ImportSummary {
  progress: ImportProgress;
  failures: { path: string; reason: FailureReason }[];
}

export interface ImportSuggestion {
  id: string;
  role: "root" | "sub";
  name: string;
  date: PartialDate | null;
  pictureIds: string[];
  mainEventId: string | null;
}

export interface NameOrder {
  given: string;
  family: string;
}

export interface NameMatch {
  id: string;
  displayName: string;
  givenName: string | null;
  familyName: string | null;
}

export interface ImportedName {
  id: string;
  rawName: string;
  pictures: number;
  orders: NameOrder[];
  matches: NameMatch[];
}

export interface NameChoice {
  id: string;
  personId: string | null;
  givenName: string | null;
  familyName: string | null;
  displayName: string;
}

export interface ImportEventOption {
  id: string;
  label: string | null;
  date: PartialDate | null;
}

export interface ImportReview {
  batchId: string;
  phase: "versions" | "organize" | "people" | "suggest" | "tag" | "recap";
  suggestions: ImportSuggestion[];
  loose: string[];
  pictures: PictureThumb[];
  albums: AlbumSummary[];
  events: ImportEventOption[];
}

export type GroupTarget = { kind: "new"; name: string } | { kind: "existing"; id: string };

export type EventTarget =
  { kind: "new"; name: string; date: PartialDate | null } | { kind: "existing"; id: string };

export interface AssignRequest {
  batchId: string;
  suggestionId: string | null;
  pictureIds: string[];
  album: GroupTarget | null;
  event: EventTarget | null;
  linkEventId: string | null;
}

/** Payload of the `import-finished` event (a serialized Rust `Result`). */
export type ImportFinished = { Ok: ImportSummary } | { Err: CommandError };

export const IMPORT_PROGRESS_EVENT = "import-progress";
export const IMPORT_FINISHED_EVENT = "import-finished";

/** Must match `EXTENSIONS` in `memora-core/src/formats.rs`. */
export const PICTURE_EXTENSIONS = [
  "jpg",
  "jpeg",
  "jpe",
  "png",
  "tif",
  "tiff",
  "webp",
  "heic",
  "heif",
];

export interface TimeOfDay {
  hour: number;
  minute: number;
  second: number;
}

export interface GpsPosition {
  latitude: number;
  longitude: number;
  altitude: number | null;
}

export interface PlaceName {
  location: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
}

export type LocationPrecision = "exact" | "city" | "region" | "country";

export interface MapFilter {
  personId?: string | null;
  people?: string[];
  keyword?: string | null;
  versionKind?: string | null;
  yearFrom?: number | null;
  yearTo?: number | null;
  includeUndated?: boolean;
  albumId?: string | null;
  eventId?: string | null;
  place?: string | null;
  matchAllPeople?: boolean;
  untaggedFaces?: boolean;
  noLocation?: boolean;
  noDate?: boolean;
}

export interface MapPicture {
  id: string;
  hasThumbnail: boolean;
  latitude: number | null;
  longitude: number | null;
  precision: LocationPrecision | null;
  place: PlaceName;
  year: number | null;
}

export interface MapPayload {
  thumbnailsDir: string;
  yearMin: number | null;
  yearMax: number | null;
  pictures: MapPicture[];
}

export interface PlaceHit {
  name: string;
  region: string;
  country: string;
  latitude: number;
  longitude: number;
}

export interface PlaceRequest {
  id: string;
  latitude: number;
  longitude: number;
  precision: LocationPrecision;
  fromSearch: boolean;
}

export interface EventLocation {
  latitude: number | null;
  longitude: number | null;
  precision: LocationPrecision | null;
  place: PlaceName;
}

export interface VersionInfo {
  id: string;
  path: string;
  kind: string;
  isPrimary: boolean;
  format: string;
  fileSize: number;
  width: number | null;
  height: number | null;
  tool: string | null;
  notes: string | null;
  /** Left edge of this version in the original's pixels. */
  alignX: number;
  /** Top edge of this version in the original's pixels. */
  alignY: number;
  /** Original pixels per version pixel. Zero means this version has not been aligned. */
  alignScale: number;
  /** EXIF orientation. Values 5–8 swap width and height. */
  orientation: number | null;
}

export const VERSION_KINDS = [
  "restored",
  "colorized",
  "upscaled",
  "cropped",
  "edited",
  "other",
] as const;
export type VersionKind = "original" | (typeof VERSION_KINDS)[number];

export interface NearDuplicate {
  pictureId: string;
  otherId: string;
  distance: number;
  pictureHasThumbnail: boolean;
  otherHasThumbnail: boolean;
  pictureWidth: number | null;
  pictureHeight: number | null;
  otherWidth: number | null;
  otherHeight: number | null;
}

export interface NearDuplicateView {
  thumbnailsDir: string;
  items: NearDuplicate[];
}

export interface PictureDetails {
  id: string;
  eventId: string;
  eventLabel: string | null;
  eventDate: PartialDate | null;
  date: PartialDate | null;
  time: TimeOfDay | null;
  gps: GpsPosition | null;
  place: PlaceName;
  description: string | null;
  keywords: string[];
  cameraMake: string | null;
  cameraModel: string | null;
  hasThumbnail: boolean;
  versions: VersionInfo[];
}

/** Mirrors `FieldChange` in `memora-core/src/editing.rs`. */
export type FieldChange<T> = { op: "keep" } | { op: "set"; value: T } | { op: "clear" };

export type KeywordChange =
  | { op: "keep" }
  | { op: "set"; value: string[] }
  /** Removes, then adds. */
  | { op: "change"; value: { add: string[]; remove: string[] } };

/** Fields left out are kept. */
export interface MetadataPatch {
  date?: FieldChange<{ date: PartialDate; time: TimeOfDay | null }>;
  gps?: FieldChange<GpsPosition>;
  place?: FieldChange<PlaceName>;
  description?: FieldChange<string>;
  keywords?: KeywordChange;
}

export interface BulkEditSummary {
  edited: number;
  unchanged: number;
  failed: number;
}

export interface EventChange {
  label: string | null;
  date: PartialDate | null;
}

export interface EventEditResult {
  pictures: BulkEditSummary;
  folder: string;
}

export type MetadataWriting = "inFile" | "sidecarOnly" | "databaseOnly";
export const METADATA_WRITING_MODES: MetadataWriting[] = ["inFile", "sidecarOnly", "databaseOnly"];

export interface LibraryChanges {
  changed: number;
  added: number;
  missing: number;
}

export type RescanPhase = "scanning" | "checking" | "done" | "cancelled";

export interface RescanProgress {
  phase: RescanPhase;
  total: number;
  processed: number;
}

export interface RescanSummary {
  unchanged: number;
  updated: number;
  moved: number;
  added: number;
  removed: number;
  failed: string[];
  cancelled: boolean;
}

export type RescanFinished = { Ok: RescanSummary } | { Err: CommandError };

export const RESCAN_PROGRESS_EVENT = "rescan-progress";
export const RESCAN_FINISHED_EVENT = "rescan-finished";

export interface FaceBox {
  id: string;
  pictureId: string;
  versionId: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FaceCandidate {
  personId: string;
  name: string;
  score: number;
}

export interface FaceView {
  id: string;
  pictureId: string;
  versionId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  status: string;
  personId: string | null;
  personName: string | null;
  confidence: number | null;
  candidates: FaceCandidate[];
}

export interface PersonSummary {
  id: string;
  displayName: string;
  givenName: string | null;
  familyName: string | null;
  nicknames: string[];
  pictureCount: number;
  avatar: FaceBox | null;
  gender: "female" | "male" | "other" | null;
}

export interface PersonTogether extends PersonSummary {
  together: number;
}

export interface Person {
  id: string;
  displayName: string;
  givenName: string | null;
  familyName: string | null;
  maidenName: string | null;
  nicknames: string[];
  gender: "female" | "male" | "other" | null;
  birth: PartialDate | null;
  birthPlace: string | null;
  death: PartialDate | null;
  deathPlace: string | null;
  notes: string | null;
  profileFaceId: string | null;
}

export interface Kinship {
  kind: string;
  greats: number;
  degree: number;
  removal: number;
  side: "paternal" | "maternal" | null;
  half: boolean;
  adoptive: boolean;
  gender: string | null;
  through: Kinship | null;
}

export interface KinshipReport {
  kinship: Kinship | null;
  path: string[];
}

export type TreeMode = "ancestors" | "descendants" | "hourglass" | "full" | "cropped";
export type RelationKind =
  "parent" | "adoptiveParent" | "stepParent" | "partner" | "sibling" | "halfSibling";
export type RelativeRole = "parent" | "child" | "partner" | "sibling";
export type UnionKind = "marriage" | "pacs";

export interface RelationshipView {
  id: string;
  personId: string;
  role: string;
  start: PartialDate | null;
  end: PartialDate | null;
}

export interface TreePerson {
  id: string;
  displayName: string;
  givenName: string | null;
  familyName: string | null;
  nicknames: string[];
  gender: string | null;
  birthYear: number | null;
  deathYear: number | null;
  birth: PartialDate | null;
  death: PartialDate | null;
  avatar: FaceBox | null;
  pictureCount: number;
  kinship: Kinship | null;
}

export interface TreeLink {
  id: string;
  fromId: string;
  toId: string;
  kind: RelationKind;
  unionKind: UnionKind | null;
  unionYear: number | null;
}

export interface FamilyTree {
  focusId: string | null;
  people: TreePerson[];
  links: TreeLink[];
}

export interface LifeMarker {
  id: string;
  kind: string;
  name: string | null;
  date: PartialDate | null;
  end: PartialDate | null;
}

export interface Residence {
  id: string;
  place: string;
  date: PartialDate | null;
}

export interface RelativeRequest {
  focusId: string;
  otherId: string | null;
  name: string | null;
  role: RelativeRole;
  kind: RelationKind;
  start: PartialDate | null;
  end: PartialDate | null;
  unionKind: UnionKind | null;
}

export interface PartnershipUpdate {
  id: string;
  unionKind: UnionKind | null;
  start: PartialDate | null;
}

export interface PersonDraft {
  displayName: string;
  givenName: string | null;
  familyName: string | null;
  maidenName: string | null;
  nicknames: string[];
  gender: "female" | "male" | "other" | null;
  birth: PartialDate | null;
  birthPlace: string | null;
  death: PartialDate | null;
  deathPlace: string | null;
  notes: string | null;
}

export interface Attention {
  unknown: number;
  suggested: number;
  /** Groups of similar unnamed faces. */
  clusters: number;
  /** Unnamed faces that are not in one of those groups. */
  alone: number;
}

export interface FaceSettings {
  matchThreshold: number;
  clusterSeed: number;
  /** 1 is a tight crop. Higher shows more of the picture around the face. */
  cropMargin: number;
  /** Smallest detector score kept. Lower finds more faces. */
  detectMinScore: number;
}

export interface WithThumbs<T> {
  thumbnailsDir: string;
  items: T;
}

export interface FaceScanProgress {
  kind: "scan" | "match";
  total: number;
  processed: number;
}

export const FACE_SCAN_PROGRESS_EVENT = "face-scan-progress";
export const FACE_SCAN_FINISHED_EVENT = "face-scan-finished";
export type FaceScanFinished = { Ok: null } | { Err: CommandError };

export interface FileWriteProgress {
  /** `people` when names are written back, `metadata` for other picture details. */
  kind: string;
  processed: number;
  total: number;
}

export const FILE_WRITE_PROGRESS_EVENT = "file-write-progress";
export const FILE_WRITE_FINISHED_EVENT = "file-write-finished";

export function asCommandError(error: unknown): CommandError {
  if (typeof error === "object" && error !== null && "kind" in error) {
    return error as CommandError;
  }
  return { kind: "internal", message: String(error) };
}

export const api = {
  getStatus: () => invoke<AppStatus>("get_status"),
  inspectFolder: (path: string) => invoke<FolderInspection>("inspect_folder", { path }),
  openLibrary: (path: string) => invoke<AppStatus>("open_library", { path }),
  startImport: (sources: string[]) => invoke<void>("start_import", { sources }),
  cancelImport: () => invoke<void>("cancel_import"),
  getImportProgress: () => invoke<ImportProgress | null>("get_import_progress"),
  importReview: () =>
    invoke<{ thumbnailsDir: string; review: ImportReview | null }>("import_review"),
  assignImport: (request: AssignRequest) => invoke<void>("assign_import", { request }),
  skipImportSuggestion: (suggestionId: string) =>
    invoke<void>("skip_import_suggestion", { suggestionId }),
  setImportPhase: (
    batchId: string,
    phase: "versions" | "organize" | "people" | "suggest" | "tag" | "recap",
  ) => invoke<void>("set_import_phase", { batchId, phase }),
  dismissImportReview: (batchId: string) => invoke<void>("dismiss_import_review", { batchId }),
  importFaces: (batchId: string) =>
    invoke<{ thumbnailsDir: string; faces: FaceView[]; confirmed: number }>("import_faces", {
      batchId,
    }),
  getGallery: () => invoke<GalleryView>("get_gallery"),
  mapPictures: (filter: MapFilter) => invoke<MapPayload>("map_pictures", { filter }),
  searchPlaces: (query: string) => invoke<PlaceHit[]>("search_places", { query }),
  placePicture: (request: PlaceRequest) => invoke<PictureDetails>("place_picture", { request }),
  eventLocation: (id: string) => invoke<EventLocation>("event_location", { id }),
  placeEvent: (request: PlaceRequest) => invoke<EventLocation>("place_event", { request }),
  clearEventLocation: (id: string) => invoke<EventLocation>("clear_event_location", { id }),
  getRecentPictures: () => invoke<RecentView>("get_recent_pictures"),
  createProfile: (name: string) => invoke<UserProfile>("create_profile", { name }),
  renameProfile: (id: string, name: string) => invoke<UserProfile>("rename_profile", { id, name }),
  deleteProfile: (id: string) => invoke<void>("delete_profile", { id }),
  selectProfile: (id: string) => invoke<UserProfile>("select_profile", { id }),
  leaveProfile: () => invoke<void>("leave_profile"),
  setProfileLanguage: (id: string, language: Language | null) =>
    invoke<UserProfile>("set_profile_language", { id, language }),
  setProfileTheme: (id: string, theme: Theme) =>
    invoke<UserProfile>("set_profile_theme", { id, theme }),
  setProfileMapStyle: (id: string, mapStyle: MapStyle) =>
    invoke<UserProfile>("set_profile_map_style", { id, mapStyle }),
  setProfileMapStripHeight: (id: string, height: number) =>
    invoke<UserProfile>("set_profile_map_strip_height", { id, height }),
  setCollectionTab: (id: string, tab: CollectionTab) =>
    invoke<UserProfile>("set_collection_tab", { id, tab }),
  setProfileTab: (id: string, tab: ProfileTab) =>
    invoke<UserProfile>("set_profile_tab", { id, tab }),
  setTreeZoom: (id: string, zoom: TreeZoom) => invoke<UserProfile>("set_tree_zoom", { id, zoom }),
  setTreeMode: (id: string, mode: TreeView) => invoke<UserProfile>("set_tree_mode", { id, mode }),
  setProfileTreeMode: (id: string, mode: TreeView) =>
    invoke<UserProfile>("set_profile_tree_mode", { id, mode }),
  setTreeDepth: (id: string, depth: number) => invoke<UserProfile>("set_tree_depth", { id, depth }),
  setSiblingOrder: (id: string, order: SiblingOrder) =>
    invoke<UserProfile>("set_sibling_order", { id, order }),
  setFamilyTreeDepth: (id: string, depth: number) =>
    invoke<UserProfile>("set_family_tree_depth", { id, depth }),
  setTreeShowPartners: (id: string, show: boolean) =>
    invoke<UserProfile>("set_tree_show_partners", { id, show }),
  setTreeShowPartnerFamily: (id: string, show: boolean) =>
    invoke<UserProfile>("set_tree_show_partner_family", { id, show }),
  setViewerShowHud: (id: string, show: boolean) =>
    invoke<UserProfile>("set_viewer_show_hud", { id, show }),
  setPreviewSize: (id: string, kind: "cards" | "people" | "pictures", size: number) =>
    invoke<UserProfile>("set_preview_size", { id, kind, size }),
  getPictureDetails: (id: string) => invoke<PictureDetails>("get_picture_details", { id }),
  editPicture: (id: string, patch: MetadataPatch) =>
    invoke<PictureDetails>("edit_picture", { id, patch }),
  editEventPictures: (eventId: string, patch: MetadataPatch) =>
    invoke<BulkEditSummary>("edit_event_pictures", { eventId, patch }),
  editEvent: (eventId: string, change: EventChange) =>
    invoke<EventEditResult>("edit_event", { eventId, change }),
  getMetadataWriting: () => invoke<MetadataWriting>("get_metadata_writing"),
  setMetadataWriting: (value: MetadataWriting) => invoke<void>("set_metadata_writing", { value }),
  checkLibraryChanges: () => invoke<LibraryChanges>("check_library_changes"),
  startRescan: () => invoke<void>("start_rescan"),
  cancelRescan: () => invoke<void>("cancel_rescan"),
  getRescanProgress: () => invoke<RescanProgress | null>("get_rescan_progress"),
  addVersion: (
    pictureId: string,
    source: string,
    kind: VersionKind,
    tool: string | null,
    notes: string | null,
    makePrimary: boolean,
  ) =>
    invoke<VersionInfo>("add_version", {
      request: { pictureId, source, kind, tool, notes, makePrimary },
    }),
  linkNearDuplicate: (
    pictureId: string,
    otherId: string,
    kind: VersionKind,
    name: string | null,
    makePrimary: boolean,
  ) =>
    invoke<VersionInfo>("link_near_duplicate", {
      request: { pictureId, otherId, kind, name, makePrimary },
    }),
  importedNames: (batchId: string) => invoke<ImportedName[]>("imported_names", { batchId }),
  resolveImportedName: (choice: NameChoice) => invoke<void>("resolve_imported_name", { choice }),
  skipImportedName: (id: string) => invoke<void>("skip_imported_name", { id }),
  startFaceMatch: () => invoke<void>("start_face_match"),
  setPrimaryVersion: (versionId: string) => invoke<void>("set_primary_version", { versionId }),
  removeVersion: (versionId: string) => invoke<void>("remove_version", { versionId }),
  nearDuplicates: () => invoke<NearDuplicateView>("near_duplicates"),
  dismissNearDuplicate: (pictureId: string, otherId: string) =>
    invoke<void>("dismiss_near_duplicate", { pictureId, otherId }),
  listPeople: () => invoke<WithThumbs<PersonSummary[]>>("list_people"),
  getPerson: (id: string) => invoke<Person>("get_person", { id }),
  savePerson: (id: string | null, draft: PersonDraft) =>
    invoke<Person>("save_person", { id, draft }),
  deletePerson: (id: string) => invoke<void>("delete_person", { id }),
  setProfileFace: (personId: string, faceId: string | null) =>
    invoke<void>("set_profile_face", { personId, faceId }),
  getMe: (profileId: string) => invoke<string | null>("get_me", { profileId }),
  getMeSummary: (profileId: string) => invoke<PersonSummary | null>("get_me_summary", { profileId }),
  setMe: (profileId: string, personId: string | null) =>
    invoke<void>("set_me", { profileId, personId }),
  pictureFaces: (pictureId: string) => invoke<FaceView[]>("picture_faces", { pictureId }),
  alignPicture: (pictureId: string, force: boolean) =>
    invoke<void>("align_picture", { pictureId, force }),
  setVersionAlignment: (versionId: string, x: number, y: number, scale: number) =>
    invoke<void>("set_version_alignment", { update: { versionId, x, y, scale } }),
  rescanPictureFaces: (pictureId: string) => invoke<number>("rescan_picture_faces", { pictureId }),
  personPictures: (personId: string) =>
    invoke<WithThumbs<FaceBox[]>>("person_pictures", { personId }),
  peopleTogether: (personId: string) =>
    invoke<WithThumbs<PersonTogether[]>>("people_together", { personId }),
  confirmFace: (faceId: string, personId: string) =>
    invoke<FaceView>("confirm_face", { faceId, personId }),
  rejectFace: (faceId: string) => invoke<FaceView>("reject_face", { faceId }),
  clearFace: (faceId: string) => invoke<FaceView>("clear_face", { faceId }),
  removeFace: (faceId: string) => invoke<void>("remove_face", { faceId }),
  addManualFace: (versionId: string, x: number, y: number, width: number, height: number) =>
    invoke<FaceView>("add_manual_face", { request: { versionId, x, y, width, height } }),
  nameFaces: (faceIds: string[], personId: string) =>
    invoke<void>("name_faces", { request: { faceIds, personId } }),
  reviewFaces: () => invoke<WithThumbs<FaceView[]>>("review_faces"),
  faceClusters: () => invoke<WithThumbs<FaceBox[][]>>("face_clusters"),
  unscannedFaces: () => invoke<number>("unscanned_faces"),
  faceAttention: () => invoke<Attention>("face_attention"),
  aloneFaces: () => invoke<WithThumbs<FaceView[]>>("alone_faces"),
  getFaceSettings: () => invoke<FaceSettings>("get_face_settings"),
  setFaceSettings: (value: FaceSettings) => invoke<void>("set_face_settings", { value }),
  startFaceScan: () => invoke<void>("start_face_scan"),
  cancelFaceScan: () => invoke<void>("cancel_face_scan"),
  getFaceScanProgress: () => invoke<FaceScanProgress | null>("get_face_scan_progress"),
  getFileWriteProgress: () => invoke<FileWriteProgress | null>("get_file_write_progress"),
  viewModes: (id: string) => invoke<Record<string, ViewMode>>("view_modes", { id }),
  setViewMode: (id: string, place: ViewPlace, mode: ViewMode) =>
    invoke<void>("set_view_mode", { id, place, mode }),
  listGroups: () => invoke<PeopleGroup[]>("list_groups"),
  createGroup: (name: string, note: string | null) =>
    invoke<PeopleGroup>("create_group", { draft: { name, note } }),
  updateGroup: (id: string, name: string, note: string | null) =>
    invoke<PeopleGroup>("update_group", { id, draft: { name, note } }),
  setGroupMembers: (id: string, members: string[]) =>
    invoke<PeopleGroup>("set_group_members", { id, members }),
  deleteGroup: (id: string) => invoke<void>("delete_group", { id }),
  eventAssignments: (id: string) => invoke<EventAssignments>("event_assignments", { id }),
  setEventPeople: (id: string, people: string[]) =>
    invoke<void>("set_event_people", { id, people }),
  setEventGroups: (id: string, groups: string[]) =>
    invoke<void>("set_event_groups", { id, groups }),
  setEventEnd: (id: string, end: PartialDate | null) => invoke<void>("set_event_end", { id, end }),
  listAlbums: () => invoke<AlbumSummary[]>("list_albums"),
  getAlbum: (id: string) => invoke<AlbumDetails>("get_album", { id }),
  createAlbum: (name: string) => invoke<AlbumDetails>("create_album", { name }),
  renameAlbum: (id: string, name: string) => invoke<AlbumDetails>("rename_album", { id, name }),
  setAlbumLink: (id: string, eventId: string | null) =>
    invoke<AlbumDetails>("set_album_link", { id, eventId }),
  setAlbumPictures: (id: string, pictures: string[]) =>
    invoke<AlbumDetails>("set_album_pictures", { id, pictures }),
  setAlbumEvents: (id: string, events: string[]) =>
    invoke<AlbumDetails>("set_album_events", { id, events }),
  addAlbumPictures: (id: string, pictures: string[]) =>
    invoke<AlbumDetails>("add_album_pictures", { id, pictures }),
  removeAlbumPictures: (id: string, pictures: string[]) =>
    invoke<AlbumDetails>("remove_album_pictures", { id, pictures }),
  setAlbumDescription: (id: string, description: string | null) =>
    invoke<AlbumDetails>("set_album_description", { id, description }),
  setAlbumCover: (id: string, pictureId: string | null) =>
    invoke<AlbumDetails>("set_album_cover", { id, pictureId }),
  setEventDescription: (id: string, description: string | null) =>
    invoke<void>("set_event_description", { id, description }),
  setEventCover: (id: string, pictureId: string | null) =>
    invoke<void>("set_event_cover", { id, pictureId }),
  movePicturesToEvent: (pictures: string[], eventId: string) =>
    invoke<void>("move_pictures_to_event", { pictures, eventId }),
  releasePictures: (pictures: string[]) => invoke<void>("release_pictures", { pictures }),
  placeAlbum: (request: PlaceRequest) => invoke<AlbumDetails>("place_album", { request }),
  clearAlbumLocation: (id: string) => invoke<AlbumDetails>("clear_album_location", { id }),
  previewDelete: (target: DeleteTarget) => invoke<DeletePreview>("preview_delete", { target }),
  deleteLibraryItems: (target: DeleteTarget, removePictures = true) =>
    invoke<number>("delete_library_items", { target, removePictures }),
  listKeywords: () => invoke<KeywordCount[]>("list_keywords"),
  renameKeyword: (from: string, to: string) =>
    invoke<BulkEditSummary>("rename_keyword", { from, to }),
  removeKeyword: (keyword: string) => invoke<BulkEditSummary>("remove_keyword", { keyword }),
  searchPictures: (query: PictureQuery) => invoke<SearchView>("search_pictures", { query }),
  suggestSearch: (text: string) => invoke<SearchSuggestions>("suggest_search", { text }),
  untaggedFaces: (eventId: string | null, albumId: string | null) =>
    invoke<FaceView[]>("untagged_faces", { eventId, albumId }),
  homeBoard: () => invoke<HomeBoard>("home_board"),
  addRelative: (request: RelativeRequest) => invoke<string>("add_relative", { request }),
  setPartnership: (request: PartnershipUpdate) => invoke<void>("set_partnership", { request }),
  removeRelationship: (id: string) => invoke<void>("remove_relationship", { id }),
  relationshipsOf: (personId: string) =>
    invoke<RelationshipView[]>("relationships_of", { personId }),
  kinshipBetween: (fromId: string, toId: string) =>
    invoke<KinshipReport>("kinship_between", { fromId, toId }),
  familyTree: (
    focusId: string,
    mode: TreeMode,
    depth: number,
    options: {
      partnerOfCenter?: boolean;
      showPartners?: boolean;
    } = {},
  ) =>
    invoke<FamilyTree>("family_tree", {
      focusId,
      mode,
      depth,
      partnerOfCenter: options.partnerOfCenter ?? false,
      showPartners: options.showPartners ?? true,
    }),
  pictureFamily: (pictureId: string) => invoke<FamilyTree>("picture_family", { pictureId }),
  lifeMarkers: (personId: string) => invoke<LifeMarker[]>("life_markers", { personId }),
  listResidences: (personId: string) => invoke<Residence[]>("list_residences", { personId }),
  addResidence: (personId: string, place: string, date: PartialDate | null) =>
    invoke<Residence>("add_residence", { personId, place, date }),
  removeResidence: (id: string) => invoke<void>("remove_residence", { id }),
  exportGedcom: (path: string) => invoke<void>("export_gedcom", { path }),
};
