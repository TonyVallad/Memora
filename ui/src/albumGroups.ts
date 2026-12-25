import type { AlbumSummary, AlbumsListGroup, Language, PartialDate } from "./api";
import { formatAlbumMonthGroup } from "./dates";
import type { Translate } from "./i18n";

export interface AlbumSectionGroup {
  key: string;
  title: string | null;
  year?: number;
  month?: number;
  albums: AlbumSummary[];
}

export function buildAlbumSections(
  roots: AlbumSummary[],
  mode: AlbumsListGroup,
): AlbumSectionGroup[] {
  if (mode === "none") {
    return [{ key: "all", title: null, albums: roots }];
  }
  const buckets = new Map<string, AlbumSectionGroup>();
  for (const album of roots) {
    const section = albumSectionFor(album);
    const current = buckets.get(section.key) ?? { ...section, albums: [] };
    current.albums.push(album);
    buckets.set(section.key, current);
  }
  return [...buckets.values()]
    .sort((left, right) => albumSectionOrder(left) - albumSectionOrder(right))
    .map((section) => ({
      ...section,
      albums:
        section.key === "off-timeline" || section.key === "undated"
          ? sortAlbumsByName(section.albums)
          : sortAlbumsByStartDesc(section.albums),
    }));
}

export function albumSectionTitle(
  section: AlbumSectionGroup,
  language: Language,
  t: Translate,
): string | null {
  if (!section.title) return null;
  if (section.key === "off-timeline") return t("album-not-on-timeline");
  if (section.key === "undated") return t("date-undated");
  if (section.year && section.month) {
    return formatAlbumMonthGroup(section.year, section.month, language);
  }
  return section.title;
}

function albumSectionFor(album: AlbumSummary): Omit<AlbumSectionGroup, "albums"> {
  if (!album.onTimeline) return { key: "off-timeline", title: "off-timeline" };
  const start = album.start;
  if (!start) return { key: "undated", title: "undated" };
  if (start.precision === "decade") {
    return { key: `d-${start.decade}`, title: `${start.decade}s`, year: start.decade };
  }
  if (start.precision === "month" || start.precision === "day") {
    return {
      key: `y-${start.year}-m-${start.month}`,
      title: `${start.year}-${start.month}`,
      year: start.year,
      month: start.month,
    };
  }
  return { key: `y-${start.year}`, title: String(start.year), year: start.year };
}

function albumSectionOrder(section: AlbumSectionGroup): number {
  if (section.key === "off-timeline") return Number.NEGATIVE_INFINITY;
  if (section.key === "undated") return Number.NEGATIVE_INFINITY + 1;
  const year = section.year ?? 0;
  const month = section.month ?? 0;
  return -(year * 100 + month);
}

function sortAlbumsByName(albums: AlbumSummary[]): AlbumSummary[] {
  return [...albums].sort((left, right) => left.name.localeCompare(right.name));
}

function sortAlbumsByStartDesc(albums: AlbumSummary[]): AlbumSummary[] {
  return [...albums].sort((left, right) => {
    const byDate = albumStartKey(right.start).localeCompare(albumStartKey(left.start));
    if (byDate !== 0) return byDate;
    return left.name.localeCompare(right.name);
  });
}

function albumStartKey(start: PartialDate | null | undefined): string {
  if (!start) return "";
  if (start.precision === "decade") return `${String(start.decade).padStart(4, "0")}-00-00`;
  const month = start.precision === "year" ? 0 : start.month;
  const day = start.precision === "day" ? start.day : 0;
  return `${String(start.year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
