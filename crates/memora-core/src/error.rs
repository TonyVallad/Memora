use std::path::PathBuf;

use uuid::Uuid;

use crate::lock::LockOwner;

#[derive(Debug, thiserror::Error)]
pub enum CoreError {
    #[error("I/O error at {path}: {source}")]
    Io {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },

    #[error("database error: {0}")]
    Database(#[from] rusqlite::Error),

    #[error("invalid JSON in {path}: {source}")]
    Json {
        path: PathBuf,
        #[source]
        source: serde_json::Error,
    },

    #[error("library folder does not exist: {0}")]
    LibraryFolderMissing(PathBuf),

    #[error("library is already open in another Memora instance")]
    LibraryLocked(Option<LockOwner>),

    #[error("library database version {found} is newer than this app supports ({supported})")]
    DatabaseTooNew { found: u32, supported: u32 },

    #[error("profile not found: {0}")]
    ProfileNotFound(Uuid),

    #[error("invalid profile name")]
    InvalidProfileName,

    #[error("a profile with this name already exists")]
    ProfileNameTaken,

    #[error("cannot import from inside the library folder: {0}")]
    ImportSourceInsideLibrary(PathBuf),

    #[error("picture not found: {0}")]
    PictureNotFound(Uuid),

    #[error("event not found: {0}")]
    EventNotFound(Uuid),

    #[error("another event already uses the folder {0}")]
    EventFolderTaken(String),

    #[error("invalid date")]
    InvalidDate,

    #[error("version not found: {0}")]
    VersionNotFound(Uuid),

    #[error("the original version is always kept")]
    CannotRemoveOriginal,

    #[error("this picture already has several versions")]
    PictureHasSeveralVersions,

    #[error("this image is already in the library")]
    ImageAlreadyInLibrary,

    #[error("a version needs a type other than original")]
    InvalidVersionKind,

    #[error("not a supported picture: {0}")]
    UnsupportedPicture(PathBuf),

    #[error("face model: {0}")]
    FaceModel(String),

    #[error("person not found: {0}")]
    PersonNotFound(Uuid),

    #[error("face not found: {0}")]
    FaceNotFound(Uuid),

    #[error("invalid person name")]
    InvalidPersonName,

    #[error("that face box is outside the picture")]
    InvalidFaceBox,

    #[error("align this version with the original before drawing a face on it")]
    VersionNotAligned,

    #[error("that alignment point is outside the picture")]
    InvalidAlignmentPoint,

    #[error("the two alignment points are too close together")]
    AlignmentPointsTooClose,

    #[error("a verso is not aligned with the original")]
    VersoNotAligned,

    #[error("that point cannot be saved as a location")]
    InvalidLocation,

    #[error("album not found: {0}")]
    AlbumNotFound(Uuid),

    #[error("group not found: {0}")]
    GroupNotFound(Uuid),

    #[error("invalid name")]
    InvalidName,

    #[error("that album name cannot be a folder at the library root")]
    AlbumFolderReserved,

    #[error("that import choice is not valid")]
    ImportChoice,

    #[error("that relationship would make someone their own ancestor")]
    RelationshipCycle,

    #[error("that relationship is already recorded")]
    RelationshipExists,

    #[error("those people cannot be linked that way")]
    RelationshipInvalid,

    #[error("library reorganize cannot run: {0}")]
    ReorganizeBlocked(String),

    #[error("choose a video library folder before importing videos")]
    VideoLibraryMissing,

    #[error(
        "the video library folder cannot be inside the picture library, or the other way around"
    )]
    VideoLibraryOverlap,
}

impl CoreError {
    pub(crate) fn io(path: impl Into<PathBuf>, source: std::io::Error) -> Self {
        Self::Io {
            path: path.into(),
            source,
        }
    }
}

pub type Result<T> = std::result::Result<T, CoreError>;
