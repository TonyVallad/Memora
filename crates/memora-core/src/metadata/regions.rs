//! MWG face regions and IPTC `PersonInImage`.
//!
//! Region `x` and `y` in the file are the centre of the box. Memora stores the top-left
//! corner. Only normalized boxes are read.

use quick_xml::Reader;
use quick_xml::XmlVersion;
use quick_xml::events::{BytesStart, Event};
use uuid::Uuid;

use super::FaceRegion;

const MWG: &str = "http://www.metadataworkinggroup.com/schemas/regions/";
const IPTC_EXT: &str = "http://iptc.org/std/Iptc4xmpExt/2008-02-29/";
const MEMORA: &str = "https://github.com/TonyVallad/Memora/ns/1.0/";

struct Frame {
    uri: String,
    local: String,
    name: Option<String>,
    person_id: Option<Uuid>,
    area: Option<(f64, f64, f64, f64)>,
}

pub fn parse(xml: &str) -> (Vec<FaceRegion>, Vec<String>) {
    let mut faces = Vec::new();
    let mut names = Vec::new();
    let mut reader = Reader::from_str(xml);
    let mut scopes: Vec<Vec<(String, String)>> = Vec::new();
    let mut stack: Vec<Frame> = Vec::new();
    let mut text = String::new();

    while let Ok(event) = reader.read_event() {
        match event {
            Event::Start(element) => {
                scopes.push(declarations(&element));
                stack.push(frame_of(&element, &scopes));
                text.clear();
            }
            Event::Empty(element) => {
                scopes.push(declarations(&element));
                let frame = frame_of(&element, &scopes);
                if let Some(region) = region_from(&stack, &frame) {
                    faces.push(region);
                }
                scopes.pop();
            }
            Event::Text(value) => text.push_str(&value.xml10_content()),
            Event::End(_) => {
                let in_person_list = stack.last().is_some_and(|frame| frame.local == "li")
                    && stack
                        .iter()
                        .any(|frame| frame.uri == IPTC_EXT && frame.local == "PersonInImage");
                if in_person_list {
                    let name = text.trim();
                    if !name.is_empty() {
                        names.push(name.to_owned());
                    }
                }
                stack.pop();
                scopes.pop();
                text.clear();
            }
            Event::Eof => break,
            _ => {}
        }
    }
    (faces, names)
}

fn region_from(stack: &[Frame], area: &Frame) -> Option<FaceRegion> {
    let (x, y, width, height) = area.area?;
    let in_range = |value: f64| (0.0..=1.5).contains(&value);
    if !in_range(x)
        || !in_range(y)
        || !in_range(width)
        || !in_range(height)
        || width <= 0.0
        || height <= 0.0
    {
        return None;
    }
    let owner = stack
        .iter()
        .rev()
        .find(|frame| frame.name.is_some() || frame.person_id.is_some());
    Some(FaceRegion {
        name: owner.and_then(|frame| frame.name.clone()),
        person_id: owner.and_then(|frame| frame.person_id),
        x: (x - width / 2.0).clamp(0.0, 1.0),
        y: (y - height / 2.0).clamp(0.0, 1.0),
        width: width.min(1.0),
        height: height.min(1.0),
    })
}

fn frame_of(element: &BytesStart<'_>, scopes: &[Vec<(String, String)>]) -> Frame {
    let (uri, local) = resolve(scopes, element.name().as_ref());
    Frame {
        uri,
        local,
        name: attribute(element, scopes, MWG, "Name"),
        person_id: attribute(element, scopes, MEMORA, "PersonId")
            .as_deref()
            .and_then(|text| Uuid::parse_str(text).ok()),
        area: area_of(element, scopes),
    }
}

fn area_of(
    element: &BytesStart<'_>,
    scopes: &[Vec<(String, String)>],
) -> Option<(f64, f64, f64, f64)> {
    let (_, local) = resolve(scopes, element.name().as_ref());
    if local != "Area" {
        return None;
    }
    Some((
        number_attr(element, scopes, "x")?,
        number_attr(element, scopes, "y")?,
        number_attr(element, scopes, "w")?,
        number_attr(element, scopes, "h")?,
    ))
}

