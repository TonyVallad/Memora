//! Updating the EXIF fields Memora writes, in a TIFF-structured EXIF block.

use super::GpsPosition;
use super::tiff::{Entry, Tiff, TiffError, Value};

const IMAGE_DESCRIPTION: u16 = 0x010E;
const EXIF_IFD: u16 = 0x8769;
const GPS_IFD: u16 = 0x8825;
const EXIF_VERSION: u16 = 0x9000;
const DATE_TIME_ORIGINAL: u16 = 0x9003;

/// The EXIF values Memora manages.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct ExifFields {
    /// `YYYY:MM:DD HH:MM:SS`. Only exact dates go to EXIF; `None` leaves the existing value,
    /// since the XMP date (which takes priority) then holds the partial date.
    pub date_time_original: Option<String>,
    /// `None` removes the GPS data.
    pub gps: Option<GpsPosition>,
    /// `None` removes the description.
    pub description: Option<String>,
}

/// Returns the updated EXIF block, or a new one if `existing` is `None`.
pub fn update(existing: Option<&[u8]>, fields: &ExifFields) -> Result<Vec<u8>, TiffError> {
    let mut tiff = match existing {
        Some(bytes) => Tiff::parse(bytes.to_vec())?,
        None => Tiff::empty(),
    };
    let (ifd0, next) = tiff.read_ifd(tiff.ifd0_offset())?;
    let replaces_exif_ifd = fields.date_time_original.is_some();

    let mut entries: Vec<Entry> = ifd0
        .iter()
        .filter(|e| e.tag != IMAGE_DESCRIPTION && e.tag != GPS_IFD)
        .filter(|e| !(replaces_exif_ifd && e.tag == EXIF_IFD))
        .cloned()
        .map(Entry::Raw)
        .collect();

    if let Some(description) = &fields.description {
        entries.push(Entry::new(
            IMAGE_DESCRIPTION,
            Value::Ascii(description.clone()),
        ));
    }
    if let Some(gps) = fields.gps {
        let offset = tiff.append_ifd(gps_entries(gps), 0)?;
        entries.push(Entry::new(GPS_IFD, Value::Long(offset)));
    }
    if let Some(date_time) = &fields.date_time_original {
        let existing_exif = match tiff.pointer(&ifd0, EXIF_IFD) {
            Some(offset) => tiff.read_ifd(offset)?.0,
            None => Vec::new(),
        };
        let mut exif_entries: Vec<Entry> = existing_exif
            .into_iter()
            .filter(|e| e.tag != DATE_TIME_ORIGINAL)
            .map(Entry::Raw)
            .collect();
        if !exif_entries.iter().any(|e| e.tag() == EXIF_VERSION) {
            exif_entries.push(Entry::new(EXIF_VERSION, Value::Undefined(b"0232".to_vec())));
        }
        exif_entries.push(Entry::new(
            DATE_TIME_ORIGINAL,
            Value::Ascii(date_time.clone()),
        ));
        let offset = tiff.append_ifd(exif_entries, 0)?;
        entries.push(Entry::new(EXIF_IFD, Value::Long(offset)));
    }

    let ifd0_offset = tiff.append_ifd(entries, next)?;
    tiff.set_ifd0_offset(ifd0_offset);
    Ok(tiff.into_bytes())
}

fn gps_entries(gps: GpsPosition) -> Vec<Entry> {
    let reference = |value: f64, positive: &str, negative: &str| {
        Value::Ascii(if value < 0.0 { negative } else { positive }.to_owned())
    };
    let mut entries = vec![
        Entry::new(0x0000, Value::Bytes(vec![2, 3, 0, 0])),
        Entry::new(0x0001, reference(gps.latitude, "N", "S")),
        Entry::new(0x0002, Value::Rationals(to_dms(gps.latitude))),
        Entry::new(0x0003, reference(gps.longitude, "E", "W")),
        Entry::new(0x0004, Value::Rationals(to_dms(gps.longitude))),
    ];
    if let Some(altitude) = gps.altitude {
        let below_sea = u8::from(altitude < 0.0);
        let centimeters = (altitude.abs() * 100.0).round() as u32;
        entries.push(Entry::new(0x0005, Value::Bytes(vec![below_sea])));
        entries.push(Entry::new(
            0x0006,
            Value::Rationals(vec![(centimeters, 100)]),
        ));
    }
    entries
}

