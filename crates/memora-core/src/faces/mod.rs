//! Face detection, embeddings, suggestions and clustering.
//!
//! Models stay inside the app. Nothing about a face is sent anywhere.

mod analyse;
mod engine;
pub mod group;
mod place;

pub use analyse::{rescan_collection, rescan_picture, scan_library, scan_version, scan_workers};
pub use place::{adopt_faces_onto_originals, adopt_picture_faces, crop_box, original_box};

pub use engine::{DETECT_MIN_SCORE, Engine, FoundFace, NMS_THRESHOLD, engine, fresh_engine};
