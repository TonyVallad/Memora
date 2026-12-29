# Memora — Code Review

Date: 2026-12-29
Scope: whole repository, static analysis only (no builds or app runs).
Method: full reads of the core infrastructure (`db.rs`, `error.rs` both layers, `state.rs`,
`commands.rs`, `import_job.rs`, `update.rs`, `lock.rs`, `build.rs`, most of `geo.rs`,
`catalog.rs`, `reorganize.rs`, `import.rs`, `faces/engine.rs`, `metadata/write.rs`), targeted
reads of the UI (`ImportProvider.tsx`, `api.ts`, `thumbnails.ts`, `GallerySection.tsx`), plus
repository-wide greps for unwrap/expect discipline, `any` usage, SQL built with `format!`,
listener/timer cleanup, and test counts. CI, Tauri config, capabilities and docs were read in
full.

## Overall assessment

This is, by a wide margin, better than the average codebase of its size and type — and in
several areas better than codebases ten times its size. The architecture rules stated in
AGENTS.md and ARCHITECTURE.md are not just written down, they are actually honored in the
code: business logic really does live in `memora-core`, the Tauri layer really is a thin
command shell, image pixels really are never touched except by explicit rotation, and picture
metadata really is written back into the files with the database treated as a rebuildable
index.

There are **no critical findings**. The findings below are one wrong-error-mapping, one
mid-failure consistency edge in reorganize, one schema invariant that is only enforced in
code, and a handful of efficiency and boilerplate items. The "what I would have done
differently" section is short on purpose: most of what an experienced reviewer would
normally criticize here is either already handled well or is a deliberate, defensible choice.

Rough shape of the code: ~35,000 lines of Rust across 73 files (`memora-core` domain crate +
thin `src-tauri` shell, ~200 registered commands), ~27,000 lines of React/TypeScript across 67
components, 227 unit tests in the core crate, 2 integration test files, CI on Windows and
Linux.

## 1. What the project does well

These are not filler compliments; each one is a practice that most projects skip.

**Error handling discipline.** `memora-core` uses a typed `thiserror` enum with ~40 specific
variants (`crates/memora-core/src/error.rs`); the Tauri layer converts them into a tagged
`CommandError` enum the UI can translate (`src-tauri/src/error.rs`), with a catch-all that
logs at ERROR before becoming `Internal` (`src-tauri/src/error.rs:99-104`). Grep confirms only
**3 `unwrap`/`expect` calls outside test modules** in the entire source tree — the raw count of
800+ is almost entirely test code. This is exceptional discipline.

**Panic recovery.** Every mutex lock recovers from poison instead of bricking the app
(`src-tauri/src/state.rs:56-61`, same pattern in `import_job.rs`). One panicking command
cannot make the app unusable.

**Database practice.** WAL + `foreign_keys=ON` + 15 s `busy_timeout`, 26 append-only
migrations keyed on `PRAGMA user_version`, per-task connections, and a retry-with-backoff for
SQLITE_BUSY (`crates/memora-core/src/db.rs`). Migrations are never edited after release, per
AGENTS.md. Indexes exist for every hot access path (23 indexes, `db.rs:39-538`).

**Library locking.** An OS-level advisory file lock (`try_lock`) plus owner info in a separate
JSON file — the comment correctly notes Windows cannot read a locked file — and the lock is
released by the OS if the process dies (`crates/memora-core/src/lock.rs`), with unit tests.

**Import pipeline.** The best-designed part of the backend (`crates/memora-core/src/import.rs`):
scan → parallel analyze (scoped threads, worker count = `available_parallelism - 1` clamped to
1..4, `import.rs:182-185`) → bounded `sync_channel` for backpressure (`import.rs:202`) → atomic
work counter → **serial** placement so there is exactly one writer to the database and
filesystem (`import.rs:222-251`) → cancellation flag checked on every step. Duplicates are
caught by content hash and perceptual hash, and copies are verified after writing. Progress is
throttled to one event per 150 ms plus phase changes (`src-tauri/src/import_job.rs`). The
"source files are read-only" rule is structurally enforced: placement only ever copies out.

**Metadata write safety.** The most dangerous operation in a photo app — rewriting the user's
files — is the most carefully guarded (`crates/memora-core/src/metadata/write.rs`): the new
file is built in memory, checked (image hash must be unchanged, metadata must read back as
written), then replaced via temp-file + `sync_all` + rename (`write.rs:373-387`); any failure
falls back to an `.xmp` sidecar, and TIFF/HEIC always use sidecars. XMP packets carry 2 KB of
padding so other software can edit them in place (`write.rs:30`). The integration test
`crates/memora-core/tests/real_pictures.rs` writes into copies of real pictures and asserts
the structural image hash is unchanged and unmanaged EXIF survives — exactly the right test for
this risk.

