//! Names already stored in imported pictures, until the user adds or merges each person.
//!
//! The face box from the file is kept only as a place to look. The face that is stored
//! is the one Memora detects, when that face sits inside the imported box.

use std::collections::HashSet;
use std::path::Path;

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{CoreError, Result};
use crate::layout;
use crate::metadata::{self, FaceRegion};
use crate::names::{self, NameOrder};
use crate::people::{self, Person, PersonDraft};

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedNameView {
    pub id: Uuid,
    pub raw_name: String,
    pub pictures: u32,
    pub orders: Vec<NameOrder>,
    pub matches: Vec<NameMatch>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NameMatch {
    pub id: Uuid,
    pub display_name: String,
    pub given_name: Option<String>,
    pub family_name: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NameChoice {
    pub id: Uuid,
    pub person_id: Option<Uuid>,
    pub given_name: Option<String>,
    pub family_name: Option<String>,
    pub display_name: String,
}

/// Reads face names from the pictures of one import. Nothing is created yet.
/// Only `pictures` are read, so a batch that grows does not store the same names twice.
pub fn remember_file_people(
    root: &Path,
    conn: &Connection,
    batch_id: Uuid,
    pictures: &HashSet<Uuid>,
) -> Result<()> {
    let mut versions = batch_versions(conn, batch_id)?;
    versions.retain(|version| pictures.contains(&version.picture_id));
    let mut stored = 0u32;
    for version in &versions {
        if crate::video::relative_path(&version.path).is_some() {
            continue;
        }
        let path = layout::library_path(root, &version.path);
        let bytes = match std::fs::read(&path) {
            Ok(bytes) => bytes,
            Err(error) => {
                tracing::warn!(path = %path.display(), %error, "could not read names from an imported picture");
                continue;
            }
        };
        let metadata = metadata::read(&bytes);
        for region in metadata.faces.iter().filter(|region| {
            region
                .name
                .as_deref()
                .is_some_and(|name| !name.trim().is_empty())
        }) {
            let name = region.name.as_deref().unwrap_or("").trim();
            let name_id = ensure_name(conn, batch_id, name)?;
            link_picture(conn, name_id, version.picture_id)?;
            conn.execute(
                "INSERT INTO imported_region (id, name_id, version_id, x, y, width, height)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    Uuid::new_v4().to_string(),
                    name_id.to_string(),
                    version.id.to_string(),
                    region.x,
                    region.y,
                    region.width,
                    region.height,
                ],
            )?;
            stored += 1;
        }
        for name in metadata.person_names {
            let name = name.trim();
            if name.is_empty() {
                continue;
            }
            let name_id = ensure_name(conn, batch_id, name)?;
            link_picture(conn, name_id, version.picture_id)?;
        }
    }
    tracing::info!(%batch_id, names = stored, "imported file names remembered");
    Ok(())
}

/// Names from this import that the user has not decided yet.
pub fn pending_names(conn: &Connection, batch_id: Uuid) -> Result<Vec<ImportedNameView>> {
    let people = people::list_people(conn)?;
    let mut statement = conn.prepare(
        "SELECT n.id, n.raw_name, COUNT(p.picture_id)
         FROM imported_name n
         LEFT JOIN imported_name_picture p ON p.name_id = n.id
         WHERE n.batch_id = ?1 AND n.resolved = 0
         GROUP BY n.id
         ORDER BY n.raw_name COLLATE NOCASE",
    )?;
    let rows = statement.query_map(params![batch_id.to_string()], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, i64>(2)?,
        ))
    })?;
    let mut names = Vec::new();
    for row in rows {
        let (id, raw_name, pictures) = row?;
        let matches = people
            .iter()
            .filter(|person| {
                names::same_person(
                    &raw_name,
                    &person.display_name,
                    person.given_name.as_deref(),
                    person.family_name.as_deref(),
                )
            })
            .map(|person| NameMatch {
                id: person.id,
                display_name: person.display_name.clone(),
                given_name: person.given_name.clone(),
                family_name: person.family_name.clone(),
            })
            .collect();
        names.push(ImportedNameView {
            id: parse_id(&id)?,
            raw_name: raw_name.clone(),
            pictures: u32::try_from(pictures).unwrap_or(0),
            orders: names::name_orders(&raw_name),
            matches,
        });
    }
    tracing::debug!(%batch_id, names = names.len(), "imported names listed");
    Ok(names)
}

