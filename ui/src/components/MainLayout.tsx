import { useState } from "react";

import { api, type UserProfile } from "../api";
import { useT } from "../i18n";
import { useAction } from "../useAction";
import { Avatar } from "./Avatar";
import { SettingsSection } from "./SettingsSection";

const SECTIONS = [
  "home",
  "gallery",
  "albums",
  "map",
  "people",
  "tree",
  "import",
  "settings",
] as const;
type Section = (typeof SECTIONS)[number];

interface Props {
  profile: UserProfile;
  profiles: UserProfile[];
  libraryPath: string;
  onChanged: () => Promise<void>;
}

export function MainLayout({ profile, profiles, libraryPath, onChanged }: Props) {
  const t = useT();
  const [section, setSection] = useState<Section>("home");
  const { run, busy } = useAction();

  const switchProfile = () =>
    run(async () => {
      await api.leaveProfile();
      await onChanged();
    });

  return (
    <div className="layout">
      <nav className="sidebar">
        <div className="brand">{t("app-name")}</div>
        {SECTIONS.map((id) => (
          <button
            key={id}
            className={id === section ? "nav-item active" : "nav-item"}
            onClick={() => setSection(id)}
          >
            {t(`nav-${id}`)}
          </button>
        ))}
      </nav>

      <div className="main">
        <header className="header">
          <h2>{t(`nav-${section}`)}</h2>
          <button
            className="profile-button"
            onClick={switchProfile}
            disabled={busy}
            title={t("profile-switch")}
          >
            <Avatar name={profile.name} size={28} />
            <span>{profile.name}</span>
          </button>
        </header>

        <section className="content">
          {section === "settings" ? (
            <SettingsSection
              profile={profile}
              profiles={profiles}
              libraryPath={libraryPath}
              onChanged={onChanged}
            />
          ) : (
            <p className="muted">{t("section-not-available")}</p>
          )}
        </section>
      </div>
    </div>
  );
}
