//! People and the faces linked to them.
//!
//! A confirmed face is written into every version of its picture (`PersonInImage` plus
//! the box on the version it belongs to). Suggestions stay in the database until
//! someone confirms or rejects them.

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
    pub status: String,
    pub person_id: Option<Uuid>,
    pub person_name: Option<String>,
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
                p.profile_face_id, p.gender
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
    let existed = person_exists(conn, id)?;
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
    if existed {
        let pictures = pictures_of(conn, id)?;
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
        Ok((
            FaceBox {
                id: uuid_cell(row, 0)?,
                picture_id: uuid_cell(row, 1)?,
                version_id: uuid_cell(row, 2)?,
                x: row.get(3)?,
                y: row.get(4)?,
                width: row.get(5)?,
                height: row.get(6)?,
            },
            row.get::<_, i64>(7)? == 1,
        ))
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
    Ok(chosen)
}

pub fn confirm_face(
    root: &Path,
    conn: &Connection,
    face_id: Uuid,
    person_id: Uuid,
) -> Result<FaceView> {
    if !person_exists(conn, person_id)? {
        return Err(CoreError::PersonNotFound(person_id));
    }
    let picture = picture_of_face(conn, face_id)?;
    conn.execute(
        "UPDATE face SET person_id = ?2, status = 'confirmed' WHERE id = ?1",
        params![face_id.to_string(), person_id.to_string()],
    )?;
    clear_person_suggestions_on_picture(conn, picture, person_id, face_id)?;
    ensure_profile_face(conn, person_id, face_id)?;
    write_picture_people(root, conn, picture)?;
    tracing::info!(%face_id, %person_id, "face confirmed");
    face_view(conn, face_id)
}

pub fn reject_suggestion(conn: &Connection, face_id: Uuid) -> Result<FaceView> {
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
    face_view(conn, face_id)
}

pub fn clear_face(root: &Path, conn: &Connection, face_id: Uuid) -> Result<FaceView> {
    let picture = picture_of_face(conn, face_id)?;
    conn.execute(
        "UPDATE face SET person_id = NULL, status = 'unknown', confidence = NULL WHERE id = ?1",
        params![face_id.to_string()],
    )?;
    write_picture_people(root, conn, picture)?;
    face_view(conn, face_id)
}

pub fn remove_face(root: &Path, conn: &Connection, face_id: Uuid) -> Result<()> {
    let picture = picture_of_face(conn, face_id)?;
    let removed = conn.execute(
        "DELETE FROM face WHERE id = ?1",
        params![face_id.to_string()],
    )?;
    if removed == 0 {
        return Err(CoreError::FaceNotFound(face_id));
    }
    write_picture_people(root, conn, picture)?;
    tracing::info!(%face_id, "face removed");
    Ok(())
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
    let (picture_id, path, format, orientation) = version_location(conn, version_id)?;
    let absolute = library_path(root, &path);
    let bytes = std::fs::read(&absolute).map_err(|e| CoreError::io(&absolute, e))?;
    let Some(format) = parse_format(&format).filter(|format| format.is_decodable()) else {
        return Err(CoreError::UnsupportedPicture(absolute));
    };
    let image = oriented_image(&bytes, format, orientation)?;
    let (pixel_w, pixel_h) = (image.width() as f32, image.height() as f32);
    let embedding = faces::engine()?.embed_box(
        &image,
        x as f32 * pixel_w,
        y as f32 * pixel_h,
        width as f32 * pixel_w,
        height as f32 * pixel_h,
    )?;
    let face_id = Uuid::new_v4();
    store_detected(
        conn,
        StoredFace {
            id: face_id,
            picture_id,
            version_id,
            x,
            y,
            width,
            height,
            score: None,
            embedding: Some(&embedding),
            source: "manual",
        },
    )?;
    tracing::info!(%face_id, %version_id, "manual face added");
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
            if let Some(face) = box_of(conn, face_id)? {
                boxes.push(face);
            }
        }
        if boxes.len() > 1 {
            result.push(boxes);
        }
    }
    Ok(result)
}

pub fn name_faces(
    root: &Path,
    conn: &Connection,
    face_ids: &[Uuid],
    person_id: Uuid,
) -> Result<()> {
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
    Ok(())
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
        "SELECT COUNT(*) FROM version WHERE faces_scanned = 0 AND format != 'heic'",
        [],
        |row| row.get(0),
    )?;
    Ok(count as u32)
}

