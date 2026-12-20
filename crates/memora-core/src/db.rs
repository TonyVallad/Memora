//! SQLite connection setup and schema migrations.
//!
//! Migrations are applied in order and tracked with `PRAGMA user_version`. Never edit a
//! migration that has been released; add a new one instead.

use std::path::Path;

use rusqlite::Connection;

use crate::error::{CoreError, Result};

const MIGRATIONS: &[&str] = &[
    // 1: user profiles
    "CREATE TABLE user_profile (
        id            TEXT PRIMARY KEY NOT NULL,
        name          TEXT NOT NULL UNIQUE COLLATE NOCASE,
        language      TEXT,
        theme         TEXT NOT NULL DEFAULT 'dark',
        created_at    INTEGER NOT NULL,
        last_used_at  INTEGER
    );",
    // 2: events, pictures, versions, keywords
    "CREATE TABLE event (
        id              TEXT PRIMARY KEY NOT NULL,
        label           TEXT,
        date_precision  TEXT,
        date_year       INTEGER,
        date_month      INTEGER,
        date_day        INTEGER,
        sort_key        TEXT,
        folder          TEXT NOT NULL UNIQUE,
        created_at      INTEGER NOT NULL
    );
    CREATE INDEX event_sort ON event(sort_key);

    CREATE TABLE picture (
        id              TEXT PRIMARY KEY NOT NULL,
        event_id        TEXT NOT NULL REFERENCES event(id),
        date_precision  TEXT,
        date_year       INTEGER,
        date_month      INTEGER,
        date_day        INTEGER,
        taken_time      TEXT,
        sort_key        TEXT,
        description     TEXT,
        latitude        REAL,
        longitude       REAL,
        altitude        REAL,
        camera_make     TEXT,
        camera_model    TEXT,
        has_thumbnail   INTEGER NOT NULL DEFAULT 0,
        imported_at     INTEGER NOT NULL
    );
    CREATE INDEX picture_event ON picture(event_id, sort_key);
    CREATE INDEX picture_imported ON picture(imported_at);

    CREATE TABLE version (
        id           TEXT PRIMARY KEY NOT NULL,
        picture_id   TEXT NOT NULL REFERENCES picture(id) ON DELETE CASCADE,
        path         TEXT NOT NULL UNIQUE,
        kind         TEXT NOT NULL,
        is_primary   INTEGER NOT NULL,
        format       TEXT NOT NULL,
        image_hash   TEXT NOT NULL,
        file_hash    TEXT NOT NULL,
        file_size    INTEGER NOT NULL,
        width        INTEGER,
        height       INTEGER,
        orientation  INTEGER,
        source_path  TEXT,
        created_at   INTEGER NOT NULL
    );
    CREATE INDEX version_picture ON version(picture_id);
    CREATE INDEX version_image_hash ON version(image_hash);

    CREATE TABLE picture_keyword (
        picture_id  TEXT NOT NULL REFERENCES picture(id) ON DELETE CASCADE,
        keyword     TEXT NOT NULL,
        PRIMARY KEY (picture_id, keyword)
    );",
    // 3: place names, file modification times (outside-change detection), library settings
    "ALTER TABLE picture ADD COLUMN place_location TEXT;
    ALTER TABLE picture ADD COLUMN place_city TEXT;
    ALTER TABLE picture ADD COLUMN place_region TEXT;
    ALTER TABLE picture ADD COLUMN place_country TEXT;
    ALTER TABLE version ADD COLUMN file_modified INTEGER;

    CREATE TABLE library_setting (
        key    TEXT PRIMARY KEY NOT NULL,
        value  TEXT NOT NULL
    );",
    // 4: version notes, perceptual hashes, near-duplicate suggestions
    "ALTER TABLE version ADD COLUMN tool TEXT;
    ALTER TABLE version ADD COLUMN notes TEXT;
    ALTER TABLE version ADD COLUMN perceptual_hash TEXT;

    CREATE TABLE near_duplicate (
        picture_id  TEXT NOT NULL REFERENCES picture(id) ON DELETE CASCADE,
        other_id    TEXT NOT NULL REFERENCES picture(id) ON DELETE CASCADE,
        distance    INTEGER NOT NULL,
        PRIMARY KEY (picture_id, other_id)
    );",
    // 5: people, detected faces, rejected suggestions
    "CREATE TABLE person (
        id                TEXT PRIMARY KEY NOT NULL,
        display_name      TEXT NOT NULL,
        given_name        TEXT,
        family_name       TEXT,
        maiden_name       TEXT,
        nicknames         TEXT NOT NULL DEFAULT '[]',
        gender            TEXT,
        birth_precision   TEXT,
        birth_year        INTEGER,
        birth_month       INTEGER,
        birth_day         INTEGER,
        birth_place       TEXT,
        death_precision   TEXT,
        death_year        INTEGER,
        death_month       INTEGER,
        death_day         INTEGER,
        death_place       TEXT,
        notes             TEXT,
        profile_face_id   TEXT,
        created_at        INTEGER NOT NULL
    );

    CREATE TABLE face (
        id           TEXT PRIMARY KEY NOT NULL,
        picture_id   TEXT NOT NULL REFERENCES picture(id) ON DELETE CASCADE,
        version_id   TEXT NOT NULL REFERENCES version(id) ON DELETE CASCADE,
        x            REAL NOT NULL,
        y            REAL NOT NULL,
        width        REAL NOT NULL,
        height       REAL NOT NULL,
        score        REAL,
        embedding    BLOB,
        person_id    TEXT REFERENCES person(id) ON DELETE SET NULL,
        status       TEXT NOT NULL,
        confidence   REAL,
        source       TEXT NOT NULL,
        created_at   INTEGER NOT NULL
    );
    CREATE INDEX face_picture ON face(picture_id);
    CREATE INDEX face_person ON face(person_id);
    CREATE INDEX face_version ON face(version_id);

    CREATE TABLE face_candidate (
        face_id    TEXT NOT NULL REFERENCES face(id) ON DELETE CASCADE,
        person_id  TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
        score      REAL NOT NULL,
        PRIMARY KEY (face_id, person_id)
    );

    CREATE TABLE suggestion_rejection (
        id          TEXT PRIMARY KEY NOT NULL,
        person_id   TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
        embedding   BLOB NOT NULL
    );

    ALTER TABLE version ADD COLUMN faces_scanned INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE user_profile ADD COLUMN me_person_id TEXT REFERENCES person(id) ON DELETE SET NULL;",
    // 6: how precise a picture's saved location is (exact, city, region, country)
    "ALTER TABLE picture ADD COLUMN location_precision TEXT;",
    // 7: an event's own location, and the map style remembered for each profile
    "ALTER TABLE event ADD COLUMN latitude REAL;
    ALTER TABLE event ADD COLUMN longitude REAL;
    ALTER TABLE event ADD COLUMN place_location TEXT;
    ALTER TABLE event ADD COLUMN place_city TEXT;
    ALTER TABLE event ADD COLUMN place_region TEXT;
    ALTER TABLE event ADD COLUMN place_country TEXT;
    ALTER TABLE event ADD COLUMN location_precision TEXT;
    ALTER TABLE user_profile ADD COLUMN map_style TEXT NOT NULL DEFAULT 'map';",
    // 8: height of the picture row under the map, remembered per profile
    "ALTER TABLE user_profile ADD COLUMN map_strip_height INTEGER NOT NULL DEFAULT 112;",
    // 9: event date ranges, people groups, albums, and the view remembered per place
    "ALTER TABLE event ADD COLUMN end_precision TEXT;
    ALTER TABLE event ADD COLUMN end_year INTEGER;
    ALTER TABLE event ADD COLUMN end_month INTEGER;
    ALTER TABLE event ADD COLUMN end_day INTEGER;

    CREATE TABLE people_group (
        id          TEXT PRIMARY KEY NOT NULL,
        name        TEXT NOT NULL,
        note        TEXT,
        created_at  INTEGER NOT NULL
    );
    CREATE TABLE people_group_member (
        group_id   TEXT NOT NULL REFERENCES people_group(id) ON DELETE CASCADE,
        person_id  TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
        PRIMARY KEY (group_id, person_id)
    );
    CREATE TABLE event_person (
        event_id   TEXT NOT NULL REFERENCES event(id) ON DELETE CASCADE,
        person_id  TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
        PRIMARY KEY (event_id, person_id)
    );
    CREATE TABLE event_group (
        event_id   TEXT NOT NULL REFERENCES event(id) ON DELETE CASCADE,
        group_id   TEXT NOT NULL REFERENCES people_group(id) ON DELETE CASCADE,
        PRIMARY KEY (event_id, group_id)
    );
    CREATE TABLE album (
        id                   TEXT PRIMARY KEY NOT NULL,
        name                 TEXT NOT NULL,
        event_id             TEXT REFERENCES event(id) ON DELETE SET NULL,
        latitude             REAL,
        longitude            REAL,
        place_location       TEXT,
        place_city           TEXT,
        place_region         TEXT,
        place_country        TEXT,
        location_precision   TEXT,
        created_at           INTEGER NOT NULL
    );
    CREATE TABLE album_picture (
        album_id    TEXT NOT NULL REFERENCES album(id) ON DELETE CASCADE,
        picture_id  TEXT NOT NULL REFERENCES picture(id) ON DELETE CASCADE,
        PRIMARY KEY (album_id, picture_id)
    );
    CREATE TABLE album_event (
        album_id  TEXT NOT NULL REFERENCES album(id) ON DELETE CASCADE,
        event_id  TEXT NOT NULL REFERENCES event(id) ON DELETE CASCADE,
        PRIMARY KEY (album_id, event_id)
    );
    CREATE TABLE profile_view (
        profile_id  TEXT NOT NULL REFERENCES user_profile(id) ON DELETE CASCADE,
        place       TEXT NOT NULL,
        mode        TEXT NOT NULL,
        PRIMARY KEY (profile_id, place)
    );",
    "ALTER TABLE version ADD COLUMN align_x REAL NOT NULL DEFAULT 0;
    ALTER TABLE version ADD COLUMN align_y REAL NOT NULL DEFAULT 0;
    ALTER TABLE version ADD COLUMN align_scale REAL NOT NULL DEFAULT 0;",
    // 11: family links (the tree) and places a person has lived
    "CREATE TABLE relationship (
        id                TEXT PRIMARY KEY NOT NULL,
        person_a          TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
        person_b          TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
        kind              TEXT NOT NULL,
        start_precision   TEXT,
        start_year        INTEGER,
        start_month       INTEGER,
        start_day         INTEGER,
        end_precision     TEXT,
        end_year          INTEGER,
        end_month         INTEGER,
        end_day           INTEGER,
        created_at        INTEGER NOT NULL,
        CHECK (person_a != person_b)
    );
    CREATE UNIQUE INDEX relationship_edge ON relationship(person_a, person_b, kind);
    CREATE INDEX relationship_b ON relationship(person_b);

    CREATE TABLE residence (
        id               TEXT PRIMARY KEY NOT NULL,
        person_id        TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
        date_precision   TEXT,
        date_year        INTEGER,
        date_month       INTEGER,
        date_day         INTEGER,
        place            TEXT NOT NULL,
        created_at       INTEGER NOT NULL
    );
    CREATE INDEX residence_person ON residence(person_id);",
    // 12: a finished import remembers which pictures came from which folder,
    // so album and event suggestions can be confirmed later.
    "CREATE TABLE import_batch (
        id         TEXT PRIMARY KEY NOT NULL,
        created_at INTEGER NOT NULL,
        phase      TEXT NOT NULL
    );
    CREATE TABLE import_source (
        batch_id  TEXT NOT NULL REFERENCES import_batch(id) ON DELETE CASCADE,
        source_id TEXT NOT NULL,
        name      TEXT NOT NULL,
        event_id  TEXT REFERENCES event(id) ON DELETE SET NULL,
        PRIMARY KEY (batch_id, source_id)
    );
    CREATE TABLE import_item (
        batch_id   TEXT NOT NULL REFERENCES import_batch(id) ON DELETE CASCADE,
        picture_id TEXT NOT NULL REFERENCES picture(id) ON DELETE CASCADE,
        source_id  TEXT NOT NULL,
        folder     TEXT NOT NULL,
        PRIMARY KEY (batch_id, picture_id)
    );
    CREATE INDEX import_item_batch ON import_item(batch_id);
    CREATE TABLE import_suggestion (
        id             TEXT PRIMARY KEY NOT NULL,
        batch_id       TEXT NOT NULL REFERENCES import_batch(id) ON DELETE CASCADE,
        source_id      TEXT NOT NULL,
        folder         TEXT NOT NULL,
        name           TEXT NOT NULL,
        role           TEXT NOT NULL,
        date_precision TEXT,
        date_year      INTEGER,
        date_month     INTEGER,
        date_day       INTEGER
    );
    CREATE UNIQUE INDEX import_suggestion_folder
        ON import_suggestion(batch_id, source_id, folder);",
    // 13: an album or event can carry a short description and a chosen cover picture.
    // A missing cover means the latest picture is shown.
    "ALTER TABLE event ADD COLUMN description TEXT;
    ALTER TABLE event ADD COLUMN cover_picture_id TEXT REFERENCES picture(id) ON DELETE SET NULL;
    ALTER TABLE album ADD COLUMN description TEXT;
    ALTER TABLE album ADD COLUMN cover_picture_id TEXT REFERENCES picture(id) ON DELETE SET NULL;",
    // 14: remembered preview sizes. Cards are albums and events; people is separate;
    // pictures is the gallery and the timeline.
    "ALTER TABLE user_profile ADD COLUMN card_size INTEGER NOT NULL DEFAULT 160;
    ALTER TABLE user_profile ADD COLUMN people_card_size INTEGER NOT NULL DEFAULT 140;
    ALTER TABLE user_profile ADD COLUMN picture_size INTEGER NOT NULL DEFAULT 180;",
    // 15: which tab an album or event opens on. Gallery, timeline, map, or people.
    "ALTER TABLE user_profile ADD COLUMN collection_tab TEXT NOT NULL DEFAULT 'gallery';",
    // 16: a partner link can record a marriage, a PACS, or no official union (NULL).
    "ALTER TABLE relationship ADD COLUMN union_kind TEXT;",
    // 17: tree wheel zoom. `cursor` zooms toward the pointer; `center` keeps the middle.
    "ALTER TABLE user_profile ADD COLUMN tree_zoom TEXT NOT NULL DEFAULT 'cursor';",
    // 18: which tree opens from the Family tree page. Full, hourglass, ancestors, or descendants.
    "ALTER TABLE user_profile ADD COLUMN tree_mode TEXT NOT NULL DEFAULT 'full';",
    // 19: how many generations a person's genealogy tree shows. Zero means everyone connected.
    "ALTER TABLE user_profile ADD COLUMN tree_depth INTEGER NOT NULL DEFAULT 2;",
    // 20: names already written in imported files, until the user adds or merges each person.
    "CREATE TABLE imported_name (
        id         TEXT PRIMARY KEY NOT NULL,
        batch_id   TEXT NOT NULL REFERENCES import_batch(id) ON DELETE CASCADE,
        raw_name   TEXT NOT NULL,
        person_id  TEXT REFERENCES person(id) ON DELETE SET NULL,
        resolved   INTEGER NOT NULL DEFAULT 0
    );
    CREATE UNIQUE INDEX imported_name_key ON imported_name(batch_id, raw_name);
    CREATE TABLE imported_name_picture (
        name_id    TEXT NOT NULL REFERENCES imported_name(id) ON DELETE CASCADE,
        picture_id TEXT NOT NULL REFERENCES picture(id) ON DELETE CASCADE,
        PRIMARY KEY (name_id, picture_id)
    );
    CREATE TABLE imported_region (
        id       TEXT PRIMARY KEY NOT NULL,
        name_id  TEXT NOT NULL REFERENCES imported_name(id) ON DELETE CASCADE,
        version_id TEXT NOT NULL REFERENCES version(id) ON DELETE CASCADE,
        x        REAL NOT NULL,
        y        REAL NOT NULL,
        width    REAL NOT NULL,
        height   REAL NOT NULL,
        face_id  TEXT REFERENCES face(id) ON DELETE SET NULL
    );",
    // 21: which tab a person's profile opens on.
    "ALTER TABLE user_profile ADD COLUMN profile_tab TEXT NOT NULL DEFAULT 'gallery';",
    // 22: sibling order on the family tree. `oldest` or `youngest` first.
    "ALTER TABLE user_profile ADD COLUMN sibling_order TEXT NOT NULL DEFAULT 'oldest';",
    // 23: Family tree page depth and Show panel defaults.
    "ALTER TABLE user_profile ADD COLUMN family_tree_depth INTEGER NOT NULL DEFAULT 3;
     ALTER TABLE user_profile ADD COLUMN tree_show_partners INTEGER NOT NULL DEFAULT 1;
     ALTER TABLE user_profile ADD COLUMN tree_show_partner_family INTEGER NOT NULL DEFAULT 0;
     ALTER TABLE user_profile ADD COLUMN tree_show_relatives_partners INTEGER NOT NULL DEFAULT 0;",
    // 24: default view for a person's genealogy tree tab.
    "ALTER TABLE user_profile ADD COLUMN profile_tree_mode TEXT NOT NULL DEFAULT 'hourglass';",
    // 25: show date and resolution on the picture in the viewer (H toggles).
    "ALTER TABLE user_profile ADD COLUMN viewer_show_hud INTEGER NOT NULL DEFAULT 1;",
];

