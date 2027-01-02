//! People and the faces linked to them.
//!
//! A confirmed face is stored on the original and written there as a region.
//! `PersonInImage` is written on every version. Suggestions stay in the database until
//! someone confirms or rejects them.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use image::metadata::Orientation;
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::catalog::{self, VersionInfo};
use crate::dates::PartialDate;
use crate::error::{CoreError, Result};
use crate::faces::{self, group};
use crate::formats::Format;
use crate::metadata::{self, FaceRegion, WritableMetadata};
use crate::progress;
use crate::settings;
use crate::thumbnails;
use crate::time::now_unix;

const MAX_NAME_LEN: usize = 80;
const CANDIDATES: usize = 3;
const PICKER_MATCHES: usize = 5;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Person {
    pub id: Uuid,
    pub display_name: String,
    pub given_name: Option<String>,
    pub family_name: Option<String>,
    pub maiden_name: Option<String>,
    pub nicknames: Vec<String>,
    pub gender: Option<String>,
    pub birth: Option<PartialDate>,
    pub birth_place: Option<String>,
    pub death: Option<PartialDate>,
    pub death_place: Option<String>,
    pub notes: Option<String>,
    pub profile_face_id: Option<Uuid>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonSummary {
    pub id: Uuid,
    pub display_name: String,
    pub given_name: Option<String>,
    pub family_name: Option<String>,
    pub nicknames: Vec<String>,
    pub picture_count: u32,
    pub avatar: Option<FaceBox>,
    pub gender: Option<String>,
    /// True when a death date or place is recorded.
    pub deceased: bool,
}

/// Someone who appears in the same pictures as another person.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonTogether {
    #[serde(flatten)]
    pub person: PersonSummary,
    /// How many pictures contain both people.
    pub together: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FaceBox {
    pub id: Uuid,
    pub picture_id: Uuid,
    pub version_id: Uuid,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    /// Thumbnail to crop: the picture id for the favorite, or the original version id.
    pub crop_thumb_id: Uuid,
    pub crop_x: f64,
    pub crop_y: f64,
    pub crop_width: f64,
    pub crop_height: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FaceView {
    pub id: Uuid,
    pub picture_id: Uuid,
    pub version_id: Uuid,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    /// Thumbnail to crop: the picture id for the favorite, or the original version id.
    pub crop_thumb_id: Uuid,
    pub crop_x: f64,
    pub crop_y: f64,
    pub crop_width: f64,
    pub crop_height: f64,
    pub status: String,
    pub person_id: Option<Uuid>,
    pub person_name: Option<String>,
    pub given_name: Option<String>,
    pub family_name: Option<String>,
    pub nickname: Option<String>,
    /// Age on the picture's date, when both that date and the birth date are known.
    pub picture_age: Option<crate::dates::PictureAge>,
    pub confidence: Option<f32>,
    pub candidates: Vec<FaceCandidate>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FaceCandidate {
    pub person_id: Uuid,
    pub name: String,
    pub score: f32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonDraft {
    pub display_name: String,
    pub given_name: Option<String>,
    pub family_name: Option<String>,
    pub maiden_name: Option<String>,
    pub nicknames: Vec<String>,
    pub gender: Option<String>,
    pub birth: Option<PartialDate>,
    pub birth_place: Option<String>,
    pub death: Option<PartialDate>,
    pub death_place: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Attention {
    pub unknown: u32,
    pub suggested: u32,
    /// Groups of similar unnamed faces. A face on its own is not a group.
    pub clusters: u32,
    /// Unnamed faces that are not in one of those groups.
    pub alone: u32,
}

pub fn list_people(conn: &Connection) -> Result<Vec<PersonSummary>> {
    let mut statement = conn.prepare(
        "SELECT p.id, p.display_name, p.given_name, p.family_name, p.nicknames,
                (SELECT COUNT(DISTINCT picture_id) FROM face
                  WHERE person_id = p.id AND status = 'confirmed'),
                p.profile_face_id, p.gender,
                p.death_year, p.death_place
         FROM person p
         ORDER BY p.display_name COLLATE NOCASE",
    )?;
    let rows = statement.query_map([], |row| {
        let nicknames: String = row.get(4)?;
        Ok((
            uuid_cell(row, 0)?,
            row.get::<_, String>(1)?,
            row.get::<_, Option<String>>(2)?,
            row.get::<_, Option<String>>(3)?,
            parse_nicknames(&nicknames),
            row.get::<_, i64>(5)? as u32,
            optional_uuid_cell(row, 6)?,
            row.get::<_, Option<String>>(7)?,
            row.get::<_, Option<i64>>(8)?,
            row.get::<_, Option<String>>(9)?,
        ))
    })?;
    let mut people = Vec::new();
    for row in rows {
        let (
            id,
            display_name,
            given_name,
            family_name,
            nicknames,
            picture_count,
            profile_face_id,
            gender,
            death_year,
            death_place,
        ) = row?;
        people.push(PersonSummary {
            id,
            display_name,
            given_name,
            family_name,
            nicknames,
            picture_count,
            avatar: avatar_box(conn, id, profile_face_id)?,
            gender,
            deceased: is_deceased(death_year, death_place.as_deref()),
        });
    }
    Ok(people)
}

/// People confirmed in the same pictures, with how many pictures they share.
pub fn people_together(conn: &Connection, person_id: Uuid) -> Result<Vec<PersonTogether>> {
    if !person_exists(conn, person_id)? {
        return Err(CoreError::PersonNotFound(person_id));
    }
    let mut statement = conn.prepare(
        "SELECT f2.person_id, COUNT(DISTINCT f1.picture_id) AS shared
         FROM face f1
         JOIN face f2
           ON f2.picture_id = f1.picture_id
          AND f2.person_id IS NOT NULL
          AND f2.person_id != f1.person_id
          AND f2.status = 'confirmed'
         WHERE f1.person_id = ?1
           AND f1.status = 'confirmed'
         GROUP BY f2.person_id
         ORDER BY shared DESC, f2.person_id",
    )?;
    let rows = statement.query_map(params![person_id.to_string()], |row| {
        Ok((uuid_cell(row, 0)?, row.get::<_, i64>(1)? as u32))
    })?;
    let mut people = Vec::new();
    for row in rows {
        let (id, together) = row?;
        let Some(person) = load_summary(conn, id)? else {
            continue;
        };
        people.push(PersonTogether { person, together });
    }
    Ok(people)
}

pub fn get_person(conn: &Connection, id: Uuid) -> Result<Person> {
    conn.query_row(
        "SELECT * FROM person WHERE id = ?1",
        params![id.to_string()],
        person_from_row,
    )
    .optional()?
    .ok_or(CoreError::PersonNotFound(id))
}

pub fn save_person(
    root: &Path,
    conn: &mut Connection,
    id: Option<Uuid>,
    draft: PersonDraft,
) -> Result<Person> {
    let given = clean_optional(draft.given_name.as_deref());
    let family = clean_optional(draft.family_name.as_deref());
    // The name written into picture files is the given and family names together.
    // A name that arrived as one string (from a file) is kept until those are filled in.
    let display_name = full_name(given.as_deref(), family.as_deref())
        .or_else(|| clean_name(&draft.display_name))
        .ok_or(CoreError::InvalidPersonName)?;
    let id = id.unwrap_or_else(Uuid::new_v4);
    let previous_name = if person_exists(conn, id)? {
        Some(get_person(conn, id)?.display_name)
    } else {
        None
    };
    let nicknames =
        serde_json::to_string(&clean_list(&draft.nicknames)).unwrap_or_else(|_| "[]".into());
    let birth = draft.birth;
    let death = draft.death;
    conn.execute(
        "INSERT INTO person (id, display_name, given_name, family_name, maiden_name, nicknames, gender,
                             birth_precision, birth_year, birth_month, birth_day, birth_place,
                             death_precision, death_year, death_month, death_day, death_place, notes, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19)
         ON CONFLICT(id) DO UPDATE SET
            display_name = excluded.display_name, given_name = excluded.given_name,
            family_name = excluded.family_name, maiden_name = excluded.maiden_name,
            nicknames = excluded.nicknames, gender = excluded.gender,
            birth_precision = excluded.birth_precision, birth_year = excluded.birth_year,
            birth_month = excluded.birth_month, birth_day = excluded.birth_day,
            birth_place = excluded.birth_place, death_precision = excluded.death_precision,
            death_year = excluded.death_year, death_month = excluded.death_month,
            death_day = excluded.death_day, death_place = excluded.death_place, notes = excluded.notes",
        params![
            id.to_string(),
            display_name,
            given,
            family,
            clean_optional(draft.maiden_name.as_deref()),
            nicknames,
            clean_gender(draft.gender.as_deref()),
            birth.map(|d| d.precision()),
            birth.map(|d| d.year()),
            birth.and_then(|d| d.month_value()),
            birth.and_then(|d| d.day_value()),
            clean_optional(draft.birth_place.as_deref()),
            death.map(|d| d.precision()),
            death.map(|d| d.year()),
            death.and_then(|d| d.month_value()),
            death.and_then(|d| d.day_value()),
            clean_optional(draft.death_place.as_deref()),
            clean_optional(draft.notes.as_deref()),
            now_unix(),
        ],
    )?;
    // Only the display name is written into picture files. Profile fields (notes, dates, …)
    // stay in the database, so a merge that keeps the same name must not touch every tagged file.
    if previous_name.as_deref() == Some(display_name.as_str()) {
        tracing::debug!(%id, %display_name, "person saved; file tags unchanged");
    } else if previous_name.is_some() {
        let pictures = pictures_of(conn, id)?;
        tracing::debug!(
            %id,
            previous = ?previous_name,
            %display_name,
            pictures = pictures.len(),
            "person name changed; rewriting people tags"
        );
        progress::each(&pictures, |picture| {
            if let Err(error) = write_picture_people(root, conn, *picture) {
                // The person row is already saved; one bad file must not undo that.
                tracing::error!(
                    picture = %picture,
                    error = %error,
                    "could not write people tags into picture"
                );
            }
            Ok(())
        })?;
    }
    tracing::info!(%id, %display_name, "person saved");
    get_person(conn, id)
}

pub fn delete_person(root: &Path, conn: &mut Connection, id: Uuid) -> Result<()> {
    if !person_exists(conn, id)? {
        return Err(CoreError::PersonNotFound(id));
    }
    let pictures = pictures_of(conn, id)?;
    let tx = conn.transaction()?;
    tx.execute(
        "UPDATE face SET person_id = NULL, status = 'unknown', confidence = NULL WHERE person_id = ?1",
        params![id.to_string()],
    )?;
    tx.execute("DELETE FROM person WHERE id = ?1", params![id.to_string()])?;
    tx.commit()?;
    progress::each(&pictures, |picture| {
        write_picture_people(root, conn, *picture)
    })?;
    tracing::info!(%id, "person deleted");
    crate::album_people::refresh(conn)?;
    Ok(())
}

pub fn set_profile_face(conn: &Connection, person_id: Uuid, face_id: Option<Uuid>) -> Result<()> {
    if !person_exists(conn, person_id)? {
        return Err(CoreError::PersonNotFound(person_id));
    }
    if let Some(face_id) = face_id {
        let owner: Option<String> = conn
            .query_row(
                "SELECT person_id FROM face WHERE id = ?1 AND status = 'confirmed'",
                params![face_id.to_string()],
                |row| row.get(0),
            )
            .optional()?;
        if owner.as_deref() != Some(person_id.to_string()).as_deref() {
            return Err(CoreError::FaceNotFound(face_id));
        }
    }
    conn.execute(
        "UPDATE person SET profile_face_id = ?2 WHERE id = ?1",
        params![person_id.to_string(), face_id.map(|id| id.to_string())],
    )?;
    Ok(())
}

pub fn me_person(conn: &Connection, profile_id: Uuid) -> Result<Option<Uuid>> {
    let value: Option<String> = conn
        .query_row(
            "SELECT me_person_id FROM user_profile WHERE id = ?1",
            params![profile_id.to_string()],
            |row| row.get(0),
        )
        .optional()?
        .flatten();
    optional_id(value)
}

/// The person marked as "me" for this profile, with their avatar and picture count.
pub fn me_summary(conn: &Connection, profile_id: Uuid) -> Result<Option<PersonSummary>> {
    let Some(person_id) = me_person(conn, profile_id)? else {
        return Ok(None);
    };
    load_summary(conn, person_id)
}

pub fn set_me(conn: &Connection, profile_id: Uuid, person_id: Option<Uuid>) -> Result<()> {
    if let Some(person_id) = person_id
        && !person_exists(conn, person_id)?
    {
        return Err(CoreError::PersonNotFound(person_id));
    }
    let changed = conn.execute(
        "UPDATE user_profile SET me_person_id = ?2 WHERE id = ?1",
        params![profile_id.to_string(), person_id.map(|id| id.to_string())],
    )?;
    if changed == 0 {
        return Err(CoreError::ProfileNotFound(profile_id));
    }
    tracing::info!(%profile_id, ?person_id, "profile me person changed");
    Ok(())
}

/// Pictures that belong to one event, or to one album.
/// An album includes pictures added directly and pictures in a linked event.
/// When both ids are set, the event is used.
pub fn collection_picture_ids(
    conn: &Connection,
    event_id: Option<Uuid>,
    album_id: Option<Uuid>,
) -> Result<Vec<Uuid>> {
    let (filter, id) = match (event_id, album_id) {
        (Some(id), _) => ("p.event_id = ?1", id),
        (None, Some(id)) => (
            "(EXISTS (SELECT 1 FROM album_picture ap
                       WHERE ap.album_id = ?1 AND ap.picture_id = p.id)
              OR EXISTS (SELECT 1 FROM album_event ae
                          WHERE ae.album_id = ?1 AND ae.event_id = p.event_id))",
            id,
        ),
        (None, None) => return Ok(Vec::new()),
    };
    let sql = format!("SELECT p.id FROM picture p WHERE {filter} ORDER BY p.id");
    let mut statement = conn.prepare(&sql)?;
    let rows = statement.query_map(params![id.to_string()], |row| row.get::<_, String>(0))?;
    let mut ids = Vec::new();
    for row in rows {
        ids.push(parse_id(row?)?);
    }
    Ok(ids)
}

/// Faces in one event, or one album, that nobody has confirmed yet.
/// An album includes pictures added directly and pictures in a linked event.
/// When both ids are set, the event is used.
pub fn untagged_faces(
    conn: &Connection,
    event_id: Option<Uuid>,
    album_id: Option<Uuid>,
) -> Result<Vec<FaceView>> {
    let (filter, id) = match (event_id, album_id) {
        (Some(id), _) => ("p.event_id = ?1", id),
        (None, Some(id)) => (
            "(EXISTS (SELECT 1 FROM album_picture ap
                       WHERE ap.album_id = ?1 AND ap.picture_id = p.id)
              OR EXISTS (SELECT 1 FROM album_event ae
                          WHERE ae.album_id = ?1 AND ae.event_id = p.event_id))",
            id,
        ),
        (None, None) => return Ok(Vec::new()),
    };
    let sql = format!(
        "SELECT f.id, f.picture_id, f.version_id, f.x, f.y, f.width, f.height, f.status,
                f.person_id, pe.display_name, f.confidence
         FROM face f
         JOIN picture p ON p.id = f.picture_id
         LEFT JOIN person pe ON pe.id = f.person_id
         WHERE f.status != 'confirmed' AND {filter}
         ORDER BY p.sort_key IS NULL, p.sort_key, f.y, f.x"
    );
    let mut statement = conn.prepare(&sql)?;
    let rows = statement.query_map(params![id.to_string()], face_view_row)?;
    let mut faces = Vec::new();
    for row in rows {
        let mut face = row?;
        face.candidates = candidates(conn, face.id)?;
        apply_view_crop(conn, &mut face)?;
        attach_picture_person(conn, &mut face)?;
        faces.push(face);
    }
    tracing::debug!(
        count = faces.len(),
        ?event_id,
        ?album_id,
        "untagged faces in a collection"
    );
    Ok(faces)
}

