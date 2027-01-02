import { useState, type ReactNode } from "react";

import type { LibraryStatistics, PersonSummary } from "../api";
import { formatPartialDate } from "../dates";
import { useLanguage, useT } from "../i18n";
import { PersonName } from "./PersonName";
import { PersonPhoto } from "./Portrait";
import { ColumnChart, RingChart, StatTile, type Column, type RingPart } from "./StatisticsCharts";
import { Thumbnail } from "./Thumbnail";
import { Viewer } from "./Viewer";

const CAMERA_TONES = ["series-1", "series-2", "series-3", "series-4", "series-5"] as const;

interface Props {
  statistics: LibraryStatistics;
  thumbnailsDir: string;
  libraryPath: string;
  hour24: boolean;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenPerson: (id: string) => void;
  onOpenAlbum: (id: string) => void;
  /** Opens the Dates tab on a year. */
  onOpenYear: (year: number) => void;
}

/** The whole library at a glance, over the full width of the page. */
export function StatisticsOverview(props: Props) {
  const { statistics, hour24, onOpenYear } = props;
  const t = useT();
  const language = useLanguage();
  const number = (value: number) => value.toLocaleString(language);
  return (
    <div className="overview">
      <div className="overview-tiles">
        <StatTile label={t("statistics-pictures")} value={number(statistics.pictures)} />
        <StatTile label={t("statistics-videos")} value={number(statistics.videos)} />
        <StatTile label={t("statistics-albums")} value={number(statistics.albums)} />
        <StatTile label={t("statistics-events")} value={number(statistics.events)} />
        <StatTile label={t("statistics-people")} value={number(statistics.people)} />
        <StatTile label={t("statistics-faces")} value={number(statistics.faces)} />
        <StatTile
          label={t("statistics-storage")}
          value={storageText(statistics.storageBytes, language)}
        />
      </div>
      <Rings statistics={statistics} />
      <div className="overview-row overview-charts">
        <Card title={t("statistics-per-decade")}>
          <ColumnChart
            title={t("statistics-per-decade")}
            columns={decadeColumns(statistics, (decade) =>
              t("statistics-decade", { decade: String(decade) }),
            )}
            onSelect={(key) => {
              const decade = Number(key);
              const year = statistics.years.find(
                (item) => item.year >= decade && item.year < decade + 10,
              );
              if (year) onOpenYear(year.year);
            }}
          />
        </Card>
        <Card title={t("statistics-weekdays")}>
          <ColumnChart
            title={t("statistics-weekdays")}
            columns={weekdayColumns(statistics.overview.weekdays, language)}
          />
        </Card>
        <Card title={t("statistics-hours")}>
          <ColumnChart
            title={t("statistics-hours")}
            columns={hourColumns(statistics.overview.hours, hour24)}
            tickEvery={3}
          />
        </Card>
      </div>
      <div className="overview-row overview-bottom">
        <Completeness statistics={statistics} />
        <Highlights {...props} />
      </div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="overview-card">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function Rings({ statistics }: { statistics: LibraryStatistics }) {
  const t = useT();
  const { faces, taggedFaces, suggestedFaces, overview } = statistics;
  const { peoplePerPicture, cameras, datePrecision } = overview;
  const cameraParts: RingPart[] = CAMERA_TONES.flatMap((tone, index) => {
    const camera = cameras.top[index];
    return camera ? [{ key: tone, label: camera.name, value: camera.count, tone }] : [];
  });
  const rings: { title: string; caption: string; parts: RingPart[]; empty: string }[] = [
    {
      title: t("statistics-face-status"),
      caption: t("statistics-ring-faces"),
      empty: t("statistics-no-faces"),
      parts: [
        { key: "tagged", label: t("statistics-tagged"), value: taggedFaces, tone: "step-1" },
        {
          key: "suggested",
          label: t("statistics-suggested"),
          value: suggestedFaces,
          tone: "step-3",
        },
        {
          key: "untagged",
          label: t("statistics-untagged"),
          value: Math.max(0, faces - taggedFaces - suggestedFaces),
          tone: "rest",
        },
      ],
    },
    {
      title: t("statistics-people-per-picture"),
      caption: t("statistics-ring-items"),
      empty: t("statistics-no-pictures"),
      parts: [
        {
          key: "more",
          label: t("statistics-people-more"),
          value: peoplePerPicture.more,
          tone: "step-1",
        },
        {
          key: "two",
          label: t("statistics-people-two"),
          value: peoplePerPicture.two,
          tone: "step-2",
        },
        {
          key: "one",
          label: t("statistics-people-one"),
          value: peoplePerPicture.one,
          tone: "step-3",
        },
        {
          key: "nobody",
          label: t("statistics-people-nobody"),
          value: peoplePerPicture.nobody,
          tone: "rest",
        },
      ],
    },
    {
      title: t("statistics-cameras", { count: cameras.models }),
      caption: t("statistics-ring-items"),
      empty: t("statistics-no-cameras"),
      parts: [
        ...cameraParts,
        { key: "other", label: t("statistics-other"), value: cameras.other, tone: "rest" },
      ],
    },
    {
      title: t("statistics-date-precision"),
      caption: t("statistics-ring-items"),
      empty: t("statistics-no-pictures"),
      parts: [
        {
          key: "day",
          label: t("statistics-precision-day"),
          value: datePrecision.day,
          tone: "step-1",
        },
        {
          key: "month",
          label: t("statistics-precision-month"),
          value: datePrecision.month,
          tone: "step-2",
        },
        {
          key: "year",
          label: t("statistics-precision-year"),
          value: datePrecision.year,
          tone: "step-3",
        },
        {
          key: "decade",
          label: t("statistics-precision-decade"),
          value: datePrecision.decade,
          tone: "step-4",
        },
        {
          key: "undated",
          label: t("statistics-undated"),
          value: datePrecision.undated,
          tone: "rest",
        },
      ],
    },
  ];
  return (
    <div className="overview-row overview-rings">
      {rings.map((ring) => (
        <Card key={ring.title} title={ring.title}>
          {ring.parts.some((part) => part.value > 0) ? (
            <RingChart parts={ring.parts} caption={ring.caption} />
          ) : (
            <p className="muted">{ring.empty}</p>
          )}
        </Card>
      ))}
    </div>
  );
}

function Completeness({ statistics }: { statistics: LibraryStatistics }) {
  const t = useT();
  const language = useLanguage();
  const { overview } = statistics;
  const total = statistics.pictures + statistics.videos;
  const { one, two, more } = overview.peoplePerPicture;
  const rows = [
    { key: "date", value: total - statistics.undated, whole: total },
    { key: "album", value: overview.inAlbum, whole: total },
    { key: "location", value: statistics.located, whole: total },
    { key: "description", value: overview.described, whole: total },
    { key: "person", value: one + two + more, whole: overview.withFaces },
  ];
  return (
    <Card title={t("statistics-completeness")}>
      <ul className="completeness">
        {rows.map((row) => (
          <li key={row.key}>
            <span className="completeness-name">{t(`statistics-complete-${row.key}`)}</span>
            <span className="muted">
              {t("statistics-of", {
                part: row.value.toLocaleString(language),
                whole: row.whole.toLocaleString(language),
              })}
            </span>
            <strong>{percentText(row.value, row.whole, language)}</strong>
            <span className="completeness-track" aria-hidden="true">
              <span style={{ width: `${row.whole > 0 ? (row.value / row.whole) * 100 : 0}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

interface Highlight {
  key: string;
  value: ReactNode;
  note?: string;
  media?: ReactNode;
  onOpen?: () => void;
}

function Highlights({
  statistics,
  thumbnailsDir,
  libraryPath,
  registerVersionDrop,
  onOpenPerson,
  onOpenAlbum,
  onOpenYear,
}: Props) {
  const t = useT();
  const language = useLanguage();
  const [viewed, setViewed] = useState<"oldest" | "newest" | null>(null);
  const found = statistics.overview.highlights;
  const pictures = (count: number) => t("statistics-items", { count });
  const photo = (person: PersonSummary) => (
    <span key={person.id} className="highlight-media">
      <PersonPhoto person={person} thumbnailsDir={thumbnailsDir} />
    </span>
  );

  const items: Highlight[] = [];
  for (const key of ["oldest", "newest"] as const) {
    const edge = found[key];
    if (!edge) continue;
    items.push({
      key,
      value: formatPartialDate(edge.date, language, t),
      media: (
        <span className="highlight-media">
          <Thumbnail picture={edge.picture} thumbnailsDir={thumbnailsDir} />
        </span>
      ),
      onOpen: () => setViewed(key),
    });
  }
  const top = statistics.topPeople[0];
  if (top) {
    items.push({
      key: "person",
      value: <PersonName person={top} />,
      note: pictures(top.pictureCount),
      media: photo(top),
      onOpen: () => onOpenPerson(top.id),
    });
  }
  const pair = found.closestPair;
  if (pair) {
    items.push({
      key: "pair",
      value: t("statistics-pair", {
        first: shortName(pair.first),
        second: shortName(pair.second),
      }),
      note: pictures(pair.count),
      media: [photo(pair.first), photo(pair.second)],
    });
  }
  if (found.busiestDay) {
    items.push({
      key: "day",
      value: formatPartialDate(found.busiestDay.date, language, t),
      note: pictures(found.busiestDay.count),
    });
  }
  const busiestYear = found.busiestYear;
  if (busiestYear?.date.precision === "year") {
    const { year } = busiestYear.date;
    items.push({
      key: "year",
      value: String(year),
      note: pictures(busiestYear.count),
      onOpen: () => onOpenYear(year),
    });
  }
  const album = statistics.largestAlbums[0];
  if (album) {
    items.push({
      key: "album",
      value: album.name,
      note: pictures(album.count),
      onOpen: () => onOpenAlbum(album.id),
    });
  }
  if (found.averageAlbum !== null) {
    items.push({
      key: "average",
      value: found.averageAlbum.toLocaleString(language, { maximumFractionDigits: 0 }),
    });
  }
  items.push(
    { key: "colorized", value: found.colorized.toLocaleString(language) },
    { key: "versos", value: found.versos.toLocaleString(language) },
  );

  const open = viewed ? found[viewed] : null;
  return (
    <Card title={t("statistics-highlights")}>
      <ul className="highlights">
        {items.map((item) => {
          const content = (
            <>
              {item.media}
              <span className="highlight-text">
                <span className="muted">{t(`statistics-highlight-${item.key}`)}</span>
                <strong>{item.value}</strong>
                {item.note && <span className="muted">{item.note}</span>}
              </span>
            </>
          );
          return (
            <li key={item.key}>
              {item.onOpen ? (
                <button type="button" className="highlight" onClick={item.onOpen}>
                  {content}
                </button>
              ) : (
                <div className="highlight">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
      {open && (
        <Viewer
          pictures={[open.picture]}
          startIndex={0}
          thumbnailsDir={thumbnailsDir}
          libraryPath={libraryPath}
          registerVersionDrop={registerVersionDrop}
          onOpenPerson={onOpenPerson}
          onClose={() => setViewed(null)}
        />
      )}
    </Card>
  );
}

function shortName(person: PersonSummary): string {
  return person.givenName?.trim() || person.displayName;
}

/** One column per decade, with the empty decades between them. */
function decadeColumns(statistics: LibraryStatistics, label: (decade: number) => string): Column[] {
  const decades = statistics.overview.byDecade;
  const first = decades[0]?.decade;
  const last = decades[decades.length - 1]?.decade;
  if (first === undefined || last === undefined) return [];
  const counts = new Map(decades.map((item) => [item.decade, item.count]));
  return Array.from({ length: (last - first) / 10 + 1 }, (_, index) => {
    const decade = first + index * 10;
    return {
      key: String(decade),
      label: label(decade),
      tick: String(decade),
      value: counts.get(decade) ?? 0,
    };
  });
}

function weekdayColumns(weekdays: number[], language: string): Column[] {
  const short = new Intl.DateTimeFormat(language, { weekday: "short", timeZone: "UTC" });
  const long = new Intl.DateTimeFormat(language, { weekday: "long", timeZone: "UTC" });
  return weekdays.map((value, day) => {
    // 3 January 2000 was a Monday.
    const date = new Date(Date.UTC(2000, 0, 3 + day));
    return { key: String(day), label: long.format(date), tick: short.format(date), value };
  });
}

function hourColumns(hours: number[], hour24: boolean): Column[] {
  return hours.map((value, hour) => {
    const label = hour24
      ? `${String(hour).padStart(2, "0")}:00`
      : `${hour % 12 === 0 ? 12 : hour % 12} ${hour < 12 ? "AM" : "PM"}`;
    return { key: String(hour), label, value };
  });
}

/** Rounded down, so only a complete library reads 100%. */
function percentText(part: number, whole: number, language: string): string {
  const share = whole > 0 ? Math.floor((part / whole) * 1000) / 1000 : 0;
  return share.toLocaleString(language, { style: "percent", maximumFractionDigits: 1 });
}

function storageText(bytes: number, language: string): string {
  const units = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return new Intl.NumberFormat(language, {
    style: "unit",
    unit: units[unit],
    maximumFractionDigits: 1,
  }).format(value);
}
