# Changelog

What has shipped in Memora. The [roadmap](docs/ROADMAP.md) is what is still to do, including ideas for later.

Write new entries under Unreleased while the change is only on your machine. The commit that pushes them moves those entries under that day's date (`YYYY-MM-DD`) and leaves Unreleased empty.

## Unreleased

## 2027-01-02

- The picture details panel lists only the albums of the picture: its album and the albums above it, each with a box to add or remove the picture, instead of every album in the library.
- Opening a picture in the viewer matches its unnamed faces against tagged people, for that picture only. Tagging someone no longer starts a match. A whole-album or import-batch match still runs at import and from the album or event People tab.
- Adding a version no longer refuses a file whose image is already in the library: a duplicate can be added as another version of the picture.
- The Albums step of an import has a destination for each imported folder: a new album in the library root as before, a new album inside an existing album, or everything added directly to an existing album. Subalbums join the ones that already have the same name. The album picker is also used to add selected pictures to an existing album.
- The back arrow inside a subalbum opens its parent album instead of the Albums page.
- The picture count on an album cover includes the pictures of all its subalbums.
- Moving pictures into an album never replaces a file with the same name: the incoming one is numbered, such as `photo (2).jpg`. Two pictures with the same name can also be moved together, which used to block the move.
- After an import, the pictures already in the library can be listed with the album and file where each one is, and any of them can be imported anyway as a separate copy. They join the open import review. Files that could not be imported are also shown above the review.
- An album that only has subalbums shows the cover of one of them.
- The cover of an album can be any picture from its subalbums, at any depth.
- Pictures whose date was removed no longer appear on the timeline under an old year such as 1230. Only a named event gives its date to an undated picture, also in search, on the map and on Home.
- A number inside a file name is no longer read as a year: `IMG_20261230_0001.jpg` and `IMG_0276.jpg` give no date. A year in a file name must be between 1800 and 2100.
- The profile picture at the bottom left is square with slightly rounded corners.
- Deleting an import deletes all its pictures, and only the albums left with no pictures and no subalbums. Albums that still hold something are kept.
- Import History can show the pictures of each import. They load when the section is opened.
- A Statistics page with the size of the library, pictures by year and month, face tagging, most tagged people, places and largest albums. Its Overview fills the page with ring charts (faces, people per picture, cameras, date precision), pictures per decade, weekday and hour, how complete the library is, and highlights such as the oldest picture and the busiest day.
- Album settings can move an album to the library root or into another album or subalbum, with a picker to browse and search albums. Moving to the root turns Not on timeline on, and moving into an album takes that album's setting.

## 2026-12-29

- The sidebar import progress line sits directly above the profile block at the bottom of the sidebar, instead of floating in the middle of the list.
- The Albums step of an import: pictures are grouped by date, oldest first, with the undated pictures last in filename order. The date and time section is collapsible and starts collapsed behind a green check when the picture dates match the folder range. A small edit button on each date group opens a dialog that sets one date for every picture of that group. The album name, timeline choice, and location sit on one compact row.
- Videos keep the date written by the camera: Motion-JPEG AVI and other videos carrying embedded Exif or a capture date string are imported with that date instead of the file modified time, so album folders and the date check stay right.
- The home banner for pictures not in their expected album folders expands to list the affected files, grouped by home album, with the pictures without an album grouped together.
- A date edit that changes an album's date range now reorganizes the whole album, so every picture follows the renamed folder instead of waiting for the next scan.
- Home no longer reports videos as missing when they are still in the video library. The library check and a rescan look in that folder, and a rescan leaves videos in the index if the folder cannot be read.
- The folder check repairs stale album folders by itself when a date edit changed the album range, instead of listing them again on every launch. Conflicts and missing files stay listed for a decision.
- Settings shows the video library as an ordinary folder path, such as `E:\Videos\Memora`.
- A release build checks GitHub when Memora starts. If a newer version is published, a popup offers Update or Close. Settings shows the installed version and can check, download, and install an update. General settings are grouped into This profile, Opening tabs, Dates and times, and Galleries and lists. A development run does not check.

