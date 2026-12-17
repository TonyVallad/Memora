//! Merging Memora's properties into an XMP packet.
//!
//! The existing packet is copied byte for byte, except for the properties Memora manages:
//! they are removed wherever they are (attribute or element form, any prefix) and written
//! again in a separate `rdf:Description`. Properties from other software are kept.

use quick_xml::Reader;
use quick_xml::events::{BytesStart, Event};

use super::FaceRegion;
use super::write::EmbedError;

const RDF: &str = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
const DC: &str = "http://purl.org/dc/elements/1.1/";
const PHOTOSHOP: &str = "http://ns.adobe.com/photoshop/1.0/";
const EXIF: &str = "http://ns.adobe.com/exif/1.0/";
const IPTC_CORE: &str = "http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/";
const IPTC_EXT: &str = "http://iptc.org/std/Iptc4xmpExt/2008-02-29/";
const MWG: &str = "http://www.metadataworkinggroup.com/schemas/regions/";
const ST_AREA: &str = "http://ns.adobe.com/xmp/sType/Area#";
/// Must never change: files written by Memora are recognized by it.
pub const MEMORA: &str = "https://github.com/TonyVallad/Memora/ns/1.0/";

const MANAGED: &[(&str, &str)] = &[
    (DC, "description"),
    (DC, "subject"),
    (PHOTOSHOP, "DateCreated"),
    (PHOTOSHOP, "City"),
    (PHOTOSHOP, "State"),
    (PHOTOSHOP, "Country"),
    (IPTC_CORE, "Location"),
    (EXIF, "DateTimeOriginal"),
    (EXIF, "GPSVersionID"),
    (EXIF, "GPSLatitude"),
    (EXIF, "GPSLongitude"),
    (EXIF, "GPSAltitude"),
    (EXIF, "GPSAltitudeRef"),
    (MEMORA, "PictureId"),
    (MEMORA, "DatePrecision"),
    (MEMORA, "VersionKind"),
    (MEMORA, "VersionTool"),
    (MEMORA, "VersionNotes"),
    (MWG, "Regions"),
    (IPTC_EXT, "PersonInImage"),
];

/// The XMP values Memora writes, already formatted as XMP text.
#[derive(Debug, Default, PartialEq)]
pub struct XmpValues {
    pub picture_id: Option<String>,
    pub date: Option<String>,
    pub date_precision: Option<&'static str>,
    pub description: Option<String>,
    pub keywords: Vec<String>,
    pub latitude: Option<String>,
    pub longitude: Option<String>,
    pub altitude: Option<String>,
    pub altitude_ref: Option<&'static str>,
    pub location: Option<String>,
    pub city: Option<String>,
    pub region: Option<String>,
    pub country: Option<String>,
    pub version_kind: Option<String>,
    pub version_tool: Option<String>,
    pub version_notes: Option<String>,
    pub faces: Vec<FaceRegion>,
    pub person_names: Vec<String>,
}

/// Merges `values` into `existing`, or creates a new packet with `padding` bytes of
/// whitespace (so other software can edit it in place).
pub fn merge(
    existing: Option<&str>,
    values: &XmpValues,
    padding: usize,
) -> Result<String, EmbedError> {
    let description = description_element(values);
    match existing {
        Some(xml) => replace_managed(xml, description.as_deref()),
        None => Ok(new_packet(description.as_deref(), padding)),
    }
}

type Name = (String, String);

