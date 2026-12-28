//! Hashes used to recognize pictures.
//!
//! - The **image hash** covers only image data, skipping metadata blocks, so writing metadata
//!   into a file (date, location, people) doesn't change the picture's identity.
//! - The **file hash** covers every byte and is used to verify copies.
//!
//! Image hashes are prefixed with the method used (`jpeg-v1:`…) so a method can change later
//! without silently mixing incompatible hashes.

use crate::formats::Format;

pub fn file_hash(bytes: &[u8]) -> String {
    blake3::hash(bytes).to_hex().to_string()
}

/// File hash read in chunks, so a large video is not loaded into memory.
pub fn file_hash_path(path: &std::path::Path) -> std::io::Result<String> {
    let mut file = std::fs::File::open(path)?;
    let mut hasher = blake3::Hasher::new();
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let read = std::io::Read::read(&mut file, &mut buffer)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    Ok(hasher.finalize().to_hex().to_string())
}

/// Image hash computed from the file structure, when the format allows it.
/// Returns `None` when the decoded pixels must be hashed instead (TIFF) or the structure
/// can't be parsed.
pub fn structural_image_hash(format: Format, bytes: &[u8]) -> Option<String> {
    let mut hasher = blake3::Hasher::new();
    let method = match format {
        Format::Jpeg => {
            hash_jpeg(bytes, &mut hasher)?;
            "jpeg-v1"
        }
        Format::Png => {
            hash_png(bytes, &mut hasher)?;
            "png-v1"
        }
        Format::Webp => {
            hash_webp(bytes, &mut hasher)?;
            "webp-v1"
        }
        // Metadata changes on HEIC go to sidecar files, so the whole file is stable.
        Format::Heic => {
            hasher.update(bytes);
            "file-v1"
        }
        Format::Tiff => return None,
    };
    Some(format!("{method}:{}", hasher.finalize().to_hex()))
}

/// Image hash from decoded pixels, for formats whose metadata is mixed with image data.
pub fn pixel_hash(width: u32, height: u32, pixels: &[u8]) -> String {
    let mut hasher = blake3::Hasher::new();
    hasher.update(&width.to_le_bytes());
    hasher.update(&height.to_le_bytes());
    hasher.update(pixels);
    format!("pixels-v1:{}", hasher.finalize().to_hex())
}

/// Last-resort image hash: the whole file.
pub fn whole_file_image_hash(bytes: &[u8]) -> String {
    format!("file-v1:{}", file_hash(bytes))
}

/// Hashes every segment except APP0–APP15 (EXIF, XMP, ICC…) and comments, then the
/// entropy-coded data from the first SOS marker onward.
fn hash_jpeg(bytes: &[u8], hasher: &mut blake3::Hasher) -> Option<()> {
    let mut pos = 2;
    loop {
        if bytes.get(pos)? != &0xFF {
            return None;
        }
        let marker = *bytes.get(pos + 1)?;
        if marker == 0xFF {
            pos += 1;
            continue;
        }
        if marker == 0xDA {
            hasher.update(&bytes[pos..]);
            return Some(());
        }
        if marker == 0xD9 {
            return Some(());
        }
        if (0xD0..=0xD7).contains(&marker) || marker == 0x01 {
            pos += 2;
            continue;
        }
        let len = u16::from_be_bytes([*bytes.get(pos + 2)?, *bytes.get(pos + 3)?]) as usize;
        let end = pos.checked_add(2 + len)?;
        let segment = bytes.get(pos..end)?;
        let is_metadata = (0xE0..=0xEF).contains(&marker) || marker == 0xFE;
        if !is_metadata {
            hasher.update(segment);
        }
        pos = end;
    }
}

/// Hashes every chunk except text and metadata chunks.
fn hash_png(bytes: &[u8], hasher: &mut blake3::Hasher) -> Option<()> {
    const SKIPPED: [&[u8; 4]; 5] = [b"tEXt", b"zTXt", b"iTXt", b"eXIf", b"tIME"];
    let mut pos = 8;
    while pos < bytes.len() {
        let len = u32::from_be_bytes(bytes.get(pos..pos + 4)?.try_into().ok()?) as usize;
        let kind: &[u8; 4] = bytes.get(pos + 4..pos + 8)?.try_into().ok()?;
        let end = pos.checked_add(12 + len)?;
        let chunk = bytes.get(pos..end)?;
        if !SKIPPED.contains(&kind) {
            hasher.update(chunk);
        }
        if kind == b"IEND" {
            return Some(());
        }
        pos = end;
    }
    None
}

