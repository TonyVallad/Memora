import { open } from "@tauri-apps/plugin-dialog";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

import {
  facesOnVersion,
  frameFor,
  orientedSize,
  referenceVersion,
  type AlignFrame,
} from "../alignment";
import { AlignmentPanel, type AlignPick } from "./AlignmentPanel";
import {
  api,
  asCommandError,
  PICTURE_EXTENSIONS,
  VERSION_KINDS,
  type CommandError,
  type FaceSettings,
  type FaceView,
  type FamilyTree,
  type Kinship,
  type PersonSummary,
  type PictureDetails,
  type PictureThumb,
  type VersionInfo,
  type VersionKind,
} from "../api";
import { formatPartialDate, formatTime } from "../dates";
import { kinshipLabel } from "../kinship";
import { useLanguage, useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { SizeSlider, faceReviewStyle, usePreviewSizes } from "../previewSize";
import { pictureUrl, thumbnailUrl } from "../thumbnails";
import { useAction } from "../useAction";
import { ConfirmDialog } from "./ConfirmDialog";
import { ErrorText } from "./ErrorText";
import { FaceActionRow } from "./FaceActionRow";
import { pictureAgeLabel, picturePersonLabel } from "../personLabel";
import { cropThumb, FaceCrop } from "./FaceCrop";
import { AddRelativeForm, FamilyBoard } from "./FamilyBoard";
import { usePeople } from "./NameField";
import { PersonPicker } from "./PersonPicker";
import { PersonName } from "./PersonName";
import { PersonPhoto } from "./Portrait";
import { PictureDetailsPanel } from "./PictureDetailsPanel";

interface Zoom {
  scale: number;
  x: number;
  y: number;
}

const FIT: Zoom = { scale: 1, x: 0, y: 0 };
const LOUPE_SIZE = 280;
const LOUPE_MAGNIFY = 3;
const FACE_FADE_FAR = 72;
const FACE_FADE_NEAR = 16;
const COMPARE_MODES = ["side", "slider", "fade", "toggle"] as const;
type CompareMode = (typeof COMPARE_MODES)[number];

interface Props {
  pictures: PictureThumb[];
  startIndex: number;
  thumbnailsDir: string;
  libraryPath: string;
  onClose: () => void;
  /** While the viewer is open, a dropped file is offered as a new version. */
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenPerson: (id: string) => void;
  /** Open the People panel when the viewer mounts (import Review). */
  openPeople?: boolean;
}

const PEOPLE_PANEL_WIDTH_MIN = 400;
const PEOPLE_PANEL_WIDTH_MAX = 720;
const PEOPLE_PANEL_WIDTH_DEFAULT = 520;

function versionCaption(
  version: { kind: string; notes: string | null },
  t: (id: string) => string,
): string {
  return version.notes?.trim() || t(`version-kind-${version.kind}`);
}

export function Viewer({
  pictures,
  startIndex,
  thumbnailsDir,
  libraryPath,
  onClose,
  registerVersionDrop,
  onOpenPerson,
  openPeople = false,
}: Props) {
  const t = useT();
  const language = useLanguage();
  const { libraryVersion, refresh, faces: faceJobs } = useImport();
  const [index, setIndex] = useState(startIndex);
  const [details, setDetails] = useState<PictureDetails | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const [mode, setMode] = useState<CompareMode>("side");
  const [linked, setLinked] = useState(true);
  const [magnifier, setMagnifier] = useState(false);
  const [shared, setShared] = useState<Zoom>(FIT);
  const [own, setOwn] = useState<Record<string, Zoom>>({});
  const [fraction, setFraction] = useState<{ x: number; y: number } | null>(null);
  const [slider, setSlider] = useState(50);
  const [fade, setFade] = useState(50);
  const [showLeft, setShowLeft] = useState(true);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(openPeople);
  const [peoplePanelWidth, setPeoplePanelWidth] = useState(PEOPLE_PANEL_WIDTH_DEFAULT);
  const [familyOpen, setFamilyOpen] = useState(false);
  const [relating, setRelating] = useState<string | null>(null);
  const [alignOpen, setAlignOpen] = useState(false);
  const [alignPick, setAlignPick] = useState<AlignPick | null>(null);
  const aligning = useRef<string | null>(null);
  const [showNames, setShowNames] = useState(true);
  const [showHud, setShowHud] = useState(true);
  const [hour24, setHour24] = useState(true);
  const [, setShowVerso] = useState(true);
  const profileIdRef = useRef<string | null>(null);
  const showHudRef = useRef(true);
  const showVersoRef = useRef(true);
  const [compareLeft, setCompareLeft] = useState<string | null>(null);
  const [compareRight, setCompareRight] = useState<string | null>(null);
  const [addSource, setAddSource] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<CommandError | null>(null);
  const [faces, setFaces] = useState<FaceView[]>([]);
  const [selectedFace, setSelectedFace] = useState<string | null>(null);
  const [tagFace, setTagFace] = useState<string | null>(null);
  const [highlightedPerson, setHighlightedPerson] = useState<string | null>(null);
  const [highlightedFace, setHighlightedFace] = useState<string | null>(null);
  const [drawFace, setDrawFace] = useState(false);
  const { run: runFace, busy: faceBusy, error: faceError } = useAction();
  const { run: runRotate, busy: rotateBusy } = useAction();
  const [prefer, setPrefer] = useState<{ pictureId: string; ids: string[] } | null>(null);
  const chooseFace = (id: string | null) => {
    setSelectedFace(id);
    if (id) setTagFace(id);
  };
  const { people, thumbnailsDir: peopleDir } = usePeople();
  const { run: runAlign, busy: alignBusy, error: alignError } = useAction();
  const picture = pictures[Math.min(index, Math.max(pictures.length - 1, 0))];
  const pictureId = picture?.id ?? "";
  const preferIds = tagFace && pictureId && prefer?.pictureId === pictureId ? prefer.ids : [];
  const [zoomPicture, setZoomPicture] = useState(pictureId);
  if (pictureId && zoomPicture !== pictureId) {
    setZoomPicture(pictureId);
    setDetails(null);
    setLoadError(null);
    setShared(FIT);
    setOwn({});
    setFraction(null);
    setAddSource(null);
    setFaces([]);
    setSelectedFace(null);
    setTagFace(null);
    setHighlightedPerson(null);
    setHighlightedFace(null);
    setDrawFace(false);
    setActiveId(null);
    setCompareLeft(null);
    setCompareRight(null);
    setAlignOpen(false);
    setAlignPick(null);
  }

  useEffect(() => {
    registerVersionDrop((path) => setAddSource(path));
    return () => registerVersionDrop(null);
  }, [registerVersionDrop]);

  useEffect(() => {
    let cancelled = false;
    void api.getStatus().then((status) => {
      if (cancelled) return;
      const id = status.activeProfileId;
      const profile = status.profiles.find((item) => item.id === id);
      profileIdRef.current = id;
      const hud = profile?.viewerShowHud ?? true;
      setHour24(profile?.clock24h ?? true);
      showHudRef.current = hud;
      setShowHud(hud);
      const verso = profile?.viewerShowVerso ?? true;
      showVersoRef.current = verso;
      setShowVerso(verso);
      const width = profile?.peoplePanelWidth ?? PEOPLE_PANEL_WIDTH_DEFAULT;
      setPeoplePanelWidth(
        Math.min(PEOPLE_PANEL_WIDTH_MAX, Math.max(PEOPLE_PANEL_WIDTH_MIN, width)),
      );
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const resizePeoplePanel = (next: number, commit: boolean) => {
    const width = Math.min(PEOPLE_PANEL_WIDTH_MAX, Math.max(PEOPLE_PANEL_WIDTH_MIN, next));
    setPeoplePanelWidth(width);
    if (!commit) return;
    const id = profileIdRef.current;
    if (!id) return;
    void api.setPeoplePanelWidth(id, width).catch((error: unknown) => {
      console.error("[people-panel]", error);
    });
  };

  useEffect(() => {
    if (!picture) return;
    let cancelled = false;
    api
      .getPictureDetails(picture.id)
      .then((loaded) => {
        if (cancelled) return;
        setLoadError(null);
        setDetails(loaded);
        const primary =
          loaded.versions.find((v) => v.isPrimary) ??
          loaded.versions.find((v) => v.kind === "original") ??
          loaded.versions[0];
        const original = loaded.versions.find((v) => v.kind === "original") ?? primary;
        const verso = loaded.versions.find((v) => v.kind === "verso");
        setActiveId((current) =>
          current && loaded.versions.some((v) => v.id === current)
            ? current
            : (primary?.id ?? null),
        );
        // Favorite on the left, verso on the right, even when the favorite is another version.
        const openVersoPair = showVersoRef.current && !!original && !!verso && !!primary;
        if (openVersoPair && original && verso && primary) {
          setComparing(true);
          setMode("side");
          setCompareLeft(primary.kind === "verso" ? original.id : primary.id);
          setCompareRight(verso.id);
        } else {
          setComparing(false);
          setCompareLeft(null);
          setCompareRight(null);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(asCommandError(error));
      });
    return () => {
      cancelled = true;
    };
  }, [picture, libraryVersion]);

  useEffect(() => {
    if (!pictureId) return;
    let cancelled = false;
    api
      .pictureFaces(pictureId)
      .then((loaded) => {
        if (!cancelled) setFaces(loaded);
      })
      .catch((error: unknown) => console.error("[faces]", error));
    return () => {
      cancelled = true;
    };
  }, [pictureId, libraryVersion, faceJobs.progress?.processed]);

  useEffect(() => {
    if (!tagFace || !pictureId) return;
    let cancelled = false;
    void api
      .preferredTagPeople(pictureId)
      .then((ids) => {
        if (!cancelled) setPrefer({ pictureId, ids });
      })
      .catch(() => {
        if (!cancelled) setPrefer({ pictureId, ids: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [tagFace, pictureId]);

  useEffect(() => {
    if (!details || details.versions.length < 2) return;
    const reference = referenceVersion(details.versions);
    if (!reference) return;
    const pending = details.versions
      .filter(
        (version) =>
          version.id !== reference.id &&
          version.kind !== "verso" &&
          version.alignScale <= 0 &&
          version.width &&
          version.height,
      )
      .map((version) => version.id)
      .join();
    if (!pending || aligning.current === pending) return;
    aligning.current = pending;
    void api
      .alignPicture(details.id, false)
      .then(() => refresh())
      .catch((error: unknown) => console.error("[align]", error));
  }, [details, refresh]);

  const versoIds = new Set(
    (details?.versions ?? [])
      .filter((version) => version.kind === "verso")
      .map((version) => version.id),
  );
  const zoomFor = (id: string): Zoom => (linked && !versoIds.has(id) ? shared : (own[id] ?? FIT));
  const setZoomFor = (id: string, zoom: Zoom) => {
    if (linked && !versoIds.has(id)) setShared(zoom);
    else setOwn((current) => ({ ...current, [id]: zoom }));
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (event.key === "Escape") {
        if (addSource) setAddSource(null);
        else onClose();
        return;
      }
      if (event.key === "ArrowRight") setIndex((i) => Math.min(pictures.length - 1, i + 1));
      if (event.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "f" || event.key === "F") setShowLeft((value) => !value);
      if (event.key === "n" || event.key === "N") setShowNames((value) => !value);
      if (event.key === "m" || event.key === "M") setMagnifier((value) => !value);
      if (event.key === "h" || event.key === "H") {
        const next = !showHudRef.current;
        showHudRef.current = next;
        setShowHud(next);
        const id = profileIdRef.current;
        if (id) void api.setViewerShowHud(id, next);
      }
      if (event.key === "0") {
        setShared(FIT);
        setOwn({});
      }
      const factor =
        event.key === "+" || event.key === "="
          ? 1.25
          : event.key === "-" || event.key === "_"
            ? 1 / 1.25
            : 0;
      const apply = (zoom: Zoom): Zoom => ({
        ...zoom,
        scale: clamp(zoom.scale * factor, 1, 20),
      });
      if (factor !== 0) {
        const activeVerso = details?.versions.some(
          (version) => version.id === activeId && version.kind === "verso",
        );
        if (linked && !activeVerso) setShared(apply);
        else if (activeId) {
          setOwn((current) => ({ ...current, [activeId]: apply(current[activeId] ?? FIT) }));
        }
      }
      if ((event.key === "c" || event.key === "C") && comparing) {
        setMode(
          (current) =>
            COMPARE_MODES[(COMPARE_MODES.indexOf(current) + 1) % COMPARE_MODES.length] ?? "side",
        );
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeId, addSource, comparing, details, linked, onClose, pictures.length]);

  if (!picture || !details) {
    return (
      <div className="viewer">
        <div className="viewer-top">
          <button
            type="button"
            className="icon-button"
            aria-label={t("viewer-back")}
            onClick={onClose}
          >
            <BackIcon />
          </button>
          <button
            type="button"
            className="icon-button viewer-close"
            aria-label={t("details-close")}
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>
        {loadError ? <ErrorText error={loadError} /> : <p className="muted">{t("loading")}</p>}
      </div>
    );
  }

  const versions = orderedVersions(details.versions);
  const primary = versions.find((v) => v.isPrimary) ?? versions[0];
  const active = versions.find((v) => v.id === activeId) ?? primary;
  const original = versions.find((v) => v.kind === "original") ?? versions[0];
  const leftVersion = versions.find((v) => v.id === compareLeft) ?? original;
  const rightVersion =
    versions.find((v) => v.id === compareRight && v.id !== leftVersion?.id) ??
    versions.find((v) => v.id !== leftVersion?.id) ??
    leftVersion;
  const canCompare = versions.length > 1;
  const canAlign = versions.some(
    (version) => version.kind !== "original" && version.kind !== "verso",
  );
  const showCompare =
    comparing && !alignOpen && canCompare && leftVersion != null && rightVersion != null;
  const dateText = showHud
    ? formatPartialDate(details.date, language, t) +
      (details.date && details.time ? ` · ${formatTime(details.time, hour24)}` : "")
    : null;
  const reference = referenceVersion(versions);

  const openAlign = () => {
    setAlignOpen((open) => {
      if (open) {
        setAlignPick(null);
        return false;
      }
      setDetailsOpen(false);
      setPeopleOpen(false);
      setFamilyOpen(false);
      setComparing(false);
      setAlignPick(null);
      if (reference) setActiveId(reference.id);
      return true;
    });
  };

  const chooseAlignPoint = (pick: AlignPick) => {
    setAlignPick(pick);
    setActiveId(pick.versionId);
    setComparing(false);
  };

  const saveAlignPoint = (x: number, y: number) => {
    if (!alignPick) return;
    const pick = alignPick;
    void runAlign(async () => {
      try {
        await api.setAlignmentPoint(pick.versionId, pick.index, x, y);
        setAlignPick(null);
      } finally {
        refresh();
      }
    });
  };

  const src = (version: VersionInfo | undefined) =>
    version ? pictureUrl(libraryPath, version.path, String(version.fileSize)) : "";

  const rotateActive = (direction: "clockwise" | "counterClockwise") => {
    if (!active) return;
    void runRotate(async () => {
      await api.rotateVersion(active.id, direction);
      refresh();
    });
  };

  return (
    <div className="viewer" role="dialog" aria-label={t("viewer-title")}>
      <div className="viewer-top">
        <div className="viewer-leading">
          <button
            type="button"
            className="icon-button"
            aria-label={t("viewer-back")}
            onClick={onClose}
          >
            <BackIcon />
          </button>
          <span className="muted">
            {index + 1} / {pictures.length}
          </span>
        </div>
        <div className="row viewer-tools">
          <button
            type="button"
            className="icon-button"
            aria-label={t("viewer-previous")}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            disabled={index === 0}
          >
            <ChevronLeftIcon />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t("viewer-next")}
            onClick={() => setIndex((i) => Math.min(pictures.length - 1, i + 1))}
            disabled={index >= pictures.length - 1}
          >
            <ChevronRightIcon />
          </button>
          {canCompare && (
            <button
              type="button"
              className={comparing ? "primary" : ""}
              onClick={() => {
                setAlignOpen(false);
                setAlignPick(null);
                setComparing((value) => !value);
                if (!comparing && original) {
                  const other =
                    active && active.id !== original.id
                      ? active
                      : versions.find((version) => version.id !== original.id);
                  setCompareLeft(original.id);
                  if (other) setCompareRight(other.id);
                }
              }}
            >
              {t("viewer-compare")}
            </button>
          )}
          {showCompare &&
            COMPARE_MODES.map((item) => (
              <button
                key={item}
                type="button"
                className={item === mode ? "primary" : ""}
                onClick={() => setMode(item)}
              >
                {t(`viewer-mode-${item}`)}
              </button>
            ))}
          {showCompare && leftVersion?.kind !== "verso" && rightVersion?.kind !== "verso" && (
            <button
              type="button"
              className={linked ? "primary" : ""}
              onClick={() => setLinked((value) => !value)}
            >
              {t(linked ? "viewer-zoom-linked" : "viewer-zoom-independent")}
            </button>
          )}
          {canAlign && (
            <button
              type="button"
              disabled={alignBusy}
              onClick={() =>
                void runAlign(async () => {
                  await api.alignPicture(picture.id, true);
                  refresh();
                })
              }
            >
              {t("viewer-align")}
            </button>
          )}
          {canAlign && (
            <button type="button" className={alignOpen ? "primary" : ""} onClick={openAlign}>
              {t("viewer-align-adjust")}
            </button>
          )}
          <button
            type="button"
            className={magnifier ? "icon-button primary" : "icon-button"}
            aria-label={t("viewer-magnifier")}
            onClick={() => setMagnifier((value) => !value)}
          >
            <MagnifierIcon />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t("viewer-rotate-ccw")}
            title={t("viewer-rotate-ccw")}
            disabled={!active || rotateBusy}
            onClick={() => rotateActive("counterClockwise")}
          >
            <RotateCcwIcon />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t("viewer-rotate-cw")}
            title={t("viewer-rotate-cw")}
            disabled={!active || rotateBusy}
            onClick={() => rotateActive("clockwise")}
          >
            <RotateCwIcon />
          </button>
          <button
            type="button"
            className={showNames ? "icon-button primary" : "icon-button"}
            aria-label={t("viewer-names")}
            onClick={() => setShowNames((value) => !value)}
          >
            <NamesIcon />
          </button>
          <button
            type="button"
            onClick={() => void chooseFile().then((path) => path && setAddSource(path))}
          >
            {t("version-add")}
          </button>
          <button
            type="button"
            className={drawFace ? "primary" : ""}
            disabled={active?.kind === "verso"}
            onClick={() => setDrawFace((value) => !value)}
          >
            {t("people-add-face")}
          </button>
          <button
            type="button"
            className={familyOpen ? "primary" : ""}
            onClick={() => {
              setFamilyOpen((value) => !value);
              setDetailsOpen(false);
              setPeopleOpen(false);
              setAlignOpen(false);
              setAlignPick(null);
            }}
          >
            {t("viewer-who")}
          </button>
          <button
            type="button"
            className={peopleOpen ? "icon-button primary" : "icon-button"}
            aria-label={t("viewer-people")}
            onClick={() => {
              setPeopleOpen((value) => {
                if (value) {
                  setHighlightedPerson(null);
                  setHighlightedFace(null);
                }
                return !value;
              });
              setDetailsOpen(false);
              setAlignOpen(false);
              setAlignPick(null);
            }}
          >
            <PersonIcon />
          </button>
          <button
            type="button"
            className={detailsOpen ? "primary" : ""}
            onClick={() => {
              setDetailsOpen((value) => !value);
              setPeopleOpen(false);
              setAlignOpen(false);
              setAlignPick(null);
            }}
          >
            {t("viewer-details")}
          </button>
        </div>
        <button
          type="button"
          className="icon-button viewer-close"
          aria-label={t("details-close")}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </div>

      <div className="viewer-body">
        <div className="viewer-stage">
          {alignOpen && alignError && (
            <div className="align-bar">
              <ErrorText error={alignError} />
            </div>
          )}
          {!showCompare && active && (
            <ZoomPane
              src={src(active)}
              zoom={zoomFor(active.id)}
              onZoom={(zoom) => setZoomFor(active.id, zoom)}
              magnifier={magnifier && !alignPick}
              fraction={fraction}
              onFraction={setFraction}
              faces={alignOpen ? [] : facesOnVersion(faces, versions, active)}
              selectedFace={selectedFace}
              onSelectFace={chooseFace}
              highlightedPerson={highlightedPerson}
              highlightedFace={highlightedFace}
              showAllFaces={peopleOpen}
              showNames={showNames}
              caption={canCompare ? versionCaption(active, t) : null}
              resolution={showHud ? resolutionText(active) : null}
              date={dateText}
              draw={drawFace && !alignOpen}
              marks={alignOpen ? versionPoints(active) : []}
              pickPoint={alignOpen && alignPick?.versionId === active.id}
              onPickPoint={saveAlignPoint}
              onBox={(box) =>
                void runFace(async () => {
                  await api.addManualFace(active.id, box.x, box.y, box.width, box.height);
                  setDrawFace(false);
                  refresh();
                })
              }
            />
          )}
          {showCompare && mode === "side" && leftVersion && rightVersion && (
            <div className="viewer-side">
              {(
                [
                  [leftVersion, setCompareLeft],
                  [rightVersion, setCompareRight],
                ] as const
              ).map(([version, choose], side) => (
                <div className="compare-column" key={side === 0 ? "left" : "right"}>
                  <ZoomPane
                    src={src(version)}
                    zoom={zoomFor(version.id)}
                    onZoom={(zoom) => setZoomFor(version.id, zoom)}
                    magnifier={magnifier}
                    fraction={fraction}
                    onFraction={setFraction}
                    faces={facesOnVersion(faces, versions, version)}
                    selectedFace={selectedFace}
                    onSelectFace={chooseFace}
                    highlightedPerson={highlightedPerson}
                    highlightedFace={highlightedFace}
                    showAllFaces={peopleOpen}
                    showNames={showNames}
                    caption={versionCaption(version, t)}
                    resolution={showHud ? resolutionText(version) : null}
                    date={dateText}
                  />
                  <VersionStrip
                    versions={versions}
                    pictureId={details.id}
                    thumbnailsDir={thumbnailsDir}
                    activeId={version.id}
                    onSelect={choose}
                    onChanged={refresh}
                  />
                </div>
              ))}
            </div>
          )}
          {showCompare && mode !== "side" && leftVersion && rightVersion && (
            <div className="compare-stack">
              <OverlayCompare
                mode={mode}
                left={src(leftVersion)}
                right={src(rightVersion)}
                leftCaption={versionCaption(leftVersion, t)}
                rightCaption={versionCaption(rightVersion, t)}
                leftResolution={showHud ? resolutionText(leftVersion) : null}
                rightResolution={showHud ? resolutionText(rightVersion) : null}
                date={dateText}
                zoom={zoomFor(leftVersion.id)}
                onZoom={(zoom) => setZoomFor(leftVersion.id, zoom)}
                rightZoom={zoomFor(rightVersion.id)}
                onRightZoom={(zoom) => setZoomFor(rightVersion.id, zoom)}
                slider={slider}
                onSlider={setSlider}
                fade={fade}
                onFade={setFade}
                showLeft={showLeft}
                magnifier={magnifier}
                fraction={fraction}
                onFraction={setFraction}
                leftFaces={facesOnVersion(faces, versions, leftVersion)}
                rightFaces={facesOnVersion(faces, versions, rightVersion)}
                leftFrame={reference ? frameFor(leftVersion, reference) : null}
                rightFrame={reference ? frameFor(rightVersion, reference) : null}
                showNames={showNames}
                selectedFace={selectedFace}
                onSelectFace={chooseFace}
                highlightedPerson={highlightedPerson}
                highlightedFace={highlightedFace}
                showAllFaces={peopleOpen}
              />
              <div className="compare-strips">
                <VersionStrip
                  versions={versions}
                  pictureId={details.id}
                  thumbnailsDir={thumbnailsDir}
                  activeId={leftVersion.id}
                  onSelect={setCompareLeft}
                  onChanged={refresh}
                />
                <VersionStrip
                  versions={versions}
                  pictureId={details.id}
                  thumbnailsDir={thumbnailsDir}
                  activeId={rightVersion.id}
                  onSelect={setCompareRight}
                  onChanged={refresh}
                />
              </div>
            </div>
          )}
          {!showCompare && canCompare && (
            <VersionStrip
              versions={versions}
              pictureId={details.id}
              thumbnailsDir={thumbnailsDir}
              activeId={active?.id ?? ""}
              onSelect={(id) => {
                setActiveId(id);
                setAlignPick(null);
              }}
              onChanged={refresh}
            />
          )}
        </div>
        {detailsOpen && (
          <PictureDetailsPanel
            pictureId={picture.id}
            thumbnailsDir={thumbnailsDir}
            onClose={() => setDetailsOpen(false)}
          />
        )}
        {peopleOpen && (
          <PicturePeoplePanel
            pictureId={picture.id}
            faces={faces}
            thumbnailsDir={thumbnailsDir}
            width={peoplePanelWidth}
            onResize={resizePeoplePanel}
            onClose={() => {
              setPeopleOpen(false);
              setHighlightedPerson(null);
              setHighlightedFace(null);
            }}
            onChanged={refresh}
            onOpenPerson={onOpenPerson}
            onHighlightPerson={setHighlightedPerson}
            onHighlightFace={setHighlightedFace}
          />
        )}
        {alignOpen && (
          <AlignmentPanel
            versions={versions}
            current={active ?? null}
            thumbnailsDir={thumbnailsDir}
            pick={alignPick}
            caption={(version) => versionCaption(version, t)}
            onPick={chooseAlignPoint}
            onClose={() => {
              setAlignOpen(false);
              setAlignPick(null);
            }}
          />
        )}
        {familyOpen && (
          <PictureFamily
            pictureId={picture.id}
            thumbnailsDir={thumbnailsDir}
            onClose={() => setFamilyOpen(false)}
            onOpenPerson={(id) => {
              onOpenPerson(id);
              onClose();
            }}
          />
        )}
      </div>

      {addSource && (
        <AddVersionForm
          pictureId={picture.id}
          source={addSource}
          onClose={() => setAddSource(null)}
          onAdded={() => {
            setAddSource(null);
            refresh();
          }}
        />
      )}
      {tagFace && (
        <PersonPicker
          people={people}
          thumbnailsDir={peopleDir || thumbnailsDir}
          preferIds={preferIds}
          onClose={() => setTagFace(null)}
          onPick={(id) =>
            void runFace(async () => {
              await api.confirmFace(tagFace, id);
              setTagFace(null);
              refresh();
              void faceJobs.matchAfterTag(picture.id);
            })
          }
        />
      )}
      <FaceBar
        face={faces.find((face) => face.id === selectedFace) ?? null}
        busy={faceBusy}
        error={faceError}
        onOpenPerson={(id) => {
          onOpenPerson(id);
          onClose();
        }}
        onChanged={refresh}
        onRelate={setRelating}
      />
      {relating && <RelateBox personId={relating} onClose={() => setRelating(null)} />}
      <p className="viewer-hint muted">
        {alignPick
          ? t("viewer-align-pick")
          : drawFace
            ? t("people-add-face-hint")
            : t("viewer-keys")}
      </p>
    </div>
  );
}

function orderedVersions(versions: VersionInfo[]): VersionInfo[] {
  return [
    ...versions.filter((version) => version.kind === "original"),
    ...versions.filter((version) => version.kind !== "original"),
  ];
}

function resolutionText(version: VersionInfo | undefined): string | null {
  if (!version) return null;
  const size = orientedSize(version);
  if (!size) return null;
  return `${size.w} × ${size.h}`;
}

function versionPoints(version: VersionInfo): { x: number; y: number }[] {
  return [version.alignPoint1, version.alignPoint2].filter(
    (point): point is { x: number; y: number } => point != null,
  );
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="viewer-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

function BackIcon() {
  return (
    <Icon>
      <line x1="19" y1="12" x2="5" y2="12" />
      <polyline points="12 19 5 12 12 5" />
    </Icon>
  );
}

function ChevronLeftIcon() {
  return (
    <Icon>
      <polyline points="15 18 9 12 15 6" />
    </Icon>
  );
}

function ChevronRightIcon() {
  return (
    <Icon>
      <polyline points="9 18 15 12 9 6" />
    </Icon>
  );
}

function GearIcon() {
  return (
    <Icon>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.2v1.8M12 19v1.8M3.2 12H5M19 12h1.8M5.6 5.6l1.3 1.3M17.1 17.1l1.3 1.3M18.4 5.6l-1.3 1.3M6.9 17.1l-1.3 1.3" />
    </Icon>
  );
}

function CloseIcon() {
  return (
    <Icon>
      <line x1="6" y1="6" x2="18" y2="18" />
      <line x1="18" y1="6" x2="6" y2="18" />
    </Icon>
  );
}

function MagnifierIcon() {
  return (
    <Icon>
      <circle cx="11" cy="11" r="6.5" />
      <line x1="16" y1="16" x2="20.5" y2="20.5" />
    </Icon>
  );
}

function PersonIcon() {
  return (
    <Icon>
      <circle cx="12" cy="8" r="3.2" />
      <path d="M5.5 19.2v-1.1a4.5 4.5 0 0 1 4.5-4.5h4a4.5 4.5 0 0 1 4.5 4.5v1.1" />
    </Icon>
  );
}

function NamesIcon() {
  return (
    <Icon>
      <path d="M20 13V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h7" />
      <path d="M8 9h8M8 13h4" />
      <path d="M16 17.5l1.2 1.2L20 16" />
    </Icon>
  );
}

function RotateCwIcon() {
  return (
    <Icon>
      <path d="M20 8V4h-4" />
      <path d="M20 4a9 9 0 1 0 2.2 8.5" />
    </Icon>
  );
}

function RotateCcwIcon() {
  return (
    <Icon>
      <path d="M4 8V4h4" />
      <path d="M4 4a9 9 0 1 1-2.2 8.5" />
    </Icon>
  );
}

function TrashIcon() {
  return (
    <Icon>
      <polyline points="4 7 20 7" />
      <path d="M9 7V5h6v2" />
      <path d="M7 7l1 13h8l1-13" />
      <line x1="10" y1="11" x2="10" y2="16" />
      <line x1="14" y1="11" x2="14" y2="16" />
    </Icon>
  );
}

function StarIcon({ filled = false }: { filled?: boolean }) {
  return (
    <svg className="viewer-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 3.6l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16l-4.8 2.5.9-5.4L4.2 9.3l5.4-.8L12 3.6z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

async function chooseFile(): Promise<string | null> {
  const selected = await open({
    multiple: false,
    filters: [{ name: "pictures", extensions: [...PICTURE_EXTENSIONS] }],
  });
  return typeof selected === "string" ? selected : null;
}

function ZoomPane({
  src,
  zoom,
  onZoom,
  magnifier,
  fraction,
  onFraction,
  faces = [],
  selectedFace = null,
  onSelectFace,
  highlightedPerson = null,
  highlightedFace = null,
  showAllFaces = false,
  showNames = true,
  caption = null,
  resolution = null,
  date = null,
  draw = false,
  onBox,
  onFitted,
  frame = null,
  freezeZoom = false,
  marks = [],
  pickPoint = false,
  onPickPoint,
}: {
  src: string;
  zoom: Zoom;
  onZoom: (zoom: Zoom) => void;
  magnifier: boolean;
  fraction: { x: number; y: number } | null;
  onFraction: (fraction: { x: number; y: number } | null) => void;
  faces?: FaceView[];
  selectedFace?: string | null;
  onSelectFace?: (id: string | null) => void;
  highlightedPerson?: string | null;
  highlightedFace?: string | null;
  showAllFaces?: boolean;
  showNames?: boolean;
  caption?: string | null;
  resolution?: string | null;
  date?: string | null;
  draw?: boolean;
  onBox?: (box: { x: number; y: number; width: number; height: number }) => void;
  /** Reports the fitted picture size so a loupe outside this pane can match it. */
  onFitted?: (fitted: { w: number; h: number }) => void;
  /** Draws this version inside the original's frame so versions overlap. */
  frame?: AlignFrame | null;
  /** Wheel does not zoom. */
  freezeZoom?: boolean;
  /** Alignment points drawn on this version. */
  marks?: { x: number; y: number }[];
  /** A click on the picture sets the alignment point being placed. */
  pickPoint?: boolean;
  onPickPoint?: (x: number, y: number) => void;
}) {
  const pane = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState({ w: 1, h: 1 });
  const [paneSize, setPaneSize] = useState({ w: 1, h: 1 });
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const drawStart = useRef<{ x: number; y: number } | null>(null);
  const pickStart = useRef<{ x: number; y: number } | null>(null);
  const pickDragged = useRef(false);
  const zoomRef = useRef(zoom);
  const onZoomRef = useRef(onZoom);
  const freezeRef = useRef(freezeZoom);
  const pickRef = useRef(pickPoint);
  const onPickRef = useRef(onPickPoint);
  useEffect(() => {
    zoomRef.current = zoom;
    onZoomRef.current = onZoom;
    freezeRef.current = freezeZoom;
    pickRef.current = pickPoint;
    onPickRef.current = onPickPoint;
  }, [freezeZoom, onPickPoint, onZoom, pickPoint, zoom]);

  useEffect(() => {
    const element = pane.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setPaneSize({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = pane.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (freezeRef.current) return;
      const current = zoomRef.current;
      const next = clamp(current.scale * (event.deltaY < 0 ? 1.15 : 1 / 1.15), 1, 20);
      const rect = element.getBoundingClientRect();
      const cx = event.clientX - rect.left - rect.width / 2;
      const cy = event.clientY - rect.top - rect.height / 2;
      const ratio = next / current.scale;
      onZoomRef.current({
        scale: next,
        x: event.clientX - rect.left - rect.width / 2 - (cx - current.x) * ratio,
        y: event.clientY - rect.top - rect.height / 2 - (cy - current.y) * ratio,
      });
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);

  const pictureRect = (paneW: number, paneH: number) => {
    if (frame && frame.canvasW > 0 && frame.canvasH > 0 && frame.imageW > 0 && frame.imageH > 0) {
      const canvas = fittedRect(paneW, paneH, frame.canvasW, frame.canvasH);
      return {
        x: canvas.x + (frame.imageX / frame.canvasW) * canvas.w,
        y: canvas.y + (frame.imageY / frame.canvasH) * canvas.h,
        w: (frame.imageW / frame.canvasW) * canvas.w,
        h: (frame.imageH / frame.canvasH) * canvas.h,
      };
    }
    return fittedRect(paneW, paneH, natural.w, natural.h);
  };

  const imageFraction = (event: {
    clientX: number;
    clientY: number;
    currentTarget: HTMLDivElement;
  }) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const localX = event.clientX - rect.left;
    const localY = event.clientY - rect.top;
    const fitted = pictureRect(rect.width, rect.height);
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const px = (localX - zoom.x - centerX) / zoom.scale + centerX;
    const py = (localY - zoom.y - centerY) / zoom.scale + centerY;
    return { x: (px - fitted.x) / fitted.w, y: (py - fitted.y) / fitted.h, fitted };
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (selectedFace) onSelectFace?.(null);
    if (draw && onBox) {
      const point = imageFraction(event);
      if (point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1) {
        drawStart.current = { x: point.x, y: point.y };
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      return;
    }
    const startX = event.clientX;
    const startY = event.clientY;
    const origin = zoomRef.current;
    let moved = false;
    if (pickRef.current) {
      pickStart.current = { x: startX, y: startY };
      pickDragged.current = false;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    const move = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 10) {
        moved = true;
        pickDragged.current = true;
      }
      if (!moved) return;
      onZoom({ ...origin, x: origin.x + ev.clientX - startX, y: origin.y + ev.clientY - startY });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const finishPick = (event: {
    clientX: number;
    clientY: number;
    currentTarget: HTMLDivElement;
  }) => {
    const start = pickStart.current;
    pickStart.current = null;
    if (!pickRef.current || !onPickRef.current || pickDragged.current) return;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) return;
    const point = imageFraction(event);
    if (point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1) {
      onPickRef.current(point.x, point.y);
    }
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    finishPick(event);
    const start = drawStart.current;
    drawStart.current = null;
    if (!start || !onBox) return;
    const point = imageFraction(event);
    const x = Math.min(start.x, point.x);
    const y = Math.min(start.y, point.y);
    const width = Math.abs(point.x - start.x);
    const height = Math.abs(point.y - start.y);
    if (width > 0.02 && height > 0.02) onBox({ x, y, width, height });
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const localX = event.clientX - rect.left;
    const localY = event.clientY - rect.top;
    const fitted = pictureRect(rect.width, rect.height);
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const px = (localX - zoom.x - centerX) / zoom.scale + centerX;
    const py = (localY - zoom.y - centerY) / zoom.scale + centerY;
    const x = (px - fitted.x) / fitted.w;
    const y = (py - fitted.y) / fitted.h;
    onFraction(x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null);
    setPointer({ x: localX, y: localY });
  };

  const fitted = pictureRect(paneSize.w, paneSize.h);
  const framed = frame != null && frame.imageW > 0 && frame.imageH > 0;
  const fittedW = fitted.w;
  const fittedH = fitted.h;
  useEffect(() => {
    onFitted?.({ w: fittedW, h: fittedH });
  }, [fittedH, fittedW, onFitted]);

  return (
    <div
      className={pickPoint ? "zoom-pane picking" : "zoom-pane"}
      ref={pane}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onClick={(event) => finishPick(event)}
      onPointerLeave={() => {
        onFraction(null);
        setPointer(null);
      }}
    >
      <div
        className="zoom-stage"
        style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` }}
      >
        <img
          src={src}
          alt=""
          draggable={false}
          onLoad={(event) =>
            setNatural({
              w: event.currentTarget.naturalWidth || 1,
              h: event.currentTarget.naturalHeight || 1,
            })
          }
          className={framed ? undefined : "fit-contain"}
          style={
            framed
              ? {
                  left: fitted.x,
                  top: fitted.y,
                  width: fitted.w,
                  height: fitted.h,
                  objectFit: "fill",
                }
              : undefined
          }
        />
        {marks.map((mark, index) => (
          <span
            key={index}
            className="align-mark"
            style={{
              left: fitted.x + mark.x * fitted.w,
              top: fitted.y + mark.y * fitted.h,
            }}
          />
        ))}
        <FaceLayer
          faces={faces}
          selectedFace={selectedFace ?? null}
          highlightedPerson={highlightedPerson}
          highlightedFace={highlightedFace}
          showAllFaces={showAllFaces}
          pane={paneSize}
          fitted={fitted}
          zoom={zoom}
          pointer={pointer}
          showNames={showNames}
          onSelectFace={onSelectFace}
        />
      </div>
      {(caption || resolution) && (
        <div
          className="picture-hud-left"
          style={{
            left: fitted.x + 8,
            bottom: Math.max(paneSize.h - fitted.y - fitted.h + 8, 8),
          }}
        >
          {caption && <span className="version-caption">{caption}</span>}
          {resolution && <span className="version-resolution">{resolution}</span>}
        </div>
      )}
      {date && (
        <span
          className="picture-hud-date"
          style={{
            right: Math.max(paneSize.w - fitted.x - fitted.w + 8, 8),
            bottom: Math.max(paneSize.h - fitted.y - fitted.h + 8, 8),
          }}
        >
          {date}
        </span>
      )}
      {magnifier && fraction && <Loupe src={src} fraction={fraction} fitted={fitted} zoom={zoom} />}
    </div>
  );
}

function FaceLayer({
  faces,
  selectedFace,
  highlightedPerson,
  highlightedFace,
  showAllFaces,
  pane,
  fitted,
  zoom,
  pointer,
  showNames,
  onSelectFace,
}: {
  faces: FaceView[];
  selectedFace: string | null;
  highlightedPerson: string | null;
  highlightedFace: string | null;
  showAllFaces: boolean;
  pane: { w: number; h: number };
  fitted: { x: number; y: number; w: number; h: number };
  zoom: Zoom;
  pointer: { x: number; y: number } | null;
  showNames: boolean;
  onSelectFace?: (id: string | null) => void;
}) {
  const t = useT();
  if (faces.length === 0 || pane.w < 2 || fitted.w < 2) return null;
  const originX = pane.w / 2;
  const originY = pane.h / 2;
  const mapX = (x: number) => originX + (x - originX) * zoom.scale + zoom.x;
  const mapY = (y: number) => originY + (y - originY) * zoom.scale + zoom.y;
  return (
    <div className="face-layer">
      {faces.map((face) => {
        const left = fitted.x + face.x * fitted.w;
        const top = fitted.y + face.y * fitted.h;
        const width = Math.max(face.width * fitted.w, 12);
        const height = Math.max(face.height * fitted.h, 12);
        const selected = face.id === selectedFace;
        const highlighted =
          face.id === highlightedFace ||
          (highlightedPerson !== null &&
            face.status === "confirmed" &&
            face.personId === highlightedPerson);
        const near = pointer
          ? distanceToRect(
              pointer.x,
              pointer.y,
              mapX(left),
              mapY(top),
              mapX(left + width),
              mapY(top + height),
            )
          : FACE_FADE_FAR;
        const opacity = selected || highlighted || showAllFaces ? 1 : faceOpacity(near);
        const label = picturePersonLabel(face);
        const age = pictureAgeLabel(face.pictureAge, t);
        const showLabel = showNames && label && !(selected && face.status !== "confirmed");
        return (
          <div key={face.id}>
            <button
              type="button"
              className={
                selected
                  ? "face-box selected"
                  : highlighted
                    ? "face-box highlighted"
                    : `face-box ${face.status}`
              }
              style={{ left, top, width, height, opacity }}
              title={
                face.status === "suggested" && label
                  ? `${label} ?`
                  : [label, age].filter(Boolean).join(", ") || undefined
              }
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => onSelectFace?.(face.id)}
            />
            {showLabel && (
              <span
                className={face.status === "suggested" ? "face-label suggested" : "face-label"}
                style={{ left: left + width / 2, top: top + height, transform: "translateX(-50%)" }}
              >
                <span>
                  {label}
                  {face.status === "suggested" && " ?"}
                </span>
                {age && <span className="face-label-age">{age}</span>}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function faceOpacity(distance: number): number {
  if (distance >= FACE_FADE_FAR) return 0;
  if (distance <= FACE_FADE_NEAR) return 1;
  return (FACE_FADE_FAR - distance) / (FACE_FADE_FAR - FACE_FADE_NEAR);
}

function distanceToRect(
  x: number,
  y: number,
  left: number,
  top: number,
  right: number,
  bottom: number,
): number {
  const dx = Math.max(left - x, 0, x - right);
  const dy = Math.max(top - y, 0, y - bottom);
  return Math.hypot(dx, dy);
}

function KinshipLine({ kinship }: { kinship: Kinship | null }) {
  const t = useT();
  if (!kinship || kinship.kind === "self") return null;
  return <span className="muted tree-kin">{kinshipLabel(t, kinship)}</span>;
}

function PictureFamily({
  pictureId,
  thumbnailsDir,
  onClose,
  onOpenPerson,
}: {
  pictureId: string;
  thumbnailsDir: string;
  onClose: () => void;
  onOpenPerson: (id: string) => void;
}) {
  const t = useT();
  const { people } = usePeople();
  const [tree, setTree] = useState<FamilyTree | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void api.pictureFamily(pictureId).then((value) => {
      if (!cancelled) setTree(value);
    });
    return () => {
      cancelled = true;
    };
  }, [pictureId, revision]);
  return (
    <aside className="side-panel tree-overlay">
      <div className="side-panel-header">
        <h3>{t("viewer-who")}</h3>
        <button
          type="button"
          className="icon-button"
          aria-label={t("details-close")}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </div>
      {!tree || tree.people.length === 0 ? (
        <p className="muted">{t("viewer-who-empty")}</p>
      ) : (
        <FamilyBoard
          tree={tree}
          thumbnailsDir={thumbnailsDir}
          profileId=""
          meId={null}
          people={people}
          onOpenPerson={onOpenPerson}
          onChanged={() => setRevision((current) => current + 1)}
        />
      )}
    </aside>
  );
}

function RelateBox({ personId, onClose }: { personId: string; onClose: () => void }) {
  const { people, thumbnailsDir } = usePeople();
  const [role, setRole] = useState<"parent" | "partner" | "child" | "sibling">("parent");
  return (
    <AddRelativeForm
      key={role}
      focusId={personId}
      role={role}
      people={people}
      links={[]}
      thumbnailsDir={thumbnailsDir}
      onClose={onClose}
      onSaved={onClose}
      onRoleChange={setRole}
    />
  );
}

function PicturePeoplePanel({
  pictureId,
  faces,
  thumbnailsDir,
  width,
  onResize,
  onClose,
  onChanged,
  onOpenPerson,
  onHighlightPerson,
  onHighlightFace,
}: {
  pictureId: string;
  faces: FaceView[];
  thumbnailsDir: string;
  width: number;
  onResize: (width: number, commit: boolean) => void;
  onClose: () => void;
  onChanged: () => void;
  onOpenPerson: (id: string) => void;
  onHighlightPerson: (id: string | null) => void;
  onHighlightFace: (id: string | null) => void;
}) {
  const t = useT();
  const { people } = usePeople();
  const { run, busy, error } = useAction();
  const [settings, setSettings] = useState<FaceSettings | null>(null);
  const [detect, setDetect] = useState("0.8");
  const [detectOpen, setDetectOpen] = useState(false);
  const [labels, setLabels] = useState<Record<string, Kinship | null>>({});

  useEffect(() => {
    void run(async () => {
      const value = await api.getFaceSettings();
      setSettings(value);
      setDetect(String(value.detectMinScore));
      const family = await api.pictureFamily(pictureId);
      const next: Record<string, Kinship | null> = {};
      for (const person of family.people) next[person.id] = person.kinship;
      setLabels(next);
    });
  }, [run, pictureId, faces]);

  const seen = new Set<string>();
  const tagged = faces.flatMap((face) => {
    if (face.status !== "confirmed" || !face.personId || seen.has(face.personId)) return [];
    seen.add(face.personId);
    const person = people.find((item) => item.id === face.personId);
    return [{ face, person }];
  });
  const untagged = faces.filter((face) => face.status !== "confirmed");
  const { faces: faceSize } = usePreviewSizes();

  return (
    <aside className="side-panel people-panel" style={{ width, ...faceReviewStyle(faceSize) }}>
      <button
        type="button"
        className="people-panel-resize"
        aria-label={t("viewer-people-resize")}
        onPointerDown={(event) => {
          event.preventDefault();
          const startX = event.clientX;
          const startWidth = width;
          const target = event.currentTarget;
          target.setPointerCapture(event.pointerId);
          const onMove = (move: PointerEvent) => {
            onResize(startWidth + (startX - move.clientX), false);
          };
          const onUp = (up: PointerEvent) => {
            target.releasePointerCapture(up.pointerId);
            onResize(startWidth + (startX - up.clientX), true);
            target.removeEventListener("pointermove", onMove);
            target.removeEventListener("pointerup", onUp);
            target.removeEventListener("pointercancel", onUp);
          };
          target.addEventListener("pointermove", onMove);
          target.addEventListener("pointerup", onUp);
          target.addEventListener("pointercancel", onUp);
        }}
      />
      <div className="side-panel-header">
        <h3>{t("viewer-people")}</h3>
        <SizeSlider kind="faces" />
        <button
          type="button"
          className="icon-button"
          aria-label={t("details-close")}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </div>
      <div className="people-scan">
        <button
          type="button"
          disabled={busy || settings === null}
          onClick={() => {
            if (!settings) return;
            void run(async () => {
              await api.setFaceSettings({ ...settings, detectMinScore: Number(detect) });
              await api.rescanPictureFaces(pictureId);
              onChanged();
            });
          }}
        >
          {t("viewer-people-rescan")}
        </button>
        <button
          type="button"
          className={detectOpen ? "icon-button primary" : "icon-button"}
          aria-label={t("viewer-people-detect")}
          aria-pressed={detectOpen}
          onClick={() => setDetectOpen((open) => !open)}
        >
          <GearIcon />
        </button>
      </div>
      {detectOpen && (
        <label className="field">
          <span>{t("viewer-people-detect")}</span>
          <input
            type="number"
            min={0.3}
            max={0.95}
            step={0.05}
            value={detect}
            onChange={(event) => setDetect(event.target.value)}
          />
          <span className="muted">{t("viewer-people-detect-hint")}</span>
        </label>
      )}
      {tagged.length === 0 && untagged.length === 0 && (
        <p className="muted">{t("viewer-people-empty")}</p>
      )}
      {tagged.length > 0 && (
        <div className="people-tagged">
          {tagged.map(({ face, person }) => {
            const crop = person?.avatar ?? face;
            const open = () => person && onOpenPerson(person.id);
            return (
              <div
                key={face.personId}
                className="people-tagged-card"
                onMouseEnter={() => {
                  onHighlightPerson(face.personId);
                  onHighlightFace(face.id);
                }}
                onMouseLeave={() => {
                  onHighlightPerson(null);
                  onHighlightFace(null);
                }}
              >
                <span className="people-tagged-photo">
                  <button type="button" onClick={open}>
                    <FaceCrop {...cropThumb(crop)} thumbnailsDir={thumbnailsDir} alt="" />
                  </button>
                  <button
                    type="button"
                    className="icon-bin people-tagged-bin"
                    aria-label={t("people-clear")}
                    title={t("people-clear")}
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await api.clearFace(face.id);
                        onChanged();
                      })
                    }
                  >
                    <TrashIcon />
                  </button>
                </span>
                <button type="button" onClick={open}>
                  <PersonName person={person ?? { displayName: face.personName ?? "" }} />
                </button>
                <KinshipLine kinship={face.personId ? (labels[face.personId] ?? null) : null} />
              </div>
            );
          })}
        </div>
      )}
      {untagged.length > 0 && (
        <section className="untagged-section">
          <h4>{t("viewer-people-untagged")}</h4>
          <UntaggedFaces
            faces={untagged}
            people={people}
            thumbnailsDir={thumbnailsDir}
            onOpen={onOpenPerson}
            onChanged={onChanged}
            onHighlightFace={onHighlightFace}
            preview={false}
          />
        </section>
      )}
      {error && <ErrorText error={error} />}
    </aside>
  );
}

export function UntaggedFaces({
  faces,
  people,
  thumbnailsDir,
  onOpen,
  onChanged,
  onHighlightFace,
  preview = true,
  margin = 1.6,
}: {
  faces: FaceView[];
  people: PersonSummary[];
  thumbnailsDir: string;
  onOpen: (id: string) => void;
  onChanged: () => void;
  onHighlightFace?: (id: string | null) => void;
  preview?: boolean;
  margin?: number;
}) {
  const { thumbnailsDir: peopleDir } = usePeople();
  const { faces: faceSize } = usePreviewSizes();
  if (faces.length === 0) return null;
  return (
    <div className="review-list" style={faceReviewStyle(faceSize)}>
      {faces.map((face) => (
        <FaceActionRow
          key={face.id}
          face={face}
          people={people}
          faceDir={thumbnailsDir}
          peopleDir={peopleDir || thumbnailsDir}
          margin={margin}
          preview={preview}
          onOpen={onOpen}
          onChanged={onChanged}
          onHighlightFace={onHighlightFace}
        />
      ))}
    </div>
  );
}

function SuggestionFace({
  people,
  personId,
  thumbnailsDir,
}: {
  people: PersonSummary[];
  personId: string;
  thumbnailsDir: string;
}) {
  const person = people.find((item) => item.id === personId);
  return <PersonPhoto person={person} thumbnailsDir={thumbnailsDir} />;
}

function FaceBar({
  face,
  error,
  onOpenPerson,
  onChanged,
  onRelate,
}: {
  face: FaceView | null;
  busy: boolean;
  error: CommandError | null;
  onOpenPerson: (id: string) => void;
  onChanged: () => void;
  onRelate: (id: string) => void;
}) {
  const t = useT();
  const { faces: faceJobs } = useImport();
  const { run, busy } = useAction();
  const { people, thumbnailsDir } = usePeople();
  const faceId = face?.id ?? "";
  const [namedFor, setNamedFor] = useState(faceId);
  if (namedFor !== faceId) setNamedFor(faceId);
  if (error) return <ErrorText error={error} />;
  if (!face) return null;
  const act =
    (work: () => Promise<unknown>, matched = false) =>
    () =>
      void run(async () => {
        await work();
        onChanged();
        if (matched) void faceJobs.matchAfterTag(face.pictureId);
      });
  return (
    <div className="viewer-toolbar">
      <span className={face.status === "suggested" ? "suggested-name" : undefined}>
        {face.personName ?? t("people-unknown")}
        {face.status === "suggested" && face.personName ? " ?" : ""}
      </span>
      {face.status !== "confirmed" &&
        face.candidates.map((candidate) => (
          <button
            key={candidate.personId}
            className="suggest-chip"
            disabled={busy}
            onClick={act(() => api.confirmFace(face.id, candidate.personId), true)}
          >
            <SuggestionFace
              people={people}
              personId={candidate.personId}
              thumbnailsDir={thumbnailsDir}
            />
            <span className="suggested-name">
              <PersonName
                person={
                  people.find((person) => person.id === candidate.personId) ?? {
                    displayName: candidate.name,
                  }
                }
              />{" "}
              ?
            </span>
          </button>
        ))}
      {face.status === "suggested" && (
        <button disabled={busy} onClick={act(() => api.rejectFace(face.id))}>
          {t("people-reject")}
        </button>
      )}
      {face.status === "confirmed" && face.personId && (
        <>
          <button disabled={busy} onClick={act(() => api.clearFace(face.id))}>
            {t("people-clear")}
          </button>
          <button onClick={() => onOpenPerson(face.personId!)}>{t("people-open")}</button>
          <button
            type="button"
            onClick={() => {
              const personId = face.personId;
              if (personId) onRelate(personId);
            }}
          >
            {t("viewer-relate")}
          </button>
        </>
      )}
      <button disabled={busy} onClick={act(() => api.removeFace(face.id))}>
        {t("people-remove")}
      </button>
    </div>
  );
}

function Loupe({
  src,
  fraction,
  fitted,
  zoom,
}: {
  src: string;
  fraction: { x: number; y: number };
  fitted: { w: number; h: number };
  zoom: Zoom;
}) {
  const width = Math.max(fitted.w * zoom.scale * LOUPE_MAGNIFY, 1);
  const height = Math.max(fitted.h * zoom.scale * LOUPE_MAGNIFY, 1);
  return (
    <div className="loupe">
      <img
        src={src}
        alt=""
        style={{
          width,
          height,
          left: LOUPE_SIZE / 2 - fraction.x * width,
          top: LOUPE_SIZE / 2 - fraction.y * height,
        }}
      />
    </div>
  );
}

function fittedRect(paneW: number, paneH: number, imgW: number, imgH: number) {
  const scale = Math.min(paneW / imgW, paneH / imgH);
  const w = imgW * scale;
  const h = imgH * scale;
  return { x: (paneW - w) / 2, y: (paneH - h) / 2, w, h };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function SplitLine({
  value,
  label,
  onChange,
}: {
  value: number;
  label: string;
  onChange: (value: number) => void;
}) {
  const line = useRef<HTMLDivElement>(null);
  const place = (clientX: number) => {
    const bounds = line.current?.parentElement?.getBoundingClientRect();
    if (!bounds || bounds.width <= 0) return;
    onChange(clamp(((clientX - bounds.left) / bounds.width) * 100, 0, 100));
  };
  return (
    <div
      ref={line}
      className="compare-split"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value)}
      style={{ left: `${value}%` }}
      onPointerDown={(event) => {
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        place(event.clientX);
      }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        place(event.clientX);
      }}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 10 : 1;
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        event.stopPropagation();
        onChange(clamp(value + (event.key === "ArrowRight" ? step : -step), 0, 100));
      }}
    />
  );
}

function OverlayCompare({
  mode,
  left,
  right,
  leftCaption,
  rightCaption,
  leftResolution,
  rightResolution,
  date = null,
  zoom,
  onZoom,
  rightZoom,
  onRightZoom,
  slider,
  onSlider,
  fade,
  onFade,
  showLeft,
  magnifier,
  fraction,
  onFraction,
  leftFaces,
  rightFaces,
  leftFrame,
  rightFrame,
  showNames,
  selectedFace,
  onSelectFace,
  highlightedPerson,
  highlightedFace,
  showAllFaces,
}: {
  mode: Exclude<CompareMode, "side">;
  left: string;
  right: string;
  leftCaption: string;
  rightCaption: string;
  leftResolution: string | null;
  rightResolution: string | null;
  date?: string | null;
  zoom: Zoom;
  onZoom: (zoom: Zoom) => void;
  rightZoom: Zoom;
  onRightZoom: (zoom: Zoom) => void;
  slider: number;
  onSlider: (value: number) => void;
  fade: number;
  onFade: (value: number) => void;
  showLeft: boolean;
  magnifier: boolean;
  fraction: { x: number; y: number } | null;
  onFraction: (fraction: { x: number; y: number } | null) => void;
  leftFaces: FaceView[];
  rightFaces: FaceView[];
  leftFrame: AlignFrame | null;
  rightFrame: AlignFrame | null;
  showNames: boolean;
  selectedFace: string | null;
  onSelectFace: (id: string | null) => void;
  highlightedPerson: string | null;
  highlightedFace: string | null;
  showAllFaces: boolean;
}) {
  const t = useT();
  const [fitted, setFitted] = useState({ w: 1, h: 1 });
  const rememberFitted = useCallback((next: { w: number; h: number }) => {
    setFitted((current) => (current.w === next.w && current.h === next.h ? current : next));
  }, []);
  const aligned = (faces: FaceView[], versionFrame: AlignFrame | null) => ({
    faces,
    frame: versionFrame,
    showNames,
    selectedFace,
    onSelectFace,
    highlightedPerson,
    highlightedFace,
    showAllFaces,
  });
  if (mode === "toggle") {
    return (
      <ZoomPane
        src={showLeft ? left : right}
        zoom={showLeft ? zoom : rightZoom}
        onZoom={showLeft ? onZoom : onRightZoom}
        magnifier={magnifier}
        fraction={fraction}
        onFraction={onFraction}
        caption={showLeft ? leftCaption : rightCaption}
        resolution={showLeft ? leftResolution : rightResolution}
        date={date}
        {...aligned(showLeft ? leftFaces : rightFaces, showLeft ? leftFrame : rightFrame)}
      />
    );
  }
  return (
    <div className="overlay-compare">
      <ZoomPane
        src={right}
        zoom={rightZoom}
        onZoom={onRightZoom}
        magnifier={false}
        fraction={fraction}
        onFraction={onFraction}
        caption={rightCaption}
        resolution={rightResolution}
        date={date}
        {...aligned(rightFaces, rightFrame)}
      />
      <div
        className="overlay-top"
        style={
          mode === "slider"
            ? { clipPath: `inset(0 ${100 - slider}% 0 0)` }
            : { opacity: fade / 100 }
        }
      >
        <ZoomPane
          src={left}
          zoom={zoom}
          onZoom={onZoom}
          magnifier={false}
          fraction={fraction}
          onFraction={onFraction}
          caption={leftCaption}
          resolution={leftResolution}
          onFitted={rememberFitted}
          {...aligned(leftFaces, leftFrame)}
        />
      </div>
      {magnifier && fraction && (
        <Loupe src={left} fraction={fraction} fitted={fitted} zoom={zoom} />
      )}
      {mode === "slider" && (
        <SplitLine value={slider} label={t("viewer-mode-slider")} onChange={onSlider} />
      )}
      {mode === "fade" && (
        <input
          className="slider"
          type="range"
          min={0}
          max={100}
          value={fade}
          aria-label={t("viewer-mode-fade")}
          onChange={(event) => onFade(Number(event.target.value))}
        />
      )}
    </div>
  );
}

function VersionStrip({
  versions,
  pictureId,
  thumbnailsDir,
  activeId,
  onSelect,
  onChanged,
}: {
  versions: VersionInfo[];
  pictureId: string;
  thumbnailsDir: string;
  activeId: string;
  onSelect: (id: string) => void;
  onChanged: () => void;
}) {
  const t = useT();
  const { run, error, busy } = useAction();
  const [pending, setPending] = useState<VersionInfo | null>(null);

  const makePrimary = (version: VersionInfo) =>
    run(async () => {
      await api.setPrimaryVersion(version.id);
      onChanged();
    });

  const remove = (version: VersionInfo) =>
    run(async () => {
      await api.removeVersion(version.id);
      setPending(null);
      onChanged();
    });

  return (
    <>
      <div className="version-strip">
        {versions.map((version) => (
          <div
            key={version.id}
            className={version.id === activeId ? "version-item active" : "version-item"}
          >
            <div className="version-preview">
              <button type="button" className="version-thumb" onClick={() => onSelect(version.id)}>
                <VersionThumb
                  version={version}
                  pictureId={pictureId}
                  thumbnailsDir={thumbnailsDir}
                />
              </button>
              {version.isPrimary ? (
                <span
                  className="version-mark"
                  title={t("version-primary")}
                  aria-label={t("version-primary")}
                >
                  <StarIcon filled />
                </span>
              ) : version.kind !== "verso" ? (
                <button
                  type="button"
                  className="version-mark version-mark-set"
                  aria-label={t("version-make-primary")}
                  title={t("version-make-primary")}
                  disabled={busy}
                  onClick={() => void makePrimary(version)}
                >
                  <StarIcon />
                </button>
              ) : null}
              {version.kind !== "original" && (
                <button
                  type="button"
                  className="version-trash"
                  aria-label={t("version-remove")}
                  title={t("version-remove")}
                  disabled={busy}
                  onClick={() => setPending(version)}
                >
                  <TrashIcon />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      <ErrorText error={error} />
      {pending && (
        <ConfirmDialog
          title={t("version-remove")}
          confirmLabel={t("version-remove-yes")}
          busy={busy}
          onCancel={() => setPending(null)}
          onConfirm={() => void remove(pending)}
          body={<p>{t("version-remove-body", { kind: t(`version-kind-${pending.kind}`) })}</p>}
        />
      )}
    </>
  );
}

function VersionThumb({
  version,
  pictureId,
  thumbnailsDir,
}: {
  version: VersionInfo;
  pictureId: string;
  thumbnailsDir: string;
}) {
  const cacheKey = String(version.fileSize);
  const fallbackKey = `${version.id}:${version.fileSize}`;
  const [fallbackFor, setFallbackFor] = useState<string | null>(null);
  const fallback = fallbackFor === fallbackKey;
  const src =
    fallback && version.isPrimary
      ? thumbnailUrl(thumbnailsDir, pictureId, cacheKey)
      : thumbnailUrl(thumbnailsDir, version.id, cacheKey);
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      onError={() => {
        if (version.isPrimary) setFallbackFor(fallbackKey);
      }}
    />
  );
}

function AddVersionForm({
  pictureId,
  source,
  onClose,
  onAdded,
}: {
  pictureId: string;
  source: string;
  onClose: () => void;
  onAdded: () => void;
}) {
  const t = useT();
  const [kind, setKind] = useState<VersionKind>("colorized");
  const [tool, setTool] = useState("");
  const [notes, setNotes] = useState("");
  const [makePrimary, setMakePrimary] = useState(true);
  const { run, error, busy } = useAction();

  const save = () =>
    run(async () => {
      await api.addVersion(
        pictureId,
        source,
        kind,
        tool.trim() || null,
        notes.trim() || null,
        kind === "verso" ? false : makePrimary,
      );
      onAdded();
    });

  return (
    <form
      className="add-version"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <h3>{t("version-add-title")}</h3>
      <p className="muted">
        <code>{source}</code>
      </p>
      <label className="field">
        <span>{t("version-add-kind")}</span>
        <select
          value={kind}
          onChange={(event) => setKind(event.target.value as VersionKind)}
          disabled={busy}
        >
          {VERSION_KINDS.map((item) => (
            <option key={item} value={item}>
              {t(`version-kind-${item}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>{t("version-add-tool")}</span>
        <input value={tool} onChange={(event) => setTool(event.target.value)} disabled={busy} />
      </label>
      <label className="field">
        <span>{t("version-add-notes")}</span>
        <input value={notes} onChange={(event) => setNotes(event.target.value)} disabled={busy} />
      </label>
      {kind !== "verso" && (
        <label className="bulk-toggle">
          <input
            type="checkbox"
            checked={makePrimary}
            onChange={(event) => setMakePrimary(event.target.checked)}
            disabled={busy}
          />
          {t("version-add-primary")}
        </label>
      )}
      <ErrorText error={error} />
      <div className="row">
        <button type="submit" className="primary" disabled={busy}>
          {t("version-add-save")}
        </button>
        <button type="button" onClick={onClose} disabled={busy}>
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}
