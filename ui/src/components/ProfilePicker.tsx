import { useState } from "react";

import { api, type PersonSummary, type UserProfile } from "../api";
import { useT } from "../i18n";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { NameForm } from "./NameForm";
import { ProfileAvatar } from "./ProfileAvatar";

interface Props {
  profiles: UserProfile[];
  lastProfileId: string | null;
  meByProfile: Record<string, PersonSummary>;
  thumbnailsDir: string | null;
  onChanged: () => Promise<void>;
}

export function ProfilePicker({
  profiles,
  lastProfileId,
  meByProfile,
  thumbnailsDir,
  onChanged,
}: Props) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const { run, error, busy } = useAction();

  const select = (id: string) =>
    run(async () => {
      await api.selectProfile(id);
      await onChanged();
    });

  const createAndSelect = async (name: string) => {
    const profile = await api.createProfile(name);
    await api.selectProfile(profile.id);
    await onChanged();
  };

  if (profiles.length === 0) {
    return (
      <main className="centered">
        <div className="card">
          <h1>{t("profile-first-title")}</h1>
          <p className="muted">{t("profile-first-intro")}</p>
          <NameForm
            label={t("profile-name-label")}
            submitLabel={t("profile-create")}
            onSubmit={createAndSelect}
          />
        </div>
      </main>
    );
  }

  return (
    <main className="centered">
      <div className="card wide">
        <h1>{t("profile-picker-title")}</h1>
        <div className="profile-grid">
          {profiles.map((profile) => {
            const me = meByProfile[profile.id];
            return (
              <button
                key={profile.id}
                className="profile-tile"
                onClick={() => select(profile.id)}
                disabled={busy}
                autoFocus={profile.id === lastProfileId}
              >
                <ProfileAvatar
                  name={profile.name}
                  personId={me?.id ?? ""}
                  avatar={me?.avatar ?? null}
                  thumbnailsDir={thumbnailsDir ?? ""}
                  size={64}
                />
                <span>{profile.name}</span>
              </button>
            );
          })}
        </div>
        <ErrorText error={error} />
        {adding ? (
          <NameForm
            label={t("profile-name-label")}
            submitLabel={t("profile-create")}
            onSubmit={createAndSelect}
            onCancel={() => setAdding(false)}
          />
        ) : (
          <button onClick={() => setAdding(true)}>{t("profile-add")}</button>
        )}
      </div>
    </main>
  );
}
