import { useEffect, useState } from "react";

import {
  api,
  type MapStyle,
  type PictureQuery,
  type SearchHit,
  type SearchSuggestion,
  type ViewMode,
} from "../api";
import { AlbumCover } from "./AlbumCover";
import { ProfileCrop } from "./ProfileCrop";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { GalleryBatchBar } from "./GalleryBatchBar";
import { toggleGroupSelection } from "./gallerySelection";
import { MapView } from "./MapSection";
import { PictureGallery } from "./PictureGallery";
import { TimelineView } from "./TimelineView";
import { Viewer } from "./Viewer";
import { SizeSlider } from "../previewSize";
import { rememberView, ViewModeBar } from "./ViewModeBar";

export type SearchChip =
  | { kind: "person"; id: string; label: string }
  | { kind: "place"; name: string }
  | { kind: "decade"; year: number }
  | { kind: "year"; year: number }
  | { kind: "keyword"; name: string }
  | { kind: "album"; id: string; name: string }
  | { kind: "version"; versionKind: string }
  | { kind: "status"; status: "untaggedFaces" | "noLocation" | "noDate" }
  | { kind: "text"; text: string };

export function chipKey(chip: SearchChip): string {
  switch (chip.kind) {
    case "person":
      return `person:${chip.id}`;
    case "place":
      return `place:${chip.name}`;
    case "decade":
      return `decade:${chip.year}`;
    case "year":
      return `year:${chip.year}`;
    case "keyword":
      return `keyword:${chip.name}`;
    case "album":
      return `album:${chip.id}`;
    case "version":
      return `version:${chip.versionKind}`;
    case "status":
      return `status:${chip.status}`;
    case "text":
      return `text:${chip.text}`;
  }
}

export function addChip(chips: SearchChip[], chip: SearchChip): SearchChip[] {
  const without =
    chip.kind === "person" || chip.kind === "text"
      ? chips.filter((item) => chipKey(item) !== chipKey(chip))
      : chips.filter(
          (item) =>
            item.kind !== chip.kind &&
            !(chip.kind === "year" && item.kind === "decade") &&
            !(chip.kind === "decade" && item.kind === "year"),
        );
  return [...without, chip];
}

export function chipLabel(
  chip: SearchChip,
  t: (id: string, args?: Record<string, string | number>) => string,
): string {
  switch (chip.kind) {
    case "person":
      return chip.label;
    case "place":
      return chip.name;
    case "decade":
      return t("search-decade", { year: chip.year });
    case "year":
      return String(chip.year);
    case "keyword":
      return chip.name;
    case "album":
      return chip.name;
    case "version":
      return t(`version-kind-${chip.versionKind}`);
    case "status":
      return t(`search-status-${chip.status}`);
    case "text":
      return chip.text;
  }
}

export function queryFromChips(
  chips: SearchChip[],
  range: { from: number; to: number } | null,
): PictureQuery {
  const people = chips.flatMap((chip) => (chip.kind === "person" ? [chip.id] : []));
  const place = chips.find((chip) => chip.kind === "place");
  const keyword = chips.find((chip) => chip.kind === "keyword");
  const album = chips.find((chip) => chip.kind === "album");
  const version = chips.find((chip) => chip.kind === "version");
  const texts = chips.flatMap((chip) => (chip.kind === "text" ? [chip.text] : []));
  const decade = chips.find((chip) => chip.kind === "decade");
  const year = chips.find((chip) => chip.kind === "year");
  let yearFrom = decade?.kind === "decade" ? decade.year : null;
  let yearTo = decade?.kind === "decade" ? decade.year + 9 : null;
  if (year?.kind === "year") {
    yearFrom = year.year;
    yearTo = year.year;
  }
  if (range) {
    yearFrom = yearFrom === null ? range.from : Math.max(yearFrom, range.from);
    yearTo = yearTo === null ? range.to : Math.min(yearTo, range.to);
  }
  return {
    people,
    matchAllPeople: people.length > 1,
    place: place?.kind === "place" ? place.name : null,
    yearFrom,
    yearTo,
    keyword: keyword?.kind === "keyword" ? keyword.name : null,
    text: texts.length > 0 ? texts.join(" ") : null,
    albumId: album?.kind === "album" ? album.id : null,
    versionKind: version?.kind === "version" ? version.versionKind : null,
    untaggedFaces: chips.some((chip) => chip.kind === "status" && chip.status === "untaggedFaces"),
    noLocation: chips.some((chip) => chip.kind === "status" && chip.status === "noLocation"),
    noDate: chips.some((chip) => chip.kind === "status" && chip.status === "noDate"),
  };
}

