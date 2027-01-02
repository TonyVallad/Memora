app-name = Memora

update-available = Memora { $version } is available.
update-update = Update
update-close = Close
update-downloading = Downloading Memora { $version }…
update-downloading-progress = Downloading Memora { $version } ({ $percent }%)…
update-installing = Installing Memora { $version }…
update-failed = Memora could not install the update. You can keep using this version.
error-update-check = Memora could not check for updates.
error-update-download = Memora could not download the update.
error-update-install = Memora could not install the update. You can keep using this version.
error-update-not-ready = Check for an update and download it before installing.
error-update-release-only = Updates can be installed from a release build.

## Navigation

nav-home = Home
nav-gallery = Gallery
nav-events = Events
nav-albums = Albums
nav-map = Map
nav-people = People
nav-tree = Family Tree
nav-statistics = Statistics
nav-import = Import
nav-import-continue = Continue import
nav-settings = Settings
section-not-available = This section is not available yet.

## Library setup

library-setup-title = Welcome to Memora
library-setup-intro = Choose a folder for your picture library. Memora copies imported pictures into it and keeps them organized.
library-setup-choose = Choose library folder
library-missing-title = Library folder not found
library-missing-body = The library folder { $path } could not be found. If it is on an external drive, connect it and try again, or choose another folder.
library-locked-title = Library already open
library-locked-body = This library is already open by { $user } on { $machine }. Close Memora there, then try again.
library-locked-body-unknown = This library is already open in another Memora window. Close it, then try again.
library-failed-title = Could not open the library
library-failed-body = The library at { $path } could not be opened.
retry = Try again
choose-another-folder = Choose another folder
cancel = Cancel
save = Save
loading = Loading…

## Profiles

profile-picker-title = Who's using Memora?
profile-first-title = Create your profile
profile-first-intro = Each person using Memora on this computer can have their own profile, with their own language, theme and family tree point of view.
profile-name-label = Name
profile-create = Create profile
profile-add = Add profile
profile-switch = Switch profile
sidebar-me-set = Set who you are
sidebar-me-set-hint = Pick yourself from the people list.

## Settings

settings-personal = Personal settings
settings-personal-hint = These settings only apply to your profile.
settings-group-profile = This profile
settings-group-tabs = Opening tabs
settings-group-dates = Dates and times
settings-group-galleries = Galleries and lists
settings-group-updates = Updates
settings-updates-version = Installed version
settings-updates-check = Check for updates
settings-updates-checking = Checking for updates…
settings-updates-current = This version is up to date.
settings-updates-available = Memora { $version } is available.
settings-updates-downloaded = Memora { $version } is downloaded.
settings-updates-download = Download
settings-updates-install = Install
settings-updates-release-only = Updates are checked in a release build.
settings-language = Language
settings-language-system = System language
settings-viewer-verso = Open the verso beside the picture
settings-viewer-verso-tip = When a picture has a verso (back of a photo), open the favorite on the left and the verso on the right. Gallery thumbnails still show the favorite.
settings-gallery-group = Group gallery pictures by date
settings-gallery-group-tip = Show day headings in album, event, search, and person galleries.
settings-gallery-undated = Start with Undated collapsed
settings-gallery-undated-tip = Undated pictures stay in a group at the top of the gallery. When this is on, that group starts closed.
settings-gallery-favorite = Show favorite version in the gallery
settings-gallery-favorite-tip = When a picture has several versions, gallery grids show the favorite (primary). Turn off to keep showing the original in grids; the viewer still opens on the favorite.
settings-clock-24h = Use 24-hour time
settings-clock-24h-tip = Show times on a 24-hour clock. Turn off for a 12-hour clock.
settings-date-order = Date format
settings-date-order-tip = Day first writes 29 October 2011. Month first writes October 29, 2011.
settings-date-order-day = Day first
settings-date-order-month = Month first
settings-picture-gap = Gap between pictures
settings-picture-gap-tip = Space between pictures in grids, in pixels. Zero puts them edge to edge.
settings-people-list-group = People list grouping
settings-people-list-group-tip = How the People tab groups the list by default. You can still change it on the People page.
settings-people-list-letter = First letter
settings-people-list-groups = Saved groups
settings-people-list-none = No grouping
settings-people-show-deceased = Show deceased people in the People list
settings-people-show-deceased-tip = When off, people with a death date or place are hidden until you search or turn this on. Searching always includes everyone.
settings-albums-list-group = Albums list grouping
settings-albums-list-group-tip = How the Albums tab groups the list by default. You can still change it on the Albums page.
settings-albums-list-year = By year and month
settings-albums-list-none = No grouping
gallery-layout-grid = Grid view
gallery-group-albums = Group by album
gallery-group-dates = Group by date
gallery-layout-list = List view
gallery-sort = Sort pictures
gallery-sort-date-newest = Date, newest first
gallery-sort-date-oldest = Date, oldest first
gallery-sort-name-az = File name, A to Z
gallery-sort-name-za = File name, Z to A
gallery-undated = Undated
gallery-has-verso = Has a verso
gallery-needs-alignment = Needs alignment
gallery-all-pictures = All pictures
gallery-no-subalbum = Pictures without a subalbum
gallery-subalbums-collapse = Hide subalbums
gallery-subalbums-expand = Show subalbums
settings-reorganize = Library folders
settings-reorganize-hint = Compare each picture's folder with the album layout Memora expects. Accepting moves files inside the library only.
settings-reorganize-scan = Check folder layout
settings-reorganize-apply = Apply { $count ->
    [one] 1 move
   *[other] { $count } moves
}
settings-reorganize-deny = Not now
settings-reorganize-summary = { $count ->
    [one] 1 file would move
   *[other] { $count } files would move
}
settings-reorganize-more = …and { $count } more
settings-theme = Theme
settings-tree-zoom = Tree zoom
settings-tree-zoom-cursor = Toward the cursor
settings-tree-zoom-center = From the center
settings-tree-in-profiles = In profiles
settings-tree-page = Family tree page
settings-tree-general = General
settings-tree-default-view = Default view
settings-tree-default-generations = Default generations
settings-tree-depth-hint = How far the genealogy tree on a person's page reaches. Everyone follows the family as far as it is connected.
settings-family-tree-depth-hint = How far the Family tree page reaches when it opens. Everyone follows the family as far as it is connected.
settings-tree-show-partners = Show family members' partners by default
settings-tree-show-partner = Show partner's family by default
settings-tree-show-kinship = Show relationship to me on the tree
settings-tree-show-kinship-tip = Labels such as "Your first cousin" under each person on the family tree.
settings-sibling-order = Sibling order
settings-sibling-oldest = Oldest first
settings-sibling-youngest = Youngest first
settings-tab-general = General
settings-tab-library = Library
settings-tab-people = People
settings-tab-tree = Family tree
settings-tab-keywords = Keywords
settings-theme-dark = Dark
settings-theme-light = Light
settings-open-tab = When an album or event opens
settings-off-timeline-tab = When a Not on timeline album opens
settings-profile-tab = When a profile opens
settings-profile-name = Profile name
settings-save = Save
settings-profiles = User profiles
settings-profiles-hint = All profiles share the same pictures, people and family tree.
settings-profile-current = current
settings-profile-delete = Delete
settings-profile-delete-confirm = Delete "{ $name }"? Only its personal settings are removed. Pictures and other library data are kept.
settings-profile-delete-yes = Delete profile
settings-library = Library
settings-library-folder = Library folder
settings-library-change = Choose another library folder
settings-video-library = Video library folder
settings-video-library-none = Not chosen yet
settings-video-library-hint = Videos are copied here, in the same year and album folders as the pictures. The folder must sit outside the picture library.
settings-video-library-choose = Choose video library folder
library-not-empty-title = This folder isn't empty
library-not-empty-body = Memora works best with an empty folder. The files already in it won't be part of your library. To add them, import them instead.
library-not-empty-continue = Use this folder anyway

