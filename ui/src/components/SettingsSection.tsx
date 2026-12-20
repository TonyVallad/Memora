import { useEffect, useState } from "react";

import {
  api,
  LANGUAGES,
  METADATA_WRITING_MODES,
  type CollectionTab,
  type ProfileTab,
  type KeywordCount,
  type Language,
  type MetadataWriting,
  type PersonSummary,
  type Theme,
  type SiblingOrder,
  type TreeView,
  type TreeZoom,
  type UserProfile,
} from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { useAction } from "../useAction";
import { ConfirmDialog } from "./ConfirmDialog";
import { ErrorText } from "./ErrorText";
import { LibraryChooser } from "./LibraryChooser";
import { NameForm } from "./NameForm";
import { PersonName } from "./PersonName";
import { PersonPicker } from "./PersonPicker";
import { ProfileAvatar } from "./ProfileAvatar";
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
  meByProfile: Record<string, PersonSummary>;
  thumbnailsDir: string | null;
  libraryPath: string;
  onChanged: () => Promise<void>;
}

const SETTINGS_TABS = ["general", "library", "people", "tree", "keywords"] as const;
type SettingsTab = (typeof SETTINGS_TABS)[number];

export function SettingsSection({
  profile,
  profiles,
  meByProfile,
  thumbnailsDir,
  libraryPath,
  onChanged,
}: Props) {
  const t = useT();
  const { progress, rescan, faces } = useImport();
  const importRunning = progress !== null;
  const [tab, setTab] = useState<SettingsTab>("general");

  return (
    <div className="settings">
      <div className="tabs" role="tablist">
        {SETTINGS_TABS.map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            className={tab === item ? "tab active" : "tab"}
            aria-selected={tab === item}
            onClick={() => setTab(item)}
          >
            {t(`settings-tab-${item}`)}
          </button>
        ))}
      </div>

      {tab === "general" && (
        <>
          <section>
            <h3>{t("settings-personal")}</h3>
            <p className="muted">{t("settings-personal-hint")}</p>
            <PersonalSettings
              profile={profile}
              mePerson={meByProfile[profile.id] ?? null}
              thumbnailsDir={thumbnailsDir}
              onChanged={onChanged}
            />
          </section>
          <section>
            <h3>{t("settings-profiles")}</h3>
            <p className="muted">{t("settings-profiles-hint")}</p>
            <ProfileList
              currentId={profile.id}
              profiles={profiles}
              meByProfile={meByProfile}
              thumbnailsDir={thumbnailsDir}
            />
          </section>
        </>
      )}

      {tab === "library" && (
        <>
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
              title={t("settings-rescan-hint")}
              onClick={() => void rescan.start()}
              disabled={importRunning || rescan.progress !== null}
            >
              {t("settings-rescan")}
            </button>
            <RescanStatus />
          </section>
        </>
      )}

      {tab === "people" && (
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
      )}

      {tab === "tree" && (
        <section>
          <h3>{t("settings-tab-tree")}</h3>
          <TreeSettings profile={profile} onChanged={onChanged} />
        </section>
      )}

      {tab === "keywords" && <KeywordSettings />}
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
            className="danger"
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

const FACE_DEFAULTS = {
  matchThreshold: 0.36,
  clusterSeed: 1,
  cropMargin: 1.6,
  detectMinScore: 0.8,
};

