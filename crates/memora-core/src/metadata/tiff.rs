//! Minimal TIFF editing for EXIF blocks.
//!
//! Edits are append-only: existing bytes never move, because camera maker notes contain
//! absolute offsets into the block. Changed IFDs are written again at the end of the block
//! and the pointers to them updated; entries copied from an old IFD keep pointing at their
//! original values.

use thiserror::Error;

pub const BYTE: u16 = 1;
pub const ASCII: u16 = 2;
pub const LONG: u16 = 4;
pub const RATIONAL: u16 = 5;
pub const UNDEFINED: u16 = 7;
const IFD: u16 = 13;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum TiffError {
    #[error("not a TIFF structure")]
    InvalidHeader,
    #[error("IFD out of bounds")]
    OutOfBounds,
    #[error("TIFF block too large")]
    TooLarge,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ByteOrder {
    Little,
    Big,
}

impl ByteOrder {
    fn u16(self, b: &[u8]) -> u16 {
        let bytes = [b[0], b[1]];
        match self {
            Self::Little => u16::from_le_bytes(bytes),
            Self::Big => u16::from_be_bytes(bytes),
        }
    }

    fn u32(self, b: &[u8]) -> u32 {
        let bytes = [b[0], b[1], b[2], b[3]];
        match self {
            Self::Little => u32::from_le_bytes(bytes),
            Self::Big => u32::from_be_bytes(bytes),
        }
    }

    fn u16_bytes(self, v: u16) -> [u8; 2] {
        match self {
            Self::Little => v.to_le_bytes(),
            Self::Big => v.to_be_bytes(),
        }
    }

    fn u32_bytes(self, v: u32) -> [u8; 4] {
        match self {
            Self::Little => v.to_le_bytes(),
            Self::Big => v.to_be_bytes(),
        }
    }
}

/// An IFD entry as stored. `value` holds the value itself when it fits in 4 bytes, otherwise
/// the offset of the value, so a copied entry still points at the original data.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RawEntry {
    pub tag: u16,
    kind: u16,
    count: u32,
    value: [u8; 4],
}

#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Ascii(String),
    Bytes(Vec<u8>),
    Undefined(Vec<u8>),
    Long(u32),
    Rationals(Vec<(u32, u32)>),
}

#[derive(Debug, Clone, PartialEq)]
pub enum Entry {
    Raw(RawEntry),
    New { tag: u16, value: Value },
}

impl Entry {
    pub fn new(tag: u16, value: Value) -> Self {
        Self::New { tag, value }
    }

    pub fn tag(&self) -> u16 {
        match self {
            Self::Raw(raw) => raw.tag,
            Self::New { tag, .. } => *tag,
        }
    }
}

pub struct Tiff {
    bytes: Vec<u8>,
    order: ByteOrder,
}

impl Tiff {
    pub fn parse(bytes: Vec<u8>) -> Result<Self, TiffError> {
        let order = match bytes.get(0..2) {
            Some(b"II") => ByteOrder::Little,
            Some(b"MM") => ByteOrder::Big,
            _ => return Err(TiffError::InvalidHeader),
        };
        if bytes.len() < 8 || order.u16(&bytes[2..4]) != 42 {
            return Err(TiffError::InvalidHeader);
        }
        Ok(Self { bytes, order })
    }

    /// A little-endian block with an empty IFD0.
    pub fn empty() -> Self {
        let mut bytes = b"II".to_vec();
        bytes.extend(42u16.to_le_bytes());
        bytes.extend(8u32.to_le_bytes());
        bytes.extend(0u16.to_le_bytes());
        bytes.extend(0u32.to_le_bytes());
        Self {
            bytes,
            order: ByteOrder::Little,
        }
    }

    pub fn into_bytes(self) -> Vec<u8> {
        self.bytes
    }

    pub fn ifd0_offset(&self) -> u32 {
        self.order.u32(&self.bytes[4..8])
    }

    pub fn set_ifd0_offset(&mut self, offset: u32) {
        let bytes = self.order.u32_bytes(offset);
        self.bytes[4..8].copy_from_slice(&bytes);
    }

    /// Returns the IFD's entries and the offset of the next IFD (0 if none).
    pub fn read_ifd(&self, offset: u32) -> Result<(Vec<RawEntry>, u32), TiffError> {
        let start = offset as usize;
        let count = self.order.u16(self.get(start, 2)?) as usize;
        let body = self.get(start + 2, count * 12 + 4)?;
        let entries = body[..count * 12]
            .as_chunks::<12>()
            .0
            .iter()
            .map(|e| RawEntry {
                tag: self.order.u16(&e[0..2]),
                kind: self.order.u16(&e[2..4]),
                count: self.order.u32(&e[4..8]),
                value: [e[8], e[9], e[10], e[11]],
            })
            .collect();
        Ok((entries, self.order.u32(&body[count * 12..])))
    }

    /// The offset stored in a pointer entry (EXIF IFD, GPS IFD…).
    pub fn pointer(&self, entries: &[RawEntry], tag: u16) -> Option<u32> {
        entries
            .iter()
            .find(|e| e.tag == tag && matches!(e.kind, LONG | IFD) && e.count == 1)
            .map(|e| self.order.u32(&e.value))
    }

