//! Where pictures go inside the library: year folders, album folders (possibly nested),
//! and loose files for pictures with no album (see SPEC, "Library folder structure").
//! Pure functions only.

use std::path::{Component, Path, PathBuf};

use crate::dates::{PartialDate, parse_date_in_name, parse_date_prefix};

pub const UNDATED_FOLDER: &str = "Undated";

/// How an album's start/end dates are chosen.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AlbumDateMode {
    Manual,
    FromPictures,
    Unknown,
}

impl AlbumDateMode {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Manual => "manual",
            Self::FromPictures => "from_pictures",
            Self::Unknown => "unknown",
        }
    }

    pub fn parse(text: &str) -> Option<Self> {
        match text {
            "manual" => Some(Self::Manual),
            "from_pictures" => Some(Self::FromPictures),
            "unknown" => Some(Self::Unknown),
            _ => None,
        }
    }
}

/// Date and label read from a source folder name such as `2023-11-15 Tony's Birthday`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FolderHint {
    pub date: PartialDate,
    pub label: Option<String>,
}

/// The event a picture belongs to. `date: None` means undated.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct EventKey {
    pub date: Option<PartialDate>,
    pub label: Option<String>,
}

/// Finds the most relevant folder hint for a file, looking at its parent folders from the
/// nearest one up to `source_root` (inclusive). A folder with a label wins; otherwise the
/// nearest dated folder is used (e.g. a plain `2023` year folder).
pub fn folder_hint(file: &Path, source_root: &Path) -> Option<FolderHint> {
    let relative_dirs = file
        .parent()?
        .strip_prefix(source_root.parent().unwrap_or(source_root))
        .ok()?;
    let mut fallback = None;

    for component in relative_dirs.components().rev() {
        let Component::Normal(name) = component else {
            continue;
        };
        let Some((date, rest)) = name.to_str().and_then(parse_date_prefix) else {
            continue;
        };
        let label = (!rest.is_empty()).then(|| rest.to_owned());
        if label.is_some() {
            return Some(FolderHint { date, label });
        }
        fallback.get_or_insert(FolderHint { date, label: None });
    }
    fallback
}

/// Chooses the picture's event:
/// 1. a labeled source folder (the whole folder stays one event, even over several days);
/// 2. otherwise the day the picture was taken;
/// 3. otherwise whatever date is known (partial date from metadata or folder);
/// 4. otherwise undated.
pub fn event_for(metadata_date: Option<PartialDate>, hint: Option<&FolderHint>) -> EventKey {
    if let Some(FolderHint {
        date,
        label: Some(label),
    }) = hint
    {
        return EventKey {
            date: Some(*date),
            label: Some(label.clone()),
        };
    }
    let date = metadata_date.or_else(|| hint.map(|h| h.date));
    EventKey { date, label: None }
}

/// The picture's own date: metadata, then folder hint, then a date in the file name.
pub fn picture_date(
    metadata_date: Option<PartialDate>,
    hint: Option<&FolderHint>,
    file_name: Option<&str>,
) -> Option<PartialDate> {
    metadata_date
        .or_else(|| hint.map(|h| h.date))
        .or_else(|| file_name.and_then(parse_date_in_name))
}

/// Event folder relative to the library root, with `/` separators.
/// Kept for existing libraries and Events UI; new placement prefers [`album_folder_segment`]
/// and year buckets for loose pictures.
pub fn event_folder(event: &EventKey) -> String {
    let label = event.label.as_deref().map(sanitize_file_name);
    match (&event.date, label) {
        (Some(date), Some(label)) => {
            format!("{}/{} {label}", date.year_folder(), date.folder_prefix())
        }
        (Some(date), None) => format!("{}/{}", date.year_folder(), date.folder_prefix()),
        (None, Some(label)) => format!("{UNDATED_FOLDER}/{label}"),
        (None, None) => UNDATED_FOLDER.to_owned(),
    }
}

/// Year (or Undated) bucket for a picture with no home album.
pub fn loose_picture_folder(picture_date: Option<PartialDate>) -> String {
    match picture_date {
        Some(date) => date.year_folder(),
        None => UNDATED_FOLDER.to_owned(),
    }
}

