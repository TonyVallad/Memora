import type { AppStatus, LibraryStatus } from "../api";
import { useT, type Translate } from "../i18n";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { LibraryChooser } from "./LibraryChooser";

type Problem = Exclude<LibraryStatus, { state: "open" } | { state: "notConfigured" }>;

function describe(t: Translate, library: Problem): { title: string; body: string } {
  switch (library.state) {
    case "missing":
      return {
        title: t("library-missing-title"),
        body: t("library-missing-body", { path: library.path }),
      };
    case "locked":
      return {
        title: t("library-locked-title"),
        body: library.owner
          ? t("library-locked-body", { user: library.owner.user, machine: library.owner.machine })
          : t("library-locked-body-unknown"),
      };
    case "failed":
      return {
        title: t("library-failed-title"),
        body: t("library-failed-body", { path: library.path }),
      };
  }
}

interface Props {
  library: Problem;
  onRetry: () => Promise<void>;
  onOpened: (status: AppStatus) => void;
}

export function LibraryProblem({ library, onRetry, onOpened }: Props) {
  const t = useT();
  const { run, error, busy } = useAction();
  const { title, body } = describe(t, library);

  return (
    <main className="centered">
      <div className="card">
        <h1>{title}</h1>
        <p className="muted">{body}</p>
        <div className="row">
          <button className="primary" onClick={() => run(onRetry)} disabled={busy}>
            {t("retry")}
          </button>
        </div>
        <ErrorText error={error} />
        <LibraryChooser label={t("choose-another-folder")} disabled={busy} onOpened={onOpened} />
      </div>
    </main>
  );
}