## 2026-12-28

- An album or event shows its dates as one range under the name, such as `29 → 30 October 2011`. Times appear only when the start and end are the same day. The range is shown when the album takes its dates from its pictures, and a calendar mark means the dates were set on the album. Settings chooses day-first or month-first dates for the whole app.
- Videos can be imported into a separate video library, organized in the same albums as pictures. Tiles show a play icon and the file name, and a thumbnail when ffmpeg is installed. Files that are neither pictures nor videos are listed with their name, date, and size.
- Install instructions for a Windows release build, so Memora can be tried on another computer.
- Untagged faces on Import Faces and on an album or event People tab are grouped by the person with the highest match score. Unselect any that do not match and confirm the batch. Each face can still be tagged by hand or removed.
- Import no longer suggests versions. Versos and versions are linked only by hand, and Possible versions is gone from Home. The date check is on the Albums step: the first picture must fall on the folder start, and every picture must stay inside the folder dates. Wrong dates can hard-set the album start and end, or the files can keep their dates, take one date, or take a date for one day. Times of 00:00:00 are counted, and more than one clears the times by default. Those changes are written into the picture files. Album folders show the start and end dates, and those dates follow the pictures when the album takes its dates from them.

## 2026-12-27

- Tagging, rejecting, and removing a face stay available while a match or scan runs, and a brief database lock is retried. The tagging picker opens with people already tagged nearby, then up to five best matches, and loads the rest only when searching. An open picker stays open if the face list refreshes.
- Import Faces waits until the face scan or match finishes before loading suggestions, and a brief database lock while loading or opening the library is retried.
- A face scan keeps going when one picture fails, retries that picture, and leaves it for the next scan. Logs are written to a file as well as the console.

## 2026-12-26

- Timeline leaves out undated pictures. Settings chooses which tab a Not on timeline album opens on, Gallery by default. When the graph has room, small dark-grey labels mark hours, and 30 or 15 minutes.
- The last hovered timeline picture stays highlighted until another is hovered. Its date and time sit above the red line. Scale lines are thicker and taller for larger units, from decades down to minutes.
- An album or event timeline shows the start and end under the name. When the graph uses hours and crosses midnight, the day is shown at that midnight. A face scan retries when the database is briefly locked, and Import Faces reloads the faces when the scan finishes.
- An album or event People tab can look again for faces on those pictures, and can start a match while unnamed faces remain.

## 2026-12-25

- Timeline shows a graph above the pictures. The graph fits the page and chooses the scale from the span. The line fades a little past the start and end. Albums are green bands with a cover and name, on one row. Pictures fill the space below. Thin blue bars mark each picture, including the start of an incomplete date, and hovering a bar or a picture highlights both in gold, opens the gallery preview, and leaves a red line on the graph. An album timeline runs from the first picture time to the last, and the start and end labels include that time when it is known. Pictures under the timeline are grouped by date, with Undated collapsed first. A person timeline runs from the first picture to the last, and an icon shows the full lifespan. Face boxes are grey when untagged, orange when suggested, cyan when tagged, and gold when highlighted.
- Settings can show times on a 24-hour clock. It is on by default.