## Pictures

picture-count = { $count ->
    [one] 1 picture
   *[other] { $count } pictures
}
thumbnail-unavailable = No preview
date-undated = Undated
date-decade = { $decade }s
home-empty = Your library is empty. Import pictures to get started.
home-recent-title = Recently imported
gallery-empty = No pictures yet.

## Import

import-tab-import = Import
import-tab-history = History
import-history-hint = Past imports stay here so you can undo one. People you added are kept; picture tags on deleted files go away with those files.
import-history-empty = No finished imports yet.
import-history-pictures = { $count ->
    [one] 1 picture
   *[other] { $count } pictures
}
import-history-in-albums = { $count ->
    [one] 1 in an album
   *[other] { $count } in albums
}
import-history-loose = { $count ->
    [one] 1 not in an album
   *[other] { $count } not in albums
}
import-history-albums = Albums: { $names }
import-history-active = Still open for review
import-history-show = Show pictures
import-history-hide = Hide pictures
import-history-no-pictures = No picture of this import is left in the library.
import-history-open-picture = Open picture
import-history-delete = Delete this import
import-history-delete-title = Delete this import?
import-history-delete-body = This deletes { $pictures ->
    [one] 1 picture
   *[other] { $pictures } pictures
} from the library. Albums left with no pictures and no subalbums are deleted too, even if they existed before this import. People stay in the library.
import-history-delete-confirm = Delete import
import-intro = Memora copies the pictures into your library folder and organizes them by date and album. Your original files are not changed.
import-folder = Import folders…
import-files = Import files…
import-file-filter = Pictures and videos
import-drop-hint = You can also drag pictures, videos, or folders onto the window.
import-drop-overlay = Drop to import
import-scanning = Looking for pictures…
import-progress = { $processed } of { $total } files
import-running-indicator = Importing… { $processed }/{ $total }
import-cancel = Cancel import
import-done-title = Import finished
import-cancelled-title = Import cancelled
import-dismiss = OK
import-stat-imported = { $count ->
    [one] 1 picture imported
   *[other] { $count } pictures imported
}
import-stat-duplicates = { $count ->
    [one] 1 picture already in the library
   *[other] { $count } pictures already in the library
}
import-duplicates-show = Show them
import-duplicates-title = Already in the library
import-duplicates-hint = These files were left out because the library already has the same image. Choose any you want to import as a separate copy.
import-duplicates-all = Select all
import-duplicates-album = Album: { $album }
import-duplicates-file = File in the library: { $path }
import-duplicates-import = Import anyway ({ $count })
import-stat-skipped = { $count ->
    [one] 1 file ignored (not a picture or a video)
   *[other] { $count } files ignored (not pictures or videos)
}
import-skipped-title = These files were not imported:
import-skipped-no-date = No date
import-choose-video-library = Choose video library folder
import-stat-failed = { $count ->
    [one] 1 file could not be imported
   *[other] { $count } files could not be imported
}
import-failure-unreadable = Could not be read
import-failure-unsupportedFormat = Not a supported picture format
import-failure-copyFailed = Could not be copied to the library
import-failure-copyMismatch = The copy didn't match the original
import-failure-database = Could not be saved in the library
import-organize = Albums
import-phases = Import steps
import-phase-versions = Versions
import-phase-organize = Albums
import-phase-dates = Dates
import-phase-suggest = Faces
import-phase-tag = Review
import-phase-people = People
import-phase-recap = Recap
import-versions-title = Versions and versos
import-versions-body = Link a verso or other versions from this import. Empty versos are fine — continue when you are ready.
import-versions-show-all = Show all pictures
import-versions-none-suggested = Turn on Show all pictures to link a verso or a version by hand.
import-versions-empty = No pictures left in this import to link.
import-versions-add-verso = Link a verso
import-versions-add-version = Add a version
import-versions-pick-verso = Choose a verso
import-versions-pick-version = Choose a version
import-versions-picker-empty = No pictures left to link.
import-versions-picker-original = Original
import-versions-picker-current = Current picture
import-versions-suffix = File suffix
import-versions-suffix-hint = Optional custom name (e.g. HD)
import-versions-suffix-edit = Edit file suffix
import-versions-suffix-save = Save suffix
import-versions-suffix-clear = Leave empty to use the version type name.
import-versions-link = Link
import-versions-recommend = Suggested match
import-versions-dismiss-suggest = Dismiss suggestion
import-versions-unlink = Unlink version
import-versions-unlink-yes = Unlink
import-versions-unlink-body = Unlink the { $kind } version so it becomes its own picture again?
import-role-root = Folder you imported
import-role-sub = Subfolder
import-as-album = Album
import-as-event = Event (optional)
import-name = Name
import-date-year = Year
import-date-month = Month
import-date-day = Day
import-date-suggested = Suggested date: { $date }
import-album-date-mode = Album dates
import-album-date-manual = Set start date
import-album-date-from-pictures = From first and last picture
import-album-date-unknown = Unknown
import-album-start-year = Start year
import-album-start-month = Start month
import-album-start-day = Start day
import-album-review = Album { $index } of { $total }: { $name }
import-album-prev = Previous album
import-album-next = Next album
import-album-untitled = Album
import-target-new = Create new
import-target-existing = Add to an existing one
import-album-target = Album
import-event-target = Event
import-link-event = Link this album to the main event
import-link-waiting = Create the main folder's event first to link this album to it.
import-validate = Create
import-skip = Skip
import-loose = Not in an album
import-loose-empty = Every picture from this import is in an album.
import-continue = Continue
import-album-new = New album
import-album-existing = Add to an existing album
import-album-remove = Remove from album
import-album-adding = Adding pictures to this album
import-album-parent = Parent album
import-album-no-parent = No parent
import-album-move = Move
import-album-location-set = A location is set for this album.
import-album-add-here = Add to { $name }
import-album-choose = Open an album to choose it
import-destination = Destination
import-destination-change = Choose where this album goes
import-destination-root = New album in the library root
import-destination-inside = New album inside { $name }
import-destination-merged = Everything is added to { $name }
import-destination-create-root = Create “{ $album }” in the library root
import-destination-create = Create “{ $album }” inside { $name }
import-destination-add = Add everything to { $name }
import-destination-hint = Open an album to put the import inside it.
import-destination-joined = These pictures are added to the subalbum that already has this name. Change the name to keep a separate album.
import-dates = Dates
import-dates-match = Picture dates match the folder range.
import-dates-differ = Picture dates differ from the folder range.
import-dates-folder = Folder: { $date }
import-dates-pictures = Pictures: { $date }
import-dates-existing = Pictures are added to this album. Its dates stay as they are.
import-dates-start = Start
import-dates-end = End
import-dates-start-time = Start time
import-dates-end-time = End time
import-dates-midnight = Pictures timed 00:00:00: { $count }
import-dates-clear-times = Remove the time from every picture in this album
import-dates-files = Picture dates
import-dates-files-keep = Keep the dates in the files
import-dates-files-force = Set one date on every picture
import-dates-files-date = Date for every picture
import-dates-day = { $date } ({ $count })
import-dates-group-edit = Change the date of every picture in this group
import-dates-group-title = One date for this group
import-dates-group-date = Date
import-album-date-force = Set start and end
import-back = Back
back = Back
unsaved-title = Save changes?
unsaved-body = This page has changes that are not saved yet.
unsaved-save = Save
unsaved-discard = Leave without saving
size-preview = Preview size
size-pictures = Picture size
size-faces = Face size
import-tag = Suggested names
import-people = People in these files
import-people-hint = These names were already in the pictures. Add each one, or join them to someone you already have. Where a name differs, choose which value to keep.
import-people-count = { $count ->
    [one] In { $count } picture
   *[other] In { $count } pictures
}
import-people-order = Name order
import-people-person = Person
import-people-new = Add as a new person
import-people-given = Given name
import-people-family = Family name
import-people-display = Display name
import-people-keep = Keep “{ $value }”
import-people-from-file = From the file: “{ $value }”
import-people-blank = Empty
import-people-save = Save this person
import-people-skip = Skip
import-people-capitalize = Capitalize the first letter
import-tag-title = Tag the people in these pictures
import-tag-hint = Suggestions are grouped by person. Unselect a face that is wrong, then confirm or reject the ones still selected. Anyone missed can be tagged on the next page.
import-tag-confirm-batch = Confirm batch
import-tag-select = Include this face
import-tag-unselect = Leave this face out
import-tag-group-count = { $count ->
    [one] 1 suggestion
   *[other] { $count } suggestions
}
import-tag-manual = Tag someone yourself
import-tag-manual-hint = Open a picture and tag the people in it.
import-tag-back = Back to albums and events
import-tag-done = Done
import-tag-empty = No suggested names yet.
import-tag-none = Nothing to confirm
import-tag-match = Match known faces
import-section-expand = Show this section
import-section-collapse = Hide this section
import-untagged = Untagged faces
import-untagged-hint = Faces are grouped by the closest person. Unselect any that do not match, confirm the batch, or tag or remove one face.
import-recap-title = Recap
import-recap-pictures = { $count ->
    [one] 1 picture in this import
   *[other] { $count } pictures in this import
}
import-recap-open = { $count ->
    [one] 1 folder still to confirm
   *[other] { $count } folders still to confirm
}
import-recap-loose = { $count ->
    [one] 1 picture not in an album or event
   *[other] { $count } pictures not in an album or event
}
import-recap-confirmed = { $count ->
    [one] 1 face tagged
   *[other] { $count } faces tagged
}
import-recap-suggested = { $count ->
    [one] 1 name still suggested
   *[other] { $count } names still suggested
}
event-empty = No named events yet.
event-back = All events