/// Single album folder name: `2023-07 Holidays`, `2024-12-22 - 2024-12-28 Noël`,
/// or just the sanitized label when undated. The end is left out when it is missing
/// or the same as the start.
pub fn album_folder_segment(
    name: &str,
    start: Option<PartialDate>,
    end: Option<PartialDate>,
) -> String {
    let label = sanitize_file_name(name);
    match (start, end) {
        (Some(start), Some(end)) if start != end => {
            format!(
                "{} - {} {label}",
                start.folder_prefix(),
                end.folder_prefix()
            )
        }
        (Some(start), _) => format!("{} {label}", start.folder_prefix()),
        (None, _) => label,
    }
}

/// Library-relative folder for an album: `2023/2023-07 Holidays/Child`, or
/// `Holidays/Child` when the root album has no date (never under `Undated/`).
/// `ancestors` are parent albums from root to immediate parent (name, start, end).
/// When `name_only` is true, the tree sits at the library root and every segment is
/// the album name, with no year bucket and no date prefix.
pub fn album_folder(
    ancestors: &[(String, Option<PartialDate>, Option<PartialDate>)],
    name: &str,
    start: Option<PartialDate>,
    end: Option<PartialDate>,
    name_only: bool,
) -> String {
    if name_only {
        let mut parts: Vec<String> = ancestors
            .iter()
            .map(|(ancestor_name, _, _)| sanitize_file_name(ancestor_name))
            .collect();
        parts.push(sanitize_file_name(name));
        return parts.join("/");
    }
    let root_start = ancestors.first().and_then(|(_, date, _)| *date).or(start);
    let mut parts = Vec::new();
    if let Some(date) = root_start {
        parts.push(date.year_folder());
    }
    for (ancestor_name, ancestor_start, ancestor_end) in ancestors {
        parts.push(album_folder_segment(
            ancestor_name,
            *ancestor_start,
            *ancestor_end,
        ));
    }
    parts.push(album_folder_segment(name, start, end));
    parts.join("/")
}

/// True when a root album folder would collide with a year, decade, `Undated`, or `.memora`.
pub fn reserved_root_album_folder(name: &str) -> bool {
    let folder = sanitize_file_name(name);
    if folder.eq_ignore_ascii_case(UNDATED_FOLDER) || folder == crate::library::MEMORA_DIR {
        return true;
    }
    let bytes = folder.as_bytes();
    if bytes.len() == 4 && bytes.iter().all(u8::is_ascii_digit) {
        return true;
    }
    bytes.len() == 5 && bytes[4] == b's' && bytes[..4].iter().all(u8::is_ascii_digit)
}

/// Effective start date used for folder naming.
pub fn album_effective_start(
    mode: AlbumDateMode,
    start: Option<PartialDate>,
    first_picture: Option<PartialDate>,
) -> Option<PartialDate> {
    match mode {
        AlbumDateMode::Manual => start,
        AlbumDateMode::FromPictures => first_picture.or(start),
        AlbumDateMode::Unknown => None,
    }
}

/// Effective end date used for folder naming. `None` when the album has no date prefix.
pub fn album_effective_end(
    mode: AlbumDateMode,
    end: Option<PartialDate>,
    last_picture: Option<PartialDate>,
) -> Option<PartialDate> {
    match mode {
        AlbumDateMode::Manual => end,
        AlbumDateMode::FromPictures => last_picture.or(end),
        AlbumDateMode::Unknown => None,
    }
}

/// Start/end shown on the Albums list. Uses stored album dates when set; otherwise first/last
/// home-picture dates (`unknown` and empty `from_pictures` fall back to pictures).
pub fn album_display_range(
    mode: AlbumDateMode,
    start: Option<PartialDate>,
    end: Option<PartialDate>,
    first_picture: Option<PartialDate>,
    last_picture: Option<PartialDate>,
) -> (Option<PartialDate>, Option<PartialDate>) {
    match mode {
        AlbumDateMode::Manual => (start, end),
        AlbumDateMode::FromPictures => {
            let start = first_picture.or(start);
            let end = last_picture.or(end).or(start);
            (start, end)
        }
        AlbumDateMode::Unknown => {
            let start = first_picture;
            let end = last_picture.or(start);
            (start, end)
        }
    }
}

