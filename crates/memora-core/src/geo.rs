//! Map queries and offline place names.
//!
//! City names come from GeoNames towns and cities of at least 1,000 people, compiled in by `build.rs`.
//! Looking up a place never uses the network.

use std::path::Path;
use std::sync::OnceLock;

use rusqlite::types::Value;
use rusqlite::{Connection, params_from_iter};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::catalog::{self, NAMED_EVENT_JOIN, PictureDetails};
use crate::editing::{self, FieldChange, MetadataPatch};
use crate::error::{CoreError, Result};
use crate::metadata::{GpsPosition, LocationPrecision, PlaceName};

const SEARCH_LIMIT: usize = 8;

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MapFilter {
    /// Pictures this person is tagged in.
    pub person_id: Option<Uuid>,
    /// Pictures of any of these people.
    pub people: Vec<Uuid>,
    pub keyword: Option<String>,
    pub version_kind: Option<String>,
    pub year_from: Option<i32>,
    pub year_to: Option<i32>,
    pub include_undated: bool,
    /// Limit the map to one album. Pictures of an included event are included.
    pub album_id: Option<Uuid>,
    /// Limit the map to the pictures of one event.
    pub event_id: Option<Uuid>,
    /// When set, every chosen person must be in the picture. Otherwise any of them.
    pub match_all_people: bool,
    pub place: Option<String>,
    pub untagged_faces: bool,
    pub no_location: bool,
    pub no_date: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MapPicture {
    pub id: Uuid,
    pub has_thumbnail: bool,
    pub latitude: Option<f64>,
    pub longitude: Option<f64>,
    pub precision: Option<LocationPrecision>,
    pub place: PlaceName,
    pub year: Option<i32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MapPictures {
    pub year_min: Option<i32>,
    pub year_max: Option<i32>,
    pub pictures: Vec<MapPicture>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaceHit {
    pub name: String,
    pub region: String,
    pub country: String,
    pub latitude: f64,
    pub longitude: f64,
}

/// Where an event is, when it has a location of its own.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EventLocation {
    pub latitude: Option<f64>,
    pub longitude: Option<f64>,
    pub precision: Option<LocationPrecision>,
    pub place: PlaceName,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaceRequest {
    pub id: Uuid,
    pub latitude: f64,
    pub longitude: f64,
    pub precision: LocationPrecision,
    /// A place chosen from search. An "exact" choice is stored as the city.
    pub from_search: bool,
}

struct City {
    name: String,
    ascii: String,
    region: String,
    country: String,
    lat: f32,
    lon: f32,
    population: u32,
}

impl City {
    fn gps(&self) -> GpsPosition {
        GpsPosition {
            latitude: f64::from(self.lat),
            longitude: f64::from(self.lon),
            altitude: None,
        }
    }
}

struct Scope {
    sql: String,
    args: Vec<Value>,
}

pub fn map_pictures(conn: &Connection, filter: &MapFilter) -> Result<MapPictures> {
    let started = std::time::Instant::now();
    let filter = normalized(filter);
    let (year_min, year_max) = year_bounds(conn, &filter)?;
    let scope = scope_clause(&filter, true);
    let sql = format!(
        "SELECT p.id, p.has_thumbnail, {lat}, {lon}, {precision}, {location}, {city}, {region}, {country},
                COALESCE(p.date_year, named.date_year)
         {from}
         ORDER BY COALESCE(p.date_year, named.date_year) DESC, p.id",
        lat = borrowed("latitude"),
        lon = borrowed("longitude"),
        precision = borrowed("location_precision"),
        location = borrowed("place_location"),
        city = borrowed("place_city"),
        region = borrowed("place_region"),
        country = borrowed("place_country"),
        from = scope.sql
    );
    let mut statement = conn.prepare(&sql)?;
    let pictures = statement
        .query_map(params_from_iter(scope.args.iter()), map_row)?
        .collect::<std::result::Result<Vec<_>, _>>()?;
    let located = pictures
        .iter()
        .filter(|picture| picture.latitude.is_some())
        .count();
    tracing::debug!(
        pictures = pictures.len(),
        located,
        elapsed_ms = started.elapsed().as_millis() as u64,
        "map pictures"
    );
    Ok(MapPictures {
        year_min,
        year_max,
        pictures,
    })
}

pub fn search_places(query: &str) -> Vec<PlaceHit> {
    let hits = search_cities(gazetteer(), query);
    tracing::debug!(
        query_len = query.chars().count(),
        hits = hits.len(),
        "place search"
    );
    hits
}

/// Writes a location into the picture file, then records how precise it is.
pub fn place_picture(
    root: &Path,
    conn: &mut Connection,
    request: &PlaceRequest,
) -> Result<PictureDetails> {
    let point = GpsPosition {
        latitude: request.latitude,
        longitude: request.longitude,
        altitude: None,
    };
    let resolved = resolve_location(point, request.precision, request.from_search, gazetteer())?;
    tracing::debug!(
        picture = %request.id,
        latitude = resolved.gps.latitude,
        longitude = resolved.gps.longitude,
        precision = resolved.precision.as_str(),
        "picture location set"
    );
    let patch = MetadataPatch {
        gps: FieldChange::Set(resolved.gps),
        place: FieldChange::Set(resolved.place),
        precision: Some(resolved.precision),
        ..Default::default()
    };
    editing::edit_picture(root, conn, request.id, &patch)
}

/// Stores a location on the event. Picture files and picture locations are left as they are.
pub fn place_event(conn: &Connection, request: &PlaceRequest) -> Result<EventLocation> {
    let point = GpsPosition {
        latitude: request.latitude,
        longitude: request.longitude,
        altitude: None,
    };
    let resolved = resolve_location(point, request.precision, request.from_search, gazetteer())?;
    catalog::set_event_place(
        conn,
        request.id,
        Some(catalog::EventPlace {
            latitude: resolved.gps.latitude,
            longitude: resolved.gps.longitude,
            precision: resolved.precision.as_str(),
            place: &resolved.place,
        }),
    )?;
    tracing::info!(
        event_id = %request.id,
        precision = resolved.precision.as_str(),
        "event location set"
    );
    tracing::debug!(
        latitude = resolved.gps.latitude,
        longitude = resolved.gps.longitude,
        "event location"
    );
    event_location(conn, request.id)
}

pub fn place_album(
    conn: &Connection,
    request: &PlaceRequest,
) -> Result<crate::organize::AlbumDetails> {
    let point = GpsPosition {
        latitude: request.latitude,
        longitude: request.longitude,
        altitude: None,
    };
    let resolved = resolve_location(point, request.precision, request.from_search, gazetteer())?;
    tracing::info!(
        album_id = %request.id,
        precision = resolved.precision.as_str(),
        "album location set"
    );
    crate::organize::set_album_place(
        conn,
        request.id,
        Some(catalog::EventPlace {
            latitude: resolved.gps.latitude,
            longitude: resolved.gps.longitude,
            precision: resolved.precision.as_str(),
            place: &resolved.place,
        }),
    )
}

pub fn clear_album_location(conn: &Connection, id: Uuid) -> Result<crate::organize::AlbumDetails> {
    tracing::info!(album_id = %id, "album location cleared");
    crate::organize::set_album_place(conn, id, None)
}

pub fn clear_event_location(conn: &Connection, id: Uuid) -> Result<EventLocation> {
    catalog::set_event_place(conn, id, None)?;
    tracing::info!(event_id = %id, "event location cleared");
    event_location(conn, id)
}

pub fn event_location(conn: &Connection, id: Uuid) -> Result<EventLocation> {
    let row = catalog::event_place(conn, id)?;
    let located = row.latitude.zip(row.longitude);
    Ok(EventLocation {
        latitude: located.map(|(value, _)| value),
        longitude: located.map(|(_, value)| value),
        precision: row.precision.as_deref().and_then(LocationPrecision::parse),
        place: row.place,
    })
}

#[derive(Debug)]
struct Resolved {
    gps: GpsPosition,
    place: PlaceName,
    precision: LocationPrecision,
}

fn resolve_location(
    point: GpsPosition,
    mut precision: LocationPrecision,
    from_search: bool,
    cities: &[City],
) -> Result<Resolved> {
    if !point.is_usable() {
        return Err(CoreError::InvalidLocation);
    }
    if from_search && precision == LocationPrecision::Exact {
        precision = LocationPrecision::City;
    }
    let nearest = closest(cities, point.latitude, point.longitude);
    let gps = match (from_search, precision, nearest) {
        (_, LocationPrecision::City, Some(city)) | (true, _, Some(city)) => city.gps(),
        _ => GpsPosition {
            altitude: None,
            ..point
        },
    };
    let place = nearest
        .map(|city| place_for(city, precision))
        .unwrap_or_default();
    Ok(Resolved {
        gps,
        place,
        precision,
    })
}

fn place_for(city: &City, precision: LocationPrecision) -> PlaceName {
    let region = nonempty(&city.region);
    let country = nonempty(&city.country);
    let name = nonempty(&city.name);
    match precision {
        LocationPrecision::Exact | LocationPrecision::City => PlaceName {
            location: None,
            city: name,
            region,
            country,
        },
        LocationPrecision::Region => PlaceName {
            location: None,
            city: None,
            region,
            country,
        },
        LocationPrecision::Country => PlaceName {
            location: None,
            city: None,
            region: None,
            country,
        },
    }
}

fn normalized(filter: &MapFilter) -> MapFilter {
    let mut filter = filter.clone();
    filter.keyword = cleaned(filter.keyword.as_deref());
    filter.version_kind = cleaned(filter.version_kind.as_deref());
    if let (Some(from), Some(to)) = (filter.year_from, filter.year_to)
        && from > to
    {
        filter.year_from = Some(to);
        filter.year_to = Some(from);
    }
    filter
}

fn cleaned(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(str::to_owned)
}

fn year_bounds(conn: &Connection, filter: &MapFilter) -> Result<(Option<i32>, Option<i32>)> {
    let scope = scope_clause(filter, false);
    let sql = format!(
        "SELECT MIN(y), MAX(y) FROM (SELECT COALESCE(p.date_year, named.date_year) AS y{from}) WHERE y IS NOT NULL",
        from = scope.sql
    );
    let (min, max) = conn.query_row(&sql, params_from_iter(scope.args.iter()), |row| {
        Ok((row.get::<_, Option<i64>>(0)?, row.get::<_, Option<i64>>(1)?))
    })?;
    Ok((min.map(|year| year as i32), max.map(|year| year as i32)))
}

/// Picture coordinates, otherwise the event's, otherwise the oldest album that contains the picture.
fn borrowed(column: &str) -> String {
    format!(
        "CASE WHEN p.latitude IS NOT NULL AND p.longitude IS NOT NULL THEN p.{column} \
         WHEN e.latitude IS NOT NULL AND e.longitude IS NOT NULL THEN e.{column} \
         ELSE (SELECT a.{column} FROM album a \
               WHERE a.latitude IS NOT NULL AND a.longitude IS NOT NULL \
                 AND (EXISTS (SELECT 1 FROM album_picture ap WHERE ap.album_id = a.id AND ap.picture_id = p.id) \
                   OR EXISTS (SELECT 1 FROM album_event ae WHERE ae.album_id = a.id AND ae.event_id = p.event_id)) \
               ORDER BY a.created_at LIMIT 1) END"
    )
}

fn scope_clause(filter: &MapFilter, year: bool) -> Scope {
    let mut sql =
        format!(" FROM picture p JOIN event e ON e.id = p.event_id {NAMED_EVENT_JOIN} WHERE 1 = 1");
    let mut args = Vec::new();
    if let Some(person) = filter.person_id {
        sql.push_str(
            " AND EXISTS (SELECT 1 FROM face f WHERE f.picture_id = p.id AND f.status = 'confirmed' AND f.person_id = ?)",
        );
        args.push(Value::Text(person.to_string()));
    }
    if filter.match_all_people {
        for id in &filter.people {
            sql.push_str(
                " AND EXISTS (SELECT 1 FROM face f WHERE f.picture_id = p.id AND f.status = 'confirmed' AND f.person_id = ?)",
            );
            args.push(Value::Text(id.to_string()));
        }
    } else if !filter.people.is_empty() {
        let marks = vec!["?"; filter.people.len()].join(", ");
        sql.push_str(&format!(
            " AND EXISTS (SELECT 1 FROM face f WHERE f.picture_id = p.id AND f.status = 'confirmed' AND f.person_id IN ({marks}))"
        ));
        for id in &filter.people {
            args.push(Value::Text(id.to_string()));
        }
    }
    if let Some(album) = filter.album_id {
        sql.push_str(
            " AND (EXISTS (SELECT 1 FROM album_picture ap WHERE ap.album_id = ? AND ap.picture_id = p.id) \
             OR EXISTS (SELECT 1 FROM album_event ae WHERE ae.album_id = ? AND ae.event_id = p.event_id))",
        );
        args.push(Value::Text(album.to_string()));
        args.push(Value::Text(album.to_string()));
    }
    if let Some(event) = filter.event_id {
        sql.push_str(" AND p.event_id = ?");
        args.push(Value::Text(event.to_string()));
    }
    if let Some(keyword) = &filter.keyword {
        sql.push_str(
            " AND EXISTS (SELECT 1 FROM picture_keyword k WHERE k.picture_id = p.id AND k.keyword = ? COLLATE NOCASE)",
        );
        args.push(Value::Text(keyword.clone()));
    }
    if let Some(kind) = &filter.version_kind {
        sql.push_str(
            " AND EXISTS (SELECT 1 FROM version v WHERE v.picture_id = p.id AND v.kind = ?)",
        );
        args.push(Value::Text(kind.clone()));
    }
    if let Some(place) = cleaned(filter.place.as_deref()) {
        sql.push_str(
            " AND (p.place_city LIKE ? COLLATE NOCASE OR p.place_region LIKE ? COLLATE NOCASE \
             OR p.place_country LIKE ? COLLATE NOCASE OR p.place_location LIKE ? COLLATE NOCASE \
             OR e.place_city LIKE ? COLLATE NOCASE OR e.place_region LIKE ? COLLATE NOCASE \
             OR e.place_country LIKE ? COLLATE NOCASE OR e.place_location LIKE ? COLLATE NOCASE)",
        );
        let like = format!("%{place}%");
        for _ in 0..8 {
            args.push(Value::Text(like.clone()));
        }
    }
    if filter.untagged_faces {
        sql.push_str(
            " AND EXISTS (SELECT 1 FROM face f WHERE f.picture_id = p.id AND f.status != 'confirmed')",
        );
    }
    if filter.no_location {
        sql.push_str(
            " AND (p.latitude IS NULL OR p.longitude IS NULL) AND (e.latitude IS NULL OR e.longitude IS NULL)",
        );
    }
    if filter.no_date {
        sql.push_str(" AND p.date_year IS NULL AND named.date_year IS NULL");
    }
    if year && let (Some(from), Some(to)) = (filter.year_from, filter.year_to) {
        sql.push_str(
            " AND ((COALESCE(p.date_year, named.date_year) >= ? AND COALESCE(p.date_year, named.date_year) <= ?) OR (? = 1 AND COALESCE(p.date_year, named.date_year) IS NULL))",
        );
        args.push(Value::Integer(i64::from(from)));
        args.push(Value::Integer(i64::from(to)));
        args.push(Value::Integer(if filter.include_undated { 1 } else { 0 }));
    }
    Scope { sql, args }
}

fn map_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<MapPicture> {
    let id = parse_id(row.get(0)?)?;
    let latitude: Option<f64> = row.get(2)?;
    let longitude: Option<f64> = row.get(3)?;
    let located = latitude.zip(longitude);
    let precision = row
        .get::<_, Option<String>>(4)?
        .as_deref()
        .and_then(LocationPrecision::parse);
    Ok(MapPicture {
        id,
        has_thumbnail: row.get::<_, i64>(1)? != 0,
        latitude: located.map(|(value, _)| value),
        longitude: located.map(|(_, value)| value),
        precision,
        place: PlaceName {
            location: row.get(5)?,
            city: row.get(6)?,
            region: row.get(7)?,
            country: row.get(8)?,
        },
        year: row.get(9)?,
    })
}

fn parse_id(text: String) -> rusqlite::Result<Uuid> {
    Uuid::parse_str(&text).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(error))
    })
}

