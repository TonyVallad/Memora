import { getCurrentWebview } from "@tauri-apps/api/webview";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

import {
  api,
  type CollectionTab,
  type MapStyle,
  type PersonSummary,
  type ProfileTab,
  type UserProfile,
  type ViewMode,
} from "../api";
import { useT } from "../i18n";
import { ImportProvider, useImport } from "../import/ImportProvider";
import { PreviewSizeProvider } from "../previewSize";
import { useAction } from "../useAction";
import { ActivityBar } from "./ActivityBar";
import { dismissPreviews } from "./FaceCrop";
import { AlbumsSection } from "./AlbumsSection";
import { GallerySection } from "./GallerySection";
import { MapView } from "./MapSection";
import { HomeSection } from "./HomeSection";
import { EventsSection } from "./EventsSection";
import { ImportSection } from "./ImportSection";
import { NavIcon } from "./NavIcon";
import { PeopleSection } from "./PeopleSection";
import { PersonName } from "./PersonName";
import { PersonPicker } from "./PersonPicker";
import { ProfileAvatar } from "./ProfileAvatar";
import {
  addChip,
  chipFromSuggestion,
  chipKey,
  SearchBox,
  SearchSection,
  type SearchChip,
} from "./SearchSection";
import { SettingsSection } from "./SettingsSection";
import { StatisticsSection } from "./StatisticsSection";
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
  "statistics",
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
  meByProfile: Record<string, PersonSummary>;
  thumbnailsDir: string | null;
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

