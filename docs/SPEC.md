# Memora – Product Specification

What Memora does and how it should behave. For how it's built, see [ARCHITECTURE.md](ARCHITECTURE.md).

## Project summary

Memora is a family photo gallery that connects **pictures**, **people**, **places** and **family history**.
Beyond browsing photos, it lets you:

- Keep several **versions of the same image** (original scan, restored, AI‑colorized, cropped…) and compare them side by side with synchronized zoom.
- See **where pictures were taken** on an interactive map, filtered by search, album, person or date.
- See pictures **on a timeline** (whole library, search results, albums, a person's life).
- **Tag people using face recognition**, with suggestions based on faces that have already been identified.
- Open a **person profile** with their info, a cropped genealogy tree, every picture they appear in and a map of where those pictures were taken.
- Browse a **genealogy tree** showing who is in a picture and how they are related to "me" (the current user).

### Goals

- Preserve and enrich old family pictures without ever losing the original.
- Make it easy to answer questions like "Who is this?", "Where was this taken?" and "How am I related to them?".
- Work well with large libraries (a few tens of thousands of photos).
- **Store as much information as possible inside the picture files themselves** (location, date, description, tagged people…), so it travels with the pictures when they are copied or shared.
- Make it easy for family members, each with their own copy of Memora, to share pictures and the related data (people, tags, family tree) with each other.

### Non-goals (for now)

- Social network / public sharing features.
- Built-in photo editing beyond simple crop/rotate (editing happens in external tools; results are imported as new versions).
- Built-in AI colorization/restoration: done externally for now, and the results are imported as new versions.
- Cloud storage, or editing the same library from several computers. Each install has one library on local disk, which can be used by several user profiles (see "User profiles").
- Privacy controls (hiding living people's details): all data is local and comes from personal pictures.

### Home Screen

The home screen is the entry point to all the main areas of the app.

- **Header**: app name/logo, global search bar, import button, settings, current user profile (click to switch profile).
- **Recent activity**: last imported pictures, recently added versions, newly tagged people.
- **"Needs attention" panel**:
  - Pictures without a date or location.
  - Home does not count unnamed faces or face suggestions.
- **Quick access tiles**: Gallery, Map, People, Family Tree, Albums.
- **Featured people**: avatars of the most frequently tagged people (click → profile).

## Project UI

### Updates

A release build checks GitHub for a newer Memora when it starts. If the latest release is newer, a popup offers Update or Close. Update downloads that installer, checks its update signature, installs it, and starts again. Close leaves the current version open. The window says that the download or the install is running. A failed check leaves the current version open. A failed download or install says so, and that version can still be used. Settings shows the installed version and can check for updates. If a newer version is there, Settings downloads it, then installs it. A development run shows the installed version and does not check. The check asks GitHub only for the app version. Pictures, faces, and the library are not sent. The first copy that contains this check is installed by hand; later versions can install a newer release after the user accepts it.

### General layout

- **Left sidebar** for navigation. Import is the first item, in the accent colour, with a gap before the rest: Home, Gallery, Events, Albums, Map, People, Family Tree, Statistics, Settings. While an import is running or its review is still open, that item reads Continue import. Each item shows a small icon before its label. At the bottom, when "me" is set, that person's face (or a letter avatar if they have no face yet) as a square with slightly rounded corners, full name with nickname, and how many pictures they are tagged in; clicking the face or name opens their profile. When "me" is not set, a cue opens the same Search people dialog used elsewhere; choosing someone sets them as "me". While an import runs, its progress line sits directly above that block.
- **Main content area** that changes with the selected section.
- **Activity bar**: a thin strip along the bottom of the window while a background job is running, with a short description and a progress bar. It covers import, a library check, writing picture files, and face recognition. Writing picture files is saving or deleting a person (every picture they are in), naming a group of faces, or editing one picture or a whole event. If that overlaps a face scan, the file writing is shown until it finishes, then the scan again. The bar stays up until the job finishes, on every screen except the full-screen picture viewer. Choosing Events, Albums, or People in the sidebar always opens that section's list, even when one item was already open.
- **Right details panel** (collapsible) when a picture is selected: metadata, tagged people, location mini-map, versions, and the albums of the picture — its album and the albums above it — each with a box to add the picture to that album or take it out. The list does not show every album in the library.

### Picture viewer

- Full-screen view with previous/next arrow buttons (keyboard arrows too). Previous and next stay inside the list the viewer was opened from (for example a person's gallery, pictures of two people together, search results, or the main gallery). A back arrow at the top left and a close cross at the top right both leave the viewer and return to where it was opened. Escape does the same.
- Face outlines stay hidden until the pointer is close, then fade in, and fade out again as it moves away. The outline uses the colour of a tagged face and has no fill, so the face stays visible. Names stay centred under the faces even when the pointer is elsewhere, and can be hidden with a button or the N key. A name on the picture is the nickname and family name, or the given name and family name when there is no nickname. When both the picture date and the birth date are known, the age at that date sits under the name, in italic and grey. Older than the years setting (5 by default) the age is only years, such as `12 years`. Older than the months setting (1 by default) and not yet past the years setting, it is years and months, such as `2 years 4 months`, or only the months when the years are zero. A younger age is weeks and days, such as `1 week, 4 days`. A zero part is left out. Weeks and days need both dates to the day; otherwise the label uses the finest unit those dates allow. The same boxes and names are drawn on every version, in the aligned position. Clicking a name opens that person's profile. Dragging the picture does not select those names.
- A people button opens a side panel of everyone tagged in the picture, with their profile picture. It can look for faces on this picture again, and the detection score can be lowered so a missed face, or one that was removed, can be found.
- Versions of one picture can be aligned so a crop, a resize or a colourised copy lines up with the original. A verso is not aligned. Memora does this when the picture is opened, and again from an Align button. The placement (a shift and one scale, in the original's pixels) is stored in the database only; the files are not changed. Adjust alignment lists only the version on screen. The original lists its two points. Another version, other than a verso, lists its two points, and once the matching point on the original is set that crop appears beside the version's point. A point that is set shows a small crop with a cross on the exact spot, then Edit. A point that is not set shows Set point. Points can be set only on the version currently shown. A verso has no alignment points. Set point or Edit waits for a click on that picture. When the original and a version both have their two points, those points set that version's shift and scale. The points stay so they can be edited later.
- Version selector strip at the bottom, centered, only when the picture has more than one version. The original is listed first. The version shown in the gallery is marked on its preview; hovering another preview offers to use that one instead. Hovering a preview also offers to remove that version, after a confirmation, except the original. While comparing, each side has its own strip, and the left side starts on the original. On each picture, the bottom left can show the version name stacked above the resolution, and the bottom right shows the date taken (inside the photo, not in the letterbox). H toggles those overlays; Settings remembers the choice on the profile (on by default). Comparison controls are hidden when there is only one version.
- Info panel: date taken, location, camera/scan info, description, tags, albums.

### Visual style

- Clean, photo-first design that lets the pictures stand out.
- Light and dark themes. (dark by default, but must remember choice next time app opens)
- Desktop application; the layout adapts to the window size.
- **Languages**: English, French, Spanish and Italian. Selectable in settings, with the system language as the default.

## Project Functionalities

### Library & Import

- **First launch**: the user chooses a **library folder** and creates the first **user profile**. Memora manages everything inside the library folder.
- **Video library**: Settings can choose a separate video library folder. It must not sit inside the picture library, and the picture library must not sit inside it. Videos use the same year and album folders as pictures, on the video side. The database stays in the picture library.
- **Importing copies files** into the library folder (see "Library folder structure"). Source files are never moved or changed, and each copy is checked against its source (hash comparison) before the import is considered done. Videos are copied into the video library the same way, without loading the whole file into memory. If an import finds videos and no video library is set, Memora asks for that folder before copying.
- Import from folders, drag & drop, or individual files.
- Supported formats: JPEG, PNG, TIFF (common for scans), HEIC, WebP, RAW (optional). Videos: MP4, M4V, MOV, AVI, MKV, WebM, 3GP, WMV, MPG, MPEG.
- A video date comes from the file metadata: the creation date stored in an MP4, M4V, or MOV header when present, then the capture date the camera embeds in the file (Exif, or the date string in a camera metadata chunk such as the Motion-JPEG AVI of Fujifilm cameras), otherwise the file's modified date. Video files are not rewritten. Videos appear with the pictures in the same albums, including the Albums step of an import. They are left out of Versions and Faces. A tile shows a thumbnail when ffmpeg is installed, otherwise a placeholder, with a play icon and the file name at the bottom left. Clicking a video does not play it.
- Files that are neither pictures nor videos are listed after the scan, with the file name, date, and size in KB, MB, or GB.
- Read EXIF / IPTC / XMP metadata: date taken, GPS coordinates, camera, orientation, description, keywords.
- **Read people tags already stored in the file** (face regions with names, written by Memora or by other software such as Lightroom, digiKam or Picasa). Pictures shared by family members arrive already tagged. A name that is one string, sometimes family name first, is shown both ways. Import asks you to add that person or join them to someone already in the library, and where the given name, family name, or display name differs you choose which value to keep. Joining someone only rewrites their tagged picture files when that chosen name differs from what is already stored; other profile fields stay in the database. A box on each person, checked to start with, capitalizes the first letter of the given name and of the family name. Memora still detects its own face boxes. An imported box is kept only as a place to look: when a detected face sits inside it, that person is suggested on Memora's box. A large box with no detected face inside it is not stored.
- Exact duplicates are skipped on import, then listed with their source path, the album and file of the copy already in the library, and its thumbnail. Any of them can be chosen and imported anyway as a separate picture. The list opens from the import summary or from the review, until that review is finished or Memora is closed. Pictures imported anyway join the open review, which returns to its first step, and go to the album planned for their source folder. Versos and other versions are linked only by hand. The Versions step starts with no pictures listed; **Show all pictures** (off by default) lists every leftover import picture. Each row shows the filename under the main tile: original beside an optional verso (hover **+** to pick), then other versions and an add jacket. Hover enlarges a tile; a size slider (same profile picture size as the gallery) scales the board. Linked verso/versions show their file suffix at the bottom right (click to set a custom one) and a red bin to unlink them back into their own picture. Linking removes that file from the pool. Empty versos are allowed. The picker shows the original on the left, lists it highlighted but not selectable (scrolled into view), remembers grid/list on the profile, and lets you set kind and file suffix (including a custom name). Thumbs keep each picture’s shape (orientation and resolution).
- After import, automatically run face detection and recognition (see People section).
- Pictures with no date or location can be edited manually (with support for approximate dates such as "circa 1950" or "summer 1972").
- Pictures are identified by a hash of their **image data**, not the whole file, so writing metadata into a file doesn't make it look like a new picture.
- **Use existing folder names**: the copy places each picture under its year (or `Undated`) until the Albums step is confirmed. Importing a folder makes that folder the main album, and each subfolder a nested subalbum. Only pictures whose folder is that folder sit in that album box; subalbums sit inside the parent box. Each main album has a destination: a new album in the library root by default, a new album inside an existing album or subalbum, or everything added directly to an existing album, whose own name, dates, location and timeline setting stay. It is chosen with the same album picker as in Album settings. An album placed inside another takes that album’s timeline setting, with its subalbums. When everything is added to an existing album, a subalbum joins the one that already has the same name, unless the dates in its folder name fall outside the dates of that subalbum; the box says so, and changing the name keeps it separate. Changing the destination after Albums was confirmed moves the albums that import created, and deletes the ones left empty. A date or date range in the folder name (`2023-11-15 Tony's Birthday`, `2021-11-15 - 2021-11-16 Anniv Anthony`) is kept for the date check on Albums, including when picture dates are missing. Selected pictures can go into a new album or subalbum, a new album that is not on the timeline, or an existing album chosen with the album picker, or they can be taken out of the current album so they stay in the library and later sort by date. Boxes update as membership changes. An existing album that receives pictures shows its cover and a plus. Each new album box can set a name, whether it is on the timeline, and an optional location, stored in the database only. Pictures in those boxes keep their shape at a shared height, and the picture-size slider changes that height. Hovering a picture shows it enlarged. Files stay where the copy put them until Albums is confirmed, then they move once. Each album box shows a collapsible date and time section: it starts collapsed behind a green check and the message that the picture dates match the folder range when they match, otherwise expanded; the header toggles it, and the expanded section holds the folder and picture ranges, the album date mode, the forced start and end with their times, the timed-midnight count with the clear-times choice, and the choice to keep or force one date on the files. The pictures are grouped by date, oldest first, and the undated pictures last in filename order; a small edit button on each group header opens a dialog that sets one date for every picture of that group. Picture dates correspond when the earliest dated picture falls inside the folder start, and every dated picture falls inside the folder start or the folder start–end range. A first picture that is merely after the folder start does not correspond. A picture outside that range makes the dates wrong. Undated pictures do not break that match. An album with no folder start, or no dated pictures, does not correspond. When they correspond, the album uses the first and last picture dates and times. When they do not, the album is hard-set to the folder start and end, keeping the written precision; a single folder date is both start and end. The first and last file dates can be chosen instead. An existing album that only receives pictures keeps its own dates. Each album shows how many of its pictures are timed `00:00:00`. If that count is more than one, removing the time from every picture in the album starts checked; otherwise the pictures keep their times. The files keep their dates unless one date is set on every picture in the album, or on the pictures of one day. Confirming Albums writes those date and time changes into the picture files, without rewriting pixels, then creates the albums and moves the files. Import review shows the steps in the bottom bar: the import icon, then Versions → Albums → Faces → Review → People, with the current step highlighted and a check on completed ones. Completed steps stay clickable. Each step keeps Back on the left and Continue or Done on the right, fixed at the bottom of the window while the step content scrolls. On Faces, Continue stays disabled until the face scan has finished. The Faces list reloads when the face scan or match finishes. A face scan, and loading that list, wait and try again if the database is briefly locked. Confirming or tagging on Faces does not rematch while suggestions remain. After the suggested names are gone, naming leftover untagged faces waits until a set number of those faces have been named (25 by default, Settings), then matches unnamed faces in that import against known people. A button on Faces starts that match immediately. If the match creates new suggestions, it waits until those are gone and the next batch of untagged tags, or until the button is used. After albums: face suggestions grouped by suggested person (largest group first), then leftover untagged faces grouped by the person with the highest match score, then a per-album review (tag people, edit picture date/location, versions, and choose the album cover from square pictures), then people already named in the files. Recap is not shown. On Faces, every crop starts selected; unselecting one leaves it as a suggestion. Each crop only has Tag manually and Remove face. Confirm batch (check plus label) tags the still-selected crops as that person; the cross rejects them. An untagged group is the faces whose highest match is the same person, even below the usual suggestion threshold. The name keeps a question mark. Unselect any that do not match, then confirm the batch. Each crop still has Tag manually and Remove face. Faces with no match stay together under Unknown. The group under the pointer is highlighted, and a divider separates Suggested names from Untagged faces. Suggested names starts expanded when there are suggestions, and otherwise shows a check with Nothing to confirm. Untagged faces stays collapsed while suggestions remain, and opens when none are left; either section can still be expanded or collapsed. Continue stays available without tagging every face. Hovering a crop still shows the picture enlarged with that face box highlighted. Those pages are kept until you finish, including if you close the app.
- **Import History**: the Import screen has Import and History tabs. History lists past batches (when, picture counts, albums created). Each batch has a section, collapsed at first, with the pictures of that import still in the library. They load only when it is opened, and a click opens the viewer. A bin deletes that batch after confirmation: all its picture files go away, then the albums this leaves with no picture, no included event and no subalbum, even if they existed before the import, and the parent albums left empty in turn. Albums that still hold something stay. People stay; face tags on those pictures go with the files.

### Library folder structure

Memora organizes files by **home album** (each picture has at most one). Nested albums are subfolders of their parent. Pictures with no album sit under the year of their date (or `Undated`):

```
<Library>/
  .memora/                                 database, thumbnails, face data, settings
  2023/
    IMG_001.jpg                            not in any album
    2023-07 Holidays in Italy/             album (start date + name)
    2024-12-22 - 2024-12-28 Noël 2024/     album with a start and an end
      day1.jpg
      My rolls/                            child album → subfolder
        roll_a.jpg
  Grandma's shoebox/                       album with unknown date (library root)
  Photo Scans/                             album marked Not on timeline (library root, name only)
    scan_001.tif
    Box 1/                                 subalbum
      scan_002.tif
  Undated/
    loose.jpg                              loose picture, no date, no album
```

Rules:

- **Album folder name** from the album start date precision (`YYYY-MM-DD`, `YYYY-MM`, `YYYY`, `1950s`) plus the label. When the album also has an end date that differs from the start, the folder is `start - end` plus the label, for example `2024-12-22 - 2024-12-28 Noël 2024`, inside the year of the start. If the start is unknown (`date_mode = unknown`), the album sits at the **library root** (not under `Undated/`). Nested undated albums nest under that root album. `Undated/` is only for loose pictures with no date and no home album. With `from_pictures`, the first and last picture dates are used when known, and adding, removing, or re-dating a picture updates that start and end and renames the folder. Dates set by hand stay until they are edited.
- An album marked **Not on timeline** keeps its dates, but its home pictures are stored at the library root in a folder named after the album, with no year folder and no date prefix. Subalbums are subfolders of that album, also named only after the album. The whole tree follows the root album. A root folder name that would clash with a year, a decade, `Undated`, or `.memora` is refused. Turning **Not on timeline** off moves the files back under the year layout.
- **One home album per picture.** Moving a picture or a video to another album moves its file on its own side. Nested albums own nested folders. The video library mirrors that album tree.
- **Original file names are kept** (renamed with a ` (2)` suffix if a name is already taken, on import and whenever a picture moves to another folder; a file is never replaced), so files can still be traced back to their source.
- **Versions are stored next to their original** with a file suffix (`.colorized`, `.restored`, `.verso`, a custom suffix such as `.HD`, …). The original has no suffix. Verso is the back of a photo and cannot be the favorite. Gallery thumbnails show the primary (favorite) version. Opening the viewer starts on the favorite. A profile setting (on by default) opens the favorite on the left and the verso on the right, including when the favorite is a version other than the original.
- The `.memora` folder lives inside the library, so the **whole library can be backed up or moved as one folder**.
- Changing a picture date — for a home-album picture the whole album tree follows the new album folder name, for a loose year/`Undated` file its own folder —, album dates/name/parent/membership, **Not on timeline**, or confirming the import Albums step **reorganizes files immediately** and removes empty folders. On library open and from Settings, the folder check repairs conflict-free leftover mismatches by itself — the layout is derived, so a stale album folder follows the album dates without asking — and lists what remains (an album that cannot be placed, missing files); pictures with the same name landing in one folder are numbered instead of blocking the move; accepting that reorganize moves files and **deletes every empty folder** under the library (including leftovers). Deny leaves paths as they are for the session. The home banner for that scan expands to list the affected files, grouped by home album, with pictures without an album grouped together. Import sources are never touched. Characters not allowed in Windows/Linux file names (`: ? * / \ " < > |`) are replaced.
- **Events** remain in the UI for named occasions, but disk layout is no longer one folder per event. Events are planned to become person life events linked to albums later.
- Changes made to the picture library or the video library outside Memora are detected when the Home screen opens (from file sizes and modification dates, so nothing is read) and offered for reconciliation; "Check library folder" in Settings does the same on demand. A video is missing only when its file is gone from the video library.
- Reconciling ("rescan"): changed files and sidecars are re-read; a file that disappeared from one place and appeared in another with the same image is treated as moved (it keeps its id, faces, versions and albums); a new file whose stored picture id already belongs to a picture is added as a version of that picture, and other new files are adopted under year / album rules (reusing the picture id stored in the file when that id is free); files that are gone are removed from the library. Videos are checked in the video library the same way, and a video is read only when its size or date changed. If the video library folder cannot be read, indexed videos are left in place. Deleting the database and rescanning rebuilds the library from the files.

### Metadata stored in picture files

Whenever possible, information is written **into the picture file itself** using standard metadata formats, so other software (Windows Explorer, Lightroom, digiKam, Google Photos…) and other people can read it too. The database is mainly a fast index; most of it can be rebuilt by rescanning the files.

| Information | Where it is stored in the file |
| --- | --- |
| GPS location (even if added later) | EXIF GPS tags + XMP |
| Place name (sublocation, city, region, country) | XMP `Iptc4xmpCore:Location`, `photoshop:City`, `photoshop:State`, `photoshop:Country` |
| Date taken | XMP `photoshop:DateCreated` (also partial: "1950", "1972-07"); EXIF `DateTimeOriginal` too when the date is a full day. Decades are written as their first year plus `memora:DatePrecision="decade"`. |
| Description / caption | XMP `dc:description` + EXIF `ImageDescription` |
| Keywords / tags | XMP `dc:subject` |
| Tagged people (names + face boxes) | XMP **MWG face regions** (used by Lightroom, digiKam, Picasa…) |
| Tagged people (names only) | XMP IPTC `PersonInImage` |
| Memora-specific data (picture id, date precision, picture group id, version type, source/tool, person ids) | Memora XMP namespace `https://github.com/TonyVallad/Memora/ns/1.0/` (prefix `memora`; must never change) |

Rules:

- **Image pixels are never modified**, except when the user explicitly rotates a picture (pixels are rewritten upright; metadata is rewritten afterward). Other metadata edits rewrite only the metadata block, without re-encoding, so there is no quality loss.
- Any change made in Memora (adding a location, tagging or untagging someone, renaming a person) is **written back to the files** affected. Rewriting many files shows its progress in the activity bar.
- For formats where writing inside the file is unsafe or unsupported (for now TIFF, HEIC and RAW), or if a write can't be verified, an **`.xmp` sidecar file** is written next to the picture instead, named after the full file name (`IMG_1234.jpg.xmp`, as digiKam and darktable do). If a sidecar exists, it is kept up to date even when the file itself is written.
- Metadata written by other software is kept: Memora only replaces the properties it manages.
- When reading, **XMP takes priority over EXIF** for the date, location and description (XMP can hold partial dates, and it is what Memora and photo software keep up to date), and a sidecar takes priority over the file. Scanners often put the scanning date in EXIF, so XMP `xmp:CreateDate` is not used as a date taken.
- Marking a picture as undated doesn't delete the camera's EXIF date: Memora writes `memora:DatePrecision="unknown"` in XMP, which hides it.
- Data that doesn't belong in a picture stays in the database only: genealogy tree, person profiles (birth date, biography…), face recognition data, people groups, which events a person or group is part of, and albums.
- Setting (library-wide, shared by all profiles): where edits are saved: "in the picture files" (default), "in .xmp files next to the pictures" for people who prefer never to touch their originals, or "only in Memora" (edits are then lost if the database is rebuilt).
- The picture id is written into a file the first time the picture is edited or a version is added, not on import (import copies files byte for byte). A later edit of the picture keeps each file's own version kind, tool and notes.
- Editing can be done on one picture (details panel) or on all pictures of an event at once: only the ticked fields change, keywords can be added and removed without replacing the others.

### Image versions & comparison

Each **picture** is a group of one or more **versions** of the same image.

- **Version types**: Original (scan/photo), Restored, Colorized (AI), Upscaled, Cropped, Edited, Other.
- Each version stores: file, type, creation date, source/tool used (e.g. "AI colorization – tool X"), optional notes.
- One version is marked as the **primary version** and shown in the gallery. A verso cannot be the primary version. The original is always kept as a version; its pixels are only rewritten when you rotate that file.
- In the viewer, rotate left/right turns the active version 90° (pixels rewritten upright so sharing tools show it correctly). Face boxes on that version move with it; version alignments and alignment points for the picture are cleared and recomputed. HEIC cannot be rotated yet. A verso is not aligned.
- The picture's id is the group id. It is written into every version file as `memora:PictureId`, with that file's kind, tool and notes (`memora:VersionKind`, `memora:VersionTool`, `memora:VersionNotes`), so versions can be regrouped after sharing or re-importing.
- Add a new version by dragging a file onto the open picture or choosing "Add version". The file is copied next to the original; a file whose image is already in the library is allowed and becomes another version of that picture. The original version cannot be removed on its own, and removing another version deletes only that library file. Deleting the whole picture is a separate action and removes every version (see "Deleting").
- Pictures that look alike are not offered as versions. A verso or another version is linked only when you choose it, on import or later. Linking is only offered when the picture that becomes the version still has its single original file: that file moves next to the picture you keep. Each version that is not the original can be given its own file suffix, for example "HD", and that suffix is the name of the version. The original keeps its file name.
- Face tags, location, date and people are **shared across all versions**. Face boxes are mapped onto each version, even when its size or crop is different.

**Comparison modes**

- **Side by side**: 2 (or more) versions next to each other.
- **Slider / swipe**: one version on top of another. The division is a line one pixel wide, with a short thicker grip in the middle, and that line is what you drag.
- **Overlay / fade**: blend between two versions with an opacity slider.
- **Toggle / flicker**: quickly switch between two versions with a key press.

**Zoom & pan**

- **Synchronized zoom**: zooming/panning on one version applies the same zoom and position to the other(s), so you can compare the same detail. A verso does not share that zoom, because it is not the same side of the picture. Other versions keep the zoom link.
- **Independent zoom**: unlock the sync to zoom on only one version.
- Magnifier: a large circle that enlarges the point under the pointer and keeps the picture's proportions. It shows the same spot on each version being compared.
- Zoom up to pixel level (100%+) for checking restoration details.

### Map / Location display

- Interactive map (e.g. OpenStreetMap-based) with **pins for every geotagged picture**.
- **Clustering**: nearby pins are grouped into a counter bubble that splits apart as you zoom in.
- Clicking a pin/cluster shows a thumbnail strip of the pictures taken there; clicking a thumbnail opens the viewer.
- Under the map, the pictures whose location falls inside the current view are shown in a row. They share one height and keep their own proportions. The top edge of that row can be dragged to make them taller or shorter, and that height is remembered for the profile. The row stops growing once the map is as short as it can be. Pictures outside the view are not shown there. With the pointer over that row, the mouse wheel scrolls it sideways. Hovering a photo in that row highlights its pin on the map.
- **Scope**: the whole library, one person from their profile (pictures they are tagged in), one album, or the current search. A search for several people can require every one of them.
- **Filters**: a year range, with pictures that have no date included or left out, people (a picture of any of the chosen people, unless the search requires all of them), one keyword, a place, a version type, and pictures that still have an unnamed face, no location, or no date. The filters sit in a panel on the right of the map. An arrow at the middle of the map's right edge opens and closes that panel.
- The base map is streets, satellite, dark or grey, chosen from a menu on the map. The choice is remembered for the profile until it is changed again. The count of pictures on the map is shown on the map.
- Place names come from an offline list of towns and cities of 1,000 people or more: the nearest one, or a search that matches the start of a name. Nothing about a picture is sent away to find the name. Streets are loaded from OpenStreetMap as you pan. Satellite, dark and grey are loaded from Esri.
- An event's location is set from the event editor, by searching for a place. Precision is exact, city, region or country. Exact keeps the point. City stores the centre of the nearest city. Region and country keep the point and record only that broader place. A place chosen from search is stored at the city's point, and choosing exact for a search is saved as a city. The point where the equator meets the prime meridian cannot be saved, because a reading of 0, 0 is treated as no location. The location is stored on the event, not in the picture files, and it never changes a picture that already has a location. On the map a picture with its own location stays there. A picture with none is shown at its event's location. That borrowed point is not written into the picture, so moving the event location moves only the pictures that were using it.
- An album's location is set the same way, from the album. It is used only for a picture that has no location of its own and whose event has none. When several albums could place that picture, the album that was created first is the one used. The point is not written into the picture.
- Optional: heatmap view, and a "timeline playback" that animates pins by date.

### Timeline view

A chronological view of pictures, available wherever a set of pictures is shown.

- **Where**: the gallery (every event together), search results, albums and person profiles. Smart albums are not built yet.
- **Same view switcher everywhere**: every set of pictures can be shown as **Grid**, **Map** or **Timeline**. The chosen view is remembered per place (for example "person profiles open in timeline") in the user profile's UI state. A slider on Grid and Timeline changes the thumbnail height. Pictures keep their own width, so they are not cropped to squares. That height is remembered on the profile and shared by the gallery, search, albums, events and person profiles.
- A **timeline graph** sits above the pictures. The axis runs from the start date on the left to the end date on the right. The scale is chosen from that span, from decades down to hours or minutes. Decade lines are the thickest and tallest, then year, month, week, day, hour, 30 minutes, 15 minutes, and 5 minutes, each thinner and shorter than the one above it. A line that lands on a larger unit keeps that larger look. When day lines are far enough apart, small dark-grey hour labels sit between them. When hour lines are far enough apart, the same kind of labels show 30 minutes, or 15 minutes when there is still room. The line continues a little past the start and the end and fades out, and scale lines just outside the start and end fade as well. Start and end lines are a little taller than the day lines. The labels show the start and end date, and the time when the first or last picture has a time. Gallery, search, and person timelines show them above the graph. On an album or event, the range sits directly under the album or event name, on every tab. A range in one month is written like `29 → 30 October 2011`, or `October 29 → 30, 2011` when dates are month first. A range across months in the same year keeps both month names, and a range across years writes both full dates. When the start and the end are the same day, the times sit on the next line, like `15:07:33 → 23:21:33`. A range of more than one day shows dates only. The range is shown when the album takes its dates from the first and last picture. When the dates were set on the album, a calendar mark sits before them. When the graph uses hour labels and crosses midnight, the day is shown at that midnight. An album or event timeline runs from the first picture date and time to the last. A person timeline runs from the first picture to the last. An icon button shows the full lifespan instead, from birth to death or to today; it starts off. The gallery and search use the dates of the pictures shown. The graph fits the width of the page and has no scrollbar of its own. Albums that overlap stay on one row, so the graph keeps the same height.
- **Albums** on the timeline appear as green bands from their start to their end, including the time of day when it is known. Each band shows the album cover and the album name; a long name is cut off and shown in full as a tooltip. Albums and picture bars sit in front of the scale lines. Albums marked **Not on timeline** are not shown as bands. Pictures from those albums still appear at their own dates. On an album timeline, the bands are its subalbums. On a person timeline, the bands are the albums that person is tagged in.
- Clicking an album band selects it and shows that album's pictures below. Before an album is selected, the pictures below are every picture in the current set, oldest on the left.
- **Pictures** appear as thin blue bars at their date. A picture with a day and a time sits at that time. A picture with an incomplete date sits on the start of that date. Hovering a bar, or the picture below, turns that bar gold, scrolls the pictures below to that picture, draws a gold border around the picture, and opens the same enlarged preview as the gallery, with names when that toggle is on. The gold bar, the gold border, and a red line on the graph stay on that picture until another picture is hovered. The enlarged preview closes when the pointer leaves. The red line sits behind the picture and album bands and in front of the scale markers. Above the red line, the graph shows that picture's date, and its time when the picture has a full day and a time. The label follows the 24-hour setting and stays inside the graph.
- **Events** appear as labeled marks over their date, or over the whole range when the event has a start and an end.
- A picture without a date of its own sits at its event's date, when that event has a name. An unnamed event is only the folder the picture was first filed in, so it never gives its date back to a picture whose date was removed. Search, the map and Home follow the same rule. A picture with no date at all is left out of the timeline and stays in the gallery, where it joins the Undated group.
- The pictures below are grouped by date, oldest first, and fill the remaining space, in as many rows as fit. They use the same thumbnail size and gap as the gallery. Clicking a picture opens the viewer.
- Dragging on the graph selects a time range and filters the pictures below. On search, that range also filters the search.
- Face boxes use one set of colors: grey for an untagged face, orange for a suggestion, cyan for a tagged person, and gold when that person is highlighted.

**In a person profile**, the timeline also shows:

- **Life events** as markers: birth, marriage, children's births, moves, death (from the person and the family tree), and every event assigned to this person or to a group they belong to. An assigned event is shown even when it has no pictures (a wedding with no photos still appears). Events that do have pictures are shown as well, whether or not this person is tagged in every picture. Markers that come from the family tree, and the age at each picture, arrive with the genealogy tree. Birth and death already stored on the person can be shown before that.
- The same thumbnail size as the profile's picture grid.

**With several people** (for example a search for "Rose AND Paul"), the timeline can optionally show **one lane per person**, to compare their lives side by side.

### Search functionality

- **Global search bar** with suggestions as you type. A person suggestion shows that person's photo, and an album suggestion shows its cover.
- Search by:
  - People ("Grandma Rose", or several people: "Rose AND Paul"). Which albums contain a person is kept in the database from the confirmed face tags, so that list does not require reading every picture file.
  - Place (city, country, named place).
  - Date / date range / decade ("1960s").
  - Tags, album, description text.
  - Version type ("has colorized version").
  - Status ("untagged faces", "no location", "no date").
- **Combinable filters** shown as removable chips.
- Results can be shown as a **grid**, **on the map** or **on a timeline**.
- Saving a search as a **smart album** is left for later. It is not part of the album list yet.

### People & face recognition

- **People list**: each person is a square face preview with the name underneath. A person with no picture yet shows a portrait, one for a woman and one for a man, and a plain one when the gender is unknown. A slider at the top right changes that size. It is remembered on its own, separately from the album and event previews. A search field filters the list as you type (name and nicknames), with a clear control to show everyone again. The list can group by first letter, by saved groups, or stay flat; Settings picks the default and the page can change it. Favorites (pinned with a star on the profile photo) stay at the top in first-letter and saved-groups modes. Saved-groups mode then shows Family (full tree from “me”, with partners per the Family tree Show settings, and partner’s family only when that setting is on), named people groups, then Ungrouped. The “me” person shows a small Me badge on the photo instead of a favorite star. Deceased people (death date or place) stay hidden by default; Settings and a People-page toggle show them again. Typing in search always includes deceased matches. The list, suggestions, similar faces, single faces and groups are tabs, with a small gap above the cards. The line under the tabs runs to the right edge of the page. Suggestions are names to check. Similar faces are groups of unnamed faces that look alike. Single faces are unnamed faces that are not in such a group. The home screen keeps its attention banner. Hovering a face on Suggestions, Similar faces or Single faces shows the whole picture, with that face marked. Suggestions and Single faces use the same row: the face, the suggested profile photo at the same size, the name, a check, a red cross, and Tag manually. A person with no picture yet shows the same portrait as the People list. Hovering that profile photo shows it larger. New person is a button on the right of the People tab, in the accent colour: a person icon with a plus.

**Detection & recognition**

- Detect faces automatically on import (and on demand for existing pictures). Detection runs only on the original, on several pictures at a time. Other versions are not scanned. A picture that cannot be read or stored is tried again, then left for the next scan, and the rest of the library is still scanned. The failure is written to the log. Tagging stays available while a scan or a match is running.
- Each detected face is compared to faces that are already identified:
  - **High confidence** → suggest the name (e.g. "Is this Paul?") with confirm / reject buttons.
  - **Low confidence / unknown** → shown as "Unknown person", with a list of the closest matches.
- Group similar unknown faces into **clusters** so a whole group can be named at once. Every face in the group starts selected; clearing one leaves it unnamed. The name fields are nickname, given name, then family name. Choosing a suggested person names the selected faces immediately.
- Rejected suggestions are remembered so the same wrong suggestion doesn't come back.
- Confidence threshold configurable in settings. The smallest detector score kept is a separate setting (default 0.8).
- Faces can be tagged manually by drawing a box when detection misses them (e.g. blurry, side profile, old scans).
- People can appear at very different ages; recognition improves as more faces of the same person at different ages are confirmed.

**Tagging UI**

- In the viewer, a face outline fades in as the pointer gets close and fades out as it moves away. A confirmed name stays centred under the box until names are hidden. A suggestion uses that same place, in orange and followed by a question mark, until it is confirmed. The name on the picture is the nickname and family name, with the age under it in italic and grey when that age is known. Clicking a face box opens the tagging person search, and choosing someone tags that face. Tagging a face and removing a face box stay available while a face scan or a match is running. Boxes are stored on the original and shown on every version that is not a verso, once that version is aligned. A verso shows no face boxes.
- The people panel lists who is tagged in the open picture as a square photo with the name underneath. Hovering a crop highlights that face box on the picture (no enlarged preview). Hovering the crop or the name shows a red bin at the top right of the crop; it removes the tag and leaves the face unknown. While the panel is open, every face box stays visible on the photo. The panel is wider by default and can be resized; its width is remembered on the profile. Faces that are not tagged yet are listed below, under their own heading. A suggestion there is shown in orange with a question mark, and confirming it tags that face. Tag manually opens that same tagging person search. Find faces again sits at the top of the panel. Detection sensitivity (default 0.8, from 0.3 to 0.95) opens from the settings icon beside that button: a lower score keeps more detections. Opening a picture in the viewer starts a background match of its unnamed faces against people who are already tagged. Tagging someone does not start a match. If a match is already running, the match for that picture is skipped. A person already confirmed on a picture is not suggested for other faces on that same picture. A face that already has a suggestion keeps it. Opening a picture from import Review opens this panel automatically.
- Clicking a **name** opens the person's profile.
- Clicking a face box, and Tag manually, open a person search. It lists people already tagged in this album first, most tagged to least, under Tagged in album. An event, or an import with no album, uses that event or import instead. Then it shows up to five best matches for the face, highest score first, leaving out people already in the tagged group. The rest of the people load only after a search is typed, and the search also filters the people already shown. People already listed stay in that order when more data finishes loading. Choosing a person tags that face. The family tree picker and the picker for choosing “me” keep the full list. An open tagging picker stays open if the face list refreshes. Tagging, rejecting, and removing a face stay available while a scan or a match is running. There is no separate name field: the name stored in the picture is the given name and family name. A name that is still stored as one string matches its first word as the given name and its last word as the family name. Each person is shown as one phrase: `Given name Family name (Nickname)`, with the nickname in bold, or `Given name Family name` when they have no nickname. The same phrase is used everywhere a person is shown, except a name drawn on a picture.
- Batch review screen: each suggestion is a row. The name opens that person's profile and can wrap onto two lines. A check confirms it, a red cross rejects it, a person-with-plus icon opens Tag manually (the tagging person search), and a red bin to its right (Remove face) deletes the detection after confirmation. Those controls line up on every suggestion row. Import Faces uses the same actions on each crop, grouped by suggested person. A person with no picture yet shows the same portrait as the People list. A face with no suggestion is shown as Unknown. Opening the screen matches faces that are already detected, but not yet named, against people you have tagged. The activity bar shows that match, and the list refreshes when it finishes. Import Faces loads the suggestions and untagged faces after the face scan or match finishes. A brief database lock while that list is loaded is retried. If pictures are still unscanned when that scan finishes, Import Faces starts the scan once more.
- Tags can be changed (assign the face to someone else) or removed at any time. Changes are written to the picture files.

**Privacy**

- All face recognition runs **locally**; no images or face data are sent to external services.

### Person profile

Opened by clicking a person's name anywhere in the app (viewer, search, tree, people list).

- The profile fills the width of the main area. The sidebar stays where it is.
- **Header**: the chosen face crop and, centered under it, the name as `Given name Family name (Nickname)` with the nickname in bold (or `Given name Family name` when there is no nickname). A back arrow returns to the list of people, or to the picture the profile was opened from. The unnamed-face notices are not shown on a profile.
- **Tabs**:
  - **Gallery** (the default; Settings chooses which tab opens): every picture they are tagged in, one tile per picture, showing the whole photo at a shared height. Hovering a picture shows it larger, with that person's face marked. Clicking a picture opens the viewer on that person's pictures only; previous/next stay in that gallery, and closing returns to the profile. An edit button on the profile photo switches the gallery to choosing mode, which shows only the face crops: click one to use it as the profile photo. If none has been chosen, the first crop is shown in the header.
  - **Information**: first and middle names, last name, maiden name and nicknames in two columns, then gender (male, female, or unknown). Name fields keep spaces while typing and trim only when saving. Birth and death use a calendar with typed entry (DD/MM/YYYY) that can stop at year or month, without future years, plus a place field. Notes, and "This is me". Saving writes the details and updates the picture files.
  - **Genealogy tree**: the cropped tree fills the tab (3 px under the tabs, 3 px under the graph). Family links opens a side panel that shrinks the graph (links grouped as Partners, Parents, Children, Siblings; empty groups hidden; red × to close). Top right order: Family links, zoom, settings gear, Open full tree. Partner options live in settings. Places lived stay on Information.
  - **People**: others confirmed in the same pictures, each with their face, the same name format, and how many pictures they share (for example `Anthony Vallad (Tony) (3)`).
- **Lifespan** (e.g. 1921 – 1998) once birth and death are known.
- **Relationship to me**: e.g. "Your great-grandfather (paternal side)". Calculated from the family links and hidden if "me" isn't set, or if the two people are not connected.
- **"This is me" button**: sets this person as "me" (or removes it if they already are).
- Leaving the profile with edits that are not saved yet asks whether to save them. The same question appears for the back arrow, opening another person or picture, and choosing another section. You can save, leave without saving, or stay.
- **Information recorded**:
  - First name(s), last name, maiden name, nicknames (spaces allowed while typing).
  - Gender (male, female, or unknown).
  - Date and place of birth.
  - Date and place of death.
  - Occupation(s), places lived.
  - Biography / notes, stories, documents.
  - Custom fields.
- **Genealogy tree**: its own profile tab. The tree fills that page and opens fitted to the window. A menu on the top left of the graph chooses hourglass, full family, ancestors, or descendants, and how many generations to show. Settings remembers how far that tree reaches; two generations is the default, which includes grandchildren. A Family links button toggles a side panel of saved links (grouped by Partners, Parents, Children, Siblings); Family links, zoom, a settings gear, and Open full tree sit at the top right of the graph. Side panels shrink the graph. Clicking a name in the tree opens their profile. Clicking a photo selects that person, the same as Centered on, and centers the tree on them. Couples meet on a bar, and their children hang from one rail under it. A living person shows their birth date (`14 March 1981` when the day is known; a month or a year alone when that is all that is known), with the current age underneath. Someone who has died keeps `YYYY - YYYY`, with the age at death underneath. The age uses the month and day when both dates have them. Relationship-to-me labels on the tree stay hidden until Settings turns them on. On the profile's People tab, the photo or the shared-picture count shows pictures of both people; the name still opens the other profile. Opening one of those pictures uses the viewer on that shared list only.
- **Pictures of this person**:
  - The Gallery tab has icons before the size slider for grouping by album and grouping by date. Group by album starts on and lists the albums in which they are tagged, grouped like the Albums list: Not on timeline first, with the heading and albums centered on a slightly darker background, then **Unorganized** for pictures that belong to no album, then undated albums, then year and month newest first. Inside a year or month, albums follow start date newest first, then name. A subalbum stays under its parent. Each album card uses that album’s stored cover and the number of this person’s pictures in the album and its subalbums. Opening an album while group by album is on shows this person's pictures that belong directly to that album, with subalbum cards for the albums under it. Group by album off shows this person's pictures in that album and its subalbums, with no album cards. The top of that view keeps the profile photo, then an arrow and each album from the parent down to the one opened, with that album’s dates and the person's pictures over the album's pictures, such as `5 / 12`. The profile photo returns to the profile. An album cover opens that album’s page. The tabs, that header, and the picture buttons stay above the pictures. The picture buttons sit on one line. Only the pictures scroll, and that scrollbar starts below the buttons. Going back to the album list returns to the same scroll position. Group by album off shows that person’s pictures, including pictures in subalbums, with no album cards. The header, tabs, grouping icons, and size slider stay where they are. Inside an album, group by album on shows subalbum cards and the pictures that belong directly to the open album; off shows every picture in the album and its subalbums. Group by date starts on and is remembered on the profile. When it is off, those albums are listed together without the year and month headings, and picture day headings are hidden. An icon, off at first, shows every picture in the album. Each day heading has an icon that adds every library picture from that day.
  - A profile photo is shown from a stored square crop of that face. The crop is kept with the library data and is not added as a picture.
  - Opening a profile shows the person, photo, and tabs as soon as that record is ready. The open tab then loads what it needs. Pictures, shared people, the people list, and the other tabs load afterward, and the page updates once when they are ready. A profile opened again can show the last result while that refresh runs.
  - Choosing a new profile photo shows only the face crops.
  - Sort by date (oldest/newest), filter by album, other people present, place.
  - Option to see "pictures with this person AND someone else".
- **Map of this person's pictures**: all locations where pictures they appear in were taken, with the same pin/cluster behavior as the main map.
- **Timeline of this person's life**: their pictures and life events on a time axis, with their age at each picture (see "Timeline view"). Life events come from the tree: birth, death, a partnership's start and end, the birth of a child, and each place they lived. Events assigned to them, or to a group they belong to, are marked on that timeline, including events that have no pictures.

### Genealogy Tree

- Interactive graph of the family: zoom and pan.
- **"Me" (root person)**: the user defines who they are in the tree, and all relationships are calculated from that person.
  - "Me" can be **set, changed or removed at any time** (from a profile, the tree, Settings, or the sidebar cue). All "relationship to me" labels update immediately.
  - When "me" isn't set, the tree and profiles still work but no "relationship to me" labels are shown.
  - "Me" is a setting of each **user profile**, not part of the shared data, so each person using Memora (on the same computer or another install) sees relationships from their own point of view.
- **Building the tree from scratch**: since there is no existing genealogy data, adding people must be fast:
  - A **+** on every tree node opens a menu: parent, partner, child, sibling, and “this is me”. Choosing a relative opens an editor on the right of the graph (the same kind of side panel as picture details).
  - Create a person directly from an unknown face in a picture, then place them in the tree.
  - Partial data is fine (unknown birth date, first name only, approximate dates).
- Relationship types: parent/child, partner/spouse, siblings and half-siblings, adoptive and step relations. A parent link runs from parent to child. Partners and siblings are stored once for the pair. Siblings are also inferred when two people share a parent. A couple can be a marriage, a French PACS, or partners with no official union. When a union is set, the bar between them shows an icon and the year; a couple with no official union has no icon. Click that mark to change it. A new link that would make someone their own ancestor is refused. Friends can stay out of the tree.
- Siblings who share parents are ordered by birth date when that does not tangle the lines; Settings can reverse that order. Someone with no birth date sits after those who have one. Couples stay together at a fixed short gap, joined by a straight line between their profile photos; cards on a row do not overlap; brothers and sisters stay in one block, and a spouse from another family sits at the edge of that block so descent lines do not cross. Node display: the person’s profile picture (a face crop) with how many pictures they are tagged in at the bottom right of the photo, name, a small mark for gender when it is known, and a birth date or lifespan. Someone with no picture yet is shown as a portrait, one for a woman and one for a man, and a plain one when the gender is unknown. The wheel zooms toward the cursor, and + and − sit at the top right of the tree. Settings can switch the wheel to zooming from the center of the view. There is no box around the person. A blue border marks the person the tree is built around. A living person shows the birth date, as `14 March 1981` when the day is known, and the current age underneath. Someone who has died shows `YYYY - YYYY`, and the death year alone when the birth year is unknown, with the age at death underneath. Click the name to open the profile. Click the photo to center the tree on that person. Dragging the tree does not select the names. Adding a relative opens a Search-people-style window titled for that role (for example Add father). The form creates a new person (first and middle names, last name, maiden name, nickname, gender with ♂/♀ marks, living/deceased/unknown, birth and death with a calendar that also accepts typed dates such as DD/MM/YYYY, without future years); Save relation adds them. Parent/adoptive/step and sibling/half-sibling are radios. A blue Pick from library button opens the shared Search people dialog; a short list from this family is also offered. The graph fills the Family Tree page, and the zoom controls sit on the graph.
- **Views**, chosen from one menu on the Family tree page. Full family is the default. Settings remembers which view that page opens on.
  - Ancestors (pedigree) view.
  - Descendants view.
  - Hourglass, centered on any person: ancestors, descendants, siblings, and partners. It does not add aunts, uncles, or cousins.
  - Full family: the centered person's bloodline in every direction (parents, children, siblings), with partners of people on that line. The generations control is how many blood steps out. Everyone loads the whole connected bloodline, including cousins' children and further. Cousins and other collaterals do not open their other parent's bloodline (that in-law side stays off unless Show adds it for the centered person). Spouses of people on the bloodline still appear when Family members' partners is on; only those spouses' own families stay off. A partner's own family stays off until Show turns Partner's family on. Every view opens fitted so the whole tree is visible. Hourglass, ancestors, and descendants stay on that one line; Everyone follows that line as far as it goes.
  - Ancestors and descendants stay on that one line. Each family is given enough width that its children hang from their own rail, clear of the next family.
  - Centered on chooses the person the tree is built around. The label explains that on hover. Clicking it opens the shared Search people dialog: given name, family name, or nickname, with each match shown as a picture and a name, a shorter search field, and a New person button (same icon as on People) that creates someone then selects them. New person includes maiden name and nickname, and gender is male, female, or unknown. A back arrow and a red close button both close that search. Choosing one rebuilds the tree around them. The same dialog is used to tag a face, pick people in the relationship calculator, and link an existing relative.
  - A **settings gear** on the graph opens a panel on the right that shrinks the graph (red × to close). **Family members' partners** is on by default and shows spouses and co-parents of people on the bloodline (including aunts, uncles, and cousins); turn it off for blood relatives only. Those partners' natal families stay off. **Partner's family** is off by default and adds the bloodline of the centered person's partners (parents, siblings, aunts, uncles, nieces, nephews, and further within the generations setting). Settings remembers the generations the Family tree page opens with, and the default for each of those options. When the centered person has a partner whose own parents or siblings are on the graph, each spouse's blood family stays on that spouse's side, with the couple in the middle and their shared children underneath. Otherwise, when both parents of the centered person are on the graph, each parent's clan is a separate block on that parent's side. Brothers and sisters of the centered person stay in the middle group so descent lines do not cross other cards. A person's profile tree offers the same settings gear.
- **"Who is in this picture?" view**: from a picture, open a tree that highlights only the people tagged in it plus the links that connect them (and connect them to "me"), with each person's relationship to me shown (e.g. "Your aunt", "Your 2nd cousin once removed").
- **Relationship calculator**: a button at the top of the Family tree page opens a panel on the right of the graph, the same kind of panel as picture details. Each person is chosen the same way as Centered on: a search by given name, family name, or nickname, with a picture and a name. The panel then says how they are related.
- People who appear in photos but aren't related (friends, neighbors) can exist without being placed in the tree.
- **GEDCOM export** (GEDCOM 5.5.1) to use the tree in other genealogy software (Geneanet, MyHeritage, Ancestry, Gramps…). The file is written only where the user chooses to save it. GEDCOM import is lower priority.

### Albums, events & people groups

**Events**

- An event groups pictures that belong together in time (a day, a trip, a wedding, a birthday). On disk it is still one folder, named after its start date.
- **Events screen**: named events only, newest first, grouped by year (a decade stands as its own group). A folder that is only a date stays in the gallery timeline. Undated named events come first. Each event is a square cover with the name underneath. The cover is the latest picture, unless another picture was chosen. A slider at the top right changes that size; albums use the same size, and it is remembered on the profile. A back arrow returns to the list. Opening one shows a square cover with the name, the number of pictures, the date range, and the description, then Gallery, Timeline, Map and People. People uses the same square photos as the viewer, with the name underneath and how many pictures that person is tagged in here. A person with no picture yet shows the same portrait as the People list. A picture counts once, even when the person is tagged on more than one of its versions, and lists faces that are not tagged yet so they can be named from the album or event. Settings and Select pictures sit on the same bar. An edit control on the cover opens a square-cropped picker of every picture to choose the cover (or use the latest). Selecting pictures can move them to another event, move them to an album, or delete them from the library. Move to album is an icon. It can move the selection to an existing album, create a new album, or create a subalbum, and the pictures and their files move into that album.
- Opening an album or an event starts on Gallery. Settings can change that to Timeline, Map, or People. An album marked Not on timeline uses its own setting, Gallery by default. The shared gallery (albums, events, search, person profiles) sorts by date or file name, with grid or list layout; both are remembered on the profile. Albums and events open in date order oldest first (forwards in time, including time of day when known); search and other galleries keep newest first. The sort menu can still choose newest-first for that visit. Group by date (day headings) is on by default, can be switched from the gallery, and is remembered on the profile; Settings has the same choice. Undated is a collapsible group at the top (expanded by default; Settings can start it collapsed). Grid tiles show a **V** badge at the top right when the picture has a verso; hovering that badge enlarges the verso. An orange **A** at the top left means a version other than the original or a verso is missing an alignment point, or the original is missing one of its points. The **A** is hidden when the picture has no such version, or when the original and every such version have both points. **N** toggles tagged names on the hover enlarge preview, placed with the alignment of the version on screen (no face boxes unless a person is highlighted, e.g. on a profile); that choice is remembered on the profile across galleries and is separate from **N** in the image viewer. Hover names use the same picture label as the viewer: nickname and family name, with the age under the name in italic and grey when it is known. **H** toggles resolution and date on the **grid** tile corners only, flush to the corners (same preference as the viewer HUD). Day groups are separated by a divider. Thumbnails keep their aspect ratio (not cropped). Gallery grids show the favorite (primary) version by default (album/event/search covers and list cards use that version too); Settings can keep the original in grids while the viewer still opens on the favorite. Hovering a picture shows it larger; person-profile galleries still highlight that person's face. Album galleries with subalbums show a left rail: All pictures (parent + descendants), each subalbum, and Pictures without a subalbum. On People, the photo or the tag count shows the pictures in this album or event where that person is tagged. Hovering one of those pictures marks that person's face. The name still opens their profile. Faces still to tag are in two sections. Suggested names starts open and groups sure suggestions by person, the same way import does. Untagged faces starts closed and groups leftover faces by the person with the highest match score, the same way import does. Each heading keeps the count while the section is closed. A rescan button looks again for faces on the pictures of this album or event, keeping faces already found and adding new ones that do not overlap a stored box. A match button appears while any of those faces remain, including when nobody is tagged yet, and runs a match for this album or event. Both stay off while a face scan or a match is running. Confirming or rejecting one person's suggestions does not start that match. When every suggestion has been confirmed or rejected, matching runs for this album or event. Tagging a leftover untagged face does not start a match. A person with no picture yet shows the same portrait as the People list.
- Its date is a single date or a range. Pictures inside it keep their own dates.
- It can have a location, set from the event editor by searching for a place. Pictures that already have their own location keep it. Pictures with no location are shown there on the map, and that point is not written into their files.
- An event can be assigned to any number of people and any number of people groups. Assigning a group includes everyone in that group.
- An event can exist with no pictures. It is kept, and it is marked on the life timeline of each assigned person and of each member of an assigned group. An empty event that came only from a folder, and that is not assigned to anyone and not included in an album, is still removed on rescan.

**People groups**

- A group is a named set of people for something other than family: coworkers, a school class in a given year, summer-camp mates, or any other set the user creates. An optional note can record the detail (for example "class of 2004" or "camp 1998").
- A person can be in any number of groups.
- Family is not a group. Parents, partners, children, siblings and the other family links come only from the genealogy tree.

**Albums**

- An album regroups pictures for a reason that may or may not be an event. "Aunt Lilia Family Pictures" is an album, not an event and not a family relationship.
- An album can be linked to an event. Several albums can be linked to the same event, so each person's pictures of that event stay separate: for one wedding, "My pictures", "Seb's pictures" and "Professional photographer's pictures" are different albums of that wedding. Opening the event shows those albums separately.
- An album can also include whole events (every picture of those events) and individual pictures, when it is a collection rather than one person's pictures of a single event.
- A picture can belong to any number of albums, or to none. It still lives in one event folder. Putting a picture in an album does not move the file.
- The album list is the same kind of grid: a square cover with the name underneath, at the size shared with the event list. The cover is a stored square crop of the cover picture, kept with the library data and not added as a picture. The picture count sits on the bottom right of the cover and includes the pictures of every subalbum, each counted once. Under the name, the album’s start–end dates are shown in the same compact range as an open album; when the album has no dates set, the first and last home-picture dates are used instead. Those counts and picture dates are kept with the album, so the list does not look through every picture again. A small calendar mark sits before the dates when they come from the album’s own start date. The back arrow of a subalbum opens its parent album. The back arrow of a root album returns to that list, at the same scroll position as before the album was opened. A search field filters albums and subalbums by name (with a clear control). Until a search is typed, only root albums are shown. A matching subalbum stays under its parent and shows the parent path. The size slider sits on that same row, with the grouping buttons. The list can group root albums (Not on timeline first, with the heading and albums centered on a slightly darker background, then Undated, then newest year and month), or stay flat; Settings picks the default and the page can change it. Inside a year or month, albums follow start date newest first, then name.
- An album can be marked **Not on timeline**. Those albums are listed first on the Albums page. They are not shown as albums on timelines; their pictures still appear there. Opening the album uses the tab chosen in Settings for a Not on timeline album, Gallery by default, and Timeline still shows its pictures. Their home pictures live at the library root under the album name (see "Library folder structure").
- Album settings shows where the album is and can move it, with its subalbums and files, to the library root or into another album. A picker browses albums and their subalbums, with covers and a search; the album itself and its subalbums are left out. Moving to the library root turns **Not on timeline** on, and moving into an album takes that album's setting. Either can be changed afterwards.
- An album can have a short description and a cover, stored on the album. The cover is the latest picture until another one is chosen, from the album or any of its subalbums. An album with no pictures of its own shows the cover of a subalbum: the closest level that has one, then the one with the latest picture. Choosing a cover rewrites that album’s square cover file before the album is shown again. Opening an album uses the same layout as opening an event: a square cover, the name, the number of pictures, description and dates when a linked event has them, then Gallery, Timeline, Map and People. On Gallery, icons before the size slider group by album and by date. Group by album starts on and shows subalbum cards plus the pictures that belong directly to the open album. Off shows every picture in the album and its subalbums. Group by date starts on and is remembered on the profile. An edit control on the cover opens a picker of every picture in the album and its subalbums as square center-cropped previews; choosing one sets the cover (or “Use the latest picture” clears a custom cover). Select pictures can set or clear dates on the selection (with confirmation), move the pictures to another album, a new album, or a subalbum, move them to an event, remove them from this album, or delete them from the library (with confirmation). The Albums list and an open album have no separate create form: an album is created from selected pictures. While selecting, each day group (and Undated) offers select all / clear for that group. Search and person galleries offer the same Select, day-group select, set/clear dates, move to album, and delete. Removing a picture from an album leaves the file where it is. A picture that is here only because a whole event is included stays until that event is removed in settings.
- An album and an event can each have a short description, stored with them and not written into the picture files.
- An album can have a location, stored on the album. It never replaces a location already on a picture or on that picture's event. On the map it is used only for a picture that has no location of its own and whose event has none. If several albums could place that picture, the oldest album (the one created first) wins.
- Manual albums and smart albums (saved searches) can be shown as a grid, a map or a timeline.
- Free-form tags/keywords.

**Deleting**

- A picture can be deleted on its own. Deleting an album can remove only the album, leaving its pictures in the library, or delete those pictures too. Deleting an event can remove only the event, putting its pictures back in the folder for their own date, or delete those pictures too. Deleting the pictures of an event also removes albums that contained only that event.
- Nothing is deleted until a confirmation popup names what will be removed and how many pictures. Cancelling the popup leaves everything in place.
- Deleting a picture removes that picture and all of its versions and sidecars from the library. It disappears from every album and from its event. Files outside the library, including the folder the picture was imported from, are never deleted.
- A picture that also belongs to another album is still deleted: the picture itself is removed, so it leaves the other album too. The confirmation says so when that is the case.
- Deleting an event also removes an album that was linked only to that event and has no pictures left. An album that still has other pictures is kept, without that event.

### Statistics

The Statistics screen shows counts about the whole library, in four tabs. Nothing is sent anywhere.

- **Overview** fills the width of the page:
  - Key numbers: pictures, videos, albums, named events, people, faces found, and the storage used by every version file.
  - Ring charts: faces tagged, suggested and untagged; how many people are tagged in each picture; the five most used camera models and the rest; how precise the dates are.
  - Pictures per decade (choosing one opens the Dates tab), per day of the week, and per hour. A time of exactly 00:00:00 counts as a missing time.
  - How complete the library is: the share of pictures and videos with a date, an album, a location of their own, a description, and, where faces were found, a tagged person.
  - Highlights: oldest and newest dated pictures, most photographed person, the two people most often together, busiest day and year, largest album, average pictures per album, colorized versions and versos.
- **Dates**: pictures and videos per year. Choosing a year shows its months. Dates known only to the decade are counted apart, and undated pictures are given as a number.
- **People**: tagged, suggested and untagged faces, and the most tagged people. A person opens their profile.
- **Places and albums**: how many have a location, the most frequent countries and cities, and the albums that hold the most pictures themselves. An album opens its page.

### User profiles

Several people can use Memora on the same computer, each with their own **user profile**. All profiles share the **same library**: pictures, versions, people, face tags, people groups, family tree, albums and events are common to everyone.

- **Per-profile settings**: "me" person, language, theme (light/dark), which tab an album or event opens on (Gallery by default), which tab an album marked Not on timeline opens on (Gallery by default), and UI state (last opened section, map position, gallery sort and filters).
- **Choosing a profile**: at launch, a profile picker lists the profiles (name + avatar). The avatar is the face of the person set as "me" when they have one; otherwise it is a letter. The header profile button uses the same avatar. If there is only one profile, it opens directly. The last used profile is preselected.
- **Switching profile** at any time from the header, without restarting the app.
- **Managing profiles**: create, rename, change avatar (can be a face crop of the person set as "me"), delete. A profile can be deleted only from Settings while that profile is the one in use. Deleting a profile only removes its personal settings, never library data.
- No PIN or password: profiles are for personalization, not privacy.
- Changes made in the library are shared, so a picture tagged by one profile is tagged for everyone.
- The library can only be open in one Memora window at a time (for example if two Windows accounts on the same computer use the same library folder). A second attempt shows who has it open.

### Sharing with family

Each household has its own install and library (possibly used by several user profiles). Sharing between installs works by exchanging files, with no server or cloud:

- **Sharing pictures**: since people, location, date and description are stored in the files, any copied picture (USB drive, email, shared folder) keeps its information, even for people who don't use Memora.
- **Importing shared pictures into Memora**: tagged people are matched by their **Memora person id** stored in the file. If that person already exists, the tag is linked to them automatically. If not, Memora offers to create them or match them to an existing person.
- **Sharing people and family tree data**: export a **Memora family package** (people, profiles, relationships, and optionally pictures). Importing it merges people by id, and any differences (for example two different birth dates for the same person) are listed so the user can choose which one to keep.
- Every person gets a **stable unique id** when created, so the same person is recognized across different family members' libraries.

### Settings & data

Settings are grouped into General, Library, People, Family tree, and Keywords. Groups inside a tab are separated by dividers. Hovering a setting that is not obvious explains what it does.

General starts with personal settings, in these groups: This profile (name, language, theme, and who “me” is), Opening tabs, Dates and times, and Galleries and lists. Updates follows, then the user profile list, then Delete profile.

**Personal settings** (per user profile):

- "Me" person: Pick who I am opens Search people; when set, the face (or letter) and name open that picker to change it, and a red bin clears it. Relationships such as "your father" are calculated from this person.
- Language: English, French, Spanish, Italian.
- Theme: light / dark.
- Profile name and avatar.
- Which tab an album or event opens on (Gallery by default).
- Which tab an album marked **Not on timeline** opens on (Gallery by default).
- Which tab a person's profile opens on (Gallery, Map, Timeline, Information, Genealogy tree, or People; Gallery by default).
- Family tree settings are grouped by where they apply:
  - **In profiles**: default view (hourglass by default) and default generations (two by default; everyone follows the family as far as it is connected).
  - **Family tree page**: default view (full family by default) and default generations.
  - **General**: tree wheel (toward the cursor, or from the center), sibling order (oldest first by default), the defaults for family members' partners and partner's family, and whether the tree shows each person's relationship to me (off by default).
- Whether the viewer shows date and resolution on the picture (on by default; H toggles).
- Preview sizes: album and event cards, people cards, and gallery and timeline thumbnails.
- Gap between pictures in grids, in pixels. The default is 3, and 0 puts the pictures edge to edge. It applies to Gallery, Timeline, albums, events, search, person galleries, Home, and the import picture grids.
- Whether times use a 24-hour clock (on by default). Off uses a 12-hour clock.
- Date format: day first (default), such as `29 October 2011`, or month first, such as `October 29, 2011`. This applies to dates throughout the app.
- A profile can be deleted only while it is the one in use.

**Library settings** (shared by all profiles):

- Library folder on local disk (chosen at first launch, can be moved later).
- Video library folder, separate from the picture library. Videos use the same album folders on that side.
- Metadata write-back: inside the file (default), sidecar files only, or database only (see "Metadata stored in picture files").
- User profiles management.
- Backup / export of the database (people, tags, versions, metadata).
- Face recognition settings: how sure a suggestion must be (0.1–0.95, default 0.36), the seed used to group unknown faces (1 or higher, default 1), how much of the picture is shown around a face (1–3, default 1.6), the smallest face score to keep (0.3–0.95, default 0.8), how many leftover faces to name on Import Faces before matching known people again (1–999, default 25), after how many years a face shows the age in years only (0–20, default 5), after how many months a face shows years and months (0–60, default 1), and running recognition again. Each of these shows its accepted range and can be reset to the default. Hovering a setting that is not obvious explains what it does.
- Map provider settings.
- "Rescan library" to rebuild the database from the metadata stored in the files.

## Technical design

Decisions, technology choices and the data model are in [ARCHITECTURE.md](ARCHITECTURE.md). The order of implementation, including ideas for later, is in [ROADMAP.md](ROADMAP.md). How to make a release build and check size and speed is in [RELEASE.md](RELEASE.md). Shipped changes are listed in [CHANGELOG.md](../CHANGELOG.md).

## Open questions

None for now.
