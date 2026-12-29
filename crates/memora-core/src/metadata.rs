//! Reading metadata from picture files: EXIF (date, GPS, camera, orientation) and XMP
//! (description, keywords, partial dates, place names), embedded or in a sidecar. Reading
//! never fails: missing or broken metadata just leaves fields empty.
//!
//! XMP takes priority over EXIF for the fields Memora writes, because XMP can hold partial
//! dates and is what Memora (and Lightroom, digiKam…) keep up to date. A sidecar's XMP takes
//! priority over the XMP embedded in the file.

pub(crate) mod exif_write;
mod jpeg;
mod png;
mod regions;
mod tiff;
mod webp;
mod write;
mod xmp_write;

use std::io::Cursor;
use std::path::{Path, PathBuf};

use exif::{In, Tag, Value};
use quick_xml::events::Event;
use quick_xml::{Reader, XmlVersion};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::dates::{PartialDate, TimeOfDay, parse_exif_datetime, parse_iso_date};

pub use write::{WritableMetadata, WriteMode, WriteResult, WrittenTo, write};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct GpsPosition {
    pub latitude: f64,
    pub longitude: f64,
    pub altitude: Option<f64>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaceName {
    /// Sublocation: a street, a building, "Grandma's house"…
    pub location: Option<String>,
    pub city: Option<String>,
    pub region: Option<String>,
    pub country: Option<String>,
}

impl PlaceName {
    pub fn is_empty(&self) -> bool {
        self.location.is_none()
            && self.city.is_none()
            && self.region.is_none()
            && self.country.is_none()
    }
}

/// How precise a saved location is. Absent in the database means exact.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LocationPrecision {
    Exact,
    City,
    Region,
    Country,
}

impl LocationPrecision {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Exact => "exact",
            Self::City => "city",
            Self::Region => "region",
            Self::Country => "country",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "exact" => Some(Self::Exact),
            "city" => Some(Self::City),
            "region" => Some(Self::Region),
            "country" => Some(Self::Country),
            _ => None,
        }
    }
}

