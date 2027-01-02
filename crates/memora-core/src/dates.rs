//! Dates that may be only partly known (common for old scanned pictures).

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(tag = "precision", rename_all = "camelCase")]
pub enum PartialDate {
    Day {
        year: i32,
        month: u8,
        day: u8,
    },
    Month {
        year: i32,
        month: u8,
    },
    Year {
        year: i32,
    },
    /// `decade` is the first year of the decade (e.g. 1950).
    Decade {
        decade: i32,
    },
}

/// Time of day, when known exactly (from EXIF).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct TimeOfDay {
    pub hour: u8,
    pub minute: u8,
    pub second: u8,
}

impl PartialDate {
    pub fn day(year: i32, month: u8, day: u8) -> Option<Self> {
        is_valid_day(year, month, day).then_some(Self::Day { year, month, day })
    }

    pub fn month(year: i32, month: u8) -> Option<Self> {
        (1..=12)
            .contains(&month)
            .then_some(Self::Month { year, month })
    }

    pub fn precision(&self) -> &'static str {
        match self {
            Self::Day { .. } => "day",
            Self::Month { .. } => "month",
            Self::Year { .. } => "year",
            Self::Decade { .. } => "decade",
        }
    }

    pub fn year(&self) -> i32 {
        match *self {
            Self::Day { year, .. } | Self::Month { year, .. } | Self::Year { year } => year,
            Self::Decade { decade } => decade,
        }
    }

    pub fn month_value(&self) -> Option<u8> {
        match *self {
            Self::Day { month, .. } | Self::Month { month, .. } => Some(month),
            _ => None,
        }
    }

    pub fn day_value(&self) -> Option<u8> {
        match *self {
            Self::Day { day, .. } => Some(day),
            _ => None,
        }
    }

    /// Rebuilds a date from its stored parts.
    pub fn from_parts(
        precision: &str,
        year: i32,
        month: Option<u8>,
        day: Option<u8>,
    ) -> Option<Self> {
        match precision {
            "day" => Self::day(year, month?, day?),
            "month" => Self::month(year, month?),
            "year" => Some(Self::Year { year }),
            "decade" => Some(Self::Decade { decade: year }),
            _ => None,
        }
    }

    /// Text used at the start of folder names: `2023-11-15`, `1972-07`, `1955`, `1950s`.
    pub fn folder_prefix(&self) -> String {
        match *self {
            Self::Day { year, month, day } => format!("{year:04}-{month:02}-{day:02}"),
            Self::Month { year, month } => format!("{year:04}-{month:02}"),
            Self::Year { year } => format!("{year:04}"),
            Self::Decade { decade } => format!("{decade:04}s"),
        }
    }

    /// Top-level library folder: the year, or the decade for decade-only dates.
    pub fn year_folder(&self) -> String {
        match *self {
            Self::Decade { decade } => format!("{decade:04}s"),
            other => format!("{:04}", other.year()),
        }
    }

    /// Sortable key (start of the period), optionally with a time of day.
    pub fn sort_key(&self, time: Option<TimeOfDay>) -> String {
        let month = self.month_value().unwrap_or(0);
        let day = self.day_value().unwrap_or(0);
        let date = format!("{:04}-{month:02}-{day:02}", self.year());
        match time {
            Some(t) => format!("{date}T{:02}:{:02}:{:02}", t.hour, t.minute, t.second),
            None => date,
        }
    }
}

/// Completed years from `birth` to `at`. A month or day is used only when both dates have it.
pub fn completed_age(birth: PartialDate, at: PartialDate) -> Option<u32> {
    let mut age = at.year() - birth.year();
    if let (Some(birth_month), Some(at_month)) = (birth.month_value(), at.month_value()) {
        if at_month < birth_month {
            age -= 1;
        } else if at_month == birth_month
            && let (Some(birth_day), Some(at_day)) = (birth.day_value(), at.day_value())
            && at_day < birth_day
        {
            age -= 1;
        }
    }
    if !(0..=130).contains(&age) {
        return None;
    }
    u32::try_from(age).ok()
}

/// How a picture label writes someone's age.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum PictureAge {
    Years { years: u32 },
    YearsMonths { years: u32, months: u32 },
    WeeksDays { weeks: u32, days: u32 },
}

