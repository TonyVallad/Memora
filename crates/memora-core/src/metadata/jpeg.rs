//! JPEG segment editing: replaces or inserts the EXIF and XMP APP1 segments and copies
//! everything else, including the compressed image data, unchanged.

use std::borrow::Cow;

use super::write::EmbedError;

const EXIF_HEADER: &[u8] = b"Exif\0\0";
const XMP_HEADER: &[u8] = b"http://ns.adobe.com/xap/1.0/\0";
const APP0: u8 = 0xE0;
const APP1: u8 = 0xE1;
const SOS: u8 = 0xDA;
const EOI: u8 = 0xD9;
/// A segment's length field (2 bytes) counts itself.
const MAX_PAYLOAD: usize = u16::MAX as usize - 2;

struct Segment<'a> {
    marker: u8,
    payload: &'a [u8],
}

pub struct Jpeg<'a> {
    segments: Vec<Segment<'a>>,
    /// From the start-of-scan marker to the end of the file.
    rest: &'a [u8],
}

impl<'a> Jpeg<'a> {
    pub fn parse(bytes: &'a [u8]) -> Result<Self, EmbedError> {
        if !bytes.starts_with(&[0xFF, 0xD8]) {
            return Err(EmbedError::Malformed("JPEG"));
        }
        let mut segments = Vec::new();
        let mut pos = 2;
        loop {
            if bytes.get(pos) != Some(&0xFF) {
                return Err(EmbedError::Malformed("JPEG"));
            }
            while bytes.get(pos + 1) == Some(&0xFF) {
                pos += 1;
            }
            let marker = *bytes.get(pos + 1).ok_or(EmbedError::Malformed("JPEG"))?;
            if marker == SOS || marker == EOI {
                return Ok(Self {
                    segments,
                    rest: &bytes[pos..],
                });
            }
            let length = bytes
                .get(pos + 2..pos + 4)
                .map(|b| u16::from_be_bytes([b[0], b[1]]) as usize)
                .filter(|&len| len >= 2)
                .ok_or(EmbedError::Malformed("JPEG"))?;
            let payload = bytes
                .get(pos + 4..pos + 2 + length)
                .ok_or(EmbedError::Malformed("JPEG"))?;
            segments.push(Segment { marker, payload });
            pos += 2 + length;
        }
    }

    fn app1_with(&self, header: &[u8]) -> Option<usize> {
        self.segments
            .iter()
            .position(|s| s.marker == APP1 && s.payload.starts_with(header))
    }

    /// The EXIF block (TIFF structure), without the `Exif` header.
    pub fn exif(&self) -> Option<&'a [u8]> {
        self.app1_with(EXIF_HEADER)
            .map(|i| &self.segments[i].payload[EXIF_HEADER.len()..])
    }

    pub fn xmp(&self) -> Option<&'a str> {
        self.app1_with(XMP_HEADER)
            .and_then(|i| std::str::from_utf8(&self.segments[i].payload[XMP_HEADER.len()..]).ok())
    }

    /// Rebuilds the file with a new EXIF block and XMP packet. `None` keeps what's there.
    pub fn rebuild(&self, exif: Option<&[u8]>, xmp: Option<&str>) -> Result<Vec<u8>, EmbedError> {
        let mut segments: Vec<(u8, Cow<'_, [u8]>)> = self
            .segments
            .iter()
            .map(|s| (s.marker, Cow::Borrowed(s.payload)))
            .collect();
        // A JFIF APP0 segment must stay first.
        let first_free = usize::from(self.segments.first().is_some_and(|s| s.marker == APP0));

        let exif_index = self.app1_with(EXIF_HEADER);
        let exif_index = match exif {
            Some(block) => Some(place(
                &mut segments,
                exif_index,
                first_free,
                payload(EXIF_HEADER, block, "EXIF")?,
            )),
            None => exif_index,
        };
        if let Some(packet) = xmp {
            let after_exif = exif_index.map_or(first_free, |i| i + 1);
            let existing = segments
                .iter()
                .position(|(marker, data)| *marker == APP1 && data.starts_with(XMP_HEADER));
            place(
                &mut segments,
                existing,
                after_exif,
                payload(XMP_HEADER, packet.as_bytes(), "XMP")?,
            );
        }

        let mut out = Vec::with_capacity(self.rest.len() + 64 * 1024);
        out.extend([0xFF, 0xD8]);
        for (marker, data) in &segments {
            out.extend([0xFF, *marker]);
            out.extend(((data.len() + 2) as u16).to_be_bytes());
            out.extend(data.iter());
        }
        out.extend(self.rest);
        Ok(out)
    }
}

