import type { AppStatus } from "../api";
import { useT } from "../i18n";
import { LibraryChooser } from "./LibraryChooser";

export function LibrarySetup({ onOpened }: { onOpened: (status: AppStatus) => void }) {
  const t = useT();

  return (
    <main className="centered">
      <div className="card">
        <h1>{t("library-setup-title")}</h1>
        <p className="muted">{t("library-setup-intro")}</p>
        <LibraryChooser label={t("library-setup-choose")} primary onOpened={onOpened} />
      </div>
    </main>
  );
}
