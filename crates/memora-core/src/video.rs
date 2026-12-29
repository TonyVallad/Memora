//! Video files kept in the video library, beside the picture library.

use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::UNIX_EPOCH;

use crate::dates::{PartialDate, TimeOfDay};

pub const VIDEO_PATH_PREFIX: &str = "video:";

const EXTENSIONS: &[&str] = &[
    "mp4", "m4v", "mov", "avi", "mkv", "webm", "3gp", "wmv", "mpg", "mpeg",
];

/// Quick filter used while scanning folders.
pub fn has_video_extension(path: &Path) -> bool {
    extension(path).is_some_and(|ext| EXTENSIONS.contains(&ext.as_str()))
}

pub fn extension(path: &Path) -> Option<String> {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ext.to_ascii_lowercase())
}

pub fn stored_path(relative: &str) -> String {
    format!("{VIDEO_PATH_PREFIX}{relative}")
}

pub fn relative_path(stored: &str) -> Option<&str> {
    stored.strip_prefix(VIDEO_PATH_PREFIX)
}

pub fn is_video_format(format: &str) -> bool {
    EXTENSIONS.contains(&format)
}

/// Creation date from the container header or the EXIF embedded in the file,
/// otherwise the file's modified time. Cameras writing Motion JPEG in AVI or
/// MOV embed their capture date in the file; that date is the real capture
/// date, while the modified time is often when the file was copied.
pub fn video_taken(path: &Path) -> (Option<PartialDate>, Option<TimeOfDay>) {
    if let Some(taken) = mp4_created(path) {
        return taken;
    }
    let (date, time) = embedded_exif_taken(path);
    if date.is_some() {
        return (date, time);
    }
    let (date, time) = scanned_datetime(path);
    if date.is_some() {
        return (date, time);
    }
    modified_taken(path)
}

pub fn file_modified_unix(path: &Path) -> Option<i64> {
    let modified = path.metadata().ok()?.modified().ok()?;
    let seconds = modified.duration_since(UNIX_EPOCH).ok()?.as_secs();
    i64::try_from(seconds).ok()
}

/// Writes a JPEG frame with ffmpeg when that program is installed. Returns false when it is not.
pub fn write_thumbnail(source: &Path, destination: &Path) -> bool {
    if let Some(parent) = destination.parent()
        && std::fs::create_dir_all(parent).is_err()
    {
        return false;
    }
    let mut command = Command::new("ffmpeg");
    command.args([
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-ss",
        "0.5",
        "-i",
    ]);
    command.arg(source);
    command.args(["-frames:v", "1", "-vf", "scale=480:-2"]);
    command.arg(destination);
    command.stdout(Stdio::null()).stderr(Stdio::null());
    hide_window(&mut command);
    match command.status() {
        Ok(status) if status.success() && destination.is_file() => true,
        Ok(_) => {
            let _ = std::fs::remove_file(destination);
            false
        }
        Err(error) => {
            tracing::debug!(%error, "ffmpeg is not available for video thumbnails");
            false
        }
    }
}

fn hide_window(command: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    {
        let _ = command;
    }
}

fn modified_taken(path: &Path) -> (Option<PartialDate>, Option<TimeOfDay>) {
    let Some(seconds) = file_modified_unix(path) else {
        return (None, None);
    };
    unix_taken(seconds)
}

fn unix_taken(seconds: i64) -> (Option<PartialDate>, Option<TimeOfDay>) {
    let days = seconds.div_euclid(86_400);
    let tod = seconds.rem_euclid(86_400) as u32;
    let (year, month, day) = civil_from_days(days as i32);
    let date = PartialDate::day(year, month, day);
    let time = TimeOfDay {
        hour: (tod / 3600) as u8,
        minute: ((tod % 3600) / 60) as u8,
        second: (tod % 60) as u8,
    };
    (date, Some(time))
}

/// QuickTime/MP4 creation time, seconds since 1904-01-01 UTC.
fn mp4_created(path: &Path) -> Option<(Option<PartialDate>, Option<TimeOfDay>)> {
    let ext = extension(path)?;
    if !matches!(ext.as_str(), "mp4" | "m4v" | "mov") {
        return None;
    }
    let mut file = File::open(path).ok()?;
    let created = find_mvhd_created(&mut file)?;
    if created == 0 {
        return None;
    }
    // 1904-01-01 to 1970-01-01 is 2082844800 seconds.
    let unix = i64::try_from(created).ok()?.checked_sub(2_082_844_800)?;
    if unix <= 0 {
        return None;
    }
    Some(unix_taken(unix))
}