/// Absolute path of a library-relative path (`/` separators).
pub fn library_path(root: &Path, relative: &str) -> PathBuf {
    relative
        .split('/')
        .filter(|part| !part.is_empty())
        .fold(root.to_path_buf(), |path, part| path.join(part))
}

/// `scan_001.tif` with suffix `colorized` and extension `jpg` becomes `scan_001.colorized.jpg`.
pub fn version_file_name(original_name: &str, suffix: &str, extension: &str) -> String {
    let stem = match original_name.rsplit_once('.') {
        Some((stem, _)) if !stem.is_empty() => stem,
        _ => original_name,
    };
    format!("{stem}.{suffix}.{}", extension.trim_start_matches('.'))
}

/// Makes a name valid on both Windows and Linux.
pub fn sanitize_file_name(name: &str) -> String {
    let replaced: String = name
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '-',
            c if c.is_control() => '-',
            c => c,
        })
        .collect();
    let trimmed = replaced.trim().trim_end_matches(['.', ' ']).to_owned();
    if trimmed.is_empty() {
        return "_".to_owned();
    }
    if is_windows_reserved(&trimmed) {
        return format!("{trimmed}_");
    }
    trimmed
}

/// `name.ext`, or `name (2).ext`, `name (3).ext`… for the first `n` where `exists` is false.
pub fn unique_file_name(file_name: &str, exists: impl Fn(&str) -> bool) -> String {
    if !exists(file_name) {
        return file_name.to_owned();
    }
    let (stem, ext) = match file_name.rsplit_once('.') {
        Some((stem, ext)) if !stem.is_empty() => (stem, Some(ext)),
        _ => (file_name, None),
    };
    (2..)
        .map(|n| match ext {
            Some(ext) => format!("{stem} ({n}).{ext}"),
            None => format!("{stem} ({n})"),
        })
        .find(|candidate| !exists(candidate))
        .expect("unbounded range always finds a free name")
}