/// Adds a person, or keeps the chosen name fields of someone who already exists,
/// then suggests that person on the detected faces that sat inside this name's boxes.
pub fn resolve_name(root: &Path, conn: &mut Connection, choice: &NameChoice) -> Result<()> {
    let person = if let Some(person_id) = choice.person_id {
        let existing = people::get_person(conn, person_id)?;
        people::save_person(root, conn, Some(person_id), draft_from(&existing, choice))?
    } else {
        people::save_person(root, conn, None, new_draft(choice))?
    };
    conn.execute(
        "UPDATE imported_name SET person_id = ?2, resolved = 1 WHERE id = ?1",
        params![choice.id.to_string(), person.id.to_string()],
    )?;
    suggest_resolved(conn, choice.id, person.id)?;
    tracing::info!(name = %choice.id, person = %person.id, "imported name resolved");
    Ok(())
}

/// Leaves this name unused. Its boxes are not kept.
pub fn skip_name(conn: &Connection, id: Uuid) -> Result<()> {
    let changed = conn.execute(
        "UPDATE imported_name SET resolved = 1 WHERE id = ?1 AND resolved = 0",
        params![id.to_string()],
    )?;
    if changed == 0 {
        return Err(CoreError::ImportChoice);
    }
    tracing::info!(%id, "imported name skipped");
    Ok(())
}

/// Remembers which detected face sits on an imported box. A name already resolved
/// becomes a suggestion on that face.
pub fn note_matched_face(
    conn: &Connection,
    version_id: Uuid,
    region: &FaceRegion,
    face_id: Uuid,
) -> Result<()> {
    let Some(name) = region
        .name
        .as_deref()
        .map(str::trim)
        .filter(|name| !name.is_empty())
    else {
        return Ok(());
    };
    let region_id: Option<String> = conn
        .query_row(
            "SELECT r.id
             FROM imported_region r
             JOIN imported_name n ON n.id = r.name_id
             WHERE r.version_id = ?1 AND n.raw_name = ?2
               AND ABS(r.x - ?3) < 0.002 AND ABS(r.y - ?4) < 0.002
               AND ABS(r.width - ?5) < 0.002 AND ABS(r.height - ?6) < 0.002
             LIMIT 1",
            params![
                version_id.to_string(),
                name,
                region.x,
                region.y,
                region.width,
                region.height,
            ],
            |row| row.get(0),
        )
        .optional()?;
    let Some(region_id) = region_id else {
        return Ok(());
    };
    conn.execute(
        "UPDATE imported_region SET face_id = ?2 WHERE id = ?1",
        params![region_id, face_id.to_string()],
    )?;
    let person: Option<String> = conn
        .query_row(
            "SELECT n.person_id FROM imported_region r
             JOIN imported_name n ON n.id = r.name_id
             WHERE r.id = ?1 AND n.resolved = 1",
            params![region_id],
            |row| row.get(0),
        )
        .optional()?
        .flatten();
    if let Some(person_id) = person.and_then(|text| Uuid::parse_str(&text).ok()) {
        suggest_face(conn, face_id, person_id)?;
    }
    Ok(())
}

fn suggest_resolved(conn: &Connection, name_id: Uuid, person_id: Uuid) -> Result<()> {
    let mut statement = conn.prepare(
        "SELECT face_id FROM imported_region WHERE name_id = ?1 AND face_id IS NOT NULL",
    )?;
    let faces = statement
        .query_map(params![name_id.to_string()], |row| row.get::<_, String>(0))?
        .collect::<std::result::Result<Vec<_>, _>>()?;
    for face_id in faces {
        let Ok(face_id) = Uuid::parse_str(&face_id) else {
            continue;
        };
        suggest_face(conn, face_id, person_id)?;
    }
    Ok(())
}

fn suggest_face(conn: &Connection, face_id: Uuid, person_id: Uuid) -> Result<()> {
    conn.execute(
        "UPDATE face SET person_id = ?2, status = 'suggested', confidence = 1
         WHERE id = ?1 AND status != 'confirmed'",
        params![face_id.to_string(), person_id.to_string()],
    )?;
    Ok(())
}