export function SearchBox({
  onPick,
  onText,
}: {
  onPick: (suggestion: SearchSuggestion) => void;
  onText: (text: string) => void;
}) {
  const t = useT();
  const [text, setText] = useState("");
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [thumbnailsDir, setThumbnailsDir] = useState("");

  useEffect(() => {
    const query = text.trim();
    if (query.length < 2) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void api.suggestSearch(query).then(
        (found) => {
          if (!cancelled) {
            setSuggestions(found.items);
            setThumbnailsDir(found.thumbnailsDir);
          }
        },
        () => undefined,
      );
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [text]);

  const shown = text.trim().length < 2 ? [] : suggestions;

  return (
    <form
      className="search-box"
      onSubmit={(event) => {
        event.preventDefault();
        const query = text.trim();
        if (query.length < 2) return;
        onText(query);
        setText("");
        setSuggestions([]);
      }}
    >
      <input
        value={text}
        placeholder={t("search-placeholder")}
        aria-label={t("search-placeholder")}
        onChange={(event) => setText(event.target.value)}
      />
      {shown.length > 0 && (
        <ul className="search-suggestions">
          {shown.map((suggestion) => (
            <li key={suggestionKey(suggestion)}>
              <button
                type="button"
                onClick={() => {
                  onPick(suggestion);
                  setText("");
                  setSuggestions([]);
                }}
              >
                <SuggestionThumb suggestion={suggestion} thumbnailsDir={thumbnailsDir} />
                <span className="muted">{t(`search-kind-${suggestion.kind}`)}</span>
                {suggestionText(suggestion, t)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

interface Props {
  profileId: string;
  chips: SearchChip[];
  onRemove: (chip: SearchChip) => void;
  libraryPath: string;
  mapStyle: MapStyle;
  onMapStyle: (style: MapStyle) => void;
  stripHeight: number;
  onStripHeight: (height: number, commit: boolean) => void;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenPerson: (id: string) => void;
  initialMode: ViewMode;
}

export function SearchSection({
  profileId,
  chips,
  onRemove,
  libraryPath,
  mapStyle,
  onMapStyle,
  stripHeight,
  onStripHeight,
  registerVersionDrop,
  onOpenPerson,
  initialMode,
}: Props) {
  const t = useT();
  const { libraryVersion } = useImport();
  const [mode, setMode] = useState<ViewMode>(initialMode);
  const [range, setRange] = useState<{ from: number; to: number } | null>(null);
  const [result, setResult] = useState<{ dir: string; hits: SearchHit[] } | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<number | null>(null);
  const [viewerHits, setViewerHits] = useState<SearchHit[]>([]);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const { run, error } = useAction();
  const query = queryFromChips(chips, range);
  const chosen = new Set(selected);

  useEffect(() => {
    const next = queryFromChips(chips, range);
    void run(async () => {
      const [found, people] = await Promise.all([api.searchPictures(next), api.listPeople()]);
      setResult({ dir: found.thumbnailsDir, hits: found.hits });
      setNames(Object.fromEntries(people.items.map((person) => [person.id, person.displayName])));
    });
  }, [run, libraryVersion, chips, range]);

  const changeMode = (next: ViewMode) => {
    setMode(next);
    rememberView(profileId, "search", next);
  };

  return (
    <div className={mode === "map" ? "search-page map-page" : "search-page"}>
      <div className="chip-row">
        {chips.map((chip) => (
          <button key={chipKey(chip)} type="button" className="chip" onClick={() => onRemove(chip)}>
            {chipLabel(chip, t)} ×
          </button>
        ))}
      </div>
      <div className="page-tools">
        <ViewModeBar mode={mode} onChange={changeMode} />
        {(mode === "grid" || mode === "timeline") && <SizeSlider kind="pictures" />}
        {mode === "grid" && (
          <GalleryBatchBar
            selecting={selecting}
            selected={selected}
            onSelectingChange={setSelecting}
            onSelectedChange={setSelected}
          />
        )}
      </div>
      <ErrorText error={error} />
      {result && <p className="muted">{t("picture-count", { count: result.hits.length })}</p>}
      {result && mode === "grid" && (
        <PictureGallery
          profileId={profileId}
          hits={result.hits}
          thumbnailsDir={result.dir}
          selecting={selecting}
          selected={chosen}
          onToggle={(id) =>
            setSelected((current) =>
              current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
            )
          }
          onToggleGroup={(ids) => setSelected((current) => toggleGroupSelection(current, ids))}
          onOpen={(index, sortedHits) => {
            setViewerHits(sortedHits);
            setOpen(index);
          }}
        />
      )}
      {result && mode === "timeline" && (
        <TimelineView
          hits={result.hits}
          thumbnailsDir={result.dir}
          names={names}
          lanes={query.people.length > 1}
          place="search"
          onOpen={(id, shown) => {
            setViewerHits(shown);
            setOpen(shown.findIndex((hit) => hit.id === id));
          }}
          onRange={(from, to) => setRange(from === null || to === null ? null : { from, to })}
        />
      )}
      {mode === "map" && (
        <MapView
          personId={null}
          libraryPath={libraryPath}
          mapStyle={mapStyle}
          onMapStyle={onMapStyle}
          stripHeight={stripHeight}
          onStripHeight={onStripHeight}
          registerVersionDrop={registerVersionDrop}
          onOpenPerson={onOpenPerson}
          albumId={query.albumId}
          place={query.place}
          matchAllPeople={query.matchAllPeople}
          untaggedFaces={query.untaggedFaces}
          noLocation={query.noLocation}
          noDate={query.noDate}
          forcedPeople={query.people}
          forcedYears={
            query.yearFrom != null && query.yearTo != null
              ? { from: query.yearFrom, to: query.yearTo }
              : null
          }
          forcedKeyword={query.keyword}
          forcedVersion={query.versionKind}
        />
      )}
      {result && open !== null && viewerHits[open] && (
        <Viewer
          pictures={viewerHits}
          startIndex={open}
          thumbnailsDir={result.dir}
          libraryPath={libraryPath}
          registerVersionDrop={registerVersionDrop}
          onOpenPerson={onOpenPerson}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

function SuggestionThumb({
  suggestion,
  thumbnailsDir,
}: {
  suggestion: SearchSuggestion;
  thumbnailsDir: string;
}) {
  if (!thumbnailsDir) return null;
  if (suggestion.kind === "person" && suggestion.avatar) {
    return (
      <ProfileCrop
        personId={suggestion.id}
        avatar={suggestion.avatar}
        thumbnailsDir={thumbnailsDir}
        className="suggest-cover"
      />
    );
  }
  if (suggestion.kind === "album" && suggestion.cover?.hasThumbnail) {
    return (
      <AlbumCover
        albumId={suggestion.id}
        picture={suggestion.cover}
        thumbnailsDir={thumbnailsDir}
        className="suggest-cover"
      />
    );
  }
  return null;
}

function suggestionKey(suggestion: SearchSuggestion): string {
  switch (suggestion.kind) {
    case "person":
      return `person:${suggestion.id}`;
    case "place":
      return `place:${suggestion.name}`;
    case "decade":
      return `decade:${suggestion.year}`;
    case "year":
      return `year:${suggestion.year}`;
    case "keyword":
      return `keyword:${suggestion.name}`;
    case "album":
      return `album:${suggestion.id}`;
    case "version":
      return `version:${suggestion.versionKind}`;
    case "status":
      return `status:${suggestion.status}`;
  }
}

function suggestionText(
  suggestion: SearchSuggestion,
  t: (id: string, args?: Record<string, string | number>) => string,
): string {
  switch (suggestion.kind) {
    case "person":
      return suggestion.label;
    case "place":
      return suggestion.name;
    case "decade":
      return t("search-decade", { year: suggestion.year });
    case "year":
      return String(suggestion.year);
    case "keyword":
      return suggestion.name;
    case "album":
      return suggestion.name;
    case "version":
      return t(`version-kind-${suggestion.versionKind}`);
    case "status":
      return t(`search-status-${suggestion.status}`);
  }
}

export function chipFromSuggestion(suggestion: SearchSuggestion): SearchChip {
  switch (suggestion.kind) {
    case "person":
      return { kind: "person", id: suggestion.id, label: suggestion.label };
    case "place":
      return { kind: "place", name: suggestion.name };
    case "decade":
      return { kind: "decade", year: suggestion.year };
    case "year":
      return { kind: "year", year: suggestion.year };
    case "keyword":
      return { kind: "keyword", name: suggestion.name };
    case "album":
      return { kind: "album", id: suggestion.id, name: suggestion.name };
    case "version":
      return { kind: "version", versionKind: suggestion.versionKind };
    case "status":
      return { kind: "status", status: suggestion.status };
  }
}