function FaceSettingsForm() {
  const t = useT();
  const [threshold, setThreshold] = useState("");
  const [seed, setSeed] = useState("");
  const [margin, setMargin] = useState("");
  const [detect, setDetect] = useState("");
  const { run, error, busy } = useAction();

  const apply = (next: {
    matchThreshold: number;
    clusterSeed: number;
    cropMargin: number;
    detectMinScore: number;
  }) =>
    run(async () => {
      await api.setFaceSettings(next);
      const saved = await api.getFaceSettings();
      setThreshold(String(saved.matchThreshold));
      setSeed(String(saved.clusterSeed));
      setMargin(String(saved.cropMargin));
      setDetect(String(saved.detectMinScore));
    });

  useEffect(() => {
    void run(async () => {
      const value = await api.getFaceSettings();
      setThreshold(String(value.matchThreshold));
      setSeed(String(value.clusterSeed));
      setMargin(String(value.cropMargin));
      setDetect(String(value.detectMinScore));
    });
  }, [run]);

  const current = () => ({
    matchThreshold: Number(threshold),
    clusterSeed: Number(seed),
    cropMargin: Number(margin),
    detectMinScore: Number(detect),
  });

  return (
    <>
      <NumberSetting
        label={t("settings-faces-threshold")}
        tip={t("settings-faces-threshold-tip")}
        range={t("settings-faces-threshold-range")}
        value={threshold}
        min={0.1}
        max={0.95}
        step={0.01}
        disabled={busy}
        onChange={setThreshold}
        onReset={() => void apply({ ...current(), matchThreshold: FACE_DEFAULTS.matchThreshold })}
      />
      <NumberSetting
        label={t("settings-faces-seed")}
        tip={t("settings-faces-seed-tip")}
        range={t("settings-faces-seed-range")}
        value={seed}
        min={1}
        step={1}
        disabled={busy}
        onChange={setSeed}
        onReset={() => void apply({ ...current(), clusterSeed: FACE_DEFAULTS.clusterSeed })}
      />
      <NumberSetting
        label={t("settings-faces-margin")}
        tip={t("settings-faces-margin-hint")}
        range={t("settings-faces-margin-range")}
        value={margin}
        min={1}
        max={3}
        step={0.1}
        disabled={busy}
        onChange={setMargin}
        onReset={() => void apply({ ...current(), cropMargin: FACE_DEFAULTS.cropMargin })}
      />
      <NumberSetting
        label={t("settings-faces-detect")}
        tip={t("settings-faces-detect-hint")}
        range={t("settings-faces-detect-range")}
        value={detect}
        min={0.3}
        max={0.95}
        step={0.01}
        disabled={busy}
        onChange={setDetect}
        onReset={() => void apply({ ...current(), detectMinScore: FACE_DEFAULTS.detectMinScore })}
      />
      <button disabled={busy} onClick={() => void apply(current())}>
        {t("people-save")}
      </button>
      {error && <ErrorText error={error} />}
    </>
  );
}

function NumberSetting({
  label,
  tip,
  range,
  value,
  min,
  max,
  step,
  disabled,
  onChange,
  onReset,
}: {
  label: string;
  tip: string;
  range: string;
  value: string;
  min: number;
  max?: number;
  step: number;
  disabled: boolean;
  onChange: (value: string) => void;
  onReset: () => void;
}) {
  const t = useT();
  return (
    <div className="field" title={tip}>
      <span>{label}</span>
      <span className="muted">{range}</span>
      <span className="row">
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
        <button type="button" className="small" disabled={disabled} onClick={onReset}>
          {t("settings-reset")}
        </button>
      </span>
    </div>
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
      <label className="field wide" title={t("settings-metadata-writing-tip")}>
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
  mePerson,
  thumbnailsDir,
  onChanged,
}: {
  profile: UserProfile;
  mePerson: PersonSummary | null;
  thumbnailsDir: string | null;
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

  const [confirmDelete, setConfirmDelete] = useState(false);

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
      <section className="settings-group">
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

        <label className="field" title={t("settings-open-tab-tip")}>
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

        <label className="field" title={t("settings-profile-tab-tip")}>
          <span>{t("settings-profile-tab")}</span>
          <select
            value={profile.profileTab ?? "gallery"}
            onChange={(e) =>
              run(async () => {
                await api.setProfileTab(profile.id, e.target.value as ProfileTab);
                await onChanged();
              })
            }
            disabled={busy}
          >
            <option value="gallery">{t("people-tab-gallery")}</option>
            <option value="map">{t("nav-map")}</option>
            <option value="timeline">{t("view-timeline")}</option>
            <option value="information">{t("people-tab-information")}</option>
            <option value="tree">{t("people-tab-tree")}</option>
            <option value="people">{t("people-tab-people")}</option>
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
      </section>

      <section className="settings-group">
        <NameForm
          key={profile.id}
          label={t("settings-profile-name")}
          submitLabel={t("settings-save")}
          initialName={profile.name}
          onSubmit={rename}
        />
      </section>

      <section className="settings-group">
        <MeSection
          profileId={profile.id}
          mePerson={mePerson}
          thumbnailsDir={thumbnailsDir}
          onChanged={onChanged}
        />
      </section>

      <section className="settings-group">
        <button
          type="button"
          className="danger"
          disabled={busy}
          onClick={() => setConfirmDelete(true)}
        >
          {t("settings-profile-delete")}
        </button>
        {confirmDelete && (
          <ConfirmDialog
            title={t("settings-profile-delete-yes")}
            confirmLabel={t("settings-profile-delete-yes")}
            busy={busy}
            onCancel={() => setConfirmDelete(false)}
            onConfirm={() =>
              void run(async () => {
                await api.deleteProfile(profile.id);
                setConfirmDelete(false);
                await onChanged();
              })
            }
            body={<p>{t("settings-profile-delete-confirm", { name: profile.name })}</p>}
          />
        )}
      </section>
    </>
  );
}

