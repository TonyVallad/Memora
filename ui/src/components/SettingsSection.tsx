import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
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
  type DateOrder,
  type Theme,
  type SiblingOrder,
  type TreeView,
  type TreeZoom,
  type UserProfile,
  type ReorganizePlan,
  type UpdateCheck,
  type UpdateStatus,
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
            <h3>{t("settings-group-updates")}</h3>
            <UpdatesSettings />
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
          <DeleteProfile profile={profile} onChanged={onChanged} />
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
            <VideoLibrarySetting disabled={importRunning || rescan.progress !== null} />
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
            <ReorganizePanel disabled={importRunning || rescan.progress !== null} />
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

function VideoLibrarySetting({ disabled }: { disabled: boolean }) {
  const t = useT();
  const { libraryVersion } = useImport();
  const [path, setPath] = useState<string | null>(null);
  const { run, error } = useAction();

  useEffect(() => {
    void run(async () => setPath(await api.getVideoLibrary()));
  }, [run, libraryVersion]);

  return (
    <div className="field">
      <span>{t("settings-video-library")}</span>
      <code>{path ?? t("settings-video-library-none")}</code>
      <p className="muted">{t("settings-video-library-hint")}</p>
      <ErrorText error={error} />
      <button
        disabled={disabled}
        onClick={() =>
          void open({ directory: true, multiple: false }).then((selected) => {
            if (typeof selected !== "string") return;
            void run(async () => setPath(await api.setVideoLibrary(selected)));
          })
        }
      >
        {t("settings-video-library-choose")}
      </button>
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
  importMatchEvery: 25,
  ageYearsOnlyAfter: 5,
  ageMonthsAfter: 1,
};

function FaceSettingsForm() {
  const t = useT();
  const [threshold, setThreshold] = useState("");
  const [seed, setSeed] = useState("");
  const [margin, setMargin] = useState("");
  const [detect, setDetect] = useState("");
  const [matchEvery, setMatchEvery] = useState("");
  const [ageYears, setAgeYears] = useState("");
  const [ageMonths, setAgeMonths] = useState("");
  const { run, error, busy } = useAction();

  const apply = (next: {
    matchThreshold: number;
    clusterSeed: number;
    cropMargin: number;
    detectMinScore: number;
    importMatchEvery: number;
    ageYearsOnlyAfter: number;
    ageMonthsAfter: number;
  }) =>
    run(async () => {
      await api.setFaceSettings(next);
      const saved = await api.getFaceSettings();
      setThreshold(String(saved.matchThreshold));
      setSeed(String(saved.clusterSeed));
      setMargin(String(saved.cropMargin));
      setDetect(String(saved.detectMinScore));
      setMatchEvery(String(saved.importMatchEvery));
      setAgeYears(String(saved.ageYearsOnlyAfter));
      setAgeMonths(String(saved.ageMonthsAfter));
    });

  useEffect(() => {
    void run(async () => {
      const value = await api.getFaceSettings();
      setThreshold(String(value.matchThreshold));
      setSeed(String(value.clusterSeed));
      setMargin(String(value.cropMargin));
      setDetect(String(value.detectMinScore));
      setMatchEvery(String(value.importMatchEvery));
      setAgeYears(String(value.ageYearsOnlyAfter));
      setAgeMonths(String(value.ageMonthsAfter));
    });
  }, [run]);

  const current = () => ({
    matchThreshold: Number(threshold),
    clusterSeed: Number(seed),
    cropMargin: Number(margin),
    detectMinScore: Number(detect),
    importMatchEvery: Number(matchEvery),
    ageYearsOnlyAfter: Number(ageYears),
    ageMonthsAfter: Number(ageMonths),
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
      <NumberSetting
        label={t("settings-faces-import-match")}
        tip={t("settings-faces-import-match-tip")}
        range={t("settings-faces-import-match-range")}
        value={matchEvery}
        min={1}
        max={999}
        step={1}
        disabled={busy}
        onChange={setMatchEvery}
        onReset={() =>
          void apply({ ...current(), importMatchEvery: FACE_DEFAULTS.importMatchEvery })
        }
      />
      <NumberSetting
        label={t("settings-faces-age-years")}
        tip={t("settings-faces-age-years-tip")}
        range={t("settings-faces-age-years-range")}
        value={ageYears}
        min={0}
        max={20}
        step={1}
        disabled={busy}
        onChange={setAgeYears}
        onReset={() =>
          void apply({ ...current(), ageYearsOnlyAfter: FACE_DEFAULTS.ageYearsOnlyAfter })
        }
      />
      <NumberSetting
        label={t("settings-faces-age-months")}
        tip={t("settings-faces-age-months-tip")}
        range={t("settings-faces-age-months-range")}
        value={ageMonths}
        min={0}
        max={60}
        step={1}
        disabled={busy}
        onChange={setAgeMonths}
        onReset={() => void apply({ ...current(), ageMonthsAfter: FACE_DEFAULTS.ageMonthsAfter })}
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
        <h4>{t("settings-group-profile")}</h4>
        <NameForm
          key={profile.id}
          label={t("settings-profile-name")}
          submitLabel={t("settings-save")}
          initialName={profile.name}
          onSubmit={rename}
        />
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
        <MeSection
          profileId={profile.id}
          mePerson={mePerson}
          thumbnailsDir={thumbnailsDir}
          onChanged={onChanged}
        />
        <ErrorText error={error} />
      </section>

      <section className="settings-group">
        <h4>{t("settings-group-tabs")}</h4>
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
        <label className="field" title={t("settings-off-timeline-tab-tip")}>
          <span>{t("settings-off-timeline-tab")}</span>
          <select
            value={profile.offTimelineTab ?? "gallery"}
            onChange={(e) =>
              run(async () => {
                await api.setOffTimelineTab(profile.id, e.target.value as CollectionTab);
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
      </section>

      <section className="settings-group">
        <h4>{t("settings-group-dates")}</h4>
        <label className="check" title={t("settings-clock-24h-tip")}>
          <input
            type="checkbox"
            checked={profile.clock24h ?? true}
            disabled={busy}
            onChange={(e) =>
              void run(async () => {
                await api.setClock24h(profile.id, e.target.checked);
                await onChanged();
              })
            }
          />
          <span>{t("settings-clock-24h")}</span>
        </label>
        <label className="field" title={t("settings-date-order-tip")}>
          <span>{t("settings-date-order")}</span>
          <select
            value={profile.dateOrder ?? "dayFirst"}
            disabled={busy}
            onChange={(e) =>
              void run(async () => {
                await api.setDateOrder(profile.id, e.target.value as DateOrder);
                await onChanged();
              })
            }
          >
            <option value="dayFirst">{t("settings-date-order-day")}</option>
            <option value="monthFirst">{t("settings-date-order-month")}</option>
          </select>
        </label>
      </section>

      <section className="settings-group">
        <h4>{t("settings-group-galleries")}</h4>
        <label className="check" title={t("settings-viewer-verso-tip")}>
          <input
            type="checkbox"
            checked={profile.viewerShowVerso ?? true}
            disabled={busy}
            onChange={(e) =>
              void run(async () => {
                await api.setViewerShowVerso(profile.id, e.target.checked);
                await onChanged();
              })
            }
          />
          <span>{t("settings-viewer-verso")}</span>
        </label>
        <label className="check" title={t("settings-gallery-group-tip")}>
          <input
            type="checkbox"
            checked={profile.galleryGroupByDate ?? true}
            disabled={busy}
            onChange={(e) =>
              void run(async () => {
                await api.setGalleryGroupByDate(profile.id, e.target.checked);
                await onChanged();
              })
            }
          />
          <span>{t("settings-gallery-group")}</span>
        </label>
        <label className="check" title={t("settings-gallery-undated-tip")}>
          <input
            type="checkbox"
            checked={profile.galleryUndatedCollapsed ?? false}
            disabled={busy}
            onChange={(e) =>
              void run(async () => {
                await api.setGalleryUndatedCollapsed(profile.id, e.target.checked);
                await onChanged();
              })
            }
          />
          <span>{t("settings-gallery-undated")}</span>
        </label>
        <label className="check" title={t("settings-gallery-favorite-tip")}>
          <input
            type="checkbox"
            checked={profile.galleryShowFavorite ?? true}
            disabled={busy}
            onChange={(e) =>
              void run(async () => {
                await api.setGalleryShowFavorite(profile.id, e.target.checked);
                await onChanged();
              })
            }
          />
          <span>{t("settings-gallery-favorite")}</span>
        </label>
        <label className="field" title={t("settings-picture-gap-tip")}>
          <span>{t("settings-picture-gap")}</span>
          <input
            type="number"
            min={0}
            max={32}
            step={1}
            value={profile.pictureGap ?? 3}
            disabled={busy}
            onChange={(e) => {
              const gap = Number(e.target.value);
              if (!Number.isInteger(gap)) return;
              void run(async () => {
                await api.setPictureGap(profile.id, gap);
                await onChanged();
              });
            }}
          />
        </label>
        <label className="field" title={t("settings-people-list-group-tip")}>
          <span>{t("settings-people-list-group")}</span>
          <select
            value={profile.peopleListGroup ?? "letter"}
            onChange={(e) =>
              void run(async () => {
                await api.setPeopleListGroup(
                  profile.id,
                  e.target.value as "letter" | "groups" | "none",
                );
                await onChanged();
              })
            }
            disabled={busy}
          >
            <option value="letter">{t("settings-people-list-letter")}</option>
            <option value="groups">{t("settings-people-list-groups")}</option>
            <option value="none">{t("settings-people-list-none")}</option>
          </select>
        </label>
        <label className="check" title={t("settings-people-show-deceased-tip")}>
          <input
            type="checkbox"
            checked={profile.peopleShowDeceased ?? false}
            disabled={busy}
            onChange={(e) =>
              void run(async () => {
                await api.setPeopleShowDeceased(profile.id, e.target.checked);
                await onChanged();
              })
            }
          />
          <span>{t("settings-people-show-deceased")}</span>
        </label>
        <label className="field" title={t("settings-albums-list-group-tip")}>
          <span>{t("settings-albums-list-group")}</span>
          <select
            value={profile.albumsListGroup ?? "year"}
            onChange={(e) =>
              void run(async () => {
                await api.setAlbumsListGroup(profile.id, e.target.value as "year" | "none");
                await onChanged();
              })
            }
            disabled={busy}
          >
            <option value="year">{t("settings-albums-list-year")}</option>
            <option value="none">{t("settings-albums-list-none")}</option>
          </select>
        </label>
      </section>
    </>
  );
}

function UpdatesSettings() {
  const t = useT();
  const { run, error, busy } = useAction();
  const [version, setVersion] = useState<string | null>(null);
  const [check, setCheck] = useState<UpdateCheck | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [progress, setProgress] = useState<UpdateStatus | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    void run(async () => setVersion(await api.appVersion()));
  }, [run]);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen<UpdateStatus>("update-status", (event) => {
      if (!disposed) setProgress(event.payload);
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const available = check?.availableVersion ?? null;
  const percent =
    progress?.phase === "downloading" && progress.total && progress.total > 0
      ? Math.min(100, Math.round((progress.downloaded / progress.total) * 100))
      : null;

  return (
    <div className="settings-group">
      <div className="field">
        <span>{t("settings-updates-version")}</span>
        <code>{version ?? ""}</code>
      </div>
      {check && !check.releaseBuild && (
        <p className="muted">{t("settings-updates-release-only")}</p>
      )}
      <ErrorText error={error} />
      {progress?.phase === "downloading" && (
        <p className="muted">
          {percent === null
            ? t("update-downloading", { version: progress.version })
            : t("update-downloading-progress", { version: progress.version, percent })}
        </p>
      )}
      {progress?.phase === "installing" && (
        <p className="muted">{t("update-installing", { version: progress.version })}</p>
      )}
      {check?.releaseBuild && !available && <p>{t("settings-updates-current")}</p>}
      {available && !downloaded && <p>{t("settings-updates-available", { version: available })}</p>}
      {available && downloaded && <p>{t("settings-updates-downloaded", { version: available })}</p>}
      <div className="row">
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              setChecking(true);
              try {
                const next = await api.checkForUpdate();
                setCheck(next);
                setDownloaded(false);
                setVersion(next.currentVersion);
              } finally {
                setChecking(false);
              }
            })
          }
        >
          {checking ? t("settings-updates-checking") : t("settings-updates-check")}
        </button>
        {available && !downloaded && (
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await api.downloadUpdate();
                setDownloaded(true);
              })
            }
          >
            {t("settings-updates-download")}
          </button>
        )}
        {available && downloaded && (
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => void run(async () => api.installUpdate())}
          >
            {t("settings-updates-install")}
          </button>
        )}
      </div>
    </div>
  );
}