## Errors

error-invalid-profile-name = Enter a name between 1 and { $max } characters.
error-profile-name-taken = A profile with this name already exists.
error-database-too-new = This library was created by a newer version of Memora. Update Memora to open it.
error-generic = Something went wrong. Please try again.
error-import-running = An import is already in progress. Wait for it to finish or cancel it.
error-import-source-inside-library = These pictures are already inside the library folder. Choose pictures from somewhere else.
error-rescan-running = The library folder is being checked. Wait for it to finish or cancel it.
error-not-found = This item no longer exists. The view will refresh.
error-event-folder-taken = Another event already uses the folder { $folder }. Choose a different name or date.
error-invalid-date = This date doesn't exist.

## Picture details and editing

details-title = Details
details-close = Close
details-edit = Edit
details-date = Date
details-time = Time
details-description = Description
details-keywords = Keywords
details-keywords-hint = Separate keywords with commas
details-place = Place
details-place-location = Location (street, building…)
details-place-city = City
details-place-region = Region
details-place-country = Country
details-gps = GPS position
details-latitude = Latitude
details-longitude = Longitude
details-camera = Camera
details-files = Files
details-not-set = Not set
date-precision = Date precision
date-precision-day = Exact day
date-precision-month = Month
date-precision-year = Year
date-precision-decade = Decade
date-precision-unknown = Unknown
date-month = Month
date-year = Year
edit-error-invalidDate = Enter a complete date, or choose "Unknown".
edit-error-invalidGps = Enter a latitude between -90 and 90 and a longitude between -180 and 180, or leave both empty.
event-edit = Edit
event-edit-title = Edit event
event-edit-tab-event = Event
event-edit-tab-pictures = All pictures
event-edit-label = Name
event-edit-hint = Pictures dated like the event follow its new date. The event folder is renamed to match.
event-location = Location
event-location-current = Current location
event-location-clear = Remove location
event-location-hint = Saved on the event only. Pictures that already have a location keep it. Pictures with none are shown here, and this place is not written into their files.
bulk-apply = Change on every picture
bulk-edit-hint = { $count ->
    [one] Ticked fields are changed on the picture of this event. An empty value clears the field.
   *[other] Ticked fields are changed on all { $count } pictures of this event. An empty value clears the field.
}
bulk-keywords-add = Add keywords
bulk-keywords-remove = Remove keywords
bulk-edit-result = { $edited } edited, { $unchanged } unchanged, { $failed } failed.
bulk-edit-save = { $count ->
    [one] Apply to 1 picture
   *[other] Apply to { $count } pictures
}