- Import Albums shows pictures at a shared height, with their own shape. Settings sets the gap between pictures in grids, 3 pixels by default and down to none. Import Review can set an album cover from square pictures. Choosing an album cover updates the square cover right away.
- Import Albums shows folder and subfolder boxes. Selected pictures can go to a new album, a subalbum, an album that is not on the timeline, or an existing album, or leave the album. A Dates step checks those pictures against the folder date and moves the files once, after that step is confirmed.
- A person’s Gallery tab, and an open album on the People and Albums pages, can group by album and by date. Album grouping starts on. Date grouping starts on and is remembered on the profile. Turning date grouping off lists a person’s albums together, without the year and month headings. Turning album grouping off keeps the same profile header, tabs, and controls.
- Home no longer shows the unnamed-face and suggestion counts.
- Not on timeline albums, on a person profile and on the Albums page, are centered on a slightly darker background.
- Albums are created from selected pictures. Move to album can use an existing album, a new album, or a subalbum. The Create album and Create child album forms are gone.
- On the Albums page, the size slider sits on the same row as search and grouping.
- The Albums page lists only root albums until a search matches a subalbum.
- A person profile shows the person, photo, and tabs as soon as that record is ready. The open tab loads next, then the rest of the profile fills in once.
- The suggested person's photo on a face suggestion stays the same size as the face crop.
- The People tab of an album or event groups sure suggestions by person and leftover untagged faces by resemblance. Tagging while a match is running does not start another match afterward. A match button runs when faces are still untagged.
- On an album or event People tab, matching waits until every suggestion is confirmed or rejected. Tagging leftover untagged faces does not start a match. The match button scans the remaining unnamed faces in that album or event. The Suggested names and Untagged faces headings line up with the collapse arrow and the face count. A person with no picture yet shows the default portrait.