/// Age on `at`, in the units the picture label should use.
///
/// Older than `years_only_after` completed years uses years alone. Older than
/// `months_after` completed months uses years and months. A younger age uses
/// weeks and days, which needs both dates to the day.
pub fn picture_age(
    birth: PartialDate,
    at: PartialDate,
    years_only_after: u32,
    months_after: u32,
) -> Option<PictureAge> {
    let years = completed_age(birth, at)?;
    if years > years_only_after {
        return Some(PictureAge::Years { years });
    }
    if let Some(months) = completed_months(birth, at)
        && months > months_after
    {
        return Some(PictureAge::YearsMonths {
            years: months / 12,
            months: months % 12,
        });
    }
    if let Some(days) = completed_days(birth, at) {
        return Some(PictureAge::WeeksDays {
            weeks: days / 7,
            days: days % 7,
        });
    }
    if let Some(months) = completed_months(birth, at) {
        return Some(PictureAge::YearsMonths {
            years: months / 12,
            months: months % 12,
        });
    }
    Some(PictureAge::Years { years })
}

fn completed_months(birth: PartialDate, at: PartialDate) -> Option<u32> {
    let birth_month = birth.month_value()?;
    let at_month = at.month_value()?;
    let mut months = (at.year() - birth.year()) * 12 + i32::from(at_month) - i32::from(birth_month);
    if let (Some(birth_day), Some(at_day)) = (birth.day_value(), at.day_value())
        && at_day < birth_day
    {
        months -= 1;
    }
    if !(0..=130 * 12).contains(&months) {
        return None;
    }
    u32::try_from(months).ok()
}

fn completed_days(birth: PartialDate, at: PartialDate) -> Option<u32> {
    let (
        PartialDate::Day {
            year: birth_year,
            month: birth_month,
            day: birth_day,
        },
        PartialDate::Day {
            year: at_year,
            month: at_month,
            day: at_day,
        },
    ) = (birth, at)
    else {
        return None;
    };
    let days = days_from_civil(at_year, at_month, at_day)
        - days_from_civil(birth_year, birth_month, birth_day);
    if !(0..=130 * 366).contains(&days) {
        return None;
    }
    u32::try_from(days).ok()
}

/// Days since 1970-01-01. Works for the years a person can have.
fn days_from_civil(year: i32, month: u8, day: u8) -> i32 {
    let year = if month <= 2 { year - 1 } else { year };
    let era = if year >= 0 { year } else { year - 399 } / 400;
    let year_of_era = (year - era * 400) as u32;
    let month_prime = if month > 2 { month - 3 } else { month + 9 };
    let day_of_year = (153 * u32::from(month_prime) + 2) / 5 + u32::from(day) - 1;
    let day_of_era = year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year;
    era * 146_097 + day_of_era as i32 - 719_468
}

/// Years accepted from a file name. Camera counters such as `IMG_0276` are not years.
const NAME_YEARS: std::ops::RangeInclusive<i32> = 1800..=2100;

/// Finds a date token inside a file or folder name (`1950s`, `1950-02`, `2023-11-15`, …).
/// A date starts where a number starts, so `IMG_20261230_0001` is not the year 1230.
pub fn parse_date_in_name(text: &str) -> Option<PartialDate> {
    let stem = text.rsplit_once('.').map(|(s, _)| s).unwrap_or(text);
    let mut after_digit = false;
    for (start, character) in stem.char_indices() {
        let starts_number = character.is_ascii_digit() && !after_digit;
        after_digit = character.is_ascii_digit();
        if !starts_number {
            continue;
        }
        if let Some((date, _)) = parse_date_prefix(&stem[start..])
            && NAME_YEARS.contains(&date.year())
        {
            return Some(date);
        }
    }
    None
}

