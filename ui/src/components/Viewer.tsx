import { open } from "@tauri-apps/plugin-dialog";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

import {
  facesOnVersion,
  frameFor,
  orientedSize,
  placementOf,
  referenceVersion,
  resetPlacement,
  type AlignmentDraft,
  type AlignFrame,
} from "../alignment";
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
import { kinshipLabel } from "../kinship";
import { useT } from "../i18n";
import { findNamedPerson, joinedName } from "../personLabel";
import { useImport } from "../import/ImportProvider";
import { pictureUrl, thumbnailUrl } from "../thumbnails";
import { useAction } from "../useAction";
import { ConfirmDialog } from "./ConfirmDialog";
import { ErrorText } from "./ErrorText";
import { FaceActionRow } from "./FaceActionRow";
import { FaceCrop } from "./FaceCrop";
import { AddRelativeForm, FamilyBoard } from "./FamilyBoard";
import { NameField, usePeople } from "./NameField";
import { PersonName } from "./PersonName";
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
}

export function Viewer({
  pictures,
  startIndex,
  thumbnailsDir,
  libraryPath,
  onClose,
  registerVersionDrop,
  onOpenPerson,
}: Props) {
  const t = useT();
  const { libraryVersion, refresh } = useImport();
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
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [familyOpen, setFamilyOpen] = useState(false);
  const [relating, setRelating] = useState<string | null>(null);
  const [draft, setDraft] = useState<AlignmentDraft | null>(null);
  const aligning = useRef<string | null>(null);
  const [showNames, setShowNames] = useState(true);
  const [compareLeft, setCompareLeft] = useState<string | null>(null);
  const [compareRight, setCompareRight] = useState<string | null>(null);
  const [addSource, setAddSource] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<CommandError | null>(null);
  const [faces, setFaces] = useState<FaceView[]>([]);
  const [selectedFace, setSelectedFace] = useState<string | null>(null);
  const [highlightedPerson, setHighlightedPerson] = useState<string | null>(null);
  const [drawFace, setDrawFace] = useState(false);
  const { run: runFace, busy: faceBusy, error: faceError } = useAction();
  const { run: runAlign, busy: alignBusy, error: alignError } = useAction();
  const picture = pictures[Math.min(index, Math.max(pictures.length - 1, 0))];
  const pictureId = picture?.id ?? "";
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
    setHighlightedPerson(null);
    setDrawFace(false);
    setCompareLeft(null);
    setCompareRight(null);
    setDraft(null);
  }

  useEffect(() => {
    registerVersionDrop((path) => setAddSource(path));
    return () => registerVersionDrop(null);
  }, [registerVersionDrop]);

  useEffect(() => {
    if (!picture) return;
    let cancelled = false;
    api
      .getPictureDetails(picture.id)
      .then((loaded) => {
        if (cancelled) return;
        setLoadError(null);
        setDetails(loaded);
        setActiveId((current) =>
          loaded.versions.some((v) => v.id === current)
            ? current
            : ((loaded.versions.find((v) => v.isPrimary) ?? loaded.versions[0])?.id ?? null),
        );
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
  }, [pictureId, libraryVersion]);

  useEffect(() => {
    if (!details || details.versions.length < 2) return;
    const reference = referenceVersion(details.versions);
    if (!reference) return;
    const pending = details.versions
      .filter(
        (version) =>
          version.id !== reference.id && version.alignScale <= 0 && version.width && version.height,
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

  const zoomFor = (id: string): Zoom => (linked ? shared : (own[id] ?? FIT));
  const setZoomFor = (id: string, zoom: Zoom) => {
    if (linked) setShared(zoom);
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
        if (linked) setShared(apply);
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
  }, [activeId, addSource, comparing, linked, onClose, pictures.length]);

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
  const showCompare = comparing && canCompare && leftVersion != null && rightVersion != null;
  const reference = referenceVersion(versions);
  const moving =
    rightVersion && reference && rightVersion.id !== reference.id
      ? rightVersion
      : leftVersion && reference && leftVersion.id !== reference.id
        ? leftVersion
        : null;

  const beginAdjust = () => {
    if (!moving || !reference) return;
    const place = placementOf(moving, reference) ?? resetPlacement(moving, reference);
    setDraft({ versionId: moving.id, ...place });
    setComparing(true);
    setMode("slider");
  };

  const saveAdjust = () => {
    if (!draft) return;
    void runAlign(async () => {
      await api.setVersionAlignment(draft.versionId, draft.x, draft.y, draft.scale);
      setDraft(null);
      refresh();
    });
  };

  const src = (version: VersionInfo | undefined) =>
    version ? pictureUrl(libraryPath, version.path) : "";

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
          {showCompare && (
            <button
              type="button"
              className={linked ? "primary" : ""}
              onClick={() => setLinked((value) => !value)}
            >
              {t(linked ? "viewer-zoom-linked" : "viewer-zoom-independent")}
            </button>
          )}
          {canCompare && (
            <button
              type="button"
              disabled={alignBusy}
              onClick={() =>
                void runAlign(async () => {
                  await api.alignPicture(picture.id, true);
                  setDraft(null);
                  refresh();
                })
              }
            >
              {t("viewer-align")}
            </button>
          )}
          {canCompare && (
            <button
              type="button"
              className={draft ? "primary" : ""}
              onClick={() => (draft ? setDraft(null) : beginAdjust())}
            >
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
            }}
          >
            {t("viewer-who")}
          </button>
          <button
            type="button"
            className={peopleOpen ? "icon-button primary" : "icon-button"}
            aria-label={t("viewer-people")}
            onClick={() => {
              setPeopleOpen((value) => !value);
              setDetailsOpen(false);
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
          {draft && (
            <div className="align-bar">
              <span>{t("viewer-align-hint")}</span>
              <button type="button" className="primary" disabled={alignBusy} onClick={saveAdjust}>
                {t("viewer-align-save")}
              </button>
              <button
                type="button"
                disabled={alignBusy || !moving || !reference}
                onClick={() => {
                  if (!moving || !reference) return;
                  setDraft({ versionId: moving.id, ...resetPlacement(moving, reference) });
                }}
              >
                {t("viewer-align-reset")}
              </button>
              <button type="button" disabled={alignBusy} onClick={() => setDraft(null)}>
                {t("cancel")}
              </button>
              {alignError && <ErrorText error={alignError} />}
            </div>
          )}
          {!showCompare && active && (
            <ZoomPane
              src={src(active)}
              zoom={zoomFor(active.id)}
              onZoom={(zoom) => setZoomFor(active.id, zoom)}
              magnifier={magnifier}
              fraction={fraction}
              onFraction={setFraction}
              faces={facesOnVersion(faces, versions, active)}
              selectedFace={selectedFace}
              onSelectFace={setSelectedFace}
              highlightedPerson={highlightedPerson}
              showNames={showNames}
              caption={canCompare ? t(`version-kind-${active.kind}`) : null}
              resolution={detailsOpen ? resolutionText(active) : null}
              tag={<FaceTagForm faceId={selectedFace} onChanged={refresh} />}
              draw={drawFace}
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
                    onSelectFace={setSelectedFace}
                    highlightedPerson={highlightedPerson}
                    showNames={showNames}
                    caption={t(`version-kind-${version.kind}`)}
                    resolution={detailsOpen ? resolutionText(version) : null}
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
                leftCaption={t(`version-kind-${leftVersion.kind}`)}
                rightCaption={t(`version-kind-${rightVersion.kind}`)}
                leftResolution={detailsOpen ? resolutionText(leftVersion) : null}
                rightResolution={detailsOpen ? resolutionText(rightVersion) : null}
                zoom={zoomFor(leftVersion.id)}
                onZoom={(zoom) => setZoomFor(leftVersion.id, zoom)}
                slider={slider}
                onSlider={setSlider}
                fade={fade}
                onFade={setFade}
                showLeft={showLeft}
                magnifier={magnifier}
                fraction={fraction}
                onFraction={setFraction}
                leftId={leftVersion.id}
                rightId={rightVersion.id}
                leftFaces={facesOnVersion(faces, versions, leftVersion)}
                rightFaces={facesOnVersion(faces, versions, rightVersion)}
                leftFrame={reference ? frameFor(leftVersion, reference, draft) : null}
                rightFrame={reference ? frameFor(rightVersion, reference, draft) : null}
                showNames={showNames}
                selectedFace={selectedFace}
                onSelectFace={setSelectedFace}
                highlightedPerson={highlightedPerson}
                adjustId={draft?.versionId ?? null}
                onAdjustMove={(dx, dy) =>
                  setDraft((current) =>
                    current ? { ...current, x: current.x + dx, y: current.y + dy } : current,
                  )
                }
                onAdjustScale={(factor) =>
                  setDraft((current) => {
                    const version = versions.find((item) => item.id === current?.versionId) ?? null;
                    return scaleDraft(current, version, factor);
                  })
                }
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
              onSelect={setActiveId}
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
            onClose={() => setPeopleOpen(false)}
            onChanged={refresh}
            onOpenPerson={onOpenPerson}
            onHighlightPerson={setHighlightedPerson}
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
      <p className="viewer-hint muted">{drawFace ? t("people-add-face-hint") : t("viewer-keys")}</p>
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

function scaleDraft(
  current: AlignmentDraft | null,
  version: VersionInfo | null,
  factor: number,
): AlignmentDraft | null {
  if (!current || !version) return current;
  const size = orientedSize(version);
  if (!size) return current;
  const scale = clamp(current.scale * factor, 0.02, 40);
  const centerX = current.x + (size.w * current.scale) / 2;
  const centerY = current.y + (size.h * current.scale) / 2;
  return {
    ...current,
    scale,
    x: centerX - (size.w * scale) / 2,
    y: centerY - (size.h * scale) / 2,
  };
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
  showNames = true,
  caption = null,
  resolution = null,
  draw = false,
  onBox,
  tag = null,
  onFitted,
  frame = null,
  adjust = null,
  freezeZoom = false,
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
  showNames?: boolean;
  caption?: string | null;
  resolution?: string | null;
  draw?: boolean;
  onBox?: (box: { x: number; y: number; width: number; height: number }) => void;
  /** Name fields shown under the selected face that still needs a name. */
  tag?: ReactNode;
  /** Reports the fitted picture size so a loupe outside this pane can match it. */
  onFitted?: (fitted: { w: number; h: number }) => void;
  /** Draws this version inside the original's frame so versions overlap. */
  frame?: AlignFrame | null;
  /** Drag moves the version; scroll changes its scale. */
  adjust?: { onMove: (dx: number, dy: number) => void; onScale: (factor: number) => void } | null;
  /** Wheel does not zoom, used on the version that is not being dragged. */
  freezeZoom?: boolean;
}) {
  const pane = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState({ w: 1, h: 1 });
  const [paneSize, setPaneSize] = useState({ w: 1, h: 1 });
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const drawStart = useRef<{ x: number; y: number } | null>(null);
  const zoomRef = useRef(zoom);
  const onZoomRef = useRef(onZoom);
  const adjustRef = useRef(adjust);
  const freezeRef = useRef(freezeZoom);
  const frameRef = useRef(frame);
  useEffect(() => {
    zoomRef.current = zoom;
    onZoomRef.current = onZoom;
    adjustRef.current = adjust;
    freezeRef.current = freezeZoom;
    frameRef.current = frame;
  }, [adjust, frame, freezeZoom, onZoom, zoom]);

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
      const aligning = adjustRef.current;
      if (aligning) {
        aligning.onScale(event.deltaY < 0 ? 1.02 : 1 / 1.02);
        return;
      }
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
    if (adjust && frame) {
      const start = { x: event.clientX, y: event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
      const move = (ev: PointerEvent) => {
        const rect = pane.current?.getBoundingClientRect();
        const current = frameRef.current;
        if (!rect || !current || rect.width <= 0 || current.canvasW <= 0 || current.canvasH <= 0) {
          return;
        }
        const canvas = fittedRect(rect.width, rect.height, current.canvasW, current.canvasH);
        if (canvas.w <= 0 || canvas.h <= 0) return;
        const zoomNow = zoomRef.current;
        const dx = ev.clientX - start.x;
        const dy = ev.clientY - start.y;
        start.x = ev.clientX;
        start.y = ev.clientY;
        adjustRef.current?.onMove(
          (dx / zoomNow.scale) * (current.canvasW / canvas.w),
          (dy / zoomNow.scale) * (current.canvasH / canvas.h),
        );
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      return;
    }
    const startX = event.clientX;
    const startY = event.clientY;
    const origin = zoomRef.current;
    event.currentTarget.setPointerCapture(event.pointerId);
    const move = (ev: PointerEvent) => {
      onZoom({ ...origin, x: origin.x + ev.clientX - startX, y: origin.y + ev.clientY - startY });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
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

  const tagging = faces.find((face) => face.id === selectedFace && face.status !== "confirmed");
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardSize, setCardSize] = useState({ w: 192, h: 240 });
  useLayoutEffect(() => {
    const element = cardRef.current;
    if (!element) return;
    const measure = () => {
      const next = { w: element.offsetWidth, h: element.offsetHeight };
      setCardSize((current) => (current.w === next.w && current.h === next.h ? current : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [tagging?.id]);
  const place = tagging ? placeTag(paneSize, natural, tagging, zoom, cardSize) : null;
  const fitted = pictureRect(paneSize.w, paneSize.h);
  const framed = frame != null && frame.imageW > 0 && frame.imageH > 0;
  const fittedW = fitted.w;
  const fittedH = fitted.h;
  useEffect(() => {
    onFitted?.({ w: fittedW, h: fittedH });
  }, [fittedH, fittedW, onFitted]);

  return (
    <div
      className={adjust ? "zoom-pane adjusting" : "zoom-pane"}
      ref={pane}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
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
        <FaceLayer
          faces={faces}
          selectedFace={selectedFace ?? null}
          highlightedPerson={highlightedPerson}
          pane={paneSize}
          fitted={fitted}
          zoom={zoom}
          pointer={pointer}
          showNames={showNames}
          onSelectFace={onSelectFace}
        />
      </div>
      {tag && place && (
        <div
          ref={cardRef}
          className="face-tag"
          style={{ left: place.left, top: place.top }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {tag}
        </div>
      )}
      {caption && <span className="version-caption">{caption}</span>}
      {resolution && <span className="version-resolution">{resolution}</span>}
      {magnifier && fraction && <Loupe src={src} fraction={fraction} fitted={fitted} zoom={zoom} />}
    </div>
  );
}

function FaceLayer({
  faces,
  selectedFace,
  highlightedPerson,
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
  pane: { w: number; h: number };
  fitted: { x: number; y: number; w: number; h: number };
  zoom: Zoom;
  pointer: { x: number; y: number } | null;
  showNames: boolean;
  onSelectFace?: (id: string | null) => void;
}) {
  const { people } = usePeople();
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
          highlightedPerson !== null &&
          face.status === "confirmed" &&
          face.personId === highlightedPerson;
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
        const opacity = selected || highlighted ? 1 : faceOpacity(near);
        const named = people.find((person) => person.id === face.personId);
        const showLabel =
          showNames && face.personName && !(selected && face.status !== "confirmed");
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
                face.status === "suggested" && face.personName
                  ? `${face.personName} ?`
                  : (face.personName ?? undefined)
              }
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => onSelectFace?.(face.id)}
            />
            {showLabel && (
              <span
                className={face.status === "suggested" ? "face-label suggested" : "face-label"}
                style={{ left: left + width / 2, top: top + height, transform: "translateX(-50%)" }}
              >
                <PersonName person={named ?? { displayName: face.personName ?? "" }} />
                {face.status === "suggested" && " ?"}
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
  const t = useT();
  const { people, thumbnailsDir } = usePeople();
  const [role, setRole] = useState<"parent" | "partner" | "child" | "sibling">("parent");
  return (
    <div className="modal-backdrop">
      <div className="modal">
        <div className="viewer-toolbar">
          {(["parent", "partner", "child", "sibling"] as const).map((item) => (
            <button
              key={item}
              type="button"
              className={role === item ? "primary" : ""}
              onClick={() => setRole(item)}
            >
              {t(`tree-add-${item}`)}
            </button>
          ))}
        </div>
        <AddRelativeForm
          key={role}
          focusId={personId}
          role={role}
          people={people}
          links={[]}
          thumbnailsDir={thumbnailsDir}
          onClose={onClose}
          onSaved={onClose}
        />
      </div>
    </div>
  );
}

function PicturePeoplePanel({
  pictureId,
  faces,
  thumbnailsDir,
  onClose,
  onChanged,
  onOpenPerson,
  onHighlightPerson,
}: {
  pictureId: string;
  faces: FaceView[];
  thumbnailsDir: string;
  onClose: () => void;
  onChanged: () => void;
  onOpenPerson: (id: string) => void;
  onHighlightPerson: (id: string | null) => void;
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

  return (
    <aside className="side-panel">
      <div className="side-panel-header">
        <h3>{t("viewer-people")}</h3>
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
            return (
              <button
                key={face.personId}
                type="button"
                className="people-tagged-card"
                onMouseEnter={() => onHighlightPerson(face.personId)}
                onMouseLeave={() => onHighlightPerson(null)}
                onClick={() => person && onOpenPerson(person.id)}
              >
                <FaceCrop
                  pictureId={crop.pictureId}
                  thumbnailsDir={thumbnailsDir}
                  x={crop.x}
                  y={crop.y}
                  width={crop.width}
                  height={crop.height}
                  alt=""
                />
                <PersonName person={person ?? { displayName: face.personName ?? "" }} />
                <KinshipLine kinship={face.personId ? (labels[face.personId] ?? null) : null} />
              </button>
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
  margin = 1.6,
}: {
  faces: FaceView[];
  people: PersonSummary[];
  thumbnailsDir: string;
  onOpen: (id: string) => void;
  onChanged: () => void;
  margin?: number;
}) {
  const { thumbnailsDir: peopleDir } = usePeople();
  if (faces.length === 0) return null;
  return (
    <div className="review-list">
      {faces.map((face) => (
        <FaceActionRow
          key={face.id}
          face={face}
          people={people}
          faceDir={thumbnailsDir}
          peopleDir={peopleDir || thumbnailsDir}
          margin={margin}
          onOpen={onOpen}
          onChanged={onChanged}
          renderTag={(done) => (
            <FaceTagForm
              faceId={face.id}
              onChanged={() => {
                done();
                onChanged();
              }}
            />
          )}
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
  if (!person?.avatar || !thumbnailsDir) return null;
  return (
    <FaceCrop
      pictureId={person.avatar.pictureId}
      thumbnailsDir={thumbnailsDir}
      x={person.avatar.x}
      y={person.avatar.y}
      width={person.avatar.width}
      height={person.avatar.height}
      alt=""
    />
  );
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
        if (matched) void faceJobs.matchAfterTag();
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

export function FaceTagForm({
  faceId,
  onChanged,
}: {
  faceId: string | null;
  onChanged: () => void;
}) {
  const t = useT();
  const { faces: faceJobs } = useImport();
  const { run, error, busy } = useAction();
  const { people, thumbnailsDir } = usePeople();
  const [nickname, setNickname] = useState("");
  const [given, setGiven] = useState("");
  const [family, setFamily] = useState("");
  const [editing, setEditing] = useState(faceId ?? "");
  if (editing !== (faceId ?? "")) {
    setEditing(faceId ?? "");
    setNickname("");
    setGiven("");
    setFamily("");
  }
  if (!faceId) return null;
  const tagPerson = (personId: string) =>
    run(async () => {
      await api.confirmFace(faceId, personId);
      onChanged();
      void faceJobs.matchAfterTag();
    });
  const save = () =>
    run(async () => {
      const joined = joinedName(given, family);
      if (!joined) return;
      const listed = await api.listPeople();
      const person =
        findNamedPerson(listed.items, given, family) ??
        (await api.savePerson(null, {
          displayName: joined,
          givenName: given.trim() || null,
          familyName: family.trim() || null,
          maidenName: null,
          nicknames: nickname.trim() ? [nickname.trim()] : [],
          gender: null,
          birth: null,
          birthPlace: null,
          death: null,
          deathPlace: null,
          notes: null,
        }));
      await api.confirmFace(faceId, person.id);
      void faceJobs.matchAfterTag();
      setNickname("");
      setGiven("");
      setFamily("");
      onChanged();
    });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <NameField
        part="nickname"
        light
        side
        value={nickname}
        people={people}
        thumbnailsDir={thumbnailsDir}
        placeholder={t("people-nickname")}
        onChange={setNickname}
        onPick={(person) => void tagPerson(person.id)}
      />
      <NameField
        part="given"
        light
        side
        value={given}
        people={people}
        thumbnailsDir={thumbnailsDir}
        placeholder={t("people-given")}
        onChange={setGiven}
        onPick={(person) => void tagPerson(person.id)}
      />
      <NameField
        part="family"
        light
        side
        value={family}
        people={people}
        thumbnailsDir={thumbnailsDir}
        placeholder={t("people-family")}
        onChange={setFamily}
        onPick={(person) => void tagPerson(person.id)}
      />
      {error && <ErrorText error={error} />}
      <button className="primary" disabled={busy || !joinedName(given, family)}>
        {t("people-save")}
      </button>
    </form>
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

/** Keeps the name card on screen: under the face, then beside it, then above it. */
function placeTag(
  pane: { w: number; h: number },
  natural: { w: number; h: number },
  face: { x: number; y: number; width: number; height: number },
  zoom: Zoom,
  card: { w: number; h: number },
): { left: number; top: number } {
  if (pane.w < 2 || pane.h < 2) return { left: 8, top: 8 };
  const fitted = fittedRect(pane.w, pane.h, natural.w, natural.h);
  const rawLeft = fitted.x + face.x * fitted.w;
  const rawTop = fitted.y + face.y * fitted.h;
  const rawWidth = Math.max(face.width * fitted.w, 12);
  const rawHeight = Math.max(face.height * fitted.h, 12);
  const originX = pane.w / 2;
  const originY = pane.h / 2;
  const mapX = (x: number) => originX + (x - originX) * zoom.scale + zoom.x;
  const mapY = (y: number) => originY + (y - originY) * zoom.scale + zoom.y;
  const boxLeft = mapX(rawLeft);
  const boxTop = mapY(rawTop);
  const boxRight = mapX(rawLeft + rawWidth);
  const boxBottom = mapY(rawTop + rawHeight);
  const centerX = (boxLeft + boxRight) / 2;
  const centerY = (boxTop + boxBottom) / 2;
  const gap = 6;
  const below = { left: centerX - card.w / 2, top: boxBottom + gap };
  const above = { left: centerX - card.w / 2, top: boxTop - card.h - gap };
  const right = { left: boxRight + gap, top: centerY - card.h / 2 };
  const left = { left: boxLeft - card.w - gap, top: centerY - card.h / 2 };
  const fits = (spot: { left: number; top: number }) =>
    spot.left >= gap &&
    spot.top >= gap &&
    spot.left + card.w <= pane.w - gap &&
    spot.top + card.h <= pane.h - gap;
  const side = pane.w - boxRight >= boxLeft ? right : left;
  const chosen = [below, right, left, above].find(fits) ?? side;
  return {
    left: clamp(chosen.left, gap, Math.max(gap, pane.w - card.w - gap)),
    top: clamp(chosen.top, gap, Math.max(gap, pane.h - card.h - gap)),
  };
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
  zoom,
  onZoom,
  slider,
  onSlider,
  fade,
  onFade,
  showLeft,
  magnifier,
  fraction,
  onFraction,
  leftId,
  rightId,
  leftFaces,
  rightFaces,
  leftFrame,
  rightFrame,
  showNames,
  selectedFace,
  onSelectFace,
  highlightedPerson,
  adjustId,
  onAdjustMove,
  onAdjustScale,
}: {
  mode: Exclude<CompareMode, "side">;
  left: string;
  right: string;
  leftCaption: string;
  rightCaption: string;
  leftResolution: string | null;
  rightResolution: string | null;
  zoom: Zoom;
  onZoom: (zoom: Zoom) => void;
  slider: number;
  onSlider: (value: number) => void;
  fade: number;
  onFade: (value: number) => void;
  showLeft: boolean;
  magnifier: boolean;
  fraction: { x: number; y: number } | null;
  onFraction: (fraction: { x: number; y: number } | null) => void;
  leftId: string;
  rightId: string;
  leftFaces: FaceView[];
  rightFaces: FaceView[];
  leftFrame: AlignFrame | null;
  rightFrame: AlignFrame | null;
  showNames: boolean;
  selectedFace: string | null;
  onSelectFace: (id: string | null) => void;
  highlightedPerson: string | null;
  adjustId: string | null;
  onAdjustMove: (dx: number, dy: number) => void;
  onAdjustScale: (factor: number) => void;
}) {
  const t = useT();
  const [fitted, setFitted] = useState({ w: 1, h: 1 });
  const rememberFitted = useCallback((next: { w: number; h: number }) => {
    setFitted((current) => (current.w === next.w && current.h === next.h ? current : next));
  }, []);
  const aligned = (id: string, faces: FaceView[], versionFrame: AlignFrame | null) => ({
    faces,
    frame: versionFrame,
    showNames,
    selectedFace,
    onSelectFace,
    highlightedPerson,
    freezeZoom: adjustId !== null,
    adjust: adjustId === id ? { onMove: onAdjustMove, onScale: onAdjustScale } : null,
  });
  if (mode === "toggle") {
    const shownId = showLeft ? leftId : rightId;
    return (
      <ZoomPane
        src={showLeft ? left : right}
        zoom={zoom}
        onZoom={onZoom}
        magnifier={magnifier}
        fraction={fraction}
        onFraction={onFraction}
        caption={showLeft ? leftCaption : rightCaption}
        resolution={showLeft ? leftResolution : rightResolution}
        {...aligned(shownId, showLeft ? leftFaces : rightFaces, showLeft ? leftFrame : rightFrame)}
      />
    );
  }
  return (
    <div className="overlay-compare">
      <ZoomPane
        src={right}
        zoom={zoom}
        onZoom={onZoom}
        magnifier={false}
        fraction={fraction}
        onFraction={onFraction}
        caption={rightCaption}
        resolution={rightResolution}
        {...aligned(rightId, rightFaces, rightFrame)}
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
          {...aligned(leftId, leftFaces, leftFrame)}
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
              ) : (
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
              )}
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
  const [src, setSrc] = useState(thumbnailUrl(thumbnailsDir, version.id));
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      onError={() => {
        if (version.isPrimary) setSrc(thumbnailUrl(thumbnailsDir, pictureId));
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
        makePrimary,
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
      <label className="bulk-toggle">
        <input
          type="checkbox"
          checked={makePrimary}
          onChange={(event) => setMakePrimary(event.target.checked)}
          disabled={busy}
        />
        {t("version-add-primary")}
      </label>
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
