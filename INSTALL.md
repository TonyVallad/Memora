# Install Memora on another computer

These steps install a Windows build of Memora. The other computer does not need Git, Rust, Node, or the source code.

The installer is not signed by Windows yet. Windows may warn before it runs.

## Download

Open [the latest Memora release](https://github.com/TonyVallad/Memora/releases/latest) and download the NSIS setup, named like `Memora_0.1.0_x64-setup.exe`. The version in the file name is the version of that release.

If there is no release yet, build one as described in [docs/RELEASE.md](docs/RELEASE.md), then copy `target/release/bundle/nsis/Memora_<version>_x64-setup.exe`.

## Install

1. On the other computer, open the setup file.
2. If Windows says it protected the PC, choose **More info**, then **Run anyway**.
3. Finish the setup and start Memora from the Start menu.

After that first install, a later release is offered when Memora starts. Update downloads and installs it, or Close keeps the current version. Settings can check, download, and install as well. The app closes while that install runs.

Memora needs [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/). Windows 10 version 1803 and later usually already have it. If Memora does not open, install the WebView2 Evergreen Runtime and start Memora again.

Video thumbnails need [ffmpeg](https://ffmpeg.org/) on the PATH. Without it, videos still import and show a placeholder.

## First launch

1. Choose a library folder on the local disk. Memora keeps the pictures and its own data inside that folder. A folder you import from is only read.
2. Create the first user profile. The profile remembers language, theme, and other personal settings.
3. Use Import to copy pictures into the library.

## Use a library that already exists

Close Memora on the computer that currently has the library. Then copy the whole library folder, including the hidden `.memora` folder, to the other computer. On first launch, choose that copied folder.

Keep the library on a local disk. Open it from only one computer at a time.

## If something goes wrong

Release builds write a log to:

`%LOCALAPPDATA%\com.tonyvallad.memora\logs\memora.log`

How a release is published is in [docs/RELEASE.md](docs/RELEASE.md).
