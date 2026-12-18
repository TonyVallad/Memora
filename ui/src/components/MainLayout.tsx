import { getCurrentWebview } from "@tauri-apps/api/webview";
import { useCallback, useEffect, useRef, useState } from "react";

import { api, type MapStyle, type UserProfile, type ViewMode } from "../api";
import { useT } from "../i18n";
import { ImportProvider, useImport } from "../import/ImportProvider";
import { useAction } from "../useAction";
import { ActivityBar } from "./ActivityBar";
import { Avatar } from "./Avatar";
import { AlbumsSection } from "./AlbumsSection";
import { GallerySection } from "./GallerySection";
import { MapView } from "./MapSection";
import { HomeSection } from "./HomeSection";
import { ImportSection } from "./ImportSection";
import { PeopleSection } from "./PeopleSection";
import {
  addChip,
  chipFromSuggestion,
  chipKey,
  SearchBox,
  SearchSection,
  type SearchChip,
} from "./SearchSection";
import { SettingsSection } from "./SettingsSection";
import { TreeSection } from "./TreeSection";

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
type Section = (typeof SECTIONS)[number] | "search";

interface Props {
  profile: UserProfile;
  profiles: UserProfile[];
  libraryPath: string;
  onChanged: () => Promise<void>;
}

export function MainLayout(props: Props) {
  return (
    <ImportProvider>
      <Shell {...props} />
    </ImportProvider>
  );
}

/** Imports whatever is dropped on the window. Returns whether something is being dragged over it. */
function useDropImport(
  onDrop: () => void,
  versionDropRef: { current: ((path: string) => void) | null },
): boolean {
  const { start } = useImport();
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        const payload = event.payload;
        if (payload.type === "enter" || payload.type === "over") return setDragging(true);
        setDragging(false);
        if (payload.type === "drop" && payload.paths.length > 0) {
          const addVersion = versionDropRef.current;
          if (addVersion && payload.paths[0]) addVersion(payload.paths[0]);
          else {
            onDrop();
            void start(payload.paths);
          }
        }
      })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [start, onDrop, versionDropRef]);

  return dragging;
}

