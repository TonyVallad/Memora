//! Search pictures by people, place, date, keyword, album, version, and status.

use rusqlite::types::Value;
use rusqlite::{Connection, params_from_iter};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::catalog::{self, NAMED_EVENT_JOIN, PictureThumb};
use crate::dates::{self, PartialDate};
use crate::error::Result;
use crate::geo;
use crate::people::{self, FaceBox, PersonSummary};

const SUGGESTION_LIMIT: usize = 8;

/// Which pictures of an album to include (home `picture.album_id`).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AlbumScope {
    /// Open album and every descendant.
    #[default]
    All,
    /// Only pictures whose home is the open album (no subalbum).
    Direct,
    /// Only pictures whose home is this child album.
    Child,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PictureQuery {
    pub people: Vec<Uuid>,
    /// Every chosen person must be in the picture. Otherwise any of them matches.
    pub match_all_people: bool,
    pub place: Option<String>,
    pub year_from: Option<i32>,
    pub year_to: Option<i32>,
    pub keyword: Option<String>,
    /// Description, keyword, or place text.
    pub text: Option<String>,
    pub album_id: Option<Uuid>,
    /// With `album_id`: all / direct / one child. Ignored without an album.
    pub album_scope: AlbumScope,
    /// Required when `album_scope` is `Child`.
    pub album_child_id: Option<Uuid>,
    pub event_id: Option<Uuid>,
    pub version_kind: Option<String>,
    pub untagged_faces: bool,
    pub no_location: bool,
    pub no_date: bool,
    /// Pictures whose home album is empty.
    pub no_album: bool,
    /// Pictures dated on this exact day. Other precisions are left out.
    pub day: Option<PartialDate>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub id: Uuid,
    pub has_thumbnail: bool,
    pub event_id: Uuid,
    pub event_label: Option<String>,
    /// Date of the event, when the event has a name.
    pub event_date: Option<PartialDate>,
    pub event_end: Option<PartialDate>,
    pub date: Option<PartialDate>,
    /// Exact time of day when known (EXIF); used for chronological sort within a day.
    pub time: Option<dates::TimeOfDay>,
    /// Primary version path inside the library (for name sort and list view).
    pub path: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    /// Primary (favorite) version id.
    pub primary_version_id: Option<Uuid>,
    /// Original version id (for gallery thumbs when not showing the favorite).
    pub original_version_id: Option<Uuid>,
    /// Verso version id when this picture has a verso.
    pub verso_version_id: Option<Uuid>,
    /// True when a version other than the original or a verso is missing an alignment point.
    pub needs_alignment: bool,
    /// Confirmed people, so a timeline can draw one lane per person.
    pub people: Vec<Uuid>,
    pub video: bool,
    pub file_name: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Suggestion {
    Person {
        id: Uuid,
        label: String,
        avatar: Option<FaceBox>,
    },
    Place {
        name: String,
    },
    Decade {
        year: i32,
    },
    Year {
        year: i32,
    },
    Keyword {
        name: String,
    },
    Album {
        id: Uuid,
        name: String,
        cover: Option<PictureThumb>,
    },
    Version {
        version_kind: String,
    },
    Status {
        status: String,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeBoard {
    pub missing_date: u64,
    pub missing_location: u64,
    pub recent_versions: Vec<PictureThumb>,
    pub recently_tagged: Vec<PersonSummary>,
    pub featured: Vec<PersonSummary>,
}

pub fn search(conn: &Connection, query: &PictureQuery) -> Result<Vec<SearchHit>> {
    let started = std::time::Instant::now();
    let (sql, args) = statement(conn, query)?;
    let mut prepared = conn.prepare(&sql)?;
    let rows = prepared
        .query_map(params_from_iter(args.iter()), read_hit)?
        .collect::<std::result::Result<Vec<_>, _>>()?;
    tracing::debug!(
        pictures = rows.len(),
        elapsed_ms = started.elapsed().as_millis() as u64,
        "search"
    );
    Ok(rows)
}

pub fn suggest(conn: &Connection, text: &str) -> Result<Vec<Suggestion>> {
    let text = text.trim();
    if text.chars().count() < 2 {
        return Ok(Vec::new());
    }
    let folded = geo::fold(text);
    let mut found = Vec::new();
    for person in people::list_people(conn)? {
        if found.len() >= SUGGESTION_LIMIT {
            break;
        }
        let label = person_label(&person);
        if starts_with(&label, &folded) {
            found.push(Suggestion::Person {
                id: person.id,
                label,
                avatar: person.avatar,
            });
        }
    }
    push_dates(&mut found, text);
    push_names(
        conn,
        &mut found,
        &folded,
        "SELECT DISTINCT place_country FROM picture WHERE place_country IS NOT NULL
         UNION SELECT DISTINCT place_city FROM picture WHERE place_city IS NOT NULL
         UNION SELECT DISTINCT place_region FROM picture WHERE place_region IS NOT NULL
         UNION SELECT DISTINCT place_country FROM event WHERE place_country IS NOT NULL
         UNION SELECT DISTINCT place_city FROM event WHERE place_city IS NOT NULL",
        |name| Suggestion::Place { name },
    )?;
    push_names(
        conn,
        &mut found,
        &folded,
        "SELECT keyword FROM picture_keyword GROUP BY keyword COLLATE NOCASE",
        |name| Suggestion::Keyword { name },
    )?;
    if found.len() < SUGGESTION_LIMIT {
        for album in crate::organize::list_albums(conn)? {
            if found.len() >= SUGGESTION_LIMIT {
                break;
            }
            if starts_with(&album.name, &folded) {
                found.push(Suggestion::Album {
                    id: album.id,
                    name: album.name,
                    cover: album.cover,
                });
            }
        }
    }
    for kind in [
        "original",
        "restored",
        "colorized",
        "upscaled",
        "cropped",
        "edited",
        "other",
    ] {
        if found.len() >= SUGGESTION_LIMIT {
            break;
        }
        if kind.starts_with(folded.as_str()) {
            found.push(Suggestion::Version {
                version_kind: kind.to_owned(),
            });
        }
    }
    for status in ["untaggedFaces", "noLocation", "noDate"] {
        if found.len() >= SUGGESTION_LIMIT {
            break;
        }
        if geo::fold(status).contains(&folded) {
            found.push(Suggestion::Status {
                status: status.to_owned(),
            });
        }
    }
    found.truncate(SUGGESTION_LIMIT);
    tracing::debug!(
        query_len = text.chars().count(),
        hits = found.len(),
        "suggestions"
    );
    Ok(found)
}

pub fn home_board(conn: &Connection) -> Result<HomeBoard> {
    let missing_date: i64 = conn.query_row(
        &format!(
            "SELECT COUNT(*) FROM picture p {NAMED_EVENT_JOIN}
             WHERE p.date_year IS NULL AND named.date_year IS NULL"
        ),
        [],
        |row| row.get(0),
    )?;
    let missing_location: i64 = conn.query_row(
        "SELECT COUNT(*) FROM picture WHERE latitude IS NULL OR longitude IS NULL",
        [],
        |row| row.get(0),
    )?;
    let mut versions = conn.prepare(
        "SELECT p.id FROM version v
         JOIN picture p ON p.id = v.picture_id
         WHERE v.kind != 'original'
         ORDER BY v.created_at DESC LIMIT 12",
    )?;
    let recent_ids = versions
        .query_map([], |row| row.get::<_, String>(0))?
        .collect::<std::result::Result<Vec<_>, _>>()?;
    let mut recent_versions = Vec::new();
    for id in recent_ids {
        if let Some(thumb) = catalog::picture_thumb(conn, parse_id(id)?)? {
            recent_versions.push(thumb);
        }
    }
    let featured = featured(conn, 8)?;
    let recently_tagged = recently_tagged(conn, 8)?;
    Ok(HomeBoard {
        missing_date: missing_date as u64,
        missing_location: missing_location as u64,
        recent_versions,
        recently_tagged,
        featured,
    })
}

fn featured(conn: &Connection, limit: usize) -> Result<Vec<PersonSummary>> {
    let mut people = people::list_people(conn)?;
    people.retain(|person| person.picture_count > 0);
    people.sort_by(|a, b| {
        b.picture_count
            .cmp(&a.picture_count)
            .then_with(|| a.display_name.cmp(&b.display_name))
    });
    people.truncate(limit);
    Ok(people)
}

fn recently_tagged(conn: &Connection, limit: usize) -> Result<Vec<PersonSummary>> {
    let mut statement = conn.prepare(
        "SELECT person_id FROM face
         WHERE status = 'confirmed' AND person_id IS NOT NULL
         GROUP BY person_id
         ORDER BY MAX(created_at) DESC
         LIMIT ?1",
    )?;
    let ids = statement
        .query_map(rusqlite::params![limit as i64], |row| {
            row.get::<_, String>(0)
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let people = people::list_people(conn)?;
    Ok(ids
        .into_iter()
        .filter_map(|id| {
            let id = parse_id(id).ok()?;
            people.iter().find(|person| person.id == id).cloned()
        })
        .collect())
}

fn statement(conn: &Connection, query: &PictureQuery) -> Result<(String, Vec<Value>)> {
    let mut sql = String::from(
        "SELECT p.id, p.has_thumbnail, p.event_id, e.label,
                p.date_precision, p.date_year, p.date_month, p.date_day,
                named.date_precision, named.date_year, named.date_month, named.date_day,
                named.end_precision, named.end_year, named.end_month, named.end_day,
                (SELECT group_concat(DISTINCT f.person_id) FROM face f
                  WHERE f.picture_id = p.id AND f.status = 'confirmed'),
                (SELECT v.path FROM version v WHERE v.picture_id = p.id AND v.is_primary = 1 LIMIT 1),
                (SELECT v.width FROM version v WHERE v.picture_id = p.id AND v.is_primary = 1 LIMIT 1),
                (SELECT v.height FROM version v WHERE v.picture_id = p.id AND v.is_primary = 1 LIMIT 1),
                (SELECT v.id FROM version v WHERE v.picture_id = p.id AND v.is_primary = 1 LIMIT 1),
                (SELECT v.id FROM version v WHERE v.picture_id = p.id AND v.kind = 'original' LIMIT 1),
                p.taken_time,
                (SELECT v.id FROM version v WHERE v.picture_id = p.id AND v.kind = 'verso' LIMIT 1),
                EXISTS (
                  SELECT 1 FROM version v
                   WHERE v.picture_id = p.id
                     AND v.kind != 'original'
                     AND v.kind != 'verso'
                ) AND (
                  EXISTS (
                    SELECT 1 FROM version o
                     WHERE o.picture_id = p.id AND o.kind = 'original'
                       AND (o.align_p1_x IS NULL OR o.align_p2_x IS NULL)
                  ) OR EXISTS (
                    SELECT 1 FROM version v
                     WHERE v.picture_id = p.id
                       AND v.kind != 'original'
                       AND v.kind != 'verso'
                       AND (v.align_p1_x IS NULL OR v.align_p2_x IS NULL)
                  )
                ),
                p.kind
         FROM picture p JOIN event e ON e.id = p.event_id",
    );
    sql.push_str(&format!(" {NAMED_EVENT_JOIN} WHERE 1 = 1"));
    let mut args = Vec::new();
    if query.match_all_people {
        for id in &query.people {
            sql.push_str(
                " AND EXISTS (SELECT 1 FROM face f WHERE f.picture_id = p.id AND f.status = 'confirmed' AND f.person_id = ?)",
            );
            args.push(Value::Text(id.to_string()));
        }
    } else if !query.people.is_empty() {
        let marks = vec!["?"; query.people.len()].join(", ");
        sql.push_str(&format!(
            " AND EXISTS (SELECT 1 FROM face f WHERE f.picture_id = p.id AND f.status = 'confirmed' AND f.person_id IN ({marks}))"
        ));
        for id in &query.people {
            args.push(Value::Text(id.to_string()));
        }
    }
    if let Some(place) = cleaned(&query.place) {
        sql.push_str(
            " AND (p.place_city LIKE ? COLLATE NOCASE OR p.place_region LIKE ? COLLATE NOCASE
               OR p.place_country LIKE ? COLLATE NOCASE OR p.place_location LIKE ? COLLATE NOCASE
               OR e.place_city LIKE ? COLLATE NOCASE OR e.place_region LIKE ? COLLATE NOCASE
               OR e.place_country LIKE ? COLLATE NOCASE OR e.place_location LIKE ? COLLATE NOCASE)",
        );
        let like = format!("%{place}%");
        for _ in 0..8 {
            args.push(Value::Text(like.clone()));
        }
    }
    if let (Some(from), Some(to)) = (query.year_from, query.year_to) {
        let (from, to) = if from > to { (to, from) } else { (from, to) };
        sql.push_str(" AND COALESCE(p.date_year, named.date_year) BETWEEN ? AND ?");
        args.push(Value::Integer(i64::from(from)));
        args.push(Value::Integer(i64::from(to)));
    }
    if let Some(keyword) = cleaned(&query.keyword) {
        sql.push_str(
            " AND EXISTS (SELECT 1 FROM picture_keyword k WHERE k.picture_id = p.id AND k.keyword = ? COLLATE NOCASE)",
        );
        args.push(Value::Text(keyword));
    }
    if let Some(text) = cleaned(&query.text) {
        sql.push_str(
            " AND (p.description LIKE ? COLLATE NOCASE
               OR EXISTS (SELECT 1 FROM picture_keyword k WHERE k.picture_id = p.id AND k.keyword LIKE ? COLLATE NOCASE)
               OR p.place_city LIKE ? COLLATE NOCASE OR p.place_country LIKE ? COLLATE NOCASE)",
        );
        let like = format!("%{text}%");
        for _ in 0..4 {
            args.push(Value::Text(like.clone()));
        }
    }
    if let Some(album) = query.album_id {
        push_album_filter(&mut sql, &mut args, conn, album, query)?;
    }
    if let Some(event) = query.event_id {
        sql.push_str(" AND p.event_id = ?");
        args.push(Value::Text(event.to_string()));
    }
    if let Some(kind) = cleaned(&query.version_kind) {
        sql.push_str(
            " AND EXISTS (SELECT 1 FROM version v WHERE v.picture_id = p.id AND v.kind = ?)",
        );
        args.push(Value::Text(kind));
    }
    if query.untagged_faces {
        sql.push_str(
            " AND EXISTS (SELECT 1 FROM face f WHERE f.picture_id = p.id AND f.status != 'confirmed')",
        );
    }
    if query.no_location {
        sql.push_str(" AND (p.latitude IS NULL OR p.longitude IS NULL) AND (e.latitude IS NULL OR e.longitude IS NULL)");
    }
    if query.no_date {
        sql.push_str(" AND p.date_year IS NULL AND named.date_year IS NULL");
    }
    if query.no_album {
        sql.push_str(" AND p.album_id IS NULL");
    }
    if let Some(PartialDate::Day { year, month, day }) = query.day {
        sql.push_str(
            " AND p.date_precision = 'day' AND p.date_year = ? AND p.date_month = ? AND p.date_day = ?",
        );
        args.push(Value::Integer(i64::from(year)));
        args.push(Value::Integer(i64::from(month)));
        args.push(Value::Integer(i64::from(day)));
    }
    sql.push_str(" ORDER BY COALESCE(p.sort_key, named.sort_key) IS NULL, COALESCE(p.sort_key, named.sort_key) DESC, p.id");
    Ok((sql, args))
}

fn push_album_filter(
    sql: &mut String,
    args: &mut Vec<Value>,
    conn: &Connection,
    album: Uuid,
    query: &PictureQuery,
) -> Result<()> {
    match query.album_scope {
        AlbumScope::Direct => {
            sql.push_str(" AND p.album_id = ?");
            args.push(Value::Text(album.to_string()));
        }
        AlbumScope::Child => {
            let child = query.album_child_id.unwrap_or(album);
            sql.push_str(" AND p.album_id = ?");
            args.push(Value::Text(child.to_string()));
        }
        AlbumScope::All => {
            let ids = album_subtree_ids(conn, album)?;
            let marks = vec!["?"; ids.len()].join(", ");
            sql.push_str(&format!(" AND p.album_id IN ({marks})"));
            for id in ids {
                args.push(Value::Text(id.to_string()));
            }
        }
    }
    Ok(())
}

fn album_subtree_ids(conn: &Connection, root: Uuid) -> Result<Vec<Uuid>> {
    let mut statement = conn.prepare("SELECT id, parent_id FROM album")?;
    let rows = statement
        .query_map([], |row| {
            let parent: Option<String> = row.get(1)?;
            Ok((parse_id(row.get(0)?)?, parent.map(parse_id).transpose()?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut ids = vec![root];
    let mut guard = std::collections::HashSet::from([root]);
    let mut grew = true;
    while grew {
        grew = false;
        for (id, parent) in &rows {
            if let Some(parent) = parent
                && guard.contains(parent)
                && guard.insert(*id)
            {
                ids.push(*id);
                grew = true;
            }
        }
    }
    Ok(ids)
}

fn read_hit(row: &rusqlite::Row<'_>) -> rusqlite::Result<SearchHit> {
    let people = row
        .get::<_, Option<String>>(16)?
        .unwrap_or_default()
        .split(',')
        .filter(|part| !part.is_empty())
        .map(|part| parse_id(part.to_owned()))
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let taken_time: Option<String> = row.get(22)?;
    Ok(SearchHit {
        id: parse_id(row.get(0)?)?,
        has_thumbnail: row.get::<_, i64>(1)? != 0,
        event_id: parse_id(row.get(2)?)?,
        event_label: row.get(3)?,
        date: catalog::date_from_row(row, 4)?,
        event_date: catalog::date_from_row(row, 8)?,
        event_end: catalog::date_from_row(row, 12)?,
        people,
        path: row.get::<_, Option<String>>(17)?.unwrap_or_default(),
        width: positive_u32(row.get(18)?),
        height: positive_u32(row.get(19)?),
        primary_version_id: row
            .get::<_, Option<String>>(20)?
            .map(parse_id)
            .transpose()?,
        original_version_id: row
            .get::<_, Option<String>>(21)?
            .map(parse_id)
            .transpose()?,
        time: taken_time.as_deref().and_then(parse_taken_time),
        verso_version_id: row
            .get::<_, Option<String>>(23)?
            .map(parse_id)
            .transpose()?,
        needs_alignment: row.get::<_, i64>(24)? != 0,
        video: row.get::<_, String>(25)? == "video",
        file_name: {
            let path = row.get::<_, Option<String>>(17)?.unwrap_or_default();
            let relative = crate::video::relative_path(&path).unwrap_or(&path);
            relative
                .rsplit('/')
                .next()
                .filter(|name| !name.is_empty())
                .map(str::to_owned)
        },
    })
}

fn parse_taken_time(text: &str) -> Option<dates::TimeOfDay> {
    let mut parts = text.split(':').map(|part| part.parse::<u8>().ok());
    Some(dates::TimeOfDay {
        hour: parts.next()??,
        minute: parts.next()??,
        second: parts.next()??,
    })
}

fn positive_u32(value: Option<i64>) -> Option<u32> {
    value.and_then(|n| u32::try_from(n).ok()).filter(|n| *n > 0)
}

fn push_dates(found: &mut Vec<Suggestion>, text: &str) {
    let Some((date, rest)) = dates::parse_date_prefix(text.trim()) else {
        return;
    };
    if !rest.trim().is_empty() || found.len() >= SUGGESTION_LIMIT {
        return;
    }
    match date {
        PartialDate::Decade { decade } => found.push(Suggestion::Decade { year: decade }),
        PartialDate::Year { year } => {
            found.push(Suggestion::Year { year });
            if year % 10 == 0 && found.len() < SUGGESTION_LIMIT {
                found.push(Suggestion::Decade { year });
            }
        }
        _ => {}
    }
}

fn push_names(
    conn: &Connection,
    found: &mut Vec<Suggestion>,
    folded: &str,
    sql: &str,
    make: impl Fn(String) -> Suggestion,
) -> Result<()> {
    if found.len() >= SUGGESTION_LIMIT {
        return Ok(());
    }
    let mut statement = conn.prepare(sql)?;
    let names = statement
        .query_map([], |row| row.get::<_, String>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for name in names {
        if found.len() >= SUGGESTION_LIMIT {
            break;
        }
        if starts_with(&name, folded) {
            found.push(make(name));
        }
    }
    Ok(())
}

fn starts_with(value: &str, folded_query: &str) -> bool {
    let folded = geo::fold(value);
    folded.starts_with(folded_query)
        || folded
            .split(|ch: char| !ch.is_ascii_alphanumeric())
            .any(|word| word.starts_with(folded_query))
}

fn person_label(person: &PersonSummary) -> String {
    let name = [person.given_name.as_deref(), person.family_name.as_deref()]
        .into_iter()
        .flatten()
        .collect::<Vec<_>>()
        .join(" ");
    if name.is_empty() {
        person.display_name.clone()
    } else {
        name
    }
}

fn cleaned(value: &Option<String>) -> Option<String> {
    value
        .as_deref()
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(str::to_owned)
}

fn parse_id(text: String) -> rusqlite::Result<Uuid> {
    Uuid::parse_str(&text).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(error))
    })
}

#[cfg(test)]
mod tests {
    use rusqlite::params;
    use uuid::Uuid;

    use crate::catalog::{self, NewPicture, NewVersion};
    use crate::dates::PartialDate;
    use crate::db::open_in_memory;
    use crate::formats::Format;
    use crate::layout::EventKey;
    use crate::metadata::PlaceName;

    use super::*;

    #[test]
    fn only_a_named_event_lends_its_date_to_an_undated_picture() {
        let mut conn = open_in_memory().unwrap();
        let date = Some(PartialDate::Year { year: 1230 });
        let unnamed =
            catalog::find_or_create_event(&conn, &EventKey { date, label: None }, "1230").unwrap();
        let named = catalog::find_or_create_event(
            &conn,
            &EventKey {
                date: Some(PartialDate::Year { year: 1962 }),
                label: Some("Holiday".into()),
            },
            "1962/1962 Holiday",
        )
        .unwrap();
        let cleared = insert(&mut conn, unnamed, "cleared");
        let borrowed = insert(&mut conn, named, "borrowed");
        conn.execute(
            "UPDATE picture SET date_precision = NULL, date_year = NULL, date_month = NULL,
                date_day = NULL, sort_key = NULL",
            [],
        )
        .unwrap();

        let hits = search(&conn, &PictureQuery::default()).unwrap();
        let shown = |id| hits.iter().find(|hit| hit.id == id).unwrap().event_date;
        assert_eq!(shown(cleared), None);
        assert_eq!(shown(borrowed), Some(PartialDate::Year { year: 1962 }));
        let undated = search(
            &conn,
            &PictureQuery {
                no_date: true,
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(
            undated.iter().map(|hit| hit.id).collect::<Vec<_>>(),
            [cleared]
        );
        assert_eq!(home_board(&conn).unwrap().missing_date, 1);
    }

    #[test]
    fn rose_and_paul_in_the_1960s_in_italy() {
        let mut conn = open_in_memory().unwrap();
        let event = catalog::find_or_create_event(
            &conn,
            &EventKey {
                date: Some(PartialDate::Year { year: 1962 }),
                label: Some("Holiday".into()),
            },
            "1962/1962 Holiday",
        )
        .unwrap();
        let both = insert(&mut conn, event, "both");
        let rose_only = insert(&mut conn, event, "rose");
        conn.execute(
            "UPDATE picture SET date_year = 1962, date_precision = 'year', place_country = 'Italy' WHERE id = ?1",
            params![both.to_string()],
        )
        .unwrap();
        conn.execute(
            "UPDATE picture SET date_year = 1970, date_precision = 'year', place_country = 'Italy' WHERE id = ?1",
            params![rose_only.to_string()],
        )
        .unwrap();
        let rose = person(&conn, "Rose");
        let paul = person(&conn, "Paul");
        tag(&conn, both, rose);
        tag(&conn, both, paul);
        tag(&conn, rose_only, rose);

        let hits = search(
            &conn,
            &PictureQuery {
                people: vec![rose, paul],
                match_all_people: true,
                place: Some("Italy".into()),
                year_from: Some(1960),
                year_to: Some(1969),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].id, both);
        assert!(!hits[0].needs_alignment);

        catalog::insert_version(
            &mut conn,
            &NewVersion {
                picture_id: both,
                path: "1962/both-color.jpg",
                format: Format::Jpeg,
                image_hash: "both-color",
                file_hash: "both-color",
                file_size: 1,
                dimensions: None,
                orientation: None,
                source_path: None,
                file_modified: None,
                kind: "colorized",
                tool: None,
                notes: None,
                perceptual_hash: None,
            },
            false,
        )
        .unwrap();
        let unaligned = search(&conn, &PictureQuery::default()).unwrap();
        let both_hit = unaligned.iter().find(|hit| hit.id == both).unwrap();
        assert!(both_hit.needs_alignment);
        conn.execute(
            "UPDATE version SET align_scale = 1 WHERE picture_id = ?1 AND kind = 'colorized'",
            params![both.to_string()],
        )
        .unwrap();
        let scaled = search(&conn, &PictureQuery::default()).unwrap();
        let both_hit = scaled.iter().find(|hit| hit.id == both).unwrap();
        assert!(both_hit.needs_alignment);
        conn.execute(
            "UPDATE version SET align_p1_x = 0.2, align_p1_y = 0.2, align_p2_x = 0.8, align_p2_y = 0.8
             WHERE picture_id = ?1 AND kind != 'verso'",
            params![both.to_string()],
        )
        .unwrap();
        let aligned = search(&conn, &PictureQuery::default()).unwrap();
        let both_hit = aligned.iter().find(|hit| hit.id == both).unwrap();
        assert!(!both_hit.needs_alignment);

        let day = insert(&mut conn, event, "day");
        conn.execute(
            "UPDATE picture SET date_precision = 'day', date_year = 1962, date_month = 7, date_day = 4 WHERE id = ?1",
            params![day.to_string()],
        )
        .unwrap();
        let on_day = search(
            &conn,
            &PictureQuery {
                day: PartialDate::day(1962, 7, 4),
                ..PictureQuery::default()
            },
        )
        .unwrap();
        assert_eq!(
            on_day.iter().map(|hit| hit.id).collect::<Vec<_>>(),
            vec![day]
        );

        let suggestions = suggest(&conn, "Ros").unwrap();
        assert!(
            suggestions
                .iter()
                .any(|item| matches!(item, Suggestion::Person { label, .. } if label == "Rose"))
        );
    }

    fn insert(conn: &mut rusqlite::Connection, event_id: Uuid, hash: &str) -> Uuid {
        let id = Uuid::new_v4();
        catalog::insert_picture(
            conn,
            &NewPicture {
                id,
                event_id,
                date: None,
                time: None,
                description: None,
                gps: None,
                place: &PlaceName::default(),
                camera_make: None,
                camera_model: None,
                keywords: &[],
                has_thumbnail: false,
            },
            &NewVersion {
                picture_id: id,
                path: &format!("1962/{hash}.jpg"),
                format: Format::Jpeg,
                image_hash: hash,
                file_hash: hash,
                file_size: 1,
                dimensions: None,
                orientation: None,
                source_path: None,
                file_modified: None,
                kind: "original",
                tool: None,
                notes: None,
                perceptual_hash: None,
            },
        )
        .unwrap();
        id
    }

    fn person(conn: &rusqlite::Connection, name: &str) -> Uuid {
        let id = Uuid::new_v4();
        conn.execute(
            "INSERT INTO person (id, display_name, given_name, nicknames, created_at) VALUES (?1, ?2, ?2, '[]', 0)",
            params![id.to_string(), name],
        )
        .unwrap();
        id
    }

    fn tag(conn: &rusqlite::Connection, picture: Uuid, person: Uuid) {
        let version: String = conn
            .query_row(
                "SELECT id FROM version WHERE picture_id = ?1",
                params![picture.to_string()],
                |row| row.get(0),
            )
            .unwrap();
        conn.execute(
            "INSERT INTO face (id, picture_id, version_id, x, y, width, height, person_id, status, source, created_at)
             VALUES (?1, ?2, ?3, 0, 0, 0.2, 0.2, ?4, 'confirmed', 'manual', 0)",
            params![Uuid::new_v4().to_string(), picture.to_string(), version, person.to_string()],
        )
        .unwrap();
    }
}
