//! Family links, the tree around one person, and how two people are related.
//!
//! A parent link points from the parent (`person_a`) to the child (`person_b`).
//! Partner and sibling links are stored with the two ids in text order, so a pair
//! is recorded once. Siblings are also inferred when two people share a parent.
//! Nothing here is written into picture files.

use std::collections::{HashMap, HashSet, VecDeque};
use std::path::Path;

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::catalog;
use crate::dates::PartialDate;
use crate::error::{CoreError, Result};
use crate::people::{self, FaceBox, PersonDraft};
use crate::time::now_unix;

const MAX_DEPTH: u32 = 32;
const MAX_PLACE_LEN: usize = 120;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum RelationKind {
    Parent,
    AdoptiveParent,
    StepParent,
    Partner,
    Sibling,
    HalfSibling,
}

/// An official union, when the couple has one. Absent means partners with no recorded union.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum UnionKind {
    Marriage,
    Pacs,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum RelativeRole {
    Parent,
    Child,
    Partner,
    Sibling,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TreeMode {
    Ancestors,
    Descendants,
    Hourglass,
    /// Relatives within `depth` steps in every direction. `0` walks until the
    /// connected family ends.
    Full,
    Cropped,
}

/// Optional partners and in-law bloodlines around the centered person's line.
///
/// The base tree is the centered person's bloodline. Partners of people on that
/// line are included when `show_partners` is set. `of_center` adds each of those
/// partners' own bloodline (parents, siblings, aunts, uncles, nieces, nephews…).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartnerBloodlines {
    /// Bloodline of partners of the centered person (same reach as Full for them).
    #[serde(default)]
    pub of_center: bool,
    /// Partners (and co-parents) of people on the bloodline. On by default.
    #[serde(default = "default_true")]
    pub show_partners: bool,
}

fn default_true() -> bool {
    true
}