    /// Appends an IFD, and the values that don't fit in its entries, at the end of the block.
    /// Returns the IFD's offset.
    pub fn append_ifd(&mut self, mut entries: Vec<Entry>, next: u32) -> Result<u32, TiffError> {
        entries.sort_by_key(Entry::tag);
        let count = u16::try_from(entries.len()).map_err(|_| TiffError::TooLarge)?;
        if self.bytes.len() % 2 == 1 {
            self.bytes.push(0);
        }
        let ifd_offset = self.bytes.len();
        let data_start = ifd_offset + 2 + entries.len() * 12 + 4;

        let mut ifd = self.order.u16_bytes(count).to_vec();
        let mut data = Vec::new();
        for entry in &entries {
            let raw = match entry {
                Entry::Raw(raw) => raw.clone(),
                Entry::New { tag, value } => {
                    let (kind, count, payload) = self.encode(value);
                    let value = if payload.len() <= 4 {
                        let mut inline = [0; 4];
                        inline[..payload.len()].copy_from_slice(&payload);
                        inline
                    } else {
                        let offset = offset_u32(data_start + data.len())?;
                        data.extend(&payload);
                        if data.len() % 2 == 1 {
                            data.push(0);
                        }
                        self.order.u32_bytes(offset)
                    };
                    RawEntry {
                        tag: *tag,
                        kind,
                        count,
                        value,
                    }
                }
            };
            ifd.extend(self.order.u16_bytes(raw.tag));
            ifd.extend(self.order.u16_bytes(raw.kind));
            ifd.extend(self.order.u32_bytes(raw.count));
            ifd.extend(raw.value);
        }
        ifd.extend(self.order.u32_bytes(next));
        offset_u32(data_start + data.len())?;

        self.bytes.extend(ifd);
        self.bytes.extend(data);
        offset_u32(ifd_offset)
    }

    fn encode(&self, value: &Value) -> (u16, u32, Vec<u8>) {
        match value {
            Value::Ascii(text) => {
                let mut bytes = text.as_bytes().to_vec();
                bytes.push(0);
                (ASCII, bytes.len() as u32, bytes)
            }
            Value::Bytes(bytes) => (BYTE, bytes.len() as u32, bytes.clone()),
            Value::Undefined(bytes) => (UNDEFINED, bytes.len() as u32, bytes.clone()),
            Value::Long(v) => (LONG, 1, self.order.u32_bytes(*v).to_vec()),
            Value::Rationals(values) => {
                let bytes = values
                    .iter()
                    .flat_map(|&(n, d)| [self.order.u32_bytes(n), self.order.u32_bytes(d)])
                    .flatten()
                    .collect();
                (RATIONAL, values.len() as u32, bytes)
            }
        }
    }

    fn get(&self, start: usize, len: usize) -> Result<&[u8], TiffError> {
        let end = start.checked_add(len).ok_or(TiffError::OutOfBounds)?;
        self.bytes.get(start..end).ok_or(TiffError::OutOfBounds)
    }
}

fn offset_u32(offset: usize) -> Result<u32, TiffError> {
    u32::try_from(offset).map_err(|_| TiffError::TooLarge)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn appended_ifd_can_be_read_back() {
        let mut tiff = Tiff::empty();
        let entries = vec![
            Entry::new(0x0110, Value::Ascii("A long camera model".into())),
            Entry::new(0x010E, Value::Ascii("abc".into())),
        ];
        let offset = tiff.append_ifd(entries, 0).unwrap();
        tiff.set_ifd0_offset(offset);

        let (read, next) = tiff.read_ifd(tiff.ifd0_offset()).unwrap();
        assert_eq!(next, 0);
        assert_eq!(
            read.iter().map(|e| e.tag).collect::<Vec<_>>(),
            [0x010E, 0x0110]
        );
        assert_eq!(read[0].value, *b"abc\0");
    }

    #[test]
    fn copied_entries_keep_their_original_bytes() {
        let mut tiff = Tiff::empty();
        let first = tiff
            .append_ifd(
                vec![Entry::new(0x0110, Value::Ascii("Model X100".into()))],
                0,
            )
            .unwrap();
        let (old, _) = tiff.read_ifd(first).unwrap();
        let second = tiff
            .append_ifd(old.iter().cloned().map(Entry::Raw).collect(), 0)
            .unwrap();
        let (copied, _) = tiff.read_ifd(second).unwrap();
        assert_eq!(copied, old);
    }

    #[test]
    fn rejects_non_tiff_data() {
        assert_eq!(
            Tiff::parse(b"not tiff".to_vec()).err(),
            Some(TiffError::InvalidHeader)
        );
    }

    #[test]
    fn big_endian_blocks_are_supported() {
        let mut bytes = b"MM".to_vec();
        bytes.extend(42u16.to_be_bytes());
        bytes.extend(8u32.to_be_bytes());
        bytes.extend(0u16.to_be_bytes());
        bytes.extend(0u32.to_be_bytes());
        let mut tiff = Tiff::parse(bytes).unwrap();
        let offset = tiff
            .append_ifd(vec![Entry::new(0x8825, Value::Long(1234))], 0)
            .unwrap();
        let (entries, _) = tiff.read_ifd(offset).unwrap();
        assert_eq!(tiff.pointer(&entries, 0x8825), Some(1234));
    }
}