/// Suggested names and leftover unknown faces in one album or event.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionFaces {
    pub suggested: Vec<FaceView>,
    pub untagged: Vec<Vec<FaceView>>,
}

/// Faces still to tag in one album or event: sure suggestions, then unknown faces grouped by best match.
pub fn collection_faces(
    conn: &Connection,
    event_id: Option<Uuid>,
    album_id: Option<Uuid>,
) -> Result<CollectionFaces> {
    let faces = untagged_faces(conn, event_id, album_id)?;
    let mut suggested = Vec::new();
    let mut unknown_pictures = HashSet::new();
    for face in faces {
        if face.status == "suggested" {
            suggested.push(face);
        } else {
            unknown_pictures.insert(face.picture_id);
        }
    }
    suggested.sort_by(|left, right| {
        right
            .confidence
            .partial_cmp(&left.confidence)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    let untagged = if unknown_pictures.is_empty() {
        Vec::new()
    } else {
        unknown_groups_among(conn, &unknown_pictures)?
    };
    tracing::debug!(
        suggested = suggested.len(),
        untagged = untagged.iter().map(Vec::len).sum::<usize>(),
        ?event_id,
        ?album_id,
        "collection faces loaded"
    );
    Ok(CollectionFaces {
        suggested,
        untagged,
    })
}

/// Where a tagging picker looks for people already tagged nearby.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum TagPickerScope {
    Album,
    Event,
    Import,
}

/// People shown when a tagging picker opens, before the rest are searched.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TagPickerPeople {
    pub scope: TagPickerScope,
    pub tagged: Vec<PersonSummary>,
    pub matches: Vec<PersonSummary>,
}

/// People already tagged in the album, event, or import, then up to five best matches.
/// `album_id` or `event_id` selects that collection. Otherwise the face's picture decides.
pub fn tag_picker_people(
    conn: &Connection,
    face_ids: &[Uuid],
    album_id: Option<Uuid>,
    event_id: Option<Uuid>,
) -> Result<TagPickerPeople> {
    let (scope, pictures) = tag_picker_scope(conn, face_ids, album_id, event_id)?;
    let picture_set: HashSet<Uuid> = pictures.iter().copied().collect();
    let tagged_ids = tagged_people_in(conn, &picture_set)?;
    let tagged_set: HashSet<Uuid> = tagged_ids.iter().copied().collect();
    let match_ids = picker_best_matches(conn, face_ids, &tagged_set)?;
    tracing::debug!(
        faces = face_ids.len(),
        tagged = tagged_ids.len(),
        matches = match_ids.len(),
        ?scope,
        "tag picker people"
    );
    Ok(TagPickerPeople {
        scope,
        tagged: summaries_in_order(conn, &tagged_ids)?,
        matches: summaries_in_order(conn, &match_ids)?,
    })
}

/// People whose name or nickname contains `query`. An empty query returns nobody.
pub fn search_people(conn: &Connection, query: &str) -> Result<Vec<PersonSummary>> {
    let needle = query.trim().to_lowercase();
    if needle.is_empty() {
        return Ok(Vec::new());
    }
    let mut statement = conn.prepare(
        "SELECT p.id, p.display_name, p.given_name, p.family_name, p.nicknames
         FROM person p
         ORDER BY p.display_name COLLATE NOCASE",
    )?;
    let rows = statement.query_map([], |row| {
        let nicknames: String = row.get(4)?;
        Ok((
            uuid_cell(row, 0)?,
            row.get::<_, String>(1)?,
            row.get::<_, Option<String>>(2)?,
            row.get::<_, Option<String>>(3)?,
            parse_nicknames(&nicknames),
        ))
    })?;
    let mut ids = Vec::new();
    for row in rows {
        let (id, display_name, given_name, family_name, nicknames) = row?;
        if person_name_matches(
            &display_name,
            given_name.as_deref(),
            family_name.as_deref(),
            &nicknames,
            &needle,
        ) {
            ids.push(id);
        }
    }
    summaries_in_order(conn, &ids)
}

/// Confirmed people on other pictures in the same album or the same import batch.
/// Used to put those names first when tagging a face.
pub fn preferred_tag_people(conn: &Connection, picture_id: Uuid) -> Result<Vec<Uuid>> {
    let mut statement = conn.prepare(
        "SELECT DISTINCT f.person_id
         FROM face f
         JOIN picture p ON p.id = f.picture_id
         WHERE f.status = 'confirmed'
           AND f.person_id IS NOT NULL
           AND f.picture_id != ?1
           AND (
             (
               SELECT album_id FROM picture WHERE id = ?1
             ) IS NOT NULL
             AND p.album_id = (SELECT album_id FROM picture WHERE id = ?1)
             OR EXISTS (
               SELECT 1 FROM import_item mine
               JOIN import_item other
                 ON other.batch_id = mine.batch_id AND other.picture_id = p.id
               WHERE mine.picture_id = ?1
             )
           )
         ORDER BY f.person_id",
    )?;
    let rows = statement.query_map(params![picture_id.to_string()], |row| {
        Uuid::parse_str(&row.get::<_, String>(0)?).map_err(|error| {
            rusqlite::Error::FromSqlConversionFailure(
                0,
                rusqlite::types::Type::Text,
                Box::new(error),
            )
        })
    })?;
    let mut ids = Vec::new();
    for row in rows {
        ids.push(row?);
    }
    tracing::debug!(%picture_id, count = ids.len(), "preferred tag people");
    Ok(ids)
}

fn tag_picker_scope(
    conn: &Connection,
    face_ids: &[Uuid],
    album_id: Option<Uuid>,
    event_id: Option<Uuid>,
) -> Result<(TagPickerScope, Vec<Uuid>)> {
    if event_id.is_some() || album_id.is_some() {
        let scope = if event_id.is_some() {
            TagPickerScope::Event
        } else {
            TagPickerScope::Album
        };
        return Ok((scope, collection_picture_ids(conn, event_id, album_id)?));
    }
    let Some(face_id) = face_ids.first() else {
        return Ok((TagPickerScope::Import, Vec::new()));
    };
    let picture_id = picture_of_face(conn, *face_id)?;
    let (album, event): (Option<String>, String) = conn.query_row(
        "SELECT album_id, event_id FROM picture WHERE id = ?1",
        params![picture_id.to_string()],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    if let Some(album) = album {
        let album = parse_id(album)?;
        return Ok((
            TagPickerScope::Album,
            collection_picture_ids(conn, None, Some(album))?,
        ));
    }
    let in_import: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM import_item WHERE picture_id = ?1)",
        params![picture_id.to_string()],
        |row| row.get(0),
    )?;
    if in_import {
        let pictures = nearby_picture_ids(conn, picture_id)?;
        return Ok((TagPickerScope::Import, pictures.into_iter().collect()));
    }
    let event = parse_id(event)?;
    Ok((
        TagPickerScope::Event,
        collection_picture_ids(conn, Some(event), None)?,
    ))
}

fn tagged_people_in(conn: &Connection, pictures: &HashSet<Uuid>) -> Result<Vec<Uuid>> {
    if pictures.is_empty() {
        return Ok(Vec::new());
    }
    let mut statement = conn.prepare(
        "SELECT f.person_id, f.picture_id, p.display_name
         FROM face f
         JOIN person p ON p.id = f.person_id
         WHERE f.status = 'confirmed' AND f.person_id IS NOT NULL",
    )?;
    let rows = statement.query_map([], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, String>(2)?,
        ))
    })?;
    let mut seen: HashMap<Uuid, HashSet<Uuid>> = HashMap::new();
    let mut names: HashMap<Uuid, String> = HashMap::new();
    for row in rows {
        let (person, picture, name) = row?;
        let person = parse_id(person)?;
        let picture = parse_id(picture)?;
        if !pictures.contains(&picture) {
            continue;
        }
        seen.entry(person).or_default().insert(picture);
        names.entry(person).or_insert(name);
    }
    let mut ranked: Vec<(Uuid, usize, String)> = seen
        .into_iter()
        .map(|(id, pictures)| {
            let name = names.remove(&id).unwrap_or_default();
            (id, pictures.len(), name)
        })
        .collect();
    ranked.sort_by(|left, right| {
        right
            .1
            .cmp(&left.1)
            .then_with(|| left.2.to_lowercase().cmp(&right.2.to_lowercase()))
            .then_with(|| left.0.cmp(&right.0))
    });
    Ok(ranked.into_iter().map(|(id, _, _)| id).collect())
}

fn picker_best_matches(
    conn: &Connection,
    face_ids: &[Uuid],
    tagged: &HashSet<Uuid>,
) -> Result<Vec<Uuid>> {
    if face_ids.is_empty() {
        return Ok(Vec::new());
    }
    let known = confirmed_embeddings(conn)?;
    let rejected = rejection_embeddings(conn)?;
    let mut best: HashMap<Uuid, f32> = HashMap::new();
    for face_id in face_ids {
        let picture_id = picture_of_face(conn, *face_id)?;
        let taken = confirmed_person_ids_on_picture(conn, picture_id)?;
        for (person, score) in face_match_scores(conn, *face_id, picture_id, &known, &rejected)? {
            if tagged.contains(&person) || taken.contains(&person) {
                continue;
            }
            best.entry(person)
                .and_modify(|current| *current = current.max(score))
                .or_insert(score);
        }
    }
    let mut ranked: Vec<(Uuid, f32)> = best.into_iter().collect();
    ranked.sort_by(|left, right| {
        right
            .1
            .partial_cmp(&left.1)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| left.0.cmp(&right.0))
    });
    ranked.truncate(PICKER_MATCHES);
    Ok(ranked.into_iter().map(|(id, _)| id).collect())
}

fn face_match_scores(
    conn: &Connection,
    face_id: Uuid,
    picture_id: Uuid,
    known: &[(Uuid, Vec<f32>)],
    rejected: &[(Uuid, Vec<f32>)],
) -> Result<Vec<(Uuid, f32)>> {
    let embedding: Option<Vec<u8>> = conn
        .query_row(
            "SELECT embedding FROM face WHERE id = ?1",
            params![face_id.to_string()],
            |row| row.get(0),
        )
        .optional()?
        .flatten();
    if let Some(bytes) = embedding
        && let Some(values) = unpack_embedding(&bytes)
    {
        let available = known_excluding_picture(conn, known, picture_id)?;
        let ranked = group::rank(&values, &available, rejected, available.len());
        return Ok(ranked
            .into_iter()
            .map(|item| (item.person_id, item.score))
            .collect());
    }
    let mut statement = conn.prepare(
        "SELECT person_id, score FROM face_candidate WHERE face_id = ?1 ORDER BY score DESC",
    )?;
    let rows = statement.query_map(params![face_id.to_string()], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, f32>(1)?))
    })?;
    let mut scores = Vec::new();
    for row in rows {
        let (person, score) = row?;
        scores.push((parse_id(person)?, score));
    }
    Ok(scores)
}

fn summaries_in_order(conn: &Connection, ids: &[Uuid]) -> Result<Vec<PersonSummary>> {
    let mut people = Vec::with_capacity(ids.len());
    for id in ids {
        if let Some(summary) = load_summary(conn, *id)? {
            people.push(summary);
        }
    }
    Ok(people)
}

fn person_name_matches(
    display_name: &str,
    given_name: Option<&str>,
    family_name: Option<&str>,
    nicknames: &[String],
    needle: &str,
) -> bool {
    let joined = [given_name.unwrap_or(""), family_name.unwrap_or("")]
        .into_iter()
        .map(str::trim)
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    let fields = [
        display_name,
        joined.as_str(),
        given_name.unwrap_or(""),
        family_name.unwrap_or(""),
    ];
    fields
        .into_iter()
        .chain(nicknames.iter().map(String::as_str))
        .any(|field| field.trim().to_lowercase().contains(needle))
}

