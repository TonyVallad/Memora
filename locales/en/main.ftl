app-name = Memora

## Navigation

nav-home = Home
nav-gallery = Gallery
nav-albums = Albums
nav-map = Map
nav-people = People
nav-tree = Family Tree
nav-import = Import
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
loading = Loading…

## Profiles

profile-picker-title = Who's using Memora?
profile-first-title = Create your profile
profile-first-intro = Each person using Memora on this computer can have their own profile, with their own language, theme and family tree point of view.
profile-name-label = Name
profile-create = Create profile
profile-add = Add profile
profile-switch = Switch profile

## Settings

settings-personal = Personal settings
settings-personal-hint = These settings only apply to your profile.
settings-language = Language
settings-language-system = System language
settings-theme = Theme
settings-theme-dark = Dark
settings-theme-light = Light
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

import-intro = Memora copies the pictures into your library folder and organizes them by date and event. Your original files are not changed.
import-folder = Import folders…
import-files = Import files…
import-file-filter = Pictures
import-drop-hint = You can also drag pictures or folders onto the window.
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
import-stat-skipped = { $count ->
    [one] 1 file ignored (not a picture)
   *[other] { $count } files ignored (not pictures)
}
import-stat-failed = { $count ->
    [one] 1 file could not be imported
   *[other] { $count } files could not be imported
}
import-failure-unreadable = Could not be read
import-failure-unsupportedFormat = Not a supported picture format
import-failure-copyFailed = Could not be copied to the library
import-failure-copyMismatch = The copy didn't match the original
import-failure-database = Could not be saved in the library

## Errors

error-invalid-profile-name = Enter a name between 1 and { $max } characters.
error-profile-name-taken = A profile with this name already exists.
error-database-too-new = This library was created by a newer version of Memora. Update Memora to open it.
error-generic = Something went wrong. Please try again.
error-import-running = An import is already in progress. Wait for it to finish or cancel it.
error-import-source-inside-library = These pictures are already inside the library folder. Choose pictures from somewhere else.