fn search_cities(cities: &[City], query: &str) -> Vec<PlaceHit> {
    let query = fold(query.trim());
    if query.chars().count() < 2 {
        return Vec::new();
    }
    let mut found: Vec<&City> = cities
        .iter()
        .filter(|city| city_matches(city, &query))
        .collect();
    found.sort_by(|a, b| {
        b.population
            .cmp(&a.population)
            .then_with(|| a.name.cmp(&b.name))
    });
    found.truncate(SEARCH_LIMIT);
    found.into_iter().map(place_hit).collect()
}

fn place_hit(city: &City) -> PlaceHit {
    PlaceHit {
        name: city.name.clone(),
        region: city.region.clone(),
        country: city.country.clone(),
        latitude: f64::from(city.lat),
        longitude: f64::from(city.lon),
    }
}

fn city_matches(city: &City, query: &str) -> bool {
    let name = fold(&city.name);
    let ascii = fold(&city.ascii);
    name.starts_with(query)
        || ascii.starts_with(query)
        || starts_word(&name, query)
        || starts_word(&ascii, query)
}

fn starts_word(folded: &str, query: &str) -> bool {
    folded
        .split(|c: char| !c.is_alphanumeric())
        .any(|word| !word.is_empty() && word.starts_with(query))
}

fn closest(cities: &[City], latitude: f64, longitude: f64) -> Option<&City> {
    cities.iter().min_by(|left, right| {
        distance(latitude, longitude, left)
            .partial_cmp(&distance(latitude, longitude, right))
            .unwrap_or(std::cmp::Ordering::Equal)
    })
}

