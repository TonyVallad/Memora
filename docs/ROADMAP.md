# Memora – Roadmap

The order in which Memora is built, and the list of ideas still to do. Each milestone ends with something usable and builds on the previous ones.
Details of each feature are in [SPEC.md](SPEC.md); technical choices are in [ARCHITECTURE.md](ARCHITECTURE.md). Shipped changes are listed in [CHANGELOG.md](../CHANGELOG.md).

Tick tasks (`- [x]`) as they are completed. Add a future idea here when it comes up: under the milestone it belongs to, or under [Later / ideas](#later--ideas) when it has no milestone yet.

## Overview

| # | Milestone | Result |
| --- | --- | --- |
| 0 | Foundations | Empty app that starts, with settings, translations, database and CI |
| 1 | Library & import | Pictures imported into an organized library and shown in a gallery |
| 2 | Metadata in files | Date, location, description and keywords edited and written into the files |
| 3 | Viewer & versions | Full picture viewer, versions and side-by-side comparison with zoom |
| 4 | People & faces | Face recognition, tagging, people list and person profiles |
| 5 | Map | Map of pictures with filters, manual geotagging, map in profiles |
| 6 | Search, albums, timeline & home | Global search, albums, smart albums, timeline view, full home screen |
| 7 | Genealogy | Family tree, "me", relationships, "who is in this picture?" |
| 8 | Sharing with family | Shared pictures recognized, family packages exported/imported |
| 9 | Linux & release | Linux build, installers, performance at full library size |

## Milestone 0 – Foundations

- [x] Cargo workspace with `memora-core` crate and Tauri app (`src-tauri`)
- [x] React + TypeScript UI with Vite (`ui/`)
- [x] Tooling: `rustfmt`, `clippy`, ESLint, Prettier, TypeScript strict mode
- [x] CI on Windows and Linux: format check, lint, tests, build
- [x] Logging with `tracing` (levels as defined in ARCHITECTURE)
- [x] Translations with Fluent: `locales/` with en, fr, es, it; language follows the system, changeable in settings
- [x] Settings persistence; light/dark theme (dark by default, choice remembered)
- [x] App layout: left sidebar navigation with icons, and empty sections
- [x] First launch: choose the library folder; create `<Library>/.memora/`
- [x] SQLite database with migrations
- [x] Library lock (only one Memora instance per library)
- [x] User profiles: create the first profile at first launch, profile picker at launch, switch from the header, create/rename/delete
- [x] Language and theme stored per user profile
- [x] Log to a file in release builds (no console window there)

**Done when**: the app starts on Windows (and builds on Linux in CI), asks for a library folder and a first profile on first launch, and each profile remembers its own language and theme.

## Milestone 1 – Library & import

- [x] Import from folders, drag & drop, individual files (JPEG, PNG, TIFF, HEIC, WebP)
- [x] Copy files into the library and verify each copy against its source
- [x] Image data hash; skip exact duplicates
- [x] Read EXIF / XMP metadata (date, GPS, description, keywords, camera, orientation)
- [ ] Read legacy IPTC-IIM metadata (only if real files need it; most tools also write XMP)
- [x] Approximate dates (day / month / year / decade / unknown)
- [x] Read date and label from existing folder names (`2023-11-15 Tony's Birthday`)
- [x] After the copy, one page at a time: versions linked by hand, then an album from each imported folder with the date check on that step, an album per subfolder that can be linked to the main event, suggested names and leftover untagged faces, tagging by hand, and people already named in the files
- [x] Events and the library folder layout (year / event folders, `Undated`, decades)
- [x] Background import with progress shown in the UI (a general job queue comes with face analysis)
- [x] Thumbnail generation and cache
- [ ] HEIC thumbnails (libheif); HEIC files currently get a placeholder
- [x] Gallery grid grouped by event, with fast scrolling over tens of thousands of pictures
- [x] Basic home screen (recent imports)
- [x] Choose another library folder from Settings; warn when the chosen folder isn't empty
- [x] Video library folder, import videos into the same albums as pictures, thumbnails when ffmpeg is installed, and a list of skipped files
- [x] Pictures already in the library are listed after an import with where they are, and can be imported anyway

**Done when**: an existing photo folder can be imported and appears correctly organized both on disk and in the gallery.

## Milestone 2 – Metadata in files

- [x] Choose the metadata writer: pure Rust, written in `memora-core` (see ARCHITECTURE)
- [x] Write date, GPS, place name, description, keywords
- [x] Metadata writer in `memora-core`: XMP merge (JPEG, PNG, WebP), append-only EXIF (JPEG), verified writes, sidecar fallback; tested on real camera files
- [x] Partial dates written to XMP; EXIF date only when exact
- [x] Sidecar `.xmp` fallback (and "sidecar only" setting, plus "database only")
- [x] Edit date, location (coordinates / place name), description and keywords from the details panel, for one picture or a whole event
- [x] Changing an event's date or label renames/moves its folder
- [x] "Rescan library": rebuild the database from the files and reconcile outside changes
- [x] Detect changes made outside Memora at startup

**Done when**: information edited in Memora is visible in Windows Explorer / other software, and survives deleting and rebuilding the database.

## Milestone 3 – Viewer & versions

- [x] Full-screen viewer with keyboard navigation and details panel
- [x] Picture groups and versions: add version, version types, primary version
- [x] Version files named with suffixes next to their original
- [x] Picture group id written into each version's file
- [x] Link a verso or another version by hand, on import or later, and set a file suffix on each version that is not the original
- [x] Comparison modes: side by side, slider, fade, toggle
- [x] Synchronized and independent zoom/pan, magnifier
- [x] Rotate any version 90° left/right (rewrites pixels upright; face boxes follow; alignments cleared)
- [x] Adjust alignment sets two points on the original and two on each other version; a verso is not aligned

**Done when**: a scanned picture and its colorized version can be compared side by side with linked zoom.

## Milestone 4 – People & faces

- [x] Choose face detection and recognition models (check licenses)
- [x] Face detection on import and on demand, as a background job
- [x] Face scan looks only at originals, on several pictures at a time, and tagging stays available while a scan or a match is running. A picture that fails is retried and left for the next scan; the rest of the library is still scanned
- [x] Face boxes are stored on the original and shown on other versions through the alignment; a verso shows none. A face crop of a favorite uses that alignment. Opening a picture with a verso puts the favorite on the left and the verso on the right
- [x] Face embeddings, matching against known people, confidence threshold setting
- [x] Suggestions (confirm / reject / remove face), remembered rejections. Opening Suggestions matches unnamed faces to people already tagged, with progress in the activity bar. A red bin beside Tag manually deletes a wrong detection after confirmation. A person confirmed on a picture is not suggested for other faces on that picture
- [x] Clustering of unknown faces (configurable seed), naming a whole cluster
- [x] Manual face boxes
- [x] Tagging UI in the viewer; change/remove tags at any time. A suggestion is shown in orange with a question mark, and untagged faces can be named from the People panel. Tag manually and clicking a face open the tagging person search: people already tagged nearby, then up to five best matches, with the rest loaded when searching. Opening a picture matches its unnamed faces in the background; tagging someone does not start a match
- [x] Batch review screen
- [x] Write people tags to files: MWG face regions, `PersonInImage`, Memora person ids
- [x] Read existing face regions from imported files. A single name string can be read either way around, and import asks whether to add that person or merge them, field by field. A detected face inside an imported box is the one that is kept
- [x] People list and person profile: information, pictures of the whole photo, and face crops only when choosing a profile photo
- [x] Home screen "needs attention": unidentified faces, pending suggestions

**Done when**: new imports get face suggestions, and tagged names are visible in other software that reads face regions.

## Milestone 5 – Map

- [x] Map view with OpenStreetMap tiles and pin clustering
- [x] Thumbnail strip on pin click, open in viewer
- [x] Scopes: whole library and one person. An album or a search opens this map once those exist (milestone 6)
- [x] Filters: date range, people, keywords, version type. An album filter arrives with albums
- [x] Streets, satellite, dark and grey base maps, remembered per profile
- [x] Pictures inside the current view shown under the map
- [x] An event location, set on the event. Pictures with their own location keep it. Pictures with none are shown at the event location, and that point is not written into the picture files
- [x] Offline reverse geocoding
- [x] Map of a person's pictures in their profile

**Done when**: every picture with its own location, or whose event has a location, appears on the map.

## Milestone 6 – Search, albums, timeline & home

- [x] Global search with suggestions (people, places, dates, tags, text, version type, status). A person or album suggestion includes a photo or cover
- [x] Combinable filter chips
- [x] Grid / Map / Timeline view switcher on the gallery, search results, albums and person profiles, remembered per place. An event's pictures are part of the gallery
- [x] Timeline view: a graph above the pictures, fitted to the page width, with scale markers chosen from the span. Larger units use thicker, taller lines. Album bands with cover and name stay on one row. Thin picture bars sit on the start of an incomplete date. A picture without a date of its own sits at its event's date. The last hovered picture stays highlighted, with its date and time above the red line. An album or event shows its date range under the name, and the timeline shows the day at midnight when the graph uses hours. A dragged time range stays
- [x] Timeline lanes per person when several people are selected
- [x] An event has a single date or a start and end; the folder stays named after the start, and picture dates are left as they are
- [x] Album and event headers show a compact start–end range, with times only on a single day, and Settings chooses day-first or month-first dates
- [x] Events screen: named events only, newest first, grouped by year, with undated named events first. A date-only folder stays in the gallery timeline. A square cover, a description, and the same Gallery, Timeline, Map and People layout as an album. People there are square photos with a tag count, and untagged faces are listed underneath. Opening starts on Gallery unless Settings says otherwise. Hovering a picture shows it larger. A person's photo or tag count shows their pictures here; the name opens the profile
- [x] Choosing Events, Albums or People in the sidebar opens that list again. Each list is square previews with the name underneath, and a back arrow leaves an open item. Album and event previews share a remembered size; people keep their own
- [x] A remembered thumbnail size for Gallery and Timeline, shared by the gallery, search, albums, events and person profiles
- [x] An album location, used on the map only for pictures that have no location of their own and whose event has none, without writing that point into the picture files. If several albums apply, the oldest one wins
- [x] People groups: named sets such as coworkers, a school class, or a camp, with an optional note. Family links stay in the genealogy tree
- [x] Assign an event to any number of people and groups. An event with no pictures is kept when it is assigned or included in an album
- [x] Manual albums that include whole events and individual pictures (legacy multi-membership kept for event includes); each picture has at most one **home** album that owns its folder
- [x] Nested albums (parent/child) with nested folders under a year bucket; album start/end dates (`manual` / `from_pictures` / `unknown`) and album location (database only)
- [x] Import albums-first: folder/subfolder suggestions, dates from folder or file names, optional location, then face suggestions and per-album review (tag, date/location, versions including verso)
- [x] Auto-reorganize on picture/album date and import album assign; undated albums at library root; prune empty folders
- [x] Import History tab: list batches, delete a batch (albums + files; people kept)
- [x] Startup/Settings reorganize scan: list path mismatches, accept moves inside the library or deny for this session
- [x] Verso version kind; profile setting to open original + verso side by side (gallery thumbs stay on the primary)
- [x] Shared gallery chrome: date/name sort, grid/list, day groups + Undated tray, album subalbum filter rail, N/H overlays (names under face boxes; resolution/date on tiles)
- [x] Gallery thumbs/covers use the favorite (primary) version when the setting is on; gallery N remembered separately from viewer N; **V** badge when a verso exists
- [x] People list: search, letter/groups/flat grouping, Favorites pin, Family from “me”, hide deceased (search exempt)
- [x] Person Gallery lists albums the person is tagged in (Not on timeline, Unorganized, then year and month); opening one shows only that person's pictures. Album membership of tagged people is kept in the database
- [x] Album lists and a person's album cards read stored picture counts, subalbum counts, tagged pictures, home-picture dates, and a square cover crop. Profile photos use a stored square crop. Those crops stay under `.memora` and are not added to the picture library
- [x] An album opened from a person profile keeps the profile photo and album cover visible, and can show every album picture or every picture from a day
- [x] That album header stays in place while scrolling. The profile photo returns to the profile, an album cover opens the album page, and parent albums are shown after further arrows. The tabs stay at the top and the header stops just below them
- [x] The People page does not count suggestions, similar faces, or single faces on its tabs
- [x] Person galleries and open albums can group by album and by date. Date grouping is remembered on the profile
- [x] Home does not count unnamed faces or face suggestions
- [x] Gallery batch select: select day group, set/clear dates, delete (albums, events, search, person)
- [x] Albums are created from selected pictures with Move to album: an existing album, a new album, or a subalbum
- [x] Albums list: search (albums and subalbums), group root albums by year or flat (profile-remembered); children stay under parent only while searching
- [x] A person profile shows the person, photo, and tabs as soon as that record is ready, then loads the open tab and fills in the rest
- [x] Albums can be marked Not on timeline: listed first, then Undated, then year and month; those albums stay off timelines while their pictures still appear. Their home pictures are stored at the library root under the album name, with subalbums as subfolders. Settings chooses which tab those albums open on, Gallery by default
- [x] An imported folder can become a subalbum of an existing album, or be added directly to it, with the album picker
- [x] Album settings can move an album to the library root or into another album with a browsable picker, and an album without pictures shows a subalbum cover
- [x] Album/event galleries open oldest-first by date/time; other galleries stay newest-first
- [x] Album/event cover edit icon + square-cropped picture picker (all pictures)
- [x] Import Versions board: tabs with done checks; verso/version linking from batch; picker grid/list + suffix; filename under main tile; hover enlarge; unlink bins; editable suffix badge; size slider (gallery picture size); “Show all pictures” (off by default). Versos and versions are linked only by hand
- [x] Import Albums board: folder and subfolder boxes, move selected pictures, check picture dates against the folder, and move files once when Albums is confirmed. Album folders use the start and end dates
- [x] Import Albums pictures keep their shape at a shared height. Settings stores the gap between pictures in grids (3 px by default, down to 0). Import Review can set an album cover, and choosing a cover rewrites the square cover file
- [x] Opening a picture in the viewer matches its unnamed faces, that picture only (not the whole album or library). A whole-album or import-batch match runs at import and from the album or event People tab
- [x] Album and event People tabs group sure suggestions by person and leftover untagged faces by the person with the highest match score; tagging during a match does not queue another match; a match button runs when faces remain
- [x] On an album or event People tab, matching waits until every suggestion is confirmed or rejected, and tagging leftover untagged faces does not start a match. The match button scans the remaining unnamed faces. A person with no picture shows the default portrait.
- [x] An album or event People tab can rescan faces on those pictures, and can start a match while unnamed faces remain.
- [x] Tagging stays available during a match or scan. The tagging picker shows people already tagged in the album, event, or import, then up to five best matches, and loads other people only when searching. The family tree and “me” pickers keep the full list.
- [x] Import Review viewer: People panel open by default; all face boxes visible while open; crop hover highlights the box on the photo; wider resizable People panel (profile-remembered width)
- [x] Several albums can be linked to one event, so each person's pictures of that event stay separate (for example "My pictures", "Seb's pictures" and "Professional photographer's pictures" of one wedding)
- [x] Delete one picture, or an album or an event. Deleting an album or an event can leave its pictures in the library, or delete those pictures too, only after a confirmation that names what will be removed. Library files only; import sources stay untouched
- [x] An album cover can be any picture of the album or its subalbums
- [x] A picture whose date was removed leaves the timeline: only a named event lends its date, and numbers inside a file name such as `IMG_20261230_0001` are not read as years
- [x] Import History shows the pictures of each import in a collapsible section, and deleting an import removes only the albums it leaves empty
- [x] Statistics screen: overview, dates, people, places and albums
- [x] Statistics overview over the full page: ring charts, decades, weekdays and hours, completeness, and highlights
- [ ] Smart albums (saved searches) (leave for later development, do not do during milestone 6)
- [x] Tags/keywords management
- [x] Full home screen: recent activity, needs attention, quick access, featured people

**Done when**: questions like "pictures of Rose and Paul in the 1960s in Italy" can be answered in a few clicks.

## Milestone 7 – Genealogy

- [x] Relationships: parent/child, partners (with dates), siblings, half/step/adoptive
- [x] Quick add parent / partner / child / sibling from profiles and tree nodes; create person from a face
- [x] "Me": set / change / remove at any time, stored per user profile
- [x] "Relationship to me" labels in all four languages
- [x] Tree views: ancestors, descendants, hourglass, and full family, chosen from one menu. Full family is the default, and Settings remembers which view opens. Clicking a photo selects that person and centers them; the photo shows how many pictures they are tagged in. Centered on searches by given name, family name, or nickname and shows a picture with the name. Every view opens fitted to the window, with a blue border on the person the tree is built around. Lines use a couple bar under the couple and a child rail above the next photos. Hourglass stays the direct line. Living people show `YYYY - Present` and an age counted from the full date when it is known. A marriage or a PACS shows an icon and the year on the couple bar. How two people are related opens in a panel beside the tree. Show opens a panel with Family members' partners (on by default) and Partner's family. Settings remembers the Family tree page generations and those Show defaults. Couples sit a fixed distance apart with a join that reaches their photos. Adding a relative opens a Search-people-style window to create a person (names, gender, status, birth/death); a blue Pick from library button opens Search people to link someone already in the library. Birth and death use a calendar picker that allows year-only or month-only dates. Search people is shared (Centered on, face tagging, relationship calculator, add relative, and setting "me") and can create a person from a New person button beside the search field. When a partner's family is on the graph, each spouse's bloodline stays on that spouse's side; otherwise each parent's clan stays on that parent's side. Siblings are ordered by birth date, oldest first by default, with a setting for youngest first
- [x] A person's genealogy tree, on its own tab. It fills the page, opens fitted, with the view and the number of generations on the graph, plus the same partner-family options. Settings remembers how far it reaches and the default view. Family links sit in a side panel, and places lived stay on Information
- [x] Person timeline: life events from the tree (birth, marriage, children, moves, death), events assigned to the person or to one of their groups (shown even when the event has no pictures), and age at each picture
- [x] "Who is in this picture?" view
- [x] Relationship calculator between any two people
- [x] Living people on the tree show a birth date and age; relationship-to-me labels on the tree stay off until Settings turns them on
- [x] GEDCOM export

**Done when**: from any picture, you can see how everyone in it is related to you.

## Milestone 8 – Sharing with family

- [ ] Importing shared pictures: match people by Memora person id, or offer to create/match
- [ ] Family package export (people, profiles, relationships, optionally pictures)
- [ ] Family package import with merge and conflict review

**Done when**: a family member can import pictures and tree data from another Memora install without retagging anything.

## Milestone 9 – Linux & release

How to build a release locally (artifacts, size, speed): [RELEASE.md](RELEASE.md).

- [ ] Linux build tested on WebKitGTK
- [ ] Installers for Windows and Linux
- [x] A release build checks the latest GitHub Release and offers a newer signed version on startup and from Settings
- [ ] Performance check with a library of ~50,000 pictures
- [ ] Database backup / export
- [ ] User documentation

**Done when**: family members can install Memora on Windows or Linux and use it on their full libraries.

## Later / ideas

- **Events as person life events**: redesign Events into life events on a person (birth, marriage, moves, …) that can link to albums; keep today's Events UI until then
- **Album linked to a life event** on the timeline, so the album band sits with that event
- Map heatmap and timeline playback
- GEDCOM import
- RAW support
- Integration with AI colorization/restoration tools
- macOS support