function DeleteProfile({
  profile,
  onChanged,
}: {
  profile: UserProfile;
  onChanged: () => Promise<void>;
}) {
  const t = useT();
  const { run, error, busy } = useAction();
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <section>
      <ErrorText error={error} />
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
        <label className="check" title={t("settings-tree-show-kinship-tip")}>
          <input
            type="checkbox"
            checked={profile.treeShowKinship ?? false}
            disabled={busy}
            onChange={(e) =>
              void run(async () => {
                await api.setTreeShowKinship(profile.id, e.target.checked);
                await onChanged();
              })
            }
          />
          <span>{t("settings-tree-show-kinship")}</span>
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
              personId={meByProfile[p.id]?.id ?? ""}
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
              personId={mePerson.id}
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

function ReorganizePanel({ disabled }: { disabled: boolean }) {
  const t = useT();
  const { refresh } = useImport();
  const { run, busy, error } = useAction();
  const [plan, setPlan] = useState<ReorganizePlan | null>(null);

  return (
    <div className="settings-me">
      <h4>{t("settings-reorganize")}</h4>
      <p className="muted">{t("settings-reorganize-hint")}</p>
      <ErrorText error={error} />
      <div className="row">
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() =>
            void run(async () => {
              setPlan(await api.planReorganize());
            })
          }
        >
          {t("settings-reorganize-scan")}
        </button>
        {plan && plan.moves.length > 0 && (
          <button
            type="button"
            className="primary"
            disabled={disabled || busy || plan.conflicts.length > 0}
            onClick={() =>
              void run(async () => {
                await api.applyReorganize(plan);
                setPlan(null);
                refresh();
              })
            }
          >
            {t("settings-reorganize-apply", { count: plan.moves.length })}
          </button>
        )}
        {plan && (
          <button type="button" disabled={busy} onClick={() => setPlan(null)}>
            {t("settings-reorganize-deny")}
          </button>
        )}
      </div>
      {plan && (
        <div className="muted">
          <p>{t("settings-reorganize-summary", { count: plan.moves.length })}</p>
          {plan.conflicts.length > 0 && (
            <ul>
              {plan.conflicts.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          {plan.moves.length > 0 && (
            <ul className="reorganize-list">
              {plan.moves.slice(0, 40).map((item) => (
                <li key={`${item.fromPath}->${item.toPath}`}>
                  {item.fromPath} → {item.toPath}
                </li>
              ))}
              {plan.moves.length > 40 && (
                <li>{t("settings-reorganize-more", { count: plan.moves.length - 40 })}</li>
              )}
            </ul>
          )}
        </div>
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
