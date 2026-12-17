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
  - Faces that were detected but not yet identified.
  - Face suggestions waiting for confirmation.
  - Pictures without a date or location.
- **Quick access tiles**: Gallery, Map, People, Family Tree, Albums.
- **Featured people**: avatars of the most frequently tagged people (click → profile).

## Project UI

### General layout

- **Left sidebar** for navigation: Home, Gallery, Albums, Map, People, Family Tree, Import, Settings.
- **Main content area** that changes with the selected section.
- **Right details panel** (collapsible) when a picture is selected: metadata, tagged people, location mini-map, versions, albums.

### Picture viewer

- Full-screen view with previous/next navigation (keyboard arrows, swipe).
- Overlay that shows face boxes with names (toggle on/off). Clicking a name opens that person's profile.
- Version selector strip at the bottom (thumbnails of every version of the image).
- Info panel: date taken, location, camera/scan info, description, tags, albums.

### Visual style

- Clean, photo-first design that lets the pictures stand out.
- Light and dark themes. (dark by default, but must remember choice next time app opens)
- Desktop application; the layout adapts to the window size.
- **Languages**: English, French, Spanish and Italian. Selectable in settings, with the system language as the default.

## Project Functionalities

### Library & Import

- **First launch**: the user chooses a **library folder** and creates the first **user profile**. Memora manages everything inside the library folder.
- **Importing copies files** into the library folder (see "Library folder structure"). Source files are never moved or changed, and each copy is checked against its source (hash comparison) before the import is considered done.
- Import from folders, drag & drop, or individual files.
- Supported formats: JPEG, PNG, TIFF (common for scans), HEIC, WebP, RAW (optional).
- Read EXIF / IPTC / XMP metadata: date taken, GPS coordinates, camera, orientation, description, keywords.
- **Read people tags already stored in the file** (face regions with names, written by Memora or by other software such as Lightroom, digiKam or Picasa). Pictures shared by family members arrive already tagged.
- Detect duplicates and near-duplicates on import, and offer to **link them as versions** instead of creating separate pictures.
- After import, automatically run face detection and recognition (see People section).
- Pictures with no date or location can be edited manually (with support for approximate dates such as "circa 1950" or "summer 1972").
- Pictures are identified by a hash of their **image data**, not the whole file, so writing metadata into a file doesn't make it look like a new picture.
- **Use existing folder names**: when importing from folders named like `2023-11-15 Tony's Birthday`, Memora reads the date and label from the folder name. The date is used for pictures that have none (common for scans), and the label is offered as the event name.

### Library folder structure

Memora organizes files itself. The structure builds on the "year / date + label" layout already in use, with a few additions for cases it doesn't cover (events spanning several days, old pictures with approximate or unknown dates, versions):

```
<Library>/
  .memora/                                 database, thumbnails, face data, settings
  2023/
    2023-11-15 Tony's Birthday/            one folder per event (date + label)
      IMG_0042.jpg
    2023-07-01 Holidays in Italy/          multi-day event: named after its first day
    2023-08-03/                            pictures of a day with no event label
  1972/
    1972-07 Summer at the lake/            only month known
  1955/
    1955 Wedding of Paul & Marie/          only year known
      scan_001.tif                         original
      scan_001.colorized.jpg               versions sit next to their original
      scan_001.restored.tif
  1950s/
    1950s Family portraits/                only decade known
  Undated/
    Grandma's shoebox/                     date unknown, label only
```

Rules:

- **One folder per event, not per day.** Multi-day events (holidays, trips) stay in one folder named after their first day.
- **The date in the folder name matches what's known**: `YYYY-MM-DD`, `YYYY-MM`, `YYYY`, a decade (`1950s`), or the `Undated` folder.
- **Original file names are kept** (renamed with a ` (2)` suffix if a name is already taken), so files can still be traced back to their source.
- **Versions are stored next to their original** with the version type as a suffix (`.colorized`, `.restored`, `.upscaled`…), so they stay together in Windows Explorer too.
- The `.memora` folder lives inside the library, so the **whole library can be backed up or moved as one folder**.
- When an event's date or label changes, or a picture moves to another event, **Memora renames/moves the folders and files itself**. Characters not allowed in Windows/Linux file names (`: ? * / \ " < > |`) are replaced.
- Changing an event's date also changes the date of its pictures that were dated like the event (or undated); pictures with their own, different date keep it. Two events can't share a folder: choosing the name and date of an existing event is refused.
- When the plain `Undated` folder gets a date, only its own pictures move: labelled undated events inside it (`Undated/Grandma's shoebox`) stay where they are.
- Changes made to the library folder outside Memora are detected when the Home screen opens (from file sizes and modification dates, so nothing is read) and offered for reconciliation; "Check library folder" in Settings does the same on demand.
- Reconciling ("rescan"): changed files and sidecars are re-read; a file that disappeared from one place and appeared in another with the same image is treated as moved (it keeps its id, faces, versions and albums); a new file whose stored picture id already belongs to a picture is added as a version of that picture, and other new files are added to the event of their folder (reusing the picture id stored in the file when that id is free); files that are gone are removed from the library, and events left empty are removed. Deleting the database and rescanning rebuilds the library from the files.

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

