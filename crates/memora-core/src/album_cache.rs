//! Cached album membership, picture dates, covers, and tagged people.
//!
//! Rebuilt from the index when albums, pictures, dates, covers, or tags change.
//! Picture files are not read. Display crops live beside the thumbnails, not in the library.

use std::collections::HashMap;

use rusqlite::{Connection, params};
use uuid::Uuid;

use crate::dates::PartialDate;
use crate::error::Result;

/// SQL condition on `album`: its chosen cover is a picture of the album or of one of its
/// subalbums, at any depth. Reads the links themselves, not the cache.
pub(crate) const COVER_BELONGS: &str = "EXISTS (
    WITH RECURSIVE tree(id) AS (
        SELECT album.id
        UNION
        SELECT child.id FROM album AS child JOIN tree ON child.parent_id = tree.id
    )
    SELECT 1 FROM tree, picture p
     WHERE p.id = album.cover_picture_id
       AND (EXISTS (SELECT 1 FROM album_picture ap
                     WHERE ap.album_id = tree.id AND ap.picture_id = p.id)
         OR EXISTS (SELECT 1 FROM album_event ae
                     WHERE ae.album_id = tree.id AND ae.event_id = p.event_id))
)";

/// Rebuilds the album cache from pictures, album links, and confirmed faces.
pub fn refresh(conn: &Connection) -> Result<()> {
    let tx = conn.unchecked_transaction()?;
    tx.execute("DELETE FROM album_member", [])?;
    tx.execute("DELETE FROM album_person_picture", [])?;
    tx.execute("DELETE FROM album_person_tree", [])?;
    tx.execute("DELETE FROM album_person", [])?;
    tx.execute("DELETE FROM person_loose_picture", [])?;
    tx.execute(
        "INSERT INTO album_member (album_id, picture_id)
         SELECT album_id, picture_id FROM album_picture
         UNION
         SELECT ae.album_id, p.id
           FROM album_event ae
           JOIN picture p ON p.event_id = ae.event_id",
        [],
    )?;
    tx.execute(
        "UPDATE album SET
            picture_count = (SELECT COUNT(*) FROM album_member WHERE album_id = album.id),
            subalbum_count = (SELECT COUNT(*) FROM album AS child WHERE child.parent_id = album.id),
            shown_cover_id = NULL,
            first_precision = NULL, first_year = NULL, first_month = NULL, first_day = NULL,
            last_precision = NULL, last_year = NULL, last_month = NULL, last_day = NULL",
        [],
    )?;
    tx.execute(
        &format!(
            "UPDATE album SET shown_cover_id = cover_picture_id
              WHERE cover_picture_id IS NOT NULL AND {COVER_BELONGS}"
        ),
        [],
    )?;
    tx.execute(
        "UPDATE album SET shown_cover_id = (
            SELECT p.id FROM album_member m
              JOIN picture p ON p.id = m.picture_id
             WHERE m.album_id = album.id
             ORDER BY p.sort_key IS NULL, p.sort_key DESC, p.imported_at DESC, p.id
             LIMIT 1
         )
         WHERE shown_cover_id IS NULL",
        [],
    )?;
    borrow_subalbum_covers(&tx)?;
    count_tree_pictures(&tx)?;
    store_home_dates(&tx)?;
    tx.execute(
        "INSERT INTO album_person_picture (album_id, person_id, picture_id)
         SELECT p.album_id, f.person_id, p.id
           FROM face f
           JOIN picture p ON p.id = f.picture_id
          WHERE f.status = 'confirmed'
            AND f.person_id IS NOT NULL
            AND p.album_id IS NOT NULL
          GROUP BY p.album_id, f.person_id, p.id",
        [],
    )?;
    tx.execute(
        "INSERT INTO album_person (album_id, person_id, picture_count)
         SELECT album_id, person_id, COUNT(*)
           FROM album_person_picture
          GROUP BY album_id, person_id",
        [],
    )?;
    tx.execute(
        "INSERT INTO album_person_tree (album_id, person_id, picture_count)
         WITH RECURSIVE tree(root, id) AS (
             SELECT id, id FROM album
             UNION ALL
             SELECT tree.root, child.id
               FROM album AS child
               JOIN tree ON child.parent_id = tree.id
         )
         SELECT tree.root, tagged.person_id, COUNT(DISTINCT tagged.picture_id)
           FROM tree
           JOIN album_person_picture AS tagged ON tagged.album_id = tree.id
          GROUP BY tree.root, tagged.person_id",
        [],
    )?;
    tx.execute(
        "INSERT INTO person_loose_picture (person_id, picture_id)
         SELECT f.person_id, p.id
           FROM face f
           JOIN picture p ON p.id = f.picture_id
          WHERE f.status = 'confirmed'
            AND f.person_id IS NOT NULL
            AND p.album_id IS NULL
          GROUP BY f.person_id, p.id",
        [],
    )?;
    tx.execute(
        "INSERT INTO album_cache_state (id, built) VALUES (1, 1)
         ON CONFLICT(id) DO UPDATE SET built = 1",
        [],
    )?;
    let albums = tx.query_row("SELECT COUNT(*) FROM album", [], |row| row.get::<_, i64>(0))?;
    let tagged = tx.query_row("SELECT COUNT(*) FROM album_person_picture", [], |row| {
        row.get::<_, i64>(0)
    })?;
    tx.commit()?;
    tracing::debug!(albums, tagged, "album cache refreshed");
    Ok(())
}

