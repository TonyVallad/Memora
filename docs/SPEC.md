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

- **Left sidebar** for navigation. Import is the first item, in the accent colour, with a gap before the rest: Home, Gallery, Events, Albums, Map, People, Family Tree, Settings. Each item shows a small icon before its label. At the bottom, when "me" is set, that person's face (or a letter avatar if they have no face yet), full name with nickname, and how many pictures they are tagged in; clicking the face or name opens their profile. When "me" is not set, a cue opens the same Search people dialog used elsewhere; choosing someone sets them as "me".
- **Main content area** that changes with the selected section.
- **Activity bar**: a thin strip along the bottom of the window while a background job is running, with a short description and a progress bar. It covers import, a library check, writing picture files, and face recognition. Writing picture files is saving or deleting a person (every picture they are in), naming a group of faces, or editing one picture or a whole event. If that overlaps a face scan, the file writing is shown until it finishes, then the scan again. The bar stays up until the job finishes, on every screen except the full-screen picture viewer. Choosing Events, Albums, or People in the sidebar always opens that section's list, even when one item was already open.
- **Right details panel** (collapsible) when a picture is selected: metadata, tagged people, location mini-map, versions, albums.

### Picture viewer

- Full-screen view with previous/next arrow buttons (keyboard arrows too). Previous and next stay inside the list the viewer was opened from (for example a person's gallery, pictures of two people together, search results, or the main gallery). A back arrow at the top left and a close cross at the top right both leave the viewer and return to where it was opened. Escape does the same.
- Face outlines stay hidden until the pointer is close, then fade in, and fade out again as it moves away. The outline uses the colour of a tagged face and has no fill, so the face stays visible. Names stay centred under the faces even when the pointer is elsewhere, and can be hidden with a button or the N key. The same boxes and names are drawn on every version, in the aligned position. Clicking a name opens that person's profile.
- A people button opens a side panel of everyone tagged in the picture, with their profile picture. It can look for faces on this picture again, and the detection score can be lowered so a missed face, or one that was removed, can be found.
- Versions of one picture can be aligned so a crop, a resize or a colourised copy lines up with the original. Memora does this when the picture is opened, and again from an Align button. The placement (a shift and one scale, in the original's pixels) is stored in the database only; the files are not changed. Adjust alignment, in the slider comparison, moves that version by dragging and changes its scale with the scroll wheel. Reset puts it back to the same framing, or centred when the shapes differ.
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
- **Importing copies files** into the library folder (see "Library folder structure"). Source files are never moved or changed, and each copy is checked against its source (hash comparison) before the import is considered done.
- Import from folders, drag & drop, or individual files.
- Supported formats: JPEG, PNG, TIFF (common for scans), HEIC, WebP, RAW (optional).
- Read EXIF / IPTC / XMP metadata: date taken, GPS coordinates, camera, orientation, description, keywords.
- **Read people tags already stored in the file** (face regions with names, written by Memora or by other software such as Lightroom, digiKam or Picasa). Pictures shared by family members arrive already tagged. A name that is one string, sometimes family name first, is shown both ways. Import asks you to add that person or join them to someone already in the library, and where the given name, family name, or display name differs you choose which value to keep. A box on each person, checked to start with, capitalizes the first letter of the given name and of the family name. Memora still detects its own face boxes. An imported box is kept only as a place to look: when a detected face sits inside it, that person is suggested on Memora's box. A large box with no detected face inside it is not stored.
- Detect duplicates and near-duplicates on import, and offer to **link them as versions** instead of creating separate pictures.
- After import, automatically run face detection and recognition (see People section).
- Pictures with no date or location can be edited manually (with support for approximate dates such as "circa 1950" or "summer 1972").
- Pictures are identified by a hash of their **image data**, not the whole file, so writing metadata into a file doesn't make it look like a new picture.
- **Use existing folder names**: the copy files each picture by its own date (a day folder, or Undated). The folder name is not applied until you confirm it. Importing a folder suggests an album, an event, or both, using the folder's name. A date in that name (`2023-11-15 Tony's Birthday`) is the suggested event date, and it is also used for pictures that have none. Each subfolder is suggested as its own album, which can be linked to the event created from the main folder. Pictures can be unticked, or added to an album or event that already exists. Confirming a suggestion removes it from the import page. Pictures left out, and pictures that are not in an album or a named event, stay together so another album or event can be made from them. A plain day folder is not yet a named event. Skipping a suggestion drops it without creating anything. The import then continues on its own pages: link versions when any were found, confirm the albums and events, add or merge people already named in the files, confirm the suggested names, then tag people on the pictures yourself, and finish with a short recap. Those pages are kept until you finish, including if you close the app.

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
- **Versions are stored next to their original** with a file suffix (the version type, such as `.colorized`, `.restored`, `.upscaled`, or a suffix you choose, such as `.HD`), so they stay together in Windows Explorer too. The original has no suffix.
- The `.memora` folder lives inside the library, so the **whole library can be backed up or moved as one folder**.
- When an event's date or label changes, or a picture moves to another event, **Memora renames/moves the folders and files itself**. Characters not allowed in Windows/Linux file names (`: ? * / \ " < > |`) are replaced.
- Changing an event's date also changes the date of its pictures that were dated like the event (or undated); pictures with their own, different date keep it. Two events can't share a folder: choosing the name and date of an existing event is refused.
- Planned: an event's date is either one date or a range (a start and an end). Both use the same precision as picture dates (day, month, year, decade, or unknown). The folder is still named after the start. A range does not change the dates stored on the pictures: each picture keeps its own date. Today an event has a single date.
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
- One version is marked as the **primary version** and shown in the gallery. The original is always kept, and its image data is never overwritten.
- The picture's id is the group id. It is written into every version file as `memora:PictureId`, with that file's kind, tool and notes (`memora:VersionKind`, `memora:VersionTool`, `memora:VersionNotes`), so versions can be regrouped after sharing or re-importing.
- Add a new version by dragging a file onto the open picture or choosing "Add version". The file is copied next to the original; a file that is already in the library, or whose image is already there, is refused. The original version cannot be removed on its own, and removing another version deletes only that library file. Deleting the whole picture is a separate action and removes every version (see "Deleting").
- On import, pictures that look alike (perceptual hash within a small distance) are offered as possible versions. Each one is shown large enough to see, without cropping, with its pixel size. You choose which file stays the original. Each version that is not the original can be given its own file suffix, for example "HD", and that suffix is the name of the version. The original keeps its file name. Nothing is linked until you confirm. Linking is only offered when the picture that becomes the version still has its single original file: that file moves next to the picture you keep.
- Face tags, location, date and people are **shared across all versions**. Face boxes are mapped onto each version, even when its size or crop is different.

**Comparison modes**

- **Side by side**: 2 (or more) versions next to each other.
- **Slider / swipe**: one version on top of another. The division is a line one pixel wide, with a short thicker grip in the middle, and that line is what you drag.
- **Overlay / fade**: blend between two versions with an opacity slider.
- **Toggle / flicker**: quickly switch between two versions with a key press.

**Zoom & pan**

- **Synchronized zoom**: zooming/panning on one version applies the same zoom and position to the other(s), so you can compare the same detail.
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
- **Time axis** that zooms from decades down to years, months and days. Zoomed out, it shows how many pictures each period has; zoomed in, it shows thumbnails at their date.
- **Events** appear as labeled bands over their date, or over the whole range when the event has a start and an end (e.g. "2023-07-01 Holidays in Italy").
- **Approximate dates** are shown spread over their period (a picture dated "1950s" covers the whole decade, "1972" the whole year) with a distinct style, so they aren't mistaken for exact dates.
- **Undated pictures** are kept in a separate "Undated" tray next to the timeline, from which they can be dragged onto a date to set it.
- **Selecting a time range** filters the current set (and the map, if shown).
- Clicking a thumbnail opens the viewer.

**In a person profile**, the timeline also shows:

- **Life events** as markers: birth, marriage, children's births, moves, death (from the person and the family tree), and every event assigned to this person or to a group they belong to. An assigned event is shown even when it has no pictures (a wedding with no photos still appears). Events that do have pictures are shown as well, whether or not this person is tagged in every picture. Markers that come from the family tree, and the age at each picture, arrive with the genealogy tree. Birth and death already stored on the person can be shown before that.
- The same thumbnail size as the profile's picture grid.

**With several people** (for example a search for "Rose AND Paul"), the timeline can optionally show **one lane per person**, to compare their lives side by side.

### Search functionality

- **Global search bar** with suggestions as you type. A person suggestion shows that person's photo, and an album suggestion shows its cover.
- Search by:
  - People ("Grandma Rose", or several people: "Rose AND Paul").
  - Place (city, country, named place).
  - Date / date range / decade ("1960s").
  - Tags, album, description text.
  - Version type ("has colorized version").
  - Status ("untagged faces", "no location", "no date").
- **Combinable filters** shown as removable chips.
- Results can be shown as a **grid**, **on the map** or **on a timeline**.
- Saving a search as a **smart album** is left for later. It is not part of the album list yet.

### People & face recognition

- **People list**: each person is a square face preview with the name underneath. A person with no picture yet shows a portrait, one for a woman and one for a man, and a plain one when the gender is unknown. A slider at the top right changes that size. It is remembered on its own, separately from the album and event previews. The list, suggestions, similar faces, single faces and groups are tabs, with a small gap above the cards. The line under the tabs runs to the right edge of the page. When a tab needs attention, its name shows the count in parentheses and an orange dot. Suggestions are names to check. Similar faces are groups of unnamed faces that look alike. Single faces are unnamed faces that are not in such a group. The home screen keeps its attention banner. Hovering a face on Suggestions, Similar faces or Single faces shows the whole picture, with that face marked. Suggestions and Single faces use the same row: the face, the suggested profile photo at the same size, the name, a check, a red cross, and Tag manually. Hovering that profile photo shows it larger. New person is a button on the right of the People tab, in the accent colour: a person icon with a plus.

**Detection & recognition**

- Detect faces automatically on import (and on demand for existing pictures).
- Each detected face is compared to faces that are already identified:
  - **High confidence** → suggest the name (e.g. "Is this Paul?") with confirm / reject buttons.
  - **Low confidence / unknown** → shown as "Unknown person", with a list of the closest matches.
- Group similar unknown faces into **clusters** so a whole group can be named at once. Every face in the group starts selected; clearing one leaves it unnamed. The name fields are nickname, given name, then family name. Choosing a suggested person names the selected faces immediately.
- Rejected suggestions are remembered so the same wrong suggestion doesn't come back.
- Confidence threshold configurable in settings. The smallest detector score kept is a separate setting (default 0.8).
- Faces can be tagged manually by drawing a box when detection misses them (e.g. blurry, side profile, old scans).
- People can appear at very different ages; recognition improves as more faces of the same person at different ages are confirmed.

**Tagging UI**

- In the viewer, a face outline fades in as the pointer gets close and fades out as it moves away. A confirmed name stays centred under the box until names are hidden. A suggestion uses that same place, in orange and followed by a question mark, until it is confirmed. Clicking a face box opens the same person search used to recenter the family tree, and choosing someone tags that face. Boxes found on one version are shown on the others once the versions are aligned.
- The people panel lists who is tagged in the open picture as a square photo with the name underneath. Hovering one highlights that person's face on the picture. Faces that are not tagged yet are listed below, under their own heading. A suggestion there is shown in orange with a question mark, and confirming it tags that face. Tag manually opens that same person search. Find faces again sits at the top of the panel. Detection sensitivity (default 0.8, from 0.3 to 0.95) opens from the settings icon beside that button: a lower score keeps more detections. Tagging someone starts a background match of unnamed faces against people who are already tagged, so other pictures can gain a suggestion without being scanned again. A person already confirmed on a picture is not suggested for other faces on that same picture. A face that already has a suggestion keeps it.
- Clicking a **name** opens the person's profile.
- Clicking a face box, and Tag manually, open the person search used to recenter the family tree. Choosing a person tags that face. There is no separate name field: the name stored in the picture is the given name and family name. A name that is still stored as one string matches its first word as the given name and its last word as the family name. Each person is shown as one phrase: `Given name Family name (Nickname)`, with the nickname in bold, or `Given name Family name` when they have no nickname. The same phrase is used everywhere a person is shown.
- Batch review screen: each suggestion is a row. The name opens that person's profile. A check confirms it, a red cross rejects it, Tag manually opens the person search used to recenter the family tree, and a red bin to its right (Remove face) deletes the detection after confirmation. Those controls line up on every suggestion row, including during import. A face with no suggestion is shown as Unknown. Opening the screen matches faces that are already detected, but not yet named, against people you have tagged. The activity bar shows that match, and the list refreshes when it finishes.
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
- **Genealogy tree**: its own profile tab. The tree fills that page and opens fitted to the window. A menu on the top left of the graph chooses hourglass, full family, ancestors, or descendants, and how many generations to show. Settings remembers how far that tree reaches; two generations is the default, which includes grandchildren. A Family links button toggles a side panel of saved links (grouped by Partners, Parents, Children, Siblings); Family links, zoom, a settings gear, and Open full tree sit at the top right of the graph. Side panels shrink the graph. Clicking a name in the tree opens their profile. Clicking a photo selects that person, the same as Centered on, and centers the tree on them. Couples meet on a bar, and their children hang from one rail under it. Years are shown as `YYYY - YYYY`, or `YYYY - Present` when the person is living, with the current age or the age at death underneath. The age uses the month and day when both dates have them. On the profile's People tab, the photo or the shared-picture count shows pictures of both people; the name still opens the other profile. Opening one of those pictures uses the viewer on that shared list only.
- **Pictures of this person**:
  - Grid of every picture they are tagged in, showing the whole photo.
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
- Siblings who share parents are ordered by birth date when that does not tangle the lines; Settings can reverse that order. Someone with no birth date sits after those who have one. Couples stay together at a fixed short gap, joined by a straight line between their profile photos; cards on a row do not overlap; brothers and sisters stay in one block, and a spouse from another family sits at the edge of that block so descent lines do not cross. Node display: the person’s profile picture (a face crop) with how many pictures they are tagged in at the bottom right of the photo, name, a small mark for gender when it is known, and years. Someone with no picture yet is shown as a portrait, one for a woman and one for a man, and a plain one when the gender is unknown. The wheel zooms toward the cursor, and + and − sit at the top right of the tree. Settings can switch the wheel to zooming from the center of the view. There is no box around the person. A blue border marks the person the tree is built around. Years are `YYYY` when only a birth year is known, and `YYYY - YYYY` when both birth and death are known. Click the name to open the profile. Click the photo to center the tree on that person. Dragging the tree does not select the names. Adding a relative opens a Search-people-style window titled for that role (for example Add father). The form creates a new person (first and middle names, last name, maiden name, nickname, gender with ♂/♀ marks, living/deceased/unknown, birth and death with a calendar that also accepts typed dates such as DD/MM/YYYY, without future years); Save relation adds them. Parent/adoptive/step and sibling/half-sibling are radios. A blue Pick from library button opens the shared Search people dialog; a short list from this family is also offered. The graph fills the Family Tree page, and the zoom controls sit on the graph.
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
- **Events screen**: named events only, newest first, grouped by year (a decade stands as its own group). A folder that is only a date stays in the gallery timeline. Undated named events come first. Each event is a square cover with the name underneath. The cover is the latest picture, unless another picture was chosen. A slider at the top right changes that size; albums use the same size, and it is remembered on the profile. A back arrow returns to the list. Opening one shows a square cover with the name, the number of pictures, description and dates, then Gallery, Timeline, Map and People. People uses the same square photos as the viewer, with the name underneath and how many pictures that person is tagged in here. A picture counts once, even when the person is tagged on more than one of its versions, and lists faces that are not tagged yet so they can be named from the album or event. Settings and Select pictures sit on the same bar. Selecting pictures can set the cover, move them to another event, put them in an album, take them out of this event (they go back to the folder for their own date), or delete them from the library.
- Opening an album or an event starts on Gallery. Settings can change that to Timeline, Map, or People. In the gallery, hovering a picture shows it larger, without face boxes. A Names button on that bar adds the tagged names under the larger picture. On People, the photo or the tag count shows the pictures in this album or event where that person is tagged. Hovering one of those pictures marks that person's face, the same way their profile gallery does. The name still opens their profile. Faces that are not tagged yet use the same confirm row as Suggestions.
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
- The album list is the same kind of grid: a square cover with the name underneath, at the size shared with the event list. A back arrow returns to that list.
- An album can have a short description and a cover, stored on the album. The cover is the latest picture until another one is chosen. Opening an album uses the same layout as opening an event: a square cover, the name, the number of pictures, description and dates when a linked event has them, then Gallery, Timeline, Map and People. Select pictures can set the cover, add the pictures to another album, move them to an event, remove them from this album, or delete them from the library. Removing a picture from an album leaves the file where it is. A picture that is here only because a whole event is included stays until that event is removed in settings.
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

### User profiles

Several people can use Memora on the same computer, each with their own **user profile**. All profiles share the **same library**: pictures, versions, people, face tags, people groups, family tree, albums and events are common to everyone.

- **Per-profile settings**: "me" person, language, theme (light/dark), which tab an album or event opens on (Gallery by default), and UI state (last opened section, map position, gallery sort and filters).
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

**Personal settings** (per user profile):

- "Me" person: Pick who I am opens Search people; when set, the face (or letter) and name open that picker to change it, and a red bin clears it. Relationships such as "your father" are calculated from this person.
- Language: English, French, Spanish, Italian.
- Theme: light / dark.
- Profile name and avatar.
- Which tab an album or event opens on (Gallery by default).
- Which tab a person's profile opens on (Gallery, Map, Timeline, Information, Genealogy tree, or People; Gallery by default).
- Family tree settings are grouped by where they apply:
  - **In profiles**: default view (hourglass by default) and default generations (two by default; everyone follows the family as far as it is connected).
  - **Family tree page**: default view (full family by default) and default generations.
  - **General**: tree wheel (toward the cursor, or from the center), sibling order (oldest first by default), and the defaults for family members' partners and partner's family.
- Whether the viewer shows date and resolution on the picture (on by default; H toggles).
- Preview sizes: album and event cards, people cards, and gallery and timeline thumbnails.
- A profile can be deleted only while it is the one in use.

**Library settings** (shared by all profiles):

- Library folder on local disk (chosen at first launch, can be moved later).
- Metadata write-back: inside the file (default), sidecar files only, or database only (see "Metadata stored in picture files").
- User profiles management.
- Backup / export of the database (people, tags, versions, metadata).
- Face recognition settings: how sure a suggestion must be (0.1–0.95, default 0.36), the seed used to group unknown faces (1 or higher, default 1), how much of the picture is shown around a face (1–3, default 1.6), the smallest face score to keep (0.3–0.95, default 0.8), and running recognition again. Each of these shows its accepted range and can be reset to the default. Hovering a setting that is not obvious explains what it does.
- Map provider settings.
- "Rescan library" to rebuild the database from the metadata stored in the files.

## Technical design

Decisions, technology choices and the data model are in [ARCHITECTURE.md](ARCHITECTURE.md). The order of implementation, including ideas for later, is in [ROADMAP.md](ROADMAP.md). Shipped changes are listed in [CHANGELOG.md](../CHANGELOG.md).

## Open questions

None for now.
