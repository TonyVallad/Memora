# Install Memora on another computer

These steps install a Windows build of Memora. The other computer does not need Git, Rust, Node, or the source code.

The installer is not signed yet. Windows may warn before it runs.

## What to copy

From the computer that built Memora, copy this file:

`target/release/bundle/nsis/Memora_0.1.0_x64-setup.exe`

The MSI in `target/release/bundle/msi/` installs the same app. The NSIS setup is enough.

Also copy this instruction file if the other computer does not have the repository.

## Install

1. On the other computer, open `Memora_0.1.0_x64-setup.exe`.
2. If Windows says it protected the PC, choose **More info**, then **Run anyway**.
3. Finish the setup and start Memora from the Start menu.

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

How the installer itself is built is in [docs/RELEASE.md](docs/RELEASE.md).