- **Image pixels are never modified.** Only the metadata block is rewritten, without re-encoding the image, so there is no quality loss.
- Any change made in Memora (adding a location, tagging or untagging someone, renaming a person) is **written back to the files** affected.
- For formats where writing inside the file is unsafe or unsupported (for now TIFF, HEIC and RAW), or if a write can't be verified, an **`.xmp` sidecar file** is written next to the picture instead, named after the full file name (`IMG_1234.jpg.xmp`, as digiKam and darktable do). If a sidecar exists, it is kept up to date even when the file itself is written.
- Metadata written by other software is kept: Memora only replaces the properties it manages.
- When reading, **XMP takes priority over EXIF** for the date, location and description (XMP can hold partial dates, and it is what Memora and photo software keep up to date), and a sidecar takes priority over the file. Scanners often put the scanning date in EXIF, so XMP `xmp:CreateDate` is not used as a date taken.
- Marking a picture as undated doesn't delete the camera's EXIF date: Memora writes `memora:DatePrecision="unknown"` in XMP, which hides it.
- Data that doesn't belong in a picture stays in the database only: genealogy tree, person profiles (birth date, biography…), face recognition data, albums.
- Setting (library-wide, shared by all profiles): where edits are saved: "in the picture files" (default), "in .xmp files next to the pictures" for people who prefer never to touch their originals, or "only in Memora" (edits are then lost if the database is rebuilt).
- The picture id is written into a file the first time the picture is edited or a version is added, not on import (import copies files byte for byte). A later edit of the picture keeps each file's own version kind, tool and notes.
- Editing can be done on one picture (details panel) or on all pictures of an event at once: only the ticked fields change, keywords can be added and removed without replacing the others.

### Image versions & comparison

Each **picture** is a group of one or more **versions** of the same image.

- **Version types**: Original (scan/photo), Restored, Colorized (AI), Upscaled, Cropped, Edited, Other.
- Each version stores: file, type, creation date, source/tool used (e.g. "AI colorization – tool X"), optional notes.
- One version is marked as the **primary version** and shown in the gallery. The original is always kept, and its image data is never overwritten.
- The picture's id is the group id. It is written into every version file as `memora:PictureId`, with that file's kind, tool and notes (`memora:VersionKind`, `memora:VersionTool`, `memora:VersionNotes`), so versions can be regrouped after sharing or re-importing.
- Add a new version by dragging a file onto the open picture or choosing "Add version". The file is copied next to the original; a file that is already in the library, or whose image is already there, is refused. The original version cannot be removed, and removing another version deletes only that library file.
- On import, pictures that look alike (perceptual hash within a small distance) are offered as possible versions. Nothing is linked until you confirm. Linking is only offered when the new picture still has its single original file: that file moves next to the picture you keep.
- Face tags, location, date and people are **shared across all versions**. Face boxes are mapped onto each version, even when its size or crop is different.

**Comparison modes**

- **Side by side**: 2 (or more) versions next to each other.
- **Slider / swipe**: one version on top of another, with a draggable divider.
- **Overlay / fade**: blend between two versions with an opacity slider.
- **Toggle / flicker**: quickly switch between two versions with a key press.

**Zoom & pan**

- **Synchronized zoom**: zooming/panning on one version applies the same zoom and position to the other(s), so you can compare the same detail.
- **Independent zoom**: unlock the sync to zoom on only one version.
- Magnifier/loupe tool that shows the same spot across versions.
- Zoom up to pixel level (100%+) for checking restoration details.

### Map / Location display