/// Rebuilds the cache when it has not been built since the last schema upgrade.
pub fn ensure(conn: &Connection) -> Result<()> {
    let built: i64 = conn
        .query_row(
            "SELECT built FROM album_cache_state WHERE id = 1",
            [],
            |row| row.get(0),
        )
        .unwrap_or(0);
    if built == 0 {
        refresh(conn)?;
    }
    Ok(())
}

/// Picture ids of this album, including pictures that belong through an included event.
pub fn picture_ids(conn: &Connection, album_id: Uuid) -> Result<Vec<Uuid>> {
    ensure(conn)?;
    id_list(
        conn,
        "SELECT picture_id FROM album_member WHERE album_id = ?1",
        album_id,
    )
}

/// Direct subalbum ids, in name order.
pub fn subalbum_ids(conn: &Connection, album_id: Uuid) -> Result<Vec<Uuid>> {
    ensure(conn)?;
    id_list(
        conn,
        "SELECT id FROM album WHERE parent_id = ?1 ORDER BY name COLLATE NOCASE, id",
        album_id,
    )
}

/// Pictures in this album or a subalbum where `person_id` is confirmed.
pub fn person_picture_ids(conn: &Connection, album_id: Uuid, person_id: Uuid) -> Result<Vec<Uuid>> {
    ensure(conn)?;
    let mut statement = conn.prepare(
        "WITH RECURSIVE tree(id) AS (
             SELECT ?1
             UNION ALL
             SELECT child.id FROM album AS child JOIN tree ON child.parent_id = tree.id
         )
         SELECT DISTINCT tagged.picture_id
           FROM album_person_picture AS tagged
           JOIN tree ON tree.id = tagged.album_id
          WHERE tagged.person_id = ?2",
    )?;
    let rows = statement.query_map(
        params![album_id.to_string(), person_id.to_string()],
        |row| row.get::<_, String>(0),
    )?;
    let mut ids = Vec::new();
    for row in rows {
        ids.push(parse_id(&row?)?);
    }
    Ok(ids)
}