/// Hashes every RIFF chunk except metadata chunks and the VP8X header, whose flags change
/// when metadata is added.
fn hash_webp(bytes: &[u8], hasher: &mut blake3::Hasher) -> Option<()> {
    const SKIPPED: [&[u8; 4]; 3] = [b"EXIF", b"XMP ", b"VP8X"];
    let mut pos = 12;
    let mut hashed_any = false;
    while pos + 8 <= bytes.len() {
        let kind: &[u8; 4] = bytes.get(pos..pos + 4)?.try_into().ok()?;
        let len = u32::from_le_bytes(bytes.get(pos + 4..pos + 8)?.try_into().ok()?) as usize;
        let padded = len + (len & 1);
        let end = pos.checked_add(8 + padded)?.min(bytes.len());
        if !SKIPPED.contains(&kind) {
            hasher.update(bytes.get(pos..end)?);
            hashed_any = true;
        }
        pos = end;
    }
    hashed_any.then_some(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn jpeg_with_app1(app1_payload: &[u8]) -> Vec<u8> {
        let mut bytes = vec![0xFF, 0xD8];
        let len = (app1_payload.len() + 2) as u16;
        bytes.extend([0xFF, 0xE1]);
        bytes.extend(len.to_be_bytes());
        bytes.extend(app1_payload);
        // DQT segment (image data) then SOS + scan data + EOI.
        bytes.extend([0xFF, 0xDB, 0x00, 0x04, 0x01, 0x02]);
        bytes.extend([0xFF, 0xDA, 0x00, 0x02, 0x11, 0x22, 0x33, 0xFF, 0xD9]);
        bytes
    }

    #[test]
    fn jpeg_hash_ignores_metadata_segments() {
        let a = jpeg_with_app1(b"Exif\0\0original");
        let b = jpeg_with_app1(b"Exif\0\0with a GPS location added");
        assert_eq!(
            structural_image_hash(Format::Jpeg, &a),
            structural_image_hash(Format::Jpeg, &b)
        );
        assert_ne!(file_hash(&a), file_hash(&b));
    }

    #[test]
    fn jpeg_hash_changes_with_image_data() {
        let a = jpeg_with_app1(b"x");
        let mut b = a.clone();
        let last_data = b.len() - 3;
        b[last_data] ^= 0xFF;
        assert_ne!(
            structural_image_hash(Format::Jpeg, &a),
            structural_image_hash(Format::Jpeg, &b)
        );
    }

    fn png_chunk(kind: &[u8; 4], data: &[u8]) -> Vec<u8> {
        let mut chunk = (data.len() as u32).to_be_bytes().to_vec();
        chunk.extend(kind);
        chunk.extend(data);
        chunk.extend([0, 0, 0, 0]);
        chunk
    }

    #[test]
    fn png_hash_ignores_text_chunks() {
        let build = |text: &[u8]| {
            let mut bytes = b"\x89PNG\r\n\x1a\n".to_vec();
            bytes.extend(png_chunk(b"IHDR", &[1; 13]));
            bytes.extend(png_chunk(b"iTXt", text));
            bytes.extend(png_chunk(b"IDAT", &[9, 9, 9]));
            bytes.extend(png_chunk(b"IEND", &[]));
            bytes
        };
        assert_eq!(
            structural_image_hash(Format::Png, &build(b"old")),
            structural_image_hash(Format::Png, &build(b"new XMP"))
        );
    }

    #[test]
    fn truncated_files_give_no_structural_hash() {
        assert_eq!(
            structural_image_hash(Format::Jpeg, &[0xFF, 0xD8, 0xFF]),
            None
        );
    }

    #[test]
    fn hashes_are_prefixed_with_their_method() {
        let hash = structural_image_hash(Format::Jpeg, &jpeg_with_app1(b"x")).unwrap();
        assert!(hash.starts_with("jpeg-v1:"));
        assert!(pixel_hash(1, 1, &[0, 0, 0]).starts_with("pixels-v1:"));
    }
}