const TREE_DEPTHS = [1, 2, 3, 4, 5, 6, 8];

function TreeSettings({
  profile,
  onChanged,
}: {
  profile: UserProfile;
  onChanged: () => Promise<void>;
}) {
  const t = useT();
  const { run, error, busy } = useAction();
  const viewOptions = (
    <>
      <option value="full">{t("tree-full")}</option>
      <option value="hourglass">{t("tree-hourglass")}</option>
      <option value="ancestors">{t("tree-ancestors")}</option>
      <option value="descendants">{t("tree-descendants")}</option>
    </>
  );
  const depthOptions = (
    <>
      {TREE_DEPTHS.map((value) => (
        <option key={value} value={value}>
          {value}
        </option>
      ))}
      <option value="0">{t("tree-generations-all")}</option>
    </>
  );
  return (
    <>
      <section className="settings-group">
        <h4>{t("settings-tree-in-profiles")}</h4>
        <label className="field" title={t("settings-tree-profile-view-tip")}>
          <span>{t("settings-tree-default-view")}</span>
          <select
            value={profile.profileTreeMode ?? "hourglass"}
            onChange={(e) =>
              run(async () => {
                await api.setProfileTreeMode(profile.id, e.target.value as TreeView);
                await onChanged();
              })
            }
            disabled={busy}
          >
            {viewOptions}
          </select>
        </label>
        <label className="field" title={t("settings-tree-depth-hint")}>
          <span>{t("settings-tree-default-generations")}</span>
          <select
            value={String(profile.treeDepth ?? 2)}
            onChange={(e) =>
              run(async () => {
                await api.setTreeDepth(profile.id, Number(e.target.value));
                await onChanged();
              })
            }
            disabled={busy}
          >
            {depthOptions}
          </select>
        </label>
      </section>
      <section className="settings-group">
        <h4>{t("settings-tree-page")}</h4>
        <label className="field" title={t("settings-tree-view-tip")}>
          <span>{t("settings-tree-default-view")}</span>
          <select
            value={profile.treeMode ?? "full"}
            onChange={(e) =>
              run(async () => {
                await api.setTreeMode(profile.id, e.target.value as TreeView);
                await onChanged();
              })
            }
            disabled={busy}
          >
            {viewOptions}
          </select>
        </label>
        <label className="field" title={t("settings-family-tree-depth-hint")}>
          <span>{t("settings-tree-default-generations")}</span>
          <select
            value={String(profile.familyTreeDepth ?? 3)}
            onChange={(e) =>
              run(async () => {
                await api.setFamilyTreeDepth(profile.id, Number(e.target.value));
                await onChanged();
              })
            }
            disabled={busy}
          >
            {depthOptions}
          </select>
        </label>
      </section>
      <section className="settings-group">
        <h4>{t("settings-tree-general")}</h4>
        <label className="field" title={t("settings-tree-zoom-tip")}>
          <span>{t("settings-tree-zoom")}</span>
          <select
            value={profile.treeZoom ?? "cursor"}
            onChange={(e) =>
              run(async () => {
                await api.setTreeZoom(profile.id, e.target.value as TreeZoom);
                await onChanged();
              })
            }
            disabled={busy}
          >
            <option value="cursor">{t("settings-tree-zoom-cursor")}</option>
            <option value="center">{t("settings-tree-zoom-center")}</option>
          </select>
        </label>
        <label className="field" title={t("settings-sibling-order-tip")}>
          <span>{t("settings-sibling-order")}</span>
          <select
            value={profile.siblingOrder ?? "oldest"}
            onChange={(e) =>
              run(async () => {
                await api.setSiblingOrder(profile.id, e.target.value as SiblingOrder);
                await onChanged();
              })
            }
            disabled={busy}
          >
            <option value="oldest">{t("settings-sibling-oldest")}</option>
            <option value="youngest">{t("settings-sibling-youngest")}</option>
          </select>
        </label>
        <label className="check" title={t("tree-show-partners-hint")}>
          <input
            type="checkbox"
            checked={profile.treeShowPartners ?? true}
            disabled={busy}
            onChange={(e) =>
              void run(async () => {
                await api.setTreeShowPartners(profile.id, e.target.checked);
                await onChanged();
              })
            }
          />
          <span>{t("settings-tree-show-partners")}</span>
        </label>
        <label className="check" title={t("tree-show-partner-hint")}>
          <input
            type="checkbox"
            checked={profile.treeShowPartnerFamily ?? false}
            disabled={busy}
            onChange={(e) =>
              void run(async () => {
                await api.setTreeShowPartnerFamily(profile.id, e.target.checked);
                await onChanged();
              })
            }
          />
          <span>{t("settings-tree-show-partner")}</span>
        </label>
      </section>
      <ErrorText error={error} />
    </>
  );
}