struct BatchVersion {
    id: Uuid,
    picture_id: Uuid,
    path: String,
}

fn batch_versions(conn: &Connection, batch_id: Uuid) -> Result<Vec<BatchVersion>> {
    let mut statement = conn.prepare(
        "SELECT v.id, i.picture_id, v.path
         FROM import_item i
         JOIN version v ON v.picture_id = i.picture_id
         WHERE i.batch_id = ?1",
    )?;
    let rows = statement.query_map(params![batch_id.to_string()], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, String>(2)?,
        ))
    })?;
    let mut versions = Vec::new();
    for row in rows {
        let (id, picture_id, path) = row?;
        versions.push(BatchVersion {
            id: parse_id(&id)?,
            picture_id: parse_id(&picture_id)?,
            path,
        });
    }
    Ok(versions)
}

fn ensure_name(conn: &Connection, batch_id: Uuid, raw_name: &str) -> Result<Uuid> {
    let existing: Option<String> = conn
        .query_row(
            "SELECT id FROM imported_name WHERE batch_id = ?1 AND raw_name = ?2",
            params![batch_id.to_string(), raw_name],
            |row| row.get(0),
        )
        .optional()?;
    if let Some(id) = existing {
        return parse_id(&id);
    }
    let id = Uuid::new_v4();
    conn.execute(
        "INSERT INTO imported_name (id, batch_id, raw_name, resolved) VALUES (?1, ?2, ?3, 0)",
        params![id.to_string(), batch_id.to_string(), raw_name],
    )?;
    Ok(id)
}

fn link_picture(conn: &Connection, name_id: Uuid, picture_id: Uuid) -> Result<()> {
    conn.execute(
        "INSERT OR IGNORE INTO imported_name_picture (name_id, picture_id) VALUES (?1, ?2)",
        params![name_id.to_string(), picture_id.to_string()],
    )?;
    Ok(())
}

fn draft_from(person: &Person, choice: &NameChoice) -> PersonDraft {
    PersonDraft {
        display_name: choice.display_name.clone(),
        given_name: choice.given_name.clone(),
        family_name: choice.family_name.clone(),
        maiden_name: person.maiden_name.clone(),
        nicknames: person.nicknames.clone(),
        gender: person.gender.clone(),
        birth: person.birth,
        birth_place: person.birth_place.clone(),
        death: person.death,
        death_place: person.death_place.clone(),
        notes: person.notes.clone(),
    }
}

fn new_draft(choice: &NameChoice) -> PersonDraft {
    PersonDraft {
        display_name: choice.display_name.clone(),
        given_name: choice.given_name.clone(),
        family_name: choice.family_name.clone(),
        maiden_name: None,
        nicknames: Vec::new(),
        gender: None,
        birth: None,
        birth_place: None,
        death: None,
        death_place: None,
        notes: None,
    }
}

fn parse_id(text: &str) -> Result<Uuid> {
    Uuid::parse_str(text).map_err(|_| CoreError::ImportChoice)
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use rusqlite::params;
    use uuid::Uuid;

    use super::pending_names;
    use crate::db::open_in_memory;
    use crate::people::{PersonDraft, save_person};

    #[test]
    fn a_reversed_name_matches_an_existing_person() {
        let mut conn = open_in_memory().unwrap();
        save_person(
            Path::new("."),
            &mut conn,
            None,
            PersonDraft {
                display_name: "Anthony Suardi".into(),
                given_name: Some("Anthony".into()),
                family_name: Some("Suardi".into()),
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
        let batch = Uuid::new_v4();
        let name = Uuid::new_v4();
        conn.execute(
            "INSERT INTO import_batch (id, created_at, phase) VALUES (?1, 0, 'people')",
            params![batch.to_string()],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO imported_name (id, batch_id, raw_name, resolved) VALUES (?1, ?2, ?3, 0)",
            params![name.to_string(), batch.to_string(), "Suardi Anthony"],
        )
        .unwrap();

        let listed = pending_names(&conn, batch).unwrap();

        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].matches.len(), 1);
        assert_eq!(listed[0].matches[0].display_name, "Anthony Suardi");
        assert_eq!(listed[0].orders.len(), 2);
    }
}
