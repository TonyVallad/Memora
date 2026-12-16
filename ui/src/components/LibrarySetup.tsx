import { api, type AppStatus } from "../api";
import { useT } from "../i18n";
import { pickFolder } from "../pickFolder";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";

export function LibrarySetup({ onOpened }: { onOpened: (status: AppStatus) => void }) {
  const t = useT();
  const { run, error, busy } = useAction();

  const choose = () =>
    run(async () => {
      const path = await pickFolder();
      if (path) onOpened(await api.openLibrary(path));
    });

  return (
    <main className="centered">
      <div className="card">
        <h1>{t("library-setup-title")}</h1>
        <p className="muted">{t("library-setup-intro")}</p>
        <button className="primary" onClick={choose} disabled={busy}>
          {t("library-setup-choose")}
        </button>
        <ErrorText error={error} />
      </div>
    </main>
  );
}