/// Parses a date at the start of `text` (`YYYY-MM-DD`, `YYYY-MM`, `YYYY`, `YYYYs`).
/// Returns the date and the rest of the text with leading separators removed.
pub fn parse_date_prefix(text: &str) -> Option<(PartialDate, &str)> {
    let year = parse_digits(text.get(0..4)?)? as i32;
    let after_year = &text[4..];

    if let Some(rest) = after_year.strip_prefix('s') {
        if year % 10 != 0 || !ends_token(rest) {
            return None;
        }
        return Some((PartialDate::Decade { decade: year }, trim_separators(rest)));
    }

    let Some(after_dash) = after_year.strip_prefix('-') else {
        return ends_token(after_year)
            .then(|| (PartialDate::Year { year }, trim_separators(after_year)));
    };
    let month = parse_digits(after_dash.get(0..2)?)? as u8;
    let after_month = &after_dash[2..];

    if let Some(after_dash) = after_month.strip_prefix('-') {
        let day = parse_digits(after_dash.get(0..2)?)? as u8;
        let rest = &after_dash[2..];
        if !ends_token(rest) {
            return None;
        }
        return PartialDate::day(year, month, day).map(|d| (d, trim_separators(rest)));
    }
    if !ends_token(after_month) {
        return None;
    }
    PartialDate::month(year, month).map(|d| (d, trim_separators(after_month)))
}

/// Dates and the leftover name read from a folder such as `2021-11-15 - 2021-11-16 Anniv`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FolderDates {
    pub start: Option<PartialDate>,
    pub end: Option<PartialDate>,
    pub name: String,
}

/// Reads a start date, an optional end date, and the remaining album name from a folder name.
pub fn parse_folder_dates(folder_name: &str) -> FolderDates {
    let Some((start, rest)) = parse_date_prefix(folder_name) else {
        return FolderDates {
            start: None,
            end: None,
            name: folder_name.to_owned(),
        };
    };
    if let Some((end, after_end)) = parse_date_prefix(rest) {
        let name = if after_end.is_empty() {
            folder_name.to_owned()
        } else {
            after_end.to_owned()
        };
        return FolderDates {
            start: Some(start),
            end: Some(end),
            name,
        };
    }
    let name = if rest.is_empty() {
        folder_name.to_owned()
    } else {
        rest.to_owned()
    };
    FolderDates {
        start: Some(start),
        end: None,
        name,
    }
}

/// True when the earliest dated picture falls inside the folder start, and every
/// dated picture falls inside the folder start or the folder start–end range.
/// A later first picture does not match just because it is after the start.
/// Undated pictures are ignored. No folder start, or no dated pictures, does not correspond.
pub fn pictures_match_folder_dates(
    folder_start: Option<PartialDate>,
    folder_end: Option<PartialDate>,
    picture_dates: &[Option<PartialDate>],
) -> bool {
    let Some(start) = folder_start else {
        return false;
    };
    let end = folder_end.unwrap_or(start);
    let mut dated: Vec<PartialDate> = picture_dates.iter().flatten().copied().collect();
    if dated.is_empty() {
        return false;
    }
    dated.sort_by_key(|date| date.sort_key(None));
    if !periods_overlap(dated[0], start, start) {
        return false;
    }
    dated.iter().all(|date| periods_overlap(*date, start, end))
}

fn periods_overlap(picture: PartialDate, start: PartialDate, end: PartialDate) -> bool {
    let (picture_start, picture_end) = period_bounds(picture);
    let (folder_start, _) = period_bounds(start);
    let (_, folder_end) = period_bounds(end);
    picture_start <= folder_end && picture_end >= folder_start
}

/// True when two start–end ranges share at least one day.
pub fn ranges_overlap(
    first: (PartialDate, PartialDate),
    second: (PartialDate, PartialDate),
) -> bool {
    period_bounds(first.0).0 <= period_bounds(second.1).1
        && period_bounds(first.1).1 >= period_bounds(second.0).0
}

fn period_bounds(date: PartialDate) -> (i32, i32) {
    match date {
        PartialDate::Day { year, month, day } => {
            let day = days_from_civil(year, month, day);
            (day, day)
        }
        PartialDate::Month { year, month } => (
            days_from_civil(year, month, 1),
            days_from_civil(year, month, last_day(year, month)),
        ),
        PartialDate::Year { year } => (days_from_civil(year, 1, 1), days_from_civil(year, 12, 31)),
        PartialDate::Decade { decade } => (
            days_from_civil(decade, 1, 1),
            days_from_civil(decade + 9, 12, 31),
        ),
    }
}

fn last_day(year: i32, month: u8) -> u8 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if is_leap_year(year) => 29,
        2 => 28,
        _ => 1,
    }
}