/// Matches unnamed faces to people who are already tagged. Returns how many became suggestions.
pub fn match_known_faces(conn: &Connection, mut report: impl FnMut(u32, u32)) -> Result<u32> {
    let threshold = settings::face_match_threshold(conn)?;
    let known = confirmed_embeddings(conn)?;
    let rejected = rejection_embeddings(conn)?;
    let unknown = unknown_faces_for_match(conn)?;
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
        model_recognizer = "sface-2021dec",
        "matching unnamed faces to known people"
    );
    report(0, total);
    let mut suggested = 0u32;
    for (index, (face_id, picture_id, embedding)) in unknown.into_iter().enumerate() {
        let available = known_excluding_picture(conn, &known, picture_id)?;
        let ranked = group::rank(&embedding, &available, &rejected, CANDIDATES);
        if let Some(best) = ranked
            .first()
            .filter(|item| item.score >= threshold)
            .cloned()
        {
            let changed = conn.execute(
                "UPDATE face SET person_id = ?2, status = 'suggested', confidence = ?3
                 WHERE id = ?1 AND status = 'unknown'",
                params![face_id.to_string(), best.person_id.to_string(), best.score],
            )?;
            if changed == 1 {
                conn.execute(
                    "DELETE FROM face_candidate WHERE face_id = ?1",
                    params![face_id.to_string()],
                )?;
                for item in &ranked {
                    conn.execute(
                        "INSERT INTO face_candidate (face_id, person_id, score) VALUES (?1, ?2, ?3)",
                        params![face_id.to_string(), item.person_id.to_string(), item.score],
                    )?;
                }
                suggested += 1;
            }
        }
        report(u32::try_from(index + 1).unwrap_or(total), total);
    }
    tracing::info!(suggested, "known-face match finished");
    Ok(suggested)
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
        conn.execute(
            "INSERT INTO face_candidate (face_id, person_id, score) VALUES (?1, ?2, ?3)",
            params![face.id.to_string(), item.person_id.to_string(), item.score],
        )?;
    }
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
         WHERE faces_scanned = 0 AND format != 'heic'
         ORDER BY is_primary DESC",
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
    let mut metadata = WritableMetadata::from_metadata(&metadata::read(&bytes));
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
    conn.query_row(
        "SELECT id, picture_id, version_id, x, y, width, height FROM face
         WHERE person_id = ?1 AND status = 'confirmed' LIMIT 1",
        params![person_id.to_string()],
        |row| {
            Ok(FaceBox {
                id: uuid_cell(row, 0)?,
                picture_id: uuid_cell(row, 1)?,
                version_id: uuid_cell(row, 2)?,
                x: row.get(3)?,
                y: row.get(4)?,
                width: row.get(5)?,
                height: row.get(6)?,
            })
        },
    )
    .optional()
    .map_err(CoreError::from)
}

fn box_of(conn: &Connection, face_id: Uuid) -> Result<Option<FaceBox>> {
    conn.query_row(
        "SELECT id, picture_id, version_id, x, y, width, height FROM face WHERE id = ?1",
        params![face_id.to_string()],
        |row| {
            Ok(FaceBox {
                id: uuid_cell(row, 0)?,
                picture_id: uuid_cell(row, 1)?,
                version_id: uuid_cell(row, 2)?,
                x: row.get(3)?,
                y: row.get(4)?,
                width: row.get(5)?,
                height: row.get(6)?,
            })
        },
    )
    .optional()
    .map_err(CoreError::from)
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
    Ok(face)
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
        status: row.get(7)?,
        person_id: optional_id(row.get(8)?)
            .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?,
        person_name: row.get(9)?,
        confidence: row.get(10)?,
        candidates: Vec::new(),
    })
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
    keep_face: Uuid,
) -> Result<()> {
    conn.execute(
        "UPDATE face SET person_id = NULL, status = 'unknown', confidence = NULL
         WHERE picture_id = ?1 AND id != ?2 AND status = 'suggested' AND person_id = ?3",
        params![
            picture_id.to_string(),
            keep_face.to_string(),
            person_id.to_string()
        ],
    )?;
    conn.execute(
        "DELETE FROM face_candidate
         WHERE person_id = ?1 AND face_id IN (
             SELECT id FROM face WHERE picture_id = ?2 AND id != ?3
         )",
        params![
            person_id.to_string(),
            picture_id.to_string(),
            keep_face.to_string()
        ],
    )?;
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
    let mut statement = conn.prepare(
        "SELECT id, embedding FROM face WHERE status = 'unknown' AND embedding IS NOT NULL",
    )?;
    let rows = statement.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, Vec<u8>>(1)?))
    })?;
    let mut faces = Vec::new();
    for row in rows {
        let (id, bytes) = row?;
        if let Some(embedding) = unpack_embedding(&bytes) {
            faces.push((parse_id(id)?, embedding));
        }
    }
    Ok(faces)
}

fn unknown_faces_for_match(conn: &Connection) -> Result<Vec<(Uuid, Uuid, Vec<f32>)>> {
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
        if let Some(embedding) = unpack_embedding(&bytes) {
            faces.push((parse_id(id)?, parse_id(picture)?, embedding));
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
                    gender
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
    }))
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
}
