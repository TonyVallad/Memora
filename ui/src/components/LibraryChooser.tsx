import { useState } from "react";

import { api, type AppStatus } from "../api";
import { useT } from "../i18n";
import { pickFolder } from "../pickFolder";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";

interface Props {
  label: string;
  primary?: boolean;
  disabled?: boolean;
  onOpened: (status: AppStatus) => void | Promise<void>;
}

/** Button that picks a library folder, asking for confirmation if the folder isn't empty. */
export function LibraryChooser({ label, primary = false, disabled = false, onOpened }: Props) {
  const t = useT();
  const { run, error, busy } = useAction();
  const [pendingPath, setPendingPath] = useState<string | null>(null);

  const openLibrary = async (path: string) => {
    setPendingPath(null);
    await onOpened(await api.openLibrary(path));
  };

  const choose = () =>
    run(async () => {
      const path = await pickFolder();
      if (!path) return;
      const folder = await api.inspectFolder(path);
      if (folder.isLibrary || folder.isEmpty) return openLibrary(path);
      setPendingPath(path);
    });

  return (
    <div className="library-chooser">
      <button
        className={primary ? "primary" : undefined}
        onClick={choose}
        disabled={busy || disabled}
      >
        {label}
      </button>
      {pendingPath && (
        <div className="confirm">
          <p>
            <strong>{t("library-not-empty-title")}</strong>
            <br />
            <code>{pendingPath}</code>
          </p>
          <p className="muted">{t("library-not-empty-body")}</p>
          <div className="row">
            <button onClick={() => run(() => openLibrary(pendingPath))} disabled={busy}>
              {t("library-not-empty-continue")}
            </button>
            <button onClick={() => setPendingPath(null)} disabled={busy}>
              {t("cancel")}
            </button>
          </div>
        </div>
      )}
      <ErrorText error={error} />
    </div>
  );
}
