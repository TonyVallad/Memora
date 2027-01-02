//! SQLite connection setup and schema migrations.
//!
//! Migrations are applied in order and tracked with `PRAGMA user_version`. Never edit a
//! migration that has been released; add a new one instead.

use std::path::Path;
use std::thread;
use std::time::Duration;

use rusqlite::{Connection, ErrorCode};

use crate::error::{CoreError, Result};

const BUSY_TIMEOUT: Duration = Duration::from_millis(15_000);
const BUSY_RETRIES: u32 = 8;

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
    // 26: albums own folders (nested), picture home album, verso viewer default.
    "ALTER TABLE album ADD COLUMN parent_id TEXT REFERENCES album(id) ON DELETE SET NULL;
     ALTER TABLE album ADD COLUMN date_mode TEXT NOT NULL DEFAULT 'unknown';
     ALTER TABLE album ADD COLUMN start_precision TEXT;
     ALTER TABLE album ADD COLUMN start_year INTEGER;
     ALTER TABLE album ADD COLUMN start_month INTEGER;
     ALTER TABLE album ADD COLUMN start_day INTEGER;
     ALTER TABLE album ADD COLUMN end_precision TEXT;
     ALTER TABLE album ADD COLUMN end_year INTEGER;
     ALTER TABLE album ADD COLUMN end_month INTEGER;
     ALTER TABLE album ADD COLUMN end_day INTEGER;
     ALTER TABLE picture ADD COLUMN album_id TEXT REFERENCES album(id) ON DELETE SET NULL;
     CREATE INDEX picture_album ON picture(album_id);
     CREATE INDEX album_parent ON album(parent_id);
     ALTER TABLE user_profile ADD COLUMN viewer_show_verso INTEGER NOT NULL DEFAULT 1;
     UPDATE picture
        SET album_id = (
            SELECT ap.album_id FROM album_picture ap
             WHERE ap.picture_id = picture.id
             ORDER BY ap.album_id
             LIMIT 1
        )
      WHERE album_id IS NULL
        AND EXISTS (SELECT 1 FROM album_picture ap WHERE ap.picture_id = picture.id);",
    // 27: keep finished import batches for History; albums created per batch.
    "ALTER TABLE import_batch ADD COLUMN status TEXT NOT NULL DEFAULT 'active';
     CREATE TABLE import_batch_album (
         batch_id TEXT NOT NULL REFERENCES import_batch(id) ON DELETE CASCADE,
         album_id TEXT NOT NULL REFERENCES album(id) ON DELETE CASCADE,
         PRIMARY KEY (batch_id, album_id)
     );
     CREATE INDEX import_batch_album_album ON import_batch_album(album_id);",
    // 28: gallery chrome prefs (group by date, undated tray, sort, layout).
    "ALTER TABLE user_profile ADD COLUMN gallery_group_by_date INTEGER NOT NULL DEFAULT 1;
     ALTER TABLE user_profile ADD COLUMN gallery_undated_collapsed INTEGER NOT NULL DEFAULT 0;
     ALTER TABLE user_profile ADD COLUMN gallery_sort TEXT NOT NULL DEFAULT 'date';
     ALTER TABLE user_profile ADD COLUMN gallery_sort_desc INTEGER NOT NULL DEFAULT 1;
     ALTER TABLE user_profile ADD COLUMN gallery_layout TEXT NOT NULL DEFAULT 'grid';",
    // 29: show favorite (primary) version in gallery grids.
    "ALTER TABLE user_profile ADD COLUMN gallery_show_favorite INTEGER NOT NULL DEFAULT 1;",
    // 30: remember N for gallery hover name labels (separate from the viewer).
    "ALTER TABLE user_profile ADD COLUMN gallery_show_names INTEGER NOT NULL DEFAULT 0;",
    // 31: People list grouping, deceased filter, and per-profile pins.
    "ALTER TABLE user_profile ADD COLUMN people_list_group TEXT NOT NULL DEFAULT 'letter';
     ALTER TABLE user_profile ADD COLUMN people_show_deceased INTEGER NOT NULL DEFAULT 0;
     CREATE TABLE profile_person_pin (
         profile_id TEXT NOT NULL REFERENCES user_profile(id) ON DELETE CASCADE,
         person_id TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
         pinned_at INTEGER NOT NULL,
         PRIMARY KEY (profile_id, person_id)
     );
     CREATE INDEX profile_person_pin_person ON profile_person_pin(person_id);",
    // 32: Albums list grouping (by year or flat).
    "ALTER TABLE user_profile ADD COLUMN albums_list_group TEXT NOT NULL DEFAULT 'year';",
    // 33: Import batch image picker layout (grid or list).
    "ALTER TABLE user_profile ADD COLUMN import_picker_layout TEXT NOT NULL DEFAULT 'grid';",
    // 34: Viewer People panel width.
    "ALTER TABLE user_profile ADD COLUMN people_panel_width INTEGER NOT NULL DEFAULT 520;",
    // 35: Face crop size on suggestion / review rows.
    "ALTER TABLE user_profile ADD COLUMN face_review_size INTEGER NOT NULL DEFAULT 72;",
    // 36: albums can be left off timelines while their pictures still appear there.
    "ALTER TABLE album ADD COLUMN on_timeline INTEGER NOT NULL DEFAULT 1;",
    // 37: people confirmed in each album, rebuilt from face tags and home albums.
    "CREATE TABLE album_person (
         album_id TEXT NOT NULL REFERENCES album(id) ON DELETE CASCADE,
         person_id TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
         picture_count INTEGER NOT NULL,
         PRIMARY KEY (album_id, person_id)
     );
     CREATE INDEX album_person_person ON album_person(person_id);
     INSERT INTO album_person (album_id, person_id, picture_count)
     SELECT p.album_id, f.person_id, COUNT(DISTINCT p.id)
       FROM face f
       JOIN picture p ON p.id = f.picture_id
      WHERE f.status = 'confirmed'
        AND f.person_id IS NOT NULL
        AND p.album_id IS NOT NULL
      GROUP BY p.album_id, f.person_id;",
    // 38: relationship-to-me labels on the family tree, off until Settings turns them on.
    "ALTER TABLE user_profile ADD COLUMN tree_show_kinship INTEGER NOT NULL DEFAULT 0;",
    // 39: face boxes live on the original. Non-original versions are not scanned.
    "UPDATE version SET faces_scanned = 1 WHERE kind != 'original';
     UPDATE version SET is_primary = 0
      WHERE kind = 'verso' AND is_primary = 1;
     UPDATE version SET is_primary = 1
      WHERE kind = 'original'
        AND picture_id IN (
          SELECT picture_id FROM version GROUP BY picture_id HAVING SUM(is_primary) = 0
        );",
    // 40: two alignment points per version; a verso is not aligned.
    "ALTER TABLE version ADD COLUMN align_p1_x REAL;
     ALTER TABLE version ADD COLUMN align_p1_y REAL;
     ALTER TABLE version ADD COLUMN align_p2_x REAL;
     ALTER TABLE version ADD COLUMN align_p2_y REAL;
     UPDATE version SET align_x = 0, align_y = 0, align_scale = 0 WHERE kind = 'verso';",
    // 41: album membership, dates, covers, and tagged pictures, so lists do not rescan pictures.
    "ALTER TABLE album ADD COLUMN picture_count INTEGER NOT NULL DEFAULT 0;
     ALTER TABLE album ADD COLUMN subalbum_count INTEGER NOT NULL DEFAULT 0;
     ALTER TABLE album ADD COLUMN first_precision TEXT;
     ALTER TABLE album ADD COLUMN first_year INTEGER;
     ALTER TABLE album ADD COLUMN first_month INTEGER;
     ALTER TABLE album ADD COLUMN first_day INTEGER;
     ALTER TABLE album ADD COLUMN last_precision TEXT;
     ALTER TABLE album ADD COLUMN last_year INTEGER;
     ALTER TABLE album ADD COLUMN last_month INTEGER;
     ALTER TABLE album ADD COLUMN last_day INTEGER;
     ALTER TABLE album ADD COLUMN shown_cover_id TEXT;
     ALTER TABLE album ADD COLUMN cover_crop_key TEXT;
     ALTER TABLE person ADD COLUMN profile_crop_key TEXT;
     CREATE TABLE album_member (
         album_id TEXT NOT NULL REFERENCES album(id) ON DELETE CASCADE,
         picture_id TEXT NOT NULL REFERENCES picture(id) ON DELETE CASCADE,
         PRIMARY KEY (album_id, picture_id)
     );
     CREATE INDEX album_member_picture ON album_member(picture_id);
     CREATE TABLE album_person_picture (
         album_id TEXT NOT NULL REFERENCES album(id) ON DELETE CASCADE,
         person_id TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
         picture_id TEXT NOT NULL REFERENCES picture(id) ON DELETE CASCADE,
         PRIMARY KEY (album_id, person_id, picture_id)
     );
     CREATE INDEX album_person_picture_person ON album_person_picture(person_id, album_id);
     CREATE TABLE album_person_tree (
         album_id TEXT NOT NULL REFERENCES album(id) ON DELETE CASCADE,
         person_id TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
         picture_count INTEGER NOT NULL,
         PRIMARY KEY (album_id, person_id)
     );
     CREATE INDEX album_person_tree_person ON album_person_tree(person_id);
     CREATE TABLE person_loose_picture (
         person_id TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
         picture_id TEXT NOT NULL REFERENCES picture(id) ON DELETE CASCADE,
         PRIMARY KEY (person_id, picture_id)
     );
     CREATE TABLE album_cache_state (
         id INTEGER PRIMARY KEY CHECK (id = 1),
         built INTEGER NOT NULL
     );
     INSERT INTO album_cache_state (id, built) VALUES (1, 0);",
    // 42: import album plan, kept until dates are confirmed; optional album start and end times.
    "ALTER TABLE album ADD COLUMN start_time TEXT;
     ALTER TABLE album ADD COLUMN end_time TEXT;
     CREATE TABLE import_plan_album (
         id TEXT PRIMARY KEY NOT NULL,
         batch_id TEXT NOT NULL REFERENCES import_batch(id) ON DELETE CASCADE,
         name TEXT NOT NULL,
         parent_plan_id TEXT REFERENCES import_plan_album(id) ON DELETE SET NULL,
         parent_album_id TEXT REFERENCES album(id) ON DELETE SET NULL,
         existing_album_id TEXT REFERENCES album(id) ON DELETE SET NULL,
         created_album_id TEXT REFERENCES album(id) ON DELETE SET NULL,
         on_timeline INTEGER NOT NULL DEFAULT 1,
         latitude REAL,
         longitude REAL,
         location_precision TEXT,
         folder_start_precision TEXT,
         folder_start_year INTEGER,
         folder_start_month INTEGER,
         folder_start_day INTEGER,
         folder_end_precision TEXT,
         folder_end_year INTEGER,
         folder_end_month INTEGER,
         folder_end_day INTEGER,
         date_mode TEXT,
         start_precision TEXT,
         start_year INTEGER,
         start_month INTEGER,
         start_day INTEGER,
         end_precision TEXT,
         end_year INTEGER,
         end_month INTEGER,
         end_day INTEGER,
         start_time TEXT,
         end_time TEXT
     );
     CREATE INDEX import_plan_album_batch ON import_plan_album(batch_id);
     CREATE TABLE import_plan_picture (
         batch_id TEXT NOT NULL REFERENCES import_batch(id) ON DELETE CASCADE,
         picture_id TEXT NOT NULL REFERENCES picture(id) ON DELETE CASCADE,
         plan_album_id TEXT REFERENCES import_plan_album(id) ON DELETE SET NULL,
         PRIMARY KEY (batch_id, picture_id)
     );",
    // 43: gap between pictures in grids, remembered on the profile.
    "ALTER TABLE user_profile ADD COLUMN picture_gap INTEGER NOT NULL DEFAULT 3;",
    // 44: 24-hour clock, remembered on the profile.
    "ALTER TABLE user_profile ADD COLUMN clock_24h INTEGER NOT NULL DEFAULT 1;",
    // 45: tab opened for an album that is not on the timeline.
    "ALTER TABLE user_profile ADD COLUMN off_timeline_tab TEXT NOT NULL DEFAULT 'gallery';",
    // 46: import album file-date choices, kept until the album plan is applied.
    "ALTER TABLE import_plan_album ADD COLUMN clear_times INTEGER;
     ALTER TABLE import_plan_album ADD COLUMN file_date_mode TEXT;
     ALTER TABLE import_plan_album ADD COLUMN file_date_precision TEXT;
     ALTER TABLE import_plan_album ADD COLUMN file_date_year INTEGER;
     ALTER TABLE import_plan_album ADD COLUMN file_date_month INTEGER;
     ALTER TABLE import_plan_album ADD COLUMN file_date_day INTEGER;
     ALTER TABLE import_plan_picture ADD COLUMN force_precision TEXT;
     ALTER TABLE import_plan_picture ADD COLUMN force_year INTEGER;
     ALTER TABLE import_plan_picture ADD COLUMN force_month INTEGER;
     ALTER TABLE import_plan_picture ADD COLUMN force_day INTEGER;",
    // 47: videos live in their own library and share albums with pictures.
    "ALTER TABLE picture ADD COLUMN kind TEXT NOT NULL DEFAULT 'picture';",
    // 48: day-first or month-first dates, remembered on the profile.
    "ALTER TABLE user_profile ADD COLUMN date_order TEXT NOT NULL DEFAULT 'dayFirst';",
    // 49: rebuild the album cache, so an album without pictures shows a subalbum cover.
    "UPDATE album_cache_state SET built = 0;",
    // 50: pictures of an album and all its subalbums, each counted once.
    "ALTER TABLE album ADD COLUMN tree_picture_count INTEGER NOT NULL DEFAULT 0;
     UPDATE album_cache_state SET built = 0;",
];