pub fn faces_for_picture(conn: &Connection, picture_id: Uuid) -> Result<Vec<FaceView>> {
    let mut statement = conn.prepare(
        "SELECT f.id, f.picture_id, f.version_id, f.x, f.y, f.width, f.height, f.status,
                f.person_id, p.display_name, f.confidence
         FROM face f LEFT JOIN person p ON p.id = f.person_id
         WHERE f.picture_id = ?1
         ORDER BY f.y, f.x",
    )?;
    let rows = statement.query_map(params![picture_id.to_string()], face_view_row)?;
    let mut faces = Vec::new();
    for row in rows {
        let mut face = row?;
        face.candidates = candidates(conn, face.id)?;
        apply_view_crop(conn, &mut face)?;
        attach_picture_person(conn, &mut face)?;
        faces.push(face);
    }
    Ok(faces)
}

pub fn pictures_of_person(conn: &Connection, person_id: Uuid) -> Result<Vec<FaceBox>> {
    if !person_exists(conn, person_id)? {
        return Err(CoreError::PersonNotFound(person_id));
    }
    let mut statement = conn.prepare(
        "SELECT f.id, f.picture_id, f.version_id, f.x, f.y, f.width, f.height, v.is_primary, p.sort_key
         FROM face f
         JOIN version v ON v.id = f.version_id
         JOIN picture p ON p.id = f.picture_id
         WHERE f.person_id = ?1 AND f.status = 'confirmed'
         ORDER BY p.sort_key, v.is_primary DESC",
    )?;
    let rows = statement.query_map(params![person_id.to_string()], |row| {
        Ok((face_box_row(row)?, row.get::<_, i64>(7)? == 1))
    })?;
    let mut chosen: Vec<FaceBox> = Vec::new();
    let mut seen = Vec::new();
    for row in rows {
        let (face, primary) = row?;
        if let Some(index) = seen.iter().position(|id| *id == face.picture_id) {
            if primary {
                chosen[index] = face;
            }
        } else {
            seen.push(face.picture_id);
            chosen.push(face);
        }
    }
    for face in &mut chosen {
        apply_box_crop(conn, face)?;
    }
    Ok(chosen)
}

pub fn confirm_face(
    root: &Path,
    conn: &Connection,
    face_id: Uuid,
    person_id: Uuid,
) -> Result<FaceView> {
    crate::db::retry_busy(|| {
        confirm_faces(root, conn, &[face_id], person_id)?;
        tracing::info!(%face_id, %person_id, "face confirmed");
        face_view(conn, face_id)
    })
}

/// Confirms several faces as the same person. Unselected faces of that person
/// on other pictures stay suggested; another suggestion of them on a picture
/// that was confirmed is cleared. Each picture file is written once.
pub fn confirm_faces(
    root: &Path,
    conn: &Connection,
    face_ids: &[Uuid],
    person_id: Uuid,
) -> Result<()> {
    crate::db::retry_busy(|| {
        if face_ids.is_empty() {
            return Ok(());
        }
        if !person_exists(conn, person_id)? {
            return Err(CoreError::PersonNotFound(person_id));
        }
        let mut pictures: Vec<(Uuid, Vec<Uuid>)> = Vec::new();
        for face_id in face_ids {
            let picture = picture_of_face(conn, *face_id)?;
            conn.execute(
                "UPDATE face SET person_id = ?2, status = 'confirmed' WHERE id = ?1",
                params![face_id.to_string(), person_id.to_string()],
            )?;
            if let Some((_, kept)) = pictures.iter_mut().find(|(id, _)| *id == picture) {
                kept.push(*face_id);
            } else {
                pictures.push((picture, vec![*face_id]));
            }
        }
        for (picture, kept) in &pictures {
            clear_person_suggestions_on_picture(conn, *picture, person_id, kept)?;
        }
        let picture_ids: Vec<Uuid> = pictures.iter().map(|(id, _)| *id).collect();
        progress::each(&picture_ids, |picture| {
            write_picture_people(root, conn, *picture)
        })?;
        ensure_profile_face(conn, person_id, face_ids[0])?;
        tracing::info!(%person_id, faces = face_ids.len(), "faces confirmed together");
        crate::album_people::refresh(conn)?;
        Ok(())
    })
}

pub fn reject_suggestion(conn: &Connection, face_id: Uuid) -> Result<FaceView> {
    crate::db::retry_busy(|| {
        let (picture, person, embedding) = conn
            .query_row(
                "SELECT picture_id, person_id, embedding FROM face WHERE id = ?1",
                params![face_id.to_string()],
                |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, Option<String>>(1)?,
                        row.get::<_, Option<Vec<u8>>>(2)?,
                    ))
                },
            )
            .optional()?
            .ok_or(CoreError::FaceNotFound(face_id))?;
        if let (Some(person), Some(embedding)) = (person, embedding) {
            conn.execute(
                "INSERT INTO suggestion_rejection (id, person_id, embedding) VALUES (?1, ?2, ?3)",
                params![Uuid::new_v4().to_string(), person, embedding],
            )?;
            conn.execute(
                "DELETE FROM face_candidate WHERE face_id = ?1 AND person_id = ?2",
                params![face_id.to_string(), person],
            )?;
        }
        conn.execute(
            "UPDATE face SET person_id = NULL, status = 'unknown', confidence = NULL WHERE id = ?1",
            params![face_id.to_string()],
        )?;
        tracing::info!(%face_id, picture = %picture, "face suggestion rejected");
        crate::album_people::refresh(conn)?;
        face_view(conn, face_id)
    })
}

/// Rejects several suggestions. Each face is remembered as not that person.
pub fn reject_faces(conn: &Connection, face_ids: &[Uuid]) -> Result<()> {
    for face_id in face_ids {
        reject_suggestion(conn, *face_id)?;
    }
    tracing::info!(faces = face_ids.len(), "face suggestions rejected together");
    Ok(())
}

/// Remembers that these faces are not `person_id`, including unknown faces that only
/// had that person as a below-threshold candidate.
pub fn reject_faces_as(conn: &Connection, face_ids: &[Uuid], person_id: Uuid) -> Result<()> {
    crate::db::retry_busy(|| {
        for face_id in face_ids {
            reject_face_as(conn, *face_id, person_id)?;
        }
        tracing::info!(
            faces = face_ids.len(),
            %person_id,
            "face candidates rejected together"
        );
        crate::album_people::refresh(conn)?;
        Ok(())
    })
}

fn reject_face_as(conn: &Connection, face_id: Uuid, person_id: Uuid) -> Result<()> {
    let (picture, current, embedding) = conn
        .query_row(
            "SELECT picture_id, person_id, embedding FROM face WHERE id = ?1",
            params![face_id.to_string()],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, Option<Vec<u8>>>(2)?,
                ))
            },
        )
        .optional()?
        .ok_or(CoreError::FaceNotFound(face_id))?;
    if let Some(embedding) = embedding {
        conn.execute(
            "INSERT INTO suggestion_rejection (id, person_id, embedding) VALUES (?1, ?2, ?3)",
            params![Uuid::new_v4().to_string(), person_id.to_string(), embedding],
        )?;
    }
    conn.execute(
        "DELETE FROM face_candidate WHERE face_id = ?1 AND person_id = ?2",
        params![face_id.to_string(), person_id.to_string()],
    )?;
    if current.as_deref() == Some(person_id.to_string().as_str()) {
        conn.execute(
            "UPDATE face SET person_id = NULL, status = 'unknown', confidence = NULL WHERE id = ?1",
            params![face_id.to_string()],
        )?;
    }
    tracing::debug!(%face_id, picture = %picture, %person_id, "face candidate rejected");
    Ok(())
}

pub fn clear_face(root: &Path, conn: &Connection, face_id: Uuid) -> Result<FaceView> {
    crate::db::retry_busy(|| {
        let picture = picture_of_face(conn, face_id)?;
        conn.execute(
            "UPDATE face SET person_id = NULL, status = 'unknown', confidence = NULL WHERE id = ?1",
            params![face_id.to_string()],
        )?;
        write_picture_people(root, conn, picture)?;
        crate::album_people::refresh(conn)?;
        face_view(conn, face_id)
    })
}

pub fn remove_face(root: &Path, conn: &Connection, face_id: Uuid) -> Result<()> {
    crate::db::retry_busy(|| {
        let picture = picture_of_face(conn, face_id)?;
        let removed = conn.execute(
            "DELETE FROM face WHERE id = ?1",
            params![face_id.to_string()],
        )?;
        if removed == 0 {
            return Err(CoreError::FaceNotFound(face_id));
        }
        write_picture_people(root, conn, picture)?;
        crate::album_people::refresh(conn)?;
        tracing::info!(%face_id, "face removed");
        Ok(())
    })
}

