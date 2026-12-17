//! Face detection, embeddings, suggestions and clustering.
//!
//! Models stay inside the app. Nothing about a face is sent anywhere.

mod analyse;
mod engine;
pub mod group;

pub use analyse::{rescan_picture, scan_version};

pub use engine::{DETECT_MIN_SCORE, FoundFace, NMS_THRESHOLD, engine};
