//! User profiles: several people using the same library, each with personal settings.
//! Profiles never own library data.

use std::str::FromStr;

use rusqlite::{Connection, ErrorCode, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{CoreError, Result};
use crate::time::now_unix;

pub const MAX_NAME_LEN: usize = 50;
pub const MAP_STRIP_MIN: i64 = 64;
pub const MAP_STRIP_MAX: i64 = 480;
pub const MAP_STRIP_DEFAULT: i64 = 112;
pub const PEOPLE_PANEL_WIDTH_MIN: i64 = 400;
pub const PEOPLE_PANEL_WIDTH_MAX: i64 = 720;
pub const PEOPLE_PANEL_WIDTH_DEFAULT: i64 = 520;
pub const FACE_REVIEW_SIZE_MIN: i64 = 48;
pub const FACE_REVIEW_SIZE_MAX: i64 = 120;
pub const FACE_REVIEW_SIZE_DEFAULT: i64 = 72;
pub const CARD_SIZE_MIN: i64 = 96;
pub const CARD_SIZE_MAX: i64 = 280;
pub const CARD_SIZE_DEFAULT: i64 = 160;
pub const PEOPLE_CARD_SIZE_DEFAULT: i64 = 140;
pub const PICTURE_SIZE_MIN: i64 = 96;
pub const PICTURE_SIZE_MAX: i64 = 320;
pub const PICTURE_SIZE_DEFAULT: i64 = 180;
pub const PICTURE_GAP_MIN: i64 = 0;
pub const PICTURE_GAP_MAX: i64 = 32;
pub const PICTURE_GAP_DEFAULT: i64 = 3;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    Light,
    Dark,
}

impl Theme {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Light => "light",
            Self::Dark => "dark",
        }
    }
}

impl FromStr for Theme {
    type Err = ();

    fn from_str(s: &str) -> std::result::Result<Self, ()> {
        match s {
            "light" => Ok(Self::Light),
            "dark" => Ok(Self::Dark),
            _ => Err(()),
        }
    }
}

/// Which base map a profile last chose. Remembered until they choose another.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MapStyle {
    Map,
    Satellite,
    Dark,
    Grey,
}

impl MapStyle {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Map => "map",
            Self::Satellite => "satellite",
            Self::Dark => "dark",
            Self::Grey => "grey",
        }
    }
}

impl FromStr for MapStyle {
    type Err = ();

    fn from_str(s: &str) -> std::result::Result<Self, ()> {
        match s {
            "map" => Ok(Self::Map),
            "satellite" => Ok(Self::Satellite),
            "dark" => Ok(Self::Dark),
            "grey" => Ok(Self::Grey),
            _ => Err(()),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Language {
    En,
    Fr,
    Es,
    It,
}

impl Language {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::En => "en",
            Self::Fr => "fr",
            Self::Es => "es",
            Self::It => "it",
        }
    }
}

impl FromStr for Language {
    type Err = ();

