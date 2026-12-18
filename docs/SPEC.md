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
- **Activity bar**: a thin strip along the bottom of the window while a background job is running, with a short description and a progress bar. It covers import, a library check, writing picture files, and face recognition. Writing picture files is saving or deleting a person (every picture they are in), naming a group of faces, or editing one picture or a whole event. If that overlaps a face scan, the file writing is shown until it finishes, then the scan again. The bar stays up until the job finishes, on every screen except the full-screen picture viewer. Choosing People in the sidebar always opens the list of all people, including from Similar faces or Review.
- **Right details panel** (collapsible) when a picture is selected: metadata, tagged people, location mini-map, versions, albums.

### Picture viewer

- Full-screen view with previous/next arrow buttons (keyboard arrows too). A back arrow at the top left and a close cross at the top right both leave the viewer and return to where it was opened. Escape does the same.
- Face outlines stay hidden until the pointer is close, then fade in, and fade out again as it moves away. The outline uses the colour of a tagged face and has no fill, so the face stays visible. Names stay centred under the faces even when the pointer is elsewhere, and can be hidden with a button or the N key. The same boxes and names are drawn on every version, in the aligned position. Clicking a name opens that person's profile.
- A people button opens a side panel of everyone tagged in the picture, with their profile picture. It can look for faces on this picture again, and the detection score can be lowered so a missed face, or one that was removed, can be found.
- Versions of one picture can be aligned so a crop, a resize or a colourised copy lines up with the original. Memora does this when the picture is opened, and again from an Align button. The placement (a shift and one scale, in the original's pixels) is stored in the database only; the files are not changed. Adjust alignment, in the slider comparison, moves that version by dragging and changes its scale with the scroll wheel. Reset puts it back to the same framing, or centred when the shapes differ.
- Version selector strip at the bottom, centered, only when the picture has more than one version. The original is listed first. The version shown in the gallery is marked on its preview; hovering another preview offers to use that one instead. Hovering a preview also offers to remove that version, after a confirmation, except the original. While comparing, each side has its own strip, and the left side starts on the original. The version name is shown at the bottom left of each picture. While details are open, each picture's resolution is shown at its bottom right. Comparison controls are hidden when there is only one version.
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
- On import, pictures that look alike (perceptual hash within a small distance) are offered as possible versions. Nothing is linked until you confirm. Linking is only offered when the new picture still has its single original file: that file moves next to the picture you keep.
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
- Under the map, the pictures whose location falls inside the current view are shown in a row. They share one height and keep their own proportions. The top edge of that row can be dragged to make them taller or shorter, and that height is remembered for the profile. The row stops growing once the map is as short as it can be. Pictures outside the view are not shown there. With the pointer over that row, the mouse wheel scrolls it sideways.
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
- **Same view switcher everywhere**: every set of pictures can be shown as **Grid**, **Map** or **Timeline**. The chosen view is remembered per place (for example "person profiles open in timeline") in the user profile's UI state.
- **Time axis** that zooms from decades down to years, months and days. Zoomed out, it shows how many pictures each period has; zoomed in, it shows thumbnails at their date.
- **Events** appear as labeled bands over their date, or over the whole range when the event has a start and an end (e.g. "2023-07-01 Holidays in Italy").
- **Approximate dates** are shown spread over their period (a picture dated "1950s" covers the whole decade, "1972" the whole year) with a distinct style, so they aren't mistaken for exact dates.
- **Undated pictures** are kept in a separate "Undated" tray next to the timeline, from which they can be dragged onto a date to set it.
- **Selecting a time range** filters the current set (and the map, if shown).
- Clicking a thumbnail opens the viewer.

**In a person profile**, the timeline also shows:

- **Life events** as markers: birth, marriage, children's births, moves, death (from the person and the family tree), and every event assigned to this person or to a group they belong to. An assigned event is shown even when it has no pictures (a wedding with no photos still appears). Events that do have pictures are shown as well, whether or not this person is tagged in every picture. Markers that come from the family tree, and the age at each picture, arrive with the genealogy tree. Birth and death already stored on the person can be shown before that.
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
- Saving a search as a **smart album** is left for later. It is not part of the album list yet.

### People & face recognition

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

- In the viewer, a face outline fades in as the pointer gets close and fades out as it moves away. The name stays centred under the box until names are hidden. Boxes found on one version are shown on the others once the versions are aligned.
- The people panel lists who is tagged in the open picture and can search that picture for faces again. The detection score (default 0.8, from 0.3 to 0.95) is a library setting: a lower score keeps more detections.
- Clicking a **name** opens the person's profile.
- Clicking an **unnamed face** opens a white card with three fields: nickname, given name, then family name. The card sits under the face. If it would be cut off, it moves to the side of the face, then above it, and is kept fully inside the picture. There is no separate name field: the name stored in the picture is the given name and family name. Each field suggests existing people as you type and searches only that field. The suggestion list opens beside the card, so the other fields stay visible. Choosing a suggestion tags that person immediately. Save is for a name you type. A name that is still stored as one string matches its first word as the given name and its last word as the family name. Each suggestion shows that person's face crop and the name as one phrase: `Given name Family name (Nickname)`, with the nickname in bold, or `Given name Family name` when they have no nickname. The same phrase is used everywhere a person is shown.
- Batch review screen: grid of unconfirmed suggestions to accept/reject quickly.
- Tags can be changed (assign the face to someone else) or removed at any time. Changes are written to the picture files.

**Privacy**

- All face recognition runs **locally**; no images or face data are sent to external services.

### Person profile

Opened by clicking a person's name anywhere in the app (viewer, search, tree, people list).

- The profile fills the width of the main area. The sidebar stays where it is.
- **Header**: the chosen face crop and, centered under it, the name as `Given name Family name (Nickname)` with the nickname in bold (or `Given name Family name` when there is no nickname). A close button in the top right returns to the list of people, or to the picture the profile was opened from. The unnamed-face notices are not shown on a profile.
- **Tabs**:
  - **Gallery** (first): every picture they are tagged in, across the full width of the profile. Face crops by default, with a toggle for the whole picture. Clicking a picture opens it in the viewer, and closing the viewer returns to the profile. An edit button on the profile photo switches the gallery to choosing mode: click a picture to use it there. If none has been chosen, the first crop is shown.
  - **Information**: given name, family name, maiden name and nicknames in two columns, then gender. Birth and death are shown as dates (with the place when there is one), each with a button that opens the year, month, day and place fields. Notes, and "This is me". Saving writes the details and updates the picture files.
  - **People**: others confirmed in the same pictures, each with their face, the same name format, and how many pictures they share (for example `Anthony Vallad (Tony) (3)`).
- **Lifespan** (e.g. 1921 – 1998) once birth and death are known.
- **Relationship to me**: e.g. "Your great-grandfather (paternal side)". Calculated from the family links and hidden if "me" isn't set, or if the two people are not connected.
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
- **Timeline of this person's life**: their pictures and life events on a time axis, with their age at each picture (see "Timeline view"). Life events come from the tree: birth, death, a partnership's start and end, the birth of a child, and each place they lived. Events assigned to them, or to a group they belong to, are marked on that timeline, including events that have no pictures.

### Genealogy Tree

- Interactive graph of the family: zoom, pan, expand/collapse branches.
- **"Me" (root person)**: the user defines who they are in the tree, and all relationships are calculated from that person.
  - "Me" can be **set, changed or removed at any time** (from a profile, the tree or settings). All "relationship to me" labels update immediately.
  - When "me" isn't set, the tree and profiles still work but no "relationship to me" labels are shown.
  - "Me" is a setting of each **user profile**, not part of the shared data, so each person using Memora (on the same computer or another install) sees relationships from their own point of view.
- **Building the tree from scratch**: since there is no existing genealogy data, adding people must be fast:
  - A **+** on every tree node opens a menu: parent, partner, child, sibling, and “this is me”. Choosing a relative opens an editor on the right of the graph (the same kind of side panel as picture details). On a profile’s cropped tree the editor sits under the graph.
  - Create a person directly from an unknown face in a picture, then place them in the tree.
  - Partial data is fine (unknown birth date, first name only, approximate dates).
- Relationship types: parent/child, partner/spouse (with marriage/divorce dates), siblings and half-siblings, adoptive and step relations. A parent link runs from parent to child. Partners and siblings are stored once for the pair. Siblings are also inferred when two people share a parent. A new link that would make someone their own ancestor is refused. Friends can stay out of the tree.
- Node display: the person’s profile picture (a face crop), name, and years. Years are `YYYY` when only a birth year is known, and `YYYY - YYYY` when both birth and death are known. Click the name to open the profile. The graph fills the Family Tree page; zoom controls sit on the graph, and the relationship calculator is a single row under it.
- **Views**:
  - Ancestors (pedigree) view.
  - Descendants view.
  - Full family / hourglass view centered on any person.
- **"Who is in this picture?" view**: from a picture, open a tree that highlights only the people tagged in it plus the links that connect them (and connect them to "me"), with each person's relationship to me shown (e.g. "Your aunt", "Your 2nd cousin once removed").
- **Relationship calculator**: pick two people and see how they are related, with the path shown in the tree.
- People who appear in photos but aren't related (friends, neighbors) can exist without being placed in the tree.
- **GEDCOM export** (GEDCOM 5.5.1) to use the tree in other genealogy software (Geneanet, MyHeritage, Ancestry, Gramps…). The file is written only where the user chooses to save it. GEDCOM import is lower priority.

### Albums, events & people groups

**Events**

- An event groups pictures that belong together in time (a day, a trip, a wedding, a birthday). On disk it is still one folder, named after its start date.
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
- An album can have a location, stored on the album. It never replaces a location already on a picture or on that picture's event. On the map it is used only for a picture that has no location of its own and whose event has none. If several albums could place that picture, the oldest album (the one created first) wins.
- Manual albums and smart albums (saved searches) can be shown as a grid, a map or a timeline.
- Free-form tags/keywords.

**Deleting**

- A picture can be deleted on its own. Deleting an album deletes every picture in that album. Deleting an event deletes every picture of that event, and the event.
- Nothing is deleted until a confirmation popup names what will be removed and how many pictures. Cancelling the popup leaves everything in place.
- Deleting a picture removes that picture and all of its versions and sidecars from the library. It disappears from every album and from its event. Files outside the library, including the folder the picture was imported from, are never deleted.
- A picture that also belongs to another album is still deleted: the picture itself is removed, so it leaves the other album too. The confirmation says so when that is the case.
- Deleting an event also removes an album that was linked only to that event and has no pictures left. An album that still has other pictures is kept, without that event.

### User profiles

Several people can use Memora on the same computer, each with their own **user profile**. All profiles share the **same library**: pictures, versions, people, face tags, people groups, family tree, albums and events are common to everyone.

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
- Face recognition settings: how sure a suggestion must be, the seed used to group unknown faces, how much of the picture is shown around a face, and running recognition again.
- Map provider settings.
- "Rescan library" to rebuild the database from the metadata stored in the files.

## Technical design

Decisions, technology choices and the data model are in [ARCHITECTURE.md](ARCHITECTURE.md). The order of implementation is in [ROADMAP.md](ROADMAP.md).

## Open questions

None for now.