## Metadata settings and rescan

settings-metadata = Picture information
settings-metadata-writing = Where your edits are saved
settings-metadata-writing-inFile = In the picture files (recommended)
settings-metadata-writing-sidecarOnly = In .xmp files next to the pictures
settings-metadata-writing-databaseOnly = Only in Memora
settings-metadata-writing-inFile-hint = Dates, places, descriptions and keywords travel with your pictures and other software can read them. The image itself is never changed.
settings-metadata-writing-sidecarOnly-hint = Picture files are never touched. Keep the .xmp files with the pictures when copying them.
settings-metadata-writing-databaseOnly-hint = Edits are only kept in Memora's database and are lost if it is rebuilt from the files.
settings-rescan = Check library folder
settings-rescan-hint = Updates Memora after pictures in the library folder were added, moved, edited or deleted with other software.
rescan-scanning = Listing files…
rescan-cancelled = Check cancelled.
rescan-result = Library checked: { $updated } updated, { $moved } moved, { $added } added, { $removed } removed.
rescan-failed = { $count ->
    [one] 1 file could not be read.
   *[other] { $count } files could not be read.
}
home-changes = Pictures or videos were changed outside Memora ({ $changed } changed, { $added } new, { $missing } missing).
home-changes-rescan = Update now
home-reorganize = { $count ->
    [one] 1 picture is not in the expected album folder.
   *[other] { $count } pictures are not in the expected album folders.
}
home-reorganize-apply = Reorganize
home-reorganize-deny = Keep as is
home-reorganize-show = Show files
home-reorganize-hide = Hide files
home-reorganize-no-album = No album

## Viewer and versions

