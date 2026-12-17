//! WebP (RIFF) chunk editing: replaces or adds the `XMP ` chunk and copies the image chunks
//! unchanged. XMP needs the extended format, so a `VP8X` header chunk is added if missing.

use super::write::EmbedError;

const XMP: &[u8; 4] = b"XMP ";
const VP8X: &[u8; 4] = b"VP8X";
const XMP_FLAG: u8 = 0x04;
const ALPHA_FLAG: u8 = 0x10;

struct Chunk<'a> {
    fourcc: [u8; 4],
    data: &'a [u8],
}

pub struct Webp<'a> {
    chunks: Vec<Chunk<'a>>,
}

impl<'a> Webp<'a> {
    pub fn parse(bytes: &'a [u8]) -> Result<Self, EmbedError> {
        let malformed = || EmbedError::Malformed("WebP");
        if bytes.get(0..4) != Some(b"RIFF") || bytes.get(8..12) != Some(b"WEBP") {
            return Err(malformed());
        }
        let riff_size = u32::from_le_bytes([bytes[4], bytes[5], bytes[6], bytes[7]]) as usize;
        let end = (8 + riff_size).min(bytes.len());
        let mut chunks = Vec::new();
        let mut pos = 12;
        while pos + 8 <= end {
            let fourcc = [bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]];
            let size = u32::from_le_bytes([
                bytes[pos + 4],
                bytes[pos + 5],
                bytes[pos + 6],
                bytes[pos + 7],
            ]) as usize;
            let data = bytes.get(pos + 8..pos + 8 + size).ok_or_else(malformed)?;
            chunks.push(Chunk { fourcc, data });
            pos += 8 + size + (size & 1);
        }
        if chunks.is_empty() {
            return Err(malformed());
        }
        Ok(Self { chunks })
    }

    pub fn xmp(&self) -> Option<&'a str> {
        self.chunks
            .iter()
            .find(|c| &c.fourcc == XMP)
            .and_then(|c| std::str::from_utf8(c.data).ok())
    }

    pub fn rebuild(&self, xmp: &str) -> Result<Vec<u8>, EmbedError> {
        let header = self.extended_header()?;
        let mut body = b"WEBP".to_vec();
        push_chunk(&mut body, VP8X, &header);
        for chunk in self
            .chunks
            .iter()
            .filter(|c| &c.fourcc != XMP && &c.fourcc != VP8X)
        {
            push_chunk(&mut body, &chunk.fourcc, chunk.data);
        }
        push_chunk(&mut body, XMP, xmp.as_bytes());

        let size = u32::try_from(body.len()).map_err(|_| EmbedError::TooLarge("WebP"))?;
        let mut out = b"RIFF".to_vec();
        out.extend(size.to_le_bytes());
        out.extend(body);
        Ok(out)
    }

    /// The `VP8X` chunk data with the XMP flag set, built from the bitstream header if the
    /// file is in the simple format.
    fn extended_header(&self) -> Result<Vec<u8>, EmbedError> {
        if let Some(existing) = self.chunks.iter().find(|c| &c.fourcc == VP8X) {
            let mut data = existing.data.to_vec();
            let flags = data.first_mut().ok_or(EmbedError::Malformed("WebP"))?;
            *flags |= XMP_FLAG;
            return Ok(data);
        }
        let (width, height, alpha) = self
            .chunks
            .iter()
            .find_map(|c| bitstream_info(&c.fourcc, c.data))
            .ok_or(EmbedError::Malformed("WebP"))?;
        let mut data = vec![XMP_FLAG | if alpha { ALPHA_FLAG } else { 0 }, 0, 0, 0];
        data.extend(&(width - 1).to_le_bytes()[..3]);
        data.extend(&(height - 1).to_le_bytes()[..3]);
        Ok(data)
    }
}

/// Width, height and alpha of a lossy (`VP8 `) or lossless (`VP8L`) bitstream.
fn bitstream_info(fourcc: &[u8; 4], data: &[u8]) -> Option<(u32, u32, bool)> {
    match fourcc {
        b"VP8 " => {
            if data.get(3..6) != Some(&[0x9D, 0x01, 0x2A]) {
                return None;
            }
            let width = u16::from_le_bytes([*data.get(6)?, *data.get(7)?]) & 0x3FFF;
            let height = u16::from_le_bytes([*data.get(8)?, *data.get(9)?]) & 0x3FFF;
            Some((u32::from(width), u32::from(height), false))
        }
        b"VP8L" => {
            if data.first() != Some(&0x2F) {
                return None;
            }
            let bits =
                u32::from_le_bytes([*data.get(1)?, *data.get(2)?, *data.get(3)?, *data.get(4)?]);
            Some((
                (bits & 0x3FFF) + 1,
                ((bits >> 14) & 0x3FFF) + 1,
                (bits >> 28) & 1 == 1,
            ))
        }
        _ => None,
    }
}

fn push_chunk(out: &mut Vec<u8>, fourcc: &[u8; 4], data: &[u8]) {
    out.extend(fourcc);
    out.extend((data.len() as u32).to_le_bytes());
    out.extend(data);
    if data.len() % 2 == 1 {
        out.push(0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lossless_webp() -> Vec<u8> {
        let mut bytes = Vec::new();
        image::DynamicImage::new_rgba8(5, 3)
            .write_to(
                &mut std::io::Cursor::new(&mut bytes),
                image::ImageFormat::WebP,
            )
            .unwrap();
        bytes
    }

    #[test]
    fn adds_an_extended_header_to_simple_files() {
        let bytes = lossless_webp();
        let out = Webp::parse(&bytes)
            .unwrap()
            .rebuild("<x:xmpmeta/>")
            .unwrap();

        let webp = Webp::parse(&out).unwrap();
        assert_eq!(&webp.chunks[0].fourcc, VP8X);
        assert_eq!(webp.chunks[0].data[0] & XMP_FLAG, XMP_FLAG);
        assert_eq!(webp.xmp(), Some("<x:xmpmeta/>"));
        let decoded = image::load_from_memory(&out).unwrap();
        assert_eq!((decoded.width(), decoded.height()), (5, 3));
    }

    #[test]
    fn replaces_the_previous_packet() {
        let bytes = lossless_webp();
        let once = Webp::parse(&bytes).unwrap().rebuild("one").unwrap();
        let twice = Webp::parse(&once).unwrap().rebuild("two!").unwrap();
        let webp = Webp::parse(&twice).unwrap();
        assert_eq!(webp.xmp(), Some("two!"));
        assert_eq!(webp.chunks.iter().filter(|c| &c.fourcc == XMP).count(), 1);
    }
}
