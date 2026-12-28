import { useCallback, useEffect, useState } from "react";

import { api, asCommandError, type AppStatus, type CommandError, type UserProfile } from "./api";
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
    </I18nProvider>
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