pub fn add_manual_face(
    root: &Path,
    conn: &Connection,
    version_id: Uuid,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<FaceView> {
    if !(0.0..1.0).contains(&x)
        || !(0.0..1.0).contains(&y)
        || width <= 0.0
        || height <= 0.0
        || x + width > 1.01
        || y + height > 1.01
    {
        return Err(CoreError::InvalidFaceBox);
    }
    let (picture_id, original_id, placed) =
        faces::original_box(conn, version_id, [x, y, width, height])?;
    let (_, path, format, orientation) = version_location(conn, original_id)?;
    let absolute = library_path(root, &path);
    let bytes = std::fs::read(&absolute).map_err(|e| CoreError::io(&absolute, e))?;
    let Some(format) = parse_format(&format).filter(|format| format.is_decodable()) else {
        return Err(CoreError::UnsupportedPicture(absolute));
    };
    let image = oriented_image(&bytes, format, orientation)?;
    let (pixel_w, pixel_h) = (image.width() as f32, image.height() as f32);
    let embedding = faces::engine()?.embed_box(
        &image,
        placed[0] as f32 * pixel_w,
        placed[1] as f32 * pixel_h,
        placed[2] as f32 * pixel_w,
        placed[3] as f32 * pixel_h,
    )?;
    let face_id = Uuid::new_v4();
    store_detected(
        conn,
        StoredFace {
            id: face_id,
            picture_id,
            version_id: original_id,
            x: placed[0],
            y: placed[1],
            width: placed[2],
            height: placed[3],
            score: None,
            embedding: Some(&embedding),
            source: "manual",
        },
    )?;
    tracing::info!(%face_id, version = %original_id, "manual face added");
    face_view(conn, face_id)
}

pub fn review(conn: &Connection) -> Result<Vec<FaceView>> {
    let mut statement =
        conn.prepare("SELECT id FROM face WHERE status = 'suggested' ORDER BY confidence DESC")?;
    let ids = statement.query_map([], |row| uuid_cell(row, 0))?;
    let mut faces = Vec::new();
    for id in ids {
        faces.push(face_view(conn, id?)?);
    }
    Ok(faces)
}

pub fn unknown_groups(conn: &Connection) -> Result<Vec<Vec<FaceBox>>> {
    let loaded = unknown_embeddings(conn)?;
    let threshold = settings::face_match_threshold(conn)?;
    let seed = settings::face_cluster_seed(conn)?;
    let groups = group::cluster(&loaded, threshold, seed);
    tracing::info!(
        seed,
        threshold,
        faces = loaded.len(),
        clusters = groups.len(),
        model_detector = "yunet-2023mar",
        model_recognizer = "sface-2021dec",
        "unknown faces clustered"
    );
    let mut result = Vec::new();
    for group in groups {
        let mut boxes = Vec::new();
        for face_id in group {
            if let Some(mut face) = box_of(conn, face_id)? {
                apply_box_crop(conn, &mut face)?;
                boxes.push(face);
            }
        }
        if boxes.len() > 1 {
            result.push(boxes);
        }
    }
    Ok(result)
}

/// Unknown faces on these pictures, grouped by the person with the highest match score.
/// Faces with no match stay together at the end. Larger groups come first.
pub fn unknown_groups_among(
    conn: &Connection,
    picture_ids: &HashSet<Uuid>,
) -> Result<Vec<Vec<FaceView>>> {
    let mut faces = unknown_faces_among(conn, picture_ids)?;
    for face in &mut faces {
        ensure_face_candidates(conn, face)?;
    }
    let face_count = faces.len();
    let mut by_person: Vec<(Uuid, String, Vec<FaceView>)> = Vec::new();
    let mut unmatched = Vec::new();
    for face in faces {
        let Some(candidate) = face.candidates.first() else {
            unmatched.push(face);
            continue;
        };
        let person_id = candidate.person_id;
        let name = candidate.name.clone();
        if let Some((_, _, group)) = by_person.iter_mut().find(|(id, _, _)| *id == person_id) {
            group.push(face);
        } else {
            by_person.push((person_id, name, vec![face]));
        }
    }
    for (_, _, group) in &mut by_person {
        group.sort_by(|left, right| {
            let left_score = left
                .candidates
                .first()
                .map(|item| item.score)
                .unwrap_or(0.0);
            let right_score = right
                .candidates
                .first()
                .map(|item| item.score)
                .unwrap_or(0.0);
            right_score
                .partial_cmp(&left_score)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
    }
    by_person.sort_by(|left, right| {
        right
            .2
            .len()
            .cmp(&left.2.len())
            .then_with(|| left.1.to_lowercase().cmp(&right.1.to_lowercase()))
    });
    let mut result: Vec<Vec<FaceView>> = by_person.into_iter().map(|(_, _, group)| group).collect();
    if !unmatched.is_empty() {
        result.push(unmatched);
    }
    tracing::debug!(
        faces = face_count,
        groups = result.len(),
        "unknown faces grouped by best match"
    );
    Ok(result)
}

fn ensure_face_candidates(conn: &Connection, face: &mut FaceView) -> Result<()> {
    if !face.candidates.is_empty() {
        return Ok(());
    }
    let embedding: Option<Vec<u8>> = conn
        .query_row(
            "SELECT embedding FROM face WHERE id = ?1",
            params![face.id.to_string()],
            |row| row.get(0),
        )
        .optional()?
        .flatten();
    let Some(bytes) = embedding else {
        return Ok(());
    };
    let Some(values) = unpack_embedding(&bytes) else {
        return Ok(());
    };
    let known = confirmed_embeddings(conn)?;
    let available = known_excluding_picture(conn, &known, face.picture_id)?;
    let rejected = rejection_embeddings(conn)?;
    let ranked = group::rank(&values, &available, &rejected, CANDIDATES);
    for item in &ranked {
        upsert_candidate(conn, face.id, item.person_id, item.score)?;
    }
    face.candidates = candidates(conn, face.id)?;
    if face.confidence.is_none() {
        face.confidence = ranked.first().map(|item| item.score);
    }
    Ok(())
}

pub fn name_faces(
    root: &Path,
    conn: &Connection,
    face_ids: &[Uuid],
    person_id: Uuid,
) -> Result<()> {
    crate::db::retry_busy(|| {
        if !person_exists(conn, person_id)? {
            return Err(CoreError::PersonNotFound(person_id));
        }
        let mut pictures = Vec::new();
        for face_id in face_ids {
            let picture = picture_of_face(conn, *face_id)?;
            conn.execute(
                "UPDATE face SET person_id = ?2, status = 'confirmed' WHERE id = ?1",
                params![face_id.to_string(), person_id.to_string()],
            )?;
            if !pictures.contains(&picture) {
                pictures.push(picture);
            }
        }
        progress::each(&pictures, |picture| {
            write_picture_people(root, conn, *picture)
        })?;
        if let Some(face_id) = face_ids.first() {
            ensure_profile_face(conn, person_id, *face_id)?;
        }
        tracing::info!(%person_id, faces = face_ids.len(), "faces named together");
        crate::album_people::refresh(conn)?;
        Ok(())
    })
}

/// Uses this face as the profile picture when the person does not have one yet.
fn ensure_profile_face(conn: &Connection, person_id: Uuid, face_id: Uuid) -> Result<()> {
    let current: Option<String> = conn.query_row(
        "SELECT profile_face_id FROM person WHERE id = ?1",
        params![person_id.to_string()],
        |row| row.get(0),
    )?;
    if current.is_some() {
        return Ok(());
    }
    set_profile_face(conn, person_id, Some(face_id))?;
    tracing::debug!(%person_id, %face_id, "default profile face chosen");
    Ok(())
}

pub fn unscanned_count(conn: &Connection) -> Result<u32> {
    let count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM version
         WHERE kind = 'original' AND faces_scanned = 0 AND format != 'heic'
           AND picture_id IN (SELECT id FROM picture WHERE kind != 'video')",
        [],
        |row| row.get(0),
    )?;
    Ok(count as u32)
}

/// Matches unnamed faces to people who are already tagged. Returns how many became suggestions.
pub fn match_known_faces(conn: &Connection, report: impl FnMut(u32, u32)) -> Result<u32> {
    match_known_faces_scoped(conn, None, report)
}

/// Same as [`match_known_faces`], but only unnamed faces on pictures near `picture_id`
/// (same home album, or same import batch when there is no album).
pub fn match_known_faces_near(
    conn: &Connection,
    picture_id: Uuid,
    report: impl FnMut(u32, u32),
) -> Result<u32> {
    let scope = crate::db::retry_busy(|| nearby_picture_ids(conn, picture_id))?;
    tracing::debug!(
        %picture_id,
        pictures = scope.len(),
        "matching unnamed faces near a picture"
    );
    match_known_faces_scoped(conn, Some(&scope), report)
}

/// Same as [`match_known_faces`], but only the unnamed faces of the single picture `picture_id`.
pub fn match_known_faces_on_picture(
    conn: &Connection,
    picture_id: Uuid,
    report: impl FnMut(u32, u32),
) -> Result<u32> {
    let scope = std::collections::HashSet::from([picture_id]);
    tracing::debug!(%picture_id, "matching unnamed faces on one picture");
    match_known_faces_scoped(conn, Some(&scope), report)
}

fn match_known_faces_scoped(
    conn: &Connection,
    picture_ids: Option<&std::collections::HashSet<Uuid>>,
    mut report: impl FnMut(u32, u32),
) -> Result<u32> {
    let threshold = crate::db::retry_busy(|| settings::face_match_threshold(conn))?;
    let known = crate::db::retry_busy(|| confirmed_embeddings(conn))?;
    let rejected = crate::db::retry_busy(|| rejection_embeddings(conn))?;
    let unknown = crate::db::retry_busy(|| unknown_faces_for_match(conn, picture_ids))?;
    let total = u32::try_from(unknown.len()).unwrap_or(u32::MAX);
    let people = known
        .iter()
        .map(|(id, _)| *id)
        .collect::<std::collections::HashSet<_>>()
        .len();
    tracing::info!(
        faces = total,
        people,
        threshold,
        scoped = picture_ids.is_some(),
        model_recognizer = "sface-2021dec",
        "matching unnamed faces to known people"
    );
    report(0, total);
    let mut suggested = 0u32;
    for (index, (face_id, picture_id, embedding)) in unknown.into_iter().enumerate() {
        let became_suggestion = crate::db::retry_busy(|| {
            let available = known_excluding_picture(conn, &known, picture_id)?;
            let ranked = group::rank(&embedding, &available, &rejected, CANDIDATES);
            let tx = conn.unchecked_transaction()?;
            tx.execute(
                "DELETE FROM face_candidate WHERE face_id = ?1",
                params![face_id.to_string()],
            )?;
            for item in &ranked {
                upsert_candidate(&tx, face_id, item.person_id, item.score)?;
            }
            let mut became = false;
            if let Some(best) = ranked
                .first()
                .filter(|item| item.score >= threshold)
                .cloned()
            {
                let changed = tx.execute(
                    "UPDATE face SET person_id = ?2, status = 'suggested', confidence = ?3
                     WHERE id = ?1 AND status = 'unknown'",
                    params![face_id.to_string(), best.person_id.to_string(), best.score],
                )?;
                became = changed == 1;
            } else if let Some(best) = ranked.first() {
                tx.execute(
                    "UPDATE face SET confidence = ?2 WHERE id = ?1 AND status = 'unknown'",
                    params![face_id.to_string(), best.score],
                )?;
            }
            tx.commit()?;
            Ok(became)
        })?;
        if became_suggestion {
            suggested += 1;
        }
        report(u32::try_from(index + 1).unwrap_or(total), total);
    }
    tracing::info!(suggested, "known-face match finished");
    Ok(suggested)
}

/// Pictures in the same home album as `picture_id`, or the same import batch when undated/loose.
fn nearby_picture_ids(
    conn: &Connection,
    picture_id: Uuid,
) -> Result<std::collections::HashSet<Uuid>> {
    let album_id: Option<String> = conn
        .query_row(
            "SELECT album_id FROM picture WHERE id = ?1",
            params![picture_id.to_string()],
            |row| row.get(0),
        )
        .optional()?
        .flatten();
    let mut ids = std::collections::HashSet::new();
    ids.insert(picture_id);
    if let Some(album_id) = album_id {
        let mut statement = conn.prepare("SELECT id FROM picture WHERE album_id = ?1")?;
        let rows = statement.query_map(params![album_id], |row| row.get::<_, String>(0))?;
        for row in rows {
            ids.insert(parse_id(row?)?);
        }
        return Ok(ids);
    }
    let mut statement = conn.prepare(
        "SELECT other.picture_id
         FROM import_item mine
         JOIN import_item other ON other.batch_id = mine.batch_id
         WHERE mine.picture_id = ?1",
    )?;
    let rows = statement.query_map(params![picture_id.to_string()], |row| {
        row.get::<_, String>(0)
    })?;
    for row in rows {
        ids.insert(parse_id(row?)?);
    }
    Ok(ids)
}

pub fn attention(conn: &Connection) -> Result<Attention> {
    let (unknown, suggested) = conn.query_row(
        "SELECT COALESCE(SUM(status = 'unknown'), 0), COALESCE(SUM(status = 'suggested'), 0) FROM face",
        [],
        |row| Ok((row.get::<_, i64>(0)? as u32, row.get::<_, i64>(1)? as u32)),
    )?;
    let groups = unknown_groups(conn)?;
    let grouped = groups.iter().map(|group| group.len() as u32).sum::<u32>();
    Ok(Attention {
        unknown,
        suggested,
        clusters: u32::try_from(groups.len()).unwrap_or(u32::MAX),
        alone: unknown.saturating_sub(grouped),
    })
}

/// Unnamed faces that are not part of a group of similar faces.
pub fn alone_faces(conn: &Connection) -> Result<Vec<FaceView>> {
    let mut in_group = std::collections::HashSet::new();
    for group in unknown_groups(conn)? {
        for face in group {
            in_group.insert(face.id);
        }
    }
    let mut statement =
        conn.prepare("SELECT id FROM face WHERE status = 'unknown' ORDER BY created_at, id")?;
    let ids = statement.query_map([], |row| uuid_cell(row, 0))?;
    let mut faces = Vec::new();
    for id in ids {
        let id = id?;
        if in_group.contains(&id) {
            continue;
        }
        faces.push(face_view(conn, id)?);
    }
    tracing::debug!(count = faces.len(), "single unnamed faces");
    Ok(faces)
}

pub(crate) struct StoredFace<'a> {
    pub id: Uuid,
    pub picture_id: Uuid,
    pub version_id: Uuid,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub score: Option<f32>,
    pub embedding: Option<&'a [f32]>,
    pub source: &'a str,
}

/// Inserts a detected or drawn face and fills in a suggestion when someone matches.
pub(crate) fn store_detected(conn: &Connection, face: StoredFace<'_>) -> Result<()> {
    let threshold = settings::face_match_threshold(conn)?;
    let known = confirmed_embeddings(conn)?;
    let available = known_excluding_picture(conn, &known, face.picture_id)?;
    let rejected = rejection_embeddings(conn)?;
    let ranked = face
        .embedding
        .map(|embedding| group::rank(embedding, &available, &rejected, CANDIDATES))
        .unwrap_or_default();
    let suggested = ranked
        .first()
        .filter(|item| item.score >= threshold)
        .cloned();
    let (person_id, status, confidence) = match &suggested {
        Some(item) => (Some(item.person_id), "suggested", Some(item.score)),
        None => (None, "unknown", ranked.first().map(|item| item.score)),
    };
    conn.execute(
        "INSERT INTO face (id, picture_id, version_id, x, y, width, height, score, embedding,
                           person_id, status, confidence, source, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
        params![
            face.id.to_string(),
            face.picture_id.to_string(),
            face.version_id.to_string(),
            face.x,
            face.y,
            face.width,
            face.height,
            face.score,
            face.embedding.map(pack_embedding),
            person_id.map(|id| id.to_string()),
            status,
            confidence,
            face.source,
            now_unix(),
        ],
    )?;
    for item in &ranked {
        upsert_candidate(conn, face.id, item.person_id, item.score)?;
    }
    Ok(())
}

fn upsert_candidate(conn: &Connection, face_id: Uuid, person_id: Uuid, score: f32) -> Result<()> {
    conn.execute(
        "INSERT INTO face_candidate (face_id, person_id, score) VALUES (?1, ?2, ?3)
         ON CONFLICT(face_id, person_id) DO UPDATE SET score = excluded.score",
        params![face_id.to_string(), person_id.to_string(), score],
    )?;
    Ok(())
}

pub(crate) fn store_confirmed_file_face(
    conn: &Connection,
    face: StoredFace<'_>,
    person_id: Uuid,
) -> Result<()> {
    conn.execute(
        "INSERT INTO face (id, picture_id, version_id, x, y, width, height, score, embedding,
                           person_id, status, confidence, source, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'confirmed', NULL, ?11, ?12)",
        params![
            face.id.to_string(),
            face.picture_id.to_string(),
            face.version_id.to_string(),
            face.x,
            face.y,
            face.width,
            face.height,
            face.score,
            face.embedding.map(pack_embedding),
            person_id.to_string(),
            face.source,
            now_unix(),
        ],
    )?;
    Ok(())
}

pub struct PendingVersion {
    pub id: Uuid,
    pub picture_id: Uuid,
    pub path: String,
    pub format: String,
    pub orientation: Option<u8>,
}

pub fn pending_versions(conn: &Connection) -> Result<Vec<PendingVersion>> {
    let mut statement = conn.prepare(
        "SELECT id, picture_id, path, format, orientation FROM version
         WHERE kind = 'original' AND faces_scanned = 0 AND format != 'heic'
           AND picture_id IN (SELECT id FROM picture WHERE kind != 'video')",
    )?;
    let rows = statement.query_map([], |row| {
        Ok(PendingVersion {
            id: uuid_cell(row, 0)?,
            picture_id: uuid_cell(row, 1)?,
            path: row.get(2)?,
            format: row.get(3)?,
            orientation: row
                .get::<_, Option<i64>>(4)?
                .and_then(|value| u8::try_from(value).ok()),
        })
    })?;
    rows.collect::<std::result::Result<Vec<_>, _>>()?
        .into_iter()
        .map(Ok)
        .collect()
}

pub(crate) fn mark_scanned(conn: &Connection, version_id: Uuid) -> Result<()> {
    conn.execute(
        "UPDATE version SET faces_scanned = 1 WHERE id = ?1",
        params![version_id.to_string()],
    )?;
    Ok(())
}