function Shell({ profile, profiles, libraryPath, onChanged }: Props) {
  const t = useT();
  const [section, setSection] = useState<Section>("home");
  const [personId, setPersonId] = useState<string | null>(null);
  const [personFromPicture, setPersonFromPicture] = useState<string | null>(null);
  const [reopenPictureId, setReopenPictureId] = useState<string | null>(null);
  const [returnPersonId, setReturnPersonId] = useState<string | null>(null);
  const [peopleNav, setPeopleNav] = useState(0);
  const [treeFocus, setTreeFocus] = useState<string | null>(null);
  const { run, busy } = useAction();
  const [mapStyle, setMapStyle] = useState(profile.mapStyle);
  const [chips, setChips] = useState<SearchChip[]>([]);
  const [searchMode, setSearchMode] = useState<ViewMode>("grid");
  const [albumMode, setAlbumMode] = useState<ViewMode>("grid");
  useEffect(() => {
    let cancelled = false;
    void api.viewModes(profile.id).then(
      (modes) => {
        if (cancelled) return;
        if (modes.search) setSearchMode(modes.search);
        if (modes.album) setAlbumMode(modes.album);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [profile.id]);
  const openSearch = (chip: SearchChip) => {
    setChips((current) => addChip(current, chip));
    setSection("search");
  };
  const [stripHeight, setStripHeight] = useState(profile.mapStripHeight);
  const chooseMapStyle = (next: MapStyle) => {
    if (next === mapStyle) return;
    const previous = mapStyle;
    setMapStyle(next);
    void run(async () => {
      try {
        await api.setProfileMapStyle(profile.id, next);
        await onChanged();
      } catch (error) {
        setMapStyle(previous);
        throw error;
      }
    });
  };
  const resizeStrip = (next: number, commit: boolean) => {
    setStripHeight(next);
    if (!commit) return;
    const previous = profile.mapStripHeight;
    void run(async () => {
      try {
        await api.setProfileMapStripHeight(profile.id, next);
        await onChanged();
      } catch (error) {
        setStripHeight(previous);
        throw error;
      }
    });
  };
  const { progress } = useImport();
  const showImport = useCallback(() => setSection("import"), []);
  const versionDropRef = useRef<((path: string) => void) | null>(null);
  const registerVersionDrop = useCallback((handler: ((path: string) => void) | null) => {
    versionDropRef.current = handler;
  }, []);
  const dragging = useDropImport(showImport, versionDropRef);

  const showPeopleList = () => {
    setPersonId(null);
    setPersonFromPicture(null);
    setReturnPersonId(null);
    setPeopleNav((current) => current + 1);
    setSection("people");
  };

  const switchProfile = () =>
    run(async () => {
      await api.leaveProfile();
      await onChanged();
    });

  const renderSection = () => {
    switch (section) {
      case "home":
        return (
          <HomeSection
            onImport={showImport}
            onPeople={showPeopleList}
            onOpenPerson={(id) => {
              setPersonId(id);
              setSection("people");
            }}
            onSearch={(status) => openSearch({ kind: "status", status })}
          />
        );
      case "search":
        return (
          <SearchSection
            profileId={profile.id}
            chips={chips}
            onRemove={(chip) =>
              setChips((current) => current.filter((item) => chipKey(item) !== chipKey(chip)))
            }
            libraryPath={libraryPath}
            mapStyle={mapStyle}
            onMapStyle={chooseMapStyle}
            stripHeight={stripHeight}
            onStripHeight={resizeStrip}
            registerVersionDrop={registerVersionDrop}
            onOpenPerson={(id) => {
              setPersonId(id);
              setSection("people");
            }}
            initialMode={searchMode}
          />
        );
      case "albums":
        return (
          <AlbumsSection
            profileId={profile.id}
            libraryPath={libraryPath}
            mapStyle={mapStyle}
            onMapStyle={chooseMapStyle}
            stripHeight={stripHeight}
            onStripHeight={resizeStrip}
            registerVersionDrop={registerVersionDrop}
            onOpenPerson={(id) => {
              setPersonId(id);
              setSection("people");
            }}
            initialMode={albumMode}
          />
        );
      case "gallery":
        return (
          <GallerySection
            profileId={profile.id}
            libraryPath={libraryPath}
            mapStyle={mapStyle}
            onMapStyle={chooseMapStyle}
            stripHeight={stripHeight}
            onStripHeight={resizeStrip}
            registerVersionDrop={registerVersionDrop}
            reopenPictureId={reopenPictureId}
            onReopenHandled={() => {
              setReopenPictureId(null);
              if (!returnPersonId) return;
              const id = returnPersonId;
              setReturnPersonId(null);
              setPersonId(id);
              setSection("people");
            }}
            onOpenPerson={(id, pictureId) => {
              setPersonFromPicture(pictureId);
              setPersonId(id);
              setSection("people");
            }}
          />
        );
      case "map":
        return (
          <MapView
            personId={null}
            libraryPath={libraryPath}
            mapStyle={mapStyle}
            onMapStyle={chooseMapStyle}
            stripHeight={stripHeight}
            onStripHeight={resizeStrip}
            registerVersionDrop={registerVersionDrop}
            onOpenPerson={(id) => {
              setPersonFromPicture(null);
              setReturnPersonId(null);
              setPersonId(id);
              setSection("people");
            }}
          />
        );
      case "people":
        return (
          <PeopleSection
            key={peopleNav}
            profileId={profile.id}
            focusId={personId}
            onOpen={(id) => {
              setPersonFromPicture(null);
              setPersonId(id);
            }}
            onOpenRelated={setPersonId}
            libraryPath={libraryPath}
            mapStyle={mapStyle}
            onMapStyle={chooseMapStyle}
            stripHeight={stripHeight}
            onStripHeight={resizeStrip}
            registerVersionDrop={registerVersionDrop}
            onOpenTree={(id) => {
              setTreeFocus(id);
              setSection("tree");
            }}
            onOpenPicture={(pictureId) => {
              if (!personId) return;
              setReturnPersonId(personId);
              setReopenPictureId(pictureId);
              setSection("gallery");
            }}
            onClose={() => {
              if (personFromPicture) {
                const pictureId = personFromPicture;
                setPersonFromPicture(null);
                setPersonId(null);
                setReopenPictureId(pictureId);
                setSection("gallery");
                return;
              }
              setPersonId(null);
            }}
          />
        );
      case "tree":
        return (
          <TreeSection
            profileId={profile.id}
            focusId={treeFocus}
            onOpenPerson={(id) => {
              setPersonFromPicture(null);
              setReturnPersonId(null);
              setPersonId(id);
              setSection("people");
            }}
          />
        );
      case "import":
        return <ImportSection />;
      case "settings":
        return (
          <SettingsSection
            profile={profile}
            profiles={profiles}
            libraryPath={libraryPath}
            onChanged={onChanged}
          />
        );
      default:
        return <p className="muted">{t("section-not-available")}</p>;
    }
  };

  return (
    <div className="layout">
      <nav className="sidebar">
        <div className="brand">{t("app-name")}</div>
        {SECTIONS.map((id) => (
          <button
            key={id}
            className={id === section ? "nav-item active" : "nav-item"}
            onClick={() => {
              if (id === "people") {
                showPeopleList();
                return;
              }
              setReturnPersonId(null);
              setSection(id);
            }}
          >
            {t(`nav-${id}`)}
          </button>
        ))}
        {progress && (
          <button className="nav-item import-indicator" onClick={showImport}>
            {t("import-running-indicator", {
              processed: progress.processed,
              total: progress.total,
            })}
          </button>
        )}
      </nav>

      <div className="main">
        <header className="header">
          <h2>{t(section === "search" ? "nav-search" : `nav-${section}`)}</h2>
          <SearchBox
            onPick={(suggestion) => openSearch(chipFromSuggestion(suggestion))}
            onText={(text) => openSearch({ kind: "text", text })}
          />
          <button
            className="profile-button"
            onClick={switchProfile}
            disabled={busy}
            title={t("profile-switch")}
          >
            <Avatar name={profile.name} size={22} />
            <span>{profile.name}</span>
          </button>
        </header>

        <section
          className={
            section === "gallery" || section === "map" || section === "search" || section === "tree"
              ? "content fill"
              : "content"
          }
        >
          {renderSection()}
        </section>
      </div>
      <ActivityBar />

      {dragging && <div className="drop-overlay">{t("import-drop-overlay")}</div>}
    </div>
  );
}
