# Memora – Architecture

How Memora is built. For what it does, see [SPEC.md](SPEC.md). For the order of work and ideas still to do, see [ROADMAP.md](ROADMAP.md). Shipped changes are listed in [CHANGELOG.md](../CHANGELOG.md).

## Decisions

| Topic | Decision |
| --- | --- |
| Backend language | Rust |
| App shell | Desktop app built with [Tauri](https://tauri.app) |
| UI | React + TypeScript |
| Operating systems | Windows first, Linux soon after. Nothing may be Windows-only. |
| Users | One library per install, used by one or more **user profiles** (no PIN/password). Profiles share all library data; only personal settings differ. Family members on other computers share pictures and data between installs (no server). |
| Storage | Library folder on local disk, managed by Memora |
| File organization | Imported files are copied into the library and organized by Memora (see SPEC, "Library folder structure"). Original file names are kept. |
| Metadata write-back | Written inside the picture file by default; sidecar `.xmp` as fallback or option. Pure-Rust writer (no Exiv2, which is GPL). |
| AI colorization/restoration | Not built in for now; results made in external tools are imported as versions |
| Library size target | A few tens of thousands of photos |
| Starting data | No existing genealogy or face data; everything is built from scratch |
| UI languages | English, French, Spanish, Italian |
| Privacy controls | Not needed (all data is local and personal) |

When a new decision is made, add it to this table.

## Principles

- **Files are the source of truth for picture metadata.** Date, location, description, keywords and people tags live in the picture files. The database is an index that can be rebuilt from the files ("Rescan library").
- **The database is the source of truth for everything else**: genealogy, person profiles, face embeddings, albums, user profiles and their settings, library settings.
- **User profiles only hold personal settings** ("me", language, theme, UI state, and the remembered preview sizes). Library data is never owned by or filtered per profile. `user_profile.card_size` is the square used by the album and event lists (96–280, default 160). `people_card_size` is the people list (same range, default 140). `picture_size` is the gallery and timeline thumbnail (96–320, default 180). `collection_tab` is the tab an album or event opens on (`gallery`, `timeline`, `map`, or `people`; default `gallery`). `profile_tab` is the tab a person's profile opens on (`gallery`, `map`, `timeline`, `information`, `tree`, or `people`; default `gallery`). `tree_zoom` is `cursor` (the wheel zooms toward the pointer) or `center`. `tree_mode` is the view the Family tree page opens on (`full`, `hourglass`, `ancestors`, or `descendants`; default `full`). `profile_tree_mode` is the view a person's genealogy tree tab opens on (same values; default `hourglass`). `tree_depth` is how many generations a person's genealogy tree shows (`0` means everyone connected; default `2`). `family_tree_depth` is how many generations the Family tree page opens with (default `3`). `tree_show_partners` and `tree_show_partner_family` are the tree settings panel defaults (partners on; partner's family off). `viewer_show_hud` is whether the viewer shows date and resolution on the picture (default on; H toggles). `sibling_order` is `oldest` or `youngest` (default `oldest`) and controls how brothers and sisters are laid out on the tree.
- **Image pixels are never modified.** Metadata writes rewrite only the metadata block, without re-encoding.
- **Pictures are identified by a hash of their image data**, not of the whole file, so metadata writes don't change their identity.
- **People and pictures have stable UUIDs**, also written into the files, so they can be matched across family members' libraries.
- **All logic lives in Rust.** The UI displays data and sends commands; it holds no business rules.
- **Long operations run as background jobs** (import, face analysis, metadata writing, rescans) and report progress to the UI.

## Code layout

```
Memora/
  Cargo.toml              Cargo workspace
  crates/
    memora-core/          all domain logic; no dependency on Tauri, testable on its own
  src-tauri/              Tauri app: thin layer exposing memora-core as commands and events
  ui/                     React + TypeScript (Vite)
  locales/                Fluent translation files (en, fr, es, it), shared by UI and backend
  docs/
```

Keeping `memora-core` separate from the Tauri app means the logic can be tested without the UI and reused later (for example by a command-line tool).

`memora-core` modules (existing and planned):

