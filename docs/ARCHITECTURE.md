# Memora – Architecture

How Memora is built. For what it does, see [SPEC.md](SPEC.md). For the order of work, see [ROADMAP.md](ROADMAP.md).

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
| Metadata write-back | Written inside the picture file by default; sidecar `.xmp` as fallback or option |
| AI colorization/restoration | Not built in for now; results made in external tools are imported as versions |
| Library size target | A few tens of thousands of photos |
| Starting data | No existing genealogy or face data; everything is built from scratch |
| UI languages | English, French, Spanish, Italian |
| Privacy controls | Not needed (all data is local and personal) |

When a new decision is made, add it to this table.

## Principles

- **Files are the source of truth for picture metadata.** Date, location, description, keywords and people tags live in the picture files. The database is an index that can be rebuilt from the files ("Rescan library").
- **The database is the source of truth for everything else**: genealogy, person profiles, face embeddings, albums, user profiles and their settings, library settings.
- **User profiles only hold personal settings** ("me", language, theme, UI state). Library data is never owned by or filtered per profile.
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

Planned `memora-core` modules:

| Module | Responsibility |
| --- | --- |
| `library` | Library folder, import (copy + verify), folder/file layout, renames/moves, reconciliation |
| `metadata` | Reading and writing EXIF / IPTC / XMP, sidecar fallback |
| `versions` | Picture groups, version types, primary version |
| `faces` | Face detection, embeddings, matching, clustering, suggestions |
| `people` | Persons, person profiles, face tags |
| `profiles` | User profiles and their personal settings |
| `genealogy` | Relationships, tree queries, "relationship to me", GEDCOM export |
| `geo` | Locations, reverse geocoding |
| `search` | Queries, filters, smart albums |
| `sharing` | Family package export/import and merge |
| `db` | SQLite schema, migrations, queries |
| `jobs` | Background job queue and progress reporting |

## Technology choices

- **Database**: SQLite (embedded, single file in `<Library>/.memora/`), with versioned migrations.
- **Where settings live**:
  - User profiles, personal settings and library settings: in the library database, so they follow the library when it's moved or opened from another OS account.
  - App-level config (library folder path, last used profile, window size): a small file in the OS app-data folder (`%APPDATA%` on Windows, `~/.config` on Linux).
- **Library lock**: a lock file in `<Library>/.memora/` (holding the profile name, OS user and machine) prevents the library from being opened by two Memora instances at once.
- **Metadata read/write**: Exiv2 (via Rust bindings) for full EXIF/IPTC/XMP writing support, including MWG face regions.
- **Image decoding and thumbnails**: `image` crate; HEIC through libheif.
- **Face detection and recognition**: ONNX models run locally through ONNX Runtime (`ort` crate). Model licenses need checking before choosing (some popular face models are non-commercial only).
- **Map**: OpenStreetMap tiles with MapLibre GL in the UI, plus offline reverse geocoding.
- **Translations**: Project Fluent, which handles French/Spanish/Italian grammar such as gender and plurals. `@fluent/bundle` in the UI and the `fluent` crate in Rust, sharing the same `.ftl` files.
- **Logging**: `tracing` crate. INFO for lifecycle events, DEBUG for shapes/counts/paths/timings, WARNING for fallbacks, ERROR for failures.
- **Reproducibility**: operations with randomness (for example face clustering) take a configurable seed, and the effective configuration of each face analysis run is logged.

- **Tooling**: Rust stable (minimum 1.94), pnpm workspace (root `package.json` runs the Tauri CLI, `ui/` is the frontend package), Vite, TypeScript 6 (TypeScript 7 is not yet supported by typescript-eslint), ESLint, Prettier.
- **UI styling**: plain CSS with CSS variables for the light/dark themes (`ui/src/styles.css`); no CSS framework.
- **Backend ↔ UI contract**: Tauri commands in `src-tauri/src/commands.rs`, mirrored by typed wrappers in `ui/src/api.ts`. Errors are sent as `{ kind, ... }` objects and translated in the UI.

Library choices for the UI (zoom/compare viewer, tree graph layout, state management) are made when the corresponding milestone starts, and added here.

## Data model (draft)

- **Picture**: id (UUID, also stored in the files), date taken (exact or approximate), location, description, tags, albums, event, primary version id.
- **Version**: id, picture id, file path, image data hash, type, source/tool, created at, width/height, notes, is original.
- **Face**: id, picture id, bounding box (relative to the original), embedding, person id (nullable), confidence, status (suggested / confirmed / rejected).
- **Person**: id (UUID, stable across family members' libraries), names, gender, birth/death dates and places, notes, profile face id, custom fields.
- **Relationship**: person A, person B, type (parent, partner, adoptive parent…), start/end dates.
- **Location**: id, lat/lng, place name, precision (exact / city / region / country).
- **Event**: id, label, start date (with precision), end date, folder path.
- **UserProfile**: id, name, avatar, "me" person id (nullable), language, theme, UI state, created at, last used at.
- **Album / Tag**.

Approximate dates are stored as a value plus a precision (day, month, year, decade, unknown) everywhere they appear.

## Cross-platform (Linux readiness)

- Tauri, SQLite, Exiv2 and ONNX Runtime all run on Linux.
- Use `std::path` / platform-neutral path handling only; never hard-code separators or drive letters.
- File names are sanitized for both Windows and Linux rules.
- The UI is tested on both webviews: WebView2 (Windows) and WebKitGTK (Linux), since rendering can differ slightly.
- CI builds and tests on Windows and Linux from the start.