/// How early in the file to look for embedded EXIF: cameras put it in the
/// first frames, so a bounded scan keeps large videos without EXIF cheap.
const EXIF_SCAN_LIMIT: u64 = 8 * 1024 * 1024;
const EXIF_TIFF_WINDOW: usize = 256 * 1024;
const EXIF_MARKER: &[u8] = b"Exif\0\0";

fn embedded_exif_taken(path: &Path) -> (Option<PartialDate>, Option<TimeOfDay>) {
    let Some(data) = early_bytes(path) else {
        return (None, None);
    };
    let Some(start) = data
        .windows(EXIF_MARKER.len())
        .position(|window| window == EXIF_MARKER)
        .map(|pos| pos + EXIF_MARKER.len())
    else {
        return (None, None);
    };
    let end = (start + EXIF_TIFF_WINDOW).min(data.len());
    crate::metadata::exif_date(&data[start..end])
}

/// The early part of the file, up to the scan limit, or `None` when unreadable.
fn early_bytes(path: &Path) -> Option<Vec<u8>> {
    let mut file = File::open(path).ok()?;
    let mut data = Vec::new();
    file.by_ref()
        .take(EXIF_SCAN_LIMIT)
        .read_to_end(&mut data)
        .ok()?;
    Some(data)
}

/// First readable `YYYY:MM:DD HH:MM:SS` string in the early part of the file.
/// Some cameras (for example Fujifilm AVI) store the capture date in a
/// metadata chunk without the usual Exif markers; the date string itself is
/// then the only reliable signal, and compressed video data never spells one.
fn scanned_datetime(path: &Path) -> (Option<PartialDate>, Option<TimeOfDay>) {
    let Some(data) = early_bytes(path) else {
        return (None, None);
    };
    for start in 0..data.len().saturating_sub(18) {
        if !is_datetime_text(&data[start..start + 19]) {
            continue;
        }
        let Ok(value) = std::str::from_utf8(&data[start..start + 19]) else {
            continue;
        };
        if let Some((date, time)) = crate::dates::parse_exif_datetime(value) {
            return (Some(date), time);
        }
    }
    (None, None)
}

/// True when the bytes spell `YYYY:MM:DD HH:MM:SS`, shape only; ranges are
/// checked later by the Exif date parser.
fn is_datetime_text(bytes: &[u8]) -> bool {
    const SHAPE: &str = "0000:00:00 00:00:00";
    bytes
        .iter()
        .zip(SHAPE.bytes())
        .all(|(byte, expected)| match expected {
            b'0' => byte.is_ascii_digit(),
            other => *byte == other,
        })
}

fn find_mvhd_created(file: &mut File) -> Option<u64> {
    let len = file.metadata().ok()?.len();
    let mut offset = 0u64;
    while offset + 8 <= len {
        file.seek(SeekFrom::Start(offset)).ok()?;
        let mut header = [0u8; 8];
        file.read_exact(&mut header).ok()?;
        let mut size = u32::from_be_bytes(header[0..4].try_into().ok()?) as u64;
        let kind = &header[4..8];
        let mut header_len = 8u64;
        if size == 1 {
            let mut large = [0u8; 8];
            file.read_exact(&mut large).ok()?;
            size = u64::from_be_bytes(large);
            header_len = 16;
        }
        if size < header_len {
            return None;
        }
        if kind == b"moov" {
            return find_mvhd_in(file, offset + header_len, offset + size);
        }
        offset = offset.saturating_add(size);
    }
    None
}

fn find_mvhd_in(file: &mut File, start: u64, end: u64) -> Option<u64> {
    let mut offset = start;
    while offset + 8 <= end {
        file.seek(SeekFrom::Start(offset)).ok()?;
        let mut header = [0u8; 8];
        file.read_exact(&mut header).ok()?;
        let size = u32::from_be_bytes(header[0..4].try_into().ok()?) as u64;
        if size < 8 || offset + size > end {
            return None;
        }
        if &header[4..8] == b"mvhd" {
            file.seek(SeekFrom::Start(offset + 8)).ok()?;
            let mut version = [0u8; 4];
            file.read_exact(&mut version).ok()?;
            if version[0] == 1 {
                let mut created = [0u8; 8];
                file.read_exact(&mut created).ok()?;
                return Some(u64::from_be_bytes(created));
            }
            let mut created = [0u8; 4];
            file.read_exact(&mut created).ok()?;
            return Some(u32::from_be_bytes(created) as u64);
        }
        offset = offset.saturating_add(size);
    }
    None
}