- An album opened from a person profile keeps the tabs, the header, and one row of picture buttons in place. Only the pictures scroll, and the scrollbar starts below those buttons. Going back to the album list returns to the same scroll position. The profile photo returns to the profile, an album cover opens that album, and parent albums appear in the header after further arrows.
- The People page no longer counts suggestions, similar faces, or single faces on its tabs.
- Home shows three possible versions and can reveal the rest. Reject all dismisses those suggestions, on Home and at the top of import Versions. Opening an album from a person profile keeps the profile photo, the album cover, dates, and tagged/album counts visible, and can show every album picture or every picture from one day.
- Album lists and a person's album cards load from stored album counts, dates, tagged pictures, and square cover crops. Profile photos use a stored square crop. Those crops stay in the library data folder and are not added as pictures.
- Faces can be tagged and face boxes can be removed while a face scan or a match is running. Names on a picture show the nickname and family name, with the age under the name in italic. Older children show years, younger children show years and months, and babies show weeks and days. Settings chooses the ages where those formats change (5 years and 1 month by default). The age is grey. Dragging a picture no longer selects those names. Adjust alignment shows only the version on screen. A gallery tile shows an orange A when an alignment point is still missing. A verso does not share zoom with the other side of the picture. The viewer People panel can remove a tag from the profile picture and leave the face unknown.
- Adjust alignment sets two points on the original and two on each other version, then places that version from those points. The original point crops appear next to each version's Set point. A verso is not aligned.
- Names on the enlarged gallery preview follow the alignment of the version being shown.
- Face scanning looks only at originals and checks several pictures at a time. Tagging stays available while a scan or a match is running. Face boxes are stored on the original and placed on other versions through the alignment; a verso shows none. A face crop of a favorite follows that alignment. Opening a picture with a verso shows the favorite on the left and the verso on the right. A verso cannot be the favorite.
- Living people on the family tree show their birth date and age instead of `YYYY - Present`. People who have died still show `YYYY - YYYY` and the age at death. Relationship-to-me labels on the tree stay hidden until Settings turns them on.
- Returning from an album keeps the Albums list at the same scroll position. A calendar mark shows when the dates on an album card come from the album’s own start date.
- A person profile Gallery lists the albums that person is tagged in, with Not on timeline first, then Unorganized, then year and month. Opening an album shows only that person's pictures. The database keeps who is tagged in each album.
- Albums can be marked Not on timeline. The Albums list shows those first, then Undated, then year and month, with albums in each month ordered by start date newest first. Not-on-timeline albums stay off timelines; their pictures still appear there. Their home pictures are stored at the library root under the album name, with subalbums as subfolders.
- Document how to make a release build, where the files go, and how to check size and speed ([docs/RELEASE.md](docs/RELEASE.md)).
- Albums own library folders: nested albums, one home album per picture, album dates/location, and a startup/Settings reorganize prompt (accept or deny).
- Import confirms albums first (dates from folder or file names, optional location), then faces and a per-album review.
- Verso version kind; open original + verso together by default (gallery thumbnails stay on the primary).
- Viewer People panel: fixed face-crop size and a wider panel so suggestion names and actions no longer overlap.
- Changing a picture or album date (and confirming albums on import) moves files into the right year/album folder right away; undated albums sit at the library root; empty folders are removed.
- Accepting the startup/Settings reorganize removes every empty folder under the library, not only the folders files just left.
- Import has Import and History tabs. History can delete a past batch (its pictures and albums); people stay.
- Shared gallery (albums, events, search, people): sort by date or file name, grid or list, group by day with an Undated tray, N for names on hover faces, H for tile resolution/date. Albums with subalbums get a left filter rail (all / subalbum / no subalbum).
- Gallery grids show the favorite version by default (setting; when off, grids keep the original and the viewer still opens the favorite). Album/event covers and other thumbs of that picture use the favorite too. Setting a favorite regenerates the gallery thumbnail from that version.
- Gallery **N** (names on hover previews) is remembered on the profile across galleries, separate from **N** in the image viewer.
- People list: search with clear, group by first letter / saved groups (Favorites, Family from “me”, named groups, Ungrouped) / none; Favorites stay on top for letter and saved-groups modes; hide deceased by default (search still finds them); star on the profile photo pins Favorites (“me” shows a Me badge instead). Defaults in Settings.
- Gallery Select on albums, events, search, and person galleries: select all in a day group, batch set/clear dates (with confirm), batch delete (with confirm).
- Albums list: search with clear (albums and subalbums, parent path on matches), group by year or flat (remembered on the profile; Settings default). Children stay under their parent. Picture count on the cover; start–end dates under the name (picture dates when the album has none).
- Album and event galleries open oldest-first by date/time (forwards through the day); search and other galleries stay newest-first. Sort menu can still flip for that visit.
- Album/event cover: edit icon on the cover opens a square-cropped picker of every picture (replaces Select → Use as cover).
- Import review: step tabs with checks; Versions board links verso/versions from the batch (filename order, optional empty versos, suffix on pick); picker grid/list remembered on the profile.
- Import Versions board: full filename under the main picture; hover enlarge; red bin to unlink a verso/version or dismiss a suggestion; suffix badge (click to edit) on linked versions; thumb size slider uses the saved gallery picture size.
- Import Versions tiles keep each picture’s aspect ratio without cropping; linked verso/version thumbs load the version file (not the original).
- Gallery thumbs use the picture-id file with a cache-bust when the favorite changes (avoids missing per-version thumbs); the viewer opens on the favorite (original + verso side by side only when the favorite is one of those two).
- Gallery tiles show a **V** badge when the picture has a verso; hovering it enlarges the verso.
- Import Versions picker: original on the left; that file in the list highlighted and not selectable, scrolled into view; thumbs keep natural aspect (no crop).
- Viewer: rotate any version 90° left or right (pixels rewritten upright; face boxes follow; version alignments cleared). HEIC cannot be rotated yet.
- Person picker when tagging a face lists people already confirmed in the same album or import batch first.
- Import Versions: “Show all pictures” (off by default) so only near-duplicate suggestions are listed until you turn it on.
- Import Review opens the viewer with the People panel open; all face boxes stay visible while it is open; hovering a crop highlights that box on the photo (no enlarge preview). The People panel is wider and resizable (width remembered on the profile).
- Face suggestion rows: Tag manually is an icon; the name can wrap onto two lines.
- Import Faces step no longer shows “Looking for faces…” above the list (the activity bar already covers that).
- Import Versions “Show all pictures” off only lists leftover pairs that can still be linked (not matches to pictures outside the batch).
- After confirming or tagging a face, matching runs only on unnamed faces in that picture’s album (or import batch), not the whole library.
- Face suggestion rows: size slider for crops (remembered on the profile); confirm/reject/tag sit next to the name; bin stays top-right; row hover uses a lighter background.
- Saving a person (including merging an imported name) rewrites tagged picture files only when the file-facing name changes; notes and other profile fields no longer touch every photo.
- Import Faces groups suggestions by person (largest group first). Crops start selected; unselect a wrong one, then confirm or reject the still-selected faces with the group check and cross. Each crop only has Tag manually and Remove face. Hover still enlarges the picture with the face box.
- Import Faces lists leftover untagged faces after the suggestions, grouped by resemblance, and Continue stays available without tagging everyone. The Recap step is gone; People finishes the import.
- Import Faces: untagged groups show the best match even below the usual threshold, and can still be tagged by hand. Confirm batch shows the check and label. The group under the pointer is highlighted, with a divider between Suggested names and Untagged faces.
- Import review keeps Back on the left and Continue or Done on the bottom right, fixed while the step scrolls. Faces Continue stays disabled until the face scan has finished.
- Import Faces: Suggested names starts open when there are suggestions, otherwise a check marks that nothing needs confirming. Untagged faces stays collapsed while suggestions remain. The bottom bar shows the import steps, and the sidebar Import button reads Continue import while a review is still open.
- Import Faces does not match known faces while suggestions remain. After that, naming leftover untagged faces waits for 25 tags (Settings, 1–999) before matching; a button on Faces starts the match immediately. If the match finds new suggestions, it waits again until those are gone.