/// Copies `xml`, removing managed properties and inserting `description` before `</rdf:RDF>`.
fn replace_managed(xml: &str, description: Option<&str>) -> Result<String, EmbedError> {
    let mut reader = Reader::from_str(xml);
    let mut out = String::with_capacity(xml.len() + 1024);
    let mut scopes: Vec<Vec<(String, String)>> = Vec::new();
    let mut open: Vec<Name> = Vec::new();
    // Output position and "has kept content" of the open top-level descriptions.
    let mut descriptions: Vec<(usize, bool)> = Vec::new();
    let mut skip_from: Option<usize> = None;
    let mut found_rdf = false;
    let mut last = 0;

    loop {
        let event = reader.read_event().map_err(|_| EmbedError::InvalidXmp)?;
        let position = reader.buffer_position() as usize;
        let raw = &xml[last..position];
        last = position;

        match event {
            Event::Start(e) | Event::Empty(e) => {
                let is_empty = raw.trim_end().ends_with("/>");
                scopes.push(declarations(&e));
                let name = resolve(&scopes, e.name().as_ref(), true);
                let top_description =
                    is_rdf(&name, "Description") && open.last().is_some_and(|p| is_rdf(p, "RDF"));
                let parent_is_top = match open.as_slice() {
                    [.., grandparent, parent] => {
                        is_rdf(parent, "Description") && is_rdf(grandparent, "RDF")
                    }
                    _ => false,
                };

                if skip_from.is_none() && parent_is_top && is_managed(&name) {
                    skip_from = Some(open.len());
                } else if skip_from.is_none() {
                    if parent_is_top && let Some(top) = descriptions.last_mut() {
                        top.1 = true;
                    }
                    if top_description {
                        let (tag, has_content) = rewrite_description(&e, &scopes, is_empty);
                        if has_content || !is_empty {
                            let mark = out.len();
                            out.push_str(&tag);
                            if !is_empty {
                                descriptions.push((mark, has_content));
                            }
                        }
                    } else {
                        out.push_str(raw);
                    }
                }

                if is_empty {
                    if skip_from == Some(open.len()) {
                        skip_from = None;
                    }
                    scopes.pop();
                } else {
                    open.push(name);
                }
            }
            Event::End(_) => {
                let name = open.pop().ok_or(EmbedError::InvalidXmp)?;
                scopes.pop();
                if let Some(depth) = skip_from {
                    if depth == open.len() {
                        skip_from = None;
                    }
                    continue;
                }
                let closes_top =
                    is_rdf(&name, "Description") && open.last().is_some_and(|p| is_rdf(p, "RDF"));
                if closes_top {
                    let (mark, has_content) = descriptions.pop().ok_or(EmbedError::InvalidXmp)?;
                    if !has_content {
                        out.truncate(mark);
                        out.truncate(out.trim_end().len());
                        continue;
                    }
                }
                if is_rdf(&name, "RDF") && !found_rdf {
                    found_rdf = true;
                    if let Some(description) = description {
                        out.truncate(out.trim_end().len());
                        out.push('\n');
                        out.push_str(description);
                        out.push('\n');
                    }
                }
                out.push_str(raw);
            }
            Event::Eof => break,
            _ => {
                if skip_from.is_none() {
                    out.push_str(raw);
                }
            }
        }
    }

    if !found_rdf {
        return Err(EmbedError::InvalidXmp);
    }
    Ok(out)
}

/// Rebuilds a top-level `rdf:Description` start tag without managed attributes. Also says
/// whether it still holds properties (attributes other than namespaces and `rdf:about`).
fn rewrite_description(
    element: &BytesStart<'_>,
    scopes: &[Vec<(String, String)>],
    is_empty: bool,
) -> (String, bool) {
    let mut tag = format!("<{}", element.name().as_ref());
    let mut has_content = false;
    for attr in element.attributes().flatten() {
        let key: &str = attr.key.as_ref();
        let is_declaration = key == "xmlns" || key.starts_with("xmlns:");
        if !is_declaration {
            let name = resolve(scopes, key, false);
            if is_managed(&name) {
                continue;
            }
            if !is_rdf(&name, "about") {
                has_content = true;
            }
        }
        let value: &str = &attr.value;
        let quote = if value.contains('"') { '\'' } else { '"' };
        tag.push_str(&format!(" {key}={quote}{value}{quote}"));
    }
    tag.push_str(if is_empty { "/>" } else { ">" });
    (tag, has_content)
}

fn declarations(element: &BytesStart<'_>) -> Vec<(String, String)> {
    element
        .attributes()
        .flatten()
        .filter_map(|attr| {
            let key: &str = attr.key.as_ref();
            let prefix = match key {
                "xmlns" => "",
                _ => key.strip_prefix("xmlns:")?,
            };
            Some((prefix.to_owned(), attr.value.to_string()))
        })
        .collect()
}