fn distance(latitude: f64, longitude: f64, city: &City) -> f64 {
    let x = (f64::from(city.lon) - longitude).to_radians()
        * ((latitude + f64::from(city.lat)) / 2.0).to_radians().cos();
    let y = (f64::from(city.lat) - latitude).to_radians();
    x * x + y * y
}

fn nonempty(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_owned())
    }
}

pub(crate) fn fold(value: &str) -> String {
    let mut out = String::new();
    for ch in value.to_lowercase().chars() {
        match ch {
            'à' | 'á' | 'â' | 'ä' | 'ã' | 'å' | 'ā' | 'ă' | 'ą' => out.push('a'),
            'ç' | 'ć' | 'č' | 'ĉ' => out.push('c'),
            'ď' | 'đ' => out.push('d'),
            'è' | 'é' | 'ê' | 'ë' | 'ē' | 'ĕ' | 'ė' | 'ę' => out.push('e'),
            'ì' | 'í' | 'î' | 'ï' | 'ī' | 'į' => out.push('i'),
            'ñ' | 'ń' | 'ň' => out.push('n'),
            'ò' | 'ó' | 'ô' | 'ö' | 'õ' | 'ō' | 'ő' => out.push('o'),
            'ù' | 'ú' | 'û' | 'ü' | 'ū' | 'ů' | 'ű' => out.push('u'),
            'ý' | 'ÿ' => out.push('y'),
            'ž' | 'ź' | 'ż' => out.push('z'),
            'ł' | 'ø' => out.push(if ch == 'ł' { 'l' } else { 'o' }),
            'œ' => out.push_str("oe"),
            'æ' => out.push_str("ae"),
            'ß' => out.push_str("ss"),
            other => out.push(other),
        }
    }
    out
}