pub fn schema_version() -> u32 {
    MIGRATIONS.len() as u32
}

pub fn open(path: &Path) -> Result<Connection> {
    retry_busy(|| {
        let mut conn = Connection::open(path)?;
        configure(&conn)?;
        migrate(&mut conn)?;
        Ok(conn)
    })
}

#[cfg(test)]
pub(crate) fn open_in_memory() -> Result<Connection> {
    let mut conn = Connection::open_in_memory()?;
    configure(&conn)?;
    migrate(&mut conn)?;
    Ok(conn)
}

fn configure(conn: &Connection) -> Result<()> {
    // Wait for a lock before changing the journal, which can itself need that lock.
    conn.busy_timeout(BUSY_TIMEOUT)?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    conn.pragma_update(None, "journal_mode", "WAL")?;
    Ok(())
}

/// True when SQLite could not take the database lock yet.
pub fn is_busy(error: &CoreError) -> bool {
    match error {
        CoreError::Database(rusqlite::Error::SqliteFailure(failure, _)) => {
            failure.code == ErrorCode::DatabaseBusy || failure.code == ErrorCode::DatabaseLocked
        }
        _ => false,
    }
}

/// Runs `op` again when the database is briefly locked.
pub fn retry_busy<T>(mut op: impl FnMut() -> Result<T>) -> Result<T> {
    let mut attempt = 0;
    loop {
        match op() {
            Ok(value) => return Ok(value),
            Err(error) if is_busy(&error) && attempt < BUSY_RETRIES => {
                attempt += 1;
                tracing::warn!(attempt, "database busy, retrying");
                thread::sleep(Duration::from_millis(40 * u64::from(attempt)));
            }
            Err(error) => return Err(error),
        }
    }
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

    fn busy_error() -> CoreError {
        CoreError::Database(rusqlite::Error::SqliteFailure(
            rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_BUSY),
            Some("database is locked".into()),
        ))
    }

    #[test]
    fn retry_busy_runs_again_after_a_lock() {
        let mut calls = 0;
        let value = retry_busy(|| {
            calls += 1;
            if calls < 3 {
                Err(busy_error())
            } else {
                Ok(calls)
            }
        })
        .unwrap();
        assert_eq!(value, 3);
    }

    #[test]
    fn retry_busy_stops_on_another_error() {
        let error = retry_busy(|| Err::<(), _>(CoreError::InvalidProfileName)).unwrap_err();
        assert!(matches!(error, CoreError::InvalidProfileName));
    }

    #[test]
    fn migrations_bring_schema_to_latest_version() {
        let conn = open_in_memory().unwrap();
        let version: u32 = conn
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .unwrap();
        assert_eq!(version, schema_version());
    }

    #[test]
    fn open_waits_for_a_lock() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("test.db");
        let holder = open(&path).unwrap();
        holder.execute_batch("BEGIN EXCLUSIVE;").unwrap();
        let started = std::time::Instant::now();
        let waiter = std::thread::spawn({
            let path = path.clone();
            move || open(&path)
        });
        std::thread::sleep(Duration::from_millis(200));
        holder.execute_batch("COMMIT;").unwrap();
        waiter.join().unwrap().unwrap();
        assert!(started.elapsed() >= Duration::from_millis(200));
        let timeout: i64 = open(&path)
            .unwrap()
            .pragma_query_value(None, "busy_timeout", |row| row.get(0))
            .unwrap();
        assert_eq!(timeout, BUSY_TIMEOUT.as_millis() as i64);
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