/// Namespace URI and local name. Unprefixed attributes have no namespace.
fn resolve(scopes: &[Vec<(String, String)>], qualified: &str, is_element: bool) -> Name {
    let (prefix, local) = match qualified.split_once(':') {
        Some((prefix, local)) => (prefix, local),
        None if is_element => ("", qualified),
        None => return (String::new(), qualified.to_owned()),
    };
    let uri = scopes
        .iter()
        .rev()
        .flat_map(|scope| scope.iter().rev())
        .find(|(p, _)| p == prefix)
        .map(|(_, uri)| uri.clone())
        .unwrap_or_default();
    (uri, local.to_owned())
}

fn is_rdf(name: &Name, local: &str) -> bool {
    name.0 == RDF && name.1 == local
}

fn is_managed(name: &Name) -> bool {
    MANAGED
        .iter()
        .any(|(ns, local)| name.0 == *ns && name.1 == *local)
}

fn new_packet(description: Option<&str>, padding: usize) -> String {
    let mut packet = format!(
        "<?xpacket begin=\"\u{FEFF}\" id=\"W5M0MpCehiHzreSzNTczkc9d\"?>\n\
         <x:xmpmeta xmlns:x=\"adobe:ns:meta/\">\n <rdf:RDF xmlns:rdf=\"{RDF}\">\n"
    );
    if let Some(description) = description {
        packet.push_str(description);
        packet.push('\n');
    }
    packet.push_str(" </rdf:RDF>\n</x:xmpmeta>\n");
    let line = format!("{}\n", " ".repeat(99));
    for _ in 0..padding.div_ceil(line.len()) {
        packet.push_str(&line);
    }
    packet.push_str("<?xpacket end=\"w\"?>");
    packet
}

/// Memora's `rdf:Description`, or `None` if there is nothing to write.
fn description_element(v: &XmpValues) -> Option<String> {
    let mut body = String::new();
    let mut simple = |name: &str, value: Option<&str>| {
        if let Some(value) = value {
            body.push_str(&format!("   <{name}>{}</{name}>\n", escape(value)));
        }
    };
    simple("memora:PictureId", v.picture_id.as_deref());
    simple("memora:VersionKind", v.version_kind.as_deref());
    simple("memora:VersionTool", v.version_tool.as_deref());
    simple("memora:VersionNotes", v.version_notes.as_deref());
    simple("photoshop:DateCreated", v.date.as_deref());
    simple("memora:DatePrecision", v.date_precision);
    simple("exif:GPSLatitude", v.latitude.as_deref());
    simple("exif:GPSLongitude", v.longitude.as_deref());
    simple("exif:GPSAltitude", v.altitude.as_deref());
    simple("exif:GPSAltitudeRef", v.altitude_ref);
    simple("Iptc4xmpCore:Location", v.location.as_deref());
    simple("photoshop:City", v.city.as_deref());
    simple("photoshop:State", v.region.as_deref());
    simple("photoshop:Country", v.country.as_deref());
    if let Some(description) = &v.description {
        body.push_str(&format!(
            "   <dc:description><rdf:Alt><rdf:li xml:lang=\"x-default\">{}</rdf:li></rdf:Alt></dc:description>\n",
            escape(description)
        ));
    }
    if !v.keywords.is_empty() {
        body.push_str("   <dc:subject><rdf:Bag>");
        for keyword in &v.keywords {
            body.push_str(&format!("<rdf:li>{}</rdf:li>", escape(keyword)));
        }
        body.push_str("</rdf:Bag></dc:subject>\n");
    }
    if !v.person_names.is_empty() {
        body.push_str("   <Iptc4xmpExt:PersonInImage><rdf:Bag>");
        for name in &v.person_names {
            body.push_str(&format!("<rdf:li>{}</rdf:li>", escape(name)));
        }
        body.push_str("</rdf:Bag></Iptc4xmpExt:PersonInImage>\n");
    }
    if !v.faces.is_empty() {
        body.push_str("   <mwg-rs:Regions><mwg-rs:RegionList><rdf:Bag>\n");
        for face in &v.faces {
            let name = face.name.as_deref().unwrap_or("");
            let person = face
                .person_id
                .map(|id| format!(" memora:PersonId=\"{}\"", id))
                .unwrap_or_default();
            let (x, y) = (face.x + face.width / 2.0, face.y + face.height / 2.0);
            body.push_str(&format!(
                "    <rdf:li><rdf:Description mwg-rs:Name=\"{}\" mwg-rs:Type=\"Face\"{person}><mwg-rs:Area stArea:x=\"{x:.6}\" stArea:y=\"{y:.6}\" stArea:w=\"{:.6}\" stArea:h=\"{:.6}\" stArea:unit=\"normalized\"/></rdf:Description></rdf:li>\n",
                escape(name),
                face.width,
                face.height,
            ));
        }
        body.push_str("   </rdf:Bag></mwg-rs:RegionList></mwg-rs:Regions>\n");
    }
    if body.is_empty() {
        return None;
    }
    let face_ns = if v.faces.is_empty() && v.person_names.is_empty() {
        String::new()
    } else {
        format!(
            "\n    xmlns:Iptc4xmpExt=\"{IPTC_EXT}\"\n    xmlns:mwg-rs=\"{MWG}\"\n    xmlns:stArea=\"{ST_AREA}\""
        )
    };
    Some(format!(
        "  <rdf:Description rdf:about=\"\"\n    xmlns:rdf=\"{RDF}\"\n    xmlns:dc=\"{DC}\"\n    \
         xmlns:photoshop=\"{PHOTOSHOP}\"\n    xmlns:exif=\"{EXIF}\"\n    \
         xmlns:Iptc4xmpCore=\"{IPTC_CORE}\"\n    xmlns:memora=\"{MEMORA}\"{face_ns}>\n{body}  </rdf:Description>"
    ))
}

