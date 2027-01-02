import { invoke } from "@tauri-apps/api/core";

export const LANGUAGES = ["en", "fr", "es", "it"] as const;
export type Language = (typeof LANGUAGES)[number];
export type DateOrder = "dayFirst" | "monthFirst";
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
  /** Width, in pixels, of the People side panel in the viewer. */
  peoplePanelWidth: number;
  /** Square face crop size on suggestion / review rows. */
  faceReviewSize: number;
  /** Square preview size for the album and event lists. */
  cardSize: number;
  /** Square preview size for the people list. */
  peopleCardSize: number;
  /** Thumbnail size in the gallery and the timeline. */
  pictureSize: number;
  /** Gap, in pixels, between pictures in grids. Zero puts them edge to edge. */
  pictureGap: number;
  /** Show times on a 24-hour clock. */
  clock24h: boolean;
  /** Day first (`29 October 2011`) or month first (`October 29, 2011`). */
  dateOrder: DateOrder;
  /** Tab shown when an album or an event opens. */
  collectionTab: CollectionTab;
  /** Tab shown when an album marked not on the timeline opens. */
  offTimelineTab: CollectionTab;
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
  /** Show each person's relationship to "me" on the family tree. */
  treeShowKinship: boolean;
  /** Show date and resolution on the picture in the viewer (and gallery previews). */
  viewerShowHud: boolean;
  /** Open original + verso side by side when a verso exists. */
  viewerShowVerso: boolean;
  /** Group gallery pictures under day headers. */
  galleryGroupByDate: boolean;
  /** Start with the Undated tray collapsed. */
  galleryUndatedCollapsed: boolean;
  /** Gallery sort field: date or file name. */
  gallerySort: "date" | "name";
  /** Newest-first / Z–A when true. */
  gallerySortDesc: boolean;
  /** Gallery layout: grid or list. */
  galleryLayout: "grid" | "list";
  /** Show the favorite (primary) version in gallery grids. */
  galleryShowFavorite: boolean;
  /** Remember N on gallery hover previews (separate from the viewer). */
  galleryShowNames: boolean;
  /** People list grouping: first letter, saved groups, or flat. */
  peopleListGroup: "letter" | "groups" | "none";
  /** Show deceased people in the People list when not searching. */
  peopleShowDeceased: boolean;
  /** Albums list grouping: by year or flat. */
  albumsListGroup: "year" | "none";
  /** Import batch image picker: grid or list. */
  importPickerLayout: "grid" | "list";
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
  | { kind: "versionNotAligned" }
  | { kind: "invalidAlignmentPoint" }
  | { kind: "alignmentPointsTooClose" }
  | { kind: "versoNotAligned" }
  | { kind: "invalidLocation" }
  | { kind: "pictureNotFound" }
  | { kind: "eventNotFound" }
  | { kind: "eventFolderTaken"; folder: string }
  | { kind: "invalidDate" }
  | { kind: "versionNotFound" }
  | { kind: "cannotRemoveOriginal" }
  | { kind: "pictureHasSeveralVersions" }
  | { kind: "invalidVersionKind" }
  | { kind: "unsupportedPicture" }
  | { kind: "invalidName" }
  | { kind: "albumFolderReserved" }
  | { kind: "importChoice" }
  | { kind: "relationshipCycle" }
  | { kind: "relationshipExists" }
  | { kind: "relationshipInvalid" }
  | { kind: "reorganizeBlocked"; message: string }
  | { kind: "videoLibraryMissing" }
  | { kind: "videoLibraryOverlap" }
  | { kind: "updateCheckFailed" }
  | { kind: "updateDownloadFailed" }
  | { kind: "updateInstallFailed" }
  | { kind: "updateNotReady" }
  | { kind: "updateReleaseOnly" }
  | { kind: "internal"; message: string };

export interface UpdateCheck {
  currentVersion: string;
  availableVersion: string | null;
  releaseBuild: boolean;
}