/// How many pictures of `person_id` are confirmed in this album and its subalbums.
pub fn person_tree_count(conn: &Connection, album_id: Uuid, person_id: Uuid) -> Result<u32> {
    ensure(conn)?;
    let count: i64 = conn.query_row(
        "SELECT COALESCE(
            (SELECT picture_count FROM album_person_tree WHERE album_id = ?1 AND person_id = ?2),
            0)",
        params![album_id.to_string(), person_id.to_string()],
        |row| row.get(0),
    )?;
    Ok(count as u32)
}

/// Albums in which `person_id` is tagged, including subalbums counted on the parent.
pub fn tagged_album_ids(conn: &Connection, person_id: Uuid) -> Result<Vec<Uuid>> {
    ensure(conn)?;
    id_list(
        conn,
        "SELECT album_id FROM album_person_tree WHERE person_id = ?1 AND picture_count > 0",
        person_id,
    )
}

pub fn loose_picture_ids(conn: &Connection, person_id: Uuid) -> Result<Vec<Uuid>> {
    ensure(conn)?;
    let mut statement = conn.prepare(
        "SELECT loose.picture_id
           FROM person_loose_picture AS loose
           JOIN picture p ON p.id = loose.picture_id
          WHERE loose.person_id = ?1
          ORDER BY p.sort_key IS NULL, p.sort_key DESC, p.imported_at DESC, p.id",
    )?;
    let rows = statement.query_map(params![person_id.to_string()], |row| {
        row.get::<_, String>(0)
    })?;
    let mut ids = Vec::new();
    for row in rows {
        ids.push(parse_id(&row?)?);
    }
    Ok(ids)
}

pub fn shown_cover(conn: &Connection, album_id: Uuid) -> Result<Option<Uuid>> {
    ensure(conn)?;
    let cover: Option<String> = conn.query_row(
        "SELECT shown_cover_id FROM album WHERE id = ?1",
        params![album_id.to_string()],
        |row| row.get(0),
    )?;
    cover.as_deref().map(parse_id).transpose()
}

pub fn cached_counts(conn: &Connection, album_id: Uuid) -> Result<(u32, u32)> {
    ensure(conn)?;
    let (pictures, subalbums): (i64, i64) = conn.query_row(
        "SELECT picture_count, subalbum_count FROM album WHERE id = ?1",
        params![album_id.to_string()],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    Ok((pictures as u32, subalbums as u32))
}

pub fn home_date_bounds(
    conn: &Connection,
    album_id: Uuid,
) -> Result<(Option<PartialDate>, Option<PartialDate>)> {
    ensure(conn)?;
    conn.query_row(
        "SELECT first_precision, first_year, first_month, first_day,
                last_precision, last_year, last_month, last_day
           FROM album WHERE id = ?1",
        params![album_id.to_string()],
        |row| {
            Ok((
                crate::catalog::date_from_row(row, 0)?,
                crate::catalog::date_from_row(row, 4)?,
            ))
        },
    )
    .map_err(Into::into)
}

/// Counts the pictures of each album and its subalbums. A picture that belongs to several
/// of them counts once.
fn count_tree_pictures(conn: &Connection) -> Result<()> {
    conn.execute(
        "UPDATE album SET tree_picture_count = (
            WITH RECURSIVE tree(id) AS (
                SELECT album.id
                UNION
                SELECT child.id FROM album AS child JOIN tree ON child.parent_id = tree.id
            )
            SELECT COUNT(DISTINCT member.picture_id)
              FROM tree
              JOIN album_member AS member ON member.album_id = tree.id
         )",
        [],
    )?;
    Ok(())
}