pub(crate) fn person_for_region(conn: &Connection, region: &FaceRegion) -> Result<Uuid> {
    if let Some(id) = region.person_id
        && person_exists(conn, id)?
    {
        return Ok(id);
    }
    if let Some(name) = region.name.as_deref().and_then(clean_name) {
        if let Some(existing) = conn
            .query_row(
                "SELECT id FROM person WHERE display_name = ?1 COLLATE NOCASE LIMIT 1",
                params![name],
                |row| row.get::<_, String>(0),
            )
            .optional()?
        {
            return parse_id(existing);
        }
        // A person id from another library is reused when it is free, so shared files match.
        let id = region.person_id.unwrap_or_else(Uuid::new_v4);
        save_person_row(conn, id, &name)?;
        return Ok(id);
    }
    let id = region.person_id.unwrap_or_else(Uuid::new_v4);
    save_person_row(conn, id, "Unknown")?;
    Ok(id)
}

fn save_person_row(conn: &Connection, id: Uuid, name: &str) -> Result<()> {
    let name = clean_name(name).unwrap_or_else(|| "Unknown".into());
    conn.execute(
        "INSERT INTO person (id, display_name, nicknames, created_at) VALUES (?1, ?2, '[]', ?3)
         ON CONFLICT(id) DO NOTHING",
        params![id.to_string(), name, now_unix()],
    )?;
    Ok(())
}

pub fn write_picture_people(root: &Path, conn: &Connection, picture_id: Uuid) -> Result<()> {
    let Some(mode) = settings::metadata_writing(conn)?.write_mode() else {
        return Ok(());
    };
    let versions = catalog::versions(conn, picture_id)?;
    let faces = faces_for_picture(conn, picture_id)?;
    let mut names = Vec::new();
    for face in faces.iter().filter(|face| face.status == "confirmed") {
        if let Some(name) = face.person_name.clone()
            && !names
                .iter()
                .any(|existing: &String| existing.eq_ignore_ascii_case(&name))
        {
            names.push(name);
        }
    }
    for version in &versions {
        write_version_people(root, conn, version, &faces, &names, mode)?;
    }
    Ok(())
}

fn write_version_people(
    root: &Path,
    conn: &Connection,
    version: &VersionInfo,
    faces: &[FaceView],
    names: &[String],
    mode: metadata::WriteMode,
) -> Result<()> {
    let path = library_path(root, &version.path);
    let bytes = std::fs::read(&path).map_err(|e| CoreError::io(&path, e))?;
    let current = WritableMetadata::from_metadata(&metadata::read(&bytes));
    let mut metadata = current.clone();
    metadata.faces = Some(
        faces
            .iter()
            .filter(|face| face.version_id == version.id && face.status == "confirmed")
            .map(|face| FaceRegion {
                name: face.person_name.clone(),
                person_id: face.person_id,
                x: face.x,
                y: face.y,
                width: face.width,
                height: face.height,
            })
            .collect(),
    );
    metadata.person_names = Some(names.to_vec());
    if metadata.normalized().matches(&current.normalized()) {
        tracing::debug!(path = %path.display(), "people tags already match file");
        return Ok(());
    }
    let written = metadata::write(&path, &metadata, mode)?;
    catalog::update_version_file(
        conn,
        version.id,
        &written.file_hash,
        None,
        written.file_size,
        metadata::file_stamp(&path),
    )?;
    Ok(())
}

/// Profile face of each person, with the crop placed on the thumbnail that shows it.
pub fn profile_avatars(conn: &Connection) -> Result<Vec<(Uuid, Option<FaceBox>)>> {
    let mut statement = conn.prepare("SELECT id, profile_face_id FROM person")?;
    let rows = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, Option<String>>(1)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut avatars = Vec::new();
    for (id, face) in rows {
        let person_id = parse_id(id)?;
        let face_id = optional_id(face)?;
        avatars.push((person_id, avatar_box(conn, person_id, face_id)?));
    }
    Ok(avatars)
}

fn avatar_box(
    conn: &Connection,
    person_id: Uuid,
    profile_face: Option<Uuid>,
) -> Result<Option<FaceBox>> {
    if let Some(face_id) = profile_face
        && let Some(face) = box_of(conn, face_id)?
    {
        return Ok(Some(face));
    }
    let face = conn
        .query_row(
            "SELECT id, picture_id, version_id, x, y, width, height FROM face
             WHERE person_id = ?1 AND status = 'confirmed' LIMIT 1",
            params![person_id.to_string()],
            face_box_row,
        )
        .optional()
        .map_err(CoreError::from)?;
    match face {
        Some(mut face) => {
            apply_box_crop(conn, &mut face)?;
            Ok(Some(face))
        }
        None => Ok(None),
    }
}

fn box_of(conn: &Connection, face_id: Uuid) -> Result<Option<FaceBox>> {
    let face = conn
        .query_row(
            "SELECT id, picture_id, version_id, x, y, width, height FROM face WHERE id = ?1",
            params![face_id.to_string()],
            face_box_row,
        )
        .optional()
        .map_err(CoreError::from)?;
    match face {
        Some(mut face) => {
            apply_box_crop(conn, &mut face)?;
            Ok(Some(face))
        }
        None => Ok(None),
    }
}

fn face_view(conn: &Connection, id: Uuid) -> Result<FaceView> {
    let mut face = conn
        .query_row(
            "SELECT f.id, f.picture_id, f.version_id, f.x, f.y, f.width, f.height, f.status,
                    f.person_id, p.display_name, f.confidence
             FROM face f LEFT JOIN person p ON p.id = f.person_id WHERE f.id = ?1",
            params![id.to_string()],
            face_view_row,
        )
        .optional()?
        .ok_or(CoreError::FaceNotFound(id))?;
    if face.status == "suggested"
        && let Some(person_id) = face.person_id
    {
        let taken = confirmed_person_ids_on_picture(conn, face.picture_id)?;
        if taken.contains(&person_id) {
            face.person_id = None;
            face.person_name = None;
            face.confidence = None;
            face.status = "unknown".into();
        }
    }
    face.candidates = candidates(conn, id)?;
    apply_view_crop(conn, &mut face)?;
    attach_picture_person(conn, &mut face)?;
    Ok(face)
}

fn face_box_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<FaceBox> {
    let picture_id = uuid_cell(row, 1)?;
    let x = row.get(3)?;
    let y = row.get(4)?;
    let width = row.get(5)?;
    let height = row.get(6)?;
    Ok(FaceBox {
        id: uuid_cell(row, 0)?,
        picture_id,
        version_id: uuid_cell(row, 2)?,
        x,
        y,
        width,
        height,
        crop_thumb_id: picture_id,
        crop_x: x,
        crop_y: y,
        crop_width: width,
        crop_height: height,
    })
}

pub(crate) fn apply_crop(conn: &Connection, face: &mut FaceBox) -> Result<()> {
    apply_box_crop(conn, face)
}

fn apply_box_crop(conn: &Connection, face: &mut FaceBox) -> Result<()> {
    let crop = faces::crop_box(
        conn,
        face.picture_id,
        face.version_id,
        [face.x, face.y, face.width, face.height],
    )?;
    face.crop_thumb_id = crop.thumb_id;
    face.crop_x = crop.x;
    face.crop_y = crop.y;
    face.crop_width = crop.width;
    face.crop_height = crop.height;
    Ok(())
}

fn apply_view_crop(conn: &Connection, face: &mut FaceView) -> Result<()> {
    let crop = faces::crop_box(
        conn,
        face.picture_id,
        face.version_id,
        [face.x, face.y, face.width, face.height],
    )?;
    face.crop_thumb_id = crop.thumb_id;
    face.crop_x = crop.x;
    face.crop_y = crop.y;
    face.crop_width = crop.width;
    face.crop_height = crop.height;
    Ok(())
}

fn face_view_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<FaceView> {
    Ok(FaceView {
        id: parse_id(row.get(0)?)
            .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?,
        picture_id: parse_id(row.get(1)?)
            .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?,
        version_id: parse_id(row.get(2)?)
            .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?,
        x: row.get(3)?,
        y: row.get(4)?,
        width: row.get(5)?,
        height: row.get(6)?,
        crop_thumb_id: parse_id(row.get(1)?)
            .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?,
        crop_x: row.get(3)?,
        crop_y: row.get(4)?,
        crop_width: row.get(5)?,
        crop_height: row.get(6)?,
        status: row.get(7)?,
        person_id: optional_id(row.get(8)?)
            .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?,
        person_name: row.get(9)?,
        given_name: None,
        family_name: None,
        nickname: None,
        picture_age: None,
        confidence: row.get(10)?,
        candidates: Vec::new(),
    })
}

fn attach_picture_person(conn: &Connection, face: &mut FaceView) -> Result<()> {
    let Some(person_id) = face.person_id else {
        return Ok(());
    };
    let row = conn
        .query_row(
            "SELECT given_name, family_name, nicknames, birth_precision, birth_year, birth_month, birth_day
             FROM person WHERE id = ?1",
            params![person_id.to_string()],
            |row| {
                Ok((
                    row.get::<_, Option<String>>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, String>(2)?,
                    date_from(row.get(3)?, row.get(4)?, row.get(5)?, row.get(6)?)?,
                ))
            },
        )
        .optional()?;
    let Some((given, family, nicknames, birth)) = row else {
        return Ok(());
    };
    face.given_name = given;
    face.family_name = family;
    face.nickname = parse_nicknames(&nicknames)
        .into_iter()
        .map(|name| name.trim().to_string())
        .find(|name| !name.is_empty());
    let picture_date = conn
        .query_row(
            "SELECT date_precision, date_year, date_month, date_day FROM picture WHERE id = ?1",
            params![face.picture_id.to_string()],
            |row| date_from(row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?),
        )
        .optional()?
        .flatten();
    face.picture_age = match (birth, picture_date) {
        (Some(birth), Some(at)) => crate::dates::picture_age(
            birth,
            at,
            settings::face_age_years_only_after(conn)?,
            settings::face_age_months_after(conn)?,
        ),
        _ => None,
    };
    Ok(())
}

fn candidates(conn: &Connection, face_id: Uuid) -> Result<Vec<FaceCandidate>> {
    let picture_id = picture_of_face(conn, face_id)?;
    let taken = confirmed_person_ids_on_picture(conn, picture_id)?;
    let mut statement = conn.prepare(
        "SELECT c.person_id, p.display_name, c.score
         FROM face_candidate c JOIN person p ON p.id = c.person_id
         WHERE c.face_id = ?1 ORDER BY c.score DESC",
    )?;
    let rows = statement.query_map(params![face_id.to_string()], |row| {
        Ok(FaceCandidate {
            person_id: parse_id(row.get(0)?)
                .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?,
            name: row.get(1)?,
            score: row.get(2)?,
        })
    })?;
    let mut list = Vec::new();
    for row in rows {
        let candidate = row?;
        if !taken.contains(&candidate.person_id) {
            list.push(candidate);
        }
    }
    Ok(list)
}

/// People already confirmed on this picture must not be suggested for another face here.
fn confirmed_person_ids_on_picture(
    conn: &Connection,
    picture_id: Uuid,
) -> Result<std::collections::HashSet<Uuid>> {
    let mut statement = conn.prepare(
        "SELECT DISTINCT person_id FROM face
         WHERE picture_id = ?1 AND status = 'confirmed' AND person_id IS NOT NULL",
    )?;
    let rows = statement.query_map(params![picture_id.to_string()], |row| {
        let id: String = row.get(0)?;
        Ok(id)
    })?;
    let mut ids = std::collections::HashSet::new();
    for row in rows {
        ids.insert(parse_id(row?)?);
    }
    Ok(ids)
}

fn known_excluding_picture(
    conn: &Connection,
    known: &[(Uuid, Vec<f32>)],
    picture_id: Uuid,
) -> Result<Vec<(Uuid, Vec<f32>)>> {
    let taken = confirmed_person_ids_on_picture(conn, picture_id)?;
    Ok(known
        .iter()
        .filter(|(person, _)| !taken.contains(person))
        .cloned()
        .collect())
}

/// After confirming someone on a picture, drop that person from other faces' suggestions there.
fn clear_person_suggestions_on_picture(
    conn: &Connection,
    picture_id: Uuid,
    person_id: Uuid,
    keep_faces: &[Uuid],
) -> Result<()> {
    let mut statement = conn.prepare(
        "SELECT id FROM face
         WHERE picture_id = ?1 AND status = 'suggested' AND person_id = ?2",
    )?;
    let suggested = statement
        .query_map(
            params![picture_id.to_string(), person_id.to_string()],
            |row| uuid_cell(row, 0),
        )?
        .collect::<std::result::Result<Vec<_>, _>>()?;
    for face_id in suggested {
        if keep_faces.contains(&face_id) {
            continue;
        }
        conn.execute(
            "UPDATE face SET person_id = NULL, status = 'unknown', confidence = NULL WHERE id = ?1",
            params![face_id.to_string()],
        )?;
    }
    let mut others = conn.prepare("SELECT id FROM face WHERE picture_id = ?1")?;
    let faces = others
        .query_map(params![picture_id.to_string()], |row| uuid_cell(row, 0))?
        .collect::<std::result::Result<Vec<_>, _>>()?;
    for face_id in faces {
        if keep_faces.contains(&face_id) {
            continue;
        }
        conn.execute(
            "DELETE FROM face_candidate WHERE face_id = ?1 AND person_id = ?2",
            params![face_id.to_string(), person_id.to_string()],
        )?;
    }
    Ok(())
}

pub(crate) fn confirmed_embeddings_for_picture(
    conn: &Connection,
    picture_id: Uuid,
) -> Result<Vec<(Uuid, Vec<f32>)>> {
    embeddings_for(
        conn,
        "SELECT person_id, embedding FROM face
         WHERE picture_id = ?1 AND status = 'confirmed' AND person_id IS NOT NULL AND embedding IS NOT NULL",
        picture_id,
    )
}