export interface UpdateStatus {
  phase: "downloading" | "downloaded" | "installing" | "failed";
  version: string;
  downloaded: number;
  total: number | null;
}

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
  /** Favorite (primary) version — gallery/cover thumbs load this file when showing favorites. */
  primaryVersionId?: string | null;
  /** Original version — used when the gallery is set to show originals. */
  originalVersionId?: string | null;
  /** True for a video kept in the video library. */
  video?: boolean;
  /** File name shown on a video tile. */
  fileName?: string | null;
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

export interface PersonAlbumBoard {
  albums: AlbumSummary[];
  unorganizedCount: number;
  unorganizedCover: PictureThumb | null;
}

export type TimelinePlace = "library" | "search" | "album" | "event" | "person";

export type TimelineBound =
  "albumStart" | "albumEnd" | "eventStart" | "eventEnd" | "born" | "died" | "today" | "pictures";

export interface TimelineAlbum {
  id: string;
  name: string;
  parentId: string | null;
  start: PartialDate | null;
  end: PartialDate | null;
  startTime: TimeOfDay | null;
  endTime: TimeOfDay | null;
  cover: PictureThumb | null;
  pictureIds: string[];
}

export interface TimelineBoard {
  albums: TimelineAlbum[];
  start: PartialDate | null;
  end: PartialDate | null;
  startTime: TimeOfDay | null;
  endTime: TimeOfDay | null;
  startKind: TimelineBound;
  endKind: TimelineBound;
}

export interface AlbumSummary {
  id: string;
  name: string;
  parentId: string | null;
  eventId: string | null;
  pictureCount: number;
  /** Pictures of the album and all its subalbums, each counted once. */
  treePictureCount: number;
  /** Display start (album dates when set, else first home picture). Year grouping uses this. */
  start: PartialDate | null;
  /** Display end (album dates when set, else last home picture). */
  end: PartialDate | null;
  cover: PictureThumb | null;
  /** When false, the album is grouped apart on the Albums list and kept off timelines. */
  onTimeline: boolean;
  /** True when the list dates come from the album's own start, not from picture dates. */
  datesFromAlbum: boolean;
}

export type AlbumDateMode = "manual" | "from_pictures" | "unknown";

/** One album in a picture's album chain: its home album and that album's parents. */
export interface PictureAlbum {
  id: string;
  name: string;
  /** True when the picture is in the album directly or through an included event. */
  member: boolean;
}

export interface AlbumDetails {
  id: string;
  name: string;
  parentId: string | null;
  eventId: string | null;
  dateMode: string;
  start: PartialDate | null;
  end: PartialDate | null;
  /** Range shown under the album name, including dates taken from the pictures. */
  displayStart: PartialDate | null;
  displayEnd: PartialDate | null;
  startTime: TimeOfDay | null;
  endTime: TimeOfDay | null;
  pictures: string[];
  events: string[];
  description: string | null;
  coverPictureId: string | null;
  cover: PictureThumb | null;
  latitude: number | null;
  longitude: number | null;
  precision: LocationPrecision | null;
  place: PlaceName;
  /** When false, the album is grouped apart on the Albums list and kept off timelines. */
  onTimeline: boolean;
}

export interface ReorganizeMove {
  pictureId: string;
  fromPath: string;
  toPath: string;
  reason: string;
  /** Home album the picture belongs to, null when it has no album. */
  albumName: string | null;
}

export interface ReorganizePlan {
  moves: ReorganizeMove[];
  conflicts: string[];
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
  /** With albumId: all (default), direct (no subalbum), or one child. */
  albumScope?: AlbumScope;
  albumChildId?: string | null;
  eventId?: string | null;
  versionKind?: string | null;
  untaggedFaces?: boolean;
  noLocation?: boolean;
  noDate?: boolean;
  /** Pictures that do not belong to an album. */
  noAlbum?: boolean;
  /** Pictures dated on this exact day. */
  day?: PartialDate | null;
}

export type AlbumScope = "all" | "direct" | "child";

