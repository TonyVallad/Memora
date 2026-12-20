//! Writing Memora's metadata into picture files, or into `.xmp` sidecars.
//!
//! In-file writes only touch metadata containers (EXIF and XMP in JPEG; XMP in PNG and WebP).
//! The new file is built in memory and checked before it replaces the original: same image
//! hash, and the metadata reads back as written. If anything fails, the original is left
//! untouched and a sidecar is written instead. TIFF and HEIC always use a sidecar for now.

use std::io::{Cursor, Write as _};
use std::path::Path;

use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

use super::exif_write::{self, ExifFields};
use super::jpeg::Jpeg;
use super::png::Png;
use super::tiff::TiffError;
use super::webp::Webp;
use super::xmp_write::{self, XmpValues};
use super::{
    FaceRegion, GpsPosition, ImageMetadata, PlaceName, read_gps, read_sidecar, sidecar_path,
};
use crate::dates::{PartialDate, TimeOfDay};
use crate::error::{CoreError, Result};
use crate::fingerprint;
use crate::formats::{self, Format};

/// Whitespace left in new embedded packets, so other software can edit them in place.
const XMP_PADDING: usize = 2048;
/// About 10 cm.
const GPS_TOLERANCE: f64 = 1e-6;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum WriteMode {
    InFile,
    SidecarOnly,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum WrittenTo {
    File,
    Sidecar,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WriteResult {
    pub written_to: WrittenTo,
    /// Hash and size of the picture file after the write.
    pub file_hash: String,
    pub file_size: u64,
}

/// The metadata Memora writes. Writes are full: `None` and empty values remove the property.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct WritableMetadata {
    pub picture_id: Option<Uuid>,
    pub date: Option<PartialDate>,
    pub time: Option<TimeOfDay>,
    pub gps: Option<GpsPosition>,
    pub place: PlaceName,
    pub description: Option<String>,
    pub keywords: Vec<String>,
    /// Per-file version information. `None` keeps whatever the file already says.
    pub version_kind: Option<String>,
    pub version_tool: Option<String>,
    pub version_notes: Option<String>,
    /// Face boxes for this file. `None` keeps the boxes already stored.
    pub faces: Option<Vec<FaceRegion>>,
    /// People named in the file. `None` keeps the names already stored.
    pub person_names: Option<Vec<String>>,
}

impl WritableMetadata {
    pub fn from_metadata(metadata: &ImageMetadata) -> Self {
        Self {
            picture_id: metadata.picture_id,
            date: metadata.date,
            time: metadata.time,
            gps: metadata.gps,
            place: metadata.place.clone(),
            description: metadata.description.clone(),
            keywords: metadata.keywords.clone(),
            version_kind: metadata.version_kind.clone(),
            version_tool: metadata.version_tool.clone(),
            version_notes: metadata.version_notes.clone(),
            faces: Some(metadata.faces.clone()),
            person_names: Some(metadata.person_names.clone()),
        }
    }

    /// Trims text, drops empty values and duplicate keywords, and keeps a time only with a
    /// full date.
    pub fn normalized(&self) -> Self {
        let mut keywords: Vec<String> = Vec::new();
        for keyword in self.keywords.iter().filter_map(|k| clean(Some(k))) {
            if !keywords
                .iter()
                .any(|k| k.to_lowercase() == keyword.to_lowercase())
            {
                keywords.push(keyword);
            }
        }
        Self {
            picture_id: self.picture_id,
            date: self.date,
            time: self
                .time
                .filter(|_| matches!(self.date, Some(PartialDate::Day { .. }))),
            gps: self.gps,
            place: PlaceName {
                location: clean(self.place.location.as_deref()),
                city: clean(self.place.city.as_deref()),
                region: clean(self.place.region.as_deref()),
                country: clean(self.place.country.as_deref()),
            },
            description: clean(self.description.as_deref()),
            keywords,
            version_kind: clean(self.version_kind.as_deref()),
            version_tool: clean(self.version_tool.as_deref()),
            version_notes: clean(self.version_notes.as_deref()),
            faces: self.faces.clone().map(clean_faces),
            person_names: self.person_names.clone().map(clean_names),
        }
    }

    /// Equal values, with a small tolerance on GPS coordinates.
    pub fn matches(&self, other: &Self) -> bool {
        self.picture_id == other.picture_id
            && self.date == other.date
            && self.time == other.time
            && same_gps(self.gps, other.gps)
            && self.place == other.place
            && self.description == other.description
            && self.keywords == other.keywords
            && self.version_kind == other.version_kind
            && self.version_tool == other.version_tool
            && self.version_notes == other.version_notes
            && same_faces(&self.faces, &other.faces)
            && same_names(&self.person_names, &other.person_names)
    }
}

fn clean_faces(faces: Vec<FaceRegion>) -> Vec<FaceRegion> {
    faces
        .into_iter()
        .filter(|face| face.width > 0.0 && face.height > 0.0)
        .map(|mut face| {
            face.name = clean(face.name.as_deref());
            // MWG boxes must sit inside the picture or they do not read back.
            let right = (face.x + face.width).clamp(0.0, 1.0);
            let bottom = (face.y + face.height).clamp(0.0, 1.0);
            face.x = face.x.clamp(0.0, 1.0);
            face.y = face.y.clamp(0.0, 1.0);
            face.width = (right - face.x).max(0.0);
            face.height = (bottom - face.y).max(0.0);
            face
        })
        .filter(|face| face.width > 0.0 && face.height > 0.0)
        .collect()
}

fn clean_names(names: Vec<String>) -> Vec<String> {
    let mut cleaned = Vec::new();
    for name in names.into_iter().filter_map(|name| clean(Some(&name))) {
        if !cleaned
            .iter()
            .any(|existing: &String| existing.eq_ignore_ascii_case(&name))
        {
            cleaned.push(name);
        }
    }
    cleaned
}

/// `read` is what came back from the file. `requested` of `None` means "leave the faces alone",
/// which on an empty file is no faces.
fn same_faces(read: &Option<Vec<FaceRegion>>, requested: &Option<Vec<FaceRegion>>) -> bool {
    let Some(requested) = requested else {
        return read.as_ref().is_none_or(Vec::is_empty);
    };
    let Some(read) = read else {
        return requested.is_empty();
    };
    read.len() == requested.len()
        && read.iter().zip(requested).all(|(a, b)| {
            a.name == b.name
                && a.person_id == b.person_id
                && (a.x - b.x).abs() < 1e-4
                && (a.y - b.y).abs() < 1e-4
                && (a.width - b.width).abs() < 1e-4
                && (a.height - b.height).abs() < 1e-4
        })
}

fn same_names(read: &Option<Vec<String>>, requested: &Option<Vec<String>>) -> bool {
    let Some(requested) = requested else {
        return read.as_ref().is_none_or(Vec::is_empty);
    };
    read.as_ref() == Some(requested)
}

fn clean(text: Option<&str>) -> Option<String> {
    text.map(str::trim)
        .filter(|t| !t.is_empty())
        .map(str::to_owned)
}

fn same_gps(a: Option<GpsPosition>, b: Option<GpsPosition>) -> bool {
    match (a, b) {
        (None, None) => true,
        (Some(a), Some(b)) => {
            (a.latitude - b.latitude).abs() < GPS_TOLERANCE
                && (a.longitude - b.longitude).abs() < GPS_TOLERANCE
                && match (a.altitude, b.altitude) {
                    (None, None) => true,
                    (Some(x), Some(y)) => (x - y).abs() < 0.01,
                    _ => false,
                }
        }
        _ => false,
    }
}

/// Why an in-file write wasn't done (the sidecar is used instead).
#[derive(Debug, Error)]
pub enum EmbedError {
    #[error("malformed {0} file")]
    Malformed(&'static str),
    #[error("{0} data too large for the file format")]
    TooLarge(&'static str),
    #[error("invalid existing XMP")]
    InvalidXmp,
    #[error("invalid existing EXIF: {0}")]
    Tiff(#[from] TiffError),
    #[error("format not writable in place")]
    Unsupported,
    #[error("verification failed: {0}")]
    Verification(&'static str),
    #[error(transparent)]
    Io(#[from] std::io::Error),
}

pub fn write(path: &Path, metadata: &WritableMetadata, mode: WriteMode) -> Result<WriteResult> {
    let bytes = std::fs::read(path).map_err(|e| CoreError::io(path, e))?;
    let metadata = preserve_version_fields(&metadata.normalized(), &bytes, path);
    let values = xmp_values(&metadata, super::read_exif(&bytes).date.is_some());

    if mode == WriteMode::InFile {
        match write_in_file(path, &bytes, &metadata, &values) {
            Ok(result) => {
                // A sidecar takes priority when reading, so an existing one must agree.
                if read_sidecar(path).is_some() {
                    write_sidecar(path, &metadata, &values)?;
                }
                tracing::debug!(path = %path.display(), "metadata written in file");
                return Ok(result);
            }
            Err(e) => {
                tracing::warn!(path = %path.display(), error = %e, "metadata not written in file, using a sidecar");
            }
        }
    }

    write_sidecar(path, &metadata, &values)?;
    tracing::debug!(path = %path.display(), "metadata written to sidecar");
    Ok(WriteResult {
        written_to: WrittenTo::Sidecar,
        file_hash: fingerprint::file_hash(&bytes),
        file_size: bytes.len() as u64,
    })
}

fn write_in_file(
    path: &Path,
    bytes: &[u8],
    metadata: &WritableMetadata,
    values: &XmpValues,
) -> std::result::Result<WriteResult, EmbedError> {
    let format = formats::detect(bytes).ok_or(EmbedError::Unsupported)?;
    let (new_bytes, exif) = embed(format, bytes, metadata, values)?;
    verify(format, bytes, &new_bytes, metadata, exif.as_ref())?;
    if new_bytes != bytes {
        replace_file(path, &new_bytes)?;
    }
    Ok(WriteResult {
        written_to: WrittenTo::File,
        file_hash: fingerprint::file_hash(&new_bytes),
        file_size: new_bytes.len() as u64,
    })
}

/// Builds the new file. Also returns the EXIF fields written, if EXIF was changed.
fn embed(
    format: Format,
    bytes: &[u8],
    metadata: &WritableMetadata,
    values: &XmpValues,
) -> std::result::Result<(Vec<u8>, Option<ExifFields>), EmbedError> {
    match format {
        Format::Jpeg => {
            let jpeg = Jpeg::parse(bytes)?;
            let xmp = xmp_write::merge(jpeg.xmp(), values, XMP_PADDING)?;
            let fields = exif_fields(metadata);
            let exif = exif_needs_update(jpeg.exif(), &fields)
                .then(|| exif_write::update(jpeg.exif(), &fields))
                .transpose()?;
            let changed = exif.is_some().then_some(fields);
            Ok((jpeg.rebuild(exif.as_deref(), Some(&xmp))?, changed))
        }
        Format::Png => {
            let png = Png::parse(bytes)?;
            let xmp = xmp_write::merge(png.xmp(), values, XMP_PADDING)?;
            Ok((png.rebuild(&xmp)?, None))
        }
        Format::Webp => {
            let webp = Webp::parse(bytes)?;
            let xmp = xmp_write::merge(webp.xmp(), values, XMP_PADDING)?;
            Ok((webp.rebuild(&xmp)?, None))
        }
        Format::Tiff | Format::Heic => Err(EmbedError::Unsupported),
    }
}

fn verify(
    format: Format,
    old: &[u8],
    new: &[u8],
    metadata: &WritableMetadata,
    exif: Option<&ExifFields>,
) -> std::result::Result<(), EmbedError> {
    if formats::detect(new) != Some(format) {
        return Err(EmbedError::Verification("format changed"));
    }
    let old_hash = fingerprint::structural_image_hash(format, old);
    if old_hash.is_none() || old_hash != fingerprint::structural_image_hash(format, new) {
        return Err(EmbedError::Verification("image data changed"));
    }
    let read_back = WritableMetadata::from_metadata(&super::read(new)).normalized();
    if !read_back.matches(metadata) {
        return Err(EmbedError::Verification("metadata does not read back"));
    }
    if let Some(fields) = exif
        && !current_exif(Some(new)).is_some_and(|state| state.satisfies(fields))
    {
        return Err(EmbedError::Verification("EXIF does not read back"));
    }
    Ok(())
}

fn write_sidecar(path: &Path, metadata: &WritableMetadata, values: &XmpValues) -> Result<()> {
    let sidecar = sidecar_path(path);
    let existing = read_sidecar(path);
    let xml = match xmp_write::merge(existing.as_deref(), values, 0) {
        Ok(xml) => xml,
        Err(e) => {
            tracing::warn!(path = %sidecar.display(), error = %e, "existing sidecar unreadable, replacing it");
            xmp_write::merge(None, values, 0)
                .map_err(|e| CoreError::io(&sidecar, std::io::Error::other(e)))?
        }
    };
    // Only the XMP is compared: in sidecar mode, values left in the file's EXIF stay there.
    let read_back = WritableMetadata::from_metadata(&super::read_with_sidecar(&[], Some(&xml)));
    if !read_back.normalized().matches(metadata) {
        let error = std::io::Error::other("sidecar does not read back");
        return Err(CoreError::io(&sidecar, error));
    }
    replace_file(&sidecar, xml.as_bytes()).map_err(|e| CoreError::io(&sidecar, e))
}

/// Writes through a temporary file in the same folder, then renames it over `path`.
fn replace_file(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("file");
    let temporary = path.with_file_name(format!(".{name}.memora-tmp"));
    let result = std::fs::File::create(&temporary)
        .and_then(|mut file| {
            file.write_all(bytes)?;
            file.sync_all()
        })
        .and_then(|()| std::fs::rename(&temporary, path));
    if result.is_err() {
        let _ = std::fs::remove_file(&temporary);
    }
    result
}

/// A picture edit doesn't know each file's version type, so an unset version field keeps the
/// one already stored in that file.
fn preserve_version_fields(
    metadata: &WritableMetadata,
    bytes: &[u8],
    path: &Path,
) -> WritableMetadata {
    let existing = super::read_with_sidecar(bytes, super::read_sidecar(path).as_deref());
    let mut metadata = metadata.clone();
    if metadata.version_kind.is_none() {
        metadata.version_kind = existing.version_kind;
    }
    if metadata.version_tool.is_none() {
        metadata.version_tool = existing.version_tool;
    }
    if metadata.version_notes.is_none() {
        metadata.version_notes = existing.version_notes;
    }
    if metadata.faces.is_none() {
        metadata.faces = Some(existing.faces);
    }
    if metadata.person_names.is_none() {
        metadata.person_names = Some(existing.person_names);
    }
    metadata
}

/// `exif_has_date`: without a date, an explicit "undated" marker is needed to hide the EXIF
/// date (often a scanner's scanning date) rather than removing it from the camera data.
fn xmp_values(metadata: &WritableMetadata, exif_has_date: bool) -> XmpValues {
    let (latitude, longitude, altitude, altitude_ref) = match metadata.gps {
        Some(gps) => (
            Some(xmp_coordinate(gps.latitude, 'N', 'S')),
            Some(xmp_coordinate(gps.longitude, 'E', 'W')),
            gps.altitude
                .map(|a| format!("{}/100", (a.abs() * 100.0).round() as u64)),
            gps.altitude.map(|a| if a < 0.0 { "1" } else { "0" }),
        ),
        None => (None, None, None, None),
    };
    XmpValues {
        picture_id: metadata.picture_id.map(|id| id.to_string()),
        date: metadata.date.map(|d| xmp_date(d, metadata.time)),
        date_precision: match metadata.date {
            Some(PartialDate::Decade { .. }) => Some("decade"),
            None if exif_has_date => Some("unknown"),
            _ => None,
        },
        description: metadata.description.clone(),
        keywords: metadata.keywords.clone(),
        latitude,
        longitude,
        altitude,
        altitude_ref,
        location: metadata.place.location.clone(),
        city: metadata.place.city.clone(),
        region: metadata.place.region.clone(),
        country: metadata.place.country.clone(),
        version_kind: metadata.version_kind.clone(),
        version_tool: metadata.version_tool.clone(),
        version_notes: metadata.version_notes.clone(),
        faces: metadata.faces.clone().unwrap_or_default(),
        person_names: metadata.person_names.clone().unwrap_or_default(),
    }
}

/// `photoshop:DateCreated` text. A decade is written as its first year (with
/// `memora:DatePrecision`), since XMP dates can't express decades.
fn xmp_date(date: PartialDate, time: Option<TimeOfDay>) -> String {
    match date {
        PartialDate::Day { year, month, day } => match time {
            Some(t) => format!(
                "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}",
                t.hour, t.minute, t.second
            ),
            None => format!("{year:04}-{month:02}-{day:02}"),
        },
        PartialDate::Month { year, month } => format!("{year:04}-{month:02}"),
        PartialDate::Year { year } => format!("{year:04}"),
        PartialDate::Decade { decade } => format!("{decade:04}"),
    }
}

/// `DDD,MM.mmmmmmK`: degrees, decimal minutes and direction.
fn xmp_coordinate(value: f64, positive: char, negative: char) -> String {
    let direction = if value < 0.0 { negative } else { positive };
    let value = value.abs();
    let degrees = value.trunc();
    format!(
        "{},{:.6}{direction}",
        degrees as u32,
        (value - degrees) * 60.0
    )
}

fn exif_fields(metadata: &WritableMetadata) -> ExifFields {
    let date_time_original = match metadata.date {
        Some(PartialDate::Day { year, month, day }) => {
            let t = metadata.time.unwrap_or(TimeOfDay {
                hour: 0,
                minute: 0,
                second: 0,
            });
            Some(format!(
                "{year:04}:{month:02}:{day:02} {:02}:{:02}:{:02}",
                t.hour, t.minute, t.second
            ))
        }
        _ => None,
    };
    ExifFields {
        date_time_original,
        gps: metadata.gps,
        description: metadata.description.clone(),
    }
}

/// The EXIF values Memora manages, as found in a file.
#[derive(Debug, PartialEq)]
struct ExifState {
    date_time_original: Option<String>,
    gps: Option<GpsPosition>,
    description: Option<String>,
}

impl ExifState {
    /// Whether the file already holds `fields` (a `None` date means "keep").
    fn satisfies(&self, fields: &ExifFields) -> bool {
        (fields.date_time_original.is_none()
            || self.date_time_original == fields.date_time_original)
            && same_gps(self.gps, fields.gps)
            && self.description == fields.description
    }
}

/// Reads the managed EXIF values of a file, or of a raw EXIF block.
fn current_exif(file: Option<&[u8]>) -> Option<ExifState> {
    let exif = exif::Reader::new()
        .read_from_container(&mut Cursor::new(file?))
        .ok()?;
    Some(exif_state(&exif))
}

fn exif_state(exif: &exif::Exif) -> ExifState {
    let ascii = |tag| {
        exif.get_field(tag, exif::In::PRIMARY)
            .and_then(|f| super::first_ascii(&f.value))
    };
    ExifState {
        date_time_original: ascii(exif::Tag::DateTimeOriginal),
        gps: read_gps(exif),
        description: ascii(exif::Tag::ImageDescription),
    }
}

/// Whether the EXIF block must change. Avoids rewriting it (and growing it, since edits are
/// append-only) when only XMP-only fields like keywords changed.
fn exif_needs_update(existing: Option<&[u8]>, fields: &ExifFields) -> bool {
    let Some(block) = existing else {
        return fields.date_time_original.is_some()
            || fields.gps.is_some()
            || fields.description.is_some();
    };
    match exif::Reader::new().read_raw(block.to_vec()) {
        Ok(exif) => !exif_state(&exif).satisfies(fields),
        Err(_) => true,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> WritableMetadata {
        WritableMetadata {
            picture_id: Some(Uuid::new_v4()),
            date: PartialDate::day(1987, 6, 5),
            time: Some(TimeOfDay {
                hour: 14,
                minute: 3,
                second: 9,
            }),
            gps: Some(GpsPosition {
                latitude: 45.899_247,
                longitude: -6.129_384,
                altitude: Some(447.25),
            }),
            place: PlaceName {
                location: Some("Le Pâquier".into()),
                city: Some("Annecy".into()),
                region: Some("Haute-Savoie".into()),
                country: Some("France".into()),
            },
            description: Some("Lunch by the lake <3 & more".into()),
            keywords: vec!["lake".into(), "family".into()],
            ..Default::default()
        }
    }

    fn encode(format: image::ImageFormat) -> Vec<u8> {
        let image = image::DynamicImage::ImageRgb8(image::RgbImage::from_fn(16, 8, |x, y| {
            image::Rgb([x as u8 * 10, y as u8 * 20, 128])
        }));
        let mut bytes = Vec::new();
        image
            .write_to(&mut Cursor::new(&mut bytes), format)
            .unwrap();
        bytes
    }

    fn write_and_read(
        name: &str,
        bytes: &[u8],
        metadata: &WritableMetadata,
    ) -> (tempfile::TempDir, WriteResult, ImageMetadata) {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(name);
        std::fs::write(&path, bytes).unwrap();
        let result = write(&path, metadata, WriteMode::InFile).unwrap();
        let written = std::fs::read(&path).unwrap();
        let sidecar = read_sidecar(&path);
        let read = super::super::read_with_sidecar(&written, sidecar.as_deref());
        (dir, result, read)
    }

    #[test]
    fn jpeg_png_and_webp_are_written_in_place() {
        let metadata = sample();
        for (name, format) in [
            ("a.jpg", image::ImageFormat::Jpeg),
            ("a.png", image::ImageFormat::Png),
            ("a.webp", image::ImageFormat::WebP),
        ] {
            let bytes = encode(format);
            let (dir, result, read) = write_and_read(name, &bytes, &metadata);
            assert_eq!(result.written_to, WrittenTo::File, "{name}");
            assert!(
                WritableMetadata::from_metadata(&read).matches(&metadata),
                "{name}"
            );
            assert!(!sidecar_path(&dir.path().join(name)).exists(), "{name}");

            let written = std::fs::read(dir.path().join(name)).unwrap();
            let detected = formats::detect(&written).unwrap();
            assert_eq!(
                fingerprint::structural_image_hash(detected, &written),
                fingerprint::structural_image_hash(detected, &bytes),
                "{name}: image hash must not change"
            );
            assert!(image::load_from_memory(&written).is_ok(), "{name}");
        }
    }

    #[test]
    fn jpeg_gets_exif_date_and_gps() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("b.jpg");
        std::fs::write(&path, encode(image::ImageFormat::Jpeg)).unwrap();
        write(&path, &sample(), WriteMode::InFile).unwrap();

        let state = current_exif(Some(&std::fs::read(&path).unwrap())).unwrap();
        assert_eq!(
            state.date_time_original.as_deref(),
            Some("1987:06:05 14:03:09")
        );
        assert!(same_gps(state.gps, sample().gps));
        assert_eq!(state.description, sample().description);
    }

    #[test]
    fn partial_dates_go_to_xmp_only() {
        let metadata = WritableMetadata {
            date: Some(PartialDate::Decade { decade: 1950 }),
            ..Default::default()
        };
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("scan.jpg");
        std::fs::write(&path, encode(image::ImageFormat::Jpeg)).unwrap();
        write(&path, &metadata, WriteMode::InFile).unwrap();

        let bytes = std::fs::read(&path).unwrap();
        assert_eq!(
            super::super::read(&bytes).date,
            Some(PartialDate::Decade { decade: 1950 })
        );
        assert_eq!(current_exif(Some(&bytes)), None, "no EXIF block needed");
    }

    #[test]
    fn rewriting_keywords_only_leaves_exif_alone() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.jpg");
        std::fs::write(&path, encode(image::ImageFormat::Jpeg)).unwrap();
        let mut metadata = sample();
        write(&path, &metadata, WriteMode::InFile).unwrap();
        let exif_before = Jpeg::parse(&std::fs::read(&path).unwrap())
            .unwrap()
            .exif()
            .map(<[u8]>::to_vec);

        metadata.keywords.push("summer".into());
        write(&path, &metadata, WriteMode::InFile).unwrap();

        let bytes = std::fs::read(&path).unwrap();
        assert_eq!(
            Jpeg::parse(&bytes).unwrap().exif().map(<[u8]>::to_vec),
            exif_before
        );
        assert_eq!(
            super::super::read(&bytes).keywords,
            ["lake", "family", "summer"]
        );
    }

    #[test]
    fn clearing_values_removes_them() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.jpg");
        std::fs::write(&path, encode(image::ImageFormat::Jpeg)).unwrap();
        write(&path, &sample(), WriteMode::InFile).unwrap();
        write(&path, &WritableMetadata::default(), WriteMode::InFile).unwrap();

        let read = super::super::read(&std::fs::read(&path).unwrap());
        assert_eq!(read.gps, None);
        assert_eq!(read.description, None);
        assert!(read.keywords.is_empty());
        assert!(read.place.is_empty());
        // The EXIF date is still there, but the XMP "undated" marker takes priority.
        assert_eq!(read.date, None);
        let bytes = std::fs::read(&path).unwrap();
        assert!(
            current_exif(Some(&bytes))
                .unwrap()
                .date_time_original
                .is_some()
        );
    }

    #[test]
    fn sidecar_only_mode_never_touches_the_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.jpg");
        let bytes = encode(image::ImageFormat::Jpeg);
        std::fs::write(&path, &bytes).unwrap();

        let metadata = sample();
        let result = write(&path, &metadata, WriteMode::SidecarOnly).unwrap();

        assert_eq!(result.written_to, WrittenTo::Sidecar);
        assert_eq!(std::fs::read(&path).unwrap(), bytes);
        let sidecar = std::fs::read_to_string(sidecar_path(&path)).unwrap();
        let read = super::super::read_with_sidecar(&bytes, Some(&sidecar));
        assert!(WritableMetadata::from_metadata(&read).matches(&metadata));
    }

    #[test]
    fn tiff_falls_back_to_a_sidecar() {
        let bytes = encode(image::ImageFormat::Tiff);
        let metadata = sample();
        let (dir, result, read) = write_and_read("a.tif", &bytes, &metadata);
        assert_eq!(result.written_to, WrittenTo::Sidecar);
        assert_eq!(std::fs::read(dir.path().join("a.tif")).unwrap(), bytes);
        assert!(WritableMetadata::from_metadata(&read).matches(&metadata));
    }

    #[test]
    fn existing_sidecar_is_kept_in_sync() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.jpg");
        std::fs::write(&path, encode(image::ImageFormat::Jpeg)).unwrap();
        write(&path, &sample(), WriteMode::SidecarOnly).unwrap();

        let mut metadata = sample();
        metadata.description = Some("changed".into());
        write(&path, &metadata, WriteMode::InFile).unwrap();

        let sidecar = read_sidecar(&path).unwrap();
        let read = super::super::read_with_sidecar(&std::fs::read(&path).unwrap(), Some(&sidecar));
        assert_eq!(read.description.as_deref(), Some("changed"));
    }

    #[test]
    fn face_names_round_trip_without_touching_pixels() {
        let person = Uuid::nil();
        let metadata = WritableMetadata {
            faces: Some(vec![super::super::FaceRegion {
                name: Some("Paul".into()),
                person_id: Some(person),
                x: 0.1,
                y: 0.2,
                width: 0.3,
                height: 0.4,
            }]),
            person_names: Some(vec!["Paul".into()]),
            ..Default::default()
        };
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("face.jpg");
        let original = encode(image::ImageFormat::Jpeg);
        std::fs::write(&path, &original).unwrap();
        write(&path, &metadata, WriteMode::InFile).unwrap();
        let bytes = std::fs::read(&path).unwrap();
        let read = super::super::read(&bytes);
        assert_eq!(read.person_names, ["Paul"]);
        assert_eq!(read.faces.len(), 1);
        assert_eq!(read.faces[0].name.as_deref(), Some("Paul"));
        assert_eq!(read.faces[0].person_id, Some(person));
        assert!((read.faces[0].x - 0.1).abs() < 1e-4);
        assert!((read.faces[0].y - 0.2).abs() < 1e-4);
        let again = fingerprint_unchanged(&original, &bytes);
        assert!(again, "writing a face tag re-encoded the picture");
    }

    fn fingerprint_unchanged(before: &[u8], after: &[u8]) -> bool {
        crate::fingerprint::structural_image_hash(crate::formats::Format::Jpeg, before)
            == crate::fingerprint::structural_image_hash(crate::formats::Format::Jpeg, after)
    }

    #[test]
    fn normalization_trims_and_dedupes() {
        let metadata = WritableMetadata {
            date: PartialDate::month(2000, 1),
            time: Some(TimeOfDay {
                hour: 1,
                minute: 2,
                second: 3,
            }),
            description: Some("  ".into()),
            keywords: vec![" Lake ".into(), "lake".into(), "".into(), "Sun".into()],
            ..Default::default()
        }
        .normalized();
        assert_eq!(metadata.time, None);
        assert_eq!(metadata.description, None);
        assert_eq!(metadata.keywords, ["Lake", "Sun"]);
    }

    #[test]
    fn xmp_text_formats() {
        assert_eq!(xmp_date(PartialDate::Decade { decade: 1950 }, None), "1950");
        assert_eq!(
            xmp_date(PartialDate::month(1972, 7).unwrap(), None),
            "1972-07"
        );
        assert_eq!(xmp_coordinate(-0.5, 'N', 'S'), "0,30.000000S");
    }

    #[test]
    fn out_of_bounds_face_is_clamped_and_writes() {
        let person = Uuid::new_v4();
        let metadata = WritableMetadata {
            faces: Some(vec![crate::metadata::FaceRegion {
                name: Some("Xavier".into()),
                person_id: Some(person),
                x: 0.3,
                y: -0.05,
                width: 0.5,
                height: 1.1,
            }]),
            person_names: Some(vec!["Xavier".into()]),
            ..Default::default()
        };
        let cleaned = metadata.normalized();
        let face = &cleaned.faces.as_ref().unwrap()[0];
        assert!((face.y - 0.0).abs() < 1e-9);
        assert!((face.height - 1.0).abs() < 1e-9);
        let bytes = encode(image::ImageFormat::Jpeg);
        let (_dir, result, read) = write_and_read("bounds.jpg", &bytes, &cleaned);
        assert_eq!(result.written_to, WrittenTo::File);
        assert!(WritableMetadata::from_metadata(&read).matches(&cleaned));
        assert_eq!(read.person_names, ["Xavier"]);
        assert_eq!(read.faces.len(), 1);
    }
}
