import { useEffect, useState } from "react";

import {
  api,
  LANGUAGES,
  METADATA_WRITING_MODES,
  type CollectionTab,
  type KeywordCount,
  type Language,
  type MetadataWriting,
  type PersonSummary,
  type Theme,
  type UserProfile,
} from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { useAction } from "../useAction";
import { Avatar } from "./Avatar";
import { ErrorText } from "./ErrorText";
import { LibraryChooser } from "./LibraryChooser";
import { NameForm } from "./NameForm";
import { RescanStatus } from "./RescanStatus";

// Language names are shown in their own language, whatever the UI language.
const LANGUAGE_NAMES: Record<Language, string> = {
  en: "English",
  fr: "Français",
  es: "Español",
  it: "Italiano",
};

interface Props {
  profile: UserProfile;
  profiles: UserProfile[];
  libraryPath: string;
  onChanged: () => Promise<void>;
}

export function SettingsSection({ profile, profiles, libraryPath, onChanged }: Props) {
  const t = useT();
  const { progress, rescan, faces } = useImport();
  const importRunning = progress !== null;

  return (
    <div className="settings">
      <section>
        <h3>{t("settings-personal")}</h3>
        <p className="muted">{t("settings-personal-hint")}</p>
        <PersonalSettings profile={profile} onChanged={onChanged} />
      </section>

      <section>
        <h3>{t("settings-profiles")}</h3>
        <p className="muted">{t("settings-profiles-hint")}</p>
        <ProfileList currentId={profile.id} profiles={profiles} onChanged={onChanged} />
      </section>

      <section>
        <h3>{t("settings-library")}</h3>
        <div className="field">
          <span>{t("settings-library-folder")}</span>
          <code>{libraryPath}</code>
        </div>
        <LibraryChooser
          label={t("settings-library-change")}
          disabled={importRunning || rescan.progress !== null}
          onOpened={onChanged}
        />
      </section>

      <section>
        <h3>{t("settings-metadata")}</h3>
        <MetadataWritingSetting />
        <p className="muted">{t("settings-rescan-hint")}</p>
        <button
          onClick={() => void rescan.start()}
          disabled={importRunning || rescan.progress !== null}
        >
          {t("settings-rescan")}
        </button>
        <RescanStatus />
      </section>

      <section>
        <h3>{t("settings-faces")}</h3>
        <p className="muted">{t("settings-faces-hint")}</p>
        <FaceSettingsForm />
        <button
          onClick={() => void faces.start()}
          disabled={importRunning || rescan.progress !== null || faces.progress !== null}
        >
          {t("settings-faces-find")}
        </button>
        {faces.progress && (
          <p className="muted">
            {t("face-scan-running", {
              processed: faces.progress.processed,
              total: faces.progress.total,
            })}
          </p>
        )}
        {faces.error && <ErrorText error={faces.error} />}
      </section>

      <KeywordSettings />
    </div>
  );
}

function KeywordSettings() {
  const t = useT();
  const { libraryVersion, refresh } = useImport();
  const [keywords, setKeywords] = useState<KeywordCount[]>([]);
  const [renames, setRenames] = useState<Record<string, string>>({});
  const { run, error, busy } = useAction();

  useEffect(() => {
    void run(async () => setKeywords(await api.listKeywords()));
  }, [run, libraryVersion]);

  return (
    <section>
      <h3>{t("keywords-title")}</h3>
      <p className="muted">{t("keywords-hint")}</p>
      <ErrorText error={error} />
      {keywords.map((item) => (
        <div key={item.keyword} className="row">
          <span>
            {item.keyword} <span className="muted">{item.count}</span>
          </span>
          <input
            value={renames[item.keyword] ?? item.keyword}
            aria-label={t("keywords-rename")}
            onChange={(event) =>
              setRenames((current) => ({ ...current, [item.keyword]: event.target.value }))
            }
          />
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await api.renameKeyword(item.keyword, renames[item.keyword] ?? item.keyword);
                refresh();
              })
            }
          >
            {t("keywords-rename")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await api.removeKeyword(item.keyword);
                refresh();
              })
            }
          >
            {t("keywords-remove")}
          </button>
        </div>
      ))}
    </section>
  );
}

function FaceSettingsForm() {
  const t = useT();
  const [threshold, setThreshold] = useState("");
  const [seed, setSeed] = useState("");
  const [margin, setMargin] = useState("");
  const [detect, setDetect] = useState("");
  const { run, error, busy } = useAction();

  useEffect(() => {
    void run(async () => {
      const value = await api.getFaceSettings();
      setThreshold(String(value.matchThreshold));
      setSeed(String(value.clusterSeed));
      setMargin(String(value.cropMargin));
      setDetect(String(value.detectMinScore));
    });
  }, [run]);

  return (
    <>
      <label className="field">
        <span>{t("settings-faces-threshold")}</span>
        <input value={threshold} onChange={(event) => setThreshold(event.target.value)} />
      </label>
      <label className="field">
        <span>{t("settings-faces-seed")}</span>
        <input value={seed} onChange={(event) => setSeed(event.target.value)} />
      </label>
      <label className="field">
        <span>{t("settings-faces-margin")}</span>
        <input value={margin} onChange={(event) => setMargin(event.target.value)} />
        <span className="muted">{t("settings-faces-margin-hint")}</span>
      </label>
      <label className="field">
        <span>{t("settings-faces-detect")}</span>
        <input value={detect} onChange={(event) => setDetect(event.target.value)} />
        <span className="muted">{t("settings-faces-detect-hint")}</span>
      </label>
      <button
        disabled={busy}
        onClick={() =>
          void run(async () => {
            await api.setFaceSettings({
              matchThreshold: Number(threshold),
              clusterSeed: Number(seed),
              cropMargin: Number(margin),
              detectMinScore: Number(detect),
            });
          })
        }
      >
        {t("people-save")}
      </button>
      {error && <ErrorText error={error} />}
    </>
  );
}