pub(crate) fn open_embeddings_for_picture(
    conn: &Connection,
    picture_id: Uuid,
) -> Result<Vec<(Uuid, Vec<f32>)>> {
    embeddings_for(
        conn,
        "SELECT id, embedding FROM face
         WHERE picture_id = ?1 AND status != 'confirmed' AND embedding IS NOT NULL",
        picture_id,
    )
}

fn confirmed_embeddings(conn: &Connection) -> Result<Vec<(Uuid, Vec<f32>)>> {
    embeddings(
        conn,
        "SELECT person_id, embedding FROM face WHERE status = 'confirmed' AND person_id IS NOT NULL AND embedding IS NOT NULL",
    )
}

fn rejection_embeddings(conn: &Connection) -> Result<Vec<(Uuid, Vec<f32>)>> {
    embeddings(
        conn,
        "SELECT person_id, embedding FROM suggestion_rejection",
    )
}

fn unknown_embeddings(conn: &Connection) -> Result<Vec<(Uuid, Vec<f32>)>> {
    unknown_embeddings_among(conn, None)
}

fn unknown_embeddings_among(
    conn: &Connection,
    picture_ids: Option<&HashSet<Uuid>>,
) -> Result<Vec<(Uuid, Vec<f32>)>> {
    let mut statement = conn.prepare(
        "SELECT id, picture_id, embedding FROM face WHERE status = 'unknown' AND embedding IS NOT NULL",
    )?;
    let rows = statement.query_map([], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, Vec<u8>>(2)?,
        ))
    })?;
    let mut faces = Vec::new();
    for row in rows {
        let (id, picture, bytes) = row?;
        let picture_id = parse_id(picture)?;
        if picture_ids.is_some_and(|ids| !ids.contains(&picture_id)) {
            continue;
        }
        if let Some(embedding) = unpack_embedding(&bytes) {
            faces.push((parse_id(id)?, embedding));
        }
    }
    Ok(faces)
}

fn unknown_faces_among(conn: &Connection, picture_ids: &HashSet<Uuid>) -> Result<Vec<FaceView>> {
    let mut statement = conn.prepare("SELECT id, picture_id FROM face WHERE status = 'unknown'")?;
    let rows = statement.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })?;
    let mut faces = Vec::new();
    for row in rows {
        let (id, picture) = row?;
        if !picture_ids.contains(&parse_id(picture)?) {
            continue;
        }
        faces.push(face_view(conn, parse_id(id)?)?);
    }
    Ok(faces)
}

fn unknown_faces_for_match(
    conn: &Connection,
    picture_ids: Option<&std::collections::HashSet<Uuid>>,
) -> Result<Vec<(Uuid, Uuid, Vec<f32>)>> {
    let mut statement = conn.prepare(
        "SELECT id, picture_id, embedding FROM face
         WHERE status = 'unknown' AND embedding IS NOT NULL",
    )?;
    let rows = statement.query_map([], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, Vec<u8>>(2)?,
        ))
    })?;
    let mut faces = Vec::new();
    for row in rows {
        let (id, picture, bytes) = row?;
        let picture_id = parse_id(picture)?;
        if picture_ids.is_some_and(|ids| !ids.contains(&picture_id)) {
            continue;
        }
        if let Some(embedding) = unpack_embedding(&bytes) {
            faces.push((parse_id(id)?, picture_id, embedding));
        }
    }
    Ok(faces)
}

fn embeddings_for(conn: &Connection, sql: &str, picture_id: Uuid) -> Result<Vec<(Uuid, Vec<f32>)>> {
    let mut statement = conn.prepare(sql)?;
    let rows = statement.query_map(params![picture_id.to_string()], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, Vec<u8>>(1)?))
    })?;
    let mut pairs = Vec::new();
    for row in rows {
        let (id, bytes) = row?;
        if let Some(embedding) = unpack_embedding(&bytes) {
            pairs.push((parse_id(id)?, embedding));
        }
    }
    Ok(pairs)
}

fn embeddings(conn: &Connection, sql: &str) -> Result<Vec<(Uuid, Vec<f32>)>> {
    let mut statement = conn.prepare(sql)?;
    let rows = statement.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, Vec<u8>>(1)?))
    })?;
    let mut pairs = Vec::new();
    for row in rows {
        let (id, bytes) = row?;
        if let Some(embedding) = unpack_embedding(&bytes) {
            pairs.push((parse_id(id)?, embedding));
        }
    }
    Ok(pairs)
}

fn pictures_of(conn: &Connection, person_id: Uuid) -> Result<Vec<Uuid>> {
    let mut statement =
        conn.prepare("SELECT DISTINCT picture_id FROM face WHERE person_id = ?1")?;
    let rows = statement.query_map(params![person_id.to_string()], |row| uuid_cell(row, 0))?;
    rows.collect::<std::result::Result<Vec<_>, _>>()
        .map_err(CoreError::from)
}

fn picture_of_face(conn: &Connection, face_id: Uuid) -> Result<Uuid> {
    conn.query_row(
        "SELECT picture_id FROM face WHERE id = ?1",
        params![face_id.to_string()],
        |row| uuid_cell(row, 0),
    )
    .optional()?
    .ok_or(CoreError::FaceNotFound(face_id))
}

fn version_location(
    conn: &Connection,
    version_id: Uuid,
) -> Result<(Uuid, String, String, Option<u8>)> {
    conn.query_row(
        "SELECT picture_id, path, format, orientation FROM version WHERE id = ?1",
        params![version_id.to_string()],
        |row| {
            Ok((
                uuid_cell(row, 0)?,
                row.get(1)?,
                row.get(2)?,
                row.get::<_, Option<i64>>(3)?
                    .and_then(|value| u8::try_from(value).ok()),
            ))
        },
    )
    .optional()?
    .ok_or(CoreError::VersionNotFound(version_id))
}

fn parse_nicknames(text: &str) -> Vec<String> {
    serde_json::from_str(text).unwrap_or_default()
}

fn load_summary(conn: &Connection, id: Uuid) -> Result<Option<PersonSummary>> {
    let row = conn
        .query_row(
            "SELECT display_name, given_name, family_name, nicknames, profile_face_id,
                    (SELECT COUNT(DISTINCT picture_id) FROM face
                      WHERE person_id = person.id AND status = 'confirmed'),
                    gender, death_year, death_place
             FROM person WHERE id = ?1",
            params![id.to_string()],
            |row| {
                let nicknames: String = row.get(3)?;
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, Option<String>>(2)?,
                    parse_nicknames(&nicknames),
                    optional_uuid_cell(row, 4)?,
                    row.get::<_, i64>(5)? as u32,
                    row.get::<_, Option<String>>(6)?,
                    row.get::<_, Option<i64>>(7)?,
                    row.get::<_, Option<String>>(8)?,
                ))
            },
        )
        .optional()?;
    let Some((
        display_name,
        given_name,
        family_name,
        nicknames,
        profile_face_id,
        picture_count,
        gender,
        death_year,
        death_place,
    )) = row
    else {
        return Ok(None);
    };
    Ok(Some(PersonSummary {
        id,
        display_name,
        given_name,
        family_name,
        nicknames,
        picture_count,
        avatar: avatar_box(conn, id, profile_face_id)?,
        gender,
        deceased: is_deceased(death_year, death_place.as_deref()),
    }))
}

fn is_deceased(death_year: Option<i64>, death_place: Option<&str>) -> bool {
    death_year.is_some() || death_place.is_some_and(|place| !place.trim().is_empty())
}

fn person_exists(conn: &Connection, id: Uuid) -> Result<bool> {
    Ok(conn
        .query_row(
            "SELECT 1 FROM person WHERE id = ?1",
            params![id.to_string()],
            |_| Ok(()),
        )
        .optional()?
        .is_some())
}

fn person_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Person> {
    let nicknames: String = row.get(5)?;
    Ok(Person {
        id: parse_id(row.get(0)?).map_err(sql_error)?,
        display_name: row.get(1)?,
        given_name: row.get(2)?,
        family_name: row.get(3)?,
        maiden_name: row.get(4)?,
        nicknames: parse_nicknames(&nicknames),
        gender: row.get(6)?,
        birth: date_from(row.get(7)?, row.get(8)?, row.get(9)?, row.get(10)?)?,
        birth_place: row.get(11)?,
        death: date_from(row.get(12)?, row.get(13)?, row.get(14)?, row.get(15)?)?,
        death_place: row.get(16)?,
        notes: row.get(17)?,
        profile_face_id: optional_id(row.get(18)?).map_err(sql_error)?,
    })
}

fn date_from(
    precision: Option<String>,
    year: Option<i32>,
    month: Option<u8>,
    day: Option<u8>,
) -> rusqlite::Result<Option<PartialDate>> {
    match (precision.as_deref(), year) {
        (Some(precision), Some(year)) => Ok(PartialDate::from_parts(precision, year, month, day)),
        _ => Ok(None),
    }
}

fn uuid_cell(row: &rusqlite::Row<'_>, index: usize) -> rusqlite::Result<Uuid> {
    let text: String = row.get(index)?;
    Uuid::parse_str(&text).map_err(|error| rusqlite::Error::ToSqlConversionFailure(Box::new(error)))
}

fn optional_uuid_cell(row: &rusqlite::Row<'_>, index: usize) -> rusqlite::Result<Option<Uuid>> {
    let text: Option<String> = row.get(index)?;
    text.map(|text| {
        Uuid::parse_str(&text)
            .map_err(|error| rusqlite::Error::ToSqlConversionFailure(Box::new(error)))
    })
    .transpose()
}

fn sql_error(error: CoreError) -> rusqlite::Error {
    rusqlite::Error::ToSqlConversionFailure(Box::new(error))
}

fn parse_id(text: String) -> Result<Uuid> {
    Uuid::parse_str(&text).map_err(|_| CoreError::FaceModel(format!("invalid id {text}")))
}

fn optional_id(text: Option<String>) -> Result<Option<Uuid>> {
    text.map(parse_id).transpose()
}

fn pack_embedding(values: &[f32]) -> Vec<u8> {
    values
        .iter()
        .flat_map(|value| value.to_le_bytes())
        .collect()
}

fn unpack_embedding(bytes: &[u8]) -> Option<Vec<f32>> {
    if bytes.len() != 128 * 4 {
        return None;
    }
    Some(
        bytes
            .as_chunks::<4>()
            .0
            .iter()
            .map(|chunk| f32::from_le_bytes(*chunk))
            .collect(),
    )
}

fn full_name(given: Option<&str>, family: Option<&str>) -> Option<String> {
    let parts: Vec<String> = [given, family]
        .into_iter()
        .flatten()
        .filter_map(clean_name)
        .collect();
    if parts.is_empty() {
        None
    } else {
        Some(parts.join(" "))
    }
}

fn clean_name(text: &str) -> Option<String> {
    let trimmed = text.trim();
    (!trimmed.is_empty() && trimmed.chars().count() <= MAX_NAME_LEN).then(|| trimmed.to_owned())
}

fn clean_optional(text: Option<&str>) -> Option<String> {
    text.and_then(clean_name)
}

fn clean_list(values: &[String]) -> Vec<String> {
    let mut cleaned = Vec::new();
    for value in values.iter().filter_map(|value| clean_name(value)) {
        if !cleaned
            .iter()
            .any(|existing: &String| existing.eq_ignore_ascii_case(&value))
        {
            cleaned.push(value);
        }
    }
    cleaned
}

fn clean_gender(text: Option<&str>) -> Option<&'static str> {
    match text.map(str::trim) {
        Some("female") => Some("female"),
        Some("male") => Some("male"),
        Some("other") => Some("other"),
        _ => None,
    }
}

pub(crate) fn library_path(root: &Path, relative: &str) -> PathBuf {
    relative
        .split('/')
        .fold(root.to_path_buf(), |path, part| path.join(part))
}

fn parse_format(text: &str) -> Option<Format> {
    Some(match text {
        "jpeg" => Format::Jpeg,
        "png" => Format::Png,
        "tiff" => Format::Tiff,
        "webp" => Format::Webp,
        "heic" => Format::Heic,
        _ => return None,
    })
}

pub(crate) fn oriented_image(
    bytes: &[u8],
    format: Format,
    orientation: Option<u8>,
) -> Result<image::DynamicImage> {
    let mut image =
        thumbnails::decode(format, bytes).map_err(|e| CoreError::FaceModel(e.to_string()))?;
    if let Some(orientation) = orientation.and_then(Orientation::from_exif) {
        image.apply_orientation(orientation);
    }
    Ok(image)
}

#[cfg(test)]
mod tests {
    use rusqlite::{Connection, params};
    use uuid::Uuid;

    use super::*;
    use crate::db::open_in_memory;

    fn id(n: u128) -> Uuid {
        Uuid::from_u128(n)
    }

    fn insert_person(conn: &Connection, person: Uuid, name: &str) {
        conn.execute(
            "INSERT INTO person (id, display_name, given_name, family_name, nicknames, created_at)
             VALUES (?1, ?2, ?2, NULL, '[]', 0)",
            params![person.to_string(), name],
        )
        .unwrap();
    }