function Shell({ profile, profiles, meByProfile, thumbnailsDir, libraryPath, onChanged }: Props) {
  const meFromStatus = meByProfile[profile.id] ?? null;
  const t = useT();
  const [section, setSection] = useState<Section>("home");
  const [personId, setPersonId] = useState<string | null>(null);
  const [personFromPicture, setPersonFromPicture] = useState<string | null>(null);
  const [reopenPictureId, setReopenPictureId] = useState<string | null>(null);
  const [peopleNav, setPeopleNav] = useState(0);
  const [eventsNav, setEventsNav] = useState(0);
  const [albumsNav, setAlbumsNav] = useState(0);
  const [albumFocus, setAlbumFocus] = useState<string | null>(null);
  const [treeFocus, setTreeFocus] = useState<string | null>(null);
  const [liveMe, setLiveMe] = useState<PersonSummary | null | undefined>(undefined);
  const [pickingMe, setPickingMe] = useState(false);
  const [mePeople, setMePeople] = useState<PersonSummary[]>([]);
  const [meThumbs, setMeThumbs] = useState(thumbnailsDir ?? "");
  const [seenProfile, setSeenProfile] = useState(profile.id);
  if (seenProfile !== profile.id) {
    setSeenProfile(profile.id);
    setLiveMe(undefined);
    setPickingMe(false);
  }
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
  const offTimelineTab = collectionTabOf(profile.offTimelineTab);
  const { progress, libraryVersion, reviewPending } = useImport();
  const importPending = progress !== null || reviewPending;
  const meKey = meFromStatus?.id ?? "";
  useEffect(() => {
    let cancelled = false;
    void api.getMeSummary(profile.id).then((person) => {
      if (!cancelled) setLiveMe(person);
    });
    return () => {
      cancelled = true;
    };
  }, [profile.id, libraryVersion, meKey]);
  const mePerson = liveMe !== undefined ? liveMe : meFromStatus;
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
  const showImport = useCallback(() => navigate(() => setSection("import")), [navigate]);
  const versionDropRef = useRef<((path: string) => void) | null>(null);
  const registerVersionDrop = useCallback((handler: ((path: string) => void) | null) => {
    versionDropRef.current = handler;
  }, []);
  const dragging = useDropImport(showImport, versionDropRef);

  const showPeopleList = () => {
    setPersonId(null);
    setPersonFromPicture(null);
    setPeopleNav((current) => current + 1);
    setSection("people");
  };
  const openMeProfile = () => {
    if (!mePerson) return;
    navigate(() => {
      setPersonFromPicture(null);
      setPersonId(mePerson.id);
      setSection("people");
    });
  };
  const openSetMe = () => {
    void api.listPeople().then((listed) => {
      setMePeople(listed.items);
      setMeThumbs(listed.thumbnailsDir);
      setPickingMe(true);
    });
  };

  const saveMe = (id: string) =>
    void run(async () => {
      await api.setMe(profile.id, id);
      setPickingMe(false);
      setLiveMe(undefined);
      await onChanged();
    });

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
              setPersonId(id);
              setSection("people");
            }}
            collectionTab={openTab}
          />
        );
      case "albums":
        return (
          <AlbumsSection
            key={`${albumsNav}:${albumFocus ?? ""}`}
            focusAlbumId={albumFocus}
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
            offTimelineTab={offTimelineTab}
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
            onReopenHandled={() => setReopenPictureId(null)}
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
            profileTreeMode={profile.profileTreeMode ?? "hourglass"}
            siblingOrder={profile.siblingOrder ?? "oldest"}
            showKinship={profile.treeShowKinship ?? false}
            profileTab={profileTabOf(profile.profileTab)}
            registerLeaveGuard={registerLeaveGuard}
            onOpenAlbum={(albumId) =>
              navigate(() => {
                setAlbumFocus(albumId);
                setSection("albums");
              })
            }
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
      case "statistics":
        return (
          <StatisticsSection
            libraryPath={libraryPath}
            hour24={profile.clock24h ?? true}
            registerVersionDrop={registerVersionDrop}
            onOpenPerson={(id) => {
              setPersonFromPicture(null);
              setPersonId(id);
              setSection("people");
            }}
            onOpenAlbum={(albumId) => {
              setAlbumFocus(albumId);
              setSection("albums");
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
            defaultDepth={profile.familyTreeDepth ?? 3}
            defaultShowPartners={profile.treeShowPartners ?? true}
            defaultPartnerOfCenter={profile.treeShowPartnerFamily ?? false}
            siblingOrder={profile.siblingOrder ?? "oldest"}
            showKinship={profile.treeShowKinship ?? false}
            onOpenPerson={(id) => {
              setPersonFromPicture(null);
              setPersonId(id);
              setSection("people");
            }}
          />
        );
      case "import":
        return (
          <ImportSection
            profileId={profile.id}
            libraryPath={libraryPath}
            registerVersionDrop={registerVersionDrop}
            onOpenPerson={(id) => {
              setPersonFromPicture(null);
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
            meByProfile={meByProfile}
            thumbnailsDir={thumbnailsDir}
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
        faces: profile.faceReviewSize || 72,
      }}
    >
      <div
        className="layout"
        style={{ "--picture-gap": `${profile.pictureGap ?? 3}px` } as CSSProperties}
      >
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
                  if (id === "albums") {
                    setAlbumFocus(null);
                    setAlbumsNav((current) => current + 1);
                  }
                  setSection(id);
                })
              }
            >
              <NavIcon id={id} />
              <span>
                {t(id === "import" && importPending ? "nav-import-continue" : `nav-${id}`)}
              </span>
            </button>
          ))}
          <div className="sidebar-end">
            {progress && (
              <button className="nav-item import-indicator" onClick={showImport}>
                <NavIcon id="import" />
                <span>
                  {t("import-running-indicator", {
                    processed: progress.processed,
                    total: progress.total,
                  })}
                </span>
              </button>
            )}
            {mePerson ? (
              <button type="button" className="sidebar-me" onClick={openMeProfile}>
                <ProfileAvatar
                  name={profile.name}
                  personId={mePerson.id}
                  avatar={mePerson.avatar}
                  thumbnailsDir={thumbnailsDir ?? ""}
                  size={40}
                />
                <span className="sidebar-me-text">
                  <span className="sidebar-me-name">
                    <PersonName person={mePerson} />
                  </span>
                  <span className="muted">
                    {t("picture-count", { count: mePerson.pictureCount })}
                  </span>
                </span>
              </button>
            ) : (
              <button type="button" className="sidebar-me sidebar-me-cue" onClick={openSetMe}>
                <ProfileAvatar name={profile.name} size={40} />
                <span className="sidebar-me-text">
                  <span className="sidebar-me-name">{t("sidebar-me-set")}</span>
                  <span className="muted">{t("sidebar-me-set-hint")}</span>
                </span>
              </button>
            )}
          </div>
          {pickingMe && (
            <PersonPicker
              people={mePeople}
              thumbnailsDir={meThumbs || thumbnailsDir || ""}
              label={t("sidebar-me-set")}
              onClose={() => setPickingMe(false)}
              onPick={saveMe}
            />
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
              <ProfileAvatar
                name={profile.name}
                personId={mePerson?.id ?? ""}
                avatar={mePerson?.avatar ?? null}
                thumbnailsDir={thumbnailsDir ?? ""}
                size={22}
              />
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

function profileTabOf(tab: string | undefined): ProfileTab {
  if (
    tab === "map" ||
    tab === "timeline" ||
    tab === "information" ||
    tab === "tree" ||
    tab === "people"
  ) {
    return tab;
  }
  return "gallery";
}
