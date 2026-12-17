import type { ReactLocalization } from "@fluent/react";

import { MAX_PROFILE_NAME_LEN, type CommandError } from "./api";

export function errorMessage(l10n: ReactLocalization, error: CommandError): string {
  switch (error.kind) {
    case "invalidProfileName":
      return l10n.getString("error-invalid-profile-name", { max: MAX_PROFILE_NAME_LEN });
    case "profileNameTaken":
      return l10n.getString("error-profile-name-taken");
    case "databaseTooNew":
      return l10n.getString("error-database-too-new");
    case "importRunning":
      return l10n.getString("error-import-running");
    case "importSourceInsideLibrary":
      return l10n.getString("error-import-source-inside-library");
    case "rescanRunning":
      return l10n.getString("error-rescan-running");
    case "pictureNotFound":
    case "eventNotFound":
      return l10n.getString("error-not-found");
    case "eventFolderTaken":
      return l10n.getString("error-event-folder-taken", { folder: error.folder });
    case "invalidDate":
      return l10n.getString("error-invalid-date");
    case "libraryFolderMissing":
      return l10n.getString("library-missing-body", { path: error.path });
    case "libraryLocked":
      return error.owner
        ? l10n.getString("library-locked-body", {
            user: error.owner.user,
            machine: error.owner.machine,
          })
        : l10n.getString("library-locked-body-unknown");
    default:
      console.error("[command]", error);
      return l10n.getString("error-generic");
  }
}