| Module | Responsibility |
| --- | --- |
| `library` | Opening a library folder (`.memora/`, database, lock), folder inspection |
| `import` | Import pipeline: scan sources, analyse in parallel, copy + verify, thumbnails, catalog insert |
| `intake` | The pages after a copy: version links, albums and events from source folders, people named in the files, face suggestions, then tagging that batch |
| `layout` | Library folder layout: event folders, dates and labels read from source folder names, file name conflicts |
| `dates` | Partial dates (day / month / year / decade), parsing, sort keys, folder prefixes |
| `formats` | Picture format detection from file contents |
| `fingerprint` | File hash and metadata-independent image hash (see below) |
| `perceptual` | dHash of the oriented image, used only to suggest near-duplicate versions |
| `thumbnails` | Thumbnail decoding, resizing and cache paths |
| `catalog` | Events, pictures and versions in the database; gallery and details queries |
| `metadata` | Reading and writing EXIF / XMP, sidecar fallback, file modification stamps |
| `editing` | Picture and event edits: files first, then the index; event folder renames |
| `rescan` | Reconciling the index with the library folder (changes, moves, new and missing files) |
| `settings` | Library-wide settings stored in the database (metadata writing mode) |
| `align` | Places each version inside the original's pixels (one scale and a shift), by luminance correlation |
| `versions` | Adding, linking, promoting and removing versions; near-duplicate suggestions |
| `faces` | Face detection, embeddings, matching, clustering, suggestions |
| `people` | Persons, person profiles, face tags |
| `profiles` | User profiles and their personal settings |
| `genealogy` | Relationships, tree queries, "relationship to me", GEDCOM export |
| `geo` | Map query, place search, reverse geocoding |
| `search` | Queries and filters. Smart albums are left for later |
| `sharing` | Family package export/import and merge |
| `db` | SQLite schema, migrations, queries |
| `jobs` | Background job queue and progress reporting |

## Technology choices

- **Database**: SQLite (embedded, single file in `<Library>/.memora/`), with versioned migrations.
- **Where settings live**:
  - User profiles, personal settings and library settings: in the library database, so they follow the library when it's moved or opened from another OS account.
  - App-level config (library folder path, last used profile, window size): a small file in the OS app-data folder (`%APPDATA%` on Windows, `~/.config` on Linux).
