//! Albums and date bounds for the shared timeline graph.

use std::collections::{HashMap, HashSet};

use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::catalog::{self, PictureThumb};
use crate::dates::{PartialDate, TimeOfDay};
use crate::error::{CoreError, Result};
use crate::layout::{self, AlbumDateMode};
use crate::people;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TimelinePlace {
    Library,
    Search,
    Album,
    Event,
    Person,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum TimelineBound {
    AlbumStart,
    AlbumEnd,
    EventStart,
    EventEnd,
    Born,
    Died,
    Today,
    Pictures,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TimelineAlbum {
    pub id: Uuid,
    pub name: String,
    pub parent_id: Option<Uuid>,
    pub start: Option<PartialDate>,
    pub end: Option<PartialDate>,
    pub start_time: Option<TimeOfDay>,
    pub end_time: Option<TimeOfDay>,
    pub cover: Option<PictureThumb>,
    /// Pictures of this album that belong on this timeline.
    pub picture_ids: Vec<Uuid>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TimelineBoard {
    pub albums: Vec<TimelineAlbum>,
    pub start: Option<PartialDate>,
    pub end: Option<PartialDate>,
    pub start_time: Option<TimeOfDay>,
    pub end_time: Option<TimeOfDay>,
    pub start_kind: TimelineBound,
    pub end_kind: TimelineBound,
}

#[derive(Debug, Clone)]
pub struct TimelineQuery {
    pub picture_ids: Vec<Uuid>,
    pub place: TimelinePlace,
    pub album_id: Option<Uuid>,
    pub event_id: Option<Uuid>,
    pub person_id: Option<Uuid>,
    /// Local calendar day, used when a person has no death date.
    pub today: PartialDate,
}

struct AlbumRow {
    id: Uuid,
    name: String,
    parent_id: Option<Uuid>,
    date_mode: AlbumDateMode,
    start: Option<PartialDate>,
    end: Option<PartialDate>,
    start_time: Option<TimeOfDay>,
    end_time: Option<TimeOfDay>,
    on_timeline: bool,
    cover_id: Option<Uuid>,
    first: Option<PartialDate>,
    last: Option<PartialDate>,
}

/// Albums and the date range drawn above a timeline.
pub fn board(conn: &Connection, query: &TimelineQuery) -> Result<TimelineBoard> {
    crate::album_cache::ensure(conn)?;
    let pictures: HashSet<Uuid> = query.picture_ids.iter().copied().collect();
    let albums = load_albums(conn)?;
    let members = membership(conn, query.person_id)?;
    let shown = albums_for(query, &albums, &members, &pictures);
    let mut timeline_albums = Vec::new();
    for album in shown {
        let (start, end) = layout::album_display_range(
            album.date_mode,
            album.start,
            album.end,
            album.first,
            album.last,
        );
        let picture_ids = members
            .get(&album.id)
            .into_iter()
            .flatten()
            .copied()
            .filter(|id| query.place == TimelinePlace::Album || pictures.contains(id))
            .collect::<Vec<_>>();
        let mut picture_ids = picture_ids;
        picture_ids.sort();
        let cover = match album.cover_id {
            Some(id) => catalog::picture_thumb(conn, id)?,
            None => None,
        };
        let timed = album.date_mode == AlbumDateMode::Manual;
        timeline_albums.push(TimelineAlbum {
            id: album.id,
            name: album.name.clone(),
            parent_id: album.parent_id,
            start,
            end,
            start_time: timed.then_some(album.start_time).flatten(),
            end_time: timed.then_some(album.end_time).flatten(),
            cover,
            picture_ids,
        });
    }
    timeline_albums.sort_by(|left, right| left.name.cmp(&right.name).then(left.id.cmp(&right.id)));
    let TimelineBounds {
        start,
        end,
        start_time,
        end_time,
        start_kind,
        end_kind,
    } = bounds(conn, query, &albums, &timeline_albums)?;
    Ok(TimelineBoard {
        albums: timeline_albums,
        start,
        end,
        start_time,
        end_time,
        start_kind,
        end_kind,
    })
}

fn albums_for<'a>(
    query: &TimelineQuery,
    albums: &'a [AlbumRow],
    members: &HashMap<Uuid, Vec<Uuid>>,
    pictures: &HashSet<Uuid>,
) -> Vec<&'a AlbumRow> {
    let by_id: HashMap<Uuid, &AlbumRow> = albums.iter().map(|album| (album.id, album)).collect();
    albums
        .iter()
        .filter(|album| album.on_timeline)
        .filter(|album| match query.place {
            TimelinePlace::Album => query
                .album_id
                .is_some_and(|root| album.id != root && is_descendant(album.id, root, &by_id)),
            TimelinePlace::Person => members.get(&album.id).is_some_and(|ids| !ids.is_empty()),
            TimelinePlace::Library | TimelinePlace::Search | TimelinePlace::Event => members
                .get(&album.id)
                .is_some_and(|ids| ids.iter().any(|id| pictures.contains(id))),
        })
        .collect()
}

fn bounds(
    conn: &Connection,
    query: &TimelineQuery,
    albums: &[AlbumRow],
    shown: &[TimelineAlbum],
) -> Result<TimelineBounds> {
    let mut start = None;
    let mut end = None;
    let mut start_time = None;
    let mut end_time = None;
    let mut start_kind = TimelineBound::Pictures;
    let mut end_kind = TimelineBound::Pictures;

    match query.place {
        TimelinePlace::Album => {
            let album_id = query
                .album_id
                .ok_or(CoreError::AlbumNotFound(Uuid::nil()))?;
            let album = albums
                .iter()
                .find(|album| album.id == album_id)
                .ok_or(CoreError::AlbumNotFound(album_id))?;
            let (album_start, album_end) = layout::album_display_range(
                album.date_mode,
                album.start,
                album.end,
                album.first,
                album.last,
            );
            if album_start.is_some() {
                start = album_start;
                start_kind = TimelineBound::AlbumStart;
                if album.date_mode == AlbumDateMode::Manual {
                    start_time = album.start_time;
                }
            }
            if album_end.or(album_start).is_some() {
                end = album_end.or(album_start);
                end_kind = TimelineBound::AlbumEnd;
                if album.date_mode == AlbumDateMode::Manual {
                    end_time = album.end_time;
                }
            }
        }
        TimelinePlace::Event => {
            let event_id = query
                .event_id
                .ok_or(CoreError::EventNotFound(Uuid::nil()))?;
            let event = catalog::event(conn, event_id)?;
            if event.date.is_some() {
                start = event.date;
                start_kind = TimelineBound::EventStart;
            }
            if event.end.or(event.date).is_some() {
                end = event.end.or(event.date);
                end_kind = TimelineBound::EventEnd;
            }
        }
        TimelinePlace::Person => {
            let person_id = query
                .person_id
                .ok_or(CoreError::PersonNotFound(Uuid::nil()))?;
            let person = people::get_person(conn, person_id)?;
            if person.birth.is_some() {
                start = person.birth;
                start_kind = TimelineBound::Born;
            }
            if let Some(death) = person.death {
                end = Some(death);
                end_kind = TimelineBound::Died;
            } else {
                end = Some(query.today);
                end_kind = TimelineBound::Today;
            }
        }
        TimelinePlace::Library | TimelinePlace::Search => {}
    }

    for album in shown {
        start = earlier(start, album.start);
        end = later(end, album.end.or(album.start));
    }
    let (picture_start, picture_end) = picture_span(conn, &query.picture_ids)?;
    if start.is_none() {
        start = picture_start;
        start_kind = TimelineBound::Pictures;
    } else if let (Some(bound), Some(picture)) = (start, picture_start)
        && compare_date(picture, bound) == std::cmp::Ordering::Less
    {
        start = Some(picture);
    }
    if end.is_none() {
        end = picture_end.or(start);
        end_kind = TimelineBound::Pictures;
    } else if let (Some(bound), Some(picture)) = (end, picture_end)
        && compare_date(picture, bound) == std::cmp::Ordering::Greater
    {
        end = Some(picture);
    }
    if start.is_some() && end.is_none() {
        end = start;
    }
    Ok(TimelineBounds {
        start,
        end,
        start_time,
        end_time,
        start_kind,
        end_kind,
    })
}

struct TimelineBounds {
    start: Option<PartialDate>,
    end: Option<PartialDate>,
    start_time: Option<TimeOfDay>,
    end_time: Option<TimeOfDay>,
    start_kind: TimelineBound,
    end_kind: TimelineBound,
}

fn picture_span(
    conn: &Connection,
    picture_ids: &[Uuid],
) -> Result<(Option<PartialDate>, Option<PartialDate>)> {
    let mut start = None;
    let mut end = None;
    let mut statement = conn.prepare(
        "SELECT date_precision, date_year, date_month, date_day FROM picture WHERE id = ?1",
    )?;
    for id in picture_ids {
        let date = statement
            .query_row([id.to_string()], |row| catalog::date_from_row(row, 0))
            .unwrap_or(None);
        start = earlier(start, date);
        end = later(end, date);
    }
    Ok((start, end))
}

fn membership(conn: &Connection, person_id: Option<Uuid>) -> Result<HashMap<Uuid, Vec<Uuid>>> {
    let sql = if person_id.is_some() {
        "SELECT album_id, picture_id FROM album_person_picture WHERE person_id = ?1"
    } else {
        "SELECT album_id, picture_id FROM album_member"
    };
    let mut statement = conn.prepare(sql)?;
    let mut rows = if let Some(person_id) = person_id {
        statement.query([person_id.to_string()])?
    } else {
        statement.query([])?
    };
    let mut members: HashMap<Uuid, Vec<Uuid>> = HashMap::new();
    while let Some(row) = rows.next()? {
        let album_id = parse_id(&row.get::<_, String>(0)?)?;
        let picture_id = parse_id(&row.get::<_, String>(1)?)?;
        members.entry(album_id).or_default().push(picture_id);
    }
    Ok(members)
}

fn load_albums(conn: &Connection) -> Result<Vec<AlbumRow>> {
    let mut statement = conn.prepare(
        "SELECT id, name, parent_id, date_mode,
                start_precision, start_year, start_month, start_day,
                end_precision, end_year, end_month, end_day,
                start_time, end_time, on_timeline, shown_cover_id,
                first_precision, first_year, first_month, first_day,
                last_precision, last_year, last_month, last_day
         FROM album",
    )?;
    let rows = statement
        .query_map([], |row| {
            let mode: String = row.get(3)?;
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, Option<String>>(2)?,
                AlbumDateMode::parse(&mode).unwrap_or(AlbumDateMode::Unknown),
                catalog::date_from_row(row, 4)?,
                catalog::date_from_row(row, 8)?,
                row.get::<_, Option<String>>(12)?,
                row.get::<_, Option<String>>(13)?,
                row.get::<_, i64>(14)? != 0,
                row.get::<_, Option<String>>(15)?,
                catalog::date_from_row(row, 16)?,
                catalog::date_from_row(row, 20)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    rows.into_iter()
        .map(
            |(
                id,
                name,
                parent_id,
                date_mode,
                start,
                end,
                start_time,
                end_time,
                on_timeline,
                cover_id,
                first,
                last,
            )| {
                Ok(AlbumRow {
                    id: parse_id(&id)?,
                    name,
                    parent_id: parent_id.as_deref().map(parse_id).transpose()?,
                    date_mode,
                    start,
                    end,
                    start_time: start_time.as_deref().and_then(TimeOfDay::parse),
                    end_time: end_time.as_deref().and_then(TimeOfDay::parse),
                    on_timeline,
                    cover_id: cover_id.as_deref().map(parse_id).transpose()?,
                    first,
                    last,
                })
            },
        )
        .collect()
}

fn is_descendant(album_id: Uuid, root: Uuid, by_id: &HashMap<Uuid, &AlbumRow>) -> bool {
    let mut current = by_id.get(&album_id).and_then(|album| album.parent_id);
    let mut guard = 0;
    while let Some(id) = current {
        if id == root {
            return true;
        }
        if guard > 64 {
            return false;
        }
        current = by_id.get(&id).and_then(|album| album.parent_id);
        guard += 1;
    }
    false
}

fn earlier(left: Option<PartialDate>, right: Option<PartialDate>) -> Option<PartialDate> {
    match (left, right) {
        (Some(left), Some(right)) => Some(if compare_date(right, left).is_lt() {
            right
        } else {
            left
        }),
        (Some(left), None) => Some(left),
        (None, right) => right,
    }
}

fn later(left: Option<PartialDate>, right: Option<PartialDate>) -> Option<PartialDate> {
    match (left, right) {
        (Some(left), Some(right)) => Some(if compare_date(right, left).is_gt() {
            right
        } else {
            left
        }),
        (Some(left), None) => Some(left),
        (None, right) => right,
    }
}

fn compare_date(left: PartialDate, right: PartialDate) -> std::cmp::Ordering {
    date_key(left).cmp(&date_key(right))
}

fn date_key(date: PartialDate) -> (i32, u8, u8) {
    match date {
        PartialDate::Day { year, month, day } => (year, month, day),
        PartialDate::Month { year, month } => (year, month, 1),
        PartialDate::Year { year } => (year, 1, 1),
        PartialDate::Decade { decade } => (decade, 1, 1),
    }
}

fn parse_id(text: &str) -> Result<Uuid> {
    Uuid::parse_str(text).map_err(|error| {
        CoreError::Database(rusqlite::Error::FromSqlConversionFailure(
            0,
            rusqlite::types::Type::Text,
            Box::new(error),
        ))
    })
}

#[cfg(test)]
mod tests {
    use rusqlite::params;
    use uuid::Uuid;

    use super::*;
    use crate::catalog::{self, NewPicture, NewVersion};
    use crate::db::open_in_memory;
    use crate::formats::Format;
    use crate::layout::EventKey;
    use crate::metadata::PlaceName;
    use crate::organize::{
        create_album, create_child_album, set_album_dates, set_album_on_timeline,
        set_album_pictures, set_album_times,
    };

    #[test]
    fn album_timeline_lists_dated_subalbums_and_skips_hidden_ones() {
        let mut conn = open_in_memory().unwrap();
        let picture = add_picture(&mut conn, 2022, 2, 26);
        let hidden_picture = add_picture(&mut conn, 2022, 2, 28);
        let parent = create_album(&conn, "Trip").unwrap();
        let child = create_child_album(&conn, "Subalbum 1", Some(parent.id)).unwrap();
        let hidden = create_child_album(&conn, "Scans", Some(parent.id)).unwrap();
        set_album_pictures(std::path::Path::new("."), &conn, child.id, &[picture]).unwrap();
        set_album_pictures(
            std::path::Path::new("."),
            &conn,
            hidden.id,
            &[hidden_picture],
        )
        .unwrap();
        set_album_dates(
            std::path::Path::new("."),
            &conn,
            parent.id,
            "manual",
            PartialDate::day(2022, 2, 25),
            PartialDate::day(2022, 3, 1),
        )
        .unwrap();
        set_album_dates(
            std::path::Path::new("."),
            &conn,
            child.id,
            "manual",
            PartialDate::day(2022, 2, 26),
            PartialDate::day(2022, 2, 26),
        )
        .unwrap();
        set_album_times(
            &conn,
            child.id,
            TimeOfDay::parse("09:00:00"),
            TimeOfDay::parse("18:00:00"),
        )
        .unwrap();
        set_album_on_timeline(std::path::Path::new("."), &conn, hidden.id, false).unwrap();

        let board = board(
            &conn,
            &TimelineQuery {
                picture_ids: vec![picture, hidden_picture],
                place: TimelinePlace::Album,
                album_id: Some(parent.id),
                event_id: None,
                person_id: None,
                today: PartialDate::day(2022, 3, 1).unwrap(),
            },
        )
        .unwrap();
        assert_eq!(board.start, PartialDate::day(2022, 2, 25));
        assert_eq!(board.end, PartialDate::day(2022, 3, 1));
        assert_eq!(board.start_kind, TimelineBound::AlbumStart);
        assert_eq!(board.end_kind, TimelineBound::AlbumEnd);
        assert_eq!(board.albums.len(), 1);
        assert_eq!(board.albums[0].id, child.id);
        assert_eq!(board.albums[0].start_time, TimeOfDay::parse("09:00:00"));
        assert_eq!(board.albums[0].picture_ids, vec![picture]);
    }

    #[test]
    fn living_person_timeline_ends_today() {
        let conn = open_in_memory().unwrap();
        let person = add_person(&conn, "Rose", PartialDate::day(2022, 2, 25), None);
        let today = PartialDate::day(2022, 3, 4).unwrap();
        let board = board(
            &conn,
            &TimelineQuery {
                picture_ids: vec![],
                place: TimelinePlace::Person,
                album_id: None,
                event_id: None,
                person_id: Some(person),
                today,
            },
        )
        .unwrap();
        assert_eq!(board.start, PartialDate::day(2022, 2, 25));
        assert_eq!(board.end, Some(today));
        assert_eq!(board.start_kind, TimelineBound::Born);
        assert_eq!(board.end_kind, TimelineBound::Today);
    }

    #[test]
    fn person_timeline_ends_on_the_death_date() {
        let conn = open_in_memory().unwrap();
        let person = add_person(
            &conn,
            "Paul",
            PartialDate::day(2022, 2, 25),
            PartialDate::day(2022, 3, 1),
        );
        let board = board(
            &conn,
            &TimelineQuery {
                picture_ids: vec![],
                place: TimelinePlace::Person,
                album_id: None,
                event_id: None,
                person_id: Some(person),
                today: PartialDate::day(2026, 12, 25).unwrap(),
            },
        )
        .unwrap();
        assert_eq!(board.end, PartialDate::day(2022, 3, 1));
        assert_eq!(board.end_kind, TimelineBound::Died);
    }

    fn add_person(
        conn: &Connection,
        name: &str,
        birth: Option<PartialDate>,
        death: Option<PartialDate>,
    ) -> Uuid {
        let id = Uuid::new_v4();
        let (bp, by, bm, bd) = date_columns(birth);
        let (dp, dy, dm, dd) = date_columns(death);
        conn.execute(
            "INSERT INTO person (id, display_name, given_name, nicknames, created_at,
                birth_precision, birth_year, birth_month, birth_day,
                death_precision, death_year, death_month, death_day)
             VALUES (?1, ?2, ?2, '[]', 0, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![id.to_string(), name, bp, by, bm, bd, dp, dy, dm, dd],
        )
        .unwrap();
        id
    }

    fn date_columns(
        date: Option<PartialDate>,
    ) -> (Option<&'static str>, Option<i32>, Option<u8>, Option<u8>) {
        match date {
            Some(PartialDate::Day { year, month, day }) => {
                (Some("day"), Some(year), Some(month), Some(day))
            }
            Some(PartialDate::Month { year, month }) => {
                (Some("month"), Some(year), Some(month), None)
            }
            Some(PartialDate::Year { year }) => (Some("year"), Some(year), None, None),
            Some(PartialDate::Decade { decade }) => (Some("decade"), Some(decade), None, None),
            None => (None, None, None, None),
        }
    }

    fn add_picture(conn: &mut rusqlite::Connection, year: i32, month: u8, day: u8) -> Uuid {
        let key = EventKey {
            date: PartialDate::day(year, month, day),
            label: Some("Trip".into()),
        };
        let event_id = catalog::find_or_create_event(conn, &key, "2022/Trip").unwrap();
        let picture = Uuid::new_v4();
        catalog::insert_picture(
            conn,
            &NewPicture {
                id: picture,
                event_id,
                date: PartialDate::day(year, month, day),
                time: None,
                description: None,
                gps: None,
                place: &PlaceName::default(),
                camera_make: None,
                camera_model: None,
                keywords: &[],
                has_thumbnail: true,
            },
            &NewVersion {
                picture_id: picture,
                path: &format!("2022/{picture}.jpg"),
                format: Format::Jpeg,
                image_hash: &picture.to_string(),
                file_hash: &picture.to_string(),
                file_size: 1,
                dimensions: None,
                orientation: None,
                source_path: None,
                file_modified: Some(1),
                kind: "original",
                tool: None,
                notes: None,
                perceptual_hash: None,
            },
        )
        .unwrap();
        picture
    }
}