fn civil_from_days(days: i32) -> (i32, u8, u8) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u32;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe as i32 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if m <= 2 { y + 1 } else { y };
    (year, m as u8, d as u8)
}

pub fn video_file(video_root: &Path, stored: &str) -> Option<PathBuf> {
    let relative = relative_path(stored)?;
    if relative
        .split('/')
        .any(|part| part.is_empty() || part == "." || part == "..")
    {
        return None;
    }
    Some(crate::layout::library_path(video_root, relative))
}

/// Absolute file for a stored version path. Video paths stay under the video library.
pub fn media_file(picture_root: &Path, video_root: Option<&Path>, stored: &str) -> Option<PathBuf> {
    if relative_path(stored).is_some() {
        return video_file(video_root?, stored);
    }
    if stored
        .split('/')
        .any(|part| part.is_empty() || part == "." || part == "..")
    {
        return None;
    }
    Some(crate::layout::library_path(picture_root, stored))
}

/// True when either folder contains the other.
pub fn folders_overlap(left: &Path, right: &Path) -> bool {
    left.starts_with(right) || right.starts_with(left)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn video_extensions_are_recognized() {
        assert!(has_video_extension(Path::new("clip.MP4")));
        assert!(has_video_extension(Path::new("a/b.mov")));
        assert!(!has_video_extension(Path::new("photo.jpg")));
    }

    #[test]
    fn stored_video_paths_round_trip() {
        let stored = stored_path("2024/clip.mp4");
        assert_eq!(relative_path(&stored), Some("2024/clip.mp4"));
        assert!(relative_path("2024/clip.mp4").is_none());
    }

    fn temp_video_file(name: &str, bytes: &[u8]) -> PathBuf {
        let dir = std::env::temp_dir().join("memora-video-test");
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join(name);
        std::fs::write(&path, bytes).unwrap();
        path
    }

    #[test]
    fn embedded_exif_beats_the_modified_time() {
        let tiff = crate::metadata::exif_write::update(
            None,
            &crate::metadata::exif_write::ExifFields {
                date_time_original: Some("2012:01:01 21:58:06".to_string()),
                ..Default::default()
            },
        )
        .unwrap();
        let mut bytes = b"RIFF\0\0\0\0AVI LIST".to_vec();
        bytes.extend_from_slice(EXIF_MARKER);
        bytes.extend_from_slice(&tiff);
        bytes.extend_from_slice(b"trailing frame data");
        let path = temp_video_file("clip.avi", &bytes);

        let (date, time) = video_taken(&path);
        assert_eq!(date, PartialDate::day(2012, 1, 1));
        assert_eq!(
            time,
            Some(TimeOfDay {
                hour: 21,
                minute: 58,
                second: 6
            })
        );

        std::fs::remove_file(&path).ok();
    }

    #[test]
    fn videos_without_embedded_exif_keep_the_modified_time() {
        let path = temp_video_file("plain.avi", b"RIFF\0\0\0\0AVI LIST");
        let (date, _) = video_taken(&path);
        assert!(date.is_some());
        std::fs::remove_file(&path).ok();
    }

    #[test]
    fn scanned_dates_are_found_without_exif_markers() {
        let mut bytes = b"RIFF\0\0\0\0AVI LISTstrd\0\0\0\0AVIF".to_vec();
        bytes.extend_from_slice(b"\0\0junk2012:01:01 21:58:06\0tail");
        let path = temp_video_file("scanned.avi", &bytes);
        let (date, time) = video_taken(&path);
        assert_eq!(date, PartialDate::day(2012, 1, 1));
        assert_eq!(
            time,
            Some(TimeOfDay {
                hour: 21,
                minute: 58,
                second: 6
            })
        );
        std::fs::remove_file(&path).ok();
    }

    #[test]
    fn placeholder_dates_are_skipped() {
        let bytes = b"RIFFjunk0000:00:00 00:00:00 2012:01:01 21:58:06".to_vec();
        let path = temp_video_file("placeholder.avi", &bytes);
        let (date, _) = video_taken(&path);
        assert_eq!(date, PartialDate::day(2012, 1, 1));
        std::fs::remove_file(&path).ok();
    }
}
