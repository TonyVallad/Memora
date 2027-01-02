import { useEffect, useState } from "react";

import {
  api,
  type LibraryStatistics,
  type PersonSummary,
  type StatisticsView,
  type YearCount,
} from "../api";
import { useLanguage, useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { PersonName } from "./PersonName";
import { PersonPhoto } from "./Portrait";
import { BarList, ColumnChart, ShareBar, type Column } from "./StatisticsCharts";
import { StatisticsOverview } from "./StatisticsOverview";

const TABS = ["overview", "dates", "people", "places"] as const;
type StatisticsTab = (typeof TABS)[number];

/** Above this many years, years without pictures are left out of the chart. */
const MAX_YEAR_SPAN = 200;

interface Props {
  libraryPath: string;
  hour24: boolean;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenPerson: (id: string) => void;
  onOpenAlbum: (id: string) => void;
}

export function StatisticsSection({
  libraryPath,
  hour24,
  registerVersionDrop,
  onOpenPerson,
  onOpenAlbum,
}: Props) {
  const t = useT();
  const { libraryVersion } = useImport();
  const { run, error } = useAction();
  const [view, setView] = useState<StatisticsView | null>(null);
  const [tab, setTab] = useState<StatisticsTab>("overview");
  const [year, setYear] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    void run(async () => {
      const loaded = await api.libraryStatistics();
      if (!cancelled) setView(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [libraryVersion, run]);

  if (error) return <ErrorText error={error} />;
  if (!view) return <p className="muted">{t("loading")}</p>;
  const { statistics, thumbnailsDir } = view;

  return (
    <div className="statistics">
      <div className="page-tools">
        <div className="tabs" role="tablist">
          {TABS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              className={`tab${tab === id ? " active" : ""}`}
              aria-selected={tab === id}
              onClick={() => setTab(id)}
            >
              {t(`statistics-tab-${id}`)}
            </button>
          ))}
        </div>
      </div>
      {tab === "overview" && (
        <StatisticsOverview
          statistics={statistics}
          thumbnailsDir={thumbnailsDir}
          libraryPath={libraryPath}
          hour24={hour24}
          registerVersionDrop={registerVersionDrop}
          onOpenPerson={onOpenPerson}
          onOpenAlbum={onOpenAlbum}
          onOpenYear={(next) => {
            setYear(next);
            setTab("dates");
          }}
        />
      )}
      {tab === "dates" && <Dates statistics={statistics} chosen={year} onChoose={setYear} />}
      {tab === "people" && (
        <People statistics={statistics} thumbnailsDir={thumbnailsDir} onOpenPerson={onOpenPerson} />
      )}
      {tab === "places" && <Places statistics={statistics} onOpenAlbum={onOpenAlbum} />}
    </div>
  );
}

function useNumber(): (value: number) => string {
  const language = useLanguage();
  return (value) => value.toLocaleString(language);
}

function Dates({
  statistics,
  chosen,
  onChoose,
}: {
  statistics: LibraryStatistics;
  chosen: number | null;
  onChoose: (year: number) => void;
}) {
  const t = useT();
  const language = useLanguage();
  const number = useNumber();
  const { years, decades, undated } = statistics;
  const selected = years.find((year) => year.year === chosen) ?? years[years.length - 1] ?? null;
  if (!selected && decades.length === 0) {
    return <p className="muted">{t("statistics-no-dates")}</p>;
  }
  return (
    <>
      {selected && (
        <>
          <section className="statistics-block">
            <h3>{t("statistics-by-year")}</h3>
            <p className="muted">{t("statistics-by-year-hint")}</p>
            <ColumnChart
              columns={yearColumns(years)}
              selected={String(selected.year)}
              onSelect={(key) => {
                const year = Number(key);
                if (years.some((item) => item.year === year)) onChoose(year);
              }}
              title={t("statistics-by-year")}
            />
          </section>
          <section className="statistics-block">
            <h3>{t("statistics-by-month", { year: String(selected.year) })}</h3>
            <ColumnChart
              columns={monthColumns(selected, language)}
              title={t("statistics-by-month", { year: String(selected.year) })}
            />
            {selected.noMonth > 0 && (
              <p className="muted">{t("statistics-no-month", { count: selected.noMonth })}</p>
            )}
          </section>
        </>
      )}
      {decades.length > 0 && (
        <section className="statistics-block">
          <h3>{t("statistics-by-decade")}</h3>
          <BarList
            rows={decades.map((item) => ({
              key: String(item.decade),
              label: t("statistics-decade", { decade: String(item.decade) }),
              value: item.count,
              text: number(item.count),
            }))}
          />
        </section>
      )}
      {undated > 0 && <p className="muted">{t("statistics-undated-count", { count: undated })}</p>}
    </>
  );
}

function People({
  statistics,
  thumbnailsDir,
  onOpenPerson,
}: {
  statistics: LibraryStatistics;
  thumbnailsDir: string;
  onOpenPerson: (id: string) => void;
}) {
  const t = useT();
  const number = useNumber();
  const { faces, taggedFaces, suggestedFaces, topPeople } = statistics;
  return (
    <>
      <section className="statistics-block">
        <h3>{t("statistics-face-status")}</h3>
        {faces === 0 ? (
          <p className="muted">{t("statistics-no-faces")}</p>
        ) : (
          <ShareBar
            parts={[
              { key: "tagged", label: t("statistics-faces-tagged"), value: taggedFaces },
              { key: "suggested", label: t("statistics-faces-suggested"), value: suggestedFaces },
              {
                key: "rest",
                label: t("statistics-faces-untagged"),
                value: Math.max(0, faces - taggedFaces - suggestedFaces),
              },
            ]}
          />
        )}
      </section>
      <section className="statistics-block">
        <h3>{t("statistics-top-people")}</h3>
        {topPeople.length === 0 ? (
          <p className="muted">{t("statistics-no-people")}</p>
        ) : (
          <BarList
            rows={topPeople.map((person: PersonSummary) => ({
              key: person.id,
              label: <PersonName person={person} />,
              icon: <PersonPhoto person={person} thumbnailsDir={thumbnailsDir} />,
              value: person.pictureCount,
              text: number(person.pictureCount),
              onOpen: () => onOpenPerson(person.id),
            }))}
          />
        )}
      </section>
    </>
  );
}

function Places({
  statistics,
  onOpenAlbum,
}: {
  statistics: LibraryStatistics;
  onOpenAlbum: (id: string) => void;
}) {
  const t = useT();
  const number = useNumber();
  const { located, countries, cities, largestAlbums } = statistics;
  const total = statistics.pictures + statistics.videos;
  const places = [
    { title: t("statistics-countries"), rows: countries },
    { title: t("statistics-cities"), rows: cities },
  ];
  return (
    <>
      <section className="statistics-block">
        <h3>{t("statistics-location-coverage")}</h3>
        {total === 0 ? (
          <p className="muted">{t("statistics-no-places")}</p>
        ) : (
          <ShareBar
            parts={[
              { key: "tagged", label: t("statistics-located"), value: located },
              { key: "rest", label: t("statistics-not-located"), value: total - located },
            ]}
          />
        )}
      </section>
      <div className="statistics-columns">
        {places.map((place) => (
          <section key={place.title} className="statistics-block">
            <h3>{place.title}</h3>
            {place.rows.length === 0 ? (
              <p className="muted">{t("statistics-no-places")}</p>
            ) : (
              <BarList
                rows={place.rows.map((row) => ({
                  key: row.name,
                  label: row.name,
                  value: row.count,
                  text: number(row.count),
                }))}
              />
            )}
          </section>
        ))}
      </div>
      <section className="statistics-block">
        <h3>{t("statistics-largest-albums")}</h3>
        {largestAlbums.length === 0 ? (
          <p className="muted">{t("statistics-no-albums")}</p>
        ) : (
          <BarList
            rows={largestAlbums.map((album) => ({
              key: album.id,
              label: album.name,
              value: album.count,
              text: number(album.count),
              onOpen: () => onOpenAlbum(album.id),
            }))}
          />
        )}
      </section>
    </>
  );
}

/** One column per year, with the empty years between them so gaps in time stay visible. */
function yearColumns(years: YearCount[]): Column[] {
  const first = years[0]?.year ?? 0;
  const last = years[years.length - 1]?.year ?? 0;
  const column = (year: number, count: number): Column => ({
    key: String(year),
    label: String(year),
    value: count,
  });
  if (last - first > MAX_YEAR_SPAN) return years.map((item) => column(item.year, item.count));
  const counts = new Map(years.map((item) => [item.year, item.count]));
  return Array.from({ length: last - first + 1 }, (_, index) =>
    column(first + index, counts.get(first + index) ?? 0),
  );
}

function monthColumns(year: YearCount, language: string): Column[] {
  const short = new Intl.DateTimeFormat(language, { month: "short", timeZone: "UTC" });
  const long = new Intl.DateTimeFormat(language, { month: "long", timeZone: "UTC" });
  return year.months.map((count, month) => {
    const date = new Date(Date.UTC(2000, month, 1));
    return { key: String(month), label: long.format(date), tick: short.format(date), value: count };
  });
}