- Interactive map (e.g. OpenStreetMap-based) with **pins for every geotagged picture**.
- **Clustering**: nearby pins are grouped into a counter bubble that splits apart as you zoom in.
- Clicking a pin/cluster shows a thumbnail strip of the pictures taken there; clicking a thumbnail opens the viewer.
- **Scope** of the map:
  - Whole library.
  - Current album / selection.
  - Current search results.
  - A single person (pictures they appear in), from their profile.
- **Filters** on the map: date range (timeline slider), people, albums, tags, version type.
- **Manual geotagging**: drag a picture onto the map, or search for a place name, to set its location. Support approximate locations (city/region level) for old pictures.
- Reverse geocoding to show readable place names (city, country) from GPS coordinates.
- Optional: heatmap view, and a "timeline playback" that animates pins by date.

### Timeline view

A chronological view of pictures, available wherever a set of pictures is shown.

- **Where**: whole gallery, search results, albums (manual and smart), events, and person profiles.
- **Same view switcher everywhere**: every set of pictures can be shown as **Grid**, **Map** or **Timeline**. The chosen view is remembered per place (for example "person profiles open in timeline") in the user profile's UI state.
- **Time axis** that zooms from decades down to years, months and days. Zoomed out, it shows how many pictures each period has; zoomed in, it shows thumbnails at their date.
- **Events** appear as labeled bands over their dates (e.g. "2023-07-01 Holidays in Italy").
- **Approximate dates** are shown spread over their period (a picture dated "1950s" covers the whole decade, "1972" the whole year) with a distinct style, so they aren't mistaken for exact dates.
- **Undated pictures** are kept in a separate "Undated" tray next to the timeline, from which they can be dragged onto a date to set it.
- **Selecting a time range** filters the current set (and the map, if shown).
- Clicking a thumbnail opens the viewer.

**In a person profile**, the timeline also shows:

- **Life events** as markers: birth, marriage, children's births, moves, death (from the information recorded on the person and the family tree).
- **The person's age** at the date of each picture, when the birth date is known (e.g. "age 34").
- The same **face crop / full image toggle** as the profile's picture grid.

**With several people** (for example a search for "Rose AND Paul"), the timeline can optionally show **one lane per person**, to compare their lives side by side.

### Search functionality

- **Global search bar** with suggestions as you type.
- Search by:
  - People ("Grandma Rose", or several people: "Rose AND Paul").
  - Place (city, country, named place).
  - Date / date range / decade ("1960s").
  - Tags, album, description text.
  - Version type ("has colorized version").
  - Status ("untagged faces", "no location", "no date").
- **Combinable filters** shown as removable chips.
- Results can be shown as a **grid**, **on the map** or **on a timeline**.
- Save searches as **smart albums** that update automatically.

### People & face recognition

**Detection & recognition**

- Detect faces automatically on import (and on demand for existing pictures).
- Each detected face is compared to faces that are already identified:
  - **High confidence** → suggest the name (e.g. "Is this Paul?") with confirm / reject buttons.
  - **Low confidence / unknown** → shown as "Unknown person", with a list of the closest matches.
- Group similar unknown faces into **clusters** so a whole group can be named at once.
- Rejected suggestions are remembered so the same wrong suggestion doesn't come back.
- Confidence threshold configurable in settings.
- Faces can be tagged manually by drawing a box when detection misses them (e.g. blurry, side profile, old scans).
- People can appear at very different ages; recognition improves as more faces of the same person at different ages are confirmed.

**Tagging UI**

- In the viewer, faces are outlined with the name below them.
- Clicking a **name** opens the person's profile.
- Clicking an **unnamed face** lets you type a name (autocomplete from existing people) or create a new person.
- Batch review screen: grid of unconfirmed suggestions to accept/reject quickly.
- Tags can be changed (assign the face to someone else) or removed at any time. Changes are written to the picture files.

**Privacy**

- All face recognition runs **locally**; no images or face data are sent to external services.

### Person profile

Opened by clicking a person's name anywhere in the app (viewer, search, tree, people list).

- **Header**: profile picture (chosen face crop), full name, nicknames, lifespan (e.g. 1921 – 1998).
- **Relationship to me**: e.g. "Your great-grandfather (paternal side)". Hidden if "me" isn't set.
- **"This is me" button**: sets this person as "me" (or removes it if they already are).
- **Information recorded**:
  - First name(s), last name, maiden name, nicknames.
  - Gender.
  - Date and place of birth.
  - Date and place of death.
  - Occupation(s), places lived.
  - Biography / notes, stories, documents.
  - Custom fields.
