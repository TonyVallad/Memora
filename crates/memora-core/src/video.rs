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

/// Creation date from an MP4/MOV header, otherwise the file's modified time.
pub fn video_taken(path: &Path) -> (Option<PartialDate>, Option<TimeOfDay>) {
    if let Some(taken) = mp4_created(path) {
        return taken;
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
}