fn gazetteer() -> &'static [City] {
    static CITIES: OnceLock<Vec<City>> = OnceLock::new();
    CITIES.get_or_init(|| parse_gazetteer(include_str!(env!("MEMORA_GAZETTEER"))))
}

fn parse_gazetteer(text: &str) -> Vec<City> {
    text.lines()
        .filter_map(|line| {
            let fields: Vec<&str> = line.split('\t').collect();
            if fields.len() < 7 {
                return None;
            }
            let lat: f32 = fields[4].parse().ok()?;
            let lon: f32 = fields[5].parse().ok()?;
            let population: u32 = fields[6].parse().unwrap_or(0);
            Some(City {
                name: fields[0].to_owned(),
                ascii: fields[1].to_owned(),
                region: fields[2].to_owned(),
                country: fields[3].to_owned(),
                lat,
                lon,
                population,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog;
    use crate::db::open_in_memory;
    use crate::metadata::LocationPrecision;

    fn sample() -> Vec<City> {
        vec![
            city(
                "Paris",
                "Ile-de-France",
                "France",
                48.8566,
                2.3522,
                2_000_000,
            ),
            city(
                "Lyon",
                "Auvergne-Rhone-Alpes",
                "France",
                45.764,
                4.8357,
                500_000,
            ),
            city(
                "New York",
                "New York",
                "United States",
                40.7128,
                -74.006,
                8_000_000,
            ),
        ]
    }

    fn city(name: &str, region: &str, country: &str, lat: f32, lon: f32, population: u32) -> City {
        City {
            name: name.to_owned(),
            ascii: name.to_owned(),
            region: region.to_owned(),
            country: country.to_owned(),
            lat,
            lon,
            population,
        }
    }

    fn point(latitude: f64, longitude: f64) -> GpsPosition {
        GpsPosition {
            latitude,
            longitude,
            altitude: None,
        }
    }

    #[test]
    fn nearest_city_is_the_closest() {
        let cities = sample();
        let found = closest(&cities, 45.75, 4.85).unwrap();
        assert_eq!(found.name, "Lyon");
    }

    #[test]
    fn search_matches_the_start_of_a_word() {
        let cities = sample();
        let hits = search_cities(&cities, "york");
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].name, "New York");
        assert!(search_cities(&cities, "a").is_empty());
        assert!(
            search_cities(&cities, "ly")
                .iter()
                .any(|hit| hit.name == "Lyon")
        );
    }

    #[test]
    fn precision_decides_the_point_and_the_place_name() {
        let cities = sample();
        let dropped = point(45.77, 4.85);
        let exact = resolve_location(dropped, LocationPrecision::Exact, false, &cities).unwrap();
        assert!((exact.gps.latitude - 45.77).abs() < 1e-9);
        assert_eq!(exact.place.city.as_deref(), Some("Lyon"));

        let city = resolve_location(dropped, LocationPrecision::City, false, &cities).unwrap();
        assert!((city.gps.latitude - 45.764).abs() < 1e-3);
        assert_eq!(city.precision, LocationPrecision::City);

        let region = resolve_location(dropped, LocationPrecision::Region, false, &cities).unwrap();
        assert!(region.place.city.is_none());
        assert_eq!(region.place.region.as_deref(), Some("Auvergne-Rhone-Alpes"));

        let country =
            resolve_location(dropped, LocationPrecision::Country, false, &cities).unwrap();
        assert!(country.place.city.is_none());
        assert!(country.place.region.is_none());
        assert_eq!(country.place.country.as_deref(), Some("France"));

        let searched = resolve_location(dropped, LocationPrecision::Exact, true, &cities).unwrap();
        assert_eq!(searched.precision, LocationPrecision::City);
        assert!((searched.gps.latitude - 45.764).abs() < 1e-3);
    }

    #[test]
    fn the_null_island_point_is_rejected() {
        let error =
            resolve_location(point(0.0, 0.0), LocationPrecision::Exact, false, &[]).unwrap_err();
        assert!(matches!(error, CoreError::InvalidLocation));
    }

    #[test]
    fn bundled_places_include_paris() {
        let hits = search_places("Paris");
        assert!(
            hits.iter()
                .any(|hit| hit.name == "Paris" && hit.country == "France")
        );
    }

    #[test]
    fn bundled_places_include_vittel() {
        let hits = search_places("Vittel");
        assert!(
            hits.iter()
                .any(|hit| hit.name == "Vittel" && hit.country == "France")
        );
    }

    #[test]
    fn the_map_filters_by_person_year_and_keyword() {
        let conn = open_in_memory().unwrap();
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES ('e', 'Undated', 0)",
            [],
        )
        .unwrap();
        let older = Uuid::from_u128(1);
        let newer = Uuid::from_u128(2);
        let undated = Uuid::from_u128(3);
        let person = Uuid::from_u128(4);
        insert(
            &conn,
            "e",
            &older.to_string(),
            Some(1990),
            Some(48.0),
            Some(2.0),
        );
        insert(
            &conn,
            "e",
            &newer.to_string(),
            Some(2020),
            Some(40.0),
            Some(-74.0),
        );
        insert(&conn, "e", &undated.to_string(), None, None, None);
        conn.execute(
            "INSERT INTO version (id, picture_id, path, kind, is_primary, format, image_hash, file_hash, file_size, created_at)
             VALUES ('v1', ?1, 'a.jpg', 'original', 1, 'jpeg', 'h', 'f', 1, 0)",
            [older.to_string()],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO person (id, display_name, created_at) VALUES (?1, 'Ada', 0)",
            [person.to_string()],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO face (id, picture_id, version_id, x, y, width, height, person_id, status, source, created_at)
             VALUES ('f1', ?1, 'v1', 0, 0, 0.2, 0.2, ?2, 'confirmed', 'manual', 0)",
            (older.to_string(), person.to_string()),
        )
        .unwrap();
        conn.execute(
            "INSERT INTO picture_keyword (picture_id, keyword) VALUES (?1, 'Family')",
            [older.to_string()],
        )
        .unwrap();

        let of_ada = map_pictures(
            &conn,
            &MapFilter {
                person_id: Some(person),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(ids(&of_ada), vec![older]);

        let recent = map_pictures(
            &conn,
            &MapFilter {
                year_from: Some(2010),
                year_to: Some(2024),
                include_undated: false,
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(ids(&recent), vec![newer]);
        assert_eq!(recent.year_min, Some(1990));
        assert_eq!(recent.year_max, Some(2020));

        let with_undated = map_pictures(
            &conn,
            &MapFilter {
                year_from: Some(2010),
                year_to: Some(2024),
                include_undated: true,
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(ids(&with_undated), vec![newer, undated]);

        let family = map_pictures(
            &conn,
            &MapFilter {
                keyword: Some(" family ".into()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(ids(&family), vec![older]);

        let colorized = map_pictures(
            &conn,
            &MapFilter {
                version_kind: Some("colorized".into()),
                ..Default::default()
            },
        )
        .unwrap();
        assert!(colorized.pictures.is_empty());
    }

    #[test]
    fn placing_a_picture_writes_the_point_and_can_be_cleared() {
        let mut conn = open_in_memory().unwrap();
        let event = Uuid::from_u128(8);
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES (?1, 'Undated', 0)",
            [event.to_string()],
        )
        .unwrap();
        let id = Uuid::nil();
        insert(&conn, &event.to_string(), &id.to_string(), None, None, None);

        place_picture(
            Path::new("."),
            &mut conn,
            &PlaceRequest {
                id,
                latitude: 48.70,
                longitude: 2.35,
                precision: LocationPrecision::City,
                from_search: false,
            },
        )
        .unwrap();
        let details = catalog::picture_details(&conn, id).unwrap();
        assert!(details.place.city.is_some());
        assert_ne!(details.gps.unwrap().latitude, 48.70);
        assert_eq!(
            catalog::location_precision(&conn, id).unwrap().as_deref(),
            Some("city")
        );

        let clear = MetadataPatch {
            gps: FieldChange::Clear,
            place: FieldChange::Clear,
            ..Default::default()
        };
        editing::edit_picture(Path::new("."), &mut conn, id, &clear).unwrap();
        assert!(catalog::picture_details(&conn, id).unwrap().gps.is_none());
        assert_eq!(catalog::location_precision(&conn, id).unwrap(), None);
    }

    #[test]
    fn an_event_location_fills_in_only_pictures_without_one() {
        let conn = open_in_memory().unwrap();
        let event = Uuid::from_u128(8);
        conn.execute(
            "INSERT INTO event (id, folder, created_at) VALUES (?1, 'Undated', 0)",
            [event.to_string()],
        )
        .unwrap();
        let own = Uuid::from_u128(1);
        let bare = Uuid::from_u128(2);
        insert(
            &conn,
            &event.to_string(),
            &own.to_string(),
            None,
            Some(10.0),
            Some(20.0),
        );
        insert(
            &conn,
            &event.to_string(),
            &bare.to_string(),
            None,
            None,
            None,
        );

        place_event(
            &conn,
            &PlaceRequest {
                id: event,
                latitude: 48.86,
                longitude: 2.35,
                precision: LocationPrecision::City,
                from_search: true,
            },
        )
        .unwrap();

        let view = map_pictures(&conn, &MapFilter::default()).unwrap();
        let own_row = view
            .pictures
            .iter()
            .find(|picture| picture.id == own)
            .unwrap();
        let bare_row = view
            .pictures
            .iter()
            .find(|picture| picture.id == bare)
            .unwrap();
        assert_eq!(own_row.latitude, Some(10.0));
        assert_eq!(own_row.longitude, Some(20.0));
        assert!(bare_row.latitude.is_some());
        assert_ne!(bare_row.latitude, Some(10.0));
        assert_eq!(picture_latitude(&conn, &bare.to_string()), None);
        assert_eq!(picture_latitude(&conn, &own.to_string()), Some(10.0));

        clear_event_location(&conn, event).unwrap();
        let again = map_pictures(&conn, &MapFilter::default()).unwrap();
        let bare_again = again
            .pictures
            .iter()
            .find(|picture| picture.id == bare)
            .unwrap();
        assert_eq!(bare_again.latitude, None);
    }

    fn insert(
        conn: &Connection,
        event: &str,
        id: &str,
        year: Option<i32>,
        lat: Option<f64>,
        lon: Option<f64>,
    ) {
        conn.execute(
            "INSERT INTO picture (id, event_id, date_year, latitude, longitude, has_thumbnail, imported_at)
             VALUES (?1, ?2, ?3, ?4, ?5, 0, 0)",
            (id, event, year, lat, lon),
        )
        .unwrap();
    }

    fn ids(view: &MapPictures) -> Vec<Uuid> {
        view.pictures.iter().map(|picture| picture.id).collect()
    }

    fn picture_latitude(conn: &Connection, id: &str) -> Option<f64> {
        conn.query_row("SELECT latitude FROM picture WHERE id = ?1", [id], |row| {
            row.get(0)
        })
        .unwrap()
    }
}