- **Library lock**: a lock file in `<Library>/.memora/` (holding the profile name, OS user and machine) prevents the library from being opened by two Memora instances at once.
- **Metadata reading**: pure Rust: `kamadak-exif` for EXIF and `quick-xml` for XMP packets. No native dependency, so builds stay simple on Windows and Linux.
- **Metadata writing**: our own pure-Rust writer in `memora-core`, not Exiv2. Exiv2 is GPL (Memora is MIT) and would add a C++/CMake build on Windows and Linux. The writer only touches metadata containers:
  - XMP: the existing packet is merged, not replaced, so properties written by other software are kept. Written inside JPEG (APP1), PNG (`iTXt`) and WebP (`XMP ` chunk); TIFF and HEIC get an `.xmp` sidecar until in-place writing is added for them.
  - EXIF (JPEG only at first): files without EXIF get a new, minimal EXIF block. Existing EXIF is only changed append-only (values patched in place when their size doesn't change, new entries in a copied IFD appended at the end), so offsets used by camera maker notes stay valid.
  - Every write goes to a temporary file that is re-read and checked before it replaces the original: the image hash must be unchanged and the metadata must read back as written. Otherwise the original is left untouched and the sidecar is used.
- **Image hash** (`fingerprint`): a BLAKE3 hash of the image data only, so writing metadata never changes it. JPEG skips APPn/COM segments; PNG skips text, `eXIf` and `tIME` chunks; WebP skips `EXIF`/`XMP ` chunks and the `VP8X` header; TIFF hashes the decoded pixels; HEIC falls back to the whole file for now. Each hash is prefixed with its method (for example `pixels-v1:`) so methods can change later.
- **Import**: runs on a background thread. Files are analysed in parallel (at most 4 workers); files whose image hash is already in the library are not decoded. They are then placed one at a time: duplicates (same image hash) are skipped, the copy goes through a temporary file and is checked against the source hash before being renamed, and a failed database insert removes the copy. Progress is sent to the UI as `import-progress` events (throttled), and the result as an `import-finished` event.
- **Image decoding and thumbnails**: `image` crate (JPEG, PNG, TIFF, WebP). Thumbnails are 480 px JPEGs in `<Library>/.memora/thumbnails/<first 2 chars of id>/<id>.jpg`. The gallery thumbnail uses the picture id (the primary version); each version also has a thumbnail under its own id. Both the thumbnails folder and the library folder are allowed on Tauri's asset protocol, so the viewer can show the full pictures. That scope includes `.memora`. HEIC is imported with a placeholder thumbnail until libheif is added.
- **Near-duplicates**: a 64-bit dHash (9×8 luma, after applying orientation). Hamming distance ≤ 10 is offered as a possible version, up to three closest pictures, and never linked automatically. The hash is stored on the version (`perceptual_hash`, 16 hex digits). HEIC is skipped because it cannot be decoded yet. Backfill runs at the start of import and rescan; the Home screen's change check stays size and modification time only. Solid colours all hash to 0, so they match each other.
- **Versions**: the picture id is the group id. Version files are named with `layout::version_file_name` (`scan_001.colorized.jpg`) and made unique if that name exists. Kind, tool and notes are per file. Adding a version copies the external file, rejects an image hash already in the library, and can become the primary (the gallery thumbnail is then that version's, after the previous primary's thumbnail is kept under the version id). Linking a near-duplicate moves its only file next to the target's original. Removing a version deletes that library file and its sidecars, never the original and never the last version. Database-only metadata mode skips writing the group id into the files. Each version also stores where it sits in the original's pixels (`align_x`, `align_y`, `align_scale`: original pixels per version pixel). The original is `(0, 0, 1)`. A scale of 0 means it has not been aligned. The match is a coarse-to-fine luminance correlation on the oriented images, and the same numbers can be edited by hand. Nothing is written into the picture files.
- **Face detection and recognition**: local only, through `tract-onnx` 0.22 (pure Rust, no ONNX Runtime). Detection is YuNet `face_detection_yunet_2023mar.onnx` (MIT), letterboxed to its exported 640×640 input. Recognition is SFace `face_recognition_sface_2021dec.onnx` (Apache-2.0 as published by OpenCV Zoo; the training-data provenance is not confirmed upstream). Embeddings are 128-d and L2-normalized. A suggestion is made at cosine similarity 0.36 by default (configurable, 0.1–0.95). Opening Suggestions matches stored embeddings of unnamed faces to people already tagged, without detecting faces again. Detections below `face_detect_min` (default 0.8, range 0.3–0.95) are dropped. A rejected suggestion is remembered for that face (cosine ≥ 0.8 against the rejected embedding), not as a permanent ban of the person. Unknown faces are clustered on demand by single linkage, shuffled with a seeded LCG (default seed 1). Each scan logs the model names, the detection score in use, NMS (0.3), match threshold and cluster seed. HEIC is left unscanned until it can be decoded. Face crops in the UI keep the picture's aspect ratio and widen the box until the square is full; `face_crop_margin` (default 1.6, range 1–3) decides how much of the surrounding picture is included. The model files are downloaded by `build.rs` into `crates/memora-core/.models` (gitignored) and compiled into the binary. Naming a face opens a white card under the box, nickname first, then given name and family name. The card moves beside the face, or above it, when it would leave the picture pane. Suggestions open beside that card. Choosing one confirms the face immediately. Each field suggests people by that field only. A name still stored as one string matches its first word as the given name and its last word as the family name. A rescan of one picture adds detections that do not overlap a box already stored, so a removed box can be found again. Boxes are stored on the version where they were detected and drawn on every version by projecting them through the alignment.
- **Map**: raster tiles drawn with MapLibre GL in the UI. Streets come from OpenStreetMap. Satellite, dark and grey come from Esri. The choice is `user_profile.map_style` (`map`, `satellite`, `dark`, `grey`) and stays until that profile changes it. Nearby pins are clustered by the map. A picture with coordinates uses those. A picture without them is drawn at its event's location when the event has one. Picture files are not changed by that. The nearest city and place-name search use GeoNames towns and cities of 1,000 people or more (CC BY 4.0), downloaded by `build.rs` into `crates/memora-core/.geo` (gitignored) and compiled into the app. A lookup does not use the network. Tiles are requested while the map is on screen. Precision is `location_precision` (`exact`, `city`, `region`, `country`) on the picture or, for a location that belongs to the event, on the event. An empty value means exact.
- **Translations**: Project Fluent, which handles French/Spanish/Italian grammar such as gender and plurals. `@fluent/bundle` in the UI and the `fluent` crate in Rust, sharing the same `.ftl` files.
- **Logging**: `tracing` crate. INFO for lifecycle events, DEBUG for shapes/counts/paths/timings, WARNING for fallbacks, ERROR for failures.
- **Reproducibility**: operations with randomness (for example face clustering) take a configurable seed, and the effective configuration of each face analysis run is logged.

- **Tooling**: Rust stable (minimum 1.94), pnpm workspace (root `package.json` runs the Tauri CLI, `ui/` is the frontend package), Vite, TypeScript 6 (TypeScript 7 is not yet supported by typescript-eslint), ESLint, Prettier.
- **UI styling**: plain CSS with CSS variables for the light/dark themes (`ui/src/styles.css`); no CSS framework. Shared dialogs live once in `ui/src/components/` (`PersonPicker` for Search people, with `PersonCreateFields` / `PersonCreateForm` for New person); Centered on, face tagging, the relationship calculator, add-relative, and setting "me" (Settings and the sidebar cue) all reuse them.

- **Backend ↔ UI contract**: Tauri commands in `src-tauri/src/` (`commands.rs`, `import_job.rs`, `gallery.rs`, `editing.rs`), mirrored by typed wrappers in `ui/src/api.ts`. Errors are sent as `{ kind, ... }` objects and translated in the UI.
- **Large grids**: `@tanstack/react-virtual`, rendering only the visible rows of the gallery.
- **Viewer**: full images use the asset protocol. Zoom and pan are CSS transforms (no extra library), shared across versions until zoom is unlocked. The magnifier follows a 0–1 point on the fitted image so the same spot is shown on every version. Scale goes up to 20, which reaches pixel level on ordinary photos. Comparison is side by side, or slider, fade and toggle. In the overlay modes each version is drawn inside the original's frame so a crop lines up. Face boxes are projected through that same placement.

## Data model (draft)

- **Picture**: id (UUID, also stored in the files), date taken (exact or approximate), location, description, tags, albums (any number), one event, primary version id.
- **Version**: id, picture id, file path (relative), image data hash, kind (`original`, `restored`, `colorized`, `upscaled`, `cropped`, `edited`, `other`), tool, notes, perceptual hash, width/height, orientation, is primary, alignment in the original's pixels (`align_x`, `align_y`, `align_scale`; the original is 0, 0, 1; a scale of 0 means not aligned yet). The picture id is the group id written into the files. The alignment is not written into the files.
- **Near duplicate**: the newly imported picture, the existing picture it resembles, and the Hamming distance. Dismissing or linking removes the row.
- **Face**: id, picture id, version id, bounding box (top-left, normalized to the oriented image), detection score, embedding, person id (nullable), status (`suggested`, `confirmed`, `unknown`), confidence, source (`detected`, `file`, `manual`). Confirmed faces are written to that version's file as MWG regions (centre `stArea`, plus `memora:PersonId`) and the picture's confirmed names go in `PersonInImage` on every version. Suggestions stay in the database until confirmed.
- **Suggestion rejection**: person id and the embedding that was rejected, so the same face is not suggested as that person again.
- **Person**: id (UUID, stable across family members' libraries), given name, family name, maiden name, nicknames, gender, birth/death dates and places, notes, profile face id. The name written into picture files is the given name and family name joined. A name read from a file as one string is kept until those two fields are filled in. The interface shows `Given name Family name (Nickname)`, with the first nickname in bold, or the given and family names alone when there is no nickname. A profile fills the main area. A profile's "this is me" person is `user_profile.me_person_id`. "Relationship to me" is calculated in `genealogy` from that person and is not stored.
- **Relationship**: id, person A, person B, kind (`parent`, `adoptive_parent`, `step_parent`, `partner`, `sibling`, `half_sibling`), optional start and end dates, and for a partner an optional `union_kind` (`marriage`, `pacs`, or empty when there is no official union). For a parent kind, person A is the parent and person B is the child. Partner and sibling pairs are stored once, with the two ids in text order. Hourglass and the cropped profile tree add the focus person's siblings and partners along the direct line. Full family walks parents, children, and siblings for the chosen number of steps, then optionally adds partners and co-parents of everyone already on that bloodline (`show_partners`, on by default) without walking those partners' natal families. A depth of zero walks until no one new is connected. Optional partner bloodlines (`of_center`) then expand the focus person's partner's own family; those stay off by default. The graph layout keeps each parent's clan on that parent's side when both parents are present. A place a person lived is a `residence` row (place and optional date), separate from picture locations. Kinship walks parent and adoptive-parent links to a closest common ancestor, then names the result (parent, sibling, grandparent, aunt, cousin, and so on). The side is paternal or maternal from the gender of the first parent on the way up from "me". Half-siblings share one parent. Step links, partners, partners of relatives, and relatives of a partner are named only when there is no blood or adoptive path. GEDCOM export writes one `INDI` per person and one `FAM` per partnership or lone parent. None of this is written into picture files.
- **Location**: on a picture, `latitude`, `longitude`, `altitude`, place name and `location_precision` (`exact`, `city`, `region`, `country`; empty means exact), indexed from the file. An event and an album can each have their own location in the database only. A picture that already has a location keeps it. A picture with none is placed on the map at its event's location, or else at an album's. If several albums contain that picture, the one with the earliest `created_at` wins. That point is not written into the file.
- **Event**: id, label, start date (with precision), optional end date (a range; absent when the event is a single date), optional description, optional cover picture, optional location, folder path (named from the start date; none when the event has no pictures), linked people, linked groups, linked albums. The cover is the chosen picture while it still belongs to the event, otherwise the latest picture. Pictures keep their own dates and their own locations. An event with no files is kept when it is linked to a person or a group, or included in an album.
- **People group**: id, name, optional note, member person ids. A person may be in many groups. Family links are relationships, not groups.
- **UserProfile**: id, name, language, theme, map style (streets, satellite, dark or grey), map picture-row height, created at, last used at, "me" person id (nullable). `profile_view` remembers grid, map or timeline for the gallery, search, an album, an event and a person profile.
- **Album**: id, name, optional description, optional cover picture, optional location, optional link to one event (many albums may link to the same event, each holding a different set of pictures of it), the events it includes and the individual pictures it includes. The cover is the chosen picture while it still belongs, otherwise the latest picture. Linking an album to an event does not add that event's pictures; including the event does. Its location never overrides a picture location or the picture's event location. A picture may be in many albums. A smart album (a saved search) is not stored yet. Tags stay free-form keywords, and renaming or removing one rewrites the picture files. Deleting a picture, an album or an event removes the library files (every version and sidecar) only after confirmation, and never files outside the library.
- **Import review**: one row per finished copy (`import_batch`, phase `organize` or `tag`), the source folder of each new picture (`import_item`), and one suggestion per imported folder and subfolder (`import_suggestion`, with the date parsed from the folder name). Confirming a suggestion creates or extends an album and, for the folder you chose, an event, then deletes that suggestion. Dismissing the review deletes the batch only. None of this is written into picture files.

Approximate dates are stored as a value plus a precision (day, month, year, decade, unknown) everywhere they appear.

Each version records its file's size, hash and **modification stamp** (latest modification time of the file and its sidecars, in milliseconds). Comparing size and stamp is how changes made outside Memora are noticed without reading files; versions imported before stamps existed (`NULL`) are compared by size only until the next rescan.

## Library jobs

Imports, rescans and edits all change the library, so the Tauri layer runs at most one of those at a time (`ImportRunning` / `RescanRunning` errors). Imports, rescans and face scans run on their own thread and report progress as events. Saving or deleting a person, naming a group of faces, and editing a picture or an event run on a blocking task. While they rewrite files they report `(processed, total)` through `progress::listen`; the shell emits `file-write-progress` (throttled) and `file-write-finished`. The activity bar shows import, then a library check, then file writing, then a face scan. A face scan can still be running while files are written, and the bar shows the writing until it finishes. Each job uses its own database connection so the UI stays responsive.

Editing writes the files first, then updates the database in one transaction. If a write fails part-way, the versions already written are still recorded (their new hash and stamp), so the index keeps tracking the real files and a rescan can finish the job.

## Cross-platform (Linux readiness)

- Tauri, SQLite, Exiv2 and ONNX Runtime all run on Linux.
- Use `std::path` / platform-neutral path handling only; never hard-code separators or drive letters.
- File names are sanitized for both Windows and Linux rules.
- The UI is tested on both webviews: WebView2 (Windows) and WebKitGTK (Linux), since rendering can differ slightly.
- CI builds and tests on Windows and Linux from the start.
