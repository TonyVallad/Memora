//! Writes metadata into copies of real pictures and checks nothing else changed.
//!
//! Ignored by default. Run with a folder of pictures (they are copied, never modified):
//! `MEMORA_REAL_PICTURES=/path/to/folder cargo test -p memora-core --test real_pictures -- --ignored --nocapture`

use std::collections::BTreeMap;
use std::io::Cursor;
use std::path::Path;

use memora_core::dates::{PartialDate, TimeOfDay};
use memora_core::metadata::{self, GpsPosition, PlaceName, WritableMetadata, WriteMode, WrittenTo};
use memora_core::{fingerprint, formats};

const MAX_FILES: usize = 40;

/// Tags Memora writes, whose values are expected to change.
const MANAGED_TAGS: &[&str] = &["DateTimeOriginal", "ImageDescription", "GPS"];

fn sample() -> WritableMetadata {
    WritableMetadata {
        picture_id: Some(uuid::Uuid::new_v4()),
        date: PartialDate::day(1987, 6, 5),
        time: Some(TimeOfDay {
            hour: 14,
            minute: 3,
            second: 9,
        }),
        gps: Some(GpsPosition {
            latitude: 48.2,
            longitude: 5.95,
            altitude: Some(330.0),
        }),
        place: PlaceName {
            city: Some("Vittel".into()),
            country: Some("France".into()),
            ..Default::default()
        },
        description: Some("Memora test".into()),
        keywords: vec!["memora".into(), "test".into()],
        ..Default::default()
    }
}

/// Every EXIF field as text, except the ones Memora manages.
fn unmanaged_exif(bytes: &[u8]) -> BTreeMap<String, String> {
    let Ok(exif) = exif::Reader::new().read_from_container(&mut Cursor::new(bytes)) else {
        return BTreeMap::new();
    };
    exif.fields()
        .map(|f| {
            (
                format!("{:?}/{}", f.ifd_num, f.tag),
                f.display_value().to_string(),
            )
        })
        .filter(|(key, _)| !MANAGED_TAGS.iter().any(|t| key.contains(t)))
        .collect()
}

#[test]
#[ignore = "needs MEMORA_REAL_PICTURES"]
fn writing_metadata_keeps_real_pictures_intact() {
    let Ok(folder) = std::env::var("MEMORA_REAL_PICTURES") else {
        panic!("set MEMORA_REAL_PICTURES to a folder of pictures");
    };
    let work = tempfile::tempdir().unwrap();
    let mut files: Vec<_> = std::fs::read_dir(&folder)
        .unwrap()
        .flatten()
        .map(|e| e.path())
        .filter(|p| formats::has_supported_extension(p))
        .collect();
    files.sort();
    // Spread over the folder, so different cameras get checked.
    let step = (files.len() / MAX_FILES).max(1);
    let mut checked = 0;

    for source in files.iter().step_by(step).take(MAX_FILES) {
        let original = std::fs::read(source).unwrap();
        let Some(format) = formats::detect(&original) else {
            continue;
        };
        let copy = work.path().join(source.file_name().unwrap());
        std::fs::copy(source, &copy).unwrap();
        check_one(&copy, &original, format);
        checked += 1;
    }
    println!("checked {checked} pictures");
    assert!(checked > 0, "no pictures found in {folder}");
}

fn check_one(path: &Path, original: &[u8], format: formats::Format) {
    let name = path.display();
    let metadata = sample();
    let result = metadata::write(path, &metadata, WriteMode::InFile).unwrap();
    let written = std::fs::read(path).unwrap();

    if result.written_to == WrittenTo::Sidecar {
        assert_eq!(written, original, "{name}: sidecar write changed the file");
        println!("{name}: sidecar");
        return;
    }
    assert_eq!(
        fingerprint::structural_image_hash(format, &written),
        fingerprint::structural_image_hash(format, original),
        "{name}: image data changed"
    );
    assert!(
        image::load_from_memory(&written).is_ok(),
        "{name}: no longer decodes"
    );
    // Fields may be added (EXIF version), but none lost or changed.
    let after = unmanaged_exif(&written);
    for (key, value) in unmanaged_exif(original) {
        assert_eq!(after.get(&key), Some(&value), "{name}: EXIF {key} changed");
    }

    let read = metadata::read(&written);
    assert_eq!(read.date, metadata.date, "{name}");
    assert_eq!(read.keywords, metadata.keywords, "{name}");
    assert_eq!(read.place, metadata.place, "{name}");
    println!(
        "{name}: in file, {} -> {} bytes",
        original.len(),
        written.len()
    );
}