/// An album without pictures shows the cover of a subalbum: the closest level that has
/// one, then the latest picture. Only albums with their own pictures or a chosen cover are
/// borrowed from.
fn borrow_subalbum_covers(conn: &Connection) -> Result<()> {
    conn.execute(
        "UPDATE album SET shown_cover_id = (
            WITH RECURSIVE tree(id, depth) AS (
                SELECT child.id, 1 FROM album AS child WHERE child.parent_id = album.id
                UNION ALL
                SELECT child.id, tree.depth + 1
                  FROM album AS child
                  JOIN tree ON child.parent_id = tree.id
                 WHERE tree.depth < 64
            )
            SELECT p.id
              FROM tree
              JOIN album AS source ON source.id = tree.id
               AND (source.picture_count > 0
                 OR source.shown_cover_id = source.cover_picture_id)
              JOIN picture p ON p.id = source.shown_cover_id
             ORDER BY tree.depth, p.sort_key IS NULL, p.sort_key DESC, p.id
             LIMIT 1
         )
         WHERE shown_cover_id IS NULL",
        [],
    )?;
    Ok(())
}

fn store_home_dates(conn: &Connection) -> Result<()> {
    let mut statement = conn.prepare(
        "SELECT album_id, date_precision, date_year, date_month, date_day
           FROM picture
          WHERE album_id IS NOT NULL
          ORDER BY album_id, sort_key",
    )?;
    let rows = statement.query_map([], |row| {
        let album_id: String = row.get(0)?;
        Ok((album_id, date_columns_from_row(row, 1)?))
    })?;
    let mut bounds: HashMap<String, (DateColumns, DateColumns)> = HashMap::new();
    for row in rows {
        let (album_id, date) = row?;
        bounds
            .entry(album_id)
            .and_modify(|(_, last)| *last = date.clone())
            .or_insert((date.clone(), date));
    }
    let mut update = conn.prepare(
        "UPDATE album SET
            first_precision = ?2, first_year = ?3, first_month = ?4, first_day = ?5,
            last_precision = ?6, last_year = ?7, last_month = ?8, last_day = ?9
          WHERE id = ?1",
    )?;
    for (album_id, (first, last)) in bounds {
        update.execute(params![
            album_id,
            first.precision,
            first.year,
            first.month,
            first.day,
            last.precision,
            last.year,
            last.month,
            last.day,
        ])?;
    }
    Ok(())
}

#[derive(Clone)]
struct DateColumns {
    precision: Option<String>,
    year: Option<i32>,
    month: Option<i64>,
    day: Option<i64>,
}

fn date_columns_from_row(row: &rusqlite::Row<'_>, first: usize) -> rusqlite::Result<DateColumns> {
    Ok(DateColumns {
        precision: row.get(first)?,
        year: row.get(first + 1)?,
        month: row.get(first + 2)?,
        day: row.get(first + 3)?,
    })
}

fn id_list(conn: &Connection, sql: &str, id: Uuid) -> Result<Vec<Uuid>> {
    let mut statement = conn.prepare(sql)?;
    let rows = statement.query_map(params![id.to_string()], |row| row.get::<_, String>(0))?;
    let mut ids = Vec::new();
    for row in rows {
        ids.push(parse_id(&row?)?);
    }
    Ok(ids)
}

fn parse_id(text: &str) -> Result<Uuid> {
    Uuid::parse_str(text).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(error))
            .into()
    })
}

#[cfg(test)]
mod tests {
    use rusqlite::params;

    use super::*;
    use crate::catalog::{self, NewPicture, NewVersion};
    use crate::dates::PartialDate;
    use crate::db::open_in_memory;
    use crate::formats::Format;
    use crate::layout::EventKey;
    use crate::metadata::PlaceName;
    use crate::organize::{create_album, create_child_album, set_album_pictures};

