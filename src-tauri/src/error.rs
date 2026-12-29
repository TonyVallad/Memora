use memora_core::CoreError;
use memora_core::lock::LockOwner;
use serde::Serialize;

/// Error sent to the UI. The UI translates it from `kind`; `message` is only for logs.
#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum CommandError {
    NoLibrary,
    LibraryFolderMissing { path: String },
    LibraryLocked { owner: Option<LockOwner> },
    DatabaseTooNew,
    ProfileNotFound,
    InvalidProfileName,
    ProfileNameTaken,
    ImportRunning,
    ImportSourceInsideLibrary { path: String },
    RescanRunning,
    FaceScanRunning,
    PersonNotFound,
    FaceNotFound,
    InvalidPersonName,
    InvalidFaceBox,
    VersionNotAligned,
    InvalidAlignmentPoint,
    AlignmentPointsTooClose,
    VersoNotAligned,
    InvalidLocation,
    InvalidName,
    AlbumFolderReserved,
    ImportChoice,
    RelationshipCycle,
    RelationshipExists,
    RelationshipInvalid,
    ReorganizeBlocked { message: String },
    VideoLibraryMissing,
    VideoLibraryOverlap,
    UpdateCheckFailed,
    UpdateDownloadFailed,
    UpdateInstallFailed,
    UpdateNotReady,
    UpdateReleaseOnly,
    PictureNotFound,
    EventNotFound,
    EventFolderTaken { folder: String },
    InvalidDate,
    VersionNotFound,
    CannotRemoveOriginal,
    PictureHasSeveralVersions,
    ImageAlreadyInLibrary,
    InvalidVersionKind,
    UnsupportedPicture,
    Internal { message: String },
}

impl From<CoreError> for CommandError {
    fn from(error: CoreError) -> Self {
        match error {
            CoreError::LibraryFolderMissing(path) => Self::LibraryFolderMissing {
                path: path.display().to_string(),
            },
            CoreError::LibraryLocked(owner) => Self::LibraryLocked { owner },
            CoreError::DatabaseTooNew { .. } => Self::DatabaseTooNew,
            CoreError::ProfileNotFound(_) => Self::ProfileNotFound,
            CoreError::InvalidProfileName => Self::InvalidProfileName,
            CoreError::ProfileNameTaken => Self::ProfileNameTaken,
            CoreError::ImportSourceInsideLibrary(path) => Self::ImportSourceInsideLibrary {
                path: path.display().to_string(),
            },
            CoreError::PictureNotFound(_) => Self::PictureNotFound,
            CoreError::EventNotFound(_) => Self::EventNotFound,
            CoreError::EventFolderTaken(folder) => Self::EventFolderTaken { folder },
            CoreError::InvalidDate => Self::InvalidDate,
            CoreError::VersionNotFound(_) => Self::VersionNotFound,
            CoreError::CannotRemoveOriginal => Self::CannotRemoveOriginal,
            CoreError::PictureHasSeveralVersions => Self::PictureHasSeveralVersions,
            CoreError::ImageAlreadyInLibrary => Self::ImageAlreadyInLibrary,
            CoreError::InvalidVersionKind => Self::InvalidVersionKind,
            CoreError::UnsupportedPicture(_) => Self::UnsupportedPicture,
            CoreError::PersonNotFound(_) => Self::PersonNotFound,
            CoreError::FaceNotFound(_) => Self::FaceNotFound,
            CoreError::InvalidPersonName => Self::InvalidPersonName,
            CoreError::InvalidFaceBox => Self::InvalidFaceBox,
            CoreError::VersionNotAligned => Self::VersionNotAligned,
            CoreError::InvalidAlignmentPoint => Self::InvalidAlignmentPoint,
            CoreError::AlignmentPointsTooClose => Self::AlignmentPointsTooClose,
            CoreError::VersoNotAligned => Self::VersoNotAligned,
            CoreError::InvalidLocation => Self::InvalidLocation,
            CoreError::AlbumNotFound(_) | CoreError::GroupNotFound(_) => Self::PictureNotFound,
            CoreError::InvalidName => Self::InvalidName,
            CoreError::AlbumFolderReserved => Self::AlbumFolderReserved,
            CoreError::ImportChoice => Self::ImportChoice,
            CoreError::RelationshipCycle => Self::RelationshipCycle,
            CoreError::RelationshipExists => Self::RelationshipExists,
            CoreError::RelationshipInvalid => Self::RelationshipInvalid,
            CoreError::ReorganizeBlocked(message) => Self::ReorganizeBlocked { message },
            CoreError::VideoLibraryMissing => Self::VideoLibraryMissing,
            CoreError::VideoLibraryOverlap => Self::VideoLibraryOverlap,
            other => {
                tracing::error!(error = %other, "command failed");
                Self::Internal {
                    message: other.to_string(),
                }
            }
        }
    }
}

impl CommandError {
    pub fn internal(error: impl std::fmt::Display) -> Self {
        Self::Internal {
            message: error.to_string(),
        }
    }
}

pub type CommandResult<T> = Result<T, CommandError>;
