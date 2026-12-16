//! Reading metadata from picture files: EXIF (date, GPS, camera, orientation) and XMP
//! (description, keywords, partial dates). Reading never fails: missing or broken metadata
//! just leaves fields empty.

use std::io::Cursor;

use exif::{In, Tag, Value};
use quick_xml::events::Event;
use quick_xml::{Reader, XmlVersion};
use serde::Serialize;

use crate::dates::{PartialDate, TimeOfDay, parse_exif_datetime, parse_iso_date};

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct GpsPosition {
    pub latitude: f64,
    pub longitude: f64,
    pub altitude: Option<f64>,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct ImageMetadata {
    pub date: Option<PartialDate>,
    pub time: Option<TimeOfDay>,
    pub gps: Option<GpsPosition>,
    pub camera_make: Option<String>,
    pub camera_model: Option<String>,
    /// EXIF orientation (1–8).
    pub orientation: Option<u8>,
    pub description: Option<String>,
    pub keywords: Vec<String>,
}

pub fn read(bytes: &[u8]) -> ImageMetadata {
    let exif = read_exif(bytes);
    let xmp = find_xmp_packet(bytes).map(parse_xmp).unwrap_or_default();
    merge(exif, xmp)
}

/// EXIF wins for date/time (exact), XMP fills in what EXIF lacks.
fn merge(exif: ImageMetadata, xmp: XmpData) -> ImageMetadata {
    let (date, time) = match exif.date {
        Some(date) => (Some(date), exif.time),
        None => xmp.date.map_or((None, None), |(d, t)| (Some(d), t)),
    };
    ImageMetadata {
        date,
        time,
        description: exif.description.or(xmp.description),
        keywords: xmp.keywords,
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

    let datetime = [Tag::DateTimeOriginal, Tag::DateTimeDigitized, Tag::DateTime]
        .into_iter()
        .find_map(|tag| ascii(tag).as_deref().and_then(parse_exif_datetime));

    ImageMetadata {
        date: datetime.map(|(d, _)| d),
        time: datetime.and_then(|(_, t)| t),
        gps: read_gps(&exif),
        camera_make: ascii(Tag::Make),
        camera_model: ascii(Tag::Model),
        orientation: exif
            .get_field(Tag::Orientation, In::PRIMARY)
            .and_then(|f| f.value.get_uint(0))
            .and_then(|v| u8::try_from(v).ok())
            .filter(|v| (1..=8).contains(v)),
        description: ascii(Tag::ImageDescription),
        keywords: Vec::new(),
    }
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
    date: Option<(PartialDate, Option<TimeOfDay>)>,
    description: Option<String>,
    keywords: Vec<String>,
}

/// Finds the XMP packet anywhere in the file (JPEG APP1, PNG iTXt, WebP chunk, TIFF tag).
fn find_xmp_packet(bytes: &[u8]) -> Option<&str> {
    const START: &[u8] = b"<x:xmpmeta";
    const END: &[u8] = b"</x:xmpmeta>";
    let start = find(bytes, START)?;
    let end = start + find(&bytes[start..], END)? + END.len();
    std::str::from_utf8(&bytes[start..end]).ok()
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
    let mut stack: Vec<String> = Vec::new();
    let mut text = String::new();
    let mut date_text: Option<String> = None;

    loop {
        match reader.read_event() {
            Ok(Event::Start(e)) => {
                let name = e.name().as_ref().to_owned();
                if name == "rdf:Description" {
                    read_description_attributes(&e, &mut data, &mut date_text);
                }
                stack.push(name);
                text.clear();
            }
            Ok(Event::Empty(e)) => {
                if e.name().as_ref() == "rdf:Description" {
                    read_description_attributes(&e, &mut data, &mut date_text);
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
                        ("photoshop:DateCreated", _) => date_text = Some(value.to_owned()),
                        ("exif:DateTimeOriginal" | "xmp:CreateDate", _) if date_text.is_none() => {
                            date_text = Some(value.to_owned());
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
    data.date = date_text.as_deref().and_then(parse_iso_date);
    data
}

fn read_description_attributes(
    element: &quick_xml::events::BytesStart<'_>,
    data: &mut XmpData,
    date_text: &mut Option<String>,
) {
    for attr in element.attributes().flatten() {
        let Ok(value) = attr.normalized_value(XmlVersion::Implicit1_0) else {
            continue;
        };
        match attr.key.as_ref() {
            "photoshop:DateCreated" => *date_text = Some(value.into_owned()),
            "exif:DateTimeOriginal" | "xmp:CreateDate" if date_text.is_none() => {
                *date_text = Some(value.into_owned());
            }
            "dc:description" if data.description.is_none() => {
                data.description = Some(value.into_owned())
            }
            _ => {}
        }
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
    fn exif_date_takes_priority_over_xmp() {
        let exif = ImageMetadata {
            date: PartialDate::day(2023, 11, 15),
            ..Default::default()
        };
        let xmp = XmpData {
            date: Some((PartialDate::Year { year: 1955 }, None)),
            description: Some("from xmp".into()),
            keywords: vec!["k".into()],
        };
        let merged = merge(exif, xmp);
        assert_eq!(merged.date, PartialDate::day(2023, 11, 15));
        assert_eq!(merged.description.as_deref(), Some("from xmp"));
        assert_eq!(merged.keywords, ["k"]);
    }
}