    #[test]
    fn cache_stores_pictures_subalbums_and_home_dates() {
        let mut conn = open_in_memory().unwrap();
        let older = add_picture(&mut conn, 2018, "old");
        let newer = add_picture(&mut conn, 2021, "new");
        let parent = create_album(&conn, "Scans").unwrap();
        let child = create_child_album(&conn, "Box 1", Some(parent.id)).unwrap();
        set_album_pictures(std::path::Path::new("."), &conn, parent.id, &[older]).unwrap();
        set_album_pictures(std::path::Path::new("."), &conn, child.id, &[newer]).unwrap();
        refresh(&conn).unwrap();

        assert_eq!(cached_counts(&conn, parent.id).unwrap(), (1, 1));
        assert_eq!(picture_ids(&conn, parent.id).unwrap(), vec![older]);
        assert_eq!(subalbum_ids(&conn, parent.id).unwrap(), vec![child.id]);
        assert_eq!(
            home_date_bounds(&conn, parent.id).unwrap(),
            (PartialDate::day(2018, 6, 1), PartialDate::day(2018, 6, 1))
        );
        assert_eq!(shown_cover(&conn, child.id).unwrap(), Some(newer));
    }

    #[test]
    fn listed_albums_count_the_pictures_of_every_subalbum_once() {
        let root = std::path::Path::new(".");
        let mut conn = open_in_memory().unwrap();
        let own = add_picture(&mut conn, 2018, "own");
        let shared = add_picture(&mut conn, 2020, "shared");
        let deep = add_picture(&mut conn, 2021, "deep");
        let top = create_album(&conn, "Top").unwrap();
        let middle = create_child_album(&conn, "Middle", Some(top.id)).unwrap();
        let leaf = create_child_album(&conn, "Leaf", Some(middle.id)).unwrap();
        set_album_pictures(root, &conn, top.id, &[own]).unwrap();
        set_album_pictures(root, &conn, middle.id, &[shared]).unwrap();
        set_album_pictures(root, &conn, leaf.id, &[deep]).unwrap();
        let event = catalog::picture_details(&conn, shared).unwrap().event_id;
        crate::organize::set_album_events(&conn, top.id, &[event]).unwrap();

        let listed = crate::organize::list_albums(&conn).unwrap();
        let counts = |id| {
            let album = listed.iter().find(|album| album.id == id).unwrap();
            (album.picture_count, album.tree_picture_count)
        };
        assert_eq!(counts(top.id), (2, 3));
        assert_eq!(counts(middle.id), (1, 2));
        assert_eq!(counts(leaf.id), (1, 1));
    }

    #[test]
    fn an_album_without_pictures_borrows_a_subalbum_cover() {
        let root = std::path::Path::new(".");
        let mut conn = open_in_memory().unwrap();
        let older = add_picture(&mut conn, 2018, "old");
        let newer = add_picture(&mut conn, 2021, "new");
        let own = add_picture(&mut conn, 2010, "own");
        let top = create_album(&conn, "Top").unwrap();
        let middle = create_child_album(&conn, "Middle", Some(top.id)).unwrap();
        let first = create_child_album(&conn, "First", Some(middle.id)).unwrap();
        let second = create_child_album(&conn, "Second", Some(middle.id)).unwrap();
        assert_eq!(shown_cover(&conn, top.id).unwrap(), None);

        set_album_pictures(root, &conn, first.id, &[older]).unwrap();
        set_album_pictures(root, &conn, second.id, &[newer]).unwrap();
        assert_eq!(shown_cover(&conn, middle.id).unwrap(), Some(newer));
        assert_eq!(shown_cover(&conn, top.id).unwrap(), Some(newer));
        let opened = crate::organize::album(&conn, top.id).unwrap();
        assert_eq!(opened.cover.map(|cover| cover.id), Some(newer));

        set_album_pictures(root, &conn, top.id, &[own]).unwrap();
        assert_eq!(shown_cover(&conn, top.id).unwrap(), Some(own));
    }