function ProfileList({
  currentId,
  profiles,
  meByProfile,
  thumbnailsDir,
}: {
  currentId: string;
  profiles: UserProfile[];
  meByProfile: Record<string, PersonSummary>;
  thumbnailsDir: string | null;
}) {
  const t = useT();

  return (
    <ul className="profile-list">
      {profiles.map((p) => (
        <li key={p.id}>
          <div className="row">
            <ProfileAvatar
              name={p.name}
              avatar={meByProfile[p.id]?.avatar ?? null}
              thumbnailsDir={thumbnailsDir ?? ""}
              size={28}
            />
            <span className="grow">
              {p.name}
              {p.id === currentId && (
                <span className="muted"> ({t("settings-profile-current")})</span>
              )}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

function MeSection({
  profileId,
  mePerson,
  thumbnailsDir,
  onChanged,
}: {
  profileId: string;
  mePerson: PersonSummary | null;
  thumbnailsDir: string | null;
  onChanged: () => Promise<void>;
}) {
  const t = useT();
  const { run, busy } = useAction();
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const [thumbs, setThumbs] = useState(thumbnailsDir ?? "");
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void api.listPeople().then((listed) => {
      if (cancelled) return;
      setPeople(listed.items);
      setThumbs(listed.thumbnailsDir);
    });
    return () => {
      cancelled = true;
    };
  }, [profileId]);

  const saveMe = (id: string | null) =>
    void run(async () => {
      await api.setMe(profileId, id);
      setPicking(false);
      await onChanged();
    });

  return (
    <div className="settings-me" title={t("settings-me-tip")}>
      <h4>{t("settings-me")}</h4>
      {mePerson ? (
        <div className="settings-me-tile">
          <button
            type="button"
            className="settings-me-person"
            disabled={busy}
            onClick={() => setPicking(true)}
          >
            <ProfileAvatar
              name={mePerson.displayName}
              avatar={mePerson.avatar}
              thumbnailsDir={thumbs || thumbnailsDir || ""}
              size={40}
            />
            <span className="settings-me-name">
              <PersonName person={mePerson} />
            </span>
          </button>
          <button
            type="button"
            className="icon-bin"
            aria-label={t("settings-me-clear")}
            title={t("settings-me-clear")}
            disabled={busy}
            onClick={() => saveMe(null)}
          >
            <BinIcon />
          </button>
        </div>
      ) : (
        <button type="button" className="primary" disabled={busy} onClick={() => setPicking(true)}>
          {t("settings-me-pick")}
        </button>
      )}
      {picking && (
        <PersonPicker
          people={people}
          thumbnailsDir={thumbs || thumbnailsDir || ""}
          label={t("settings-me-pick")}
          onClose={() => setPicking(false)}
          onPick={(id) => saveMe(id)}
        />
      )}
    </div>
  );
}

function BinIcon() {
  return (
    <svg className="mark-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7h16M9 7V5h6v2M8 7l1 12h6l1-12" />
    </svg>
  );
}
