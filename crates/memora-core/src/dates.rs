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
    fn rejects_non_dates() {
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
