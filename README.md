# Memora

A desktop family photo gallery that connects pictures, people, places and family history.

- Compare different versions of the same picture (original scan, restored, colorized) side by side, with linked zoom.
- See where pictures were taken on a map, filtered by person, date, album or search.
- Tag people with local face recognition, and open their profile with their information, pictures and family tree.
- Explore a genealogy tree showing who is in a picture and how they are related to you.
- Information (location, date, tagged people) is stored inside the picture files, so it travels with them when shared.

Built with Rust, Tauri, React and TypeScript. Windows first, Linux soon after.

## Install and run

To install a Windows build on another computer, follow [INSTALL.md](INSTALL.md).

These steps clone the repository and start Memora from source.

### Prerequisites

- [Git](https://git-scm.com/)
- [Rust](https://www.rust-lang.org/tools/install) stable, 1.94 or newer
- [Node.js](https://nodejs.org/) 24 or newer
- pnpm 10 (`corepack enable`, then `corepack prepare pnpm@10 --activate`)
- [ffmpeg](https://ffmpeg.org/) on the PATH, optional, for video thumbnails

On Windows, also install:

- [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/), with the **Desktop development with C++** workload
- [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/). Windows 10 version 1803 and later usually already have it
- The MSVC Rust toolchain: `rustup default stable-msvc`

On Debian or Ubuntu, install the libraries Tauri needs:

```bash
sudo apt-get update
sudo apt-get install -y build-essential curl wget file libwebkit2gtk-4.1-dev libgtk-3-dev libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf unzip
```

Other Linux distributions need the equivalent WebKitGTK 4.1 packages from the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

### Clone, install, and start

```bash
git clone https://github.com/TonyVallad/Memora.git
cd Memora
pnpm install
pnpm dev
```

The first start compiles the app, so it takes longer. That compile downloads the face-recognition models and the place-name list, and needs a network connection. Later starts reuse what was already downloaded.

### First launch

1. Choose a library folder. Memora keeps the pictures and its own data inside that folder. The folder you import from is only read.
2. Create the first user profile. The profile remembers language, theme, and other personal settings.
3. Use Import to copy pictures into the library.

A release build, and the steps for publishing one, are described in [docs/RELEASE.md](docs/RELEASE.md). Installing that Windows build is described in [INSTALL.md](INSTALL.md). An installed release checks GitHub when it starts and offers a newer version. Settings can check, download, and install it too.

## Status

See the [roadmap](docs/ROADMAP.md) for what is next, and the [changelog](CHANGELOG.md) for what has shipped.

## Documentation

- [Product specification](docs/SPEC.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [Install on another computer](INSTALL.md)
- [Release builds](docs/RELEASE.md)
- [Changelog](CHANGELOG.md)
- [Agent guidelines](AGENTS.md)

## License

[MIT](LICENSE)