    #[test]
    fn a_subalbum_picture_can_be_chosen_as_the_cover() {
        let root = std::path::Path::new(".");
        let mut conn = open_in_memory().unwrap();
        let older = add_picture(&mut conn, 2018, "old");
        let newer = add_picture(&mut conn, 2021, "new");
        let outside = add_picture(&mut conn, 2022, "outside");
        let top = create_album(&conn, "Top").unwrap();
        let middle = create_child_album(&conn, "Middle", Some(top.id)).unwrap();
        let leaf = create_child_album(&conn, "Leaf", Some(middle.id)).unwrap();
        set_album_pictures(root, &conn, leaf.id, &[older, newer]).unwrap();

        let chosen = crate::organize::set_album_cover(&conn, middle.id, Some(older)).unwrap();
        assert_eq!(chosen.cover_picture_id, Some(older));
        assert_eq!(chosen.cover.map(|cover| cover.id), Some(older));
        assert_eq!(shown_cover(&conn, top.id).unwrap(), Some(older));
        assert!(crate::organize::set_album_cover(&conn, top.id, Some(outside)).is_err());

        crate::organize::forget_absent_covers(&conn).unwrap();
        refresh(&conn).unwrap();
        assert_eq!(shown_cover(&conn, middle.id).unwrap(), Some(older));

        set_album_pictures(root, &conn, leaf.id, &[newer]).unwrap();
        let after = crate::organize::album(&conn, middle.id).unwrap();
        assert_eq!(after.cover_picture_id, None);
        assert_eq!(after.cover.map(|cover| cover.id), Some(newer));
    }

    #[test]
    fn tagged_pictures_are_listed_for_the_album_tree() {
        let mut conn = open_in_memory().unwrap();
        let person = add_person(&conn, "Rose");
        let picture = add_tagged_picture(&mut conn, person, 2020);
        let parent = create_album(&conn, "Photo Scans").unwrap();
        let child = create_child_album(&conn, "Box 1", Some(parent.id)).unwrap();
        set_album_pictures(std::path::Path::new("."), &conn, child.id, &[picture]).unwrap();
        refresh(&conn).unwrap();

        assert_eq!(
            person_picture_ids(&conn, parent.id, person).unwrap(),
            vec![picture]
        );
        assert_eq!(person_tree_count(&conn, parent.id, person).unwrap(), 1);
        assert!(
            tagged_album_ids(&conn, person)
                .unwrap()
                .contains(&parent.id)
        );
    }

    fn add_person(conn: &Connection, name: &str) -> Uuid {
        let id = Uuid::new_v4();
        conn.execute(
            "INSERT INTO person (id, display_name, given_name, nicknames, created_at)
             VALUES (?1, ?2, ?2, '[]', 0)",
            params![id.to_string(), name],
        )
        .unwrap();
        id
    }

    fn add_picture(conn: &mut Connection, year: i32, hash: &str) -> Uuid {
        let key = EventKey {
            date: PartialDate::day(year, 6, 1),
            label: Some("Trip".into()),
        };
        let event_id =
            catalog::find_or_create_event(conn, &key, &format!("{year}/Trip-{hash}")).unwrap();
        let picture = Uuid::new_v4();
        catalog::insert_picture(
            conn,
            &NewPicture {
                id: picture,
                event_id,
                date: PartialDate::day(year, 6, 1),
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
                path: &format!("{year}/{hash}.jpg"),
                format: Format::Jpeg,
                image_hash: hash,
                file_hash: hash,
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

    fn add_tagged_picture(conn: &mut Connection, person: Uuid, year: i32) -> Uuid {
        let picture = add_picture(conn, year, "tagged");
        let version: String = conn
            .query_row(
                "SELECT id FROM version WHERE picture_id = ?1",
                params![picture.to_string()],
                |row| row.get(0),
            )
            .unwrap();
        conn.execute(
            "INSERT INTO face (id, picture_id, version_id, x, y, width, height, person_id, status,
             source, created_at) VALUES (?1, ?2, ?3, 0.1, 0.1, 0.2, 0.2, ?4, 'confirmed', 'detected', 0)",
            params![
                Uuid::new_v4().to_string(),
                picture.to_string(),
                version,
                person.to_string()
            ],
        )
        .unwrap();
        picture
    }
}