viewer-title = Picture
viewer-back = Back
viewer-previous = Previous
viewer-next = Next
viewer-names = Names
viewer-compare = Compare
viewer-mode-side = Side by side
viewer-mode-slider = Slider
viewer-mode-fade = Fade
viewer-mode-toggle = Toggle
viewer-zoom-linked = Zoom linked
viewer-zoom-independent = Zoom independent
viewer-magnifier = Magnifier
viewer-rotate-cw = Rotate right
viewer-rotate-ccw = Rotate left
viewer-details = Details
viewer-people = People
viewer-people-resize = Resize people panel
viewer-align = Align versions
viewer-align-adjust = Adjust alignment
viewer-align-points = Alignment points
viewer-align-point = Point { $n }
viewer-align-set-point = Set point
viewer-align-edit-point = Edit
viewer-align-original-point = On the original
viewer-align-verso = A verso is not aligned.
viewer-align-pick = Click the picture to set this point. Drag to move, and use the wheel to zoom.
viewer-people-empty = No one is tagged in this picture yet.
viewer-people-rescan = Find faces again
viewer-people-detect = Detection sensitivity
viewer-people-detect-hint = A lower number finds more faces, including ones that might not be faces.
viewer-people-tag = Tag
viewer-keys = Arrow keys change picture. F toggles. N names. H date and resolution. + and − zoom. 0 fits. M magnifier. C cycles comparison. Escape closes.
version-add = Add version
version-kind-original = Original
version-kind-restored = Restored
version-kind-colorized = Colorized
version-kind-upscaled = Upscaled
version-kind-cropped = Cropped
version-kind-edited = Edited
version-kind-verso = Verso
version-kind-other = Other
version-primary = Shown in the gallery
version-make-primary = Show in gallery
version-remove = Remove
version-remove-yes = Remove this version
version-remove-body = Remove the { $kind } version from the library? The original stays, and the file it was imported from is not deleted.
version-add-title = Add a version
version-add-kind = Kind
version-add-tool = Tool
version-add-notes = Notes
version-add-primary = Show this version in the gallery
version-add-save = Add version
near-title = Possible versions
near-body = These newly imported pictures look like pictures already in the library. Choose which one stays the original. The other can be given a file suffix, then linked as a version or kept separate.
near-distance = Difference { $distance }
near-size = { $width } × { $height }
near-size-unknown = Size unknown
near-original = Original
near-name = File suffix
near-name-placeholder = HD
near-link = Link as version
near-dismiss = Keep separate
near-reject-all = Reject all
near-reject-all-title = Reject all suggestions?
near-reject-all-body = These pictures stay separate. You can still link versions later.
near-show-all = Show all ({ $count })
near-show-fewer = Show fewer
error-cannot-remove-original = The original version stays in the library.
error-picture-has-several-versions = This picture already has several versions, so it can't be linked as one version of another picture.
error-invalid-version-kind = Choose a version kind other than original.
error-unsupported-picture = This file isn't a supported picture.
error-face-scan-running = Memora is still looking for faces.
error-person-not-found = That person is no longer in the library.
error-face-not-found = That face is no longer in the picture.
error-invalid-person-name = Enter a name of at most 80 characters.
error-invalid-face-box = Draw the box inside the picture.
error-version-not-aligned = Align this version with the original before drawing a face on it.
error-invalid-alignment-point = Place the alignment point inside the picture.
error-alignment-points-too-close = Choose two alignment points that are farther apart.
error-verso-not-aligned = A verso is not aligned with the original.
people-empty = No one is in the library yet. Named faces show up here.
people-review = Suggestions
people-review-empty = No suggestions to check.
people-clusters = Similar faces
people-clusters-empty = No group of similar unnamed faces.
people-alone = Single faces
people-alone-empty = No single unnamed face.
people-pictures = { $count ->
    [one] { $count } picture
   *[other] { $count } pictures
}
people-album-share = { $tagged } / { $total }
people-album-all = Show every picture in this album
people-day-all = Show every picture from this day
people-album-profile = Back to the profile
people-album-open = Open album { $name }
people-new = New person
people-search = Search people
people-search-clear = Clear search
people-search-empty = No one matches that search.
people-show-deceased = Show deceased
people-show-deceased-tip = When off, people with a death date or place stay hidden. Searching always shows them.
people-group-mode = People list grouping
people-group-letter = Group by first letter
people-group-saved = Group by saved groups
people-group-none = No grouping
people-section-favorites = Favorites
people-section-family = Family
people-section-ungrouped = Ungrouped
people-pin = Pin to Favorites
people-unpin = Remove from Favorites
people-me-badge = Me
people-back = All people
people-close = Close
people-tab-gallery = Gallery
people-unorganized = Unorganized
people-albums-empty = No pictures of this person yet.
people-tab-information = Information
people-tab-tree = Genealogy tree
viewer-people-untagged = Not tagged yet
collection-face-count = { $count ->
    [one] 1 face
   *[other] { $count } faces
}
people-tab-people = People
people-together-empty = Not in any pictures with someone else yet.
people-save = Save
people-delete = Delete this person
people-delete-confirm = Delete { $name }? Their faces stay in the pictures, without a name.
people-display-name = Name
people-given = First and middle names
people-family = Last name
people-maiden = Maiden name
people-nicknames = Nicknames, separated by commas
people-nickname = Nickname
people-gender = Gender
people-gender-none = Unknown
people-gender-female = Female
people-gender-male = Male
people-gender-other = Other
people-status = Status
people-status-living = Living
people-status-deceased = Deceased
people-status-unknown = Unknown
people-birth = Birth
people-death = Death
people-date-unknown = Unknown
people-date-type = DD/MM/YYYY
people-date-pick = Open calendar
people-date-done = Done
people-date-label = Date
people-choose-photo = Click a picture to use it as the profile picture.
people-year = Year
people-month = Month
people-day = Day
people-place = Place
people-required = Required
date-use-year = Use year only
date-use-month = Use month only
people-notes = Notes
people-me = This is me
people-me-clear = This is not me
people-crops = Face crops
people-full = Whole pictures
people-profile-face = Use as the profile picture
people-unknown = Unknown
people-confirm = Yes, this person
people-tag-manual = Tag manually
people-reject = Not this person
people-remove = Remove face
people-remove-confirm = Remove this face detection? It will be gone from suggestions and from the picture.
people-clear = Remove name
people-open = Open
people-name-cluster = Name for these faces
people-select-all = Select all
people-selected = { $count } selected
people-add-face = Draw a face
people-add-face-hint = Drag a box around the face.
people-attention-unknown = { $count ->
    [one] { $count } face has no name
   *[other] { $count } faces have no name
}
people-attention-suggested = { $count ->
    [one] { $count } suggestion to check
   *[other] { $count } suggestions to check
}
people-attention-clusters = { $count ->
    [one] { $count } group of similar faces
   *[other] { $count } groups of similar faces
}
people-attention-alone = { $count ->
    [one] { $count } single face with no name
   *[other] { $count } single faces with no name
}
people-attention-open = Review
settings-faces = Faces
settings-faces-threshold = How sure a suggestion must be
settings-faces-threshold-tip = A higher number asks for a closer match before a face is suggested as someone already named.
settings-faces-threshold-range = 0.1–0.95. Default 0.36.
settings-faces-seed = Grouping seed
settings-faces-seed-tip = Changing this number groups unnamed faces differently. The same number always gives the same groups.
settings-faces-seed-range = 1 or higher. Default 1.
settings-faces-margin = Space around a face
settings-faces-margin-hint = 1 stays close to the face. A higher number shows more of the picture around it.
settings-faces-margin-range = 1–3. Default 1.6.
settings-faces-detect = Smallest face score to keep
settings-faces-detect-hint = Lower finds more faces.
settings-faces-detect-range = 0.3–0.95. Default 0.8.
settings-faces-import-match = Tags on Import Faces before matching again
settings-faces-import-match-tip = After suggested names are gone, naming this many leftover faces matches unnamed faces against people already tagged. You can also start that match from the Faces step.
settings-faces-import-match-range = 1–999. Default 25.
settings-faces-age-years = Show the age in years only after
settings-faces-age-years-tip = Older than this many years, a face on a picture shows only the years.
settings-faces-age-years-range = 0–20. Default 5.
settings-faces-age-months = Show years and months after
settings-faces-age-months-tip = Older than this many months, and not yet past the years setting, a face shows years and months. A younger face shows weeks and days.
settings-faces-age-months-range = 0–60. Default 1.
picture-age-years =
    { $years ->
        [one] { $years } year
       *[other] { $years } years
    }
picture-age-months =
    { $months ->
        [one] { $months } month
       *[other] { $months } months
    }
picture-age-weeks =
    { $weeks ->
        [one] { $weeks } week
       *[other] { $weeks } weeks
    }
picture-age-days =
    { $days ->
        [one] { $days } day
       *[other] { $days } days
    }
picture-age-weeks-days = { $weeks }, { $days }
settings-reset = Reset
settings-open-tab-tip = The first tab shown when an album or an event opens.
settings-off-timeline-tab-tip = The first tab shown when an album marked Not on timeline opens.
settings-profile-tab-tip = The first tab shown when a person's profile opens.
settings-tree-zoom-tip = The mouse wheel can zoom toward the pointer, or keep the middle of the tree still.
settings-tree-view-tip = The view the Family tree page opens on.
settings-tree-profile-view-tip = The view a person's genealogy tree tab opens on.
settings-sibling-order-tip = Brothers and sisters on the tree are ordered by birth date.
settings-me-tip = Relationships such as "your father" are calculated from this person.
settings-metadata-writing-tip = Where dates, places, descriptions and keywords are written.
settings-faces-hint = Faces are recognized on this computer. Nothing about them is sent anywhere.
settings-faces-find = Find faces
face-scan-running = Looking for faces ({ $processed } / { $total })
face-match-running = Matching known faces ({ $processed } / { $total })
people-review-matching = Matching faces you have already tagged…
file-write-people = Updating names in pictures ({ $processed } / { $total })
file-write-metadata = Updating pictures ({ $processed } / { $total })
face-scan-cancel = Stop

