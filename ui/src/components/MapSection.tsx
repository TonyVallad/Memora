import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import {
  GeoJSONSource,
  LngLatBounds,
  Map as MapLibreMap,
  setWorkerUrl,
  type MapGeoJSONFeature,
  type StyleSpecification,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

// The picture layer is built in this worker. The default URL points at a file Vite does not
// serve, so the map draws tiles and the pins never appear.
setWorkerUrl(maplibreWorkerUrl);

import {
  VERSION_KINDS,
  api,
  asCommandError,
  type CommandError,
  type MapFilter,
  type MapPicture,
  type MapStyle,
  type PersonSummary,
} from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { personLabel } from "../personLabel";
import { thumbnailUrl } from "../thumbnails";
import { ErrorText } from "./ErrorText";
import { Viewer } from "./Viewer";

const MAP_STYLES: MapStyle[] = ["map", "satellite", "dark", "grey"];

/** Turns a vertical wheel into sideways scrolling while the pointer is over a picture row. */
function bindHorizontalWheel(node: HTMLDivElement | null): (() => void) | undefined {
  if (!node) return undefined;
  const onWheel = (event: WheelEvent) => {
    const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    const delta = horizontal ? event.deltaX : event.deltaY;
    if (delta === 0 || node.scrollWidth <= node.clientWidth + 1) return;
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
    event.preventDefault();
    node.scrollLeft +=
      delta * (event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? node.clientWidth : unit);
  };
  node.addEventListener("wheel", onWheel, { passive: false });
  return () => node.removeEventListener("wheel", onWheel);
}

const STRIP_MIN = 64;
const STRIP_MAX = 480;
const KINDS = ["original", ...VERSION_KINDS] as const;
const CLUSTER_LIMIT = 80;

interface Props {
  personId: string | null;
  libraryPath: string;
  mapStyle: MapStyle;
  onMapStyle: (style: MapStyle) => void;
  stripHeight: number;
  onStripHeight: (height: number, commit: boolean) => void;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenPerson: (id: string) => void;
  embedded?: boolean;
  albumId?: string | null;
  eventId?: string | null;
  place?: string | null;
  matchAllPeople?: boolean;
  untaggedFaces?: boolean;
  noLocation?: boolean;
  noDate?: boolean;
  forcedPeople?: string[];
  forcedYears?: { from: number; to: number } | null;
  forcedKeyword?: string | null;
  forcedVersion?: string | null;
}

export function MapView({
  personId,
  libraryPath,
  mapStyle,
  onMapStyle,
  stripHeight,
  onStripHeight,
  registerVersionDrop,
  onOpenPerson,
  embedded = false,
  albumId = null,
  eventId = null,
  place = null,
  matchAllPeople = false,
  untaggedFaces = false,
  noLocation = false,
  noDate = false,
  forcedPeople,
  forcedYears = null,
  forcedKeyword = null,
  forcedVersion = null,
}: Props) {
  const t = useT();
  const { libraryVersion } = useImport();
  const [view, setView] = useState<MapPicture[] | null>(null);
  const [dir, setDir] = useState("");
  const [yearMin, setYearMin] = useState<number | null>(null);
  const [yearMax, setYearMax] = useState<number | null>(null);
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);
  const [narrowed, setNarrowed] = useState(false);
  const [includeUndated, setIncludeUndated] = useState(true);
  const [people, setPeople] = useState<string[]>([]);
  const [known, setKnown] = useState<PersonSummary[]>([]);
  const [personQuery, setPersonQuery] = useState("");
  const [keyword, setKeyword] = useState("");
  const [committedKeyword, setCommittedKeyword] = useState("");
  const [versionKind, setVersionKind] = useState("");
  const [strip, setStrip] = useState<string[]>([]);
  const [bounds, setBounds] = useState<LngLatBounds | null>(null);
  const [layersOpen, setLayersOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [viewer, setViewer] = useState<{ pictures: MapPicture[]; index: number } | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<CommandError | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const ceilingRef = useRef(STRIP_MAX);
  const [ceiling, setCeiling] = useState(STRIP_MAX);
  const mapRef = useRef<MapLibreMap | null>(null);
  const pendingRef = useRef<{ pictures: MapPicture[]; fit: boolean } | null>(null);
  const picturesRef = useRef<MapPicture[]>([]);
  const hoveredRef = useRef<string | null>(null);
  const fitKeyRef = useRef("");
  const styleKeyRef = useRef("");
  const userMovedRef = useRef(false);
  const dragRef = useRef<{ y: number; height: number } | null>(null);
  const layerMenuRef = useRef<HTMLDivElement>(null);

  const yearFrom = narrowed || !includeUndated ? from : null;
  const yearTo = narrowed || !includeUndated ? to : null;
  const attribution = t(attributionMessage(mapStyle));

  useEffect(() => {
    let cancelled = false;
    void api.listPeople().then(
      (listed) => {
        if (!cancelled) setKnown(listed.items);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const map = new MapLibreMap({
      container,
      style: styleFor(mapStyle, attribution),
      center: [0, 20],
      zoom: 1.4,
      dragRotate: false,
      pitchWithRotate: false,
    });
    mapRef.current = map;
    styleKeyRef.current = styleKey(mapStyle, attribution);
    let disposed = false;
    const restore = () => {
      if (map.getSource("pictures")) return;
      addPictures(map);
      const pending = pendingRef.current;
      pendingRef.current = null;
      const pictures = pending?.pictures ?? picturesRef.current;
      geoSource(map)?.setData(toCollection(pictures));
      showHover(map, hoveredRef.current, pictures);
      if (pending?.fit) {
        userMovedRef.current = false;
        fitTo(map, pictures);
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            if (!disposed && !userMovedRef.current && mapRef.current) {
              fitTo(mapRef.current, picturesRef.current);
            }
          });
        });
      }
      for (const layer of ["clusters", "pins"]) {
        map.on("mouseenter", layer, () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", layer, () => {
          map.getCanvas().style.cursor = "";
        });
      }
      setBounds(map.getBounds());
    };
    map.on("style.load", restore);
    if (map.isStyleLoaded()) restore();
    map.on("click", (event) => {
      const feature = map.queryRenderedFeatures(event.point, {
        layers: ["clusters", "pins"],
      })[0];
      if (!feature) {
        setStrip([]);
        return;
      }
      if (feature.properties?.cluster) {
        openCluster(map, feature, setStrip);
        return;
      }
      const id = feature.properties?.id;
      setStrip(typeof id === "string" ? [id] : []);
    });
    map.on("dragstart", () => {
      userMovedRef.current = true;
    });
    map.on("zoomstart", (event) => {
      if (event.originalEvent) userMovedRef.current = true;
    });
    map.on("moveend", () => setBounds(map.getBounds()));
    map.on("idle", () => ensureVisibleCounts(map));
    const observer = new ResizeObserver(() => map.resize());
    observer.observe(container);
    return () => {
      disposed = true;
      observer.disconnect();
      map.remove();
      mapRef.current = null;
    };
    // Created once. Changing the base map calls setStyle on this same map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const key = styleKey(mapStyle, attribution);
    if (!map || styleKeyRef.current === key) return;
    styleKeyRef.current = key;
    map.setStyle(styleFor(mapStyle, attribution), { diff: false });
  }, [mapStyle, attribution]);

  useEffect(() => {
    const filter: MapFilter = {
      personId,
      people: forcedPeople ?? people,
      keyword: forcedKeyword ?? (committedKeyword || null),
      versionKind: forcedVersion ?? (versionKind || null),
      yearFrom: forcedYears?.from ?? yearFrom,
      yearTo: forcedYears?.to ?? yearTo,
      includeUndated: forcedYears ? false : includeUndated,
      albumId,
      eventId,
      place,
      matchAllPeople,
      untaggedFaces,
      noLocation,
      noDate,
    };
    const fitKey = [
      personId ?? "",
      (forcedPeople ?? people).join("|"),
      filter.keyword ?? "",
      filter.versionKind ?? "",
      filter.yearFrom ?? "",
      filter.yearTo ?? "",
      includeUndated,
      albumId ?? "",
      eventId ?? "",
      place ?? "",
      matchAllPeople,
      untaggedFaces,
      noLocation,
      noDate,
    ].join(";");
    let cancelled = false;
    void api.mapPictures(filter).then(
      (next) => {
        if (cancelled) return;
        setLoadError(null);
        setView(next.pictures);
        setDir(next.thumbnailsDir);
        setYearMin(next.yearMin);
        setYearMax(next.yearMax);
        setFrom((current) => current ?? next.yearMin);
        setTo((current) => current ?? next.yearMax);
        setStrip((current) =>
          current.filter((id) => next.pictures.some((picture) => picture.id === id)),
        );
        picturesRef.current = next.pictures;
        const fit = fitKey !== fitKeyRef.current;
        fitKeyRef.current = fitKey;
        if (fit) userMovedRef.current = false;
        const map = mapRef.current;
        if (!map) return;
        const source = geoSource(map);
        if (!source) {
          pendingRef.current = { pictures: next.pictures, fit };
          return;
        }
        source.setData(toCollection(next.pictures));
        showHover(map, hoveredRef.current, next.pictures);
        if (fit) fitTo(map, next.pictures);
        setBounds(map.getBounds());
        // The profile page often gains a scrollbar, or the picture row, after this fit.
        // Fit once more once that layout has settled, unless the user has moved the map.
        if (fit) {
          window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => {
              if (!cancelled && !userMovedRef.current && mapRef.current) {
                fitTo(mapRef.current, picturesRef.current);
              }
            });
          });
        }
      },
      (reason: unknown) => {
        if (!cancelled) setLoadError(asCommandError(reason));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [
    personId,
    people,
    committedKeyword,
    versionKind,
    yearFrom,
    yearTo,
    includeUndated,
    libraryVersion,
    albumId,
    eventId,
    place,
    matchAllPeople,
    untaggedFaces,
    noLocation,
    noDate,
    forcedPeople,
    forcedYears,
    forcedKeyword,
    forcedVersion,
  ]);

  useEffect(() => {
    if (!layersOpen) return;
    const close = (event: globalThis.PointerEvent) => {
      if (!layerMenuRef.current?.contains(event.target as Node)) setLayersOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLayersOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [layersOpen]);

  const pictures = view ?? [];
  const locatedCount = pictures.filter((picture) => picture.latitude != null).length;
  const inView = picturesInView(pictures, bounds).sort((a, b) => (b.year ?? -1) - (a.year ?? -1));

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    showHover(map, hovered, view ?? []);
  }, [hovered, view]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const measure = () => {
      const next = measureStripCeiling(view);
      ceilingRef.current = next;
      setCeiling((current) => (current === next ? current : next));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(view);
    return () => observer.disconnect();
  }, [inView.length]);

  const stripPictures = strip
    .map((id) => pictures.find((picture) => picture.id === id))
    .filter((picture): picture is MapPicture => picture != null)
    .sort((a, b) => (b.year ?? -1) - (a.year ?? -1));
  const personMatches = personQuery.trim()
    ? known
        .filter((person) => !people.includes(person.id) && nameMatches(person, personQuery))
        .slice(0, 6)
    : [];
  const chosen = known.filter((person) => people.includes(person.id));

  const shownStrip = Math.min(stripHeight, ceiling);

  const startResize = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const view = viewRef.current;
    if (view) {
      const next = measureStripCeiling(view);
      ceilingRef.current = next;
    }
    dragRef.current = {
      y: event.clientY,
      height: Math.min(stripHeight, ceilingRef.current),
    };
  };

  const resizeHeight = (clientY: number) => {
    const drag = dragRef.current;
    if (!drag) return null;
    const view = viewRef.current;
    const limit = view ? measureStripCeiling(view) : ceilingRef.current;
    ceilingRef.current = limit;
    return clampStrip(drag.height + drag.y - clientY, limit);
  };

  const moveResize = (event: PointerEvent<HTMLDivElement>) => {
    const next = resizeHeight(event.clientY);
    if (next == null) return;
    onStripHeight(next, false);
  };

  const endResize = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    if (event.clientY === drag.y) return;
    const view = viewRef.current;
    const limit = view ? measureStripCeiling(view) : ceilingRef.current;
    ceilingRef.current = limit;
    setCeiling((current) => (current === limit ? current : limit));
    onStripHeight(clampStrip(drag.height + drag.y - event.clientY, limit), true);
  };

  return (
    <div ref={viewRef} className={embedded ? "map-view profile-map" : "map-view"}>
      {loadError && !view && <ErrorText error={loadError} />}
      {view == null && !loadError && <p className="muted">{t("loading")}</p>}
      <div className="map-body">
        <div className="map-stage">
          <div ref={containerRef} className="map-canvas" />
          <div className="map-overlay-left">
            {view && <p className="map-count">{t("map-located", { count: locatedCount })}</p>}
            {view && locatedCount === 0 && <p className="map-count">{t("map-empty")}</p>}
            <div className="map-legend">
              <span>
                <i className="map-dot exact" />
                {t("map-legend-exact")}
              </span>
              <span>
                <i className="map-dot approximate" />
                {t("map-legend-approximate")}
              </span>
            </div>
          </div>
          <div className="map-layers" ref={layerMenuRef}>
            <button
              type="button"
              className="map-overlay-button"
              aria-expanded={layersOpen}
              aria-haspopup="menu"
              onClick={() => setLayersOpen((open) => !open)}
            >
              {t(`map-style-${mapStyle}`)}
            </button>
            {layersOpen && (
              <div className="map-layer-menu" role="menu">
                {MAP_STYLES.map((item) => (
                  <button
                    key={item}
                    type="button"
                    role="menuitemradio"
                    aria-checked={item === mapStyle}
                    className={item === mapStyle ? "active" : undefined}
                    onClick={() => {
                      onMapStyle(item);
                      setLayersOpen(false);
                    }}
                  >
                    {t(`map-style-${item}`)}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            className="map-filter-toggle"
            aria-expanded={filtersOpen}
            aria-controls="map-filters"
            aria-label={t(filtersOpen ? "map-filters-hide" : "map-filters-show")}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <span className={filtersOpen ? "map-chevron right" : "map-chevron left"} />
          </button>
          {stripPictures.length > 0 && (
            <div className="map-strip" ref={bindHorizontalWheel}>
              {stripPictures.map((picture, index) => (
                <button
                  key={picture.id}
                  type="button"
                  className="map-thumb"
                  onClick={() => setViewer({ pictures: stripPictures, index })}
                >
                  <Thumb picture={picture} dir={dir} />
                </button>
              ))}
            </div>
          )}
        </div>
        {filtersOpen && (
          <div className="map-filters" id="map-filters">
            {yearMin != null && yearMax != null && from != null && to != null && (
              <>
                <label>
                  <span>
                    {t("map-year-from")} {from}
                  </span>
                  <input
                    type="range"
                    min={yearMin}
                    max={yearMax}
                    value={from}
                    onChange={(event) => {
                      const next = Number(event.target.value);
                      setNarrowed(true);
                      setFrom(next);
                      setTo((current) => (current != null && current < next ? next : current));
                    }}
                  />
                </label>
                <label>
                  <span>
                    {t("map-year-to")} {to}
                  </span>
                  <input
                    type="range"
                    min={yearMin}
                    max={yearMax}
                    value={to}
                    onChange={(event) => {
                      const next = Number(event.target.value);
                      setNarrowed(true);
                      setTo(next);
                      setFrom((current) => (current != null && current > next ? next : current));
                    }}
                  />
                </label>
                <label className="map-check">
                  <input
                    type="checkbox"
                    checked={includeUndated}
                    onChange={(event) => setIncludeUndated(event.target.checked)}
                  />
                  <span>{t("map-include-undated")}</span>
                </label>
              </>
            )}
            <label>
              <span>{t("map-people")}</span>
              <input
                value={personQuery}
                placeholder={t("map-people-placeholder")}
                onChange={(event) => setPersonQuery(event.target.value)}
              />
            </label>
            <label>
              <span>{t("map-keyword")}</span>
              <input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                onBlur={() => setCommittedKeyword(keyword.trim())}
                onKeyDown={(event) => {
                  if (event.key === "Enter") setCommittedKeyword(keyword.trim());
                }}
              />
            </label>
            <label>
              <span>{t("map-version")}</span>
              <select value={versionKind} onChange={(event) => setVersionKind(event.target.value)}>
                <option value="">{t("map-version-any")}</option>
                {KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {t(`version-kind-${kind}`)}
                  </option>
                ))}
              </select>
            </label>
            {chosen.length > 0 && (
              <div className="map-chips">
                {chosen.map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => setPeople((current) => current.filter((id) => id !== person.id))}
                  >
                    {personLabel(person)} ×
                  </button>
                ))}
              </div>
            )}
            {personMatches.length > 0 && (
              <ul className="map-places">
                {personMatches.map((person) => (
                  <li key={person.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setPeople((current) => [...current, person.id]);
                        setPersonQuery("");
                      }}
                    >
                      {personLabel(person)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      {inView.length > 0 && (
        <div className="map-banner">
          <div
            className="map-strip-resize"
            role="separator"
            aria-orientation="horizontal"
            aria-label={t("map-strip-resize")}
            aria-valuemin={STRIP_MIN}
            aria-valuemax={Math.min(STRIP_MAX, ceiling)}
            aria-valuenow={shownStrip}
            onPointerDown={startResize}
            onPointerMove={moveResize}
            onPointerUp={endResize}
            onPointerCancel={endResize}
          />
          <div
            className="map-in-view"
            ref={bindHorizontalWheel}
            style={{ "--strip-height": `${shownStrip}px` } as CSSProperties}
          >
            {inView.map((picture, index) => (
              <button
                key={picture.id}
                type="button"
                className="map-frame"
                onMouseEnter={() => {
                  hoveredRef.current = picture.id;
                  setHovered(picture.id);
                }}
                onMouseLeave={() => {
                  if (hoveredRef.current !== picture.id) return;
                  hoveredRef.current = null;
                  setHovered(null);
                }}
                onClick={() => setViewer({ pictures: inView, index })}
              >
                <Frame picture={picture} dir={dir} />
              </button>
            ))}
          </div>
        </div>
      )}
      {viewer && (
        <Viewer
          pictures={viewer.pictures.map((picture) => ({
            id: picture.id,
            hasThumbnail: picture.hasThumbnail,
          }))}
          startIndex={viewer.index}
          thumbnailsDir={dir}
          libraryPath={libraryPath}
          onClose={() => setViewer(null)}
          registerVersionDrop={registerVersionDrop}
          onOpenPerson={onOpenPerson}
        />
      )}
    </div>
  );
}

function Thumb({ picture, dir }: { picture: MapPicture; dir: string }) {
  const t = useT();
  if (!picture.hasThumbnail || !dir) {
    return <div className="thumb placeholder">{t("thumbnail-unavailable")}</div>;
  }
  return <img className="thumb" src={thumbnailUrl(dir, picture.id)} alt="" draggable={false} />;
}

function Frame({ picture, dir }: { picture: MapPicture; dir: string }) {
  const t = useT();
  if (!picture.hasThumbnail || !dir) {
    return <div className="thumb placeholder">{t("thumbnail-unavailable")}</div>;
  }
  return <img src={thumbnailUrl(dir, picture.id)} alt="" />;
}

function picturesInView(pictures: MapPicture[], bounds: LngLatBounds | null): MapPicture[] {
  if (!bounds) return [];
  return pictures.filter((picture) => {
    if (picture.latitude == null || picture.longitude == null) return false;
    return bounds.contains([picture.longitude, picture.latitude]);
  });
}

function styleKey(style: MapStyle, attribution: string): string {
  return `${style}\n${attribution}`;
}

function attributionMessage(style: MapStyle): string {
  return style === "map" ? "map-attribution" : `map-attribution-${style}`;
}

function nameMatches(person: PersonSummary, query: string): boolean {
  const folded = fold(personLabel(person));
  const q = fold(query.trim());
  if (!q) return false;
  return folded.startsWith(q) || folded.split(/[^a-z0-9]+/).some((word) => word.startsWith(q));
}

function fold(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";

function styleFor(style: MapStyle, attribution: string): StyleSpecification {
  const tiles = tilesFor(style);
  const sources: StyleSpecification["sources"] = {};
  const layers: StyleSpecification["layers"] = [];
  tiles.forEach((url, index) => {
    const id = `base-${index}`;
    sources[id] = {
      type: "raster",
      tiles: [url],
      tileSize: 256,
      ...(index === 0 ? { attribution } : {}),
    };
    layers.push({ id, type: "raster", source: id });
  });
  return { version: 8, sources, layers };
}

function tilesFor(style: MapStyle): string[] {
  switch (style) {
    case "map":
      return ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"];
    case "satellite":
      return [`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`];
    case "dark":
      return [
        `${ESRI}/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
        `${ESRI}/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`,
      ];
    case "grey":
      return [
        `${ESRI}/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
        `${ESRI}/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}`,
      ];
  }
}

function addPictures(map: MapLibreMap) {
  map.addSource("pictures", {
    type: "geojson",
    data: toCollection([]),
    cluster: true,
    clusterRadius: 50,
    clusterMaxZoom: 14,
  });
  for (let count = 2; count <= 300; count += 1) ensureIcon(map, String(count));
  map.addLayer({
    id: "clusters",
    type: "circle",
    source: "pictures",
    filter: ["has", "point_count"],
    paint: {
      "circle-color": "#2f6bed",
      "circle-radius": ["step", ["get", "point_count"], 18, 10, 22, 50, 28],
      "circle-stroke-width": 2,
      "circle-stroke-color": "#ffffff",
    },
  });
  map.addLayer({
    id: "cluster-count",
    type: "symbol",
    source: "pictures",
    filter: ["has", "point_count"],
    layout: {
      "icon-image": ["concat", "count-", ["to-string", ["get", "point_count_abbreviated"]]],
      "icon-size": 1,
      "icon-allow-overlap": true,
    },
  });
  map.addLayer({
    id: "pins",
    type: "circle",
    source: "pictures",
    filter: ["!", ["has", "point_count"]],
    paint: {
      "circle-radius": 6,
      "circle-color": ["case", ["==", ["get", "approximate"], 1], "#c4a35a", "#2f6bed"],
      "circle-stroke-width": 1.5,
      "circle-stroke-color": "#ffffff",
    },
  });
  map.addSource("hover", { type: "geojson", data: toCollection([]) });
  map.addLayer({
    id: "hover-pin",
    type: "circle",
    source: "hover",
    paint: HOVER_PIN,
  });
}

/** A green pin just larger than the others. Those have a radius of 6. */
const HOVER_PIN = {
  "circle-radius": 8,
  "circle-color": "#2fbe4f",
  "circle-opacity": 1,
  "circle-stroke-width": 1.5,
  "circle-stroke-color": "#ffffff",
} as const;

function showHover(map: MapLibreMap, id: string | null, pictures: MapPicture[]) {
  const source = map.getSource("hover");
  if (source?.type !== "geojson") return;
  if (map.getLayer("hover-pin")) {
    map.setPaintProperty("hover-pin", "circle-radius", HOVER_PIN["circle-radius"]);
    map.setPaintProperty("hover-pin", "circle-color", HOVER_PIN["circle-color"]);
    map.setPaintProperty("hover-pin", "circle-opacity", HOVER_PIN["circle-opacity"]);
    map.setPaintProperty("hover-pin", "circle-stroke-width", HOVER_PIN["circle-stroke-width"]);
    map.setPaintProperty("hover-pin", "circle-stroke-color", HOVER_PIN["circle-stroke-color"]);
  }
  const picture = id ? pictures.find((item) => item.id === id) : undefined;
  (source as GeoJSONSource).setData(toCollection(picture ? [picture] : []));
}

function geoSource(map: MapLibreMap): GeoJSONSource | null {
  const source = map.getSource("pictures");
  if (source?.type !== "geojson") return null;
  return source as GeoJSONSource;
}

function toCollection(pictures: MapPicture[]) {
  return {
    type: "FeatureCollection" as const,
    features: pictures.flatMap((picture) => {
      if (picture.latitude == null || picture.longitude == null) return [];
      return [
        {
          type: "Feature" as const,
          geometry: {
            type: "Point" as const,
            coordinates: [picture.longitude, picture.latitude],
          },
          properties: {
            id: picture.id,
            approximate: picture.precision != null && picture.precision !== "exact" ? 1 : 0,
          },
        },
      ];
    }),
  };
}

/** Largest picture-row height that still leaves the map at its minimum height. */
function measureStripCeiling(view: HTMLElement): number {
  const stage = view.querySelector(".map-stage");
  const minMap = stage instanceof HTMLElement ? cssPx(getComputedStyle(stage).minHeight) : 0;
  const viewStyle = getComputedStyle(view);
  const gaps = Math.max(0, view.childElementCount - 1) * cssPx(viewStyle.rowGap);
  const padding = cssPx(viewStyle.paddingTop) + cssPx(viewStyle.paddingBottom);
  let extra = 0;
  for (const child of view.children) {
    if (!(child instanceof HTMLElement)) continue;
    if (child.classList.contains("map-body") || child.classList.contains("map-banner")) continue;
    extra += child.offsetHeight;
  }
  const banner = view.querySelector(".map-banner");
  const handle = banner?.querySelector(".map-strip-resize");
  const handleHeight = handle instanceof HTMLElement ? handle.offsetHeight : 0;
  const bannerMargin =
    banner instanceof HTMLElement ? cssPx(getComputedStyle(banner).marginTop) : 0;
  return Math.floor(
    view.clientHeight - padding - minMap - gaps - extra - handleHeight - bannerMargin,
  );
}

function cssPx(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function clampStrip(height: number, ceiling: number): number {
  const max = Math.min(STRIP_MAX, Math.max(0, Math.floor(ceiling)));
  const min = Math.min(STRIP_MIN, max);
  return Math.min(max, Math.max(min, Math.round(height)));
}

function fitTo(map: MapLibreMap, pictures: MapPicture[]) {
  const container = map.getContainer();
  if (container.clientWidth < 10 || container.clientHeight < 10) return;
  const points = pictures.filter(
    (picture): picture is MapPicture & { latitude: number; longitude: number } =>
      picture.latitude != null && picture.longitude != null,
  );
  if (points.length === 0) return;
  map.resize();
  const first = points[0];
  if (points.length === 1 && first) {
    map.jumpTo({ center: [first.longitude, first.latitude], zoom: 8 });
    return;
  }
  const bounds = new LngLatBounds();
  for (const point of points) bounds.extend([point.longitude, point.latitude]);
  // Room for the pin itself, so a point on the edge is not drawn outside the view.
  map.fitBounds(bounds, { padding: 72, maxZoom: 12, duration: 0 });
}

function openCluster(
  map: MapLibreMap,
  feature: MapGeoJSONFeature,
  setStrip: (ids: string[]) => void,
) {
  const source = geoSource(map);
  const clusterId = Number(feature.properties?.cluster_id);
  const count = Number(feature.properties?.point_count);
  if (!source || !Number.isFinite(clusterId)) return;
  if (count > CLUSTER_LIMIT && feature.geometry.type === "Point") {
    const [lng, lat] = feature.geometry.coordinates;
    if (typeof lng !== "number" || typeof lat !== "number") return;
    void source.getClusterExpansionZoom(clusterId).then((zoom) => {
      map.easeTo({ center: [lng, lat], zoom });
    });
    return;
  }
  void source.getClusterLeaves(clusterId, CLUSTER_LIMIT, 0).then((leaves) => {
    const ids = leaves
      .map((leaf) => leaf.properties?.id)
      .filter((id): id is string => typeof id === "string");
    setStrip(ids);
  });
}

function ensureVisibleCounts(map: MapLibreMap) {
  if (!map.getLayer("clusters")) return;
  const features = map.queryRenderedFeatures({ layers: ["clusters"] });
  let added = false;
  for (const feature of features) {
    const label = String(feature.properties?.point_count_abbreviated ?? "");
    if (label && !map.hasImage(`count-${label}`)) {
      ensureIcon(map, label);
      added = true;
    }
  }
  if (added) map.triggerRepaint();
}

function ensureIcon(map: MapLibreMap, label: string) {
  const id = `count-${label}`;
  if (map.hasImage(id)) return;
  map.addImage(id, countImage(label), { pixelRatio: 2 });
}

function countImage(label: string): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (!context) return new ImageData(64, 64);
  context.fillStyle = "#2f6bed";
  context.beginPath();
  context.arc(32, 32, 30, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#ffffff";
  context.font = label.length > 3 ? "600 16px sans-serif" : "600 22px sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(label, 32, 33);
  return context.getImageData(0, 0, 64, 64);
}