impl Default for PartnerBloodlines {
    fn default() -> Self {
        Self {
            of_center: false,
            show_partners: true,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RelativeRequest {
    pub focus_id: Uuid,
    pub other_id: Option<Uuid>,
    pub name: Option<String>,
    pub role: RelativeRole,
    pub kind: RelationKind,
    pub start: Option<PartialDate>,
    pub end: Option<PartialDate>,
    #[serde(default)]
    pub union_kind: Option<UnionKind>,
}

/// Changes the union recorded on an existing partner link.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartnershipUpdate {
    pub id: Uuid,
    pub union_kind: Option<UnionKind>,
    pub start: Option<PartialDate>,
}

/// How `to` is related to `from`. The UI translates `kind` and the counts.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Kinship {
    pub kind: String,
    /// Extra "greats": 0 is grand / aunt, 1 is great-grand / great-aunt.
    pub greats: u32,
    /// Cousin degree. 1 is a first cousin.
    pub degree: u32,
    pub removal: u32,
    pub side: Option<String>,
    pub half: bool,
    pub adoptive: bool,
    pub gender: Option<String>,
    /// The blood relationship a partner or in-law hangs on.
    pub through: Option<Box<Kinship>>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KinshipReport {
    pub kinship: Option<Kinship>,
    pub path: Vec<Uuid>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RelationshipView {
    pub id: Uuid,
    pub person_id: Uuid,
    pub role: String,
    pub start: Option<PartialDate>,
    pub end: Option<PartialDate>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TreePerson {
    pub id: Uuid,
    pub display_name: String,
    pub given_name: Option<String>,
    pub family_name: Option<String>,
    pub nicknames: Vec<String>,
    pub gender: Option<String>,
    pub birth_year: Option<i32>,
    pub death_year: Option<i32>,
    pub birth: Option<PartialDate>,
    pub death: Option<PartialDate>,
    pub avatar: Option<FaceBox>,
    pub picture_count: u32,
    pub kinship: Option<Kinship>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TreeLink {
    pub id: Uuid,
    pub from_id: Uuid,
    pub to_id: Uuid,
    pub kind: RelationKind,
    pub union_kind: Option<UnionKind>,
    pub union_year: Option<i32>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FamilyTree {
    pub focus_id: Option<Uuid>,
    pub people: Vec<TreePerson>,
    pub links: Vec<TreeLink>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LifeMarker {
    pub id: String,
    pub kind: String,
    pub name: Option<String>,
    pub date: Option<PartialDate>,
    pub end: Option<PartialDate>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Residence {
    pub id: Uuid,
    pub place: String,
    pub date: Option<PartialDate>,
}

#[derive(Clone, Copy)]
struct Reach {
    generation: u32,
    adoptive: bool,
    prev: Option<Uuid>,
    side: Option<Uuid>,
}

struct Link {
    id: Uuid,
    a: Uuid,
    b: Uuid,
    kind: RelationKind,
    start: Option<PartialDate>,
    end: Option<PartialDate>,
    union_kind: Option<UnionKind>,
}

struct Found {
    kinship: Kinship,
    path: Vec<Uuid>,
}

struct Brief {
    id: Uuid,
    display_name: String,
    given_name: Option<String>,
    family_name: Option<String>,
    nicknames: Vec<String>,
    gender: Option<String>,
    birth_year: Option<i32>,
    death_year: Option<i32>,
    birth: Option<PartialDate>,
    birth_place: Option<String>,
    death: Option<PartialDate>,
    death_place: Option<String>,
    profile_face: Option<Uuid>,
    picture_count: u32,
}

impl RelationKind {
    fn as_str(self) -> &'static str {
        match self {
            Self::Parent => "parent",
            Self::AdoptiveParent => "adoptive_parent",
            Self::StepParent => "step_parent",
            Self::Partner => "partner",
            Self::Sibling => "sibling",
            Self::HalfSibling => "half_sibling",
        }
    }

    fn parse(text: &str) -> Option<Self> {
        Some(match text {
            "parent" => Self::Parent,
            "adoptive_parent" => Self::AdoptiveParent,
            "step_parent" => Self::StepParent,
            "partner" => Self::Partner,
            "sibling" => Self::Sibling,
            "half_sibling" => Self::HalfSibling,
            _ => return None,
        })
    }

    fn directed(self) -> bool {
        matches!(self, Self::Parent | Self::AdoptiveParent | Self::StepParent)
    }

    fn blood_parent(self) -> bool {
        matches!(self, Self::Parent | Self::AdoptiveParent)
    }
}

impl UnionKind {
    fn as_str(self) -> &'static str {
        match self {
            Self::Marriage => "marriage",
            Self::Pacs => "pacs",
        }
    }

    fn parse(text: &str) -> Option<Self> {
        match text {
            "marriage" => Some(Self::Marriage),
            "pacs" => Some(Self::Pacs),
            _ => None,
        }
    }
}

/// Links `other` to `focus`. Creates `other` when only a name is given.
pub fn add_relative(root: &Path, conn: &mut Connection, request: RelativeRequest) -> Result<Uuid> {
    valid_role(request.role, request.kind)?;
    let other = match request.other_id {
        Some(id) => id,
        None => people::save_person(root, conn, None, draft_from_name(request.name.as_deref()))?.id,
    };
    if other == request.focus_id {
        return Err(CoreError::RelationshipInvalid);
    }
    let (first, second) = match request.role {
        RelativeRole::Parent => (other, request.focus_id),
        RelativeRole::Child => (request.focus_id, other),
        RelativeRole::Partner | RelativeRole::Sibling => (request.focus_id, other),
    };
    let link_id = connect(
        conn,
        first,
        second,
        request.kind,
        request.start,
        request.end,
    )?;
    if request.kind == RelationKind::Partner {
        store_union(conn, link_id, request.union_kind)?;
    }
    Ok(other)
}

/// Records one link. For a parent kind, `person_a` is the parent and `person_b` the child.
pub fn connect(
    conn: &Connection,
    person_a: Uuid,
    person_b: Uuid,
    kind: RelationKind,
    start: Option<PartialDate>,
    end: Option<PartialDate>,
) -> Result<Uuid> {
    if person_a == person_b {
        return Err(CoreError::RelationshipInvalid);
    }
    if let (Some(start), Some(end)) = (start, end)
        && end.sort_key(None) < start.sort_key(None)
    {
        return Err(CoreError::InvalidDate);
    }
    ensure_person(conn, person_a)?;
    ensure_person(conn, person_b)?;
    let links = load_links(conn)?;
    if kind.directed() && ancestor_of(&links, person_b, person_a) {
        return Err(CoreError::RelationshipCycle);
    }
    let (stored_a, stored_b) = stored_ends(person_a, person_b, kind);
    if links
        .iter()
        .any(|link| link.kind == kind && link.a == stored_a && link.b == stored_b)
    {
        return Err(CoreError::RelationshipExists);
    }
    let id = Uuid::new_v4();
    let (start_precision, start_year, start_month, start_day) = date_parts(start);
    let (end_precision, end_year, end_month, end_day) = date_parts(end);
    conn.execute(
        "INSERT INTO relationship (id, person_a, person_b, kind, start_precision, start_year,
            start_month, start_day, end_precision, end_year, end_month, end_day, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
        params![
            id.to_string(),
            stored_a.to_string(),
            stored_b.to_string(),
            kind.as_str(),
            start_precision,
            start_year,
            start_month,
            start_day,
            end_precision,
            end_year,
            end_month,
            end_day,
            now_unix(),
        ],
    )?;
    tracing::info!(%id, kind = kind.as_str(), "relationship added");
    Ok(id)
}

/// Records a marriage, a PACS, or no official union, and the year it started.
pub fn set_partnership(conn: &Connection, update: PartnershipUpdate) -> Result<()> {
    let links = load_links(conn)?;
    let Some(link) = links.iter().find(|link| link.id == update.id) else {
        return Err(CoreError::RelationshipInvalid);
    };
    if link.kind != RelationKind::Partner {
        return Err(CoreError::RelationshipInvalid);
    }
    if let (Some(start), Some(end)) = (update.start, link.end)
        && end.sort_key(None) < start.sort_key(None)
    {
        return Err(CoreError::InvalidDate);
    }
    let (precision, year, month, day) = date_parts(update.start);
    conn.execute(
        "UPDATE relationship
         SET union_kind = ?2, start_precision = ?3, start_year = ?4, start_month = ?5, start_day = ?6
         WHERE id = ?1",
        params![
            update.id.to_string(),
            update.union_kind.map(UnionKind::as_str),
            precision,
            year,
            month,
            day,
        ],
    )?;
    tracing::info!(id = %update.id, "partnership updated");
    Ok(())
}

fn store_union(conn: &Connection, id: Uuid, union_kind: Option<UnionKind>) -> Result<()> {
    conn.execute(
        "UPDATE relationship SET union_kind = ?2 WHERE id = ?1",
        params![id.to_string(), union_kind.map(UnionKind::as_str)],
    )?;
    Ok(())
}

pub fn remove_relationship(conn: &Connection, id: Uuid) -> Result<()> {
    let changed = conn.execute(
        "DELETE FROM relationship WHERE id = ?1",
        params![id.to_string()],
    )?;
    if changed == 0 {
        return Err(CoreError::RelationshipInvalid);
    }
    tracing::info!(%id, "relationship removed");
    Ok(())
}

pub fn relationships_of(conn: &Connection, person_id: Uuid) -> Result<Vec<RelationshipView>> {
    ensure_person(conn, person_id)?;
    let mut views = Vec::new();
    for link in load_links(conn)? {
        let Some(view) = view_for(&link, person_id) else {
            continue;
        };
        views.push(view);
    }
    Ok(views)
}

pub fn kinship_between(conn: &Connection, from: Uuid, to: Uuid) -> Result<KinshipReport> {
    ensure_person(conn, from)?;
    ensure_person(conn, to)?;
    let links = load_links(conn)?;
    let people = load_people(conn)?;
    let genders = gender_map(&people);
    let found = relate(from, to, &links, &genders);
    Ok(KinshipReport {
        kinship: found.as_ref().map(|item| item.kinship.clone()),
        path: found.map(|item| item.path).unwrap_or_default(),
    })
}

pub fn family_tree(
    conn: &Connection,
    focus: Uuid,
    mode: TreeMode,
    depth: u32,
    me: Option<Uuid>,
    bloodlines: PartnerBloodlines,
) -> Result<FamilyTree> {
    ensure_person(conn, focus)?;
    let links = load_links(conn)?;
    let people = load_people(conn)?;
    // Zero means the whole connected line (or, for Full, the whole connected family).
    let depth = if depth == 0 {
        MAX_DEPTH
    } else {
        depth.clamp(1, MAX_DEPTH)
    };
    let mut ids = HashSet::new();
    match mode {
        TreeMode::Ancestors => walk(focus, depth, &links, true, &mut ids),
        TreeMode::Descendants => walk(focus, depth, &links, false, &mut ids),
        TreeMode::Hourglass => {
            walk(focus, depth, &links, true, &mut ids);
            walk(focus, depth, &links, false, &mut ids);
            add_siblings(focus, &links, &mut ids);
        }
        TreeMode::Full => expand_family(focus, depth, &links, &mut ids),
        TreeMode::Cropped => {
            walk(focus, 2, &links, true, &mut ids);
            walk(focus, 1, &links, false, &mut ids);
            add_siblings(focus, &links, &mut ids);
        }
    }
    ids.insert(focus);
    if bloodlines.show_partners {
        add_partners(&links, &mut ids);
    }
    if bloodlines.of_center {
        add_partner_bloodlines(&[focus], depth, &links, &mut ids);
    }
    tracing::debug!(
        people = ids.len(),
        ?mode,
        partner_of_center = bloodlines.of_center,
        show_partners = bloodlines.show_partners,
        "family tree built"
    );
    tree_from(conn, focus, ids, &links, &people, me)
}

/// People tagged in the picture, the people who connect them, and the path to "me".
pub fn picture_family(conn: &Connection, picture_id: Uuid, me: Option<Uuid>) -> Result<FamilyTree> {
    ensure_picture(conn, picture_id)?;
    let tagged = tagged_people(conn, picture_id)?;
    let links = load_links(conn)?;
    let people = load_people(conn)?;
    let genders = gender_map(&people);
    let mut seeds = tagged.clone();
    if let Some(me) = me {
        seeds.push(me);
    }
    let mut ids = HashSet::new();
    for person in &seeds {
        ids.insert(*person);
    }
    for left in 0..seeds.len() {
        for right in (left + 1)..seeds.len() {
            if let Some(found) = relate(seeds[left], seeds[right], &links, &genders) {
                ids.extend(found.path);
            }
        }
    }
    let focus = me
        .filter(|id| ids.contains(id))
        .or_else(|| tagged.first().copied());
    tracing::debug!(picture = %picture_id, people = ids.len(), "picture family built");
    match focus {
        Some(focus) => tree_from(conn, focus, ids, &links, &people, me),
        None => Ok(FamilyTree {
            focus_id: None,
            people: Vec::new(),
            links: Vec::new(),
        }),
    }
}

pub fn life_markers(conn: &Connection, person_id: Uuid) -> Result<Vec<LifeMarker>> {
    ensure_person(conn, person_id)?;
    let people = load_people(conn)?;
    let Some(person) = people.iter().find(|item| item.id == person_id) else {
        return Err(CoreError::PersonNotFound(person_id));
    };
    let mut markers = Vec::new();
    if person.birth.is_some() || person.birth_place.is_some() {
        markers.push(LifeMarker {
            id: format!("birth:{person_id}"),
            kind: "birth".into(),
            name: person.birth_place.clone(),
            date: person.birth,
            end: None,
        });
    }
    if person.death.is_some() || person.death_place.is_some() {
        markers.push(LifeMarker {
            id: format!("death:{person_id}"),
            kind: "death".into(),
            name: person.death_place.clone(),
            date: person.death,
            end: None,
        });
    }
    for link in load_links(conn)? {
        push_link_markers(&mut markers, &link, person_id, &people);
    }
    for residence in residences(conn, person_id)? {
        markers.push(LifeMarker {
            id: format!("move:{}", residence.id),
            kind: "move".into(),
            name: Some(residence.place),
            date: residence.date,
            end: None,
        });
    }
    markers.extend(assigned_events(conn, person_id)?);
    Ok(markers)
}

pub fn residences(conn: &Connection, person_id: Uuid) -> Result<Vec<Residence>> {
    ensure_person(conn, person_id)?;
    let mut statement = conn.prepare(
        "SELECT id, place, date_precision, date_year, date_month, date_day
         FROM residence WHERE person_id = ?1 ORDER BY date_year, place",
    )?;
    let rows = statement.query_map(params![person_id.to_string()], |row| {
        Ok(Residence {
            id: uuid_at(row, 0)?,
            place: row.get(1)?,
            date: catalog::date_from_row(row, 2)?,
        })
    })?;
    rows.collect::<rusqlite::Result<_>>()
        .map_err(CoreError::from)
}

pub fn add_residence(
    conn: &Connection,
    person_id: Uuid,
    place: &str,
    date: Option<PartialDate>,
) -> Result<Residence> {
    ensure_person(conn, person_id)?;
    let place = clean_place(place).ok_or(CoreError::InvalidName)?;
    let id = Uuid::new_v4();
    let (precision, year, month, day) = date_parts(date);
    conn.execute(
        "INSERT INTO residence (id, person_id, date_precision, date_year, date_month, date_day, place, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            id.to_string(),
            person_id.to_string(),
            precision,
            year,
            month,
            day,
            place,
            now_unix(),
        ],
    )?;
    tracing::info!(%person_id, "residence added");
    Ok(Residence { id, place, date })
}

pub fn remove_residence(conn: &Connection, id: Uuid) -> Result<()> {
    let changed = conn.execute(
        "DELETE FROM residence WHERE id = ?1",
        params![id.to_string()],
    )?;
    if changed == 0 {
        return Err(CoreError::InvalidName);
    }
    tracing::info!(%id, "residence removed");
    Ok(())
}

pub fn export_gedcom(conn: &Connection, destination: &Path) -> Result<()> {
    let text = gedcom_document(conn)?;
    if let Some(parent) = destination.parent()
        && !parent.as_os_str().is_empty()
        && !parent.is_dir()
    {
        return Err(CoreError::io(
            destination,
            std::io::Error::new(std::io::ErrorKind::NotFound, "folder not found"),
        ));
    }
    std::fs::write(destination, &text).map_err(|error| CoreError::io(destination, error))?;
    tracing::info!(bytes = text.len(), "gedcom exported");
    tracing::debug!(path = %destination.display(), "gedcom file");
    Ok(())
}

fn gedcom_document(conn: &Connection) -> Result<String> {
    let mut people = load_people(conn)?;
    people.sort_by(|left, right| {
        left.display_name
            .to_lowercase()
            .cmp(&right.display_name.to_lowercase())
            .then(left.id.cmp(&right.id))
    });
    let links = load_links(conn)?;
    let mut xref = HashMap::new();
    for (index, person) in people.iter().enumerate() {
        xref.insert(person.id, format!("@I{}@", index + 1));
    }
    let genders: HashMap<Uuid, Option<String>> = gender_map(&people);
    let mut lines = vec![
        "0 HEAD".into(),
        "1 SOUR Memora".into(),
        "1 GEDC".into(),
        "2 VERS 5.5.1".into(),
        "2 FORM LINEAGE-LINKED".into(),
        "1 CHAR UTF-8".into(),
    ];
    for person in &people {
        let id = &xref[&person.id];
        lines.push(format!("0 {id} INDI"));
        lines.push(format!("1 NAME {}", gedcom_name(person)));
        lines.push(format!("1 SEX {}", gedcom_sex(person.gender.as_deref())));
        push_event(
            &mut lines,
            "BIRT",
            person.birth,
            person.birth_place.as_deref(),
        );
        push_event(
            &mut lines,
            "DEAT",
            person.death,
            person.death_place.as_deref(),
        );
    }
    lines.extend(gedcom_families(&links, &genders, &xref));
    lines.push("0 TRLR".into());
    Ok(lines.join("\n") + "\n")
}

fn gedcom_families(
    links: &[Link],
    genders: &HashMap<Uuid, Option<String>>,
    xref: &HashMap<Uuid, String>,
) -> Vec<String> {
    let mut families: Vec<GedcomFamily> = Vec::new();
    let mut placed: HashSet<(Uuid, Uuid)> = HashSet::new();
    for link in links
        .iter()
        .filter(|link| link.kind == RelationKind::Partner)
    {
        let (left, right) = spouses(link.a, link.b, genders);
        let parents = [left, right].into_iter().flatten().collect::<Vec<_>>();
        let children = shared_children(&parents, links);
        for child in &children {
            for parent in &parents {
                placed.insert((*parent, *child));
            }
        }
        families.push(GedcomFamily {
            left,
            right,
            union_kind: link.union_kind,
            union_date: link.start,
            ended: link.end,
            children,
        });
    }
    let mut singles: HashMap<Uuid, Vec<(Uuid, RelationKind)>> = HashMap::new();
    for link in links.iter().filter(|link| link.kind.directed()) {
        if placed.contains(&(link.a, link.b)) {
            continue;
        }
        singles.entry(link.a).or_default().push((link.b, link.kind));
    }
    for (parent, children) in singles {
        families.push(GedcomFamily {
            left: spouse_side(parent, genders),
            right: spouse_other(parent, genders),
            union_kind: None,
            union_date: None,
            ended: None,
            children: children.into_iter().map(|(id, _)| id).collect(),
        });
    }
    remember_sibling_families(links, &mut families);
    let mut lines = Vec::new();
    for (index, family) in families.iter().enumerate() {
        lines.push(format!("0 @F{}@ FAM", index + 1));
        if let Some(id) = family.left {
            lines.push(format!("1 HUSB {}", xref[&id]));
        }
        if let Some(id) = family.right {
            lines.push(format!("1 WIFE {}", xref[&id]));
        }
        match family.union_kind {
            Some(UnionKind::Marriage) => {
                lines.push("1 MARR".into());
                if let Some(date) = family.union_date {
                    lines.push(format!("2 DATE {}", gedcom_date(date)));
                }
            }
            Some(UnionKind::Pacs) => {
                lines.push("1 EVEN".into());
                lines.push("2 TYPE PACS".into());
                if let Some(date) = family.union_date {
                    lines.push(format!("2 DATE {}", gedcom_date(date)));
                }
            }
            None => {}
        }
        if let Some(date) = family.ended {
            lines.push("1 DIV".into());
            lines.push(format!("2 DATE {}", gedcom_date(date)));
        }
        let parents = [family.left, family.right]
            .into_iter()
            .flatten()
            .collect::<Vec<_>>();
        for child in &family.children {
            lines.push(format!("1 CHIL {}", xref[child]));
            if let Some(pedi) = pedi(*child, &parents, links) {
                lines.push(format!("2 PEDI {pedi}"));
            }
        }
    }
    lines
}

struct GedcomFamily {
    left: Option<Uuid>,
    right: Option<Uuid>,
    union_kind: Option<UnionKind>,
    union_date: Option<PartialDate>,
    ended: Option<PartialDate>,
    children: Vec<Uuid>,
}

fn shared_children(parents: &[Uuid], links: &[Link]) -> Vec<Uuid> {
    if parents.is_empty() {
        return Vec::new();
    }
    let mut counts: HashMap<Uuid, usize> = HashMap::new();
    for link in links.iter().filter(|link| link.kind.directed()) {
        if parents.contains(&link.a) {
            *counts.entry(link.b).or_default() += 1;
        }
    }
    let mut children: Vec<Uuid> = counts
        .into_iter()
        .filter(|(_, count)| *count == parents.len())
        .map(|(id, _)| id)
        .collect();
    children.sort();
    children
}

fn remember_sibling_families(links: &[Link], families: &mut Vec<GedcomFamily>) {
    let mut groups: Vec<HashSet<Uuid>> = Vec::new();
    for link in links
        .iter()
        .filter(|link| matches!(link.kind, RelationKind::Sibling | RelationKind::HalfSibling))
    {
        if links
            .iter()
            .any(|other| other.kind.directed() && (other.b == link.a || other.b == link.b))
        {
            continue;
        }
        let found = groups
            .iter_mut()
            .find(|group| group.contains(&link.a) || group.contains(&link.b));
        match found {
            Some(group) => {
                group.insert(link.a);
                group.insert(link.b);
            }
            None => {
                groups.push(HashSet::from([link.a, link.b]));
            }
        }
    }
    for group in groups {
        let mut children: Vec<Uuid> = group.into_iter().collect();
        children.sort();
        families.push(GedcomFamily {
            left: None,
            right: None,
            union_kind: None,
            union_date: None,
            ended: None,
            children,
        });
    }
}

fn pedi(child: Uuid, parents: &[Uuid], links: &[Link]) -> Option<&'static str> {
    let kinds: Vec<RelationKind> = links
        .iter()
        .filter(|link| link.b == child && parents.contains(&link.a) && link.kind.directed())
        .map(|link| link.kind)
        .collect();
    if kinds.contains(&RelationKind::Parent) {
        return None;
    }
    if kinds.contains(&RelationKind::AdoptiveParent) {
        return Some("adopted");
    }
    if kinds.contains(&RelationKind::StepParent) {
        return Some("step");
    }
    None
}

fn spouses(
    a: Uuid,
    b: Uuid,
    genders: &HashMap<Uuid, Option<String>>,
) -> (Option<Uuid>, Option<Uuid>) {
    match (sex_of(genders, a), sex_of(genders, b)) {
        (Some("M"), Some("F")) => (Some(a), Some(b)),
        (Some("F"), Some("M")) => (Some(b), Some(a)),
        (Some("M"), _) => (Some(a), Some(b)),
        (_, Some("M")) => (Some(b), Some(a)),
        (Some("F"), _) => (Some(b), Some(a)),
        _ => (Some(ordered(a, b).0), Some(ordered(a, b).1)),
    }
}

fn spouse_side(person: Uuid, genders: &HashMap<Uuid, Option<String>>) -> Option<Uuid> {
    match sex_of(genders, person) {
        Some("F") => None,
        _ => Some(person),
    }
}

fn spouse_other(person: Uuid, genders: &HashMap<Uuid, Option<String>>) -> Option<Uuid> {
    match sex_of(genders, person) {
        Some("F") => Some(person),
        _ => None,
    }
}

fn sex_of(genders: &HashMap<Uuid, Option<String>>, id: Uuid) -> Option<&'static str> {
    match genders.get(&id).and_then(|value| value.as_deref()) {
        Some("male") => Some("M"),
        Some("female") => Some("F"),
        _ => None,
    }
}

fn gedcom_name(person: &Brief) -> String {
    let given = person.given_name.as_deref().unwrap_or("").trim();
    let family = person.family_name.as_deref().unwrap_or("").trim();
    let text = if given.is_empty() && family.is_empty() {
        person.display_name.clone()
    } else {
        format!("{given} /{family}/")
    };
    gedcom_text(&text)
}

fn gedcom_sex(gender: Option<&str>) -> &'static str {
    match gender {
        Some("male") => "M",
        Some("female") => "F",
        _ => "U",
    }
}

fn push_event(lines: &mut Vec<String>, tag: &str, date: Option<PartialDate>, place: Option<&str>) {
    if date.is_none() && place.unwrap_or("").trim().is_empty() {
        return;
    }
    lines.push(format!("1 {tag}"));
    if let Some(date) = date {
        lines.push(format!("2 DATE {}", gedcom_date(date)));
    }
    if let Some(place) = place.map(str::trim).filter(|place| !place.is_empty()) {
        lines.push(format!("2 PLAC {}", gedcom_text(place)));
    }
}

fn gedcom_date(date: PartialDate) -> String {
    const MONTHS: [&str; 12] = [
        "JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
    ];
    match date {
        PartialDate::Day { year, month, day } => {
            let name = MONTHS.get(month as usize - 1).copied().unwrap_or("JAN");
            format!("{day} {name} {year}")
        }
        PartialDate::Month { year, month } => {
            let name = MONTHS.get(month as usize - 1).copied().unwrap_or("JAN");
            format!("{name} {year}")
        }
        PartialDate::Year { year } => year.to_string(),
        PartialDate::Decade { decade } => format!("BET {decade} AND {}", decade + 9),
    }
}

fn gedcom_text(text: &str) -> String {
    text.replace(['\r', '\n'], " ").replace('@', "@@")
}

fn tree_from(
    conn: &Connection,
    focus: Uuid,
    ids: HashSet<Uuid>,
    links: &[Link],
    people: &[Brief],
    me: Option<Uuid>,
) -> Result<FamilyTree> {
    let genders = gender_map(people);
    let mut shown = Vec::new();
    for person in people.iter().filter(|person| ids.contains(&person.id)) {
        let kinship =
            me.and_then(|me| relate(me, person.id, links, &genders).map(|found| found.kinship));
        shown.push(TreePerson {
            id: person.id,
            display_name: person.display_name.clone(),
            given_name: person.given_name.clone(),
            family_name: person.family_name.clone(),
            nicknames: person.nicknames.clone(),
            gender: person.gender.clone(),
            birth_year: person.birth_year,
            death_year: person.death_year,
            birth: person.birth,
            death: person.death,
            avatar: avatar(conn, person)?,
            picture_count: person.picture_count,
            kinship,
        });
    }
    let tree_links = links
        .iter()
        .filter(|link| ids.contains(&link.a) && ids.contains(&link.b))
        .map(|link| TreeLink {
            id: link.id,
            from_id: link.a,
            to_id: link.b,
            kind: link.kind,
            union_kind: link.union_kind,
            union_year: (link.kind == RelationKind::Partner)
                .then(|| link.start.as_ref().map(PartialDate::year))
                .flatten(),
        })
        .collect();
    Ok(FamilyTree {
        focus_id: Some(focus),
        people: shown,
        links: tree_links,
    })
}

fn avatar(conn: &Connection, person: &Brief) -> Result<Option<FaceBox>> {
    if let Some(face_id) = person.profile_face
        && let Some(face) = face_box(conn, face_id)?
    {
        return Ok(Some(face));
    }
    let face = conn
        .query_row(
            "SELECT id, picture_id, version_id, x, y, width, height FROM face
             WHERE person_id = ?1 AND status = 'confirmed' LIMIT 1",
            params![person.id.to_string()],
            face_row,
        )
        .optional()
        .map_err(CoreError::from)?;
    match face {
        Some(mut face) => {
            people::apply_crop(conn, &mut face)?;
            Ok(Some(face))
        }
        None => Ok(None),
    }
}

fn face_box(conn: &Connection, face_id: Uuid) -> Result<Option<FaceBox>> {
    let face = conn
        .query_row(
            "SELECT id, picture_id, version_id, x, y, width, height FROM face WHERE id = ?1",
            params![face_id.to_string()],
            face_row,
        )
        .optional()
        .map_err(CoreError::from)?;
    match face {
        Some(mut face) => {
            people::apply_crop(conn, &mut face)?;
            Ok(Some(face))
        }
        None => Ok(None),
    }
}

fn face_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<FaceBox> {
    let picture_id = uuid_at(row, 1)?;
    let x = row.get(3)?;
    let y = row.get(4)?;
    let width = row.get(5)?;
    let height = row.get(6)?;
    Ok(FaceBox {
        id: uuid_at(row, 0)?,
        picture_id,
        version_id: uuid_at(row, 2)?,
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

fn walk(start: Uuid, depth: u32, links: &[Link], up: bool, out: &mut HashSet<Uuid>) {
    out.insert(start);
    let mut frontier = vec![start];
    for _ in 0..depth {
        let mut next = Vec::new();
        for id in frontier {
            for relative in if up {
                parents_of(id, links)
            } else {
                children_of(id, links)
            } {
                if out.insert(relative) {
                    next.push(relative);
                }
            }
        }
        if next.is_empty() {
            break;
        }
        frontier = next;
    }
}

fn add_siblings(focus: Uuid, links: &[Link], out: &mut HashSet<Uuid>) {
    for sibling in siblings_of(focus, links) {
        out.insert(sibling);
    }
}

/// Parents, children, and siblings, repeated `depth` times.
///
/// Only the focus and people reached by climbing parent links are "ancestral".
/// Siblings of ancestors (aunts, uncles) are collaterals: their children
/// (cousins) are included, but we do not climb to their other parents or treat
/// them as a second ancestral line — otherwise centering on a cousin opens the
/// aunt/uncle's whole household. Descendants never climb to parents; co-parents
/// stay out until Show adds partners. Callers add partners after.
fn expand_family(focus: Uuid, depth: u32, links: &[Link], out: &mut HashSet<Uuid>) {
    out.insert(focus);
    let mut frontier = vec![focus];
    // Focus is 0; parents are negative; children are positive.
    let mut generation = HashMap::from([(focus, 0_i32)]);
    let mut ancestral = HashSet::new();
    for _ in 0..depth {
        let mut next = Vec::new();
        for id in frontier {
            let level = generation.get(&id).copied().unwrap_or(0);
            let is_focus = id == focus;
            let is_ancestral = ancestral.contains(&id);
            // Parents: only along the blood path up from the focus.
            if is_focus || is_ancestral {
                for parent in parents_of(id, links) {
                    let fresh = out.insert(parent);
                    ancestral.insert(parent);
                    if fresh {
                        generation.insert(parent, level - 1);
                        next.push(parent);
                    }
                }
            }
            // Children: focus, descendants, and collaterals (cousins via aunts).
            // Skip children of ancestral nodes — those siblings are added below.
            if is_focus || !is_ancestral {
                for child in children_of(id, links) {
                    if out.insert(child) {
                        generation.insert(child, level + 1);
                        next.push(child);
                    }
                }
            }
            // Siblings: focus (brothers/sisters) and ancestors (aunts/uncles).
            // Collaterals do not open a further sibling web here.
            if is_focus || is_ancestral {
                for sibling in siblings_of(id, links) {
                    if out.insert(sibling) {
                        generation.entry(sibling).or_insert(level);
                        next.push(sibling);
                    }
                }
            }
        }
        if next.is_empty() {
            break;
        }
        frontier = next;
    }
}

/// Partners and co-parents of everyone already on the bloodline. One pass only:
/// spouses appear, but their natal families are not walked (that needs Show →
/// Partner's family for the centered person).
fn add_partners(links: &[Link], out: &mut HashSet<Uuid>) {
    let bloodline: Vec<Uuid> = out.iter().copied().collect();
    for id in bloodline {
        out.extend(partners_of(id, links));
        for child in children_of(id, links) {
            if out.contains(&child) {
                out.extend(parents_of(child, links));
            }
        }
    }
}

fn siblings_of(focus: Uuid, links: &[Link]) -> Vec<Uuid> {
    let mut siblings = Vec::new();
    for parent in parents_of(focus, links) {
        for child in children_of(parent, links) {
            if child != focus && !siblings.contains(&child) {
                siblings.push(child);
            }
        }
    }
    for link in links {
        if !matches!(link.kind, RelationKind::Sibling | RelationKind::HalfSibling) {
            continue;
        }
        let other = if link.a == focus {
            Some(link.b)
        } else if link.b == focus {
            Some(link.a)
        } else {
            None
        };
        if let Some(other) = other
            && other != focus
            && !siblings.contains(&other)
        {
            siblings.push(other);
        }
    }
    siblings
}

/// Bloodline of each seed's partners (parents, siblings, aunts, uncles, nieces,
/// nephews, cousins, and further within `depth`), then those people's partners.
fn add_partner_bloodlines(seeds: &[Uuid], depth: u32, links: &[Link], out: &mut HashSet<Uuid>) {
    let mut partners = Vec::new();
    for person in seeds {
        for partner in partners_of(*person, links) {
            if !partners.contains(&partner) {
                partners.push(partner);
            }
        }
    }
    for partner in partners {
        expand_family(partner, depth, links, out);
        add_partners(links, out);
    }
}

fn parents_of(id: Uuid, links: &[Link]) -> Vec<Uuid> {
    links
        .iter()
        .filter(|link| link.kind.directed() && link.b == id)
        .map(|link| link.a)
        .collect()
}

fn children_of(id: Uuid, links: &[Link]) -> Vec<Uuid> {
    links
        .iter()
        .filter(|link| link.kind.directed() && link.a == id)
        .map(|link| link.b)
        .collect()
}

fn partners_of(id: Uuid, links: &[Link]) -> Vec<Uuid> {
    links
        .iter()
        .filter(|link| link.kind == RelationKind::Partner)
        .filter_map(|link| pair_other(link, id))
        .collect()
}

fn relate(
    from: Uuid,
    to: Uuid,
    links: &[Link],
    genders: &HashMap<Uuid, Option<String>>,
) -> Option<Found> {
    if from == to {
        return Some(Found {
            kinship: blank("self", gender_of(genders, to)),
            path: vec![from],
        });
    }
    if let Some(found) = direct(from, to, links, genders) {
        return Some(found);
    }
    if is_partner(from, to, links) {
        return Some(Found {
            kinship: blank("partner", gender_of(genders, to)),
            path: vec![from, to],
        });
    }
    if let Some(found) = partner_of(from, to, links, genders) {
        return Some(found);
    }
    relative_of_partner(from, to, links, genders)
}

fn direct(
    from: Uuid,
    to: Uuid,
    links: &[Link],
    genders: &HashMap<Uuid, Option<String>>,
) -> Option<Found> {
    if from == to {
        return None;
    }
    if let Some(found) = blood(from, to, links, genders) {
        return Some(found);
    }
    if let Some(found) = explicit_sibling(from, to, links, genders) {
        return Some(found);
    }
    if let Some(found) = step_parent_child(from, to, links, genders) {
        return Some(found);
    }
    if is_step_sibling(from, to, links) {
        return Some(Found {
            kinship: blank("stepSibling", gender_of(genders, to)),
            path: vec![from, to],
        });
    }
    None
}

fn blood(
    from: Uuid,
    to: Uuid,
    links: &[Link],
    genders: &HashMap<Uuid, Option<String>>,
) -> Option<Found> {
    let up_from = ancestors(from, links);
    let up_to = ancestors(to, links);
    let mut best: Option<(Uuid, u32, bool, u32)> = None;
    for (id, reach) in &up_from {
        let Some(other) = up_to.get(id) else { continue };
        if reach.generation == 0 && other.generation == 0 {
            continue;
        }
        let sum = reach.generation + other.generation;
        let adoptive = reach.adoptive || other.adoptive;
        let max_gen = reach.generation.max(other.generation);
        let closer = best.is_none_or(|(_, best_sum, best_adopt, best_max)| {
            (sum, adoptive, max_gen) < (best_sum, best_adopt, best_max)
        });
        if closer {
            best = Some((*id, sum, adoptive, max_gen));
        }
    }
    let (lca, _, _, _) = best?;
    let from_reach = up_from[&lca];
    let to_reach = up_to[&lca];
    let adoptive = from_reach.adoptive || to_reach.adoptive;
    let mut kinship = classify(from_reach, to_reach, from, to, links, genders, adoptive);
    if side_kind(&kinship.kind) {
        kinship.side = side_name(from_reach, genders);
    }
    let path = join_paths(chain(&up_from, from, lca), chain(&up_to, to, lca));
    Some(Found { kinship, path })
}

fn classify(
    from_reach: Reach,
    to_reach: Reach,
    from: Uuid,
    to: Uuid,
    links: &[Link],
    genders: &HashMap<Uuid, Option<String>>,
    adoptive: bool,
) -> Kinship {
    let gender = gender_of(genders, to);
    let up = from_reach.generation;
    let down = to_reach.generation;
    if down == 0 && up > 0 {
        return generation_kin(
            if up == 1 { "parent" } else { "ancestor" },
            up,
            gender,
            adoptive,
        );
    }
    if up == 0 && down > 0 {
        return generation_kin(
            if down == 1 { "child" } else { "descendant" },
            down,
            gender,
            adoptive,
        );
    }
    if up == 1 && down == 1 {
        let mut kinship = blank("sibling", gender);
        kinship.half = shared_parents(from, to, links) < 2;
        kinship.adoptive = adoptive;
        return kinship;
    }
    if down == 1 && up >= 2 {
        return generation_kin("pibling", up, gender, adoptive);
    }
    if up == 1 && down >= 2 {
        return generation_kin("nibling", down, gender, adoptive);
    }
    let mut kinship = blank("cousin", gender);
    kinship.degree = up.min(down).saturating_sub(1);
    kinship.removal = up.abs_diff(down);
    kinship.adoptive = adoptive;
    kinship
}

fn generation_kin(kind: &str, steps: u32, gender: Option<String>, adoptive: bool) -> Kinship {
    let mut kinship = blank(kind, gender);
    if steps >= 2 {
        kinship.greats = steps - 2;
    }
    kinship.adoptive = adoptive;
    kinship
}

fn ancestors(start: Uuid, links: &[Link]) -> HashMap<Uuid, Reach> {
    let mut map = HashMap::from([(
        start,
        Reach {
            generation: 0,
            adoptive: false,
            prev: None,
            side: None,
        },
    )]);
    let mut queue = VecDeque::from([start]);
    while let Some(id) = queue.pop_front() {
        let here = map[&id];
        for link in links
            .iter()
            .filter(|link| link.kind.blood_parent() && link.b == id)
        {
            if map.contains_key(&link.a) {
                continue;
            }
            map.insert(
                link.a,
                Reach {
                    generation: here.generation + 1,
                    adoptive: here.adoptive || link.kind == RelationKind::AdoptiveParent,
                    prev: Some(id),
                    side: if here.generation == 0 {
                        Some(link.a)
                    } else {
                        here.side
                    },
                },
            );
            queue.push_back(link.a);
        }
    }
    map
}

fn chain(map: &HashMap<Uuid, Reach>, start: Uuid, ancestor: Uuid) -> Vec<Uuid> {
    let mut path = vec![ancestor];
    let mut cursor = ancestor;
    while cursor != start && path.len() < 64 {
        let Some(prev) = map.get(&cursor).and_then(|reach| reach.prev) else {
            break;
        };
        path.push(prev);
        cursor = prev;
    }
    path.reverse();
    path
}

fn join_paths(from_path: Vec<Uuid>, to_path: Vec<Uuid>) -> Vec<Uuid> {
    let mut path = from_path;
    if let Some((_, prefix)) = to_path.split_last() {
        path.extend(prefix.iter().rev().copied());
    }
    path
}

fn explicit_sibling(
    from: Uuid,
    to: Uuid,
    links: &[Link],
    genders: &HashMap<Uuid, Option<String>>,
) -> Option<Found> {
    let matched: Vec<&Link> = links
        .iter()
        .filter(|link| {
            matches!(link.kind, RelationKind::Sibling | RelationKind::HalfSibling)
                && same_pair(link, from, to)
        })
        .collect();
    if matched.is_empty() {
        return None;
    }
    let mut kinship = blank("sibling", gender_of(genders, to));
    kinship.half = matched
        .iter()
        .any(|link| link.kind == RelationKind::HalfSibling);
    Some(Found {
        kinship,
        path: vec![from, to],
    })
}

fn step_parent_child(
    from: Uuid,
    to: Uuid,
    links: &[Link],
    genders: &HashMap<Uuid, Option<String>>,
) -> Option<Found> {
    if links
        .iter()
        .any(|link| link.kind == RelationKind::StepParent && link.a == to && link.b == from)
    {
        return Some(Found {
            kinship: blank("stepParent", gender_of(genders, to)),
            path: vec![from, to],
        });
    }
    if links
        .iter()
        .any(|link| link.kind == RelationKind::StepParent && link.a == from && link.b == to)
    {
        return Some(Found {
            kinship: blank("stepChild", gender_of(genders, to)),
            path: vec![from, to],
        });
    }
    None
}

fn is_step_sibling(from: Uuid, to: Uuid, links: &[Link]) -> bool {
    if from == to || shared_parents(from, to, links) > 0 {
        return false;
    }
    let step_parents = links.iter().filter_map(|link| {
        (link.kind == RelationKind::StepParent && link.b == from).then_some(link.a)
    });
    for parent in step_parents {
        if children_of(parent, links).contains(&to) {
            return true;
        }
    }
    let blood = links
        .iter()
        .filter_map(|link| (link.kind.blood_parent() && link.b == from).then_some(link.a));
    for parent in blood {
        for partner in partners_of(parent, links) {
            if children_of(partner, links).contains(&to) {
                return true;
            }
        }
    }
    false
}

fn is_partner(from: Uuid, to: Uuid, links: &[Link]) -> bool {
    links
        .iter()
        .any(|link| link.kind == RelationKind::Partner && same_pair(link, from, to))
}

fn partner_of(
    from: Uuid,
    to: Uuid,
    links: &[Link],
    genders: &HashMap<Uuid, Option<String>>,
) -> Option<Found> {
    let mut best: Option<Found> = None;
    for person in partners_of(to, links) {
        let Some(relative) = direct(from, person, links, genders) else {
            continue;
        };
        if best
            .as_ref()
            .is_some_and(|current| closeness(&current.kinship) <= closeness(&relative.kinship))
        {
            continue;
        }
        let mut path = relative.path.clone();
        path.push(to);
        let mut kinship = blank("partnerOf", gender_of(genders, to));
        kinship.through = Some(Box::new(relative.kinship));
        best = Some(Found { kinship, path });
    }
    best
}

fn relative_of_partner(
    from: Uuid,
    to: Uuid,
    links: &[Link],
    genders: &HashMap<Uuid, Option<String>>,
) -> Option<Found> {
    let mut best: Option<Found> = None;
    for person in partners_of(from, links) {
        let Some(relative) = direct(person, to, links, genders) else {
            continue;
        };
        let score = closeness(&relative.kinship);
        if best.as_ref().is_some_and(|current| {
            current
                .kinship
                .through
                .as_ref()
                .is_some_and(|through| closeness(through) <= score)
        }) {
            continue;
        }
        let mut path = vec![from];
        path.extend(relative.path);
        let mut kinship = blank("inLaw", gender_of(genders, to));
        kinship.through = Some(Box::new(relative.kinship));
        best = Some(Found { kinship, path });
    }
    best
}

fn closeness(kinship: &Kinship) -> u32 {
    let base = match kinship.kind.as_str() {
        "parent" | "child" => 1,
        "sibling" => 2,
        "stepParent" | "stepChild" | "stepSibling" => 3,
        "ancestor" | "descendant" => 10,
        "pibling" | "nibling" => 20,
        "cousin" => 40,
        _ => 80,
    };
    base + kinship.greats + kinship.degree.saturating_mul(4) + kinship.removal
}

fn shared_parents(a: Uuid, b: Uuid, links: &[Link]) -> usize {
    let left: HashSet<Uuid> = links
        .iter()
        .filter(|link| link.kind.blood_parent() && link.b == a)
        .map(|link| link.a)
        .collect();
    links
        .iter()
        .filter(|link| link.kind.blood_parent() && link.b == b && left.contains(&link.a))
        .count()
}

fn side_kind(kind: &str) -> bool {
    matches!(kind, "ancestor" | "pibling" | "cousin")
}

fn side_name(reach: Reach, genders: &HashMap<Uuid, Option<String>>) -> Option<String> {
    let parent = reach.side?;
    match genders.get(&parent).and_then(|value| value.as_deref()) {
        Some("male") => Some("paternal".into()),
        Some("female") => Some("maternal".into()),
        _ => None,
    }
}

fn blank(kind: &str, gender: Option<String>) -> Kinship {
    Kinship {
        kind: kind.to_string(),
        greats: 0,
        degree: 0,
        removal: 0,
        side: None,
        half: false,
        adoptive: false,
        gender,
        through: None,
    }
}

fn gender_of(genders: &HashMap<Uuid, Option<String>>, id: Uuid) -> Option<String> {
    genders.get(&id).cloned().flatten()
}

fn ancestor_of(links: &[Link], ancestor: Uuid, person: Uuid) -> bool {
    let mut seen = HashSet::new();
    let mut stack = vec![person];
    while let Some(id) = stack.pop() {
        if !seen.insert(id) {
            continue;
        }
        if id == ancestor {
            return true;
        }
        stack.extend(parents_of(id, links));
    }
    false
}

fn view_for(link: &Link, person: Uuid) -> Option<RelationshipView> {
    let (other, role) = match link.kind {
        RelationKind::Parent => directed_role(link, person, "parent", "child")?,
        RelationKind::AdoptiveParent => {
            directed_role(link, person, "adoptiveParent", "adoptiveChild")?
        }
        RelationKind::StepParent => directed_role(link, person, "stepParent", "stepChild")?,
        RelationKind::Partner => (pair_other(link, person)?, "partner"),
        RelationKind::Sibling => (pair_other(link, person)?, "sibling"),
        RelationKind::HalfSibling => (pair_other(link, person)?, "halfSibling"),
    };
    Some(RelationshipView {
        id: link.id,
        person_id: other,
        role: role.to_string(),
        start: link.start,
        end: link.end,
    })
}

fn directed_role<'a>(
    link: &Link,
    person: Uuid,
    parent_role: &'a str,
    child_role: &'a str,
) -> Option<(Uuid, &'a str)> {
    if link.b == person {
        Some((link.a, parent_role))
    } else if link.a == person {
        Some((link.b, child_role))
    } else {
        None
    }
}

fn pair_other(link: &Link, person: Uuid) -> Option<Uuid> {
    if link.a == person {
        Some(link.b)
    } else if link.b == person {
        Some(link.a)
    } else {
        None
    }
}

fn same_pair(link: &Link, a: Uuid, b: Uuid) -> bool {
    (link.a == a && link.b == b) || (link.a == b && link.b == a)
}

fn stored_ends(a: Uuid, b: Uuid, kind: RelationKind) -> (Uuid, Uuid) {
    if kind.directed() {
        (a, b)
    } else {
        ordered(a, b)
    }
}

fn ordered(a: Uuid, b: Uuid) -> (Uuid, Uuid) {
    if a.to_string() <= b.to_string() {
        (a, b)
    } else {
        (b, a)
    }
}

fn push_link_markers(markers: &mut Vec<LifeMarker>, link: &Link, person: Uuid, people: &[Brief]) {
    if link.kind == RelationKind::Partner && (link.a == person || link.b == person) {
        let other = pair_other(link, person);
        let name = other.and_then(|id| {
            people
                .iter()
                .find(|item| item.id == id)
                .map(|item| item.display_name.clone())
        });
        if link.start.is_some() {
            markers.push(LifeMarker {
                id: format!("marriage:{}", link.id),
                kind: "marriage".into(),
                name: name.clone(),
                date: link.start,
                end: None,
            });
        }
        if link.end.is_some() {
            markers.push(LifeMarker {
                id: format!("separation:{}", link.id),
                kind: "separation".into(),
                name,
                date: link.end,
                end: None,
            });
        }
    }
    if link.kind.blood_parent() && link.a == person {
        let child = people.iter().find(|item| item.id == link.b);
        if let Some(child) = child.filter(|item| item.birth.is_some()) {
            markers.push(LifeMarker {
                id: format!("child:{}", child.id),
                kind: "child".into(),
                name: Some(child.display_name.clone()),
                date: child.birth,
                end: None,
            });
        }
    }
}

fn assigned_events(conn: &Connection, person_id: Uuid) -> Result<Vec<LifeMarker>> {
    let mut statement = conn.prepare(
        "SELECT DISTINCT e.id, e.label, e.date_precision, e.date_year, e.date_month, e.date_day,
                e.end_precision, e.end_year, e.end_month, e.end_day
         FROM event e
         WHERE e.id IN (
            SELECT event_id FROM event_person WHERE person_id = ?1
            UNION
            SELECT eg.event_id FROM event_group eg
            JOIN people_group_member gm ON gm.group_id = eg.group_id
            WHERE gm.person_id = ?1
         )
         ORDER BY e.date_year",
    )?;
    let rows = statement.query_map(params![person_id.to_string()], |row| {
        let id: String = row.get(0)?;
        let label: Option<String> = row.get(1)?;
        Ok(LifeMarker {
            id: format!("event:{id}"),
            kind: "event".into(),
            name: label,
            date: catalog::date_from_row(row, 2)?,
            end: catalog::date_from_row(row, 6)?,
        })
    })?;
    rows.collect::<rusqlite::Result<_>>()
        .map_err(CoreError::from)
}

fn tagged_people(conn: &Connection, picture_id: Uuid) -> Result<Vec<Uuid>> {
    let mut statement = conn.prepare(
        "SELECT DISTINCT person_id FROM face
         WHERE picture_id = ?1 AND status = 'confirmed' AND person_id IS NOT NULL
         ORDER BY person_id",
    )?;
    let rows = statement.query_map(params![picture_id.to_string()], |row| uuid_at(row, 0))?;
    rows.collect::<rusqlite::Result<_>>()
        .map_err(CoreError::from)
}

fn load_links(conn: &Connection) -> Result<Vec<Link>> {
    let mut statement = conn.prepare(
        "SELECT id, person_a, person_b, kind, start_precision, start_year, start_month, start_day,
                end_precision, end_year, end_month, end_day, union_kind
         FROM relationship",
    )?;
    let rows = statement.query_map([], |row| {
        let kind: String = row.get(3)?;
        let union_kind: Option<String> = row.get(12)?;
        Ok((
            uuid_at(row, 0)?,
            uuid_at(row, 1)?,
            uuid_at(row, 2)?,
            kind,
            catalog::date_from_row(row, 4)?,
            catalog::date_from_row(row, 8)?,
            union_kind,
        ))
    })?;
    let mut links = Vec::new();
    for row in rows {
        let (id, a, b, kind, start, end, union_kind) = row?;
        let Some(kind) = RelationKind::parse(&kind) else {
            tracing::warn!(%id, kind, "skipped an unknown relationship");
            continue;
        };
        let union_kind = match union_kind.as_deref() {
            None => None,
            Some(text) => match UnionKind::parse(text) {
                Some(parsed) => Some(parsed),
                None => {
                    tracing::warn!(%id, union = text, "ignored an unknown union");
                    None
                }
            },
        };
        links.push(Link {
            id,
            a,
            b,
            kind,
            start,
            end,
            union_kind,
        });
    }
    Ok(links)
}

fn load_people(conn: &Connection) -> Result<Vec<Brief>> {
    let mut statement = conn.prepare(
        "SELECT p.id, p.display_name, p.given_name, p.family_name, p.nicknames, p.gender,
                p.birth_year, p.death_year,
                p.birth_precision, p.birth_year, p.birth_month, p.birth_day, p.birth_place,
                p.death_precision, p.death_year, p.death_month, p.death_day, p.death_place,
                p.profile_face_id,
                (SELECT COUNT(DISTINCT picture_id) FROM face
                  WHERE person_id = p.id AND status = 'confirmed')
         FROM person p",
    )?;
    let rows = statement.query_map([], |row| {
        let nicknames: String = row.get(4)?;
        Ok(Brief {
            id: uuid_at(row, 0)?,
            display_name: row.get(1)?,
            given_name: row.get(2)?,
            family_name: row.get(3)?,
            nicknames: serde_json::from_str(&nicknames).unwrap_or_default(),
            gender: row.get(5)?,
            birth_year: row.get(6)?,
            death_year: row.get(7)?,
            birth: catalog::date_from_row(row, 8)?,
            birth_place: row.get(12)?,
            death: catalog::date_from_row(row, 13)?,
            death_place: row.get(17)?,
            profile_face: optional_uuid(row, 18)?,
            picture_count: row.get::<_, i64>(19)? as u32,
        })
    })?;
    let people = rows.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(people)
}

fn gender_map(people: &[Brief]) -> HashMap<Uuid, Option<String>> {
    people
        .iter()
        .map(|person| (person.id, person.gender.clone()))
        .collect()
}

fn valid_role(role: RelativeRole, kind: RelationKind) -> Result<()> {
    let ok = match role {
        RelativeRole::Parent | RelativeRole::Child => kind.directed(),
        RelativeRole::Partner => kind == RelationKind::Partner,
        RelativeRole::Sibling => matches!(kind, RelationKind::Sibling | RelationKind::HalfSibling),
    };
    if ok {
        Ok(())
    } else {
        Err(CoreError::RelationshipInvalid)
    }
}

fn draft_from_name(name: Option<&str>) -> PersonDraft {
    let name = name.unwrap_or("").trim();
    let mut parts = name.split_whitespace();
    let first = parts.next().unwrap_or("").to_string();
    let rest: Vec<&str> = parts.collect();
    let (given, family) = if rest.is_empty() {
        (Some(first), None)
    } else {
        let family = rest.last().copied().unwrap_or("").to_string();
        let given_words =
            std::iter::once(first.as_str()).chain(rest[..rest.len() - 1].iter().copied());
        (
            Some(given_words.collect::<Vec<_>>().join(" ")),
            Some(family),
        )
    };
    PersonDraft {
        display_name: name.to_string(),
        given_name: given,
        family_name: family,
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

fn date_parts(
    date: Option<PartialDate>,
) -> (Option<&'static str>, Option<i32>, Option<u8>, Option<u8>) {
    match date {
        Some(date) => (
            Some(date.precision()),
            Some(date.year()),
            date.month_value(),
            date.day_value(),
        ),
        None => (None, None, None, None),
    }
}

fn clean_place(place: &str) -> Option<String> {
    let place = place.trim();
    if place.is_empty() {
        None
    } else {
        Some(place.chars().take(MAX_PLACE_LEN).collect())
    }
}

fn ensure_person(conn: &Connection, id: Uuid) -> Result<()> {
    let found: Option<String> = conn
        .query_row(
            "SELECT id FROM person WHERE id = ?1",
            params![id.to_string()],
            |row| row.get(0),
        )
        .optional()?;
    if found.is_none() {
        Err(CoreError::PersonNotFound(id))
    } else {
        Ok(())
    }
}

fn ensure_picture(conn: &Connection, id: Uuid) -> Result<()> {
    let found: Option<String> = conn
        .query_row(
            "SELECT id FROM picture WHERE id = ?1",
            params![id.to_string()],
            |row| row.get(0),
        )
        .optional()?;
    if found.is_none() {
        Err(CoreError::PictureNotFound(id))
    } else {
        Ok(())
    }
}

fn uuid_at(row: &rusqlite::Row<'_>, index: usize) -> rusqlite::Result<Uuid> {
    let text: String = row.get(index)?;
    Uuid::parse_str(&text).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(
            index,
            rusqlite::types::Type::Text,
            Box::new(error),
        )
    })
}

fn optional_uuid(row: &rusqlite::Row<'_>, index: usize) -> rusqlite::Result<Option<Uuid>> {
    let text: Option<String> = row.get(index)?;
    text.map(|text| {
        Uuid::parse_str(&text).map_err(|error| {
            rusqlite::Error::FromSqlConversionFailure(
                index,
                rusqlite::types::Type::Text,
                Box::new(error),
            )
        })
    })
    .transpose()
}

#[cfg(test)]
mod tests {
    use std::collections::{HashMap, HashSet};
    use std::path::Path;

    use super::*;
    use crate::db::open_in_memory;

    fn person(conn: &Connection, name: &str, gender: &str) -> Uuid {
        let id = Uuid::new_v4();
        conn.execute(
            "INSERT INTO person (id, display_name, given_name, gender, nicknames, created_at)
             VALUES (?1, ?2, ?2, ?3, '[]', 0)",
            params![id.to_string(), name, gender],
        )
        .unwrap();
        id
    }

    fn parent(conn: &Connection, parent: Uuid, child: Uuid) {
        connect(conn, parent, child, RelationKind::Parent, None, None).unwrap();
    }

    fn kind_between(conn: &Connection, from: Uuid, to: Uuid) -> Kinship {
        kinship_between(conn, from, to)
            .unwrap()
            .kinship
            .expect("related")
    }

    fn family() -> (Connection, HashMap<&'static str, Uuid>) {
        let conn = open_in_memory().unwrap();
        let mut ids = HashMap::new();
        ids.insert("ggp", person(&conn, "Great", "male"));
        ids.insert("gp", person(&conn, "Grand", "male"));
        ids.insert("gm", person(&conn, "Grandma", "female"));
        ids.insert("dad", person(&conn, "Dad", "male"));
        ids.insert("mom", person(&conn, "Mom", "female"));
        ids.insert("me", person(&conn, "Me", "female"));
        ids.insert("sis", person(&conn, "Sis", "female"));
        ids.insert("aunt", person(&conn, "Aunt", "female"));
        ids.insert("cousin", person(&conn, "Cousin", "male"));
        ids.insert("cousin_child", person(&conn, "Second", "female"));
        ids.insert("child", person(&conn, "Child", "male"));
        ids.insert("spouse", person(&conn, "Spouse", "male"));
        ids.insert("inlaw", person(&conn, "Inlaw", "male"));
        parent(&conn, ids["ggp"], ids["gp"]);
        parent(&conn, ids["gp"], ids["dad"]);
        parent(&conn, ids["gp"], ids["aunt"]);
        parent(&conn, ids["gm"], ids["dad"]);
        parent(&conn, ids["dad"], ids["me"]);
        parent(&conn, ids["mom"], ids["me"]);
        parent(&conn, ids["dad"], ids["sis"]);
        parent(&conn, ids["mom"], ids["sis"]);
        parent(&conn, ids["aunt"], ids["cousin"]);
        parent(&conn, ids["cousin"], ids["cousin_child"]);
        parent(&conn, ids["me"], ids["child"]);
        connect(
            &conn,
            ids["me"],
            ids["spouse"],
            RelationKind::Partner,
            Some(PartialDate::Year { year: 2000 }),
            None,
        )
        .unwrap();
        conn.execute(
            "UPDATE relationship SET union_kind = 'marriage' WHERE kind = 'partner'",
            [],
        )
        .unwrap();
        parent(&conn, ids["spouse"], ids["inlaw"]);
        // inlaw is a child of spouse, so from me that is a step child if spouse is partner and inlaw's other parent isn't me.
        // Make inlaw the brother of spouse instead: undo by using a parent of spouse.
        (conn, ids)
    }

    #[test]
    fn relationships_to_me() {
        let (conn, ids) = family();
        let me = ids["me"];
        let father = kind_between(&conn, me, ids["dad"]);
        assert_eq!(father.kind, "parent");
        assert_eq!(father.gender.as_deref(), Some("male"));
        assert!(!father.adoptive);

        let grandfather = kind_between(&conn, me, ids["gp"]);
        assert_eq!(grandfather.kind, "ancestor");
        assert_eq!(grandfather.greats, 0);
        assert_eq!(grandfather.side.as_deref(), Some("paternal"));

        let great = kind_between(&conn, me, ids["ggp"]);
        assert_eq!(great.kind, "ancestor");
        assert_eq!(great.greats, 1);
        assert_eq!(great.side.as_deref(), Some("paternal"));

        let sister = kind_between(&conn, me, ids["sis"]);
        assert_eq!(sister.kind, "sibling");
        assert!(!sister.half);

        let aunt = kind_between(&conn, me, ids["aunt"]);
        assert_eq!(aunt.kind, "pibling");
        assert_eq!(aunt.greats, 0);
        assert_eq!(aunt.side.as_deref(), Some("paternal"));

        let cousin = kind_between(&conn, me, ids["cousin"]);
        assert_eq!(cousin.kind, "cousin");
        assert_eq!(cousin.degree, 1);
        assert_eq!(cousin.removal, 0);

        let removed = kind_between(&conn, me, ids["cousin_child"]);
        assert_eq!(removed.kind, "cousin");
        assert_eq!(removed.degree, 1);
        assert_eq!(removed.removal, 1);

        let child = kind_between(&conn, me, ids["child"]);
        assert_eq!(child.kind, "child");
        assert_eq!(kind_between(&conn, me, me).kind, "self");
        assert_eq!(kind_between(&conn, me, ids["spouse"]).kind, "partner");
    }

    #[test]
    fn half_sibling_and_explicit_sibling() {
        let conn = open_in_memory().unwrap();
        let dad = person(&conn, "Dad", "male");
        let mom = person(&conn, "Mom", "female");
        let other = person(&conn, "Other", "female");
        let me = person(&conn, "Me", "male");
        let half = person(&conn, "Half", "female");
        let named = person(&conn, "Named", "male");
        parent(&conn, dad, me);
        parent(&conn, mom, me);
        parent(&conn, dad, half);
        parent(&conn, other, half);
        connect(&conn, me, named, RelationKind::Sibling, None, None).unwrap();
        let half_kin = kind_between(&conn, me, half);
        assert_eq!(half_kin.kind, "sibling");
        assert!(half_kin.half);
        let named_kin = kind_between(&conn, me, named);
        assert_eq!(named_kin.kind, "sibling");
        assert!(!named_kin.half);
    }

    #[test]
    fn adoptive_step_and_in_laws() {
        let conn = open_in_memory().unwrap();
        let me = person(&conn, "Me", "female");
        let adopted = person(&conn, "Adopted", "male");
        let step = person(&conn, "Step", "female");
        let sister = person(&conn, "Sis", "female");
        let dad = person(&conn, "Dad", "male");
        let husband = person(&conn, "Husband", "male");
        let spouse = person(&conn, "Spouse", "male");
        let brother = person(&conn, "Brother", "male");
        parent(&conn, dad, me);
        parent(&conn, dad, sister);
        connect(&conn, adopted, me, RelationKind::AdoptiveParent, None, None).unwrap();
        connect(&conn, step, me, RelationKind::StepParent, None, None).unwrap();
        connect(&conn, sister, husband, RelationKind::Partner, None, None).unwrap();
        connect(&conn, me, spouse, RelationKind::Partner, None, None).unwrap();
        parent(&conn, brother, spouse);
        // brother is parent of spouse, so spouse's parent, an in-law of me.
        let adoptive = kind_between(&conn, me, adopted);
        assert_eq!(adoptive.kind, "parent");
        assert!(adoptive.adoptive);
        assert_eq!(kind_between(&conn, me, step).kind, "stepParent");
        let through = kind_between(&conn, me, husband);
        assert_eq!(through.kind, "partnerOf");
        assert_eq!(through.through.unwrap().kind, "sibling");
        let in_law = kind_between(&conn, me, brother);
        assert_eq!(in_law.kind, "inLaw");
        assert_eq!(in_law.through.unwrap().kind, "parent");
    }

    #[test]
    fn a_cycle_is_rejected_and_a_duplicate_too() {
        let conn = open_in_memory().unwrap();
        let a = person(&conn, "A", "male");
        let b = person(&conn, "B", "female");
        let c = person(&conn, "C", "male");
        parent(&conn, a, b);
        parent(&conn, b, c);
        let cycle = connect(&conn, c, a, RelationKind::Parent, None, None).unwrap_err();
        assert!(matches!(cycle, CoreError::RelationshipCycle));
        let duplicate = connect(&conn, a, b, RelationKind::Parent, None, None).unwrap_err();
        assert!(matches!(duplicate, CoreError::RelationshipExists));
    }

    #[test]
    fn cropped_tree_keeps_the_close_family() {
        let (conn, ids) = family();
        let tree = family_tree(
            &conn,
            ids["me"],
            TreeMode::Cropped,
            6,
            Some(ids["me"]),
            PartnerBloodlines::default(),
        )
        .unwrap();
        let names: HashSet<_> = tree
            .people
            .iter()
            .map(|person| person.display_name.as_str())
            .collect();
        assert!(names.contains("Dad"));
        assert!(names.contains("Grand"));
        assert!(names.contains("Sis"));
        assert!(names.contains("Child"));
        assert!(names.contains("Spouse"));
        assert!(!names.contains("Aunt"));
        assert!(!names.contains("Cousin"));
        let hourglass = family_tree(
            &conn,
            ids["me"],
            TreeMode::Hourglass,
            3,
            Some(ids["me"]),
            PartnerBloodlines::default(),
        )
        .unwrap();
        let hourglass_names: HashSet<_> = hourglass
            .people
            .iter()
            .map(|person| person.display_name.as_str())
            .collect();
        assert!(hourglass_names.contains("Sis"));
        assert!(!hourglass_names.contains("Aunt"));
        assert!(!hourglass_names.contains("Cousin"));
        let full = family_tree(
            &conn,
            ids["me"],
            TreeMode::Full,
            3,
            Some(ids["me"]),
            PartnerBloodlines::default(),
        )
        .unwrap();
        let full_names: HashSet<_> = full
            .people
            .iter()
            .map(|person| person.display_name.as_str())
            .collect();
        assert!(full_names.contains("Aunt"));
        assert!(full_names.contains("Cousin"));
        assert!(!full_names.contains("Second"));
        let further = family_tree(
            &conn,
            ids["me"],
            TreeMode::Full,
            4,
            Some(ids["me"]),
            PartnerBloodlines::default(),
        )
        .unwrap();
        assert!(
            further
                .people
                .iter()
                .any(|person| person.display_name == "Second")
        );
        let everyone = family_tree(
            &conn,
            ids["me"],
            TreeMode::Full,
            0,
            Some(ids["me"]),
            PartnerBloodlines::default(),
        )
        .unwrap();
        assert!(
            everyone
                .people
                .iter()
                .any(|person| person.display_name == "Second")
        );
        let ancestors = family_tree(
            &conn,
            ids["me"],
            TreeMode::Ancestors,
            6,
            Some(ids["me"]),
            PartnerBloodlines::default(),
        )
        .unwrap();
        let ancestor_names: HashSet<_> = ancestors
            .people
            .iter()
            .map(|person| person.display_name.as_str())
            .collect();
        assert!(!ancestor_names.contains("Cousin"));
        assert!(!ancestor_names.contains("Aunt"));
    }

    #[test]
    fn partner_bloodlines_add_in_laws_when_asked() {
        let conn = open_in_memory().unwrap();
        let me = person(&conn, "Me", "female");
        let sis = person(&conn, "Sis", "female");
        let spouse = person(&conn, "Spouse", "male");
        let fil = person(&conn, "Fil", "male");
        let fil_sis = person(&conn, "FilSis", "female");
        let bro_in_law = person(&conn, "BroInLaw", "male");
        let nephew = person(&conn, "Nephew", "male");
        let husband = person(&conn, "Husband", "male");
        let his_dad = person(&conn, "HisDad", "male");
        let dad = person(&conn, "Dad", "male");
        parent(&conn, dad, me);
        parent(&conn, dad, sis);
        connect(&conn, me, spouse, RelationKind::Partner, None, None).unwrap();
        parent(&conn, fil, spouse);
        parent(&conn, fil, bro_in_law);
        parent(&conn, fil, fil_sis);
        parent(&conn, bro_in_law, nephew);
        connect(&conn, sis, husband, RelationKind::Partner, None, None).unwrap();
        parent(&conn, his_dad, husband);

        let plain = family_tree(
            &conn,
            me,
            TreeMode::Hourglass,
            3,
            Some(me),
            PartnerBloodlines::default(),
        )
        .unwrap();
        let plain_names: HashSet<_> = plain
            .people
            .iter()
            .map(|person| person.display_name.as_str())
            .collect();
        assert!(plain_names.contains("Spouse"));
        assert!(!plain_names.contains("Fil"));
        assert!(!plain_names.contains("BroInLaw"));
        assert!(!plain_names.contains("Nephew"));
        assert!(!plain_names.contains("HisDad"));

        let center = family_tree(
            &conn,
            me,
            TreeMode::Hourglass,
            3,
            Some(me),
            PartnerBloodlines {
                of_center: true,
                ..PartnerBloodlines::default()
            },
        )
        .unwrap();
        let center_names: HashSet<_> = center
            .people
            .iter()
            .map(|person| person.display_name.as_str())
            .collect();
        assert!(center_names.contains("Fil"));
        assert!(center_names.contains("BroInLaw"));
        assert!(center_names.contains("FilSis"));
        assert!(center_names.contains("Nephew"));
        assert!(!center_names.contains("HisDad"));
    }

    #[test]
    fn full_tree_keeps_partner_natal_family_behind_show_flags() {
        let conn = open_in_memory().unwrap();
        let mom = person(&conn, "Mom", "female");
        let dad = person(&conn, "Dad", "male");
        let child = person(&conn, "Child", "female");
        let maternal = person(&conn, "Maternal", "female");
        let paternal = person(&conn, "Paternal", "male");
        let dad_sis = person(&conn, "DadSis", "female");
        let niece = person(&conn, "Niece", "female");
        let aunt = person(&conn, "Aunt", "female");
        let uncle = person(&conn, "Uncle", "male");
        let uncle_dad = person(&conn, "UncleDad", "male");
        parent(&conn, maternal, mom);
        parent(&conn, maternal, aunt);
        parent(&conn, paternal, dad);
        parent(&conn, paternal, dad_sis);
        parent(&conn, dad_sis, niece);
        connect(&conn, mom, dad, RelationKind::Partner, None, None).unwrap();
        parent(&conn, mom, child);
        parent(&conn, dad, child);
        connect(&conn, aunt, uncle, RelationKind::Partner, None, None).unwrap();
        parent(&conn, uncle_dad, uncle);

        let plain = family_tree(
            &conn,
            mom,
            TreeMode::Full,
            4,
            Some(mom),
            PartnerBloodlines::default(),
        )
        .unwrap();
        let plain_names: HashSet<_> = plain
            .people
            .iter()
            .map(|person| person.display_name.as_str())
            .collect();
        assert!(plain_names.contains("Dad"));
        assert!(plain_names.contains("Child"));
        assert!(plain_names.contains("Maternal"));
        assert!(plain_names.contains("Aunt"));
        assert!(plain_names.contains("Uncle"));
        assert!(!plain_names.contains("Paternal"));
        assert!(!plain_names.contains("DadSis"));
        assert!(!plain_names.contains("Niece"));
        assert!(!plain_names.contains("UncleDad"));

        let partner = family_tree(
            &conn,
            mom,
            TreeMode::Full,
            4,
            Some(mom),
            PartnerBloodlines {
                of_center: true,
                ..PartnerBloodlines::default()
            },
        )
        .unwrap();
        let partner_names: HashSet<_> = partner
            .people
            .iter()
            .map(|person| person.display_name.as_str())
            .collect();
        assert!(partner_names.contains("Paternal"));
        assert!(partner_names.contains("DadSis"));
        assert!(partner_names.contains("Niece"));
        assert!(!partner_names.contains("UncleDad"));

        // Uncle's spouse is on the bloodline's partners; her natal family is not.
        let from_niece = family_tree(
            &conn,
            niece,
            TreeMode::Full,
            4,
            Some(child),
            PartnerBloodlines::default(),
        )
        .unwrap();
        let niece_names: HashSet<_> = from_niece
            .people
            .iter()
            .map(|person| person.display_name.as_str())
            .collect();
        assert!(niece_names.contains("DadSis"));
        assert!(niece_names.contains("Dad"));
        assert!(niece_names.contains("Child"));
        assert!(niece_names.contains("Mom"));
        assert!(!niece_names.contains("Maternal"));
        assert!(!niece_names.contains("Aunt"));
    }

    #[test]
    fn show_partners_can_hide_spouses() {
        let conn = open_in_memory().unwrap();
        let me = person(&conn, "Me", "female");
        let dad = person(&conn, "Dad", "male");
        let sis = person(&conn, "Sis", "female");
        let husband = person(&conn, "Husband", "male");
        let spouse = person(&conn, "Spouse", "male");
        parent(&conn, dad, me);
        parent(&conn, dad, sis);
        connect(&conn, me, spouse, RelationKind::Partner, None, None).unwrap();
        connect(&conn, sis, husband, RelationKind::Partner, None, None).unwrap();

        let with_partners = family_tree(
            &conn,
            me,
            TreeMode::Hourglass,
            3,
            Some(me),
            PartnerBloodlines::default(),
        )
        .unwrap();
        let with_names: HashSet<_> = with_partners
            .people
            .iter()
            .map(|person| person.display_name.as_str())
            .collect();
        assert!(with_names.contains("Spouse"));
        assert!(with_names.contains("Husband"));
        assert!(with_names.contains("Dad"));

        let blood_only = family_tree(
            &conn,
            me,
            TreeMode::Hourglass,
            3,
            Some(me),
            PartnerBloodlines {
                show_partners: false,
                ..PartnerBloodlines::default()
            },
        )
        .unwrap();
        let blood_names: HashSet<_> = blood_only
            .people
            .iter()
            .map(|person| person.display_name.as_str())
            .collect();
        assert!(!blood_names.contains("Spouse"));
        assert!(!blood_names.contains("Husband"));
        assert!(blood_names.contains("Dad"));
        assert!(blood_names.contains("Sis"));
    }

    #[test]
    fn a_pacs_is_stored_and_exported_on_its_own() {
        let conn = open_in_memory().unwrap();
        let left = person(&conn, "Left", "female");
        let right = person(&conn, "Right", "male");
        let id = connect(
            &conn,
            left,
            right,
            RelationKind::Partner,
            Some(PartialDate::Year { year: 2012 }),
            None,
        )
        .unwrap();
        set_partnership(
            &conn,
            PartnershipUpdate {
                id,
                union_kind: Some(UnionKind::Pacs),
                start: Some(PartialDate::Year { year: 2012 }),
            },
        )
        .unwrap();
        let tree = family_tree(
            &conn,
            left,
            TreeMode::Hourglass,
            1,
            None,
            PartnerBloodlines::default(),
        )
        .unwrap();
        let link = tree
            .links
            .iter()
            .find(|link| link.kind == RelationKind::Partner)
            .expect("partner link");
        assert_eq!(link.union_kind, Some(UnionKind::Pacs));
        assert_eq!(link.union_year, Some(2012));
        let text = gedcom_document(&conn).unwrap();
        assert!(text.contains("1 EVEN"));
        assert!(text.contains("2 TYPE PACS"));
        assert!(text.contains("2 DATE 2012"));
        assert!(!text.contains("1 MARR"));
    }

    #[test]
    fn picture_family_connects_people_to_me() {
        let (conn, ids) = family();
        let event = Uuid::new_v4();
        let picture = Uuid::new_v4();
        let version = Uuid::new_v4();
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES (?1, 'day', 0)",
            params![event.to_string()],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO picture (id, event_id, has_thumbnail, imported_at) VALUES (?1, ?2, 0, 0)",
            params![picture.to_string(), event.to_string()],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO version (id, picture_id, path, kind, is_primary, format, image_hash, file_hash, file_size, created_at)
             VALUES (?1, ?2, 'a.jpg', 'original', 1, 'jpeg', 'h', 'f', 1, 0)",
            params![version.to_string(), picture.to_string()],
        )
        .unwrap();
        for person in [ids["me"], ids["cousin"]] {
            conn.execute(
                "INSERT INTO face (id, picture_id, version_id, x, y, width, height, status, source, created_at, person_id)
                 VALUES (?1, ?2, ?3, 0, 0, 0.2, 0.2, 'confirmed', 'manual', 0, ?4)",
                params![Uuid::new_v4().to_string(), picture.to_string(), version.to_string(), person.to_string()],
            )
            .unwrap();
        }
        let tree = picture_family(&conn, picture, Some(ids["me"])).unwrap();
        let names: HashSet<_> = tree
            .people
            .iter()
            .map(|person| person.display_name.as_str())
            .collect();
        assert!(names.contains("Me"));
        assert!(names.contains("Cousin"));
        assert!(names.contains("Aunt"));
        assert!(names.contains("Dad"));
        let cousin = tree
            .people
            .iter()
            .find(|person| person.display_name == "Cousin")
            .unwrap();
        assert_eq!(cousin.kinship.as_ref().unwrap().kind, "cousin");
    }

    #[test]
    fn gedcom_lists_people_and_a_family() {
        let (conn, ids) = family();
        let text = gedcom_document(&conn).unwrap();
        assert!(text.contains("1 NAME Dad /"));
        assert!(text.contains("1 SEX M"));
        assert!(text.contains("0 @F"));
        assert!(text.contains("1 CHIL"));
        assert!(text.contains("1 MARR"));
        assert!(text.contains("2 DATE 2000"));
        assert!(text.ends_with("0 TRLR\n"));
        assert!(!text.contains(&ids["dad"].to_string()));
    }

    #[test]
    fn adding_a_relative_by_name_creates_the_person() {
        let mut conn = open_in_memory().unwrap();
        let me = person(&conn, "Me", "female");
        let child = add_relative(
            Path::new("."),
            &mut conn,
            RelativeRequest {
                focus_id: me,
                other_id: None,
                name: Some("Ada Lovelace".into()),
                role: RelativeRole::Child,
                kind: RelationKind::Parent,
                start: None,
                end: None,
                union_kind: None,
            },
        )
        .unwrap();
        let kinship = kind_between(&conn, me, child);
        assert_eq!(kinship.kind, "child");
        let saved = people::get_person(&conn, child).unwrap();
        assert_eq!(saved.given_name.as_deref(), Some("Ada"));
        assert_eq!(saved.family_name.as_deref(), Some("Lovelace"));
    }
}