impl GpsPosition {
    /// False for coordinates a reader would treat as missing, including 0, 0.
    pub fn is_usable(self) -> bool {
        (-90.0..=90.0).contains(&self.latitude)
            && (-180.0..=180.0).contains(&self.longitude)
            && !(self.latitude == 0.0 && self.longitude == 0.0)
    }
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct ImageMetadata {
    pub picture_id: Option<Uuid>,
    pub date: Option<PartialDate>,
    pub time: Option<TimeOfDay>,
    pub gps: Option<GpsPosition>,
    pub place: PlaceName,
    pub camera_make: Option<String>,
    pub camera_model: Option<String>,
    /// EXIF orientation (1–8).
    pub orientation: Option<u8>,
    pub description: Option<String>,
    pub keywords: Vec<String>,
    /// `memora:VersionKind` of this file (`original`, `colorized`…).
    pub version_kind: Option<String>,
    pub version_tool: Option<String>,
    pub version_notes: Option<String>,
    /// Face boxes already stored in the file, top-left, normalized.
    pub faces: Vec<FaceRegion>,
    /// Names from `PersonInImage`, which may include people without a box.
    pub person_names: Vec<String>,
}

/// One face box read from or written to a picture file.
#[derive(Debug, Clone, PartialEq)]
pub struct FaceRegion {
    pub name: Option<String>,
    pub person_id: Option<Uuid>,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

pub fn read(bytes: &[u8]) -> ImageMetadata {
    read_with_sidecar(bytes, None)
}

/// Reads the file's metadata, with the sidecar's XMP (if any) replacing the embedded XMP.
pub fn read_with_sidecar(bytes: &[u8], sidecar: Option<&str>) -> ImageMetadata {
    let exif = read_exif(bytes);
    let xmp = sidecar
        .and_then(find_xmp_packet_str)
        .or_else(|| find_xmp_packet(bytes))
        .map(parse_xmp)
        .unwrap_or_default();
    merge(exif, xmp)
}

/// Sidecars are named after the full file name (`IMG_1.jpg.xmp`), like digiKam and darktable,
/// so `IMG_1.jpg` and `IMG_1.png` don't share one.
pub fn sidecar_path(picture: &Path) -> PathBuf {
    let mut name = picture.file_name().unwrap_or_default().to_os_string();
    name.push(".xmp");
    picture.with_file_name(name)
}

/// Reads the picture's sidecar, if there is one: `IMG_1.jpg.xmp`, or Lightroom's `IMG_1.xmp`.
pub fn read_sidecar(picture: &Path) -> Option<String> {
    [sidecar_path(picture), picture.with_extension("xmp")]
        .into_iter()
        .filter(|path| path != picture)
        .find_map(|path| std::fs::read_to_string(path).ok())
}

/// Latest modification time (Unix milliseconds) of the picture and its sidecars, used to
/// notice changes made outside Memora without reading every file.
pub fn file_stamp(picture: &Path) -> Option<i64> {
    let modified = |path: &Path| {
        let time = std::fs::metadata(path).ok()?.modified().ok()?;
        let millis = time.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis();
        i64::try_from(millis).ok()
    };
    let file = modified(picture)?;
    let sidecars = [sidecar_path(picture), picture.with_extension("xmp")];
    Some(
        sidecars
            .iter()
            .filter(|p| p.as_path() != picture)
            .filter_map(|p| modified(p))
            .fold(file, i64::max),
    )
}

fn merge(exif: ImageMetadata, xmp: XmpData) -> ImageMetadata {
    let (date, time) = match xmp.date {
        Some((date, time)) => (Some(date), time),
        None if xmp.undated => (None, None),
        None => (exif.date, exif.time),
    };
    ImageMetadata {
        picture_id: xmp.picture_id,
        date,
        time,
        gps: xmp.gps.or(exif.gps),
        place: xmp.place,
        description: xmp.description.or(exif.description),
        keywords: xmp.keywords,
        version_kind: xmp.version_kind,
        version_tool: xmp.version_tool,
        version_notes: xmp.version_notes,
        faces: xmp.faces,
        person_names: xmp.person_names,
        ..exif
    }
}

fn read_exif(bytes: &[u8]) -> ImageMetadata {
    let exif = match exif::Reader::new().read_from_container(&mut Cursor::new(bytes)) {
        Ok(exif) => exif,
        Err(e) => {
            tracing::debug!(error = %e, "no readable EXIF");
            return ImageMetadata::default();
        }
    };
    let ascii = |tag| {
        exif.get_field(tag, In::PRIMARY)
            .and_then(|f| first_ascii(&f.value))
    };

    let (date, time) = exif_datetime(&exif);

    ImageMetadata {
        date,
        time,
        gps: read_gps(&exif),
        camera_make: ascii(Tag::Make),
        camera_model: ascii(Tag::Model),
        orientation: exif
            .get_field(Tag::Orientation, In::PRIMARY)
            .and_then(|f| f.value.get_uint(0))
            .and_then(|v| u8::try_from(v).ok())
            .filter(|v| (1..=8).contains(v)),
        description: ascii(Tag::ImageDescription),
        ..Default::default()
    }
}

/// Date and time from raw EXIF bytes, as embedded inside video streams.
pub fn exif_date(tiff: &[u8]) -> (Option<PartialDate>, Option<TimeOfDay>) {
    let exif = match exif::Reader::new().read_raw(tiff.to_vec()) {
        Ok(exif) => exif,
        Err(e) => {
            tracing::debug!(error = %e, "no readable EXIF in raw bytes");
            return (None, None);
        }
    };
    exif_datetime(&exif)
}

fn exif_datetime(exif: &exif::Exif) -> (Option<PartialDate>, Option<TimeOfDay>) {
    let ascii = |tag| {
        exif.get_field(tag, In::PRIMARY)
            .and_then(|f| first_ascii(&f.value))
    };
    let datetime = [Tag::DateTimeOriginal, Tag::DateTimeDigitized, Tag::DateTime]
        .into_iter()
        .find_map(|tag| ascii(tag).as_deref().and_then(parse_exif_datetime));
    (datetime.map(|(d, _)| d), datetime.and_then(|(_, t)| t))
}

fn read_gps(exif: &exif::Exif) -> Option<GpsPosition> {
    let coordinate = |value_tag, ref_tag, negative: &str| {
        let degrees = dms_to_degrees(&exif.get_field(value_tag, In::PRIMARY)?.value)?;
        let reference = exif
            .get_field(ref_tag, In::PRIMARY)
            .and_then(|f| first_ascii(&f.value));
        let sign = if reference.as_deref() == Some(negative) {
            -1.0
        } else {
            1.0
        };
        Some(degrees * sign)
    };
    let latitude = coordinate(Tag::GPSLatitude, Tag::GPSLatitudeRef, "S")?;
    let longitude = coordinate(Tag::GPSLongitude, Tag::GPSLongitudeRef, "W")?;
    if !(-90.0..=90.0).contains(&latitude) || !(-180.0..=180.0).contains(&longitude) {
        return None;
    }
    // Many cameras write 0,0 when they have no fix.
    if latitude == 0.0 && longitude == 0.0 {
        return None;
    }
    let altitude = exif
        .get_field(Tag::GPSAltitude, In::PRIMARY)
        .and_then(|f| match &f.value {
            Value::Rational(v) => v.first().map(|r| r.to_f64()),
            _ => None,
        });
    let below_sea = exif
        .get_field(Tag::GPSAltitudeRef, In::PRIMARY)
        .and_then(|f| f.value.get_uint(0))
        == Some(1);
    Some(GpsPosition {
        latitude,
        longitude,
        altitude: altitude.map(|a| if below_sea { -a } else { a }),
    })
}

fn dms_to_degrees(value: &Value) -> Option<f64> {
    let Value::Rational(parts) = value else {
        return None;
    };
    let [d, m, s] = parts.as_slice() else {
        return None;
    };
    let degrees = d.to_f64() + m.to_f64() / 60.0 + s.to_f64() / 3600.0;
    degrees.is_finite().then_some(degrees)
}

fn first_ascii(value: &Value) -> Option<String> {
    let Value::Ascii(parts) = value else {
        return None;
    };
    let text = String::from_utf8_lossy(parts.first()?);
    let trimmed = text.trim_matches(|c: char| c == '\0' || c.is_whitespace());
    (!trimmed.is_empty()).then(|| trimmed.to_owned())
}

#[derive(Debug, Default, PartialEq)]
struct XmpData {
    picture_id: Option<Uuid>,
    date: Option<(PartialDate, Option<TimeOfDay>)>,
    /// Marked as undated by Memora: any EXIF date is ignored.
    undated: bool,
    gps: Option<GpsPosition>,
    place: PlaceName,
    description: Option<String>,
    keywords: Vec<String>,
    version_kind: Option<String>,
    version_tool: Option<String>,
    version_notes: Option<String>,
    faces: Vec<FaceRegion>,
    person_names: Vec<String>,
}

/// Raw text of the simple (non-array) XMP properties Memora reads, by qualified name.
#[derive(Default)]
struct XmpProperties {
    date: Option<String>,
    exif_date: Option<String>,
    date_precision: Option<String>,
    latitude: Option<String>,
    longitude: Option<String>,
    altitude: Option<String>,
    altitude_ref: Option<String>,
}

impl XmpProperties {
    /// Stores a simple property; returns false if Memora doesn't read it.
    fn set(&mut self, name: &str, value: &str, data: &mut XmpData) -> bool {
        let value = value.trim();
        if value.is_empty() {
            return true;
        }
        let owned = Some(value.to_owned());
        match name {
            "photoshop:DateCreated" => self.date = owned,
            "exif:DateTimeOriginal" => self.exif_date = owned,
            "memora:DatePrecision" => self.date_precision = owned,
            "exif:GPSLatitude" => self.latitude = owned,
            "exif:GPSLongitude" => self.longitude = owned,
            "exif:GPSAltitude" => self.altitude = owned,
            "exif:GPSAltitudeRef" => self.altitude_ref = owned,
            "memora:PictureId" => data.picture_id = Uuid::parse_str(value).ok(),
            "memora:VersionKind" => data.version_kind = owned,
            "memora:VersionTool" => data.version_tool = owned,
            "memora:VersionNotes" => data.version_notes = owned,
            "Iptc4xmpCore:Location" => data.place.location = owned,
            "photoshop:City" => data.place.city = owned,
            "photoshop:State" => data.place.region = owned,
            "photoshop:Country" => data.place.country = owned,
            "dc:description" if data.description.is_none() => data.description = owned,
            _ => return false,
        }
        true
    }