fn payload(header: &[u8], body: &[u8], what: &'static str) -> Result<Vec<u8>, EmbedError> {
    let payload = [header, body].concat();
    if payload.len() > MAX_PAYLOAD {
        return Err(EmbedError::TooLarge(what));
    }
    Ok(payload)
}

/// Replaces the segment at `existing`, or inserts a new one at `insert_at`. Returns its index.
fn place(
    segments: &mut Vec<(u8, Cow<'_, [u8]>)>,
    existing: Option<usize>,
    insert_at: usize,
    payload: Vec<u8>,
) -> usize {
    match existing {
        Some(index) => {
            segments[index].1 = Cow::Owned(payload);
            index
        }
        None => {
            segments.insert(insert_at, (APP1, Cow::Owned(payload)));
            insert_at
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn segment(marker: u8, payload: &[u8]) -> Vec<u8> {
        let mut out = vec![0xFF, marker];
        out.extend(((payload.len() + 2) as u16).to_be_bytes());
        out.extend(payload);
        out
    }

    fn sample() -> Vec<u8> {
        let mut bytes = vec![0xFF, 0xD8];
        bytes.extend(segment(APP0, b"JFIF\0\x01\x02"));
        bytes.extend(segment(0xDB, b"quantization"));
        bytes.extend([0xFF, SOS, 0, 4, 1, 2, 0xAB, 0xCD, 0xFF, EOI]);
        bytes
    }

    #[test]
    fn inserts_exif_and_xmp_after_jfif() {
        let bytes = sample();
        let jpeg = Jpeg::parse(&bytes).unwrap();
        let out = jpeg
            .rebuild(Some(b"II*\0tiff"), Some("<x:xmpmeta/>"))
            .unwrap();

        let rebuilt = Jpeg::parse(&out).unwrap();
        let markers: Vec<u8> = rebuilt.segments.iter().map(|s| s.marker).collect();
        assert_eq!(markers, [APP0, APP1, APP1, 0xDB]);
        assert_eq!(rebuilt.exif(), Some(&b"II*\0tiff"[..]));
        assert_eq!(rebuilt.xmp(), Some("<x:xmpmeta/>"));
        assert!(out.ends_with(&bytes[bytes.len() - 10..]));
    }

    #[test]
    fn replaces_existing_segments_in_place() {
        let bytes = sample();
        let once = Jpeg::parse(&bytes)
            .unwrap()
            .rebuild(Some(b"one"), Some("one"))
            .unwrap();
        let twice = Jpeg::parse(&once)
            .unwrap()
            .rebuild(None, Some("two"))
            .unwrap();
        let jpeg = Jpeg::parse(&twice).unwrap();
        assert_eq!(jpeg.segments.len(), 4);
        assert_eq!(jpeg.exif(), Some(&b"one"[..]));
        assert_eq!(jpeg.xmp(), Some("two"));
    }

    #[test]
    fn rejects_oversized_packets_and_garbage() {
        let bytes = sample();
        let jpeg = Jpeg::parse(&bytes).unwrap();
        let huge = "x".repeat(70_000);
        assert!(matches!(
            jpeg.rebuild(None, Some(&huge)),
            Err(EmbedError::TooLarge("XMP"))
        ));
        assert!(Jpeg::parse(b"not a jpeg").is_err());
    }
}
