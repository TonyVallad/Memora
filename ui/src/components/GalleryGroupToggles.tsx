import { useT } from "../i18n";

export function GalleryGroupToggles({
  groupByAlbum,
  onGroupByAlbum,
  groupByDate,
  onGroupByDate,
  showAlbumToggle = true,
}: {
  groupByAlbum: boolean;
  onGroupByAlbum: (next: boolean) => void;
  groupByDate: boolean;
  onGroupByDate: (next: boolean) => void;
  showAlbumToggle?: boolean;
}) {
  const t = useT();
  return (
    <>
      {showAlbumToggle && (
        <button
          type="button"
          className={groupByAlbum ? "icon-button on" : "icon-button"}
          aria-pressed={groupByAlbum}
          aria-label={t("gallery-group-albums")}
          title={t("gallery-group-albums")}
          onClick={() => onGroupByAlbum(!groupByAlbum)}
        >
          <AlbumGroupIcon />
        </button>
      )}
      <button
        type="button"
        className={groupByDate ? "icon-button on" : "icon-button"}
        aria-pressed={groupByDate}
        aria-label={t("gallery-group-dates")}
        title={t("gallery-group-dates")}
        onClick={() => onGroupByDate(!groupByDate)}
      >
        <DateGroupIcon />
      </button>
    </>
  );
}

function AlbumGroupIcon() {
  return (
    <svg
      className="gallery-tool-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="4" width="8" height="7" rx="1" />
      <rect x="13" y="4" width="8" height="7" rx="1" />
      <rect x="3" y="13" width="8" height="7" rx="1" />
      <rect x="13" y="13" width="8" height="7" rx="1" />
    </svg>
  );
}

function DateGroupIcon() {
  return (
    <svg
      className="gallery-tool-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M8 3v4M16 3v4M4 10h16" />
    </svg>
  );
}
