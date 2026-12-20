# Changelog

What has shipped in Memora. The [roadmap](docs/ROADMAP.md) is what is still to do, including ideas for later.

Write new entries under Unreleased while the change is only on your machine. The commit that pushes them moves those entries under that day's date (`YYYY-MM-DD`) and leaves Unreleased empty.

## Unreleased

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