/// Degrees, minutes and seconds (to 1/10000 s, about 3 mm) of an absolute coordinate.
fn to_dms(value: f64) -> Vec<(u32, u32)> {
    let value = value.abs();
    let degrees = value.trunc();
    let minutes_total = (value - degrees) * 60.0;
    let minutes = minutes_total.trunc();
    let seconds = (minutes_total - minutes) * 60.0;
    vec![
        (degrees as u32, 1),
        (minutes as u32, 1),
        ((seconds * 10_000.0).round() as u32, 10_000),
    ]
}

#[cfg(test)]
mod tests {
    use exif::{In, Reader, Tag};

    use super::*;

    fn read(bytes: Vec<u8>) -> exif::Exif {
        Reader::new().read_raw(bytes).unwrap()
    }

    fn ascii(exif: &exif::Exif, tag: Tag) -> Option<String> {
        exif.get_field(tag, In::PRIMARY)
            .map(|f| f.display_value().to_string().trim_matches('"').to_owned())
    }

    fn vittel() -> GpsPosition {
        GpsPosition {
            latitude: 48.2025,
            longitude: -5.9431,
            altitude: Some(335.5),
        }
    }

    #[test]
    fn creates_a_block_from_scratch() {
        let fields = ExifFields {
            date_time_original: Some("1999:12:31 23:59:58".into()),
            gps: Some(vittel()),
            description: Some("Paul & Marie".into()),
        };
        let exif = read(update(None, &fields).unwrap());
        assert_eq!(
            ascii(&exif, Tag::DateTimeOriginal).as_deref(),
            Some("1999-12-31 23:59:58")
        );
        assert_eq!(
            ascii(&exif, Tag::ImageDescription).as_deref(),
            Some("Paul & Marie")
        );
        assert_eq!(ascii(&exif, Tag::GPSLongitudeRef).as_deref(), Some("W"));
    }

    #[test]
    fn keeps_existing_entries_and_removes_cleared_ones() {
        let mut tiff = Tiff::empty();
        let ifd0 = tiff
            .append_ifd(
                vec![
                    Entry::new(0x0110, Value::Ascii("Camera Model 9".into())),
                    Entry::new(IMAGE_DESCRIPTION, Value::Ascii("old".into())),
                ],
                0,
            )
            .unwrap();
        tiff.set_ifd0_offset(ifd0);
        let original = tiff.into_bytes();

        let updated = update(Some(&original), &ExifFields::default()).unwrap();

        // Append-only: everything after the header is untouched.
        assert_eq!(updated[8..original.len()], original[8..]);
        let exif = read(updated);
        assert_eq!(ascii(&exif, Tag::Model).as_deref(), Some("Camera Model 9"));
        assert_eq!(ascii(&exif, Tag::ImageDescription), None);
    }

    #[test]
    fn replacing_the_date_keeps_other_exif_fields() {
        let first = update(
            None,
            &ExifFields {
                date_time_original: Some("2001:01:01 00:00:00".into()),
                ..Default::default()
            },
        )
        .unwrap();
        let second = update(
            Some(&first),
            &ExifFields {
                date_time_original: Some("2002:02:02 12:00:00".into()),
                ..Default::default()
            },
        )
        .unwrap();
        let exif = read(second);
        assert_eq!(
            ascii(&exif, Tag::DateTimeOriginal).as_deref(),
            Some("2002-02-02 12:00:00")
        );
        assert!(exif.get_field(Tag::ExifVersion, In::PRIMARY).is_some());
    }

    #[test]
    fn dms_round_trips_to_a_few_millimeters() {
        let dms = to_dms(48.858_37);
        let back = dms[0].0 as f64 + dms[1].0 as f64 / 60.0 + dms[2].0 as f64 / 10_000.0 / 3600.0;
        assert!((back - 48.858_37).abs() < 1e-7);
    }
}