## Map

map-empty = No pictures have a location yet.
map-strip-resize = Drag to resize the pictures
map-style-map = Map
map-style-satellite = Satellite
map-style-dark = Dark
map-style-grey = Grey
map-filters-show = Show filters
map-filters-hide = Hide filters
map-search = Search for a place
map-search-empty = No matching place.
map-precision = Precision
map-precision-exact = Exact
map-precision-city = City
map-precision-region = Region
map-precision-country = Country
map-year-from = From
map-year-to = To
map-include-undated = Include pictures with no date
map-people = People
map-people-placeholder = Filter by a person
map-keyword = Keyword
map-version = Version
map-version-any = Any version
map-located = { $count ->
    [one] { $count } picture on the map
   *[other] { $count } pictures on the map
}
map-legend-exact = Exact location
map-legend-approximate = City, region or country
map-attribution = © OpenStreetMap
map-attribution-satellite = Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community
map-attribution-dark = Tiles © Esri — Esri, DeLorme, NAVTEQ
map-attribution-grey = Tiles © Esri — Esri, DeLorme, NAVTEQ
error-invalid-location = That point cannot be saved as a location.

nav-search = Search
nav-groups = Groups
view-grid = Grid
view-map = Map
view-timeline = Timeline
search-placeholder = Search people, places, dates, tags…
search-kind-person = Person
search-kind-place = Place
search-kind-decade = Decade
search-kind-year = Year
search-kind-keyword = Tag
search-kind-album = Album
search-kind-version = Version
search-kind-status = Status
search-decade = { $year }s
search-status-untaggedFaces = Untagged faces
search-status-noLocation = No location
search-status-noDate = No date
timeline-year = Year
timeline-month = Month
timeline-clear-range = Clear dates
timeline-undated = Undated ({ $count })
timeline-undated-hint = Drag a picture onto a date to set it.
timeline-person = Person
timeline-album-start = Album start
timeline-album-end = Album end
timeline-event-start = Event start
timeline-event-end = Event end
timeline-born = Born
timeline-died = Died
timeline-today = Today
timeline-range-start = Start
timeline-range-end = End
timeline-bound = { $label } - { $date }
timeline-show-all = Show all pictures
timeline-lifespan = Full lifespan
timeline-lifespan-tip = Show the timeline from birth to death, or to today. Off shows the first picture through the last.
album-name = Album name
album-create = Create album
album-search = Search albums
album-search-clear = Clear search
album-search-empty = No albums match that search.
album-group-mode = Albums list grouping
album-group-year = Group by year and month
album-group-none = No grouping
album-child-name = Child album name
album-child-create = Create child album
album-children = { $count ->
    [one] 1 nested album
   *[other] { $count } nested albums
}
album-date-mode = Album dates
album-dates-from-album = These dates were set on the album.
album-not-on-timeline = Not on timeline
album-not-on-timeline-tip = This album is left off timelines. Its pictures still appear there.
album-place = Located in
album-place-root = Library root
album-place-move = Move this album
album-place-here = Move to { $name }
album-place-current = The album is already here.
album-place-empty = No albums inside this one.
album-place-root-hint = Not on timeline will be turned on.
album-place-album-hint = The album will take the timeline setting of this album.
album-date-start = Start
album-date-end = End
album-empty = No albums yet.
album-rename = Rename
album-delete = Delete album
album-link = Linked event
album-link-none = Not linked
album-link-hint = Linking an album to an event does not add that event's pictures. Include the event below to add all of them.
album-events = Included events
album-remove-picture = Remove from album
album-back = All albums
album-settings = Album settings
event-settings = Event settings
collection-description = Description
collection-select = Select pictures
collection-selected = { $count } selected
gallery-select-group = Select all in this group
gallery-deselect-group = Clear selection in this group
bulk-date-action = Set date…
bulk-date-title = Edit dates
bulk-date-count = { $count ->
    [one] { $count } picture selected
   *[other] { $count } pictures selected
}
bulk-date-set = Set the same date on all
bulk-date-clear = Clear date and time (unknown)
bulk-date-clear-tip = Pictures move to Undated when they have no other date to follow.
bulk-date-time = Time of day
bulk-date-time-keep = Keep each picture's existing time
bulk-date-time-clear = Clear time on all
bulk-date-apply = Continue
bulk-date-confirm-set-title = Confirm date change
bulk-date-confirm-set-body = Set this date on { $count ->
    [one] { $count } picture?
   *[other] { $count } pictures?
}
bulk-date-confirm-set = Set date
bulk-date-confirm-clear-title = Confirm clear dates
bulk-date-confirm-clear-body = Clear the date and time on { $count ->
    [one] { $count } picture?
   *[other] { $count } pictures?
}
bulk-date-confirm-clear = Clear dates
collection-cover = Use as cover
collection-cover-edit = Change cover
collection-cover-pick = Choose a cover
collection-cover-empty = No pictures to choose from.
collection-cover-latest = Use the latest picture
collection-remove-event = Remove from event
collection-delete = Delete from library
collection-move = Move to event
collection-move-choose = Choose an event
collection-add-choose = Choose an album
collection-new-album = New album name
album-move = Move to album
album-move-existing = Move to an existing album
album-move-new = Create a new album
album-move-sub = Create a subalbum
album-move-parent = Parent album
collection-people-empty = No one is tagged in these pictures.
collection-people-rescan = Find faces again
collection-people-rescan-tip = Looks again for faces on the pictures in this album or event. Faces already found are kept.
collection-person-tags = { $count ->
    [one] { $count } time
   *[other] { $count } times
}
album-location = Album location
album-location-hint = Used on the map only for pictures that have no location of their own and whose event has none. The oldest album wins. This is not written into the pictures.
album-membership = Albums
group-hint = A group is a named set of people, such as coworkers or a school class. Family links stay in the family tree.
group-name = Group name
group-note = Note
group-create = Create group
group-delete = Delete group
event-end = End date
event-end-hint = Optional. The event folder stays named after the start date, and picture dates are not changed.
event-people = People
event-groups = Groups
event-assign-hint = An event with no pictures is kept while it is assigned to someone or included in an album.
event-delete = Delete
delete-title = Delete pictures?
delete-album-title = Delete this album?
delete-event-title = Delete this event?
delete-album-only = Delete the album only
delete-album-pictures = Delete the album and its pictures
delete-event-only = Delete the event only
delete-event-pictures = Delete the event and its pictures
delete-album-choice =
    { $count ->
        [one] This album holds { $count } picture.
       *[other] This album holds { $count } pictures.
    }
