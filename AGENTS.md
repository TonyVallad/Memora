# AGENTS.md

Guidance for AI coding agents working on Memora.

## Project

Memora is a desktop family photo gallery: image versions with side-by-side comparison, a map of where pictures were taken, face recognition and tagging, person profiles, and a genealogy tree. It is built with a Rust backend, a React + TypeScript UI, and Tauri.

## Read first

- [docs/SPEC.md](docs/SPEC.md): what the app does and how it should behave.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): decisions, code layout, technology choices, data model.
- [docs/ROADMAP.md](docs/ROADMAP.md): milestones, current progress, and ideas still to do. Work on the current milestone unless asked otherwise. When the user asks for something later, add it to the roadmap (the milestone it belongs to, or "Later / ideas") instead of leaving it only in the chat.
- [docs/RELEASE.md](docs/RELEASE.md): how to make a release build, where the artifacts are, and how to check size and speed.
- [CHANGELOG.md](CHANGELOG.md): what has already shipped. Add an entry under Unreleased while a change is only local. When that change is committed and pushed, move those entries under a `YYYY-MM-DD` heading in the same commit and leave Unreleased empty. Never push with shipped changes still listed under Unreleased.

## Rules that must never be broken

- **Never modify image pixel data**, except when the user explicitly rotates a picture (pixels are rewritten; metadata is rewritten afterward). Other metadata writes must not re-encode images.
- **Never move, change or delete files outside the library folder** (import sources are read-only).
- **Picture metadata belongs in the files** (date, GPS, description, keywords, people tags); the database is an index of it. Genealogy, profiles, embeddings and albums live in the database.
- **Nothing Windows-only.** Platform-neutral paths, file names valid on Windows and Linux, no Windows-specific APIs without a Linux equivalent.
- **No hard-coded UI text.** Every user-facing string goes through Fluent, with entries in all four locales (en, fr, es, it).
- **Prefer icons on buttons.** Use a labeled text button only when the action is clearer with words (for example primary saves, destructive confirms, or choices that need a name). Close, settings, zoom, delete-from-list, and similar chrome controls should be icons with an accessible label.
- **All business logic lives in `memora-core`.** The Tauri layer only exposes commands/events; the UI holds no business rules.
- **Face recognition and all user data stay local.** No external services for images or face data.

## Workflow

- Only modify files directly relevant to the request.
- For changes that affect multiple files or system behavior, summarize the plan and ask for confirmation before implementing.
- When unsure of intent, ask a brief clarifying question.
- Do not start the app to check a change. The user tests the UI.
- Before adding a dependency (crate or npm package), justify it and ask for approval.
- When a task from the roadmap is completed, tick it in `docs/ROADMAP.md` and add it to `CHANGELOG.md` under Unreleased. Move that entry under the day's date in the commit that pushes it, and leave Unreleased empty.
- Keep a todo list of future work in `docs/ROADMAP.md`. An idea that is not part of the current milestone goes under the milestone it belongs to, or under "Later / ideas", still unchecked.
- Keep `docs/SPEC.md`, `docs/ARCHITECTURE.md`, and `docs/ROADMAP.md` up to date with the behavior and decisions of the same change.
- When a milestone is finished and the checks pass, commit it and push it.

## Coding conventions

General:

- Prefer small, pure, testable functions. Push logic into well-named helpers; keep top-level orchestration minimal.
- Use early returns instead of deep nesting.
- Add doc comments only when behavior is not obvious.
- Write tests for domain logic in `memora-core` (folder naming, date precision, metadata mapping, relationship calculation…).

Rust:

- `rustfmt` and `clippy` clean (no warnings).
- Explicit types on public functions; typed errors (`thiserror`) in `memora-core` rather than catch-all errors.
- Handle specific errors only where the handling is meaningful; don't swallow errors.

TypeScript / React:

- TypeScript strict mode; explicit types on exported functions and component props.
- ESLint and Prettier clean.
- Components display data and call Tauri commands; no business logic in the UI.

Logging (`tracing` in Rust):

- INFO for lifecycle events, DEBUG for shapes/counts/paths/timings, WARN for fallbacks, ERROR for failures.

ML / data operations (face detection, clustering):

- Expose a configurable random seed for any operation involving randomness.
- Log the effective configuration (model, thresholds, seed) of each run so results are reproducible.

## Commands

Run from the repository root. Prerequisites: Rust (stable, 1.94+), Node 24+, pnpm 10.

| Task | Command |
| --- | --- |
| Install UI dependencies | `pnpm install` |
| Run the app (dev, hot reload) | `pnpm dev` |
| Build the installer (see [docs/RELEASE.md](docs/RELEASE.md)) | `pnpm build` |
| Rust tests | `cargo test --workspace` |
| Rust lint | `cargo clippy --workspace --all-targets -- -D warnings` |
| Rust format | `cargo fmt --all` |
| UI typecheck | `pnpm typecheck` |
| UI lint | `pnpm lint` |
| UI format | `pnpm format` |

CI (`.github/workflows/ci.yml`) runs the UI checks and the Rust checks in parallel on Windows and Linux; run them locally before finishing a task.

## Project layout

- `crates/memora-core/`: domain logic (library, database, profiles…), with unit tests next to the code and integration tests in `tests/`.
- `src-tauri/`: Tauri app; `commands.rs` (library and profiles), `import_job.rs` / `rescan_job.rs` (background jobs and their events), `gallery.rs` and `editing.rs` (details, edits, settings) expose core functions to the UI; `error.rs` converts errors into kinds the UI translates.
- `ui/src/`: React app; `api.ts` mirrors the Rust commands and types, `components/` holds screens and widgets, `import/ImportProvider.tsx` holds the import state shared by all screens.
- `locales/<lang>/main.ftl`: translations. A test fails if a locale is missing a message.
- Database migrations: append to `MIGRATIONS` in `crates/memora-core/src/db.rs`; never edit a released one.