- **Cropped genealogy tree**: a small tree centered on the person (parents, partner(s), children, siblings, optionally grandparents). Clicking someone in it opens their profile; a button opens the full tree centered on this person.
- **Pictures of this person**:
  - Grid of every picture they are tagged in.
  - **Default: cropped to their face**, giving a "face timeline" view.
  - **Toggle** to show the full images instead of the face crops.
  - Sort by date (oldest/newest), filter by album, other people present, place.
  - Option to see "pictures with this person AND someone else".
- **Map of this person's pictures**: all locations where pictures they appear in were taken, with the same pin/cluster behavior as the main map.
- **Timeline of this person's life**: their pictures and life events on a time axis, with their age at each picture (see "Timeline view").

### Genealogy Tree

- Interactive graph of the family: zoom, pan, expand/collapse branches.
- **"Me" (root person)**: the user defines who they are in the tree, and all relationships are calculated from that person.
  - "Me" can be **set, changed or removed at any time** (from a profile, the tree or settings). All "relationship to me" labels update immediately.
  - When "me" isn't set, the tree and profiles still work but no "relationship to me" labels are shown.
  - "Me" is a setting of each **user profile**, not part of the shared data, so each person using Memora (on the same computer or another install) sees relationships from their own point of view.
- **Building the tree from scratch**: since there is no existing genealogy data, adding people must be fast:
  - "Add parent / partner / child / sibling" buttons on every tree node and profile.
  - Create a person directly from an unknown face in a picture, then place them in the tree.
  - Partial data is fine (unknown birth date, first name only, approximate dates).
- Relationship types: parent/child, partner/spouse (with marriage/divorce dates), siblings and half-siblings, adoptive and step relations.
- Node display: face thumbnail, name, birth–death years. Click → profile.
- **Views**:
  - Ancestors (pedigree) view.
  - Descendants view.
  - Full family / hourglass view centered on any person.
- **"Who is in this picture?" view**: from a picture, open a tree that highlights only the people tagged in it plus the links that connect them (and connect them to "me"), with each person's relationship to me shown (e.g. "Your aunt", "Your 2nd cousin once removed").
- **Relationship calculator**: pick two people and see how they are related, with the path shown in the tree.
- People who appear in photos but aren't related (friends, neighbors) can exist without being placed in the tree.
- **GEDCOM export** (the standard genealogy file format) to use the tree in other genealogy software (Geneanet, MyHeritage, Ancestry, Gramps…). GEDCOM import is lower priority.

### Albums & organization

- Manual albums and smart albums (saved searches), viewable as grid, map or timeline.
- Free-form tags/keywords.
- Events (e.g. "Wedding of Paul & Marie, 1965") that group pictures and can be linked to people and places.

### User profiles

Several people can use Memora on the same computer, each with their own **user profile**. All profiles share the **same library**: pictures, versions, people, face tags, family tree, albums and events are common to everyone.

- **Per-profile settings**: "me" person, language, theme (light/dark), and UI state (last opened section, map position, gallery sort and filters).
- **Choosing a profile**: at launch, a profile picker lists the profiles (name + avatar). If there is only one profile, it opens directly. The last used profile is preselected.
- **Switching profile** at any time from the header, without restarting the app.
- **Managing profiles**: create, rename, change avatar (can be a face crop of the person set as "me"), delete. Deleting a profile only removes its personal settings, never library data.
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

**Personal settings** (per user profile):

- "Me" person (set / change / remove).
- Language: English, French, Spanish, Italian.
- Theme: light / dark.
- Profile name and avatar.

**Library settings** (shared by all profiles):

- Library folder on local disk (chosen at first launch, can be moved later).
- Metadata write-back: inside the file (default), sidecar files only, or database only (see "Metadata stored in picture files").
- User profiles management.
- Backup / export of the database (people, tags, versions, metadata).
- Face recognition settings (threshold, re-run analysis).
- Map provider settings.
- "Rescan library" to rebuild the database from the metadata stored in the files.

## Technical design

Decisions, technology choices and the data model are in [ARCHITECTURE.md](ARCHITECTURE.md). The order of implementation is in [ROADMAP.md](ROADMAP.md).

## Open questions

None for now.