delete-event-choice =
    { $count ->
        [one] This event holds { $count } picture.
       *[other] This event holds { $count } pictures.
    }
delete-event-keep-note = Pictures that stay are put back in the folder for their own date.
delete-confirm = Delete
delete-pictures = { $count ->
    [one] { $count } picture will be removed from the library, with every version.
   *[other] { $count } pictures will be removed from the library, with every version.
}
delete-other-albums = These pictures also belong to: { $names }. They will leave those albums too.
delete-removed-albums = These albums only contained this and will be removed: { $names }.
picture-delete = Delete picture
keywords-title = Keywords
keywords-hint = Renaming or removing a keyword rewrites the picture files.
keywords-rename = Rename
keywords-remove = Remove
home-missing-date = { $count ->
    [one] { $count } picture without a date
   *[other] { $count } pictures without a date
}
home-missing-location = { $count ->
    [one] { $count } picture without a location
   *[other] { $count } pictures without a location
}
home-untagged = Pictures with unnamed faces
home-featured = Featured people
home-recent-people = Newly tagged people
home-recent-versions = New versions
error-invalid-name = Enter a name of at most 80 characters.
error-album-folder-reserved = That album name is reserved at the library root. Choose another name.
error-import-choice = That import choice is no longer available.

## Genealogy

kin-you = You
kin-label = Your { $person }
kin-with-side = { $side ->
    [paternal] { $label } (paternal side)
    [maternal] { $label } (maternal side)
   *[other] { $label }
}
kin-adoptive = { $label } (adoptive)
kin-partner-of = Partner of { $who }
kin-in-law = Your partner's { $person }
kin-noun-parent = { $adoptive ->
    [yes] { $gender ->
        [female] adoptive mother
        [male] adoptive father
       *[other] adoptive parent
    }
   *[other] { $gender ->
        [female] mother
        [male] father
       *[other] parent
    }
}
kin-noun-child = { $adoptive ->
    [yes] { $gender ->
        [female] adoptive daughter
        [male] adoptive son
       *[other] adoptive child
    }
   *[other] { $gender ->
        [female] daughter
        [male] son
       *[other] child
    }
}
kin-noun-sibling = { $half ->
    [yes] { $gender ->
        [female] half-sister
        [male] half-brother
       *[other] half-sibling
    }
   *[other] { $gender ->
        [female] sister
        [male] brother
       *[other] sibling
    }
}
kin-noun-ancestor = { $greats ->
    [0] { $gender ->
        [female] grandmother
        [male] grandfather
       *[other] grandparent
    }
    [1] { $gender ->
        [female] great-grandmother
        [male] great-grandfather
       *[other] great-grandparent
    }
   *[other] { $gender ->
        [female] { $greats }th great-grandmother
        [male] { $greats }th great-grandfather
       *[other] { $greats }th great-grandparent
    }
}
kin-noun-descendant = { $greats ->
    [0] { $gender ->
        [female] granddaughter
        [male] grandson
       *[other] grandchild
    }
    [1] { $gender ->
        [female] great-granddaughter
        [male] great-grandson
       *[other] great-grandchild
    }
   *[other] { $gender ->
        [female] { $greats }th great-granddaughter
        [male] { $greats }th great-grandson
       *[other] { $greats }th great-grandchild
    }
}
kin-noun-pibling = { $greats ->
    [0] { $gender ->
        [female] aunt
        [male] uncle
       *[other] aunt or uncle
    }
    [1] { $gender ->
        [female] great-aunt
        [male] great-uncle
       *[other] great-aunt or great-uncle
    }
   *[other] { $gender ->
        [female] { $greats }th great-aunt
        [male] { $greats }th great-uncle
       *[other] { $greats }th great-aunt or great-uncle
    }
}
kin-noun-nibling = { $greats ->
    [0] { $gender ->
        [female] niece
        [male] nephew
       *[other] niece or nephew
    }
    [1] { $gender ->
        [female] great-niece
        [male] great-nephew
       *[other] great-niece or great-nephew
    }
   *[other] { $gender ->
        [female] { $greats }th great-niece
        [male] { $greats }th great-nephew
       *[other] { $greats }th great-niece or great-nephew
    }
}
kin-noun-cousin = { $degree ->
    [1] { $removal ->
        [0] first cousin
        [1] first cousin once removed
       *[other] first cousin { $removal } times removed
    }
    [2] { $removal ->
        [0] second cousin
        [1] second cousin once removed
       *[other] second cousin { $removal } times removed
    }
    [3] { $removal ->
        [0] third cousin
        [1] third cousin once removed
       *[other] third cousin { $removal } times removed
    }
   *[other] { $removal ->
        [0] { $degree }th cousin
        [1] { $degree }th cousin once removed
       *[other] { $degree }th cousin { $removal } times removed
    }
}
kin-noun-partner = partner
kin-noun-step-parent = { $gender ->
    [female] stepmother
    [male] stepfather
   *[other] stepparent
}
kin-noun-step-child = { $gender ->
    [female] stepdaughter
    [male] stepson
   *[other] stepchild
}
kin-noun-step-sibling = { $gender ->
    [female] stepsister
    [male] stepbrother
   *[other] stepsibling
}
tree-hourglass = Hourglass
tree-full = Full family
tree-ancestors = Ancestors
tree-descendants = Descendants
tree-generations = Generations
tree-generations-all = Everyone
tree-zoom-in = Zoom in
tree-zoom-out = Zoom out
tree-add-menu = Add a relative
tree-add-parent = Parent
tree-add-father = Father
tree-add-mother = Mother
tree-add-partner = Partner
tree-add-child = Child
tree-add-sibling = Sibling
tree-add-title = Add { $who }
tree-add-for = For { $name }
tree-add-create = Create a new { $who }
tree-add-existing = Pick from library
tree-add-suggested = From this family
tree-add-change = Choose someone else
tree-add-clear-pick = Create a new person instead
tree-center = Center the tree here
tree-add-new = A new person
tree-add-biological = Parent
tree-add-adoptive = Adoptive
tree-add-step = Step
tree-add-full = Sibling
tree-add-half = Half-sibling
tree-add-start = Together from
tree-add-end = Until
tree-union = Union
tree-union-none = No official union
tree-union-marriage = Marriage
tree-union-pacs = PACS
tree-union-year = Year of union
tree-union-save = Save
tree-add-save = Save changes
tree-add-save-relation = Save relation
tree-add-or = or
tree-add-cancel = Cancel
tree-empty = No one is in the tree yet. Add a parent, partner, child or sibling, or name a face in a picture.
tree-pick = Centered on
tree-pick-hint = Choose the person this tree is built around. Search by given name, family name, or nickname.
tree-pick-search = Given name, family name, or nickname
people-search = Search people
picker-tagged-album = Tagged in album
picker-tagged-event = Tagged in event
picker-tagged-import = Tagged in this import
picker-best-matches = Best matches
tree-view-hint = Which relatives to include.
tree-open = Open the full tree
tree-collapse = Hide
tree-expand = Show
tree-present = Present
tree-age =
    { $years ->
        [one] { $years } year
       *[other] { $years } years
    }
