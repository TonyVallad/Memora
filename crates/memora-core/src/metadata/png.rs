//! PNG chunk editing: replaces or inserts the XMP `iTXt` chunk and copies every other chunk
//! unchanged.

use super::write::EmbedError;

const SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";
const XMP_KEYWORD: &[u8] = b"XML:com.adobe.xmp";

struct Chunk<'a> {
    kind: [u8; 4],
    data: &'a [u8],
    /// The whole chunk (length, type, data and CRC), copied as is.
    raw: &'a [u8],
}

pub struct Png<'a> {
    chunks: Vec<Chunk<'a>>,
    /// Anything after `IEND`, kept as is.
    trailer: &'a [u8],
}

impl<'a> Png<'a> {
    pub fn parse(bytes: &'a [u8]) -> Result<Self, EmbedError> {
        let malformed = || EmbedError::Malformed("PNG");
        if !bytes.starts_with(SIGNATURE) {
            return Err(malformed());
        }
        let mut chunks = Vec::new();
        let mut pos = SIGNATURE.len();
        loop {
            let header = bytes.get(pos..pos + 8).ok_or_else(malformed)?;
            let length = u32::from_be_bytes([header[0], header[1], header[2], header[3]]) as usize;
            let kind = [header[4], header[5], header[6], header[7]];
            let end = pos
                .checked_add(12 + length)
                .filter(|&end| end <= bytes.len())
                .ok_or_else(malformed)?;
            chunks.push(Chunk {
                kind,
                data: &bytes[pos + 8..pos + 8 + length],
                raw: &bytes[pos..end],
            });
            pos = end;
            if &kind == b"IEND" {
                return Ok(Self {
                    chunks,
                    trailer: &bytes[pos..],
                });
            }
        }
    }

    pub fn xmp(&self) -> Option<&'a str> {
        self.chunks
            .iter()
            .find(|c| is_xmp_chunk(c))
            .and_then(|c| xmp_text(c.data))
    }

    /// Rebuilds the file with the given XMP packet, placed before the image data.
    pub fn rebuild(&self, xmp: &str) -> Result<Vec<u8>, EmbedError> {
        let new_chunk = itxt_chunk(xmp)?;
        let mut out = SIGNATURE.to_vec();
        let mut inserted = false;
        for chunk in self.chunks.iter().filter(|c| !is_xmp_chunk(c)) {
            if !inserted && (&chunk.kind == b"IDAT" || &chunk.kind == b"IEND") {
                out.extend(&new_chunk);
                inserted = true;
            }
            out.extend(chunk.raw);
        }
        out.extend(self.trailer);
        Ok(out)
    }
}

fn is_xmp_chunk(chunk: &Chunk<'_>) -> bool {
    &chunk.kind == b"iTXt"
        && chunk.data.starts_with(XMP_KEYWORD)
        && chunk.data.get(XMP_KEYWORD.len()) == Some(&0)
}

/// The text of an uncompressed `iTXt` chunk: keyword, NUL, compression flag and method,
/// language tag, NUL, translated keyword, NUL, text.
fn xmp_text(data: &[u8]) -> Option<&str> {
    let rest = data.get(XMP_KEYWORD.len() + 1..)?;
    let (&compressed, rest) = rest.split_first()?;
    if compressed != 0 {
        return None;
    }
    let rest = rest.get(1..)?;
    let language_end = rest.iter().position(|&b| b == 0)?;
    let rest = &rest[language_end + 1..];
    let translated_end = rest.iter().position(|&b| b == 0)?;
    std::str::from_utf8(&rest[translated_end + 1..]).ok()
}

fn itxt_chunk(xmp: &str) -> Result<Vec<u8>, EmbedError> {
    let mut body = b"iTXt".to_vec();
    body.extend(XMP_KEYWORD);
    body.extend([0, 0, 0, 0, 0]);
    body.extend(xmp.as_bytes());
    let length = u32::try_from(body.len() - 4).map_err(|_| EmbedError::TooLarge("XMP"))?;

    let mut chunk = length.to_be_bytes().to_vec();
    chunk.extend(&body);
    chunk.extend(crc32(&body).to_be_bytes());
    Ok(chunk)
}

fn crc32(bytes: &[u8]) -> u32 {
    let mut crc = 0xFFFF_FFFFu32;
    for &byte in bytes {
        crc ^= u32::from(byte);
        for _ in 0..8 {
            let mask = (crc & 1).wrapping_neg();
            crc = (crc >> 1) ^ (0xEDB8_8320 & mask);
        }
    }
    !crc
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crc_matches_the_reference_value() {
        assert_eq!(crc32(b"IEND"), 0xAE42_6082);
    }

    #[test]
    fn xmp_round_trips_and_replaces_the_old_chunk() {
        let mut bytes = Vec::new();
        image::DynamicImage::new_rgb8(3, 2)
            .write_to(
                &mut std::io::Cursor::new(&mut bytes),
                image::ImageFormat::Png,
            )
            .unwrap();

        let once = Png::parse(&bytes)
            .unwrap()
            .rebuild("<x:xmpmeta>1</x:xmpmeta>")
            .unwrap();
        let twice = Png::parse(&once)
            .unwrap()
            .rebuild("<x:xmpmeta>2</x:xmpmeta>")
            .unwrap();

        let png = Png::parse(&twice).unwrap();
        assert_eq!(png.xmp(), Some("<x:xmpmeta>2</x:xmpmeta>"));
        assert_eq!(png.chunks.iter().filter(|c| is_xmp_chunk(c)).count(), 1);
        assert!(image::load_from_memory(&twice).is_ok());
    }
}