## 2026-12-20

- Family tree cards show how many pictures that person is tagged in at the bottom right of their photo.
- The left sidebar shows a small icon before each navigation label.
- When "me" is set and has a face, that face is the Memora profile avatar (header switcher, profile picker, and Settings list); otherwise the letter avatar stays. The sidebar footer shows that person (name with nickname and picture count) or a cue that opens Search people and saves the pick as "me". Settings → This is me uses the same picker (pick / change) and a red bin to clear. Setting groups inside a tab are separated by dividers. The sidebar column is a little wider with tighter side padding.
- The picture viewer shows resolution at the bottom left of the photo (under the version name when comparing) and the date at the bottom right, inside the image. H toggles that overlay; the profile remembers the choice.
- Show on the Family tree page can hide family members' partners, or include a partner's family (their bloodline: parents, siblings, aunts, uncles, nieces, nephews, and further). Partners stay on by default; partner's family stays off. Relatives' partners' families was removed. Settings remembers the generations for that page and those Show defaults. When the centered person has a partner whose family is on the graph, each spouse's bloodline stays on that spouse's side; otherwise each parent's clan stays on that parent's side. Brothers and sisters stay under the couple so descent lines do not cross. Couples sit a fixed distance apart with a join that reaches their profile photos (including when a marriage or PACS mark is shown). Cards on a row are pushed apart so they do not overlap. Generations are assigned through partners and siblings as well as parents and children, so centering on an in-law still stacks the tree. Centering on a cousin still shows spouses of people on that bloodline when partners are on, but does not open those spouses' own families. A person's tree offers the same Show options.
- Adding a relative opens a Search-people-style window to create a person (first and middle names, last name, maiden name, nickname, gender, living/deceased, birth and death). A blue Pick from library button (with a people icon) opens the shared Search people dialog. Gender radios show the same ♂/♀ marks as the tree. Parent/adoptive/step and sibling/half-sibling are radios. Save relation confirms the link. Birth and death use a calendar with typed entry (DD/MM/YYYY) and no future years. Search people has a shorter search field and a New person button with the same icon as on People. Name fields keep spaces while typing and trim only when saving.
- A person's Genealogy tree tab fills the page (3 px under the tabs and under the graph). Family links open in a side panel that shrinks the graph (Partners, Parents, Children, Siblings; red × to close). Top right: Family links, zoom, Settings (gear), Open full tree. The Family tree page uses the same settings gear. Settings → Family tree groups default view and generations for profiles and for the Family tree page.
- Someone already tagged on a picture is not suggested for other faces on that same picture.
- Opening the viewer from a person's gallery, timeline, or shared-pictures list keeps previous/next inside that list instead of switching to the main gallery.
- Suggestion rows have a red Remove face bin beside Tag manually, with a confirmation before the detection is deleted.
- Face crops wait until the thumbnails folder is known, so empty paths are not requested.
- Siblings on the family tree are ordered by birth date, oldest first by default. Settings can switch to youngest first. Couples and sibling groups stay together, and long descent lines are split, so branches from two families do not cross through each other.
- Saving a person still updates their tagged pictures when a face box sits partly outside the image.
- Delete actions, such as Delete album, use a red button. Deleting an album or an event without its pictures is only outlined in red.
- Linking versions sets a file suffix on each picture that is not the original. The original keeps its file name. Names already stored in imported pictures can be added or merged, and a differing given name, family name, or display name is chosen one field at a time. The first letter of a given name and a family name can be capitalized, and that box starts checked. A detected face inside an imported box is the one that is kept.
- Suggestion rows line up the check, the cross, and Tag manually, with a gap before Tag manually. The suggested person's photo is the same size as the face beside it. A face with no suggestion is called Unknown.
- A person tagged on several versions of one picture counts once.
- Hovering a photo in the row under the map highlights its pin.
- Settings chooses which tab a person's profile opens on.
- Tag manually, and clicking a face in the viewer, open the person search used to recenter the family tree. Choosing someone tags that face. That search has a back arrow and a red close button, and either one closes it.
- Hovering a picture of someone on an album or event People tab marks that person's face.