export interface SearchHit {
  id: string;
  hasThumbnail: boolean;
  eventId: string;
  eventLabel: string | null;
  eventDate: PartialDate | null;
  eventEnd: PartialDate | null;
  date: PartialDate | null;
  /** Exact time of day when known; used for chronological sort within a day. */
  time: TimeOfDay | null;
  /** Primary version path inside the library. */
  path: string;
  width: number | null;
  height: number | null;
  primaryVersionId: string | null;
  /** Original version id when the favorite is not the original. */
  originalVersionId: string | null;
  /** Verso version id when this picture has a verso. */
  versoVersionId: string | null;
  /** True when a version other than the original or a verso is missing an alignment point. */
  needsAlignment: boolean;
  people: string[];
  video: boolean;
  fileName: string | null;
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

export interface YearCount {
  year: number;
  count: number;
  /** January to December. */
  months: number[];
  /** Dated to the year only. */
  noMonth: number;
}

export interface PlaceCount {
  name: string;
  count: number;
}

export interface AlbumCount {
  id: string;
  name: string;
  count: number;
}

export interface LibraryStatistics {
  pictures: number;
  videos: number;
  albums: number;
  events: number;
  people: number;
  faces: number;
  taggedFaces: number;
  suggestedFaces: number;
  located: number;
  undated: number;
  storageBytes: number;
  years: YearCount[];
  decades: { decade: number; count: number }[];
  topPeople: PersonSummary[];
  countries: PlaceCount[];
  cities: PlaceCount[];
  largestAlbums: AlbumCount[];
  overview: StatisticsOverview;
}

export interface DatedPicture {
  picture: PictureThumb;
  date: PartialDate;
}

export interface DateCount {
  date: PartialDate;
  count: number;
}

export interface StatisticsOverview {
  peoplePerPicture: { nobody: number; one: number; two: number; more: number };
  cameras: { top: PlaceCount[]; other: number; models: number };
  datePrecision: { day: number; month: number; year: number; decade: number; undated: number };
  byDecade: { decade: number; count: number }[];
  /** Monday to Sunday. */
  weekdays: number[];
  hours: number[];
  inAlbum: number;
  described: number;
  withFaces: number;
  highlights: {
    oldest: DatedPicture | null;
    newest: DatedPicture | null;
    busiestDay: DateCount | null;
    busiestYear: DateCount | null;
    closestPair: { first: PersonSummary; second: PersonSummary; count: number } | null;
    averageAlbum: number | null;
    colorized: number;
    versos: number;
  };
}

export interface StatisticsView {
  thumbnailsDir: string;
  statistics: LibraryStatistics;
}

export interface ImportBatchPictures {
  thumbnailsDir: string;
  pictures: PictureThumb[];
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

export interface SkippedFile {
  name: string;
  path: string;
  /** Seconds since the Unix epoch, when the file date is known. */
  modified: number | null;
  size: number;
}

/** A file to import, with the folder the user chose. */
export interface SourceFile {
  path: string;
  sourceRoot: string;
}

/** A file left out of an import because the library already has the same image. */
export interface ImportDuplicate extends SourceFile {
  existing: {
    picture: PictureThumb;
    /** Path inside the picture or video library. */
    path: string;
    /** Home album names from the root album down. Empty without an album. */
    albums: string[];
  };
}

export interface ImportSummary {
  progress: ImportProgress;
  failures: { path: string; reason: FailureReason }[];
  skippedFiles: SkippedFile[];
  duplicates: ImportDuplicate[];
  /** Source files copied although the library already had them. */
  importedAnyway: string[];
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

export interface ImportPicture {
  id: string;
  hasThumbnail: boolean;
  /** Library-relative path of the original (filename sort / labels). */
  path: string;
  width: number | null;
  height: number | null;
  primaryVersionId: string | null;
  originalVersionId: string | null;
  video: boolean;
  fileName: string | null;
  versions: VersionInfo[];
}

export interface PlanAlbumView {
  id: string;
  name: string;
  parentPlanId: string | null;
  parentAlbumId: string | null;
  existingAlbumId: string | null;
  createdAlbumId: string | null;
  /** The content of this folder goes directly into the existing album. */
  merged: boolean;
  /** Subalbum with the same name, already in the album this one is merged into. */
  joinedAlbumId: string | null;
  onTimeline: boolean;
  pictureIds: string[];
  cover: PictureThumb | null;
  adding: boolean;
  latitude: number | null;
  longitude: number | null;
  precision: string | null;
}

export interface ImportAlbumBoard {
  albums: PlanAlbumView[];
  loose: string[];
  existing: AlbumSummary[];
}

export interface PlanDateView {
  id: string;
  name: string;
  pictureCount: number;
  folderStart: PartialDate | null;
  folderEnd: PartialDate | null;
  pictureStart: PartialDate | null;
  pictureEnd: PartialDate | null;
  correspond: boolean;
  existing: boolean;
  dateMode: string;
  start: PartialDate | null;
  end: PartialDate | null;
  startTime: TimeOfDay | null;
  endTime: TimeOfDay | null;
  pictureStartTime: TimeOfDay | null;
  pictureEndTime: TimeOfDay | null;
  midnightCount: number;
  clearTimes: boolean;
  fileDateMode: string;
  fileDate: PartialDate | null;
  days: PlanDayView[];
}

export interface PlanDayView {
  date: PartialDate | null;
  pictureIds: string[];
  forcedDate: PartialDate | null;
}

export interface ImportDateBoard {
  albums: PlanDateView[];
}

export interface PlanAlbumEdit {
  id: string;
  name: string;
  onTimeline: boolean;
  latitude: number | null;
  longitude: number | null;
  precision: string | null;
}

export interface PlanDateEdit {
  id: string;
  dateMode: string;
  start: PartialDate | null;
  end: PartialDate | null;
  startTime: TimeOfDay | null;
  endTime: TimeOfDay | null;
  clearTimes: boolean;
  fileDateMode: string;
  fileDate: PartialDate | null;
  clearDayDates: boolean;
  dayPictureIds: string[];
  dayDate: PartialDate | null;
}

export interface ImportReview {
  batchId: string;
  phase: "versions" | "organize" | "dates" | "people" | "suggest" | "tag" | "recap";
  suggestions: ImportSuggestion[];
  loose: string[];
  pictures: ImportPicture[];
  albums: AlbumSummary[];
  events: ImportEventOption[];
}

export interface ImportBatchSummary {
  id: string;
  createdAt: number;
  status: string;
  pictureCount: number;
  inAlbumCount: number;
  looseCount: number;
  albums: string[];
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
  albumDateMode?: AlbumDateMode | null;
  albumStart?: PartialDate | null;
  albumEnd?: PartialDate | null;
  albumParentId?: string | null;
  albumLatitude?: number | null;
  albumLongitude?: number | null;
  albumPrecision?: LocationPrecision | null;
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

/** Must match the video extensions in `memora-core/src/video.rs`. */
export const VIDEO_EXTENSIONS = [
  "mp4",
  "m4v",
  "mov",
  "avi",
  "mkv",
  "webm",
  "3gp",
  "wmv",
  "mpg",
  "mpeg",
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
  /** First alignment point, normalized to the oriented picture. */
  alignPoint1: AlignPoint | null;
  /** Second alignment point, normalized to the oriented picture. */
  alignPoint2: AlignPoint | null;
}

export interface AlignPoint {
  x: number;
  y: number;
}

export const VERSION_KINDS = [
  "restored",
  "colorized",
  "upscaled",
  "cropped",
  "edited",
  "verso",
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

export type BulkTimeMode = "keep" | "clear";

/** Set or clear the taken date on many pictures. */
export interface BulkDateEdit {
  pictureIds: string[];
  /** null clears date and time. */
  date: PartialDate | null;
  /** When date is set: keep each picture's time, or clear times. */
  time?: BulkTimeMode;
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
  /** Thumbnail to crop: the picture id for the favorite, or the original version id. */
  cropThumbId: string;
  cropX: number;
  cropY: number;
  cropWidth: number;
  cropHeight: number;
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
  cropThumbId: string;
  cropX: number;
  cropY: number;
  cropWidth: number;
  cropHeight: number;
  status: string;
  personId: string | null;
  personName: string | null;
  givenName: string | null;
  familyName: string | null;
  nickname: string | null;
  /** Age on the picture's date, when both that date and the birth date are known. */
  pictureAge: PictureAge | null;
  confidence: number | null;
  candidates: FaceCandidate[];
}

export interface CollectionFaces {
  suggested: FaceView[];
  untagged: FaceView[][];
}

export type TagPickerScope = "album" | "event" | "import";

export interface TagPickerPeople {
  scope: TagPickerScope;
  tagged: PersonSummary[];
  matches: PersonSummary[];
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
  /** True when a death date or place is recorded. */
  deceased: boolean;
}

export type PeopleListGroup = "letter" | "groups" | "none";
export type AlbumsListGroup = "year" | "none";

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

export type PictureAge =
  | { kind: "years"; years: number }
  | { kind: "yearsMonths"; years: number; months: number }
  | { kind: "weeksDays"; weeks: number; days: number };

export interface FaceSettings {
  matchThreshold: number;
  clusterSeed: number;
  /** 1 is a tight crop. Higher shows more of the picture around the face. */
  cropMargin: number;
  /** Smallest detector score kept. Lower finds more faces. */
  detectMinScore: number;
  /** Named untagged faces on Import Faces before matching known people. */
  importMatchEvery: number;
  /** Older than this many years, a picture shows the age in years only. */
  ageYearsOnlyAfter: number;
  /** Older than this many months, a picture shows years and months. */
  ageMonthsAfter: number;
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
  appVersion: () => invoke<string>("app_version"),
  checkForUpdate: () => invoke<UpdateCheck>("check_for_update"),
  downloadUpdate: () => invoke<void>("download_update"),
  installUpdate: () => invoke<void>("install_update"),
  getStatus: () => invoke<AppStatus>("get_status"),
  inspectFolder: (path: string) => invoke<FolderInspection>("inspect_folder", { path }),
  openLibrary: (path: string) => invoke<AppStatus>("open_library", { path }),
  startImport: (sources: string[]) => invoke<void>("start_import", { sources }),
  startImportAnyway: (files: SourceFile[]) => invoke<void>("start_import_anyway", { files }),
  cancelImport: () => invoke<void>("cancel_import"),
  getImportProgress: () => invoke<ImportProgress | null>("get_import_progress"),
  importReview: () =>
    invoke<{ thumbnailsDir: string; review: ImportReview | null }>("import_review"),
  assignImport: (request: AssignRequest) => invoke<void>("assign_import", { request }),
  skipImportSuggestion: (suggestionId: string) =>
    invoke<void>("skip_import_suggestion", { suggestionId }),
  setImportPhase: (
    batchId: string,
    phase: "versions" | "organize" | "dates" | "people" | "suggest" | "tag" | "recap",
  ) => invoke<void>("set_import_phase", { batchId, phase }),
  importAlbumBoard: (batchId: string) =>
    invoke<ImportAlbumBoard>("import_album_board", { batchId }),
  moveImportPictures: (batchId: string, pictureIds: string[], planAlbumId: string | null) =>
    invoke<void>("move_import_pictures", { batchId, pictureIds, planAlbumId }),
  createImportAlbum: (
    batchId: string,
    name: string,
    parentPlanId: string | null,
    parentAlbumId: string | null,
    onTimeline: boolean,
    pictureIds: string[],
  ) =>
    invoke<string>("create_import_album", {
      batchId,
      name,
      parentPlanId,
      parentAlbumId,
      onTimeline,
      pictureIds,
    }),
  useExistingImportAlbum: (batchId: string, albumId: string, pictureIds: string[]) =>
    invoke<string>("use_existing_import_album", { batchId, albumId, pictureIds }),
  setImportDestination: (
    batchId: string,
    planAlbumId: string,
    albumId: string | null,
    merge: boolean,
  ) => invoke<void>("set_import_destination", { batchId, planAlbumId, albumId, merge }),
  updateImportAlbum: (batchId: string, edit: PlanAlbumEdit) =>
    invoke<void>("update_import_album", { batchId, edit }),
  importDateBoard: (batchId: string) => invoke<ImportDateBoard>("import_date_board", { batchId }),
  setImportAlbumDates: (batchId: string, edit: PlanDateEdit) =>
    invoke<void>("set_import_album_dates", { batchId, edit }),
  applyImportPlan: (batchId: string) => invoke<void>("apply_import_plan", { batchId }),
  dismissImportReview: (batchId: string) => invoke<void>("dismiss_import_review", { batchId }),
  listImportBatches: () => invoke<ImportBatchSummary[]>("list_import_batches"),
  importBatchPictures: (batchId: string) =>
    invoke<ImportBatchPictures>("import_batch_pictures", { batchId }),
  deleteImportBatch: (batchId: string) => invoke<number>("delete_import_batch", { batchId }),
  importFaces: (batchId: string) =>
    invoke<{
      thumbnailsDir: string;
      faces: FaceView[];
      untagged: FaceView[][];
      confirmed: number;
    }>("import_faces", {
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
  setPeoplePanelWidth: (id: string, width: number) =>
    invoke<UserProfile>("set_people_panel_width", { id, width }),
  setCollectionTab: (id: string, tab: CollectionTab) =>
    invoke<UserProfile>("set_collection_tab", { id, tab }),
  setOffTimelineTab: (id: string, tab: CollectionTab) =>
    invoke<UserProfile>("set_off_timeline_tab", { id, tab }),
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
  setTreeShowKinship: (id: string, show: boolean) =>
    invoke<UserProfile>("set_tree_show_kinship", { id, show }),
  setViewerShowHud: (id: string, show: boolean) =>
    invoke<UserProfile>("set_viewer_show_hud", { id, show }),
  setViewerShowVerso: (id: string, show: boolean) =>
    invoke<UserProfile>("set_viewer_show_verso", { id, show }),
  setGalleryGroupByDate: (id: string, group: boolean) =>
    invoke<UserProfile>("set_gallery_group_by_date", { id, group }),
  setGalleryUndatedCollapsed: (id: string, collapsed: boolean) =>
    invoke<UserProfile>("set_gallery_undated_collapsed", { id, collapsed }),
  setGallerySort: (id: string, sort: "date" | "name", descending: boolean) =>
    invoke<UserProfile>("set_gallery_sort", { id, sort, descending }),
  setGalleryLayout: (id: string, layout: "grid" | "list") =>
    invoke<UserProfile>("set_gallery_layout", { id, layout }),
  setGalleryShowFavorite: (id: string, show: boolean) =>
    invoke<UserProfile>("set_gallery_show_favorite", { id, show }),
  setGalleryShowNames: (id: string, show: boolean) =>
    invoke<UserProfile>("set_gallery_show_names", { id, show }),
  setPeopleListGroup: (id: string, group: PeopleListGroup) =>
    invoke<UserProfile>("set_people_list_group", { id, group }),
  setAlbumsListGroup: (id: string, group: AlbumsListGroup) =>
    invoke<UserProfile>("set_albums_list_group", { id, group }),
  setImportPickerLayout: (id: string, layout: "grid" | "list") =>
    invoke<UserProfile>("set_import_picker_layout", { id, layout }),
  setPeopleShowDeceased: (id: string, show: boolean) =>
    invoke<UserProfile>("set_people_show_deceased", { id, show }),
  listPersonPins: (profileId: string) => invoke<string[]>("list_person_pins", { profileId }),
  setPersonPin: (profileId: string, personId: string, pinned: boolean) =>
    invoke<string[]>("set_person_pin", { profileId, personId, pinned }),
  planReorganize: () => invoke<ReorganizePlan>("plan_reorganize"),
  applyReorganize: (plan: ReorganizePlan) => invoke<number>("apply_reorganize", { plan }),
  setPreviewSize: (id: string, kind: "cards" | "people" | "pictures" | "faces", size: number) =>
    invoke<UserProfile>("set_preview_size", { id, kind, size }),
  setPictureGap: (id: string, gap: number) => invoke<UserProfile>("set_picture_gap", { id, gap }),
  setClock24h: (id: string, clock24h: boolean) =>
    invoke<UserProfile>("set_clock_24h", { id, clock24h }),
  setDateOrder: (id: string, dateOrder: DateOrder) =>
    invoke<UserProfile>("set_date_order", { id, dateOrder }),
  getPictureDetails: (id: string) => invoke<PictureDetails>("get_picture_details", { id }),
  editPicture: (id: string, patch: MetadataPatch) =>
    invoke<PictureDetails>("edit_picture", { id, patch }),
  editEventPictures: (eventId: string, patch: MetadataPatch) =>
    invoke<BulkEditSummary>("edit_event_pictures", { eventId, patch }),
  editPicturesDate: (edit: BulkDateEdit) => invoke<BulkEditSummary>("edit_pictures_date", { edit }),
  editEvent: (eventId: string, change: EventChange) =>
    invoke<EventEditResult>("edit_event", { eventId, change }),
  getMetadataWriting: () => invoke<MetadataWriting>("get_metadata_writing"),
  setMetadataWriting: (value: MetadataWriting) => invoke<void>("set_metadata_writing", { value }),
  getVideoLibrary: () => invoke<string | null>("get_video_library"),
  setVideoLibrary: (path: string) => invoke<string>("set_video_library", { path }),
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
  /** When `pictureId` is set, only unnamed faces in that picture's album (or import batch). */
  startFaceMatch: (pictureId?: string | null) =>
    invoke<void>("start_face_match", { pictureId: pictureId ?? null }),
  /** Matches only the unnamed faces of one picture. */
  startPictureFaceMatch: (pictureId: string) =>
    invoke<void>("start_picture_face_match", { pictureId }),
  setPrimaryVersion: (versionId: string) => invoke<void>("set_primary_version", { versionId }),
  removeVersion: (versionId: string) => invoke<void>("remove_version", { versionId }),
  unlinkVersion: (versionId: string) => invoke<string>("unlink_version", { versionId }),
  setVersionSuffix: (versionId: string, name: string | null) =>
    invoke<VersionInfo>("set_version_suffix", { versionId, name }),
  rotateVersion: (versionId: string, direction: "clockwise" | "counterClockwise") =>
    invoke<VersionInfo>("rotate_version", { versionId, direction }),
  nearDuplicates: () => invoke<NearDuplicateView>("near_duplicates"),
  dismissNearDuplicate: (pictureId: string, otherId: string) =>
    invoke<void>("dismiss_near_duplicate", { pictureId, otherId }),
  dismissAllNearDuplicates: () => invoke<number>("dismiss_all_near_duplicates"),
  dismissNearDuplicatesAmong: (pictureIds: string[]) =>
    invoke<number>("dismiss_near_duplicates_among", { pictureIds }),
  listPeople: () => invoke<WithThumbs<PersonSummary[]>>("list_people"),
  tagPickerPeople: (faceIds: string[], albumId: string | null, eventId: string | null) =>
    invoke<WithThumbs<TagPickerPeople>>("tag_picker_people", { faceIds, albumId, eventId }),
  searchPeople: (query: string) => invoke<WithThumbs<PersonSummary[]>>("search_people", { query }),
  preferredTagPeople: (pictureId: string) =>
    invoke<string[]>("preferred_tag_people", { pictureId }),
  getPerson: (id: string) => invoke<Person>("get_person", { id }),
  savePerson: (id: string | null, draft: PersonDraft) =>
    invoke<Person>("save_person", { id, draft }),
  deletePerson: (id: string) => invoke<void>("delete_person", { id }),
  setProfileFace: (personId: string, faceId: string | null) =>
    invoke<void>("set_profile_face", { personId, faceId }),
  getMe: (profileId: string) => invoke<string | null>("get_me", { profileId }),
  getMeSummary: (profileId: string) =>
    invoke<PersonSummary | null>("get_me_summary", { profileId }),
  setMe: (profileId: string, personId: string | null) =>
    invoke<void>("set_me", { profileId, personId }),
  pictureFaces: (pictureId: string) => invoke<FaceView[]>("picture_faces", { pictureId }),
  alignPicture: (pictureId: string, force: boolean) =>
    invoke<void>("align_picture", { pictureId, force }),
  setAlignmentPoint: (versionId: string, index: number, x: number, y: number) =>
    invoke<void>("set_alignment_point", { update: { versionId, index, x, y } }),
  rescanPictureFaces: (pictureId: string) => invoke<number>("rescan_picture_faces", { pictureId }),
  personPictures: (personId: string) =>
    invoke<WithThumbs<FaceBox[]>>("person_pictures", { personId }),
  personAlbums: (personId: string) =>
    invoke<WithThumbs<PersonAlbumBoard>>("person_albums", { personId }),
  peopleTogether: (personId: string) =>
    invoke<WithThumbs<PersonTogether[]>>("people_together", { personId }),
  confirmFace: (faceId: string, personId: string) =>
    invoke<FaceView>("confirm_face", { faceId, personId }),
  confirmFaces: (faceIds: string[], personId: string) =>
    invoke<void>("confirm_faces", { request: { faceIds, personId } }),
  rejectFace: (faceId: string) => invoke<FaceView>("reject_face", { faceId }),
  rejectFaces: (faceIds: string[]) => invoke<void>("reject_faces", { faceIds }),
  rejectFacesAs: (faceIds: string[], personId: string) =>
    invoke<void>("reject_faces_as", { faceIds, personId }),
  clearFace: (faceId: string) => invoke<FaceView>("clear_face", { faceId }),
  removeFace: (faceId: string) => invoke<void>("remove_face", { faceId }),
  addManualFace: (versionId: string, x: number, y: number, width: number, height: number) =>
    invoke<FaceView>("add_manual_face", { request: { versionId, x, y, width, height } }),
  nameFaces: (faceIds: string[], personId: string) =>
    invoke<void>("name_faces", { request: { faceIds, personId } }),
  reviewFaces: () => invoke<WithThumbs<FaceView[]>>("review_faces"),
  faceClusters: () => invoke<WithThumbs<FaceBox[][]>>("face_clusters"),
  unscannedFaces: () => invoke<number>("unscanned_faces"),
  aloneFaces: () => invoke<WithThumbs<FaceView[]>>("alone_faces"),
  getFaceSettings: () => invoke<FaceSettings>("get_face_settings"),
  setFaceSettings: (value: FaceSettings) => invoke<void>("set_face_settings", { value }),
  startFaceScan: () => invoke<void>("start_face_scan"),
  startCollectionFaceRescan: (albumId: string | null, eventId: string | null) =>
    invoke<void>("start_collection_face_rescan", { albumId, eventId }),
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
  timelineBoard: (
    pictureIds: string[],
    place: TimelinePlace,
    albumId: string | null,
    eventId: string | null,
    personId: string | null,
    today: PartialDate,
  ) =>
    invoke<TimelineBoard>("timeline_board", {
      pictureIds,
      place,
      albumId,
      eventId,
      personId,
      today,
    }),
  getAlbum: (id: string) => invoke<AlbumDetails>("get_album", { id }),
  pictureAlbums: (pictureId: string) => invoke<PictureAlbum[]>("picture_albums", { pictureId }),
  createAlbum: (name: string) => invoke<AlbumDetails>("create_album", { name }),
  createChildAlbum: (name: string, parentId: string | null) =>
    invoke<AlbumDetails>("create_child_album", { name, parentId }),
  setAlbumParent: (id: string, parentId: string | null) =>
    invoke<AlbumDetails>("set_album_parent", { id, parentId }),
  setAlbumDates: (
    id: string,
    mode: AlbumDateMode,
    start: PartialDate | null,
    end: PartialDate | null,
  ) => invoke<AlbumDetails>("set_album_dates", { id, mode, start, end }),
  setAlbumOnTimeline: (id: string, onTimeline: boolean) =>
    invoke<AlbumDetails>("set_album_on_timeline", { id, onTimeline }),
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
  collectionFaces: (eventId: string | null, albumId: string | null) =>
    invoke<CollectionFaces>("collection_faces", { eventId, albumId }),
  libraryStatistics: () => invoke<StatisticsView>("library_statistics"),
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