**Face recognition.** Models are embedded at build time from checksum-pinned downloads
(`crates/memora-core/build.rs:17-49`), ONNX plans are optimized once (`faces/engine.rs:96-100`),
parallel scan workers get their own engine instance with the reason documented
(`faces/engine.rs:64-67`), detection runs at one letterboxed input size so there is one
compiled plan, and thresholds are named constants logged with each run — matching the
reproducibility rules in AGENTS.md.

**UI hygiene.** Zero `any` in `ui/src` (grep-verified), strict TypeScript, balanced listener and
timer cleanup (18 `addEventListener` / 18 `removeEventListener`, 4/4 timeout pairs), native
`loading="lazy"` thumbnails served over the Tauri asset protocol (`ui/src/thumbnails.ts`,
`Thumbnail.tsx:33`), a virtualized gallery (`GallerySection.tsx:348`), no state-management or
data-fetching libraries — consistent with the stated project constraints.

**Security surface.** Tight CSP (script `self`+`blob`, connect/img restricted to IPC, asset
protocol and the two tile servers), minimal capabilities (`core:default` + dialog only — no
shell, no fs plugin), updater signature pubkey configured with an HTTPS endpoint, and no
network anywhere in face processing.

**Repository and supply chain.** Git objects total ~4.9 MiB: the 39 MB face model and ~45 MB of
GeoNames data are gitignored and fetched at build time with pinned SHA-256 verification. CI runs
fmt/clippy `-D warnings`/tests/typecheck/lint on both Windows and Linux, with the model and geo
downloads cached.

**Documentation.** SPEC, ARCHITECTURE, ROADMAP, RELEASE and a daily-updated CHANGELOG are current,
and the code comments explain *why* at exactly the right density (doc comments appear where
behavior is not obvious, per the convention — and they mostly do).

## 2. Efficiency

The architecture is efficient where it counts: parallel analyze with backpressure, serial DB
writes, throttled progress events, lazy thumbnails, virtualization where the list can be large,
once-cached ONNX plans, and a gazetteer compiled into the binary instead of queried over a
network. The concrete inefficiencies found, in order of impact:

1. **Gazetteer search re-folds every city on every keystroke** (`geo.rs:503-544`).
   `search_cities` calls `fold()` and `starts_word` (which splits) on each city's name and ASCII
   name per query — roughly 2 allocations and 2 splits per city, per keystroke, over ~40k+
   cities. The folded forms are static: the gazetteer is parsed once into a `OnceLock`
   (`geo.rs:594-597`). Precompute `fold(name)`/`fold(ascii)` at parse time (store them on `City`
   or in a parallel index) and the search becomes allocation-free per query. If search latency
   is ever noticed, a sorted prefix index is the next step.
2. **Import context value is not memoized** (`ui/src/import/ImportProvider.tsx:181-195`). The
   context value is a fresh object literal every render, and `progress` updates every ~150 ms
   during an import, so every consumer of `ImportContext` re-renders on each tick regardless of
   which fields it uses. Wrapping the value in `useMemo` keyed on the exposed state is a
   one-line fix. (Related: there is no `React.memo` anywhere in `ui/src`, which is fine for
   family-scale data but worth knowing if lists grow.)
3. **State lock held across I/O in a few commands** (`src-tauri/src/commands.rs:54-58, 66-92`).
   `get_status` and `open_library` hold the `AppState` mutex while doing DB/file work; Tauri runs
   commands concurrently, so everything queues behind them. The codebase already knows the right
   pattern — `library_access()` exists precisely "so it doesn't hold the state lock while
   working" (`state.rs:26-34`) — applying it to these two commands would remove the last
   lock-across-I/O cases. (`select_profile`/`delete_profile` also write the config file under
   the lock; same idea.)
4. **Update download is buffered fully in memory and then cloned** (`src-tauri/src/update.rs`).
   `pending_bytes` clones the entire installer `Vec<u8>` (`update.rs:213-221`) just to release
   the lock; taking the bytes out of the state (`Option::take`) avoids a tens-of-MB memcpy.
   Buffering the download in RAM at all is acceptable for installer-sized files; streaming to a
   temp file would be sturdier for very large updates.
5. Minor query-shape items: `closest()` recomputes both distances per comparison in `min_by`
   (`geo.rs:546-552` — compute once into a vec); `picture_thumb` runs five correlated subqueries
   per row where one join would do (`catalog.rs:67-99`); `update_picture_fields` delete/re-inserts
   keywords per save (`catalog.rs:653-662`, fine at this scale).

None of these are urgent for a family library; items 1 and 2 are the ones I would actually fix.

## 3. Findings

Severity: **major** = worth fixing soon, **minor** = real but low impact, **nit** = polish.