fn is_windows_reserved(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or(name).to_ascii_uppercase();
    matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || ((stem.starts_with("COM") || stem.starts_with("LPT"))
            && stem.len() == 4
            && stem.as_bytes()[3].is_ascii_digit())
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use super::*;

    fn day(y: i32, m: u8, d: u8) -> PartialDate {
        PartialDate::day(y, m, d).unwrap()
    }

    #[test]
    fn hint_prefers_nearest_labeled_folder() {
        let root = PathBuf::from("/photos");
        let file = root
            .join("2023")
            .join("2023-11-15 Tony's Birthday")
            .join("IMG_1.jpg");
        assert_eq!(
            folder_hint(&file, &root),
            Some(FolderHint {
                date: day(2023, 11, 15),
                label: Some("Tony's Birthday".into())
            })
        );
    }

    #[test]
    fn hint_falls_back_to_dated_folder_without_label() {
        let root = PathBuf::from("/photos");
        let file = root.join("2023").join("DCIM").join("IMG_1.jpg");
        assert_eq!(
            folder_hint(&file, &root),
            Some(FolderHint {
                date: PartialDate::Year { year: 2023 },
                label: None
            })
        );
    }

    #[test]
    fn hint_includes_the_source_root_itself() {
        let root = PathBuf::from("/photos/1955 Wedding of Paul & Marie");
        let file = root.join("scan_001.tif");
        assert_eq!(
            folder_hint(&file, &root).unwrap().label.as_deref(),
            Some("Wedding of Paul & Marie")
        );
    }

    #[test]
    fn hint_ignores_folders_above_the_source_root() {
        let root = PathBuf::from("/2023-01-01 Not mine/photos");
        let file = root.join("IMG_1.jpg");
        assert_eq!(folder_hint(&file, &root), None);
    }

    #[test]
    fn labeled_folder_keeps_multi_day_events_together() {
        let hint = FolderHint {
            date: day(2023, 7, 1),
            label: Some("Holidays in Italy".into()),
        };
        let event = event_for(Some(day(2023, 7, 9)), Some(&hint));
        assert_eq!(event_folder(&event), "2023/2023-07-01 Holidays in Italy");
    }

    #[test]
    fn unlabeled_pictures_are_grouped_by_day() {
        let event = event_for(Some(day(2023, 8, 3)), None);
        assert_eq!(event_folder(&event), "2023/2023-08-03");
    }

    #[test]
    fn partial_and_missing_dates() {
        let hint = FolderHint {
            date: PartialDate::Decade { decade: 1950 },
            label: None,
        };
        assert_eq!(event_folder(&event_for(None, Some(&hint))), "1950s/1950s");
        assert_eq!(event_folder(&event_for(None, None)), "Undated");
    }

    #[test]
    fn sanitizes_names_for_all_platforms() {
        assert_eq!(
            sanitize_file_name("Paul & Marie: 1965?"),
            "Paul & Marie- 1965-"
        );
        assert_eq!(sanitize_file_name("Trip..."), "Trip");
        assert_eq!(sanitize_file_name("CON"), "CON_");
        assert_eq!(sanitize_file_name("   "), "_");
    }

    #[test]
    fn unique_names_get_a_counter() {
        let taken = ["IMG_1.jpg", "IMG_1 (2).jpg"];
        let exists = |name: &str| taken.contains(&name);
        assert_eq!(unique_file_name("IMG_2.jpg", exists), "IMG_2.jpg");
        assert_eq!(unique_file_name("IMG_1.jpg", exists), "IMG_1 (3).jpg");
        assert_eq!(unique_file_name("README", |n| n == "README"), "README (2)");
    }

    #[test]
    fn album_folders_nest_under_the_year() {
        assert_eq!(
            album_folder(&[], "Holidays in Italy", Some(day(2023, 7, 1)), None, false),
            "2023/2023-07-01 Holidays in Italy"
        );
        assert_eq!(
            album_folder(
                &[],
                "Noël 2024",
                Some(day(2024, 12, 22)),
                Some(day(2024, 12, 28)),
                false,
            ),
            "2024/2024-12-22 - 2024-12-28 Noël 2024"
        );
        assert_eq!(
            album_folder(
                &[(
                    "Holidays in Italy".into(),
                    Some(day(2023, 7, 1)),
                    Some(day(2023, 7, 1))
                )],
                "My rolls",
                None,
                None,
                false,
            ),
            "2023/2023-07-01 Holidays in Italy/My rolls"
        );
        assert_eq!(loose_picture_folder(Some(day(2023, 8, 3))), "2023");
        assert_eq!(loose_picture_folder(None), "Undated");
        assert_eq!(
            album_folder(&[], "Grandma's shoebox", None, None, false),
            "Grandma's shoebox"
        );
        assert_eq!(
            album_folder(
                &[("Grandma's shoebox".into(), None, None)],
                "Scans",
                None,
                None,
                false
            ),
            "Grandma's shoebox/Scans"
        );
        assert_eq!(
            album_folder(
                &[("Photo Scans".into(), Some(day(2007, 12, 30)), None)],
                "Box 1",
                Some(day(2007, 12, 30)),
                None,
                true,
            ),
            "Photo Scans/Box 1"
        );
    }

    #[test]
    fn reserved_root_folders_are_years_undated_and_memora() {
        assert!(reserved_root_album_folder("2007"));
        assert!(reserved_root_album_folder("1950s"));
        assert!(reserved_root_album_folder("Undated"));
        assert!(reserved_root_album_folder(".memora"));
        assert!(!reserved_root_album_folder("Photo Scans"));
    }

    #[test]
    fn album_display_range_falls_back_to_pictures_when_unset() {
        let first = day(2014, 2, 13);
        let last = day(2014, 2, 16);
        assert_eq!(
            album_display_range(AlbumDateMode::Unknown, None, None, Some(first), Some(last)),
            (Some(first), Some(last))
        );
        assert_eq!(
            album_display_range(
                AlbumDateMode::FromPictures,
                None,
                None,
                Some(first),
                Some(last)
            ),
            (Some(first), Some(last))
        );
        assert_eq!(
            album_display_range(AlbumDateMode::Manual, Some(first), Some(last), None, None),
            (Some(first), Some(last))
        );
        assert_eq!(
            album_display_range(AlbumDateMode::Manual, Some(first), None, Some(last), None),
            (Some(first), None)
        );
    }
}
