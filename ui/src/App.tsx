import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";

import {
  api,
  asCommandError,
  type AppStatus,
  type CommandError,
  type UpdateStatus,
  type UserProfile,
} from "./api";
import { ErrorText } from "./components/ErrorText";
import { LibraryProblem } from "./components/LibraryProblem";
import { LibrarySetup } from "./components/LibrarySetup";
import { MainLayout } from "./components/MainLayout";
import { ProfilePicker } from "./components/ProfilePicker";
import { setActiveDateOrder } from "./dates";
import { I18nProvider, resolveLanguage, useT } from "./i18n";

/** Loads the status, opening the only profile directly when there is just one. */
async function loadInitialStatus(): Promise<AppStatus> {
  const status = await api.getStatus();
  const [only, ...others] = status.profiles;
  const shouldAutoOpen =
    status.library.state === "open" && !status.activeProfileId && only && others.length === 0;
  if (!shouldAutoOpen) return status;

  await api.selectProfile(only.id);
  return api.getStatus();
}

function findActiveProfile(status: AppStatus | null): UserProfile | null {
  return status?.profiles.find((p) => p.id === status.activeProfileId) ?? null;
}

export function App() {
  const [status, setStatus] = useState<AppStatus | null>(null);
  const [fatal, setFatal] = useState<CommandError | null>(null);

  useEffect(() => {
    loadInitialStatus()
      .then(setStatus)
      .catch((e: unknown) => setFatal(asCommandError(e)));
  }, []);

  const refresh = useCallback(async () => {
    setStatus(await api.getStatus());
  }, []);

  const activeProfile = findActiveProfile(status);
  setActiveDateOrder(activeProfile?.dateOrder ?? "dayFirst");
  const language = resolveLanguage(activeProfile?.language ?? null, navigator.languages);
  const theme = activeProfile?.theme ?? "dark";

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = language;
  }, [theme, language]);

  return (
    <I18nProvider language={language}>
      <Screen
        status={status}
        fatal={fatal}
        activeProfile={activeProfile}
        onStatus={setStatus}
        refresh={refresh}
      />
      <UpdateOverlay />
    </I18nProvider>
  );
}

function UpdateOverlay() {
  const t = useT();
  const [offer, setOffer] = useState<string | null>(null);
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen<UpdateStatus>("update-status", (event) => {
      if (!disposed) setStatus(event.payload);
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    void api
      .checkForUpdate()
      .then((check) => {
        if (!disposed && check.releaseBuild && check.availableVersion) {
          setOffer(check.availableVersion);
        }
      })
      .catch((error: unknown) => {
        console.warn("update check failed", asCommandError(error));
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const startUpdate = () => {
    const version = offer ?? "";
    setBusy(true);
    setOffer(null);
    void api
      .downloadUpdate()
      .then(() => api.installUpdate())
      .catch((error: unknown) => {
        console.error("update failed", asCommandError(error));
        setStatus({
          phase: "failed",
          version,
          downloaded: 0,
          total: null,
        });
      })
      .finally(() => setBusy(false));
  };

  if (offer && !status) {
    return (
      <div className="update-overlay" role="dialog" aria-modal="true">
        <div className="card">
          <p>{t("update-available", { version: offer })}</p>
          <div className="row">
            <button type="button" className="primary" disabled={busy} onClick={startUpdate}>
              {t("update-update")}
            </button>
            <button type="button" disabled={busy} onClick={() => setOffer(null)}>
              {t("update-close")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!status || status.phase === "downloaded") return null;
  if (status.phase === "failed") {
    return (
      <div className="update-overlay" role="status">
        <div className="card">
          <p>{t("update-failed")}</p>
          <button
            type="button"
            className="icon-button"
            aria-label={t("details-close")}
            title={t("details-close")}
            onClick={() => setStatus(null)}
          >
            <svg
              className="gallery-tool-icon"
              viewBox="0 0 24 24"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      </div>
    );
  }
  const percent =
    status.total && status.total > 0
      ? Math.min(100, Math.round((status.downloaded / status.total) * 100))
      : null;
  return (
    <div className="update-overlay" role="status">
      <div className="card">
        <p>
          {status.phase === "installing"
            ? t("update-installing", { version: status.version })
            : percent === null
              ? t("update-downloading", { version: status.version })
              : t("update-downloading-progress", { version: status.version, percent })}
        </p>
      </div>
    </div>
  );
}

interface ScreenProps {
  status: AppStatus | null;
  fatal: CommandError | null;
  activeProfile: UserProfile | null;
  onStatus: (status: AppStatus) => void;
  refresh: () => Promise<void>;
}

function Screen({ status, fatal, activeProfile, onStatus, refresh }: ScreenProps) {
  const t = useT();

  if (fatal) {
    return (
      <main className="centered">
        <ErrorText error={fatal} />
      </main>
    );
  }
  if (!status) {
    return <main className="centered muted">{t("loading")}</main>;
  }

  const { library } = status;
  if (library.state === "notConfigured") {
    return <LibrarySetup onOpened={onStatus} />;
  }
  if (library.state !== "open") {
    return <LibraryProblem library={library} onRetry={refresh} onOpened={onStatus} />;
  }
  if (!activeProfile) {
    return (
      <ProfilePicker
        profiles={status.profiles}
        lastProfileId={status.lastProfileId}
        meByProfile={status.meByProfile ?? {}}
        thumbnailsDir={status.thumbnailsDir}
        onChanged={refresh}
      />
    );
  }
  return (
    <MainLayout
      profile={activeProfile}
      profiles={status.profiles}
      meByProfile={status.meByProfile ?? {}}
      thumbnailsDir={status.thumbnailsDir}
      libraryPath={library.path}
      onChanged={refresh}
    />
  );
}
