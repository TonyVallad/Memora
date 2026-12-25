import { useMemo, useState, type ReactNode } from "react";

import { albumSectionTitle, buildAlbumSections } from "../albumGroups";
import type { AlbumSummary, PersonAlbumBoard } from "../api";
import { formatAlbumDateRange } from "../dates";
import { useLanguage, useT } from "../i18n";
import { cardStyle, usePreviewSizes } from "../previewSize";
import { AlbumCover } from "./AlbumCover";
import { Thumbnail } from "./Thumbnail";

export function PersonSubalbumCards({
  albums,
  parentId,
  dir,
  onOpen,
}: {
  albums: AlbumSummary[];
  parentId: string;
  dir: string;
  onOpen: (albumId: string) => void;
}) {
  const { cards } = usePreviewSizes();
  const visibleIds = new Set(albums.map((album) => album.id));
  const children = albums.filter(
    (album) => album.parentId === parentId && visibleIds.has(album.id),
  );
  if (children.length === 0) return null;
  return (
    <div className="card-grid album-group-cards" style={cardStyle(cards)}>
      {children.map((album) => (
        <PersonAlbumCard
          key={album.id}
          album={album}
          albums={albums}
          visibleIds={visibleIds}
          dir={dir}
          depth={0}
          nest={false}
          onOpen={onOpen}
        />
      ))}
    </div>
  );
}

export function PersonAlbums({
  board,
  dir,
  groupByDate,
  onOpenAlbum,
  onOpenUnorganized,
}: {
  board: PersonAlbumBoard;
  dir: string;
  groupByDate: boolean;
  onOpenAlbum: (albumId: string) => void;
  onOpenUnorganized: () => void;
}) {
  const t = useT();
  const language = useLanguage();
  const { cards } = usePreviewSizes();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const albums = board.albums;
  const roots = useMemo(() => albums.filter((album) => !album.parentId), [albums]);
  const sections = useMemo(() => buildAlbumSections(roots, "year"), [roots]);
  const visibleIds = useMemo(() => new Set(albums.map((album) => album.id)), [albums]);
  const offTimeline = sections.find((section) => section.key === "off-timeline");
  const dated = sections.filter((section) => section.key !== "off-timeline");
  const rest = groupByDate
    ? dated
    : dated.length === 0
      ? []
      : [{ key: "all", title: null, albums: dated.flatMap((section) => section.albums) }];

  if (albums.length === 0 && board.unorganizedCount === 0) {
    return <p className="muted">{t("people-albums-empty")}</p>;
  }

  return (
    <div className="albums-list">
      {offTimeline && (
        <AlbumGroup
          sectionKey={offTimeline.key}
          className="album-off-timeline"
          title={albumSectionTitle(offTimeline, language, t)}
          count={offTimeline.albums.length}
          collapsed={collapsed[offTimeline.key] === true}
          cards={cards}
          onToggle={() =>
            setCollapsed((current) => ({
              ...current,
              [offTimeline.key]: !current[offTimeline.key],
            }))
          }
        >
          {offTimeline.albums.map((album) => (
            <PersonAlbumCard
              key={album.id}
              album={album}
              albums={albums}
              visibleIds={visibleIds}
              dir={dir}
              depth={0}
              onOpen={onOpenAlbum}
            />
          ))}
        </AlbumGroup>
      )}
      {board.unorganizedCount > 0 && (
        <section className="people-section">
          <div className="people-section-head">
            <span>{t("people-unorganized")}</span>
            <span className="muted">{board.unorganizedCount}</span>
          </div>
          <div className="card-grid" style={cardStyle(cards)}>
            <button type="button" className="preview-card" onClick={onOpenUnorganized}>
              <span className="preview-frame">
                {board.unorganizedCover && (
                  <Thumbnail picture={board.unorganizedCover} thumbnailsDir={dir} />
                )}
                <span
                  className="preview-photo-count"
                  aria-label={t("picture-count", { count: board.unorganizedCount })}
                >
                  {board.unorganizedCount}
                </span>
              </span>
              <span>{t("people-unorganized")}</span>
            </button>
          </div>
        </section>
      )}
      {rest.map((section) => {
        const closed = collapsed[section.key] === true;
        return (
          <AlbumGroup
            key={section.key}
            sectionKey={section.key}
            title={albumSectionTitle(section, language, t)}
            count={section.albums.length}
            collapsed={closed}
            cards={cards}
            onToggle={() =>
              setCollapsed((current) => ({ ...current, [section.key]: !current[section.key] }))
            }
          >
            {section.albums.map((album) => (
              <PersonAlbumCard
                key={album.id}
                album={album}
                albums={albums}
                visibleIds={visibleIds}
                dir={dir}
                depth={0}
                onOpen={onOpenAlbum}
              />
            ))}
          </AlbumGroup>
        );
      })}
    </div>
  );
}

function AlbumGroup({
  title,
  count,
  collapsed,
  cards,
  className,
  onToggle,
  children,
}: {
  sectionKey: string;
  title: string | null;
  count: number;
  collapsed: boolean;
  cards: number;
  className?: string;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className={className ? `people-section ${className}` : "people-section"}>
      {title && (
        <button
          type="button"
          className="people-section-head"
          aria-expanded={!collapsed}
          onClick={onToggle}
        >
          <span className={collapsed ? "gallery-chevron" : "gallery-chevron open"}>▸</span>
          <span>{title}</span>
          <span className="muted">{count}</span>
        </button>
      )}
      {!collapsed && (
        <div className="card-grid" style={cardStyle(cards)}>
          {children}
        </div>
      )}
    </section>
  );
}

function PersonAlbumCard({
  album,
  albums,
  visibleIds,
  dir,
  depth,
  nest = true,
  onOpen,
}: {
  album: AlbumSummary;
  albums: AlbumSummary[];
  visibleIds: Set<string>;
  dir: string;
  depth: number;
  nest?: boolean;
  onOpen: (id: string) => void;
}) {
  const t = useT();
  const language = useLanguage();
  const children = albums.filter((item) => item.parentId === album.id && visibleIds.has(item.id));
  const dates = formatAlbumDateRange(album.start, album.end, language, t);
  return (
    <>
      <button
        type="button"
        className="preview-card"
        style={{ marginInlineStart: `${depth * 0.75}rem` }}
        onClick={() => onOpen(album.id)}
      >
        <span className="preview-frame">
          <AlbumCover albumId={album.id} picture={album.cover} thumbnailsDir={dir} />
          <span
            className="preview-photo-count"
            aria-label={t("picture-count", { count: album.pictureCount })}
          >
            {album.pictureCount}
          </span>
        </span>
        <span>{album.name}</span>
        {dates && <span className="muted album-dates">{dates}</span>}
      </button>
      {nest &&
        children.map((child) => (
          <PersonAlbumCard
            key={child.id}
            album={child}
            albums={albums}
            visibleIds={visibleIds}
            dir={dir}
            depth={depth + 1}
            onOpen={onOpen}
          />
        ))}
    </>
  );
}