    fn from_str(s: &str) -> std::result::Result<Self, ()> {
        match s {
            "en" => Ok(Self::En),
            "fr" => Ok(Self::Fr),
            "es" => Ok(Self::Es),
            "it" => Ok(Self::It),
            _ => Err(()),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UserProfile {
    pub id: Uuid,
    pub name: String,
    /// `None` means "follow the system language".
    pub language: Option<Language>,
    pub theme: Theme,
    pub map_style: MapStyle,
    /// Height, in pixels, of the picture row under the map.
    pub map_strip_height: i64,
    /// Square preview size for the album and event lists.
    pub card_size: i64,
    /// Square preview size for the people list.
    pub people_card_size: i64,
    /// Thumbnail size in the gallery and the timeline.
    pub picture_size: i64,
    /// Gap, in pixels, between pictures in grids. Zero puts them edge to edge.
    pub picture_gap: i64,
    /// Tab shown when an album or an event is opened: gallery, timeline, map, or people.
    pub collection_tab: String,
    /// Tab shown when an album marked not on the timeline is opened.
    pub off_timeline_tab: String,
    /// `cursor` zooms the tree toward the pointer. `center` zooms the middle of the view.
    pub tree_zoom: String,
    /// The view the Family tree page opens on: full, hourglass, ancestors, or descendants.
    pub tree_mode: String,
    /// The view a person's genealogy tree tab opens on.
    pub profile_tree_mode: String,
    /// How many generations a person's genealogy tree shows. Zero means everyone connected.
    pub tree_depth: i64,
    /// Tab shown when a person's profile opens.
    pub profile_tab: String,
    /// Whether siblings on the tree are shown oldest first or youngest first.
    pub sibling_order: String,
    /// How many generations the Family tree page opens with. Zero means everyone connected.
    pub family_tree_depth: i64,
    /// Show spouses of people on the Family tree (Show panel default).
    pub tree_show_partners: bool,
    /// Show the centered person's partner's natal family (Show panel default).
    pub tree_show_partner_family: bool,
    /// Show each person's relationship to "me" on the family tree.
    pub tree_show_kinship: bool,
    /// Show date and resolution on the picture in the viewer.
    pub viewer_show_hud: bool,
    /// Open original + verso side by side when a verso exists.
    pub viewer_show_verso: bool,
    /// Group gallery pictures under day headers.
    pub gallery_group_by_date: bool,
    /// Start with the Undated tray collapsed.
    pub gallery_undated_collapsed: bool,
    /// Gallery sort field: `date` or `name` (file name).
    pub gallery_sort: String,
    /// Newest-first / Z–A when true.
    pub gallery_sort_desc: bool,
    /// Gallery layout: `grid` or `list`.
    pub gallery_layout: String,
    /// Show the favorite (primary) version in gallery grids. When off, grids show the original;
    /// the viewer still opens on the favorite.
    pub gallery_show_favorite: bool,
    /// Show person names on gallery hover previews (N). Separate from the viewer overlay.
    pub gallery_show_names: bool,
    /// People list grouping: `letter`, `groups`, or `none`.
    pub people_list_group: String,
    /// Show deceased people in the People list when not searching.
    pub people_show_deceased: bool,
    /// Albums list grouping: `year` or `none`.
    pub albums_list_group: String,
    /// Import batch image picker: `grid` or `list`.
    pub import_picker_layout: String,
    /// Width, in pixels, of the People side panel in the viewer.
    pub people_panel_width: i64,
    /// Square face crop size on suggestion / review rows.
    pub face_review_size: i64,
    /// Show times on a 24-hour clock. When off, times use a 12-hour clock.
    pub clock_24h: bool,
    /// `dayFirst` (29 October 2011) or `monthFirst` (October 29, 2011).
    pub date_order: String,
    pub created_at: i64,
    pub last_used_at: Option<i64>,
}

const GALLERY_SORTS: &[&str] = &["date", "name"];
const GALLERY_LAYOUTS: &[&str] = &["grid", "list"];
const PEOPLE_LIST_GROUPS: &[&str] = &["letter", "groups", "none"];
const ALBUMS_LIST_GROUPS: &[&str] = &["year", "none"];
const IMPORT_PICKER_LAYOUTS: &[&str] = &["grid", "list"];
const DATE_ORDERS: &[&str] = &["dayFirst", "monthFirst"];

const SELECT_COLUMNS: &str =
    "id, name, language, theme, created_at, last_used_at, map_style, map_strip_height,
     card_size, people_card_size, picture_size, collection_tab, tree_zoom, tree_mode,
     profile_tree_mode, tree_depth, profile_tab, sibling_order, family_tree_depth,
     tree_show_partners, tree_show_partner_family, viewer_show_hud, viewer_show_verso,
     gallery_group_by_date, gallery_undated_collapsed, gallery_sort, gallery_sort_desc,
     gallery_layout, gallery_show_favorite, gallery_show_names, people_list_group,
     people_show_deceased, albums_list_group, import_picker_layout, people_panel_width,
     face_review_size, tree_show_kinship, picture_gap, clock_24h, off_timeline_tab, date_order";

/// Trims the name and checks it is non-empty and not too long.
pub fn normalize_name(name: &str) -> Result<String> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.chars().count() > MAX_NAME_LEN {
        return Err(CoreError::InvalidProfileName);
    }
    Ok(trimmed.to_owned())
}

/// Most recently used first, then never-used profiles by name.
pub fn list(conn: &Connection) -> Result<Vec<UserProfile>> {
    let sql = format!(
        "SELECT {SELECT_COLUMNS} FROM user_profile
         ORDER BY last_used_at IS NULL, last_used_at DESC, name COLLATE NOCASE"
    );
    let mut stmt = conn.prepare(&sql)?;
    let profiles = stmt
        .query_map([], from_row)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(profiles)
}

pub fn get(conn: &Connection, id: Uuid) -> Result<UserProfile> {
    let sql = format!("SELECT {SELECT_COLUMNS} FROM user_profile WHERE id = ?1");
    conn.query_row(&sql, params![id.to_string()], from_row)
        .optional()?
        .ok_or(CoreError::ProfileNotFound(id))
}

pub fn create(conn: &Connection, name: &str) -> Result<UserProfile> {
    let name = normalize_name(name)?;
    let profile = UserProfile {
        id: Uuid::new_v4(),
        name,
        language: None,
        theme: Theme::Dark,
        map_style: MapStyle::Map,
        map_strip_height: MAP_STRIP_DEFAULT,
        card_size: CARD_SIZE_DEFAULT,
        people_card_size: PEOPLE_CARD_SIZE_DEFAULT,
        picture_size: PICTURE_SIZE_DEFAULT,
        picture_gap: PICTURE_GAP_DEFAULT,
        collection_tab: "gallery".to_owned(),
        off_timeline_tab: "gallery".to_owned(),
        tree_zoom: "cursor".to_owned(),
        tree_mode: "full".to_owned(),
        profile_tree_mode: "hourglass".to_owned(),
        tree_depth: 2,
        profile_tab: "gallery".to_owned(),
        sibling_order: "oldest".to_owned(),
        family_tree_depth: 3,
        tree_show_partners: true,
        tree_show_partner_family: false,
        tree_show_kinship: false,
        viewer_show_hud: true,
        viewer_show_verso: true,
        people_panel_width: PEOPLE_PANEL_WIDTH_DEFAULT,
        face_review_size: FACE_REVIEW_SIZE_DEFAULT,
        gallery_group_by_date: true,
        gallery_undated_collapsed: false,
        gallery_sort: "date".to_owned(),
        gallery_sort_desc: true,
        gallery_layout: "grid".to_owned(),
        gallery_show_favorite: true,
        gallery_show_names: false,
        people_list_group: "letter".to_owned(),
        people_show_deceased: false,
        albums_list_group: "year".to_owned(),
        import_picker_layout: "grid".to_owned(),
        clock_24h: true,
        date_order: "dayFirst".to_owned(),
        created_at: now_unix(),
        last_used_at: None,
    };
    conn.execute(
        "INSERT INTO user_profile
            (id, name, language, theme, map_style, map_strip_height, card_size, people_card_size, picture_size, created_at)
         VALUES (?1, ?2, NULL, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            profile.id.to_string(),
            profile.name,
            profile.theme.as_str(),
            profile.map_style.as_str(),
            profile.map_strip_height,
            profile.card_size,
            profile.people_card_size,
            profile.picture_size,
            profile.created_at
        ],
    )
    .map_err(map_name_conflict)?;
    tracing::info!(id = %profile.id, "user profile created");
    Ok(profile)
}

pub fn rename(conn: &Connection, id: Uuid, name: &str) -> Result<UserProfile> {
    let name = normalize_name(name)?;
    let changed = conn
        .execute(
            "UPDATE user_profile SET name = ?1 WHERE id = ?2",
            params![name, id.to_string()],
        )
        .map_err(map_name_conflict)?;
    ensure_found(changed, id)?;
    tracing::info!(%id, "user profile renamed");
    get(conn, id)
}

/// Removes the profile's personal settings only; library data is untouched.
pub fn delete(conn: &Connection, id: Uuid) -> Result<()> {
    let changed = conn.execute(
        "DELETE FROM user_profile WHERE id = ?1",
        params![id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, "user profile deleted");
    Ok(())
}

pub fn set_language(
    conn: &Connection,
    id: Uuid,
    language: Option<Language>,
) -> Result<UserProfile> {
    let changed = conn.execute(
        "UPDATE user_profile SET language = ?1 WHERE id = ?2",
        params![language.map(Language::as_str), id.to_string()],
    )?;
    ensure_found(changed, id)?;
    get(conn, id)
}

pub fn set_theme(conn: &Connection, id: Uuid, theme: Theme) -> Result<UserProfile> {
    let changed = conn.execute(
        "UPDATE user_profile SET theme = ?1 WHERE id = ?2",
        params![theme.as_str(), id.to_string()],
    )?;
    ensure_found(changed, id)?;
    get(conn, id)
}

pub fn set_map_style(conn: &Connection, id: Uuid, map_style: MapStyle) -> Result<UserProfile> {
    let changed = conn.execute(
        "UPDATE user_profile SET map_style = ?1 WHERE id = ?2",
        params![map_style.as_str(), id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, map_style = map_style.as_str(), "map style saved");
    get(conn, id)
}

pub fn set_map_strip_height(conn: &Connection, id: Uuid, height: i64) -> Result<UserProfile> {
    let height = height.clamp(MAP_STRIP_MIN, MAP_STRIP_MAX);
    let changed = conn.execute(
        "UPDATE user_profile SET map_strip_height = ?1 WHERE id = ?2",
        params![height, id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, height, "map picture row height saved");
    get(conn, id)
}

pub fn set_people_panel_width(conn: &Connection, id: Uuid, width: i64) -> Result<UserProfile> {
    let width = width.clamp(PEOPLE_PANEL_WIDTH_MIN, PEOPLE_PANEL_WIDTH_MAX);
    let changed = conn.execute(
        "UPDATE user_profile SET people_panel_width = ?1 WHERE id = ?2",
        params![width, id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, width, "people panel width saved");
    get(conn, id)
}

pub fn set_picture_gap(conn: &Connection, id: Uuid, gap: i64) -> Result<UserProfile> {
    let gap = gap.clamp(PICTURE_GAP_MIN, PICTURE_GAP_MAX);
    let changed = conn.execute(
        "UPDATE user_profile SET picture_gap = ?1 WHERE id = ?2",
        params![gap, id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, gap, "picture gap saved");
    get(conn, id)
}

pub fn set_clock_24h(conn: &Connection, id: Uuid, clock_24h: bool) -> Result<UserProfile> {
    let changed = conn.execute(
        "UPDATE user_profile SET clock_24h = ?1 WHERE id = ?2",
        params![if clock_24h { 1 } else { 0 }, id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, clock_24h, "clock format saved");
    get(conn, id)
}

pub fn set_date_order(conn: &Connection, id: Uuid, date_order: &str) -> Result<UserProfile> {
    if !DATE_ORDERS.contains(&date_order) {
        return Err(CoreError::InvalidDate);
    }
    let changed = conn.execute(
        "UPDATE user_profile SET date_order = ?1 WHERE id = ?2",
        params![date_order, id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, date_order, "date order saved");
    get(conn, id)
}

pub fn set_preview_size(conn: &Connection, id: Uuid, kind: &str, size: i64) -> Result<UserProfile> {
    let (column, min, max) = match kind {
        "cards" => ("card_size", CARD_SIZE_MIN, CARD_SIZE_MAX),
        "people" => ("people_card_size", CARD_SIZE_MIN, CARD_SIZE_MAX),
        "pictures" => ("picture_size", PICTURE_SIZE_MIN, PICTURE_SIZE_MAX),
        "faces" => (
            "face_review_size",
            FACE_REVIEW_SIZE_MIN,
            FACE_REVIEW_SIZE_MAX,
        ),
        _ => return Err(CoreError::InvalidName),
    };
    let size = size.clamp(min, max);
    let changed = conn.execute(
        &format!("UPDATE user_profile SET {column} = ?1 WHERE id = ?2"),
        params![size, id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, kind, size, "preview size saved");
    get(conn, id)
}

const COLLECTION_TABS: &[&str] = &["gallery", "timeline", "map", "people"];
const PROFILE_TABS: &[&str] = &[
    "gallery",
    "map",
    "timeline",
    "information",
    "tree",
    "people",
];

pub fn set_collection_tab(conn: &Connection, id: Uuid, tab: &str) -> Result<UserProfile> {
    if !COLLECTION_TABS.contains(&tab) {
        return Err(CoreError::InvalidName);
    }
    let changed = conn.execute(
        "UPDATE user_profile SET collection_tab = ?1 WHERE id = ?2",
        params![tab, id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, tab, "collection tab saved");
    get(conn, id)
}

pub fn set_off_timeline_tab(conn: &Connection, id: Uuid, tab: &str) -> Result<UserProfile> {
    if !COLLECTION_TABS.contains(&tab) {
        return Err(CoreError::InvalidName);
    }
    let changed = conn.execute(
        "UPDATE user_profile SET off_timeline_tab = ?1 WHERE id = ?2",
        params![tab, id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, tab, "off-timeline album tab saved");
    get(conn, id)
}

pub fn set_profile_tab(conn: &Connection, id: Uuid, tab: &str) -> Result<UserProfile> {
    if !PROFILE_TABS.contains(&tab) {
        return Err(CoreError::InvalidName);
    }
    let changed = conn.execute(
        "UPDATE user_profile SET profile_tab = ?1 WHERE id = ?2",
        params![tab, id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, tab, "profile tab saved");
    get(conn, id)
}

const TREE_ZOOMS: &[&str] = &["cursor", "center"];

pub fn set_tree_zoom(conn: &Connection, id: Uuid, zoom: &str) -> Result<UserProfile> {
    if !TREE_ZOOMS.contains(&zoom) {
        return Err(CoreError::InvalidName);
    }
    let changed = conn.execute(
        "UPDATE user_profile SET tree_zoom = ?1 WHERE id = ?2",
        params![zoom, id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, zoom, "tree zoom saved");
    get(conn, id)
}

const TREE_MODES: &[&str] = &["full", "hourglass", "ancestors", "descendants"];

pub fn set_tree_mode(conn: &Connection, id: Uuid, mode: &str) -> Result<UserProfile> {
    if !TREE_MODES.contains(&mode) {
        return Err(CoreError::InvalidName);
    }
    let changed = conn.execute(
        "UPDATE user_profile SET tree_mode = ?1 WHERE id = ?2",
        params![mode, id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, mode, "tree mode saved");
    get(conn, id)
}

pub fn set_profile_tree_mode(conn: &Connection, id: Uuid, mode: &str) -> Result<UserProfile> {
    if !TREE_MODES.contains(&mode) {
        return Err(CoreError::InvalidName);
    }
    let changed = conn.execute(
        "UPDATE user_profile SET profile_tree_mode = ?1 WHERE id = ?2",
        params![mode, id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, mode, "profile tree mode saved");
    get(conn, id)
}

const TREE_DEPTHS: &[i64] = &[0, 1, 2, 3, 4, 5, 6, 8];

pub fn set_tree_depth(conn: &Connection, id: Uuid, depth: i64) -> Result<UserProfile> {
    if !TREE_DEPTHS.contains(&depth) {
        return Err(CoreError::InvalidName);
    }
    let changed = conn.execute(
        "UPDATE user_profile SET tree_depth = ?1 WHERE id = ?2",
        params![depth, id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, depth, "tree depth saved");
    get(conn, id)
}

const SIBLING_ORDERS: &[&str] = &["oldest", "youngest"];

pub fn set_sibling_order(conn: &Connection, id: Uuid, order: &str) -> Result<UserProfile> {
    if !SIBLING_ORDERS.contains(&order) {
        return Err(CoreError::InvalidName);
    }
    let changed = conn.execute(
        "UPDATE user_profile SET sibling_order = ?1 WHERE id = ?2",
        params![order, id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, order, "sibling order saved");
    get(conn, id)
}

pub fn set_family_tree_depth(conn: &Connection, id: Uuid, depth: i64) -> Result<UserProfile> {
    if !TREE_DEPTHS.contains(&depth) {
        return Err(CoreError::InvalidName);
    }
    let changed = conn.execute(
        "UPDATE user_profile SET family_tree_depth = ?1 WHERE id = ?2",
        params![depth, id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, depth, "family tree depth saved");
    get(conn, id)
}

pub fn set_tree_show_partners(conn: &Connection, id: Uuid, show: bool) -> Result<UserProfile> {
    let changed = conn.execute(
        "UPDATE user_profile SET tree_show_partners = ?1 WHERE id = ?2",
        params![i64::from(show), id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, show, "tree show partners saved");
    get(conn, id)
}

pub fn set_tree_show_partner_family(
    conn: &Connection,
    id: Uuid,
    show: bool,
) -> Result<UserProfile> {
    let changed = conn.execute(
        "UPDATE user_profile SET tree_show_partner_family = ?1 WHERE id = ?2",
        params![i64::from(show), id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, show, "tree show partner family saved");
    get(conn, id)
}

pub fn set_tree_show_kinship(conn: &Connection, id: Uuid, show: bool) -> Result<UserProfile> {
    let changed = conn.execute(
        "UPDATE user_profile SET tree_show_kinship = ?1 WHERE id = ?2",
        params![i64::from(show), id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, show, "tree show kinship saved");
    get(conn, id)
}

pub fn set_viewer_show_hud(conn: &Connection, id: Uuid, show: bool) -> Result<UserProfile> {
    let changed = conn.execute(
        "UPDATE user_profile SET viewer_show_hud = ?1 WHERE id = ?2",
        params![i64::from(show), id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, show, "viewer show hud saved");
    get(conn, id)
}

pub fn set_viewer_show_verso(conn: &Connection, id: Uuid, show: bool) -> Result<UserProfile> {
    let changed = conn.execute(
        "UPDATE user_profile SET viewer_show_verso = ?1 WHERE id = ?2",
        params![i64::from(show), id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, show, "viewer show verso saved");
    get(conn, id)
}

pub fn set_gallery_group_by_date(conn: &Connection, id: Uuid, group: bool) -> Result<UserProfile> {
    let changed = conn.execute(
        "UPDATE user_profile SET gallery_group_by_date = ?1 WHERE id = ?2",
        params![i64::from(group), id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, group, "gallery group by date saved");
    get(conn, id)
}

pub fn set_gallery_undated_collapsed(
    conn: &Connection,
    id: Uuid,
    collapsed: bool,
) -> Result<UserProfile> {
    let changed = conn.execute(
        "UPDATE user_profile SET gallery_undated_collapsed = ?1 WHERE id = ?2",
        params![i64::from(collapsed), id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, collapsed, "gallery undated collapsed saved");
    get(conn, id)
}

pub fn set_gallery_sort(
    conn: &Connection,
    id: Uuid,
    sort: &str,
    descending: bool,
) -> Result<UserProfile> {
    if !GALLERY_SORTS.contains(&sort) {
        return Err(CoreError::InvalidName);
    }
    let changed = conn.execute(
        "UPDATE user_profile SET gallery_sort = ?1, gallery_sort_desc = ?2 WHERE id = ?3",
        params![sort, i64::from(descending), id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, sort, descending, "gallery sort saved");
    get(conn, id)
}

pub fn set_gallery_layout(conn: &Connection, id: Uuid, layout: &str) -> Result<UserProfile> {
    if !GALLERY_LAYOUTS.contains(&layout) {
        return Err(CoreError::InvalidName);
    }
    let changed = conn.execute(
        "UPDATE user_profile SET gallery_layout = ?1 WHERE id = ?2",
        params![layout, id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, layout, "gallery layout saved");
    get(conn, id)
}

pub fn set_gallery_show_favorite(conn: &Connection, id: Uuid, show: bool) -> Result<UserProfile> {
    let changed = conn.execute(
        "UPDATE user_profile SET gallery_show_favorite = ?1 WHERE id = ?2",
        params![i64::from(show), id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, show, "gallery show favorite saved");
    get(conn, id)
}

pub fn set_gallery_show_names(conn: &Connection, id: Uuid, show: bool) -> Result<UserProfile> {
    let changed = conn.execute(
        "UPDATE user_profile SET gallery_show_names = ?1 WHERE id = ?2",
        params![i64::from(show), id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, show, "gallery show names saved");
    get(conn, id)
}

pub fn set_people_list_group(conn: &Connection, id: Uuid, group: &str) -> Result<UserProfile> {
    if !PEOPLE_LIST_GROUPS.contains(&group) {
        return Err(CoreError::InvalidName);
    }
    let changed = conn.execute(
        "UPDATE user_profile SET people_list_group = ?1 WHERE id = ?2",
        params![group, id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, group, "people list group saved");
    get(conn, id)
}

pub fn set_people_show_deceased(conn: &Connection, id: Uuid, show: bool) -> Result<UserProfile> {
    let changed = conn.execute(
        "UPDATE user_profile SET people_show_deceased = ?1 WHERE id = ?2",
        params![i64::from(show), id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, show, "people show deceased saved");
    get(conn, id)
}

pub fn set_albums_list_group(conn: &Connection, id: Uuid, group: &str) -> Result<UserProfile> {
    if !ALBUMS_LIST_GROUPS.contains(&group) {
        return Err(CoreError::InvalidName);
    }
    let changed = conn.execute(
        "UPDATE user_profile SET albums_list_group = ?1 WHERE id = ?2",
        params![group, id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, group, "albums list group saved");
    get(conn, id)
}

pub fn set_import_picker_layout(conn: &Connection, id: Uuid, layout: &str) -> Result<UserProfile> {
    if !IMPORT_PICKER_LAYOUTS.contains(&layout) {
        return Err(CoreError::InvalidName);
    }
    let changed = conn.execute(
        "UPDATE user_profile SET import_picker_layout = ?1 WHERE id = ?2",
        params![layout, id.to_string()],
    )?;
    ensure_found(changed, id)?;
    tracing::info!(%id, layout, "import picker layout saved");
    get(conn, id)
}

/// People pinned for Favorites / quick access on the People list, newest pin first.
pub fn list_person_pins(conn: &Connection, profile_id: Uuid) -> Result<Vec<Uuid>> {
    get(conn, profile_id)?;
    let mut statement = conn.prepare(
        "SELECT person_id FROM profile_person_pin
         WHERE profile_id = ?1
         ORDER BY pinned_at DESC, person_id",
    )?;
    let rows = statement
        .query_map(params![profile_id.to_string()], |row| {
            let id: String = row.get(0)?;
            Uuid::parse_str(&id).map_err(|e| {
                rusqlite::Error::FromSqlConversionFailure(
                    0,
                    rusqlite::types::Type::Text,
                    Box::new(e),
                )
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

pub fn set_person_pin(
    conn: &Connection,
    profile_id: Uuid,
    person_id: Uuid,
    pinned: bool,
) -> Result<Vec<Uuid>> {
    get(conn, profile_id)?;
    let exists: Option<i64> = conn
        .query_row(
            "SELECT 1 FROM person WHERE id = ?1",
            params![person_id.to_string()],
            |row| row.get(0),
        )
        .optional()?;
    if exists.is_none() {
        return Err(CoreError::PersonNotFound(person_id));
    }
    if pinned {
        conn.execute(
            "INSERT INTO profile_person_pin (profile_id, person_id, pinned_at)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(profile_id, person_id) DO UPDATE SET pinned_at = excluded.pinned_at",
            params![profile_id.to_string(), person_id.to_string(), now_unix()],
        )?;
        tracing::info!(%profile_id, %person_id, "person pinned");
    } else {
        conn.execute(
            "DELETE FROM profile_person_pin WHERE profile_id = ?1 AND person_id = ?2",
            params![profile_id.to_string(), person_id.to_string()],
        )?;
        tracing::info!(%profile_id, %person_id, "person unpinned");
    }
    list_person_pins(conn, profile_id)
}

const VIEW_PLACES: &[&str] = &["gallery", "search", "album", "event", "person"];
const VIEW_MODES: &[&str] = &["grid", "map", "timeline"];

pub fn view_modes(
    conn: &Connection,
    id: Uuid,
) -> Result<std::collections::HashMap<String, String>> {
    get(conn, id)?;
    let mut statement =
        conn.prepare("SELECT place, mode FROM profile_view WHERE profile_id = ?1")?;
    let rows = statement
        .query_map(params![id.to_string()], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows.into_iter().collect())
}

pub fn set_view_mode(conn: &Connection, id: Uuid, place: &str, mode: &str) -> Result<()> {
    get(conn, id)?;
    if !VIEW_PLACES.contains(&place) || !VIEW_MODES.contains(&mode) {
        return Err(CoreError::InvalidName);
    }
    conn.execute(
        "INSERT INTO profile_view (profile_id, place, mode) VALUES (?1, ?2, ?3)
         ON CONFLICT(profile_id, place) DO UPDATE SET mode = excluded.mode",
        params![id.to_string(), place, mode],
    )?;
    tracing::info!(%id, place, mode, "picture view saved");
    Ok(())
}

pub fn mark_used(conn: &Connection, id: Uuid) -> Result<UserProfile> {
    let changed = conn.execute(
        "UPDATE user_profile SET last_used_at = ?1 WHERE id = ?2",
        params![now_unix(), id.to_string()],
    )?;
    ensure_found(changed, id)?;
    get(conn, id)
}

fn ensure_found(changed_rows: usize, id: Uuid) -> Result<()> {
    if changed_rows == 0 {
        return Err(CoreError::ProfileNotFound(id));
    }
    Ok(())
}

fn map_name_conflict(error: rusqlite::Error) -> CoreError {
    match error.sqlite_error_code() {
        Some(ErrorCode::ConstraintViolation) => CoreError::ProfileNameTaken,
        _ => CoreError::Database(error),
    }
}

fn from_row(row: &Row<'_>) -> rusqlite::Result<UserProfile> {
    let id: String = row.get(0)?;
    let language: Option<String> = row.get(2)?;
    let theme: String = row.get(3)?;
    let map_style: String = row.get(6)?;
    let height: i64 = row.get(7)?;
    let card_size: i64 = row.get(8)?;
    let people_card_size: i64 = row.get(9)?;
    let picture_size: i64 = row.get(10)?;
    let collection_tab: String = row.get(11)?;
    let tree_zoom: String = row.get(12)?;
    let tree_mode: String = row.get(13)?;
    let profile_tree_mode: String = row.get(14)?;
    let tree_depth: i64 = row.get(15)?;
    let profile_tab: String = row.get(16)?;
    let sibling_order: String = row.get(17)?;
    let family_tree_depth: i64 = row.get(18)?;
    let tree_show_partners: i64 = row.get(19)?;
    let tree_show_partner_family: i64 = row.get(20)?;
    let viewer_show_hud: i64 = row.get(21)?;
    let viewer_show_verso: i64 = row.get(22)?;
    let gallery_group_by_date: i64 = row.get(23)?;
    let gallery_undated_collapsed: i64 = row.get(24)?;
    let gallery_sort: String = row.get(25)?;
    let gallery_sort_desc: i64 = row.get(26)?;
    let gallery_layout: String = row.get(27)?;
    let gallery_show_favorite: i64 = row.get(28)?;
    let gallery_show_names: i64 = row.get(29)?;
    let people_list_group: String = row.get(30)?;
    let people_show_deceased: i64 = row.get(31)?;
    let albums_list_group: String = row.get(32)?;
    let import_picker_layout: String = row.get(33)?;
    let people_panel_width: i64 = row.get(34)?;
    let face_review_size: i64 = row.get(35)?;
    let tree_show_kinship: i64 = row.get(36)?;
    let picture_gap: i64 = row.get(37)?;
    let clock_24h: i64 = row.get(38)?;
    let off_timeline_tab: String = row.get(39)?;
    let date_order: String = row.get(40)?;
    Ok(UserProfile {
        id: Uuid::parse_str(&id).map_err(|e| {
            rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(e))
        })?,
        name: row.get(1)?,
        language: language.and_then(|l| l.parse().ok()),
        theme: theme.parse().unwrap_or(Theme::Dark),
        map_style: map_style.parse().unwrap_or(MapStyle::Map),
        map_strip_height: height.clamp(MAP_STRIP_MIN, MAP_STRIP_MAX),
        card_size: card_size.clamp(CARD_SIZE_MIN, CARD_SIZE_MAX),
        people_card_size: people_card_size.clamp(CARD_SIZE_MIN, CARD_SIZE_MAX),
        picture_size: picture_size.clamp(PICTURE_SIZE_MIN, PICTURE_SIZE_MAX),
        picture_gap: picture_gap.clamp(PICTURE_GAP_MIN, PICTURE_GAP_MAX),
        clock_24h: clock_24h != 0,
        date_order: if DATE_ORDERS.contains(&date_order.as_str()) {
            date_order
        } else {
            "dayFirst".to_owned()
        },
        collection_tab: if COLLECTION_TABS.contains(&collection_tab.as_str()) {
            collection_tab
        } else {
            "gallery".to_owned()
        },
        off_timeline_tab: if COLLECTION_TABS.contains(&off_timeline_tab.as_str()) {
            off_timeline_tab
        } else {
            "gallery".to_owned()
        },
        tree_zoom: if TREE_ZOOMS.contains(&tree_zoom.as_str()) {
            tree_zoom
        } else {
            "cursor".to_owned()
        },
        tree_mode: if TREE_MODES.contains(&tree_mode.as_str()) {
            tree_mode
        } else {
            "full".to_owned()
        },
        profile_tree_mode: if TREE_MODES.contains(&profile_tree_mode.as_str()) {
            profile_tree_mode
        } else {
            "hourglass".to_owned()
        },
        tree_depth: if TREE_DEPTHS.contains(&tree_depth) {
            tree_depth
        } else {
            2
        },
        profile_tab: if PROFILE_TABS.contains(&profile_tab.as_str()) {
            profile_tab
        } else {
            "gallery".to_owned()
        },
        sibling_order: if SIBLING_ORDERS.contains(&sibling_order.as_str()) {
            sibling_order
        } else {
            "oldest".to_owned()
        },
        family_tree_depth: if TREE_DEPTHS.contains(&family_tree_depth) {
            family_tree_depth
        } else {
            3
        },
        tree_show_partners: tree_show_partners != 0,
        tree_show_partner_family: tree_show_partner_family != 0,
        tree_show_kinship: tree_show_kinship != 0,
        viewer_show_hud: viewer_show_hud != 0,
        viewer_show_verso: viewer_show_verso != 0,
        gallery_group_by_date: gallery_group_by_date != 0,
        gallery_undated_collapsed: gallery_undated_collapsed != 0,
        gallery_sort: if GALLERY_SORTS.contains(&gallery_sort.as_str()) {
            gallery_sort
        } else {
            "date".to_owned()
        },
        gallery_sort_desc: gallery_sort_desc != 0,
        gallery_layout: if GALLERY_LAYOUTS.contains(&gallery_layout.as_str()) {
            gallery_layout
        } else {
            "grid".to_owned()
        },
        gallery_show_favorite: gallery_show_favorite != 0,
        gallery_show_names: gallery_show_names != 0,
        people_list_group: if PEOPLE_LIST_GROUPS.contains(&people_list_group.as_str()) {
            people_list_group
        } else {
            "letter".to_owned()
        },
        people_show_deceased: people_show_deceased != 0,
        albums_list_group: if ALBUMS_LIST_GROUPS.contains(&albums_list_group.as_str()) {
            albums_list_group
        } else {
            "year".to_owned()
        },
        import_picker_layout: if IMPORT_PICKER_LAYOUTS.contains(&import_picker_layout.as_str()) {
            import_picker_layout
        } else {
            "grid".to_owned()
        },
        people_panel_width: people_panel_width
            .clamp(PEOPLE_PANEL_WIDTH_MIN, PEOPLE_PANEL_WIDTH_MAX),
        face_review_size: face_review_size.clamp(FACE_REVIEW_SIZE_MIN, FACE_REVIEW_SIZE_MAX),
        created_at: row.get(4)?,
        last_used_at: row.get(5)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    #[test]
    fn normalize_name_trims_and_validates() {
        assert_eq!(normalize_name("  Tony ").unwrap(), "Tony");
        assert!(matches!(
            normalize_name("   "),
            Err(CoreError::InvalidProfileName)
        ));
        let too_long = "a".repeat(MAX_NAME_LEN + 1);
        assert!(matches!(
            normalize_name(&too_long),
            Err(CoreError::InvalidProfileName)
        ));
    }

    #[test]
    fn picture_gap_can_be_zero() {
        let conn = open_in_memory().unwrap();
        let profile = create(&conn, "Tony").unwrap();
        let saved = set_picture_gap(&conn, profile.id, 0).unwrap();
        assert_eq!(saved.picture_gap, 0);
        let clamped = set_picture_gap(&conn, profile.id, -4).unwrap();
        assert_eq!(clamped.picture_gap, PICTURE_GAP_MIN);
    }

    #[test]
    fn clock_defaults_to_24_hours() {
        let conn = open_in_memory().unwrap();
        let profile = create(&conn, "Tony").unwrap();
        assert!(profile.clock_24h);
        let saved = set_clock_24h(&conn, profile.id, false).unwrap();
        assert!(!saved.clock_24h);
    }

    #[test]
    fn date_order_defaults_to_day_first() {
        let conn = open_in_memory().unwrap();
        let profile = create(&conn, "Tony").unwrap();
        assert_eq!(profile.date_order, "dayFirst");
        let saved = set_date_order(&conn, profile.id, "monthFirst").unwrap();
        assert_eq!(saved.date_order, "monthFirst");
        assert!(set_date_order(&conn, profile.id, "yearFirst").is_err());
    }

    #[test]
    fn off_timeline_album_opens_on_gallery_by_default() {
        let conn = open_in_memory().unwrap();
        let profile = create(&conn, "Tony").unwrap();
        assert_eq!(profile.off_timeline_tab, "gallery");
        let saved = set_off_timeline_tab(&conn, profile.id, "people").unwrap();
        assert_eq!(saved.off_timeline_tab, "people");
        assert!(set_off_timeline_tab(&conn, profile.id, "grid").is_err());
    }

    #[test]
    fn new_profile_defaults_to_dark_theme_and_system_language() {
        let conn = open_in_memory().unwrap();
        let profile = create(&conn, "Tony").unwrap();
        assert_eq!(profile.theme, Theme::Dark);
        assert_eq!(profile.map_style, MapStyle::Map);
        assert_eq!(profile.map_strip_height, MAP_STRIP_DEFAULT);
        assert_eq!(profile.people_panel_width, PEOPLE_PANEL_WIDTH_DEFAULT);
        assert_eq!(profile.face_review_size, FACE_REVIEW_SIZE_DEFAULT);
        assert_eq!(profile.card_size, CARD_SIZE_DEFAULT);
        assert_eq!(profile.people_card_size, PEOPLE_CARD_SIZE_DEFAULT);
        assert_eq!(profile.picture_size, PICTURE_SIZE_DEFAULT);
        assert_eq!(profile.picture_gap, PICTURE_GAP_DEFAULT);
        assert_eq!(profile.collection_tab, "gallery");
        assert_eq!(profile.tree_zoom, "cursor");
        assert_eq!(profile.tree_mode, "full");
        assert_eq!(profile.profile_tree_mode, "hourglass");
        assert_eq!(profile.tree_depth, 2);
        assert_eq!(profile.profile_tab, "gallery");
        assert_eq!(profile.sibling_order, "oldest");
        assert_eq!(profile.family_tree_depth, 3);
        assert!(profile.tree_show_partners);
        assert!(!profile.tree_show_partner_family);
        assert!(!profile.tree_show_kinship);
        assert!(profile.viewer_show_hud);
        assert!(profile.viewer_show_verso);
        assert_eq!(profile.language, None);
        assert_eq!(get(&conn, profile.id).unwrap(), profile);
        let updated = set_collection_tab(&conn, profile.id, "people").unwrap();
        assert_eq!(updated.collection_tab, "people");
        assert!(set_collection_tab(&conn, profile.id, "grid").is_err());
        let zoomed = set_tree_zoom(&conn, profile.id, "center").unwrap();
        assert_eq!(zoomed.tree_zoom, "center");
        assert!(set_tree_zoom(&conn, profile.id, "pointer").is_err());
        let viewed = set_tree_mode(&conn, profile.id, "hourglass").unwrap();
        assert_eq!(viewed.tree_mode, "hourglass");
        assert!(set_tree_mode(&conn, profile.id, "cropped").is_err());
        let profile_view = set_profile_tree_mode(&conn, profile.id, "ancestors").unwrap();
        assert_eq!(profile_view.profile_tree_mode, "ancestors");
        assert!(set_profile_tree_mode(&conn, profile.id, "cropped").is_err());
        let deeper = set_tree_depth(&conn, profile.id, 0).unwrap();
        assert_eq!(deeper.tree_depth, 0);
        assert!(set_tree_depth(&conn, profile.id, 7).is_err());
        let opened = set_profile_tab(&conn, profile.id, "tree").unwrap();
        assert_eq!(opened.profile_tab, "tree");
        assert!(set_profile_tab(&conn, profile.id, "grid").is_err());
        let ordered = set_sibling_order(&conn, profile.id, "youngest").unwrap();
        assert_eq!(ordered.sibling_order, "youngest");
        assert!(set_sibling_order(&conn, profile.id, "middle").is_err());
        let page_depth = set_family_tree_depth(&conn, profile.id, 5).unwrap();
        assert_eq!(page_depth.family_tree_depth, 5);
        assert!(set_family_tree_depth(&conn, profile.id, 7).is_err());
        let hide_partners = set_tree_show_partners(&conn, profile.id, false).unwrap();
        assert!(!hide_partners.tree_show_partners);
        let kinship = set_tree_show_kinship(&conn, profile.id, true).unwrap();
        assert!(kinship.tree_show_kinship);
        let partner_family = set_tree_show_partner_family(&conn, profile.id, true).unwrap();
        assert!(partner_family.tree_show_partner_family);
        let hud = set_viewer_show_hud(&conn, profile.id, false).unwrap();
        assert!(!hud.viewer_show_hud);
        assert_eq!(profile.albums_list_group, "year");
        let albums_group = set_albums_list_group(&conn, profile.id, "none").unwrap();
        assert_eq!(albums_group.albums_list_group, "none");
        assert!(set_albums_list_group(&conn, profile.id, "letter").is_err());
    }

    #[test]
    fn duplicate_names_are_rejected_case_insensitively() {
        let conn = open_in_memory().unwrap();
        create(&conn, "Tony").unwrap();
        assert!(matches!(
            create(&conn, "tony"),
            Err(CoreError::ProfileNameTaken)
        ));
    }

    #[test]
    fn rename_to_existing_name_is_rejected() {
        let conn = open_in_memory().unwrap();
        create(&conn, "Tony").unwrap();
        let marie = create(&conn, "Marie").unwrap();
        assert!(matches!(
            rename(&conn, marie.id, "TONY"),
            Err(CoreError::ProfileNameTaken)
        ));
    }

    #[test]
    fn settings_are_updated_per_profile() {
        let conn = open_in_memory().unwrap();
        let tony = create(&conn, "Tony").unwrap();
        let marie = create(&conn, "Marie").unwrap();

        set_theme(&conn, tony.id, Theme::Light).unwrap();
        set_language(&conn, tony.id, Some(Language::Fr)).unwrap();
        set_map_style(&conn, tony.id, MapStyle::Satellite).unwrap();
        let saved = set_map_strip_height(&conn, tony.id, 10_000).unwrap();
        assert_eq!(saved.map_strip_height, MAP_STRIP_MAX);

        let tony = get(&conn, tony.id).unwrap();
        let marie = get(&conn, marie.id).unwrap();
        assert_eq!(
            (
                tony.theme,
                tony.language,
                tony.map_style,
                tony.map_strip_height
            ),
            (
                Theme::Light,
                Some(Language::Fr),
                MapStyle::Satellite,
                MAP_STRIP_MAX
            )
        );
        assert_eq!(
            (
                marie.theme,
                marie.language,
                marie.map_style,
                marie.map_strip_height
            ),
            (Theme::Dark, None, MapStyle::Map, MAP_STRIP_DEFAULT)
        );
    }

    #[test]
    fn list_puts_most_recently_used_first() {
        let conn = open_in_memory().unwrap();
        create(&conn, "Anna").unwrap();
        let zoe = create(&conn, "Zoe").unwrap();
        mark_used(&conn, zoe.id).unwrap();

        let names: Vec<_> = list(&conn).unwrap().into_iter().map(|p| p.name).collect();
        assert_eq!(names, ["Zoe", "Anna"]);
    }

    #[test]
    fn operations_on_missing_profile_fail() {
        let conn = open_in_memory().unwrap();
        let id = Uuid::new_v4();
        assert!(matches!(
            delete(&conn, id),
            Err(CoreError::ProfileNotFound(_))
        ));
        assert!(matches!(
            set_theme(&conn, id, Theme::Light),
            Err(CoreError::ProfileNotFound(_))
        ));
    }
}