impl TimeOfDay {
    /// `HH:MM:SS`.
    pub fn format(self) -> String {
        format!("{:02}:{:02}:{:02}", self.hour, self.minute, self.second)
    }

    pub fn parse(text: &str) -> Option<Self> {
        parse_time(text)
    }
}

/// Parses an XMP/ISO date: `YYYY`, `YYYY-MM`, `YYYY-MM-DD`, optionally followed by `Thh:mm[:ss]...`.
pub fn parse_iso_date(text: &str) -> Option<(PartialDate, Option<TimeOfDay>)> {
    let text = text.trim();
    let (date_part, time_part) = match text.split_once('T') {
        Some((d, t)) => (d, Some(t)),
        None => (text, None),
    };
    let (date, rest) = parse_date_prefix(date_part)?;
    if !rest.is_empty() || matches!(date, PartialDate::Decade { .. }) {
        return None;
    }
    let time = match (date, time_part) {
        (PartialDate::Day { .. }, Some(t)) => parse_time(t),
        _ => None,
    };
    Some((date, time))
}

/// Parses an EXIF date-time: `YYYY:MM:DD HH:MM:SS`. Returns `None` for blank or zeroed values.
pub fn parse_exif_datetime(text: &str) -> Option<(PartialDate, Option<TimeOfDay>)> {
    let text = text.trim().trim_end_matches('\0');
    let year = parse_digits(text.get(0..4)?)? as i32;
    let month = parse_digits(text.get(5..7)?)? as u8;
    let day = parse_digits(text.get(8..10)?)? as u8;
    let date = PartialDate::day(year, month, day)?;
    let time = text.get(11..).and_then(parse_time);
    Some((date, time))
}

fn parse_time(text: &str) -> Option<TimeOfDay> {
    let hour = parse_digits(text.get(0..2)?)? as u8;
    let minute = parse_digits(text.get(3..5)?)? as u8;
    let second = text
        .get(6..8)
        .and_then(parse_digits)
        .map(|s| s as u8)
        .unwrap_or(0);
    (hour < 24 && minute < 60 && second < 61).then_some(TimeOfDay {
        hour,
        minute,
        second: second.min(59),
    })
}

fn parse_digits(text: &str) -> Option<u32> {
    if text.is_empty() || !text.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    text.parse().ok()
}

/// The date must be followed by the end of the text or a separator, so `20231115` or
/// `2023-11-15abc` aren't mistaken for dates.
fn ends_token(rest: &str) -> bool {
    rest.is_empty() || rest.starts_with([' ', '_', '-', '.', ','])
}

fn trim_separators(text: &str) -> &str {
    text.trim_start_matches([' ', '_', '-', '.', ','])
        .trim_end()
}

fn is_valid_day(year: i32, month: u8, day: u8) -> bool {
    let days_in_month = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if is_leap_year(year) => 29,
        2 => 28,
        _ => return false,
    };
    (1..=days_in_month).contains(&day)
}