    fn finish(self, data: &mut XmpData) {
        data.undated = self.date_precision.as_deref() == Some("unknown");
        let date_text = self.date.or(self.exif_date).filter(|_| !data.undated);
        data.date = date_text
            .as_deref()
            .and_then(parse_iso_date)
            .map(
                |(date, time)| match (date, self.date_precision.as_deref()) {
                    (PartialDate::Year { year }, Some("decade")) => (
                        PartialDate::Decade {
                            decade: year - year.rem_euclid(10),
                        },
                        None,
                    ),
                    _ => (date, time),
                },
            );
        data.gps = xmp_gps(
            self.latitude.as_deref(),
            self.longitude.as_deref(),
            self.altitude.as_deref(),
            self.altitude_ref.as_deref(),
        );
    }
}

fn xmp_gps(
    latitude: Option<&str>,
    longitude: Option<&str>,
    altitude: Option<&str>,
    altitude_ref: Option<&str>,
) -> Option<GpsPosition> {
    let latitude = parse_xmp_coordinate(latitude?, 'N', 'S')?;
    let longitude = parse_xmp_coordinate(longitude?, 'E', 'W')?;
    if !(-90.0..=90.0).contains(&latitude) || !(-180.0..=180.0).contains(&longitude) {
        return None;
    }
    let altitude = altitude
        .and_then(parse_rational_text)
        .map(|a| if altitude_ref == Some("1") { -a } else { a });
    Some(GpsPosition {
        latitude,
        longitude,
        altitude,
    })
}

/// Parses an XMP GPS coordinate: `DDD,MM.mmmK` or `DDD,MM,SSK`, K being the direction.
fn parse_xmp_coordinate(text: &str, positive: char, negative: char) -> Option<f64> {
    let text = text.trim();
    let direction = text.chars().last()?.to_ascii_uppercase();
    let sign = match direction {
        d if d == positive => 1.0,
        d if d == negative => -1.0,
        _ => return None,
    };
    let numbers = &text[..text.len() - 1];
    let parts: Vec<f64> = numbers
        .split(',')
        .map(|p| p.trim().parse::<f64>().ok())
        .collect::<Option<_>>()?;
    let degrees = match parts.as_slice() {
        [d, m] => d + m / 60.0,
        [d, m, s] => d + m / 60.0 + s / 3600.0,
        _ => return None,
    };
    degrees.is_finite().then_some(sign * degrees)
}

/// Parses `"3500/100"` or `"35"`.
fn parse_rational_text(text: &str) -> Option<f64> {
    let value = match text.split_once('/') {
        Some((n, d)) => n.trim().parse::<f64>().ok()? / d.trim().parse::<f64>().ok()?,
        None => text.trim().parse().ok()?,
    };
    value.is_finite().then_some(value)
}

/// Finds the XMP packet anywhere in the file (JPEG APP1, PNG iTXt, WebP chunk, TIFF tag).
fn find_xmp_packet(bytes: &[u8]) -> Option<&str> {
    const START: &[u8] = b"<x:xmpmeta";
    const END: &[u8] = b"</x:xmpmeta>";
    let start = find(bytes, START)?;
    let end = start + find(&bytes[start..], END)? + END.len();
    std::str::from_utf8(&bytes[start..end]).ok()
}

fn find_xmp_packet_str(text: &str) -> Option<&str> {
    find_xmp_packet(text.as_bytes())
}

fn find(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    haystack.windows(needle.len()).position(|w| w == needle)
}

/// Extracts the few XMP properties Memora reads. Simple properties may appear as attributes
/// of `rdf:Description` or as child elements; both are handled.
fn parse_xmp(xml: &str) -> XmpData {
    // Text isn't trimmed per event: entities like `&amp;` split text into several events,
    // and trimming each would eat the spaces around them. Values are trimmed when complete.
    let mut reader = Reader::from_str(xml);

    let mut data = XmpData::default();
    let mut properties = XmpProperties::default();
    let mut stack: Vec<String> = Vec::new();
    let mut text = String::new();

    loop {
        match reader.read_event() {
            Ok(Event::Start(e)) => {
                let name = e.name().as_ref().to_owned();
                if name == "rdf:Description" {
                    read_description_attributes(&e, &mut properties, &mut data);
                }
                stack.push(name);
                text.clear();
            }
            Ok(Event::Empty(e)) => {
                if e.name().as_ref() == "rdf:Description" {
                    read_description_attributes(&e, &mut properties, &mut data);
                }
            }
            Ok(Event::Text(t)) => text.push_str(&t.xml10_content()),
            Ok(Event::CData(t)) => text.push_str(&t.xml10_content()),
            Ok(Event::GeneralRef(r)) => text.push_str(&resolve_entity(&r)),
            Ok(Event::End(_)) => {
                let closed = stack.pop().unwrap_or_default();
                let parent = stack
                    .iter()
                    .rev()
                    .find(|n| !n.starts_with("rdf:"))
                    .map(String::as_str);
                let value = text.trim();
                if !value.is_empty() {
                    match (closed.as_str(), parent) {
                        ("rdf:li", Some("dc:subject")) => data.keywords.push(value.to_owned()),
                        ("rdf:li", Some("dc:description")) if data.description.is_none() => {
                            data.description = Some(value.to_owned());
                        }
                        (name, _) if !name.starts_with("rdf:") => {
                            properties.set(name, value, &mut data);
                        }
                        _ => {}
                    }
                }
                text.clear();
            }
            Ok(Event::Eof) => break,
            Ok(_) => {}
            Err(e) => {
                tracing::debug!(error = %e, "invalid XMP");
                break;
            }
        }
    }
    properties.finish(&mut data);
    let (faces, names) = regions::parse(xml);
    data.faces = faces;
    data.person_names = names;
    data
}

fn read_description_attributes(
    element: &quick_xml::events::BytesStart<'_>,
    properties: &mut XmpProperties,
    data: &mut XmpData,
) {
    for attr in element.attributes().flatten() {
        let Ok(value) = attr.normalized_value(XmlVersion::Implicit1_0) else {
            continue;
        };
        properties.set(attr.key.as_ref(), &value, data);
    }
}

fn resolve_entity(entity: &quick_xml::events::BytesRef<'_>) -> String {
    if let Ok(Some(c)) = entity.resolve_char_ref() {
        return c.to_string();
    }
    match &**entity {
        "amp" => "&",
        "lt" => "<",
        "gt" => ">",
        "quot" => "\"",
        "apos" => "'",
        _ => "",
    }
    .to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    const XMP: &str = r#"<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" photoshop:DateCreated="1955">
   <dc:description><rdf:Alt><rdf:li xml:lang="x-default">Paul &amp; Marie's wedding</rdf:li></rdf:Alt></dc:description>
   <dc:subject><rdf:Bag><rdf:li>wedding</rdf:li><rdf:li>family</rdf:li></rdf:Bag></dc:subject>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>"#;

    #[test]
    fn reads_xmp_description_keywords_and_partial_date() {
        let data = parse_xmp(find_xmp_packet(XMP.as_bytes()).unwrap());
        assert_eq!(data.description.as_deref(), Some("Paul & Marie's wedding"));
        assert_eq!(data.keywords, ["wedding", "family"]);
        assert_eq!(data.date, Some((PartialDate::Year { year: 1955 }, None)));
    }

    #[test]
    fn finds_xmp_inside_other_bytes() {
        let mut bytes = vec![0xFF, 0xD8, 0xFF, 0xE1, 0, 0];
        bytes.extend(XMP.as_bytes());
        bytes.extend([0xFF, 0xD9]);
        assert!(find_xmp_packet(&bytes).is_some());
    }

    #[test]
    fn file_without_metadata_gives_empty_result() {
        assert_eq!(read(b"not an image"), ImageMetadata::default());
    }

    #[test]
    fn xmp_takes_priority_over_exif() {
        // A scan: EXIF holds the scanning date, XMP the real (partial) date.
        let exif = ImageMetadata {
            date: PartialDate::day(2023, 11, 15),
            description: Some("OLYMPUS DIGITAL CAMERA".into()),
            camera_model: Some("Scanner".into()),
            ..Default::default()
        };
        let xmp = XmpData {
            date: Some((PartialDate::Year { year: 1955 }, None)),
            description: Some("from xmp".into()),
            keywords: vec!["k".into()],
            ..Default::default()
        };
        let merged = merge(exif, xmp);
        assert_eq!(merged.date, Some(PartialDate::Year { year: 1955 }));
        assert_eq!(merged.description.as_deref(), Some("from xmp"));
        assert_eq!(merged.keywords, ["k"]);
        assert_eq!(merged.camera_model.as_deref(), Some("Scanner"));
    }

    #[test]
    fn exif_date_is_used_without_xmp_date() {
        let exif = ImageMetadata {
            date: PartialDate::day(2023, 11, 15),
            ..Default::default()
        };
        let merged = merge(exif, XmpData::default());
        assert_eq!(merged.date, PartialDate::day(2023, 11, 15));
    }

    #[test]
    fn reads_place_gps_id_and_decade() {
        let xml = r#"<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" memora:PictureId="5f0c1a6e-3d6e-4a53-9b51-0d4b1f7f2a10"
      memora:DatePrecision="decade" photoshop:DateCreated="1957">
   <photoshop:City>Vittel</photoshop:City>
   <photoshop:Country>France</photoshop:Country>
   <Iptc4xmpCore:Location>Grand Hôtel</Iptc4xmpCore:Location>
   <exif:GPSLatitude>48,12.3000N</exif:GPSLatitude>
   <exif:GPSLongitude>5,56,30W</exif:GPSLongitude>
   <exif:GPSAltitude>3500/10</exif:GPSAltitude>
   <exif:GPSAltitudeRef>1</exif:GPSAltitudeRef>
  </rdf:Description></rdf:RDF></x:xmpmeta>"#;
        let data = parse_xmp(xml);
        assert_eq!(
            data.date,
            Some((PartialDate::Decade { decade: 1950 }, None))
        );
        assert_eq!(data.place.city.as_deref(), Some("Vittel"));
        assert_eq!(data.place.country.as_deref(), Some("France"));
        assert_eq!(data.place.location.as_deref(), Some("Grand Hôtel"));
        assert_eq!(data.place.region, None);
        assert!(data.picture_id.is_some());
        let gps = data.gps.unwrap();
        assert!((gps.latitude - 48.205).abs() < 1e-9);
        assert!((gps.longitude + (5.0 + 56.0 / 60.0 + 30.0 / 3600.0)).abs() < 1e-9);
        assert_eq!(gps.altitude, Some(-350.0));
    }

    #[test]
    fn xmp_create_date_is_not_a_date_taken() {
        // Scanners write the scanning date there.
        let xml = r#"<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmp:CreateDate="2024-01-02T10:00:00"/></rdf:RDF></x:xmpmeta>"#;
        assert_eq!(parse_xmp(xml).date, None);
    }

    #[test]
    fn sidecar_xmp_replaces_embedded_xmp() {
        let sidecar = XMP.replace("1955", "1972-07");
        let metadata = read_with_sidecar(XMP.as_bytes(), Some(&sidecar));
        assert_eq!(metadata.date, PartialDate::month(1972, 7));
    }

    #[test]
    fn sidecar_is_named_after_the_full_file_name() {
        assert_eq!(
            sidecar_path(Path::new("2023/IMG_1.jpg")),
            Path::new("2023/IMG_1.jpg.xmp")
        );
    }
}