fn escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            _ => out.push(c),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::metadata::parse_xmp;

    const LIGHTROOM: &str = r#"<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:ps="http://ns.adobe.com/photoshop/1.0/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmp:Rating="4" ps:DateCreated="2001-01-01">
   <dc:subject><rdf:Bag><rdf:li>old</rdf:li></rdf:Bag></dc:subject>
   <dc:creator><rdf:Seq><rdf:li>Grandpa</rdf:li></rdf:Seq></dc:creator>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>"#;

    fn values() -> XmpValues {
        XmpValues {
            date: Some("1972-07".into()),
            keywords: vec!["lake".into(), "Tom & Jerry".into()],
            city: Some("Annecy".into()),
            ..Default::default()
        }
    }

    #[test]
    fn keeps_other_properties_and_replaces_managed_ones() {
        let merged = merge(Some(LIGHTROOM), &values(), 0).unwrap();

        assert!(merged.contains(r#"xmp:Rating="4""#));
        assert!(merged.contains("<rdf:li>Grandpa</rdf:li>"));
        assert!(
            !merged.contains("2001-01-01"),
            "managed attribute with another prefix removed"
        );
        assert!(!merged.contains("<rdf:li>old</rdf:li>"));
        let data = parse_xmp(&merged);
        assert_eq!(data.keywords, ["lake", "Tom & Jerry"]);
        assert_eq!(data.place.city.as_deref(), Some("Annecy"));
        assert_eq!(
            data.date,
            Some((crate::dates::PartialDate::month(1972, 7).unwrap(), None))
        );
    }

    #[test]
    fn merging_twice_does_not_accumulate_descriptions() {
        let once = merge(Some(LIGHTROOM), &values(), 0).unwrap();
        let twice = merge(Some(&once), &values(), 0).unwrap();
        assert_eq!(once, twice);
        assert_eq!(twice.matches("xmlns:memora").count(), 1);
    }

    #[test]
    fn clearing_everything_removes_memora_description() {
        let once = merge(Some(LIGHTROOM), &values(), 0).unwrap();
        let cleared = merge(Some(&once), &XmpValues::default(), 0).unwrap();
        assert!(!cleared.contains("xmlns:memora"));
        assert!(cleared.contains("<rdf:li>Grandpa</rdf:li>"));
    }

    #[test]
    fn new_packet_is_readable_and_padded() {
        let packet = merge(None, &values(), 2048).unwrap();
        assert!(packet.len() > 2048);
        assert!(packet.starts_with("<?xpacket"));
        assert_eq!(parse_xmp(&packet).keywords, ["lake", "Tom & Jerry"]);
    }

    #[test]
    fn invalid_xml_is_an_error() {
        assert!(merge(Some("<x:xmpmeta><rdf:RDF></x:xmpmeta>"), &values(), 0).is_err());
        assert!(merge(Some("<x:xmpmeta/>"), &values(), 0).is_err());
    }
}