fn number_attr(
    element: &BytesStart<'_>,
    scopes: &[Vec<(String, String)>],
    local: &str,
) -> Option<f64> {
    for attr in element.attributes().flatten() {
        let (_, name) = resolve(scopes, attr.key.as_ref());
        if name.eq_ignore_ascii_case(local)
            && let Ok(value) = attr.normalized_value(XmlVersion::Implicit1_0)
        {
            return value.parse().ok();
        }
    }
    None
}

fn attribute(
    element: &BytesStart<'_>,
    scopes: &[Vec<(String, String)>],
    uri: &str,
    local: &str,
) -> Option<String> {
    for attr in element.attributes().flatten() {
        let (attr_uri, name) = resolve(scopes, attr.key.as_ref());
        if attr_uri == uri
            && name == local
            && let Ok(value) = attr.normalized_value(XmlVersion::Implicit1_0)
        {
            let trimmed = value.trim();
            if !trimmed.is_empty() {
                return Some(trimmed.to_owned());
            }
        }
    }
    None
}

fn declarations(element: &BytesStart<'_>) -> Vec<(String, String)> {
    let mut declared = Vec::new();
    for attr in element.attributes().flatten() {
        let key = attr.key.as_ref();
        let prefix = if let Some(prefix) = key.strip_prefix("xmlns:") {
            Some(prefix.to_owned())
        } else if key == "xmlns" {
            Some(String::new())
        } else {
            None
        };
        if let Some(prefix) = prefix
            && let Ok(uri) = attr.normalized_value(XmlVersion::Implicit1_0)
        {
            declared.push((prefix, uri.into_owned()));
        }
    }
    declared
}

fn resolve(scopes: &[Vec<(String, String)>], name: &str) -> (String, String) {
    let (prefix, local) = match name.split_once(':') {
        Some((prefix, local)) => (prefix.to_owned(), local.to_owned()),
        None => (String::new(), name.to_owned()),
    };
    let uri = scopes
        .iter()
        .rev()
        .find_map(|scope| {
            scope
                .iter()
                .find(|(declared, _)| declared == &prefix)
                .map(|(_, uri)| uri.clone())
        })
        .unwrap_or_default();
    (uri, local)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_a_normalized_face_and_the_person_list() {
        let xml = r#"<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
            xmlns:mwg-rs="http://www.metadataworkinggroup.com/schemas/regions/"
            xmlns:stArea="http://ns.adobe.com/xmp/sType/Area#"
            xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"
            xmlns:memora="https://github.com/TonyVallad/Memora/ns/1.0/">
            <rdf:Description>
              <mwg-rs:Regions>
                <mwg-rs:RegionList>
                  <rdf:Bag>
                    <rdf:li>
                      <rdf:Description mwg-rs:Name="Paul" memora:PersonId="11111111-1111-1111-1111-111111111111">
                        <mwg-rs:Area stArea:x="0.5" stArea:y="0.4" stArea:w="0.2" stArea:h="0.2" stArea:unit="normalized"/>
                      </rdf:Description>
                    </rdf:li>
                  </rdf:Bag>
                </mwg-rs:RegionList>
              </mwg-rs:Regions>
              <Iptc4xmpExt:PersonInImage><rdf:Bag><rdf:li>Paul</rdf:li></rdf:Bag></Iptc4xmpExt:PersonInImage>
            </rdf:Description>
          </rdf:RDF>"#;
        let (faces, names) = parse(xml);
        assert_eq!(names, ["Paul"]);
        assert_eq!(faces.len(), 1);
        assert!((faces[0].x - 0.4).abs() < 1e-6);
        assert!((faces[0].y - 0.3).abs() < 1e-6);
        assert_eq!(faces[0].name.as_deref(), Some("Paul"));
        assert!(faces[0].person_id.is_some());
    }
}
