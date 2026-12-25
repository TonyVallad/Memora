# Release builds

How to build a production Memora on your machine, where the files end up, and how to check size and feel.

Dev mode (`pnpm dev`) is for day-to-day work: debug Rust, Vite hot reload, slower startup. A **release** build is what you ship or install: optimized Rust, production UI assets, and (on Windows) installers. Use that to judge binary size and real-world speed.

Milestone 9 in [ROADMAP.md](ROADMAP.md) still tracks formal installers, Linux packaging, and a large-library performance pass. This page is the local recipe until those are done.

## Prerequisites

Same as development, from the repository root:

- Rust stable (1.94+)
- Node 24+
- pnpm 10
- On Windows: WebView2 (normally already present)
- On Linux: the WebKitGTK / Tauri system packages your CI or Tauri docs list for your distro

Install UI dependencies once (or after lockfile changes):

```bash
pnpm install
```

## Build

From the repository root:

```bash
pnpm build
```

That runs `tauri build`, which:

1. Builds the UI (`pnpm -C ui build`) into `ui/dist`
2. Compiles the Tauri app and `memora-core` in **release** mode
3. Produces platform bundles (installers) when bundling is enabled

The first release build can take a long time (full optimized compile). Later ones reuse Cargo’s cache and are faster. Equivalent command: `pnpm tauri build`.

## Output locations

Paths are relative to the repository root. Folder names under `bundle/` depend on the OS and Tauri version.

### Windows

| Artifact | Typical path |
| --- | --- |
| App executable | `src-tauri/target/release/Memora.exe` |
| NSIS installer | `src-tauri/target/release/bundle/nsis/` |
| MSI installer | `src-tauri/target/release/bundle/msi/` |

`tauri.conf.json` sets `"targets": "all"`, so Windows usually gets both NSIS and MSI when the toolchain can build them.

### Linux

| Artifact | Typical path |
| --- | --- |
| App binary | `src-tauri/target/release/memora` |
| Packages (deb, AppImage, …) | `src-tauri/target/release/bundle/` |

Exact package types depend on what is installed on the builder (e.g. tools for `.deb` or AppImage).

## Check size

**PowerShell (Windows):**

```powershell
Get-ChildItem src-tauri\target\release\Memora.exe,
  src-tauri\target\release\bundle\nsis\*.exe,
  src-tauri\target\release\bundle\msi\*.msi -ErrorAction SilentlyContinue |
  Select-Object FullName, @{N='MB';E={[math]::Round($_.Length/1MB, 1)}}
```

**Bash (Linux or Git Bash):**

```bash
ls -lh src-tauri/target/release/Memora.exe \
  src-tauri/target/release/memora \
  src-tauri/target/release/bundle/*/* 2>/dev/null
```

Compare the standalone executable and the installer(s). Installers are usually larger than the raw binary because they package the app and payload.

## Run the release app (feel speed)

Do **not** use `pnpm dev` for this. Either:

**Run the release binary directly**

```powershell
.\src-tauri\target\release\Memora.exe
```

```bash
./src-tauri/target/release/memora
```

**Or** install from the NSIS/MSI (Windows) or the Linux package, then launch Memora like a normal installed app.

Things worth noticing on a release build: cold start, opening a library, gallery scroll, opening the viewer, family tree pan/zoom, and import or face scan on a realistic library. Formal “~50,000 pictures” checks stay on the roadmap.

## Dev vs release (quick reference)

| | Dev (`pnpm dev`) | Release (`pnpm build`) |
| --- | --- | --- |
| Purpose | Edit UI and logic quickly | Size, speed, installers |
| Rust | Debug | Optimized |
| UI | Vite, hot reload | Static build in `ui/dist` |
| Startup | Slower | Closer to what users see |
| Output | Running process only | `target/release/` + `bundle/` |

## Troubleshooting

- **Build fails on missing UI deps**: run `pnpm install` from the repo root.
- **Rust compile errors**: run `cargo clippy --workspace --all-targets -- -D warnings` and fix those first; CI uses the same bar.
- **No installer folder**: the `.exe` / binary may still be under `src-tauri/target/release/`. Bundling can fail if a platform packager is missing; the release binary is still useful for timing and size.
- **Stale UI in the app**: run a clean `pnpm build` again so `beforeBuildCommand` rebuilds `ui/dist`.

## Related

- [AGENTS.md](../AGENTS.md) — everyday commands and project rules
- [ROADMAP.md](ROADMAP.md) — Milestone 9 (Linux & release)
- [ARCHITECTURE.md](ARCHITECTURE.md) — stack and layout
