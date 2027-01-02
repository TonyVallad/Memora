//! Counts about the whole library, for the Statistics screen.

use std::collections::BTreeMap;

use rusqlite::{Connection, OptionalExtension};
use serde::Serialize;
use uuid::Uuid;

use crate::catalog::{self, NAMED_EVENT_JOIN, PictureThumb};
use crate::dates::PartialDate;
use crate::error::Result;
use crate::people::{self, PersonSummary};

const TOP_PEOPLE: usize = 15;
const TOP_PLACES: u32 = 12;
const TOP_ALBUMS: u32 = 12;
const TOP_CAMERAS: usize = 5;

/// Pictures and videos of one year. A date known only to the year counts in `no_month`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YearCount {
    pub year: i32,
    pub count: u32,
    /// January to December.
    pub months: [u32; 12],
    pub no_month: u32,
}

/// Pictures and videos dated only to a decade.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DecadeCount {
    pub decade: i32,
    pub count: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaceCount {
    pub name: String,
    pub count: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumCount {
    pub id: Uuid,
    pub name: String,
    pub count: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryStatistics {
    pub pictures: u32,
    pub videos: u32,
    pub albums: u32,
    /// Events that have a name.
    pub events: u32,
    pub people: u32,
    pub faces: u32,
    pub tagged_faces: u32,
    pub suggested_faces: u32,
    /// Pictures and videos with coordinates of their own.
    pub located: u32,
    /// Pictures and videos with no date of their own and no named event to take one from.
    pub undated: u32,
    /// Size of every version file, in bytes.
    pub storage_bytes: u64,
    /// Oldest first. Years without pictures are left out.
    pub years: Vec<YearCount>,
    pub decades: Vec<DecadeCount>,
    pub top_people: Vec<PersonSummary>,
    pub countries: Vec<PlaceCount>,
    pub cities: Vec<PlaceCount>,
    /// Largest albums by the pictures they hold themselves.
    pub largest_albums: Vec<AlbumCount>,
    pub overview: Overview,
}

/// Figures shown only on the Overview tab. Counts are pictures and videos together.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    pub people_per_picture: PeoplePerPicture,
    pub cameras: Cameras,
    pub date_precision: DatePrecisionCount,
    /// Every dated picture, including those dated only to the decade.
    pub by_decade: Vec<DecadeCount>,
    /// Pictures with an exact day, Monday to Sunday.
    pub weekdays: [u32; 7],
    /// Pictures with a time of day, by hour. Exactly midnight is taken as a missing time.
    pub hours: [u32; 24],
    pub in_album: u32,
    pub described: u32,
    /// Pictures where at least one face was found.
    pub with_faces: u32,
    pub highlights: Highlights,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PeoplePerPicture {
    pub nobody: u32,
    pub one: u32,
    pub two: u32,
    pub more: u32,
}

impl PeoplePerPicture {
    fn tagged(&self) -> u32 {
        self.one + self.two + self.more
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Cameras {
    /// The most used models, most used first.
    pub top: Vec<PlaceCount>,
    /// Pictures taken with any other known model.
    pub other: u32,
    pub models: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DatePrecisionCount {
    pub day: u32,
    pub month: u32,
    pub year: u32,
    pub decade: u32,
    pub undated: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DatedPicture {
    pub picture: PictureThumb,
    pub date: PartialDate,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DateCount {
    pub date: PartialDate,
    pub count: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PairCount {
    pub first: PersonSummary,
    pub second: PersonSummary,
    pub count: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Highlights {
    pub oldest: Option<DatedPicture>,
    pub newest: Option<DatedPicture>,
    pub busiest_day: Option<DateCount>,
    pub busiest_year: Option<DateCount>,
    /// The two people tagged together in the most pictures.
    pub closest_pair: Option<PairCount>,
    /// Pictures per album, over the albums that hold pictures themselves.
    pub average_album: Option<f64>,
    pub colorized: u32,
    pub versos: u32,
}

pub fn library_statistics(conn: &Connection) -> Result<LibraryStatistics> {
    let started = std::time::Instant::now();
    crate::album_cache::ensure(conn)?;
    let dates = date_counts(conn)?;
    let all_people = people::list_people(conn)?;
    let overview = overview(conn, &dates, &all_people)?;
    let statistics = LibraryStatistics {
        pictures: count(conn, "SELECT COUNT(*) FROM picture WHERE kind != 'video'")?,
        videos: count(conn, "SELECT COUNT(*) FROM picture WHERE kind = 'video'")?,
        albums: count(conn, "SELECT COUNT(*) FROM album")?,
        events: count(conn, "SELECT COUNT(*) FROM event WHERE label <> ''")?,
        people: u32::try_from(all_people.len()).unwrap_or(u32::MAX),
        faces: count(conn, "SELECT COUNT(*) FROM face")?,
        tagged_faces: count(
            conn,
            "SELECT COUNT(*) FROM face WHERE status = 'confirmed' AND person_id IS NOT NULL",
        )?,
        suggested_faces: count(conn, "SELECT COUNT(*) FROM face WHERE status = 'suggested'")?,
        located: count(
            conn,
            "SELECT COUNT(*) FROM picture WHERE latitude IS NOT NULL AND longitude IS NOT NULL",
        )?,
        undated: dates.undated,
        storage_bytes: storage_bytes(conn)?,
        years: dates.years,
        decades: dates.decades,
        top_people: most_tagged(all_people),
        countries: places(conn, "place_country")?,
        cities: places(conn, "place_city")?,
        largest_albums: largest_albums(conn)?,
        overview,
    };
    tracing::debug!(
        pictures = statistics.pictures,
        faces = statistics.faces,
        elapsed_ms = started.elapsed().as_millis() as u64,
        "statistics loaded"
    );
    Ok(statistics)
}

fn count(conn: &Connection, sql: &str) -> Result<u32> {
    Ok(conn.query_row(sql, [], |row| row.get(0))?)
}

fn storage_bytes(conn: &Connection) -> Result<u64> {
    let bytes: i64 = conn.query_row(
        "SELECT COALESCE(SUM(file_size), 0) FROM version",
        [],
        |row| row.get(0),
    )?;
    Ok(u64::try_from(bytes).unwrap_or(0))
}

struct DateCounts {
    years: Vec<YearCount>,
    decades: Vec<DecadeCount>,
    undated: u32,
    precision: DatePrecisionCount,
}

/// Groups pictures by the same date the timeline uses: their own, then their named event's.
fn date_counts(conn: &Connection) -> Result<DateCounts> {
    let mut statement = conn.prepare(&format!(
        "SELECT CASE WHEN p.date_year IS NULL THEN named.date_precision ELSE p.date_precision END,
                COALESCE(p.date_year, named.date_year) AS shown_year,
                CASE WHEN p.date_year IS NULL THEN named.date_month ELSE p.date_month END,
                COUNT(*)
           FROM picture p {NAMED_EVENT_JOIN}
          GROUP BY 1, 2, 3"
    ))?;
    let rows = statement.query_map([], |row| {
        Ok((
            row.get::<_, Option<String>>(0)?,
            row.get::<_, Option<i32>>(1)?,
            row.get::<_, Option<u8>>(2)?,
            row.get::<_, u32>(3)?,
        ))
    })?;
    let mut years: BTreeMap<i32, YearCount> = BTreeMap::new();
    let mut decades: BTreeMap<i32, u32> = BTreeMap::new();
    let mut shown = DatePrecisionCount::default();
    for row in rows {
        let (precision, year, month, count) = row?;
        let Some(year) = year else {
            shown.undated += count;
            continue;
        };
        match precision.as_deref() {
            Some("day") => shown.day += count,
            Some("month") => shown.month += count,
            Some("decade") => shown.decade += count,
            _ => shown.year += count,
        }
        if precision.as_deref() == Some("decade") {
            *decades.entry(year).or_default() += count;
            continue;
        }
        let entry = years.entry(year).or_insert(YearCount {
            year,
            count: 0,
            months: [0; 12],
            no_month: 0,
        });
        entry.count += count;
        let slot = month.and_then(|month| usize::from(month).checked_sub(1));
        match slot.and_then(|slot| entry.months.get_mut(slot)) {
            Some(slot) => *slot += count,
            None => entry.no_month += count,
        }
    }
    Ok(DateCounts {
        years: years.into_values().collect(),
        decades: decades
            .into_iter()
            .map(|(decade, count)| DecadeCount { decade, count })
            .collect(),
        undated: shown.undated,
        precision: shown,
    })
}

fn overview(conn: &Connection, dates: &DateCounts, people: &[PersonSummary]) -> Result<Overview> {
    Ok(Overview {
        people_per_picture: people_per_picture(conn)?,
        cameras: cameras(conn)?,
        date_precision: dates.precision.clone(),
        by_decade: by_decade(dates),
        weekdays: weekdays(conn)?,
        hours: hours(conn)?,
        in_album: count(conn, "SELECT COUNT(DISTINCT picture_id) FROM album_member")?,
        described: count(
            conn,
            "SELECT COUNT(*) FROM picture WHERE TRIM(description) <> ''",
        )?,
        with_faces: count(conn, "SELECT COUNT(DISTINCT picture_id) FROM face")?,
        highlights: highlights(conn, dates, people)?,
    })
}

fn people_per_picture(conn: &Connection) -> Result<PeoplePerPicture> {
    let mut statement = conn.prepare(
        "SELECT people, COUNT(*) FROM (
            SELECT COUNT(DISTINCT person_id) AS people FROM face
             WHERE status = 'confirmed' AND person_id IS NOT NULL
             GROUP BY picture_id)
          GROUP BY people",
    )?;
    let mut counts = PeoplePerPicture::default();
    for row in statement.query_map([], |row| Ok((row.get::<_, u32>(0)?, row.get::<_, u32>(1)?)))? {
        let (people, pictures) = row?;
        match people {
            1 => counts.one += pictures,
            2 => counts.two += pictures,
            _ => counts.more += pictures,
        }
    }
    let total = count(conn, "SELECT COUNT(*) FROM picture")?;
    counts.nobody = total.saturating_sub(counts.tagged());
    Ok(counts)
}

fn cameras(conn: &Connection) -> Result<Cameras> {
    let mut statement = conn.prepare(
        "SELECT TRIM(camera_model) AS name, COUNT(*) AS total FROM picture
          WHERE TRIM(camera_model) <> ''
          GROUP BY name COLLATE NOCASE
          ORDER BY total DESC, name COLLATE NOCASE",
    )?;
    let mut top = statement
        .query_map([], |row| {
            Ok(PlaceCount {
                name: row.get(0)?,
                count: row.get(1)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let models = u32::try_from(top.len()).unwrap_or(u32::MAX);
    let other = top
        .iter()
        .skip(TOP_CAMERAS)
        .map(|camera| camera.count)
        .sum();
    top.truncate(TOP_CAMERAS);
    Ok(Cameras { top, other, models })
}

fn by_decade(dates: &DateCounts) -> Vec<DecadeCount> {
    let mut decades: BTreeMap<i32, u32> = BTreeMap::new();
    for year in &dates.years {
        *decades.entry(year.year.div_euclid(10) * 10).or_default() += year.count;
    }
    for decade in &dates.decades {
        *decades.entry(decade.decade).or_default() += decade.count;
    }
    decades
        .into_iter()
        .map(|(decade, count)| DecadeCount { decade, count })
        .collect()
}

fn weekdays(conn: &Connection) -> Result<[u32; 7]> {
    // SQLite numbers the days from Sunday.
    let sunday_first: [u32; 7] = slots(
        conn,
        "SELECT CAST(strftime('%w', printf('%04d-%02d-%02d', date_year, date_month, date_day))
                     AS INTEGER) AS slot, COUNT(*)
           FROM picture WHERE date_precision = 'day'
          GROUP BY slot",
    )?;
    Ok(std::array::from_fn(|day| sunday_first[(day + 1) % 7]))
}

fn hours(conn: &Connection) -> Result<[u32; 24]> {
    slots(
        conn,
        "SELECT CAST(substr(taken_time, 1, 2) AS INTEGER) AS slot, COUNT(*)
           FROM picture WHERE taken_time IS NOT NULL AND taken_time <> '00:00:00'
          GROUP BY slot",
    )
}

/// Reads `(slot, count)` rows into an array. Rows without a valid slot are left out.
fn slots<const N: usize>(conn: &Connection, sql: &str) -> Result<[u32; N]> {
    let mut counts = [0; N];
    let mut statement = conn.prepare(sql)?;
    let rows = statement.query_map([], |row| {
        Ok((row.get::<_, Option<u8>>(0)?, row.get::<_, u32>(1)?))
    })?;
    for row in rows {
        let (slot, count) = row?;
        if let Some(target) = slot.and_then(|slot| counts.get_mut(usize::from(slot))) {
            *target = count;
        }
    }
    Ok(counts)
}

fn highlights(
    conn: &Connection,
    dates: &DateCounts,
    people: &[PersonSummary],
) -> Result<Highlights> {
    let busiest_year = dates
        .years
        .iter()
        .max_by_key(|year| (year.count, std::cmp::Reverse(year.year)))
        .map(|year| DateCount {
            date: PartialDate::Year { year: year.year },
            count: year.count,
        });
    Ok(Highlights {
        oldest: edge_picture(conn, "ASC")?,
        newest: edge_picture(conn, "DESC")?,
        busiest_day: busiest_day(conn)?,
        busiest_year,
        closest_pair: closest_pair(conn, people)?,
        average_album: conn.query_row(
            "SELECT AVG(picture_count) FROM album WHERE picture_count > 0",
            [],
            |row| row.get(0),
        )?,
        colorized: count(
            conn,
            "SELECT COUNT(*) FROM version WHERE kind = 'colorized'",
        )?,
        versos: count(conn, "SELECT COUNT(*) FROM version WHERE kind = 'verso'")?,
    })
}

/// First or last picture by its own date.
fn edge_picture(conn: &Connection, order: &str) -> Result<Option<DatedPicture>> {
    let found = conn
        .query_row(
            &format!(
                "SELECT id, date_precision, date_year, date_month, date_day FROM picture
                  WHERE date_year IS NOT NULL AND sort_key IS NOT NULL
                  ORDER BY sort_key {order}, id LIMIT 1"
            ),
            [],
            |row| {
                let id = crate::reorganize::parse_uuid(row.get(0)?)?;
                Ok((id, catalog::date_from_row(row, 1)?))
            },
        )
        .optional()?;
    let Some((id, Some(date))) = found else {
        return Ok(None);
    };
    Ok(catalog::picture_thumb(conn, id)?.map(|picture| DatedPicture { picture, date }))
}

fn busiest_day(conn: &Connection) -> Result<Option<DateCount>> {
    let found = conn
        .query_row(
            "SELECT date_precision, date_year, date_month, date_day, COUNT(*) AS total
               FROM picture WHERE date_precision = 'day'
              GROUP BY date_year, date_month, date_day
              ORDER BY total DESC, date_year, date_month, date_day LIMIT 1",
            [],
            |row| Ok((catalog::date_from_row(row, 0)?, row.get(4)?)),
        )
        .optional()?;
    Ok(found.and_then(|(date, count)| date.map(|date| DateCount { date, count })))
}

fn closest_pair(conn: &Connection, people: &[PersonSummary]) -> Result<Option<PairCount>> {
    let found = conn
        .query_row(
            "WITH tagged AS (
                SELECT DISTINCT picture_id, person_id FROM face
                 WHERE status = 'confirmed' AND person_id IS NOT NULL)
             SELECT a.person_id, b.person_id, COUNT(*) AS total
               FROM tagged a
               JOIN tagged b ON b.picture_id = a.picture_id AND a.person_id < b.person_id
              GROUP BY a.person_id, b.person_id
              ORDER BY total DESC, a.person_id, b.person_id LIMIT 1",
            [],
            |row| {
                Ok((
                    crate::reorganize::parse_uuid(row.get(0)?)?,
                    crate::reorganize::parse_uuid(row.get(1)?)?,
                    row.get::<_, u32>(2)?,
                ))
            },
        )
        .optional()?;
    let Some((first, second, count)) = found else {
        return Ok(None);
    };
    let person = |id| people.iter().find(|person| person.id == id).cloned();
    Ok(person(first)
        .zip(person(second))
        .map(|(first, second)| PairCount {
            first,
            second,
            count,
        }))
}

fn most_tagged(mut people: Vec<PersonSummary>) -> Vec<PersonSummary> {
    people.retain(|person| person.picture_count > 0);
    // `list_people` is sorted by name and this sort is stable, so equal counts stay by name.
    people.sort_by_key(|person| std::cmp::Reverse(person.picture_count));
    people.truncate(TOP_PEOPLE);
    people
}

fn places(conn: &Connection, column: &str) -> Result<Vec<PlaceCount>> {
    let mut statement = conn.prepare(&format!(
        "SELECT TRIM({column}) AS name, COUNT(*) AS total FROM picture
          WHERE TRIM({column}) <> ''
          GROUP BY name COLLATE NOCASE
          ORDER BY total DESC, name COLLATE NOCASE
          LIMIT ?1"
    ))?;
    let rows = statement.query_map([TOP_PLACES], |row| {
        Ok(PlaceCount {
            name: row.get(0)?,
            count: row.get(1)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

fn largest_albums(conn: &Connection) -> Result<Vec<AlbumCount>> {
    let mut statement = conn.prepare(
        "SELECT id, name, picture_count FROM album
          WHERE picture_count > 0
          ORDER BY picture_count DESC, name COLLATE NOCASE, id
          LIMIT ?1",
    )?;
    let rows = statement.query_map([TOP_ALBUMS], |row| {
        let id: String = row.get(0)?;
        Ok(AlbumCount {
            id: crate::reorganize::parse_uuid(id)?,
            name: row.get(1)?,
            count: row.get(2)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[cfg(test)]
mod tests {
    use rusqlite::params;

    use super::*;
    use crate::db::open_in_memory;

    fn add_event(conn: &Connection, label: Option<&str>, year: i32) -> Uuid {
        let id = Uuid::new_v4();
        conn.execute(
            "INSERT INTO event (id, label, date_precision, date_year, folder, created_at)
             VALUES (?1, ?2, 'year', ?3, ?1, 0)",
            params![id.to_string(), label, year],
        )
        .unwrap();
        id
    }

    fn add_picture(
        conn: &Connection,
        event: Uuid,
        precision: Option<&str>,
        year: Option<i32>,
        month: Option<u8>,
    ) -> Uuid {
        let id = Uuid::new_v4();
        conn.execute(
            "INSERT INTO picture (id, event_id, imported_at, date_precision, date_year, date_month)
             VALUES (?1, ?2, 0, ?3, ?4, ?5)",
            params![id.to_string(), event.to_string(), precision, year, month],
        )
        .unwrap();
        id
    }

    #[test]
    fn an_empty_library_has_zero_counts() {
        let statistics = library_statistics(&open_in_memory().unwrap()).unwrap();
        assert_eq!(statistics.pictures, 0);
        assert_eq!(statistics.storage_bytes, 0);
        assert!(statistics.years.is_empty());
        assert!(statistics.top_people.is_empty());
        let highlights = statistics.overview.highlights;
        assert!(highlights.oldest.is_none());
        assert!(highlights.busiest_day.is_none());
        assert!(highlights.closest_pair.is_none());
        assert_eq!(highlights.average_album, None);
    }

    #[test]
    fn dates_are_counted_by_year_month_and_decade() {
        let conn = open_in_memory().unwrap();
        let bucket = add_event(&conn, None, 1230);
        let named = add_event(&conn, Some("Holiday"), 1962);
        add_picture(&conn, bucket, Some("month"), Some(1987), Some(12));
        add_picture(&conn, bucket, Some("month"), Some(1987), Some(1));
        add_picture(&conn, bucket, Some("year"), Some(1987), None);
        add_picture(&conn, bucket, Some("decade"), Some(1950), None);
        add_picture(&conn, bucket, None, None, None);
        add_picture(&conn, named, None, None, None);

        let statistics = library_statistics(&conn).unwrap();
        let years: Vec<(i32, u32)> = statistics
            .years
            .iter()
            .map(|year| (year.year, year.count))
            .collect();
        assert_eq!(years, [(1962, 1), (1987, 3)]);
        let last = &statistics.years[1];
        assert_eq!((last.months[0], last.months[11], last.no_month), (1, 1, 1));
        assert_eq!(
            statistics.decades,
            [DecadeCount {
                decade: 1950,
                count: 1
            }]
        );
        assert_eq!(statistics.undated, 1);
        assert_eq!(statistics.events, 1);
        assert_eq!(
            statistics.overview.date_precision,
            DatePrecisionCount {
                day: 0,
                month: 2,
                year: 2,
                decade: 1,
                undated: 1
            }
        );
        let decades: Vec<(i32, u32)> = statistics
            .overview
            .by_decade
            .iter()
            .map(|decade| (decade.decade, decade.count))
            .collect();
        assert_eq!(decades, [(1950, 1), (1960, 1), (1980, 3)]);
    }

    fn set_moment(conn: &Connection, picture: Uuid, day: (i32, u8, u8), time: Option<&str>) {
        let date = PartialDate::day(day.0, day.1, day.2).unwrap();
        conn.execute(
            "UPDATE picture SET date_precision = 'day', date_year = ?2, date_month = ?3,
                date_day = ?4, sort_key = ?5, taken_time = ?6 WHERE id = ?1",
            params![
                picture.to_string(),
                day.0,
                day.1,
                day.2,
                date.sort_key(None),
                time
            ],
        )
        .unwrap();
    }

    #[test]
    fn overview_finds_the_edges_and_the_busiest_moments() {
        let conn = open_in_memory().unwrap();
        let bucket = add_event(&conn, None, 2007);
        let picture = || add_picture(&conn, bucket, None, None, None);
        let (oldest, first, second, newest) = (picture(), picture(), picture(), picture());
        picture();
        // 28 April 2007 was a Saturday, 29 April 2007 a Sunday, 1 January 1990 a Monday.
        set_moment(&conn, oldest, (1990, 1, 1), Some("00:00:00"));
        set_moment(&conn, first, (2007, 4, 28), Some("14:30:00"));
        set_moment(&conn, second, (2007, 4, 28), Some("00:12:00"));
        set_moment(&conn, newest, (2007, 4, 29), None);

        let overview = library_statistics(&conn).unwrap().overview;
        assert_eq!(overview.weekdays, [1, 0, 0, 0, 0, 2, 1]);
        assert_eq!(overview.hours.iter().sum::<u32>(), 2);
        assert_eq!((overview.hours[0], overview.hours[14]), (1, 1));
        let found = overview.highlights;
        assert_eq!(found.oldest.unwrap().picture.id, oldest);
        assert_eq!(found.newest.unwrap().picture.id, newest);
        let day = found.busiest_day.unwrap();
        assert_eq!(
            (Some(day.date), day.count),
            (PartialDate::day(2007, 4, 28), 2)
        );
        let year = found.busiest_year.unwrap();
        assert_eq!(
            (year.date, year.count),
            (PartialDate::Year { year: 2007 }, 3)
        );
    }

    #[test]
    fn overview_counts_people_together_and_cameras() {
        let conn = open_in_memory().unwrap();
        let bucket = add_event(&conn, None, 2020);
        let names = ["Rose", "Paul", "Marc"];
        let people: Vec<Uuid> = names
            .iter()
            .map(|name| {
                let id = Uuid::new_v4();
                conn.execute(
                    "INSERT INTO person (id, display_name, nicknames, created_at)
                     VALUES (?1, ?2, '[]', 0)",
                    params![id.to_string(), name],
                )
                .unwrap();
                id
            })
            .collect();
        let tagged: [(&[usize], &str); 5] = [
            (&[0, 1, 2], "A"),
            (&[0, 1], "A"),
            (&[2, 2], "B"),
            (&[], "C"),
            (&[], " "),
        ];
        for (number, (who, camera)) in tagged.iter().enumerate() {
            let picture = add_picture(&conn, bucket, None, None, None);
            conn.execute(
                "UPDATE picture SET camera_model = ?2 WHERE id = ?1",
                params![picture.to_string(), camera],
            )
            .unwrap();
            let version = Uuid::new_v4();
            conn.execute(
                "INSERT INTO version (id, picture_id, path, kind, is_primary, format, image_hash,
                    file_hash, file_size, created_at)
                 VALUES (?1, ?2, ?3, 'original', 1, 'jpeg', ?3, ?3, 1, 0)",
                params![version.to_string(), picture.to_string(), number.to_string()],
            )
            .unwrap();
            for person in *who {
                conn.execute(
                    "INSERT INTO face (id, picture_id, version_id, x, y, width, height,
                        person_id, status, source, created_at)
                     VALUES (?1, ?2, ?3, 0, 0, 1, 1, ?4, 'confirmed', 'manual', 0)",
                    params![
                        Uuid::new_v4().to_string(),
                        picture.to_string(),
                        version.to_string(),
                        people[*person].to_string()
                    ],
                )
                .unwrap();
            }
        }

        let overview = library_statistics(&conn).unwrap().overview;
        assert_eq!(
            overview.people_per_picture,
            PeoplePerPicture {
                nobody: 2,
                one: 1,
                two: 1,
                more: 1
            }
        );
        assert_eq!(overview.with_faces, 3);
        let pair = overview.highlights.closest_pair.unwrap();
        let mut together = [pair.first.display_name, pair.second.display_name];
        together.sort();
        assert_eq!((together, pair.count), (["Paul".into(), "Rose".into()], 2));
        assert_eq!(overview.cameras.models, 3);
        assert_eq!(overview.cameras.other, 0);
        assert_eq!(overview.cameras.top[0].name, "A");
        assert_eq!(overview.cameras.top[0].count, 2);
    }

    #[test]
    fn videos_places_and_locations_are_counted() {
        let conn = open_in_memory().unwrap();
        let bucket = add_event(&conn, None, 2020);
        let video = add_picture(&conn, bucket, None, None, None);
        let picture = add_picture(&conn, bucket, None, None, None);
        add_picture(&conn, bucket, None, None, None);
        conn.execute(
            "UPDATE picture SET kind = 'video' WHERE id = ?1",
            [video.to_string()],
        )
        .unwrap();
        conn.execute(
            "UPDATE picture SET latitude = 1, longitude = 2, place_country = 'Italy',
                place_city = ' ' WHERE id = ?1",
            [picture.to_string()],
        )
        .unwrap();

        let statistics = library_statistics(&conn).unwrap();
        assert_eq!((statistics.pictures, statistics.videos), (2, 1));
        assert_eq!(statistics.located, 1);
        assert_eq!(
            statistics.countries,
            [PlaceCount {
                name: "Italy".into(),
                count: 1
            }]
        );
        assert!(statistics.cities.is_empty());
    }
}
