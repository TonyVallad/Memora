import { useEffect, useState } from "react";

import { api, type RecentView } from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { Thumbnail } from "./Thumbnail";

export function HomeSection({ onImport }: { onImport: () => void }) {
  const t = useT();
  const { libraryVersion } = useImport();
  const [view, setView] = useState<RecentView | null>(null);
  const { run, error } = useAction();

  useEffect(() => {
    void run(async () => setView(await api.getRecentPictures()));
  }, [run, libraryVersion]);

  if (error) return <ErrorText error={error} />;
  if (!view) return <p className="muted">{t("loading")}</p>;

  if (view.total === 0) {
    return (
      <div className="empty-state">
        <p className="muted">{t("home-empty")}</p>
        <button className="primary" onClick={onImport}>
          {t("nav-import")}
        </button>
      </div>
    );
  }

  return (
    <div className="home">
      <p className="muted">{t("picture-count", { count: view.total })}</p>
      <h3>{t("home-recent-title")}</h3>
      <div className="recent-grid">
        {view.pictures.map((p) => (
          <div key={p.id} className="tile">
            <Thumbnail picture={p} thumbnailsDir={view.thumbnailsDir} />
          </div>
        ))}
      </div>
    </div>
  );
}
