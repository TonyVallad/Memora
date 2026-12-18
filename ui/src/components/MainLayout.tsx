import { getCurrentWebview } from "@tauri-apps/api/webview";
import { useCallback, useEffect, useRef, useState } from "react";

import { api, type CollectionTab, type MapStyle, type UserProfile, type ViewMode } from "../api";
import { useT } from "../i18n";
import { ImportProvider, useImport } from "../import/ImportProvider";
import { PreviewSizeProvider } from "../previewSize";
import { useAction } from "../useAction";
import { ActivityBar } from "./ActivityBar";
import { dismissPreviews } from "./FaceCrop";
import { Avatar } from "./Avatar";
import { AlbumsSection } from "./AlbumsSection";
import { GallerySection } from "./GallerySection";
import { MapView } from "./MapSection";
import { HomeSection } from "./HomeSection";
import { EventsSection } from "./EventsSection";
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
  "import",
  "home",
  "gallery",
  "events",
  "albums",
  "map",
  "people",
  "tree",
  "settings",
] as const;
type Section = (typeof SECTIONS)[number] | "search";

function navClass(id: (typeof SECTIONS)[number], section: Section): string {
  const names = ["nav-item"];
  if (id === "import") names.push("nav-import");
  if (id === section) names.push("active");
  return names.join(" ");
}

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
  const [eventsNav, setEventsNav] = useState(0);
  const [albumsNav, setAlbumsNav] = useState(0);
  const [treeFocus, setTreeFocus] = useState<string | null>(null);
  const leaveGuard = useRef<((go: () => void) => void) | null>(null);
  const registerLeaveGuard = useCallback((guard: ((go: () => void) => void) | null) => {
    leaveGuard.current = guard;
  }, []);
  const navigate = useCallback((go: () => void) => {
    const guard = leaveGuard.current;
    if (guard) guard(go);
    else go();
  }, []);
  const { run, busy } = useAction();
  const [mapStyle, setMapStyle] = useState(profile.mapStyle);
  const [chips, setChips] = useState<SearchChip[]>([]);
  const [searchMode, setSearchMode] = useState<ViewMode>("grid");
  const openTab = collectionTabOf(profile.collectionTab);
  useEffect(() => {
    dismissPreviews();
  }, [section, eventsNav, albumsNav, peopleNav]);
  useEffect(() => {
    let cancelled = false;
    void api.viewModes(profile.id).then(
      (modes) => {
        if (cancelled) return;
        if (modes.search) setSearchMode(modes.search);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [profile.id]);
  const openSearch = (chip: SearchChip) => {
    navigate(() => {
      setChips((current) => addChip(current, chip));
      setSection("search");
    });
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
  const showImport = useCallback(() => navigate(() => setSection("import")), [navigate]);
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
      case "events":
        return (
          <EventsSection
            key={eventsNav}
            profileId={profile.id}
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
            collectionTab={openTab}
          />
        );
      case "albums":
        return (
          <AlbumsSection
            key={albumsNav}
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
            collectionTab={openTab}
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
            cursorZoom={profile.treeZoom !== "center"}
            treeDepth={profile.treeDepth ?? 2}
            onOpenPicture={(pictureId) => {
              if (!personId) return;
              setReturnPersonId(personId);
              setReopenPictureId(pictureId);
              setSection("gallery");
            }}
            registerLeaveGuard={registerLeaveGuard}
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
            cursorZoom={profile.treeZoom !== "center"}
            defaultMode={profile.treeMode ?? "full"}
            onOpenPerson={(id) => {
              setPersonFromPicture(null);
              setReturnPersonId(null);
              setPersonId(id);
              setSection("people");
            }}
          />
        );
      case "import":
        return (
          <ImportSection
            libraryPath={libraryPath}
            registerVersionDrop={registerVersionDrop}
            onOpenPerson={(id) => {
              setPersonFromPicture(null);
              setReturnPersonId(null);
              setPersonId(id);
              setSection("people");
            }}
          />
        );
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
    <PreviewSizeProvider
      key={profile.id}
      profileId={profile.id}
      initial={{
        cards: profile.cardSize || 160,
        people: profile.peopleCardSize || 140,
        pictures: profile.pictureSize || 180,
      }}
    >
      <div className="layout">
        <nav className="sidebar">
          <div className="brand">{t("app-name")}</div>
          {SECTIONS.map((id) => (
            <button
              key={id}
              className={navClass(id, section)}
              onClick={() =>
                navigate(() => {
                  if (id === "people") {
                    showPeopleList();
                    return;
                  }
                  if (id === "events") setEventsNav((current) => current + 1);
                  if (id === "albums") setAlbumsNav((current) => current + 1);
                  setReturnPersonId(null);
                  setSection(id);
                })
              }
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
              onClick={() => navigate(() => void switchProfile())}
              disabled={busy}
              title={t("profile-switch")}
            >
              <Avatar name={profile.name} size={22} />
              <span>{profile.name}</span>
            </button>
          </header>

          <section
            className={
              section === "gallery" ||
              section === "map" ||
              section === "search" ||
              section === "tree" ||
              section === "events" ||
              section === "albums"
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
    </PreviewSizeProvider>
  );
}

function collectionTabOf(tab: string | undefined): CollectionTab {
  if (tab === "timeline" || tab === "map" || tab === "people") return tab;
  return "gallery";
}
