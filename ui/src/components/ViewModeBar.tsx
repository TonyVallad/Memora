import { api, type ViewMode, type ViewPlace } from "../api";
import { useT } from "../i18n";

const MODES: ViewMode[] = ["grid", "map", "timeline"];

export function ViewModeBar({
  mode,
  onChange,
}: {
  mode: ViewMode;
  onChange: (mode: ViewMode) => void;
}) {
  const t = useT();
  return (
    <div className="viewer-toolbar">
      {MODES.map((item) => (
        <button
          key={item}
          type="button"
          className={item === mode ? "primary" : ""}
          onClick={() => onChange(item)}
        >
          {t(`view-${item}`)}
        </button>
      ))}
    </div>
  );
}

export function rememberView(profileId: string, place: ViewPlace, mode: ViewMode): void {
  void api.setViewMode(profileId, place, mode).catch((error: unknown) => {
    console.error("[view mode]", error);
  });
}
