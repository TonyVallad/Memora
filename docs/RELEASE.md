# Release builds

How to publish a Memora release, how installed copies update themselves, and how to build a production binary on your machine.

Dev mode (`pnpm dev`) is for day-to-day work: debug Rust, Vite hot reload, slower startup. A **release** build is what you ship or install: optimized Rust, production UI assets, and (on Windows) installers. Use that to judge binary size and real-world speed.

Milestone 9 in [ROADMAP.md](ROADMAP.md) still tracks a tested Linux build, a large-library performance pass, and user documentation. Early releases can still be development builds. Friends and family install one of those builds once. Later, Memora offers the next version when it starts, or from Settings.

## Publish a release

The release workflow builds Windows and Linux, signs the installers, and uploads them to a GitHub Release. Installed copies read `https://github.com/TonyVallad/Memora/releases/latest/download/latest.json`.

Do these steps in order.

1. Finish the change. Run the checks in [AGENTS.md](../AGENTS.md): `cargo fmt`, `cargo clippy`, `cargo test`, `pnpm typecheck`, `pnpm lint`, and `pnpm format`.
2. Raise the version in all three files, and keep them equal:
   - `Cargo.toml` (`[workspace.package] version`)
   - `src-tauri/tauri.conf.json` (`version`)
   - `ui/package.json` (`version`)
3. Move the `CHANGELOG.md` entries from Unreleased under that day's date, and leave Unreleased empty.
4. Commit that version and push `main`.
5. Create a tag that matches the version, with a `v` prefix, and push the tag:

```bash
git tag v0.1.1
git push origin v0.1.1
```

Replace `0.1.1` with the version you just set. The workflow fails if the tag and the three version fields differ.

6. Watch the Release workflow on GitHub Actions until the Windows and Linux jobs succeed.
7. Open the GitHub Release and check that it is a normal release, not a draft and not a prerelease. A draft or a prerelease is invisible to `releases/latest`, so installed copies would not see it. The release must contain the Windows NSIS setup, its `.sig` file, and `latest.json`.
8. Start an installed copy. If its version is older, Memora offers Update or Close. Update downloads the new setup, installs it, and starts again. Settings can also check, download, and install. On Windows the app closes while the installer runs.

The first copy that contains the updater still has to be installed by hand. A copy installed before the updater cannot fetch the next version.

## One-time update setup

The updater accepts only an installer signed with the Memora update key. That signature is separate from Windows code signing. The installer can still be unsigned by Windows, and Windows may warn before the first manual install.

The private key lives outside the repository, at `%USERPROFILE%\.tauri\memora.key` on Windows, or `~/.tauri/memora.key` on Linux. The public key is in `src-tauri/tauri.conf.json`. If the private key is lost, copies already installed cannot accept another update.

GitHub Actions needs these repository secrets:

- `TAURI_SIGNING_PRIVATE_KEY`: the contents of the private key file
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: the key password, empty if the key has none

To store them again from the machine that holds the key:

```powershell
Get-Content -Raw "$env:USERPROFILE\.tauri\memora.key" | gh secret set TAURI_SIGNING_PRIVATE_KEY
gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD --body ""
```

Keep a backup of the private key somewhere that is not the repository. Do not commit it.

A local `pnpm build` also needs the private key, because the release build writes the updater signature:

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content -Raw "$env:USERPROFILE\.tauri\memora.key"
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ""
pnpm build
```

`pnpm dev` does not check for updates and does not need the key.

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
| App executable | `target/release/memora.exe` |
| NSIS installer | `target/release/bundle/nsis/` |
| MSI installer | `target/release/bundle/msi/` |

`tauri.conf.json` sets `"targets": "all"`, so Windows usually gets both NSIS and MSI when the toolchain can build them.

### Linux

| Artifact | Typical path |
| --- | --- |
| App binary | `target/release/memora` |
| Packages (deb, AppImage, …) | `target/release/bundle/` |

Exact package types depend on what is installed on the builder (e.g. tools for `.deb` or AppImage).

## Check size

**PowerShell (Windows):**

```powershell
Get-ChildItem target\release\memora.exe,
  target\release\bundle\nsis\*.exe,
  target\release\bundle\msi\*.msi -ErrorAction SilentlyContinue |
  Select-Object FullName, @{N='MB';E={[math]::Round($_.Length/1MB, 1)}}
```

**Bash (Linux or Git Bash):**

```bash
ls -lh target/release/memora.exe \
  target/release/memora \
  target/release/bundle/*/* 2>/dev/null
```

Compare the standalone executable and the installer(s). Installers are usually larger than the raw binary because they package the app and payload.

## Run the release app (feel speed)

Do **not** use `pnpm dev` for this. Either:

**Run the release binary directly**

```powershell
.\target\release\memora.exe
```

```bash
./target/release/memora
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
- **No installer folder**: the `.exe` / binary may still be under `target/release/`. Bundling can fail if a platform packager is missing; the release binary is still useful for timing and size.
- **Stale UI in the app**: run a clean `pnpm build` again so `beforeBuildCommand` rebuilds `ui/dist`.

## Related

- [INSTALL.md](../INSTALL.md) — install a Windows build on another computer
- [AGENTS.md](../AGENTS.md) — everyday commands and project rules
- [ROADMAP.md](ROADMAP.md) — Milestone 9 (Linux & release)
- [ARCHITECTURE.md](ARCHITECTURE.md) — stack and layout