pub fn schema_version() -> u32 {
    MIGRATIONS.len() as u32
}

pub fn open(path: &Path) -> Result<Connection> {
    let mut conn = Connection::open(path)?;
    configure(&conn)?;
    migrate(&mut conn)?;
    Ok(conn)
}

#[cfg(test)]
pub(crate) fn open_in_memory() -> Result<Connection> {
    let mut conn = Connection::open_in_memory()?;
    configure(&conn)?;
    migrate(&mut conn)?;
    Ok(conn)
}

fn configure(conn: &Connection) -> Result<()> {
    conn.pragma_update(None, "foreign_keys", "ON")?;
    conn.pragma_update(None, "journal_mode", "WAL")?;
    Ok(())
}

fn migrate(conn: &mut Connection) -> Result<()> {
    let current: u32 = conn.pragma_query_value(None, "user_version", |row| row.get(0))?;
    let target = schema_version();

    if current > target {
        return Err(CoreError::DatabaseTooNew {
            found: current,
            supported: target,
        });
    }
    if current == target {
        tracing::debug!(version = current, "database schema up to date");
        return Ok(());
    }

    for (index, sql) in MIGRATIONS.iter().enumerate().skip(current as usize) {
        let version = index as u32 + 1;
        let tx = conn.transaction()?;
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", version)?;
        tx.commit()?;
        tracing::info!(version, "applied database migration");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_bring_schema_to_latest_version() {
        let conn = open_in_memory().unwrap();
        let version: u32 = conn
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .unwrap();
        assert_eq!(version, schema_version());
    }

    #[test]
    fn reopening_is_idempotent() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("test.db");
        drop(open(&path).unwrap());
        assert!(open(&path).is_ok());
    }

    #[test]
    fn newer_database_is_rejected() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("test.db");
        let conn = Connection::open(&path).unwrap();
        conn.pragma_update(None, "user_version", schema_version() + 1)
            .unwrap();
        drop(conn);

        assert!(matches!(open(&path), Err(CoreError::DatabaseTooNew { .. })));
    }
}
