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
    case "faceScanRunning":
      return l10n.getString("error-face-scan-running");
    case "personNotFound":
      return l10n.getString("error-person-not-found");
    case "faceNotFound":
      return l10n.getString("error-face-not-found");
    case "invalidPersonName":
      return l10n.getString("error-invalid-person-name");
    case "invalidFaceBox":
      return l10n.getString("error-invalid-face-box");
    case "versionNotAligned":
      return l10n.getString("error-version-not-aligned");
    case "invalidAlignmentPoint":
      return l10n.getString("error-invalid-alignment-point");
    case "alignmentPointsTooClose":
      return l10n.getString("error-alignment-points-too-close");
    case "versoNotAligned":
      return l10n.getString("error-verso-not-aligned");
    case "invalidLocation":
      return l10n.getString("error-invalid-location");
    case "pictureNotFound":
    case "eventNotFound":
      return l10n.getString("error-not-found");
    case "eventFolderTaken":
      return l10n.getString("error-event-folder-taken", { folder: error.folder });
    case "invalidDate":
      return l10n.getString("error-invalid-date");
    case "cannotRemoveOriginal":
      return l10n.getString("error-cannot-remove-original");
    case "pictureHasSeveralVersions":
      return l10n.getString("error-picture-has-several-versions");
    case "imageAlreadyInLibrary":
      return l10n.getString("error-image-already-in-library");
    case "invalidVersionKind":
      return l10n.getString("error-invalid-version-kind");
    case "unsupportedPicture":
      return l10n.getString("error-unsupported-picture");
    case "invalidName":
      return l10n.getString("error-invalid-name");
    case "albumFolderReserved":
      return l10n.getString("error-album-folder-reserved");
    case "importChoice":
      return l10n.getString("error-import-choice");
    case "relationshipCycle":
      return l10n.getString("error-relationship-cycle");
    case "relationshipExists":
      return l10n.getString("error-relationship-exists");
    case "relationshipInvalid":
      return l10n.getString("error-relationship-invalid");
    case "reorganizeBlocked":
      return l10n.getString("error-reorganize-blocked", { message: error.message });
    case "videoLibraryMissing":
      return l10n.getString("error-video-library-missing");
    case "videoLibraryOverlap":
      return l10n.getString("error-video-library-overlap");
    case "updateCheckFailed":
      return l10n.getString("error-update-check");
    case "updateDownloadFailed":
      return l10n.getString("error-update-download");
    case "updateInstallFailed":
      return l10n.getString("error-update-install");
    case "updateNotReady":
      return l10n.getString("error-update-not-ready");
    case "updateReleaseOnly":
      return l10n.getString("error-update-release-only");
    case "versionNotFound":
      return l10n.getString("error-not-found");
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