tree-export = Export GEDCOM
tree-show = Show
tree-settings = Tree settings
tree-show-partners = Family members' partners
tree-show-partners-hint = Show spouses and partners of people on the tree. Turn off for the bloodline only.
tree-show-partner = Partner's family
tree-show-partner-hint = Include the bloodline of the centered person's partners: parents, siblings, aunts, uncles, nieces, nephews, and further. Off keeps only the centered person's bloodline.
tree-calculator = How are two people related?
tree-calculator-from = First person
tree-calculator-to = Second person
tree-calculator-go = Show the relationship
tree-unrelated = These two people are not linked in the tree.
tree-remove = Remove the family link with { $name }?
tree-role-parent = Parent
tree-role-child = Child
tree-role-partner = Partner
tree-role-sibling = Sibling
tree-role-half-sibling = Half-sibling
tree-role-adoptive-parent = Adoptive parent
tree-role-adoptive-child = Adoptive child
tree-role-step-parent = Step-parent
tree-role-step-child = Stepchild
viewer-who = Who is in this picture?
viewer-who-empty = No one tagged in this picture is in the tree yet.
viewer-relate = Add to the tree
life-birth = Born
life-birth-place = Born in { $place }
life-death = Died
life-death-place = Died in { $place }
life-marriage = With { $name }
life-separation = Separated from { $name }
life-child = { $name } was born
life-move = Moved to { $place }
life-event = Event
people-links = Family links
people-links-partners = Partners
people-links-parents = Parents
people-links-children = Children
people-links-siblings = Siblings
people-residences = Places lived
people-residence-place = Place
people-residence-year = Year
people-residence-add = Add a place
timeline-age = Age { $age }
settings-me = This is me
settings-me-pick = Pick who I am
settings-me-clear = Clear who I am
error-relationship-cycle = That would make someone their own ancestor.
error-relationship-exists = That relationship is already recorded.
error-relationship-invalid = Those people cannot be linked that way.
error-reorganize-blocked = Library folders cannot be updated right now ({ $message }).
error-video-library-missing = Choose a video library folder before importing videos.
error-video-library-overlap = The video library folder cannot be inside the picture library, or the other way around.

## Statistics

statistics-tab-overview = Overview
statistics-tab-dates = Dates
statistics-tab-people = People
statistics-tab-places = Places and albums
statistics-pictures = Pictures
statistics-videos = Videos
statistics-albums = Albums
statistics-events = Events
statistics-people = People
statistics-faces = Faces found
statistics-faces-tagged = Tagged faces
statistics-faces-suggested = Suggested faces
statistics-faces-untagged = Untagged faces
statistics-located = With a location
statistics-not-located = Without a location
statistics-undated = Undated
statistics-storage = Storage used
statistics-column = { $label }: { $count }
statistics-by-year = Pictures and videos by year
statistics-by-year-hint = Choose a year to see its months.
statistics-by-month = Months of { $year }
statistics-no-month = { $count ->
    [one] 1 more has a year but no month.
   *[other] { $count } more have a year but no month.
}
statistics-by-decade = Dated to a decade only
statistics-decade = { $decade }s
statistics-undated-count = { $count ->
    [one] 1 picture or video has no date.
   *[other] { $count } pictures and videos have no date.
}
statistics-no-dates = Nothing in the library has a date yet.
statistics-face-status = Face tagging
statistics-top-people = Most tagged people
statistics-no-faces = No faces have been found yet.
statistics-no-people = Nobody has been tagged yet.
statistics-location-coverage = Location
statistics-countries = Countries
statistics-cities = Cities
statistics-largest-albums = Largest albums
statistics-no-places = No places yet.
statistics-no-albums = No albums with pictures yet.
statistics-tagged = Tagged
statistics-suggested = Suggested
statistics-untagged = Untagged
statistics-ring-faces = faces
statistics-ring-items = pictures
statistics-no-pictures = No pictures yet.
statistics-people-per-picture = People in each picture
statistics-people-nobody = Nobody tagged
statistics-people-one = 1 person
statistics-people-two = 2 people
statistics-people-more = 3 or more
statistics-cameras = { $count ->
    [one] 1 camera
   *[other] { $count } cameras
}
statistics-no-cameras = No camera is recorded yet.
statistics-other = Other
statistics-date-precision = Date precision
statistics-precision-day = Exact day
statistics-precision-month = Month only
statistics-precision-year = Year only
statistics-precision-decade = Decade only
statistics-per-decade = Pictures per decade
statistics-weekdays = Day of the week
statistics-hours = Hour of the day
statistics-completeness = How complete the library is
statistics-complete-date = Have a date
statistics-complete-album = Are in an album
statistics-complete-location = Have a location
statistics-complete-description = Have a description
statistics-complete-person = Have a tagged person, where faces were found
statistics-of = { $part } of { $whole }
statistics-highlights = Highlights
statistics-items = { $count ->
    [one] 1 picture
   *[other] { $count } pictures
}
statistics-pair = { $first } and { $second }
statistics-highlight-oldest = Oldest picture
statistics-highlight-newest = Newest picture
statistics-highlight-person = Most photographed
statistics-highlight-pair = Most often together
statistics-highlight-day = Busiest day
statistics-highlight-year = Busiest year
statistics-highlight-album = Largest album
statistics-highlight-average = Average pictures per album
statistics-highlight-colorized = Colorized versions
statistics-highlight-versos = Versos