## 2026-12-18

- The generations control can load the whole connected family, including cousins' children and further. A person with no picture is shown as a portrait, one for a woman, one for a man, and one when the gender is unknown. The tree wheel zooms toward the cursor, and Settings can switch that back to zooming from the center.
- The Family tree page chooses hourglass, full family, ancestors, or descendants from one menu. Full family is the default, and Settings can change which view opens. Full family opens fitted so the whole tree is visible, with a blue border on your picture.
- Centered on replaces Show. Hovering it explains that it chooses who the tree is built around. Clicking it searches by given name, family name, or nickname, and each match is a picture with the name underneath.
- How two people are related opens from a button at the top, in a panel on the right of the tree. The two people are chosen with the same picture search as Centered on.
- Age on the tree uses the month and day when the birth and death dates have them. Zoom is + and − at the top right. Every view opens fitted to the window, and a blue border marks the person the tree is built around. The sibling line sits further above the photos, and a couple's own line sits below their names.
- Dialogs, the face name card, and suggestion lists follow the dark theme.
- Deleting an album or an event can remove only that album or event, or also delete its pictures from the library. Pictures kept from an event go back to the folder for their own date.
- A person's genealogy tree opens fitted to the window, with the view and the number of generations on the graph. Settings remembers how far that tree reaches.
- Settings are grouped into General, Library, People, Family tree, and Keywords.
- A profile can be deleted only from Settings while that profile is open. Face settings show the accepted range and can be reset to the default. Hovering a setting that is not obvious explains what it does.

