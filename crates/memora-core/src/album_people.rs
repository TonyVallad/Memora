//! Index of people confirmed in each album, so a profile or a search can list those
//! albums without reading picture files. Rebuilt from face tags and home albums.

use std::collections::{HashMap, HashSet};

use rusqlite::Connection;
use serde::Serialize;
use uuid::Uuid;

use crate::catalog::{self, PictureThumb};
use crate::error::Result;
use crate::organize::{self, AlbumSummary};

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonAlbumBoard {
    pub albums: Vec<AlbumSummary>,
    pub unorganized_count: u32,
    pub unorganized_cover: Option<PictureThumb>,
}

/// Rebuilds the album cache, including who is tagged in each album.
pub fn refresh(conn: &Connection) -> Result<()> {
    crate::album_cache::refresh(conn)
}

/// Albums in which `person_id` is tagged, including parents needed to nest subalbums.
/// The count is that person's pictures in the album and its subalbums. The cover is the album cover.
pub fn person_albums(conn: &Connection, person_id: Uuid) -> Result<PersonAlbumBoard> {
    crate::people::get_person(conn, person_id)?;
    crate::album_cache::ensure(conn)?;
    let listed = organize::list_albums(conn)?;
    let by_id: HashMap<Uuid, &AlbumSummary> =
        listed.iter().map(|album| (album.id, album)).collect();
    let tagged = crate::album_cache::tagged_album_ids(conn, person_id)?;
    let mut keep = HashSet::new();
    for album_id in tagged {
        let mut current = Some(album_id);
        let mut guard = 0;
        while let Some(id) = current {
            if !keep.insert(id) || guard > 64 {
                break;
            }
            current = by_id.get(&id).and_then(|album| album.parent_id);
            guard += 1;
        }
    }

    let mut albums = Vec::new();
    for album in &listed {
        if !keep.contains(&album.id) {
            continue;
        }
        let mut summary = album.clone();
        summary.picture_count = crate::album_cache::person_tree_count(conn, album.id, person_id)?;
        albums.push(summary);
    }

    let loose = crate::album_cache::loose_picture_ids(conn, person_id)?;
    let unorganized_cover = match loose.first() {
        Some(id) => catalog::picture_thumb(conn, *id)?,
        None => None,
    };
    tracing::debug!(
        person = %person_id,
        albums = albums.len(),
        unorganized = loose.len(),
        "person albums listed"
    );
    Ok(PersonAlbumBoard {
        albums,
        unorganized_count: loose.len() as u32,
        unorganized_cover,
    })
}

#[cfg(test)]
mod tests {
    use rusqlite::params;
    use uuid::Uuid;

    use super::*;
    use crate::catalog::{self, NewPicture, NewVersion};
    use crate::dates::PartialDate;
    use crate::db::open_in_memory;
    use crate::formats::Format;
    use crate::layout::EventKey;
    use crate::metadata::PlaceName;
    use crate::organize::{create_album, create_child_album, set_album_pictures};

    #[test]
    fn index_counts_a_person_once_per_album_picture() {
        let mut conn = open_in_memory().unwrap();
        let person = add_person(&conn, "Rose");
        let picture = add_tagged_picture(&mut conn, person);
        let album = create_album(&conn, "Scans").unwrap();
        set_album_pictures(std::path::Path::new("."), &conn, album.id, &[picture]).unwrap();
        refresh(&conn).unwrap();
        let board = person_albums(&conn, person).unwrap();
        assert_eq!(board.albums.len(), 1);
        assert_eq!(board.albums[0].picture_count, 1);
        assert_eq!(board.unorganized_count, 0);
    }

    #[test]
    fn parent_is_listed_when_only_a_subalbum_has_the_person() {
        let mut conn = open_in_memory().unwrap();
        let person = add_person(&conn, "Paul");
        let picture = add_tagged_picture(&mut conn, person);
        let parent = create_album(&conn, "Photo Scans").unwrap();
        let child = create_child_album(&conn, "Box 1", Some(parent.id)).unwrap();
        set_album_pictures(std::path::Path::new("."), &conn, child.id, &[picture]).unwrap();
        refresh(&conn).unwrap();
        let board = person_albums(&conn, person).unwrap();
        assert_eq!(board.albums.len(), 2);
        let parent_row = board
            .albums
            .iter()
            .find(|album| album.id == parent.id)
            .unwrap();
        assert_eq!(parent_row.picture_count, 1);
    }

    #[test]
    fn pictures_without_an_album_are_unorganized() {
        let mut conn = open_in_memory().unwrap();
        let person = add_person(&conn, "Lilia");
        add_tagged_picture(&mut conn, person);
        refresh(&conn).unwrap();
        let board = person_albums(&conn, person).unwrap();
        assert!(board.albums.is_empty());
        assert_eq!(board.unorganized_count, 1);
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

    fn add_tagged_picture(conn: &mut Connection, person: Uuid) -> Uuid {
        let key = EventKey {
            date: PartialDate::day(2020, 6, 1),
            label: Some("Trip".into()),
        };
        let event_id = catalog::find_or_create_event(conn, &key, "2020/Trip").unwrap();
        let picture = Uuid::new_v4();
        catalog::insert_picture(
            conn,
            &NewPicture {
                id: picture,
                event_id,
                date: PartialDate::day(2020, 6, 1),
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
                path: "2020/pic.jpg",
                format: Format::Jpeg,
                image_hash: "pic",
                file_hash: "pic",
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
