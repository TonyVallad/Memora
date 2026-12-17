//! Where pictures go inside the library: `<year>/<date> <label>/<file>` (see SPEC,
//! "Library folder structure"). Pure functions only.

use std::path::{Component, Path, PathBuf};

use crate::dates::{PartialDate, parse_date_prefix};

pub const UNDATED_FOLDER: &str = "Undated";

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

/// The picture's own date: from its metadata, or else from its folder.
pub fn picture_date(
    metadata_date: Option<PartialDate>,
    hint: Option<&FolderHint>,
) -> Option<PartialDate> {
    metadata_date.or_else(|| hint.map(|h| h.date))
}

/// Event folder relative to the library root, with `/` separators.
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
}