fn is_leap_year(year: i32) -> bool {
    (year % 4 == 0 && year % 100 != 0) || year % 400 == 0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ranges_overlap_at_any_precision() {
        let year = |year| PartialDate::Year { year };
        let day = |month, day| PartialDate::day(2021, month, day).unwrap();
        let month = PartialDate::month(2021, 11).unwrap();
        assert!(ranges_overlap((year(2021), year(2021)), (month, month)));
        assert!(ranges_overlap(
            (day(11, 15), day(11, 16)),
            (day(11, 16), day(11, 20))
        ));
        assert!(!ranges_overlap(
            (day(11, 15), day(11, 16)),
            (day(11, 17), day(11, 20))
        ));
        assert!(!ranges_overlap((year(2020), year(2020)), (month, month)));
    }

    fn day(y: i32, m: u8, d: u8) -> PartialDate {
        PartialDate::day(y, m, d).unwrap()
    }

    #[test]
    fn parses_folder_name_prefixes() {
        assert_eq!(
            parse_date_prefix("2023-11-15 Tony's Birthday"),
            Some((day(2023, 11, 15), "Tony's Birthday"))
        );
        assert_eq!(parse_date_prefix("2023-08-03"), Some((day(2023, 8, 3), "")));
        assert_eq!(
            parse_date_prefix("1972-07 Summer at the lake"),
            Some((
                PartialDate::Month {
                    year: 1972,
                    month: 7
                },
                "Summer at the lake"
            ))
        );
        assert_eq!(
            parse_date_prefix("1955 - Wedding"),
            Some((PartialDate::Year { year: 1955 }, "Wedding"))
        );
        assert_eq!(
            parse_date_prefix("1950s Family portraits"),
            Some((PartialDate::Decade { decade: 1950 }, "Family portraits"))
        );
        assert_eq!(
            parse_date_prefix("2023"),
            Some((PartialDate::Year { year: 2023 }, ""))
        );
    }

    #[test]
    fn folder_names_can_hold_a_date_range() {
        let parsed = parse_folder_dates("2021-11-15 - 2021-11-16 Anniv Anthony");
        assert_eq!(parsed.start, Some(day(2021, 11, 15)));
        assert_eq!(parsed.end, Some(day(2021, 11, 16)));
        assert_eq!(parsed.name, "Anniv Anthony");
        let single = parse_folder_dates("2023-11 Tony's Birthday");
        assert_eq!(
            single.start,
            Some(PartialDate::Month {
                year: 2023,
                month: 11
            })
        );
        assert_eq!(single.end, None);
        assert_eq!(single.name, "Tony's Birthday");
    }

    #[test]
    fn picture_dates_correspond_when_they_stay_inside_the_folder_dates() {
        let start = day(2021, 11, 15);
        let end = day(2021, 11, 16);
        assert!(pictures_match_folder_dates(
            Some(start),
            Some(end),
            &[Some(day(2021, 11, 15)), Some(day(2021, 11, 16)), None]
        ));
        assert!(!pictures_match_folder_dates(
            Some(start),
            Some(end),
            &[Some(day(2021, 11, 17))]
        ));
        assert!(!pictures_match_folder_dates(
            Some(start),
            Some(end),
            &[None]
        ));
        assert!(pictures_match_folder_dates(
            Some(PartialDate::Month {
                year: 2021,
                month: 11
            }),
            None,
            &[Some(day(2021, 11, 2))]
        ));
        assert!(pictures_match_folder_dates(
            Some(PartialDate::Month {
                year: 2024,
                month: 4
            }),
            None,
            &[Some(day(2024, 4, 10))]
        ));
        assert!(!pictures_match_folder_dates(
            Some(day(2024, 4, 1)),
            Some(day(2024, 4, 30)),
            &[Some(day(2024, 4, 10))]
        ));
        assert!(!pictures_match_folder_dates(
            Some(start),
            Some(end),
            &[Some(day(2021, 11, 15)), Some(day(2021, 11, 17))]
        ));
    }

    #[test]
    fn rejects_non_dates() {
        assert_eq!(
            parse_date_in_name("scan_1950-02_back.jpg"),
            Some(PartialDate::Month {
                year: 1950,
                month: 2
            })
        );
        assert_eq!(
            parse_date_in_name("IMG_1950s_001.jpg"),
            Some(PartialDate::Decade { decade: 1950 })
        );
        assert_eq!(parse_date_prefix("DCIM"), None);
        assert_eq!(parse_date_prefix("20231115"), None);
        assert_eq!(parse_date_prefix("2023-13-01 x"), None);
        assert_eq!(parse_date_prefix("2023-02-30"), None);
        assert_eq!(parse_date_prefix("1955s"), None);
        assert_eq!(parse_date_prefix("100APPLE"), None);
    }

    #[test]
    fn leap_years_are_handled() {
        assert!(PartialDate::day(2024, 2, 29).is_some());
        assert!(PartialDate::day(2023, 2, 29).is_none());
        assert!(PartialDate::day(1900, 2, 29).is_none());
        assert!(PartialDate::day(2000, 2, 29).is_some());
    }

    #[test]
    fn a_file_number_is_not_a_year() {
        for name in [
            "IMG_20261230_0001.jpg",
            "20261230.jpg",
            "IMG_0276.jpg",
            "DSC_4501.jpg",
            "4501-12-30.jpg",
        ] {
            assert_eq!(parse_date_in_name(name), None, "{name}");
        }
        assert_eq!(
            parse_date_in_name("0001 été 1987.jpg"),
            Some(PartialDate::Year { year: 1987 })
        );
    }

    #[test]
    fn parses_exif_datetimes() {
        let (date, time) = parse_exif_datetime("2023:11:15 14:32:05").unwrap();
        assert_eq!(date, day(2023, 11, 15));
        assert_eq!(
            time,
            Some(TimeOfDay {
                hour: 14,
                minute: 32,
                second: 5
            })
        );
        assert_eq!(parse_exif_datetime("0000:00:00 00:00:00"), None);
        assert_eq!(parse_exif_datetime("    :  :     :  :  "), None);
    }

    #[test]
    fn parses_iso_dates_of_any_precision() {
        assert_eq!(
            parse_iso_date("1950"),
            Some((PartialDate::Year { year: 1950 }, None))
        );
        assert_eq!(
            parse_iso_date("1972-07"),
            Some((
                PartialDate::Month {
                    year: 1972,
                    month: 7
                },
                None
            ))
        );
        let (date, time) = parse_iso_date("2023-11-15T14:32:05+01:00").unwrap();
        assert_eq!(date, day(2023, 11, 15));
        assert_eq!(time.unwrap().hour, 14);
    }

    #[test]
    fn folder_names_and_sort_keys() {
        assert_eq!(day(2023, 8, 3).folder_prefix(), "2023-08-03");
        assert_eq!(
            PartialDate::Decade { decade: 1950 }.folder_prefix(),
            "1950s"
        );
        assert_eq!(PartialDate::Decade { decade: 1950 }.year_folder(), "1950s");
        assert_eq!(
            PartialDate::Month {
                year: 1972,
                month: 7
            }
            .year_folder(),
            "1972"
        );
        assert_eq!(
            PartialDate::Year { year: 1955 }.sort_key(None),
            "1955-00-00"
        );
        let time = TimeOfDay {
            hour: 9,
            minute: 5,
            second: 0,
        };
        assert_eq!(day(2023, 8, 3).sort_key(Some(time)), "2023-08-03T09:05:00");
    }

    #[test]
    fn age_uses_the_month_and_day_when_both_dates_have_them() {
        let birth = day(1980, 6, 15);
        assert_eq!(completed_age(birth, day(1990, 6, 14)), Some(9));
        assert_eq!(completed_age(birth, day(1990, 6, 15)), Some(10));
        assert_eq!(
            completed_age(PartialDate::Year { year: 1980 }, day(1990, 1, 1)),
            Some(10)
        );
        assert_eq!(completed_age(birth, day(1979, 1, 1)), None);
    }

    #[test]
    fn picture_age_uses_finer_units_for_younger_people() {
        let birth = day(2020, 1, 1);
        assert_eq!(
            picture_age(birth, day(2032, 1, 1), 5, 1),
            Some(PictureAge::Years { years: 12 })
        );
        assert_eq!(
            picture_age(birth, day(2025, 1, 1), 5, 1),
            Some(PictureAge::YearsMonths {
                years: 5,
                months: 0
            })
        );
        assert_eq!(
            picture_age(birth, day(2022, 5, 1), 5, 1),
            Some(PictureAge::YearsMonths {
                years: 2,
                months: 4
            })
        );
        assert_eq!(
            picture_age(birth, day(2020, 2, 1), 5, 1),
            Some(PictureAge::WeeksDays { weeks: 4, days: 3 })
        );
        assert_eq!(
            picture_age(birth, day(2020, 1, 12), 5, 1),
            Some(PictureAge::WeeksDays { weeks: 1, days: 4 })
        );
        assert_eq!(
            picture_age(
                PartialDate::Year { year: 2020 },
                PartialDate::Year { year: 2022 },
                5,
                1
            ),
            Some(PictureAge::Years { years: 2 })
        );
    }

    #[test]
    fn round_trips_through_parts() {
        for date in [
            day(2023, 8, 3),
            PartialDate::Month {
                year: 1972,
                month: 7,
            },
            PartialDate::Year { year: 1955 },
            PartialDate::Decade { decade: 1950 },
        ] {
            let rebuilt = PartialDate::from_parts(
                date.precision(),
                date.year(),
                date.month_value(),
                date.day_value(),
            );
            assert_eq!(rebuilt, Some(date));
        }
    }
}