function MetadataWritingSetting() {
  const t = useT();
  const [value, setValue] = useState<MetadataWriting | null>(null);
  const { run, error, busy } = useAction();

  useEffect(() => {
    void run(async () => setValue(await api.getMetadataWriting()));
  }, [run]);

  const change = (next: MetadataWriting) =>
    run(async () => {
      await api.setMetadataWriting(next);
      setValue(next);
    });

  return (
    <>
      <label className="field wide">
        <span>{t("settings-metadata-writing")}</span>
        <select
          value={value ?? ""}
          onChange={(e) => void change(e.target.value as MetadataWriting)}
          disabled={busy || value === null}
        >
          {METADATA_WRITING_MODES.map((mode) => (
            <option key={mode} value={mode}>
              {t(`settings-metadata-writing-${mode}`)}
            </option>
          ))}
        </select>
      </label>
      {value && <p className="muted hint">{t(`settings-metadata-writing-${value}-hint`)}</p>}
      <ErrorText error={error} />
    </>
  );
}

function PersonalSettings({
  profile,
  onChanged,
}: {
  profile: UserProfile;
  onChanged: () => Promise<void>;
}) {
  const t = useT();
  const { run, error, busy } = useAction();

  const setLanguage = (value: string) =>
    run(async () => {
      const language = value === "" ? null : (value as Language);
      await api.setProfileLanguage(profile.id, language);
      await onChanged();
    });

  const setTheme = (theme: Theme) =>
    run(async () => {
      await api.setProfileTheme(profile.id, theme);
      await onChanged();
    });

  const rename = async (name: string) => {
    await api.renameProfile(profile.id, name);
    await onChanged();
  };

  return (
    <>
      <label className="field">
        <span>{t("settings-language")}</span>
        <select
          value={profile.language ?? ""}
          onChange={(e) => setLanguage(e.target.value)}
          disabled={busy}
        >
          <option value="">{t("settings-language-system")}</option>
          {LANGUAGES.map((lang) => (
            <option key={lang} value={lang}>
              {LANGUAGE_NAMES[lang]}
            </option>
          ))}
        </select>
      </label>

      <label className="field">
        <span>{t("settings-open-tab")}</span>
        <select
          value={profile.collectionTab ?? "gallery"}
          onChange={(e) =>
            run(async () => {
              await api.setCollectionTab(profile.id, e.target.value as CollectionTab);
              await onChanged();
            })
          }
          disabled={busy}
        >
          <option value="gallery">{t("nav-gallery")}</option>
          <option value="timeline">{t("view-timeline")}</option>
          <option value="map">{t("nav-map")}</option>
          <option value="people">{t("nav-people")}</option>
        </select>
      </label>

      <label className="field">
        <span>{t("settings-theme")}</span>
        <select
          value={profile.theme}
          onChange={(e) => setTheme(e.target.value as Theme)}
          disabled={busy}
        >
          <option value="dark">{t("settings-theme-dark")}</option>
          <option value="light">{t("settings-theme-light")}</option>
        </select>
      </label>
      <ErrorText error={error} />

      <NameForm
        key={profile.id}
        label={t("settings-profile-name")}
        submitLabel={t("settings-save")}
        initialName={profile.name}
        onSubmit={rename}
      />
      <MeField profileId={profile.id} />
    </>
  );
}

function ProfileList({
  currentId,
  profiles,
  onChanged,
}: {
  currentId: string;
  profiles: UserProfile[];
  onChanged: () => Promise<void>;
}) {
  const t = useT();
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const { run, error, busy } = useAction();

  const remove = (id: string) =>
    run(async () => {
      await api.deleteProfile(id);
      setConfirmingId(null);
      await onChanged();
    });

  return (
    <>
      <ul className="profile-list">
        {profiles.map((p) => (
          <li key={p.id}>
            <div className="row">
              <Avatar name={p.name} size={28} />
              <span className="grow">
                {p.name}
                {p.id === currentId && (
                  <span className="muted"> ({t("settings-profile-current")})</span>
                )}
              </span>
              {confirmingId !== p.id && (
                <button onClick={() => setConfirmingId(p.id)} disabled={busy}>
                  {t("settings-profile-delete")}
                </button>
              )}
            </div>
            {confirmingId === p.id && (
              <div className="confirm">
                <p>{t("settings-profile-delete-confirm", { name: p.name })}</p>
                <div className="row">
                  <button className="danger" onClick={() => remove(p.id)} disabled={busy}>
                    {t("settings-profile-delete-yes")}
                  </button>
                  <button onClick={() => setConfirmingId(null)} disabled={busy}>
                    {t("cancel")}
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      <ErrorText error={error} />
    </>
  );
}

function MeField({ profileId }: { profileId: string }) {
  const t = useT();
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const [me, setMe] = useState("");

  useEffect(() => {
    let cancelled = false;
    void api.listPeople().then((listed) => {
      if (!cancelled) setPeople(listed.items);
    });
    void api.getMe(profileId).then((id) => {
      if (!cancelled) setMe(id ?? "");
    });
    return () => {
      cancelled = true;
    };
  }, [profileId]);

  return (
    <label className="field">
      <span>{t("settings-me")}</span>
      <select
        value={me}
        onChange={(event) => {
          const next = event.target.value;
          setMe(next);
          void api.setMe(profileId, next || null);
        }}
      >
        <option value="">{t("settings-me-none")}</option>
        {people.map((person) => (
          <option key={person.id} value={person.id}>
            {person.displayName}
          </option>
        ))}
      </select>
    </label>
  );
}