| # | Severity | Where | Finding |
|---|----------|-------|---------|
| 1 | minor | `src-tauri/src/error.rs:89` | `AlbumNotFound` and `GroupNotFound` both map to `PictureNotFound`, so a missing album shows the user a "picture not found" message. The mapping loses information the UI could translate correctly. Fix: add dedicated kinds (or one `NotFound { what }` kind). |
| 2 | minor | `crates/memora-core/src/reorganize.rs:170-237` | `apply_reorganize` renames files in a loop and commits the DB transaction only at the end (`reorganize.rs:237`). If a rename fails mid-plan, the DB updates roll back but the already-moved files stay moved — the index points at old paths until a rescan repairs it. (The rest of the function is genuinely defensive: paths outside the library are skipped, `..`/`.` segments are rejected at `reorganize.rs:251` and `video.rs:214`, target collisions get unique names.) Fix options: two-phase (rename all, then update), or roll back completed renames on error, or document "run a rescan after a failed reorganize". |
| 3 | nit | `crates/memora-core/src/catalog.rs:439-448` | `recent_pictures` uses scalar subqueries without `LIMIT` that assume at most one primary version per picture. Nothing in the schema enforces that invariant (`db.rs` has only `version_picture ON version(picture_id)`). A partial unique index would make the assumption explicit: `CREATE UNIQUE INDEX version_primary ON version(picture_id) WHERE is_primary = 1` as migration 27. |
| 4 | nit | `crates/memora-core/build.rs:17-28, 82-98` | Model and GeoNames URLs point at mutable refs (`refs/heads/main`, undated dumps). Checksums are pinned, so upstream drift fails the build loudly — good — but pinning to release tags/commits would make builds reproducible rather than merely verified. |
| 5 | nit | `crates/memora-core/src/metadata/write.rs:373-387` | `replace_file` syncs the file but not the containing directory after the rename. Irrelevant on Windows; on POSIX a directory fsync would make the rename durable across power loss. |
| 6 | observation | `crates/memora-core/src/db.rs` + `docs/ARCHITECTURE.md` | `picture.event_id` is `NOT NULL` and every insert (including every test fixture) must fabricate an event, while the architecture doc describes event membership as optional for the UI. The code is consistent — events are foundational, not optional — but the doc wording and the schema disagree, and the cost shows up in test helpers. Worth one sentence of clarification in ARCHITECTURE.md. |

Checked and found clean (no finding): SQL built with `format!` (all 5 sites use internal
constants/column names only), path traversal in reorganize and video paths, listener/timer leaks,
`unwrap` in production paths, `any` in TypeScript, command registration gaps.

## 4. What I would have done differently

Kept deliberately short — these are the few places I would push further, with honest trade-offs.

1. **The 35 `set_*` commands** (`src-tauri/src/commands.rs:143-653`). Each is the same
   lock → call `profiles::set_x` → return shape, ~12 lines each. This is the single largest
   block of duplicated code in the project. I would generate them with a small declarative macro
   (keeps every command name and payload identical for the TS side, deletes the duplication), or
   collapse them into one typed `set_preference` command if the per-setting commands are not
   load-bearing for the UI. The current form is not wrong — it is explicit and typed — it is
   just 400+ lines that change whenever a setting is added.
2. **Hand-mirrored `api.ts`** (1,520 lines, with comments like "must match MAX_NAME_LEN in
   profiles.rs"). The mirror is careful and type-checked, but it is a second source of truth that
   can drift silently when a Rust type changes shape. `ts-rs` or `tauri-specta` would generate
   these types at build time. Trade-off: one more build dependency and generated-code friction in
   a project that deliberately keeps dependencies few — so this is a judgment call, not a
   mistake. If the command surface keeps growing, codegen starts paying for itself.
3. **Precompute the gazetteer fold** (finding in §2.1) — the clearest "free" efficiency win.
4. **Memoize the import context value** (§2.2) — one-line fix, real effect during imports.
5. **Test the Tauri shell.** `src-tauri` has zero tests, and finding #1 (wrong error mapping) is
   exactly the kind of bug a small mapping test would have caught. The core crate's test culture
   is excellent; extending even a thin mapping test to the shell would close the last gap.
6. **Consider a directory fsync in `replace_file`** if Linux ever becomes a first-class target
   (it is on the roadmap) — nit #5.

What I would *not* change, despite being able to criticize it: the no-async-runtime choice
(std threads + Tauri's async commands are sufficient here and keep the dependency tree small);
per-task SQLite connections (correct for the workload and the busy-retry design); the dev-profile
`opt-level = 3` for dependencies (deliberate debug-run speed); plain CSS instead of a framework;
the absence of a state-management library. Each matches a stated project constraint, and the
code stays consistent with them.

## 5. Notes on method

- Counts cited (35 `set_*` commands, 3 non-test unwraps, 0 `any`, 227 unit tests, 18/18 listener
  pairs) come from repository-wide greps on 2026-12-29.
- Findings were verified by reading the cited code, not inferred from file names. One candidate
  finding raised during the review — that `apply_reorganize` trusts the client-built plan — was
  checked and **rejected**: the core re-validates every path and rejects traversal.
- No builds, tests or app runs were performed (static analysis only, per the review scope).