- The hourglass tree and a person's tree include aunts, uncles, first cousins, nieces and nephews, and stop before their children. Each family is spaced so its child lines stay clear of the next family. A couple can be a marriage, a PACS, or have no official union; a marriage or a PACS shows an icon and the year on the bar between them.
- Leaving a person's page with unsaved edits asks whether to save them, or to leave without saving.
- A suggested profile photo opens larger as the same crop. Genealogy lines meet on a bar under a couple, and children hang from one rail. Hide and show are icons. Living people are shown as `YYYY - Present`, with their age, or the age at death.
- An album or event opens on the Gallery tab. Settings can change that to Timeline, Map, or People. Hovering a picture there shows it larger, without face boxes, and with names when Names is on. Clicking a person's photo or tag count shows their pictures in that album or event; the name still opens their profile.
- Single faces use the same confirm row as Suggestions. Hovering the suggested profile photo shows that photo larger. Album and event faces that are not tagged yet use the same row. The New person button uses the accent colour.
- Clicking a photo in a genealogy tree selects that person, the same as the Show list, and centers them. On a profile, a person's photo or the number of shared pictures shows the pictures of both of them.
- Suggestions stay in a left-hand row: the name opens the profile, then a check, a red cross, and Tag manually.
- Gallery pictures keep a fixed height and their own width, instead of a square crop. Hovering a picture on a profile shows it larger, with the face marked.
- Genealogy trees have no boxes around people. A mark shows gender. Clicking a photo centers the tree on that person, and dragging no longer highlights the names. Adding a relative uses given and family name fields, with people from the family offered first.
- On an album or event, each person shows how many times they are tagged there.
- Tab lines run to the right edge of the page. On People, a tab that needs attention shows the count before the orange dot. Similar faces only counts real groups. Single unnamed faces have their own tab. Hovering a face there shows the whole picture with that face marked. New person is a plus-and-person button on the right of the People tab.
- The Events screen lists named events only. A folder that is only a date stays in the gallery timeline.
- The People tab of an album or event shows square photos with the name underneath, and faces that are not tagged yet can be named there.
- Section switchers are drawn as tabs. On the People page, a small gap separates the tabs from the cards, and an orange dot on a tab replaces the attention banner.
- Suggestions for a person, an album, or an imported folder include a small photo or cover.
- After a copy, confirm an album, an event, or both from each imported folder. A date in the folder name is the suggested date. Each subfolder can become an album linked to the main event.
- Import walks through separate pages: the copy, version links when any were found, albums and events, suggested names, tagging by hand, then a short recap.
- Version suggestions show each picture large and uncropped, with its pixel size. You choose which file stays the original and can name the other, for example "HD".
- Opening People → Suggestions matches faces already found to people you have tagged. The activity bar shows the progress, and the list updates when it finishes.
- Events screen: every event, newest first, grouped by year.
- Events and albums open on the same page: a cover and a short description, then Gallery, Timeline, Map and People. The cover is the latest picture until you choose another. Select pictures to move them, add them to an album, remove them, or delete them. Choosing Events, Albums or People in the sidebar returns to that list.
- A suggested face name is shown in orange followed by a question mark, on the picture and in the People panel. That panel also lists faces that are not tagged yet, and names can be set there. People who are already tagged are shown as a square photo with the name underneath. Detection sensitivity opens from a settings icon next to Find faces again, at the top of the panel. Clicking the picture closes the name card. Tagging someone matches other unnamed faces in the background.
- A profile's genealogy tree has its own tab. The tree fills that page, family links sit to its right, and places lived stay on Information. Undated events are listed first. An open event or album shows a square cover and how many pictures it holds. Hovering a person in the viewer's People panel highlights their face. Untagged faces are listed under their own heading.
- Album, event and people lists are square previews with the name underneath. A slider on each page changes the size and is remembered; people keep a separate size. Gallery and Timeline share another remembered size. A back arrow replaces the "all events" and "all albums" buttons. A person's pictures are shown whole, and only the face crops appear when choosing a profile photo.
- Import is the first item in the sidebar, in the accent colour, with a gap before Home.
- Family tree: the graph fills the page, profile pictures sit on the nodes, one + menu adds a relative, and years show as `YYYY` or `YYYY - YYYY`.

## Already built

- Genealogy: family tree, "this is me", relationships, and how the people in a picture are related to you.
- Search, albums, groups, timeline, and the home screen.
- Map of where pictures were taken, with place search and an event location.
- Face recognition on this computer, with names stored in the picture files.
- Full-screen viewer, picture versions, and near-duplicate suggestions.
- Picture and event metadata written into the files, and a rescan of the library folder.
- Library and import: copy into dated folders, thumbnails, and a gallery.
- Foundations: Tauri and React app, profiles, library lock, translations, and CI.
