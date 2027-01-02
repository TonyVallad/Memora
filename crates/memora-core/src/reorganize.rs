//! Compare on-disk paths to the album-owned layout and apply moves the user accepts.
//! Also used after date / album / import changes so files land in the right folder immediately.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::catalog;
use crate::dates::PartialDate;
use crate::error::{CoreError, Result};
use crate::layout::{self, AlbumDateMode};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReorganizeMove {
    pub picture_id: Uuid,
    pub from_path: String,
    pub to_path: String,
    pub reason: String,
    /// Name of the home album the picture belongs to, `None` when it has no album.
    pub album_name: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReorganizePlan {
    pub moves: Vec<ReorganizeMove>,
    pub conflicts: Vec<String>,
}

struct AlbumRow {
    id: Uuid,
    parent_id: Option<Uuid>,
    name: String,
    date_mode: AlbumDateMode,
    start: Option<PartialDate>,
    end: Option<PartialDate>,
    on_timeline: bool,
}

/// Builds the list of file moves needed so every version sits in its home album folder
/// (or the year / Undated folder when there is no album).
pub fn plan_reorganize(root: &Path, conn: &Connection) -> Result<ReorganizePlan> {
    plan_for_pictures(root, conn, None)
}

/// The layout is derived from the album dates, so a folder left behind by an album
/// range change is repaired by the scan itself when nothing blocks the move. What
/// remains (an album that cannot be placed, missing files) stays in the plan for the
/// user to decide.
pub fn repair_stale_folders(root: &Path, conn: &Connection) -> Result<Option<ReorganizePlan>> {
    let plan = plan_reorganize(root, conn)?;
    if plan.moves.is_empty() || !plan.conflicts.is_empty() {
        return Ok(None);
    }
    apply_reorganize(root, conn, &plan)?;
    tracing::info!(
        moves = plan.moves.len(),
        "stale folders repaired by the folder check"
    );
    Ok(Some(plan))
}

/// Moves only the given pictures (and their versions) to the expected folders.
pub fn reorganize_pictures(root: &Path, conn: &Connection, picture_ids: &[Uuid]) -> Result<u32> {
    if picture_ids.is_empty() {
        return Ok(0);
    }
    let plan = plan_for_pictures(root, conn, Some(picture_ids))?;
    if !plan.conflicts.is_empty() {
        tracing::warn!(
            conflicts = plan.conflicts.len(),
            "reorganize skipped due to conflicts"
        );
        return Err(CoreError::ReorganizeBlocked(plan.conflicts.join("; ")));
    }
    apply_reorganize(root, conn, &plan)
}

/// All pictures whose home album is `album_id` or a descendant of it.
pub fn reorganize_album_tree(root: &Path, conn: &Connection, album_id: Uuid) -> Result<u32> {
    let ids = pictures_in_album_tree(conn, album_id)?;
    reorganize_pictures(root, conn, &ids)
}

fn plan_for_pictures(
    root: &Path,
    conn: &Connection,
    only: Option<&[Uuid]>,
) -> Result<ReorganizePlan> {
    let _ = root;
    let albums = load_albums(conn)?;
    let album_by_id: HashMap<Uuid, &AlbumRow> = albums.iter().map(|a| (a.id, a)).collect();
    let first_dates = picture_edge_dates(conn, true)?;
    let last_dates = picture_edge_dates(conn, false)?;
    let mut moves = Vec::new();
    let mut conflicts = Vec::new();
    let filter: Option<HashSet<Uuid>> = only.map(|ids| ids.iter().copied().collect());

    let mut statement = conn.prepare(
        "SELECT p.id, p.album_id, p.date_precision, p.date_year, p.date_month, p.date_day,
                v.path
           FROM picture p
           JOIN version v ON v.picture_id = p.id
          ORDER BY p.id, v.is_primary DESC, v.created_at",
    )?;
    let rows = statement
        .query_map([], |row| {
            let album: Option<String> = row.get(1)?;
            Ok((
                parse_uuid(row.get(0)?)?,
                album
                    .map(|text| {
                        Uuid::parse_str(&text).map_err(|error| {
                            rusqlite::Error::FromSqlConversionFailure(
                                1,
                                rusqlite::types::Type::Text,
                                Box::new(error),
                            )
                        })
                    })
                    .transpose()?,
                catalog::date_from_row(row, 2)?,
                row.get::<_, String>(6)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut taken: HashSet<String> = rows.iter().map(|row| path_key(&row.3)).collect();
    for (picture_id, album_id, picture_date, path) in rows {
        if let Some(filter) = &filter
            && !filter.contains(&picture_id)
        {
            continue;
        }
        let folder = expected_folder(
            album_id,
            picture_date,
            &album_by_id,
            &first_dates,
            &last_dates,
            &mut conflicts,
        );
        let video = crate::video::relative_path(&path).is_some();
        let relative = crate::video::relative_path(&path).unwrap_or(&path);
        let file_name = relative.rsplit('/').next().unwrap_or(relative);
        let relative_to = if folder.is_empty() {
            file_name.to_owned()
        } else {
            format!("{folder}/{file_name}")
        };
        let to_path = if video {
            crate::video::stored_path(&relative_to)
        } else {
            relative_to
        };
        if to_path == path {
            continue;
        }
        let own_key = path_key(&path);
        let to_path = free_path(&to_path, |candidate| {
            let key = path_key(candidate);
            key != own_key && taken.contains(&key)
        });
        taken.insert(path_key(&to_path));
        let reason = match album_id {
            Some(_) => "home album folder".to_owned(),
            None => "year folder (no album)".to_owned(),
        };
        let album_name =
            album_id.and_then(|id| album_by_id.get(&id).map(|album| album.name.clone()));
        moves.push(ReorganizeMove {
            picture_id,
            from_path: path,
            to_path,
            reason,
            album_name,
        });
    }

    Ok(ReorganizePlan { moves, conflicts })
}

/// Windows treats names that differ only by case as the same file.
fn path_key(path: &str) -> String {
    path.to_lowercase()
}

/// The same stored path, with a counter in the file name when that path is taken.
fn free_path(path: &str, is_taken: impl Fn(&str) -> bool) -> String {
    let (folder, name) = path
        .rfind(['/', ':'])
        .map_or(("", path), |index| path.split_at(index + 1));
    let name =
        layout::unique_file_name(name, |candidate| is_taken(&format!("{folder}{candidate}")));
    format!("{folder}{name}")
}

/// A leftover sidecar also reserves its name, so it is not replaced or given to another picture.
fn name_in_use(file: &Path) -> bool {
    file.exists() || sidecar_path(file).exists()
}

/// Applies an accepted plan: moves files under the library and updates version paths.
/// Afterwards removes every empty folder under the library (including leftovers from
/// earlier moves that were not sources of this plan).
pub fn apply_reorganize(root: &Path, conn: &Connection, plan: &ReorganizePlan) -> Result<u32> {
    if !plan.conflicts.is_empty() {
        return Err(CoreError::ReorganizeBlocked(plan.conflicts.join("; ")));
    }
    let video_root = crate::settings::video_library(conn)?;
    let tx = conn.unchecked_transaction()?;
    let mut applied = 0u32;
    for item in &plan.moves {
        let Some(from) = media_file(root, video_root.as_deref(), &item.from_path) else {
            tracing::warn!(from = %item.from_path, "reorganize skipped a path outside the library");
            continue;
        };
        let Some(mut to) = media_file(root, video_root.as_deref(), &item.to_path) else {
            tracing::warn!(to = %item.to_path, "reorganize skipped a path outside the library");
            continue;
        };
        let mut to_path = item.to_path.clone();
        let media_root = if crate::video::relative_path(&item.from_path).is_some() {
            video_root.as_deref().unwrap_or(root)
        } else {
            root
        };
        if !from.is_file() {
            tracing::warn!(from = %item.from_path, "reorganize skipped missing file");
            continue;
        }
        if let Some(parent) = to.parent() {
            fs::create_dir_all(parent).map_err(|source| CoreError::Io {
                path: parent.to_path_buf(),
                source,
            })?;
        }
        if to != from && name_in_use(&to) {
            let parent = to.parent().unwrap_or(media_root);
            let name = to.file_name().and_then(|n| n.to_str()).unwrap_or("picture");
            let unique =
                layout::unique_file_name(name, |candidate| name_in_use(&parent.join(candidate)));
            to = parent.join(&unique);
            let stored = crate::video::relative_path(&item.to_path).unwrap_or(&item.to_path);
            let folder = stored
                .rsplit_once('/')
                .map(|(folder, _)| folder)
                .unwrap_or("");
            let relative = if folder.is_empty() {
                unique
            } else {
                format!("{folder}/{unique}")
            };
            to_path = if crate::video::relative_path(&item.to_path).is_some() {
                crate::video::stored_path(&relative)
            } else {
                relative
            };
        }
        if to != from {
            fs::rename(&from, &to).map_err(|source| CoreError::Io {
                path: from.clone(),
                source,
            })?;
            move_sidecar(&from, &to)?;
        }
        tx.execute(
            "UPDATE version SET path = ?1 WHERE path = ?2",
            params![to_path, item.from_path],
        )?;
        applied += 1;
    }
    tx.commit()?;
    prune_empty_library_folders(root);
    if let Some(video_root) = video_root.as_deref() {
        prune_empty_library_folders(video_root);
    }
    tracing::info!(applied, "library reorganized");
    Ok(applied)
}

fn media_file(root: &Path, video_root: Option<&Path>, stored: &str) -> Option<PathBuf> {
    if crate::video::relative_path(stored).is_some() {
        let video_root = video_root?;
        return crate::video::video_file(video_root, stored);
    }
    if stored.split('/').any(|part| part == ".." || part == ".") {
        return None;
    }
    Some(layout::library_path(root, stored))
}

fn expected_folder(
    album_id: Option<Uuid>,
    picture_date: Option<PartialDate>,
    albums: &HashMap<Uuid, &AlbumRow>,
    first_dates: &HashMap<Uuid, PartialDate>,
    last_dates: &HashMap<Uuid, PartialDate>,
    conflicts: &mut Vec<String>,
) -> String {
    let Some(album_id) = album_id else {
        return layout::loose_picture_folder(picture_date);
    };
    let Some(album) = albums.get(&album_id) else {
        conflicts.push(format!("picture album {album_id} is missing"));
        return layout::loose_picture_folder(picture_date);
    };
    let mut chain = Vec::new();
    let mut walk = Some(album_id);
    let mut guard = HashSet::new();
    while let Some(id) = walk {
        if !guard.insert(id) {
            conflicts.push(format!("album cycle involving {id}"));
            return layout::loose_picture_folder(picture_date);
        }
        let Some(row) = albums.get(&id) else {
            break;
        };
        chain.push(*row);
        walk = row.parent_id;
    }
    chain.reverse();
    let leaf = chain.last().copied().unwrap_or(*album);
    let name_only = chain.first().is_some_and(|root| !root.on_timeline);
    let ancestors: Vec<(String, Option<PartialDate>, Option<PartialDate>)> = chain
        .iter()
        .take(chain.len().saturating_sub(1))
        .map(|row| folder_dates(row, first_dates, last_dates))
        .collect();
    let (name, start, end) = folder_dates(leaf, first_dates, last_dates);
    layout::album_folder(&ancestors, &name, start, end, name_only)
}

fn folder_dates(
    row: &AlbumRow,
    first_dates: &HashMap<Uuid, PartialDate>,
    last_dates: &HashMap<Uuid, PartialDate>,
) -> (String, Option<PartialDate>, Option<PartialDate>) {
    let first = first_dates.get(&row.id).copied();
    let last = last_dates.get(&row.id).copied();
    (
        row.name.clone(),
        layout::album_effective_start(row.date_mode, row.start, first),
        layout::album_effective_end(row.date_mode, row.end, last),
    )
}

fn pictures_in_album_tree(conn: &Connection, album_id: Uuid) -> Result<Vec<Uuid>> {
    let albums = load_albums(conn)?;
    let mut subtree = HashSet::new();
    subtree.insert(album_id);
    let mut grew = true;
    while grew {
        grew = false;
        for row in &albums {
            if let Some(parent) = row.parent_id
                && subtree.contains(&parent)
                && subtree.insert(row.id)
            {
                grew = true;
            }
        }
    }
    let mut statement =
        conn.prepare("SELECT id, album_id FROM picture WHERE album_id IS NOT NULL")?;
    let rows = statement.query_map([], |row| {
        let album: String = row.get(1)?;
        Ok((parse_uuid(row.get(0)?)?, parse_uuid(album)?))
    })?;
    let mut ids = Vec::new();
    for row in rows {
        let (picture_id, home) = row?;
        if subtree.contains(&home) {
            ids.push(picture_id);
        }
    }
    Ok(ids)
}

fn load_albums(conn: &Connection) -> Result<Vec<AlbumRow>> {
    let mut statement = conn.prepare(
        "SELECT id, parent_id, name, date_mode,
                start_precision, start_year, start_month, start_day,
                end_precision, end_year, end_month, end_day, on_timeline
           FROM album",
    )?;
    let rows = statement
        .query_map([], |row| {
            let mode: String = row.get(3)?;
            let parent: Option<String> = row.get(1)?;
            Ok(AlbumRow {
                id: parse_uuid(row.get(0)?)?,
                parent_id: parent
                    .map(|text| {
                        Uuid::parse_str(&text).map_err(|error| {
                            rusqlite::Error::FromSqlConversionFailure(
                                1,
                                rusqlite::types::Type::Text,
                                Box::new(error),
                            )
                        })
                    })
                    .transpose()?,
                name: row.get(2)?,
                date_mode: AlbumDateMode::parse(&mode).unwrap_or(AlbumDateMode::Unknown),
                start: catalog::date_from_row(row, 4)?,
                end: catalog::date_from_row(row, 8)?,
                on_timeline: row.get::<_, i64>(12)? != 0,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

fn picture_edge_dates(conn: &Connection, first: bool) -> Result<HashMap<Uuid, PartialDate>> {
    let mut statement = conn.prepare(
        "SELECT album_id, date_precision, date_year, date_month, date_day
           FROM picture
          WHERE album_id IS NOT NULL AND date_precision IS NOT NULL
          ORDER BY album_id, sort_key",
    )?;
    let mut map = HashMap::new();
    let rows = statement.query_map([], |row| {
        Ok((parse_uuid(row.get(0)?)?, catalog::date_from_row(row, 1)?))
    })?;
    for row in rows {
        let (album_id, date) = row?;
        let Some(date) = date else {
            continue;
        };
        if first {
            map.entry(album_id).or_insert(date);
        } else {
            map.insert(album_id, date);
        }
    }
    Ok(map)
}

fn move_sidecar(from: &Path, to: &Path) -> Result<()> {
    let from_side = sidecar_path(from);
    if !from_side.is_file() {
        return Ok(());
    }
    let to_side = sidecar_path(to);
    if let Some(parent) = to_side.parent() {
        fs::create_dir_all(parent).map_err(|source| CoreError::Io {
            path: parent.to_path_buf(),
            source,
        })?;
    }
    fs::rename(&from_side, &to_side).map_err(|source| CoreError::Io {
        path: from_side,
        source,
    })?;
    Ok(())
}

fn sidecar_path(file: &Path) -> PathBuf {
    let mut name = file.file_name().map(|n| n.to_owned()).unwrap_or_default();
    name.push(".xmp");
    file.with_file_name(name)
}

pub fn remove_empty_folders(root: &Path, folder: &Path) {
    let mut current = Some(folder);
    while let Some(dir) = current.filter(|dir| *dir != root && dir.starts_with(root)) {
        if !dir.exists() {
            current = dir.parent();
            continue;
        }
        let empty = fs::read_dir(dir).is_ok_and(|mut entries| entries.next().is_none());
        if !empty || fs::remove_dir(dir).is_err() {
            return;
        }
        tracing::debug!(path = %dir.display(), "empty folder removed");
        current = dir.parent();
    }
}

/// Depth-first removal of every empty directory under the library root.
pub fn prune_empty_library_folders(root: &Path) {
    fn walk(root: &Path, dir: &Path) {
        let Ok(entries) = fs::read_dir(dir) else {
            return;
        };
        let children: Vec<PathBuf> = entries.flatten().map(|entry| entry.path()).collect();
        for child in &children {
            if child.is_dir() {
                walk(root, child);
            }
        }
        if dir == root {
            return;
        }
        let empty = fs::read_dir(dir).is_ok_and(|mut entries| entries.next().is_none());
        if empty && fs::remove_dir(dir).is_ok() {
            tracing::debug!(path = %dir.display(), "empty folder removed");
        }
    }
    if root.is_dir() {
        walk(root, root);
    }
}

pub(crate) fn parse_uuid(text: String) -> rusqlite::Result<Uuid> {
    Uuid::parse_str(&text).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(error))
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::formats::Format;
    use crate::metadata::PlaceName;

    fn insert_picture(conn: &mut Connection, path: &str, year: i32) -> Uuid {
        let date = PartialDate::day(year, 6, 1);
        let key = crate::layout::EventKey { date, label: None };
        let event_id = catalog::find_or_create_event(conn, &key, "2020").unwrap();
        let id = Uuid::new_v4();
        catalog::insert_picture(
            conn,
            &catalog::NewPicture {
                id,
                event_id,
                date,
                time: None,
                description: None,
                gps: None,
                place: &PlaceName::default(),
                camera_make: None,
                camera_model: None,
                keywords: &[],
                has_thumbnail: true,
            },
            &catalog::NewVersion {
                picture_id: id,
                path,
                format: Format::Jpeg,
                image_hash: "hash",
                file_hash: "hash",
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
        id
    }

    #[test]
    fn plan_names_the_home_album_of_each_move() {
        let mut conn = open_in_memory().unwrap();
        let album = crate::organize::create_album(&conn, "Trip").unwrap();
        let in_album = insert_picture(&mut conn, "loose/a.jpg", 2020);
        crate::organize::set_album_pictures(Path::new("."), &conn, album.id, &[in_album]).unwrap();
        insert_picture(&mut conn, "loose/b.jpg", 2021);

        let plan = plan_reorganize(Path::new("."), &conn).unwrap();
        let album_move = plan
            .moves
            .iter()
            .find(|m| m.from_path == "loose/a.jpg")
            .unwrap();
        assert_eq!(album_move.album_name.as_deref(), Some("Trip"));
        let loose_move = plan
            .moves
            .iter()
            .find(|m| m.from_path == "loose/b.jpg")
            .unwrap();
        assert_eq!(loose_move.album_name, None);
    }

    #[test]
    fn prune_removes_nested_empty_folders_and_keeps_files() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let keep = root.join("2023").join("keep");
        fs::create_dir_all(&keep).unwrap();
        fs::write(keep.join("a.jpg"), b"x").unwrap();
        let empty_nested = root.join("2019").join("2019-06 Trip").join("rolls");
        fs::create_dir_all(&empty_nested).unwrap();
        fs::create_dir_all(root.join("Undated").join("orphan")).unwrap();

        prune_empty_library_folders(root);

        assert!(keep.join("a.jpg").is_file());
        assert!(root.join("2023").is_dir());
        assert!(!root.join("2019").exists());
        assert!(!root.join("Undated").exists());
    }

    /// The album range shrank (a date edit), so the folder name the files sit in is
    /// stale; the folder check repairs it by itself instead of asking again.
    #[test]
    fn scan_repairs_a_stale_album_folder_by_itself() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let mut conn = open_in_memory().unwrap();
        let album = crate::organize::create_album(&conn, "Trip").unwrap();
        crate::organize::set_album_dates(root, &conn, album.id, "from_pictures", None, None)
            .unwrap();
        let old_folder = "2020/2020-06-01 - 2021-06-01 Trip";
        let a = insert_picture(&mut conn, &format!("{old_folder}/a.jpg"), 2020);
        let b = insert_picture(&mut conn, &format!("{old_folder}/b.jpg"), 2021);
        for name in ["a.jpg", "b.jpg"] {
            let path = root.join(old_folder).join(name);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(&path, b"x").unwrap();
        }
        crate::organize::set_album_pictures(root, &conn, album.id, &[a, b]).unwrap();
        // A date edit collapses the range, so the folder the files sit in is stale.
        conn.execute(
            "UPDATE picture SET date_year = 2020 WHERE id = ?1",
            params![b.to_string()],
        )
        .unwrap();

        assert!(repair_stale_folders(root, &conn).unwrap().is_some());

        let new_folder = "2020/2020-06-01 Trip";
        assert!(root.join(new_folder).join("a.jpg").is_file());
        assert!(root.join(new_folder).join("b.jpg").is_file());
        assert!(!root.join(old_folder).exists());
        assert!(plan_reorganize(root, &conn).unwrap().moves.is_empty());
    }

    #[test]
    fn pictures_with_the_same_name_are_all_kept_when_moved_together() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let mut conn = open_in_memory().unwrap();
        let album = crate::organize::create_album(&conn, "Trip").unwrap();
        crate::organize::set_album_dates(root, &conn, album.id, "from_pictures", None, None)
            .unwrap();
        let x = insert_picture(&mut conn, "old/a.jpg", 2020);
        let y = insert_picture(&mut conn, "other/a.jpg", 2020);
        conn.execute(
            "UPDATE picture SET album_id = ?1 WHERE id = ?2 OR id = ?3",
            params![album.id.to_string(), x.to_string(), y.to_string()],
        )
        .unwrap();
        for (folder, content) in [("old", b"x"), ("other", b"y")] {
            fs::create_dir_all(root.join(folder)).unwrap();
            fs::write(root.join(folder).join("a.jpg"), content).unwrap();
        }

        assert!(repair_stale_folders(root, &conn).unwrap().is_some());

        let folder = root.join("2020").join("2020-06-01 Trip");
        let mut contents = vec![
            fs::read(folder.join("a.jpg")).unwrap(),
            fs::read(folder.join("a (2).jpg")).unwrap(),
        ];
        contents.sort();
        assert_eq!(contents, vec![b"x".to_vec(), b"y".to_vec()]);
        assert!(plan_reorganize(root, &conn).unwrap().moves.is_empty());
    }

    #[test]
    fn a_picture_joining_an_album_never_replaces_a_file_already_there() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let mut conn = open_in_memory().unwrap();
        let album = crate::organize::create_album(&conn, "Trip").unwrap();
        crate::organize::set_album_dates(root, &conn, album.id, "from_pictures", None, None)
            .unwrap();
        let first = insert_picture(&mut conn, "one/a.jpg", 2020);
        let second = insert_picture(&mut conn, "two/a.jpg", 2020);
        for (folder, content) in [("one", b"x"), ("two", b"y")] {
            fs::create_dir_all(root.join(folder)).unwrap();
            fs::write(root.join(folder).join("a.jpg"), content).unwrap();
        }
        let folder = root.join("2020").join("2020-06-01 Trip");
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join("a (2).jpg.xmp"), b"leftover").unwrap();

        crate::organize::add_album_pictures(root, &conn, album.id, &[first]).unwrap();
        crate::organize::add_album_pictures(root, &conn, album.id, &[second]).unwrap();

        assert_eq!(fs::read(folder.join("a.jpg")).unwrap(), b"x");
        assert!(!folder.join("a (2).jpg").exists());
        assert_eq!(fs::read(folder.join("a (2).jpg.xmp")).unwrap(), b"leftover");
        let stored: String = conn
            .query_row(
                "SELECT path FROM version WHERE picture_id = ?1",
                params![second.to_string()],
                |row| row.get(0),
            )
            .unwrap();
        assert_ne!(stored, "2020/2020-06-01 Trip/a.jpg");
        assert_eq!(fs::read(root.join(stored)).unwrap(), b"y");
    }
}