    fn insert_face(conn: &Connection, face: Uuid, picture: Uuid, person: Uuid, status: &str) {
        let version = Uuid::new_v4();
        conn.execute(
            "INSERT INTO version (id, picture_id, path, kind, is_primary, format, image_hash,
             file_hash, file_size, created_at) VALUES (?1, ?2, ?3, 'original', 1, 'jpeg', 'h', 'f', 1, 0)",
            params![version.to_string(), picture.to_string(), version.to_string()],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO face (id, picture_id, version_id, x, y, width, height, person_id, status,
             source, created_at) VALUES (?1, ?2, ?3, 0.1, 0.1, 0.2, 0.2, ?4, ?5, 'detected', 0)",
            params![
                face.to_string(),
                picture.to_string(),
                version.to_string(),
                person.to_string(),
                status
            ],
        )
        .unwrap();
    }

    #[test]
    fn shared_pictures_are_counted_and_a_profile_face_is_kept() {
        let conn = open_in_memory().unwrap();
        let event = id(1);
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES (?1, 'day', 0)",
            params![event.to_string()],
        )
        .unwrap();
        let pictures = [id(10), id(11), id(12)];
        for picture in pictures {
            conn.execute(
                "INSERT INTO picture (id, event_id, imported_at) VALUES (?1, ?2, 0)",
                params![picture.to_string(), event.to_string()],
            )
            .unwrap();
        }
        let alice = id(2);
        let bob = id(3);
        let cara = id(4);
        insert_person(&conn, alice, "Alice");
        insert_person(&conn, bob, "Bob");
        insert_person(&conn, cara, "Cara");
        insert_face(&conn, id(20), pictures[0], alice, "confirmed");
        insert_face(&conn, id(21), pictures[0], bob, "confirmed");
        insert_face(&conn, id(22), pictures[1], alice, "confirmed");
        insert_face(&conn, id(23), pictures[1], bob, "confirmed");
        insert_face(&conn, id(24), pictures[2], alice, "confirmed");
        insert_face(&conn, id(25), pictures[2], cara, "suggested");

        let with_alice = people_together(&conn, alice).unwrap();
        assert_eq!(with_alice.len(), 1);
        assert_eq!(with_alice[0].person.id, bob);
        assert_eq!(with_alice[0].together, 2);

        ensure_profile_face(&conn, alice, id(20)).unwrap();
        ensure_profile_face(&conn, alice, id(22)).unwrap();
        let summary = load_summary(&conn, alice).unwrap().unwrap();
        assert_eq!(summary.avatar.unwrap().id, id(20));

        let untagged = untagged_faces(&conn, Some(event), None).unwrap();
        assert_eq!(untagged.len(), 1);
        assert_eq!(untagged[0].status, "suggested");
        assert!(untagged_faces(&conn, None, None).unwrap().is_empty());
        let grouped = collection_faces(&conn, Some(event), None).unwrap();
        assert_eq!(grouped.suggested.len(), 1);
        assert!(grouped.untagged.is_empty());
    }

    #[test]
    fn collection_picture_ids_follow_the_album_or_the_event() {
        let conn = open_in_memory().unwrap();
        let event = id(1);
        let other = id(2);
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES (?1, 'day', 0)",
            params![event.to_string()],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES (?1, 'other', 0)",
            params![other.to_string()],
        )
        .unwrap();
        let home = id(10);
        let linked = id(11);
        let outside = id(12);
        for (picture, event_id) in [(home, event), (linked, other), (outside, other)] {
            conn.execute(
                "INSERT INTO picture (id, event_id, imported_at) VALUES (?1, ?2, 0)",
                params![picture.to_string(), event_id.to_string()],
            )
            .unwrap();
        }
        let album = id(3);
        conn.execute(
            "INSERT INTO album (id, name, created_at) VALUES (?1, 'Trip', 0)",
            params![album.to_string()],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO album_picture (album_id, picture_id) VALUES (?1, ?2)",
            params![album.to_string(), home.to_string()],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO album_event (album_id, event_id) VALUES (?1, ?2)",
            params![album.to_string(), other.to_string()],
        )
        .unwrap();

        let album_ids = collection_picture_ids(&conn, None, Some(album)).unwrap();
        assert_eq!(album_ids, vec![home, linked, outside]);
        let event_ids = collection_picture_ids(&conn, Some(event), None).unwrap();
        assert_eq!(event_ids, vec![home]);
    }

    #[test]
    fn single_unnamed_faces_are_counted_apart_from_groups() {
        let conn = open_in_memory().unwrap();
        let event = id(1);
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES (?1, 'day', 0)",
            params![event.to_string()],
        )
        .unwrap();
        let picture = id(10);
        conn.execute(
            "INSERT INTO picture (id, event_id, imported_at) VALUES (?1, ?2, 0)",
            params![picture.to_string(), event.to_string()],
        )
        .unwrap();
        let person = id(2);
        insert_person(&conn, person, "Ada");
        insert_face(&conn, id(20), picture, person, "unknown");
        insert_face(&conn, id(21), picture, person, "unknown");
        insert_face(&conn, id(22), picture, person, "suggested");

        let attention = attention(&conn).unwrap();
        assert_eq!(attention.unknown, 2);
        assert_eq!(attention.suggested, 1);
        assert_eq!(attention.clusters, 0);
        assert_eq!(attention.alone, 2);
        assert_eq!(alone_faces(&conn).unwrap().len(), 2);
    }

    #[test]
    fn the_stored_name_is_the_given_and_family_names() {
        assert_eq!(
            full_name(Some("Anthony"), Some("Vallad")).as_deref(),
            Some("Anthony Vallad")
        );
        assert_eq!(
            full_name(Some(" Anthony "), None).as_deref(),
            Some("Anthony")
        );
        assert_eq!(full_name(Some("  "), Some("")), None);

        let mut conn = open_in_memory().unwrap();
        let saved = save_person(
            std::path::Path::new("."),
            &mut conn,
            None,
            PersonDraft {
                display_name: "ignored".into(),
                given_name: Some("Anthony".into()),
                family_name: Some("Vallad".into()),
                maiden_name: None,
                nicknames: Vec::new(),
                gender: None,
                birth: None,
                birth_place: None,
                death: None,
                death_place: None,
                notes: None,
            },
        )
        .unwrap();
        assert_eq!(saved.display_name, "Anthony Vallad");

        let kept = save_person(
            std::path::Path::new("."),
            &mut conn,
            None,
            PersonDraft {
                display_name: "Grandma".into(),
                given_name: None,
                family_name: None,
                maiden_name: None,
                nicknames: Vec::new(),
                gender: None,
                birth: None,
                birth_place: None,
                death: None,
                death_place: None,
                notes: None,
            },
        )
        .unwrap();
        assert_eq!(kept.display_name, "Grandma");
    }

    #[test]
    fn saving_a_person_rewrites_files_only_when_the_name_changes() {
        use image::{Rgb, RgbImage};

        use crate::fingerprint;
        use crate::layout;
        use crate::settings::{MetadataWriting, set_metadata_writing};

        let dir = tempfile::tempdir().unwrap();
        let library = dir.path().join("library");
        std::fs::create_dir_all(&library).unwrap();
        let relative = "day/photo.jpg";
        let path = layout::library_path(&library, relative);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        RgbImage::from_pixel(16, 8, Rgb([40, 0, 0]))
            .save(&path)
            .unwrap();

        let mut conn = open_in_memory().unwrap();
        set_metadata_writing(&conn, MetadataWriting::InFile).unwrap();
        let event = id(1);
        let picture = id(10);
        let version = id(11);
        let person = id(2);
        let face = id(20);
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES (?1, 'day', 0)",
            params![event.to_string()],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO picture (id, event_id, imported_at) VALUES (?1, ?2, 0)",
            params![picture.to_string(), event.to_string()],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO version (id, picture_id, path, kind, is_primary, format, image_hash,
             file_hash, file_size, created_at) VALUES (?1, ?2, ?3, 'original', 1, 'jpeg', 'h', 'f', 1, 0)",
            params![version.to_string(), picture.to_string(), relative],
        )
        .unwrap();
        let saved = save_person(
            &library,
            &mut conn,
            Some(person),
            PersonDraft {
                display_name: "Alice".into(),
                given_name: Some("Alice".into()),
                family_name: None,
                maiden_name: None,
                nicknames: Vec::new(),
                gender: None,
                birth: None,
                birth_place: None,
                death: None,
                death_place: None,
                notes: None,
            },
        )
        .unwrap();
        assert_eq!(saved.id, person);
        conn.execute(
            "INSERT INTO face (id, picture_id, version_id, x, y, width, height, person_id, status,
             source, created_at) VALUES (?1, ?2, ?3, 0.1, 0.1, 0.2, 0.2, ?4, 'confirmed', 'detected', 0)",
            params![
                face.to_string(),
                picture.to_string(),
                version.to_string(),
                person.to_string()
            ],
        )
        .unwrap();

        let renamed = save_person(
            &library,
            &mut conn,
            Some(person),
            PersonDraft {
                display_name: "ignored".into(),
                given_name: Some("Alice".into()),
                family_name: Some("Smith".into()),
                maiden_name: None,
                nicknames: Vec::new(),
                gender: None,
                birth: None,
                birth_place: None,
                death: None,
                death_place: None,
                notes: None,
            },
        )
        .unwrap();
        assert_eq!(renamed.display_name, "Alice Smith");
        let after_rename = fingerprint::file_hash(&std::fs::read(&path).unwrap());

        let notes_only = save_person(
            &library,
            &mut conn,
            Some(person),
            PersonDraft {
                display_name: "ignored".into(),
                given_name: Some("Alice".into()),
                family_name: Some("Smith".into()),
                maiden_name: None,
                nicknames: Vec::new(),
                gender: None,
                birth: None,
                birth_place: None,
                death: None,
                death_place: None,
                notes: Some("born in Lyon".into()),
            },
        )
        .unwrap();
        assert_eq!(notes_only.notes.as_deref(), Some("born in Lyon"));
        assert_eq!(
            fingerprint::file_hash(&std::fs::read(&path).unwrap()),
            after_rename,
            "notes-only save must not rewrite people tags"
        );
    }

    #[test]
    fn unnamed_faces_match_people_who_are_already_tagged() {
        let conn = open_in_memory().unwrap();
        let event = id(1);
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES (?1, 'day', 0)",
            params![event.to_string()],
        )
        .unwrap();
        let known_picture = id(10);
        let open_picture = id(11);
        for picture in [known_picture, open_picture] {
            conn.execute(
                "INSERT INTO picture (id, event_id, imported_at) VALUES (?1, ?2, 0)",
                params![picture.to_string(), event.to_string()],
            )
            .unwrap();
        }
        let alice = id(2);
        insert_person(&conn, alice, "Alice");
        let known = embedding(1.0, 0.0);
        let same = embedding(1.0, 0.0);
        let different = embedding(0.0, 1.0);
        insert_embedded_face(
            &conn,
            id(20),
            known_picture,
            Some(alice),
            "confirmed",
            &known,
        );
        insert_embedded_face(&conn, id(21), open_picture, None, "unknown", &same);
        insert_embedded_face(&conn, id(22), open_picture, None, "unknown", &different);

        let suggested = match_known_faces(&conn, |_, _| {}).unwrap();

        assert_eq!(suggested, 1);
        let status: String = conn
            .query_row(
                "SELECT status FROM face WHERE id = ?1",
                params![id(21).to_string()],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(status, "suggested");
        let other: String = conn
            .query_row(
                "SELECT status FROM face WHERE id = ?1",
                params![id(22).to_string()],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(other, "unknown");
    }

    #[test]
    fn a_picture_scoped_match_leaves_other_pictures_alone() {
        let conn = open_in_memory().unwrap();
        let event = id(1);
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES (?1, 'day', 0)",
            params![event.to_string()],
        )
        .unwrap();
        let open_picture = id(10);
        let other_picture = id(11);
        let alice_picture = id(12);
        for picture in [open_picture, other_picture, alice_picture] {
            conn.execute(
                "INSERT INTO picture (id, event_id, imported_at) VALUES (?1, ?2, 0)",
                params![picture.to_string(), event.to_string()],
            )
            .unwrap();
        }
        let alice = id(2);
        insert_person(&conn, alice, "Alice");
        let known = embedding(1.0, 0.0);
        let same = embedding(1.0, 0.0);
        insert_embedded_face(
            &conn,
            id(20),
            alice_picture,
            Some(alice),
            "confirmed",
            &known,
        );
        insert_embedded_face(&conn, id(21), open_picture, None, "unknown", &same);
        insert_embedded_face(&conn, id(22), other_picture, None, "unknown", &same);

        let suggested = match_known_faces_on_picture(&conn, open_picture, |_, _| {}).unwrap();

        assert_eq!(suggested, 1);
        let open_status: String = conn
            .query_row(
                "SELECT status FROM face WHERE id = ?1",
                params![id(21).to_string()],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(open_status, "suggested");
        let other_status: String = conn
            .query_row(
                "SELECT status FROM face WHERE id = ?1",
                params![id(22).to_string()],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(
            other_status, "unknown",
            "a picture-scoped match must not touch other pictures"
        );
    }

    #[test]
    fn match_skips_people_already_confirmed_on_the_same_picture() {
        let conn = open_in_memory().unwrap();
        let event = id(1);
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES (?1, 'day', 0)",
            params![event.to_string()],
        )
        .unwrap();
        let picture = id(10);
        conn.execute(
            "INSERT INTO picture (id, event_id, imported_at) VALUES (?1, ?2, 0)",
            params![picture.to_string(), event.to_string()],
        )
        .unwrap();
        let alice = id(2);
        insert_person(&conn, alice, "Alice");
        let known = embedding(1.0, 0.0);
        let same = embedding(1.0, 0.0);
        insert_embedded_face(&conn, id(20), picture, Some(alice), "confirmed", &known);
        insert_embedded_face(&conn, id(21), picture, None, "unknown", &same);

        let suggested = match_known_faces(&conn, |_, _| {}).unwrap();
        assert_eq!(suggested, 0);
        let status: String = conn
            .query_row(
                "SELECT status FROM face WHERE id = ?1",
                params![id(21).to_string()],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(status, "unknown");
    }

    #[test]
    fn confirming_selected_faces_leaves_other_suggestions_of_that_person() {
        use crate::settings::{MetadataWriting, set_metadata_writing};

        let conn = open_in_memory().unwrap();
        set_metadata_writing(&conn, MetadataWriting::DatabaseOnly).unwrap();
        let event = id(1);
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES (?1, 'day', 0)",
            params![event.to_string()],
        )
        .unwrap();
        let first = id(10);
        let second = id(11);
        for picture in [first, second] {
            conn.execute(
                "INSERT INTO picture (id, event_id, imported_at) VALUES (?1, ?2, 0)",
                params![picture.to_string(), event.to_string()],
            )
            .unwrap();
        }
        let alice = id(2);
        insert_person(&conn, alice, "Alice");
        insert_face(&conn, id(20), first, alice, "suggested");
        insert_face(&conn, id(21), second, alice, "suggested");

        confirm_faces(std::path::Path::new("."), &conn, &[id(20)], alice).unwrap();

        let confirmed: String = conn
            .query_row(
                "SELECT status FROM face WHERE id = ?1",
                params![id(20).to_string()],
                |row| row.get(0),
            )
            .unwrap();
        let leftover: (String, Option<String>) = conn
            .query_row(
                "SELECT status, person_id FROM face WHERE id = ?1",
                params![id(21).to_string()],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(confirmed, "confirmed");
        assert_eq!(leftover.0, "suggested");
        assert_eq!(leftover.1.as_deref(), Some(alice.to_string().as_str()));

        reject_faces(&conn, &[id(21)]).unwrap();
        let rejected: String = conn
            .query_row(
                "SELECT status FROM face WHERE id = ?1",
                params![id(21).to_string()],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(rejected, "unknown");
    }

    #[test]
    fn import_unknown_faces_are_grouped_by_best_match() {
        let conn = open_in_memory().unwrap();
        let event = id(1);
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES (?1, 'day', 0)",
            params![event.to_string()],
        )
        .unwrap();
        let first = id(10);
        let second = id(11);
        let outside = id(12);
        for picture in [first, second, outside] {
            conn.execute(
                "INSERT INTO picture (id, event_id, imported_at) VALUES (?1, ?2, 0)",
                params![picture.to_string(), event.to_string()],
            )
            .unwrap();
        }
        let alice = id(2);
        let bob = id(3);
        insert_person(&conn, alice, "Alice");
        insert_person(&conn, bob, "Bob");
        let known = id(13);
        conn.execute(
            "INSERT INTO picture (id, event_id, imported_at) VALUES (?1, ?2, 0)",
            params![known.to_string(), event.to_string()],
        )
        .unwrap();
        insert_embedded_face(
            &conn,
            id(30),
            known,
            Some(alice),
            "confirmed",
            &embedding(1.0, 0.0),
        );
        insert_embedded_face(
            &conn,
            id(31),
            known,
            Some(bob),
            "confirmed",
            &embedding(0.0, 1.0),
        );
        // Both look a little like Alice, even though they do not look like each other.
        insert_embedded_face(&conn, id(20), first, None, "unknown", &embedding(0.8, 0.6));
        insert_embedded_face(
            &conn,
            id(21),
            second,
            None,
            "unknown",
            &embedding(0.7, -0.7),
        );
        insert_embedded_face(&conn, id(22), first, None, "unknown", &embedding(-0.2, 0.9));
        insert_embedded_face(
            &conn,
            id(23),
            outside,
            None,
            "unknown",
            &embedding(1.0, 0.0),
        );

        let groups =
            unknown_groups_among(&conn, &std::collections::HashSet::from([first, second])).unwrap();
        assert_eq!(groups.len(), 2);
        assert_eq!(groups[0].len(), 2);
        assert_eq!(groups[0][0].candidates[0].person_id, alice);
        assert_eq!(groups[0][1].candidates[0].person_id, alice);
        assert!(groups[0][0].candidates[0].score >= groups[0][1].candidates[0].score);
        assert_eq!(groups[1].len(), 1);
        assert_eq!(groups[1][0].id, id(22));
        assert_eq!(groups[1][0].candidates[0].person_id, bob);
        let ids: Vec<_> = groups.iter().flatten().map(|face| face.id).collect();
        assert!(!ids.contains(&id(23)));
    }

    #[test]
    fn import_unknown_faces_without_a_match_stay_together() {
        let conn = open_in_memory().unwrap();
        let event = id(1);
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES (?1, 'day', 0)",
            params![event.to_string()],
        )
        .unwrap();
        let picture = id(10);
        conn.execute(
            "INSERT INTO picture (id, event_id, imported_at) VALUES (?1, ?2, 0)",
            params![picture.to_string(), event.to_string()],
        )
        .unwrap();
        insert_embedded_face(
            &conn,
            id(20),
            picture,
            None,
            "unknown",
            &embedding(1.0, 0.0),
        );
        insert_embedded_face(
            &conn,
            id(21),
            picture,
            None,
            "unknown",
            &embedding(0.0, 1.0),
        );

        let groups =
            unknown_groups_among(&conn, &std::collections::HashSet::from([picture])).unwrap();
        assert_eq!(groups.len(), 1);
        assert_eq!(groups[0].len(), 2);
        assert!(groups[0].iter().all(|face| face.candidates.is_empty()));
    }

    #[test]
    fn untagged_faces_keep_the_best_match_below_the_threshold() {
        let conn = open_in_memory().unwrap();
        let event = id(1);
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES (?1, 'day', 0)",
            params![event.to_string()],
        )
        .unwrap();
        let known_picture = id(10);
        let open_picture = id(11);
        for picture in [known_picture, open_picture] {
            conn.execute(
                "INSERT INTO picture (id, event_id, imported_at) VALUES (?1, ?2, 0)",
                params![picture.to_string(), event.to_string()],
            )
            .unwrap();
        }
        let alice = id(2);
        insert_person(&conn, alice, "Alice");
        insert_embedded_face(
            &conn,
            id(20),
            known_picture,
            Some(alice),
            "confirmed",
            &embedding(1.0, 0.0),
        );
        insert_embedded_face(
            &conn,
            id(21),
            open_picture,
            None,
            "unknown",
            &embedding(0.2, 0.98),
        );

        let groups =
            unknown_groups_among(&conn, &std::collections::HashSet::from([open_picture])).unwrap();
        assert_eq!(groups.len(), 1);
        assert_eq!(groups[0][0].candidates[0].person_id, alice);
        assert!(
            groups[0][0].candidates[0].score
                < crate::settings::face_match_threshold(&conn).unwrap()
        );
    }

    fn embedding(first: f32, second: f32) -> Vec<f32> {
        let mut values = vec![0.0; 128];
        values[0] = first;
        values[1] = second;
        values
    }

    fn insert_embedded_face(
        conn: &Connection,
        face: Uuid,
        picture: Uuid,
        person: Option<Uuid>,
        status: &str,
        embedding: &[f32],
    ) {
        let version = Uuid::new_v4();
        conn.execute(
            "INSERT INTO version (id, picture_id, path, kind, is_primary, format, image_hash,
             file_hash, file_size, created_at) VALUES (?1, ?2, ?3, 'original', 1, 'jpeg', ?3, 'f', 1, 0)",
            params![version.to_string(), picture.to_string(), version.to_string()],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO face (id, picture_id, version_id, x, y, width, height, embedding,
             person_id, status, source, created_at)
             VALUES (?1, ?2, ?3, 0.1, 0.1, 0.2, 0.2, ?4, ?5, ?6, 'detected', 0)",
            params![
                face.to_string(),
                picture.to_string(),
                version.to_string(),
                pack_embedding(embedding),
                person.map(|id| id.to_string()),
                status,
            ],
        )
        .unwrap();
    }

    #[test]
    fn picture_faces_carry_the_nickname_and_age_on_that_date() {
        let conn = open_in_memory().unwrap();
        let event = id(1);
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES (?1, 'day', 0)",
            params![event.to_string()],
        )
        .unwrap();
        let picture = id(10);
        conn.execute(
            "INSERT INTO picture (id, event_id, date_precision, date_year, date_month, date_day, imported_at)
             VALUES (?1, ?2, 'day', 1990, 6, 14, 0)",
            params![picture.to_string(), event.to_string()],
        )
        .unwrap();
        let alice = id(2);
        insert_person(&conn, alice, "Alice");
        conn.execute(
            "UPDATE person SET family_name = 'Bernard', nicknames = '[\"Ally\"]',
                    birth_precision = 'day', birth_year = 1980, birth_month = 6, birth_day = 15
             WHERE id = ?1",
            params![alice.to_string()],
        )
        .unwrap();
        insert_face(&conn, id(20), picture, alice, "confirmed");

        let faces = faces_for_picture(&conn, picture).unwrap();
        assert_eq!(faces.len(), 1);
        assert_eq!(faces[0].nickname.as_deref(), Some("Ally"));
        assert_eq!(faces[0].family_name.as_deref(), Some("Bernard"));
        assert_eq!(
            faces[0].picture_age,
            Some(crate::dates::PictureAge::Years { years: 9 })
        );
        assert_eq!(faces[0].person_name.as_deref(), Some("Alice"));
    }

    fn insert_picture(conn: &Connection, picture: Uuid, event: Uuid, album: Option<Uuid>) {
        conn.execute(
            "INSERT INTO picture (id, event_id, album_id, imported_at) VALUES (?1, ?2, ?3, 0)",
            params![
                picture.to_string(),
                event.to_string(),
                album.map(|id| id.to_string())
            ],
        )
        .unwrap();
        if let Some(album) = album {
            conn.execute(
                "INSERT INTO album_picture (album_id, picture_id) VALUES (?1, ?2)",
                params![album.to_string(), picture.to_string()],
            )
            .unwrap();
        }
    }

    #[test]
    fn tag_picker_lists_album_people_by_tag_count_then_five_matches() {
        let conn = open_in_memory().unwrap();
        let event = id(1);
        let album = id(2);
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES (?1, 'day', 0)",
            params![event.to_string()],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO album (id, name, created_at) VALUES (?1, 'Trip', 0)",
            params![album.to_string()],
        )
        .unwrap();
        let pictures = [id(10), id(11), id(12), id(13)];
        insert_picture(&conn, pictures[0], event, Some(album));
        insert_picture(&conn, pictures[1], event, Some(album));
        insert_picture(&conn, pictures[2], event, Some(album));
        insert_picture(&conn, pictures[3], event, None);

        let alice = id(20);
        let bob = id(21);
        insert_person(&conn, alice, "Alice");
        insert_person(&conn, bob, "Bob");
        insert_embedded_face(
            &conn,
            id(30),
            pictures[0],
            Some(alice),
            "confirmed",
            &embedding(1.0, 0.0),
        );
        insert_embedded_face(
            &conn,
            id(31),
            pictures[1],
            Some(alice),
            "confirmed",
            &embedding(1.0, 0.0),
        );
        insert_embedded_face(
            &conn,
            id(32),
            pictures[2],
            Some(bob),
            "confirmed",
            &embedding(0.2, 1.0),
        );

        let outsiders = [
            (id(40), "Cara", 0.99),
            (id(41), "Dan", 0.90),
            (id(42), "Eve", 0.80),
            (id(43), "Fay", 0.70),
            (id(44), "Gus", 0.60),
            (id(45), "Hal", 0.10),
        ];
        for (index, (person, name, score)) in outsiders.iter().enumerate() {
            insert_person(&conn, *person, name);
            insert_embedded_face(
                &conn,
                id(50 + index as u128),
                pictures[3],
                Some(*person),
                "confirmed",
                &embedding(*score, (1.0 - score * score).sqrt()),
            );
        }
        let unknown = id(60);
        insert_embedded_face(
            &conn,
            unknown,
            pictures[2],
            None,
            "unknown",
            &embedding(1.0, 0.0),
        );

        let listed = tag_picker_people(&conn, &[unknown], Some(album), None).unwrap();
        assert_eq!(listed.scope, TagPickerScope::Album);
        assert_eq!(
            listed
                .tagged
                .iter()
                .map(|person| person.id)
                .collect::<Vec<_>>(),
            vec![alice, bob]
        );
        assert_eq!(listed.matches.len(), 5);
        assert_eq!(
            listed
                .matches
                .iter()
                .map(|person| person.id)
                .collect::<Vec<_>>(),
            outsiders[..5]
                .iter()
                .map(|(person, _, _)| *person)
                .collect::<Vec<_>>()
        );
        assert!(!listed.matches.iter().any(|person| person.id == alice));
        assert!(!listed.matches.iter().any(|person| person.id == id(45)));

        let found = search_people(&conn, "ali").unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].id, alice);
        assert!(search_people(&conn, "   ").unwrap().is_empty());
    }

    #[test]
    fn tag_picker_uses_the_event_when_the_picture_has_no_album() {
        let conn = open_in_memory().unwrap();
        let event = id(1);
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES (?1, 'day', 0)",
            params![event.to_string()],
        )
        .unwrap();
        let first = id(10);
        let second = id(11);
        insert_picture(&conn, first, event, None);
        insert_picture(&conn, second, event, None);
        let alice = id(20);
        insert_person(&conn, alice, "Alice");
        insert_face(&conn, id(30), first, alice, "confirmed");
        let unknown = id(31);
        conn.execute(
            "INSERT INTO version (id, picture_id, path, kind, is_primary, format, image_hash,
             file_hash, file_size, created_at) VALUES (?1, ?2, 'u', 'original', 1, 'jpeg', 'h', 'f', 1, 0)",
            params![id(70).to_string(), second.to_string()],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO face (id, picture_id, version_id, x, y, width, height, status, source, created_at)
             VALUES (?1, ?2, ?3, 0.1, 0.1, 0.2, 0.2, 'unknown', 'detected', 0)",
            params![unknown.to_string(), second.to_string(), id(70).to_string()],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO face_candidate (face_id, person_id, score) VALUES (?1, ?2, 0.2)",
            params![unknown.to_string(), alice.to_string()],
        )
        .unwrap();

        let listed = tag_picker_people(&conn, &[unknown], None, None).unwrap();
        assert_eq!(listed.scope, TagPickerScope::Event);
        assert_eq!(listed.tagged[0].id, alice);
        assert!(listed.matches.is_empty());
    }
}
