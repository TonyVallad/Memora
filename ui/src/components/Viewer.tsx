import { open } from "@tauri-apps/plugin-dialog";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

import {
  api,
  asCommandError,
  PICTURE_EXTENSIONS,
  VERSION_KINDS,
  type CommandError,
  type FaceView,
  type PersonSummary,
  type PictureDetails,
  type PictureThumb,
  type VersionInfo,
  type VersionKind,
} from "../api";
import { useT } from "../i18n";
import { findNamedPerson, joinedName } from "../personLabel";
import { useImport } from "../import/ImportProvider";
import { pictureUrl, thumbnailUrl } from "../thumbnails";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { FaceCrop } from "./FaceCrop";
import { NameField, usePeople } from "./NameField";
import { PersonName } from "./PersonName";
import { PictureDetailsPanel } from "./PictureDetailsPanel";

interface Zoom {
  scale: number;
  x: number;
  y: number;
}

const FIT: Zoom = { scale: 1, x: 0, y: 0 };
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
  const [addSource, setAddSource] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<CommandError | null>(null);
  const [faces, setFaces] = useState<FaceView[]>([]);
  const [selectedFace, setSelectedFace] = useState<string | null>(null);
  const [drawFace, setDrawFace] = useState(false);
  const { run: runFace, busy: faceBusy, error: faceError } = useAction();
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
    setDrawFace(false);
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
      if (event.key === "f" || event.key === "F") setShowLeft((value) => !value);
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
          <button onClick={onClose}>{t("details-close")}</button>
        </div>
        {loadError ? <ErrorText error={loadError} /> : <p className="muted">{t("loading")}</p>}
      </div>
    );
  }

  const primary = details.versions.find((v) => v.isPrimary) ?? details.versions[0];
  const active = details.versions.find((v) => v.id === activeId) ?? primary;
  const other = details.versions.find((v) => v && v.id !== primary?.id) ?? primary;
  const right = mode === "side" ? null : active?.id === primary?.id ? other : active;
  const canCompare = details.versions.length > 1;
  const showCompare = comparing && canCompare;

  const src = (version: VersionInfo | undefined) =>
    version ? pictureUrl(libraryPath, version.path) : "";

  return (
    <div className="viewer" role="dialog" aria-label={t("viewer-title")}>
      <div className="viewer-top">
        <span className="muted">
          {index + 1} / {pictures.length}
        </span>
        <div className="row">
          <button onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0}>
            {t("viewer-previous")}
          </button>
          <button
            onClick={() => setIndex((i) => Math.min(pictures.length - 1, i + 1))}
            disabled={index >= pictures.length - 1}
          >
            {t("viewer-next")}
          </button>
          <button onClick={() => setComparing((value) => !value)} disabled={!canCompare}>
            {t("viewer-compare")}
          </button>
          {comparing &&
            COMPARE_MODES.map((item) => (
              <button
                key={item}
                className={item === mode ? "primary" : ""}
                onClick={() => setMode(item)}
              >
                {t(`viewer-mode-${item}`)}
              </button>
            ))}
          <button
            className={linked ? "primary" : ""}
            onClick={() => setLinked((value) => !value)}
            disabled={!comparing}
          >
            {t(linked ? "viewer-zoom-linked" : "viewer-zoom-independent")}
          </button>
          <button
            className={magnifier ? "primary" : ""}
            onClick={() => setMagnifier((value) => !value)}
          >
            {t("viewer-magnifier")}
          </button>
          <button onClick={() => void chooseFile().then((path) => path && setAddSource(path))}>
            {t("version-add")}
          </button>
          <button
            className={drawFace ? "primary" : ""}
            onClick={() => setDrawFace((value) => !value)}
          >
            {t("people-add-face")}
          </button>
          <button
            className={detailsOpen ? "primary" : ""}
            onClick={() => setDetailsOpen((value) => !value)}
          >
            {t("viewer-details")}
          </button>
          <button onClick={onClose}>{t("details-close")}</button>
        </div>
      </div>

      <div className="viewer-body">
        <div className="viewer-stage">
          {!showCompare && active && (
            <ZoomPane
              src={src(active)}
              zoom={zoomFor(active.id)}
              onZoom={(zoom) => setZoomFor(active.id, zoom)}
              magnifier={magnifier}
              fraction={fraction}
              onFraction={setFraction}
              faces={faces.filter((face) => face.versionId === active.id)}
              selectedFace={selectedFace}
              onSelectFace={setSelectedFace}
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
          {showCompare && mode === "side" && (
            <div className="viewer-side">
              {details.versions.map((version) => (
                <ZoomPane
                  key={version.id}
                  src={src(version)}
                  zoom={zoomFor(version.id)}
                  onZoom={(zoom) => setZoomFor(version.id, zoom)}
                  magnifier={magnifier}
                  fraction={fraction}
                  onFraction={setFraction}
                />
              ))}
            </div>
          )}
          {showCompare && mode !== "side" && primary && right && (
            <OverlayCompare
              mode={mode}
              left={src(primary)}
              right={src(right)}
              zoom={zoomFor(primary.id)}
              onZoom={(zoom) => setZoomFor(primary.id, zoom)}
              slider={slider}
              onSlider={setSlider}
              fade={fade}
              onFade={setFade}
              showLeft={showLeft}
              magnifier={magnifier}
              fraction={fraction}
              onFraction={setFraction}
            />
          )}
          <VersionStrip
            details={details}
            thumbnailsDir={thumbnailsDir}
            activeId={active?.id ?? ""}
            onSelect={(id) => {
              setActiveId(id);
              if (!comparing && canCompare) setComparing(true);
            }}
            onChanged={refresh}
          />
        </div>
        {detailsOpen && (
          <PictureDetailsPanel
            pictureId={picture.id}
            thumbnailsDir={thumbnailsDir}
            onClose={() => setDetailsOpen(false)}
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
      />
      <p className="viewer-hint muted">{drawFace ? t("people-add-face-hint") : t("viewer-keys")}</p>
    </div>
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
  draw = false,
  onBox,
  tag = null,
}: {
  src: string;
  zoom: Zoom;
  onZoom: (zoom: Zoom) => void;
  magnifier: boolean;
  fraction: { x: number; y: number } | null;
  onFraction: (fraction: { x: number; y: number } | null) => void;
  faces?: FaceView[];
  selectedFace?: string | null;
  onSelectFace?: (id: string) => void;
  draw?: boolean;
  onBox?: (box: { x: number; y: number; width: number; height: number }) => void;
  /** Name fields shown under the selected face that still needs a name. */
  tag?: ReactNode;
}) {
  const pane = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState({ w: 1, h: 1 });
  const [paneSize, setPaneSize] = useState({ w: 1, h: 1 });
  const drawStart = useRef<{ x: number; y: number } | null>(null);
  const zoomRef = useRef(zoom);
  const onZoomRef = useRef(onZoom);
  useEffect(() => {
    zoomRef.current = zoom;
    onZoomRef.current = onZoom;
  }, [onZoom, zoom]);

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

  const imageFraction = (event: {
    clientX: number;
    clientY: number;
    currentTarget: HTMLDivElement;
  }) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const localX = event.clientX - rect.left;
    const localY = event.clientY - rect.top;
    const fitted = fittedRect(rect.width, rect.height, natural.w, natural.h);
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const px = (localX - zoom.x - centerX) / zoom.scale + centerX;
    const py = (localY - zoom.y - centerY) / zoom.scale + centerY;
    return { x: (px - fitted.x) / fitted.w, y: (py - fitted.y) / fitted.h, fitted };
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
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
    const image = event.currentTarget.querySelector("img");
    if (!image) return;
    const fitted = fittedRect(
      rect.width,
      rect.height,
      image.naturalWidth || 1,
      image.naturalHeight || 1,
    );
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const px = (localX - zoom.x - centerX) / zoom.scale + centerX;
    const py = (localY - zoom.y - centerY) / zoom.scale + centerY;
    const x = (px - fitted.x) / fitted.w;
    const y = (py - fitted.y) / fitted.h;
    onFraction(x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null);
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

  return (
    <div
      className="zoom-pane"
      ref={pane}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={() => onFraction(null)}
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
        style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` }}
      />
      <FaceLayer
        faces={faces}
        selectedFace={selectedFace}
        pane={paneSize}
        natural={natural}
        zoom={zoom}
        onSelectFace={onSelectFace}
      />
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
      {magnifier && fraction && <Loupe src={src} fraction={fraction} />}
    </div>
  );
}

function FaceLayer({
  faces,
  selectedFace,
  pane,
  natural,
  zoom,
  onSelectFace,
}: {
  faces: FaceView[];
  selectedFace: string | null;
  pane: { w: number; h: number };
  natural: { w: number; h: number };
  zoom: Zoom;
  onSelectFace?: (id: string) => void;
}) {
  const { people } = usePeople();
  if (faces.length === 0 || pane.w < 2) return null;
  const fitted = fittedRect(pane.w, pane.h, natural.w, natural.h);
  return (
    <div
      className="face-layer"
      style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` }}
    >
      {faces.map((face) => (
        <button
          key={face.id}
          type="button"
          className={face.id === selectedFace ? "face-box selected" : `face-box ${face.status}`}
          style={{
            left: fitted.x + face.x * fitted.w,
            top: fitted.y + face.y * fitted.h,
            width: Math.max(face.width * fitted.w, 12),
            height: Math.max(face.height * fitted.h, 12),
          }}
          title={face.personName ?? undefined}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => onSelectFace?.(face.id)}
        >
          {face.personName && !(face.id === selectedFace && face.status !== "confirmed") && (
            <span className="face-label">
              <PersonName
                person={
                  people.find((person) => person.id === face.personId) ?? {
                    displayName: face.personName,
                  }
                }
              />
            </span>
          )}
        </button>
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
}: {
  face: FaceView | null;
  busy: boolean;
  error: CommandError | null;
  onOpenPerson: (id: string) => void;
  onChanged: () => void;
}) {
  const t = useT();
  const { run, busy } = useAction();
  const { people, thumbnailsDir } = usePeople();
  const faceId = face?.id ?? "";
  const [namedFor, setNamedFor] = useState(faceId);
  if (namedFor !== faceId) setNamedFor(faceId);
  if (error) return <ErrorText error={error} />;
  if (!face) return null;
  const act = (work: () => Promise<unknown>) => () =>
    void run(async () => {
      await work();
      onChanged();
    });
  return (
    <div className="viewer-toolbar">
      <span>{face.personName ?? t("people-unknown")}</span>
      {face.status !== "confirmed" &&
        face.candidates.map((candidate) => (
          <button
            key={candidate.personId}
            className="primary suggest-chip"
            disabled={busy}
            onClick={act(() => api.confirmFace(face.id, candidate.personId))}
          >
            <SuggestionFace
              people={people}
              personId={candidate.personId}
              thumbnailsDir={thumbnailsDir}
            />
            <PersonName
              person={
                people.find((person) => person.id === candidate.personId) ?? {
                  displayName: candidate.name,
                }
              }
            />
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
        </>
      )}
      <button disabled={busy} onClick={act(() => api.removeFace(face.id))}>
        {t("people-remove")}
      </button>
    </div>
  );
}

function FaceTagForm({ faceId, onChanged }: { faceId: string | null; onChanged: () => void }) {
  const t = useT();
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

function Loupe({ src, fraction }: { src: string; fraction: { x: number; y: number } }) {
  const scale = 4;
  return (
    <div className="loupe">
      <img
        src={src}
        alt=""
        style={{
          width: `${scale * 100}%`,
          height: `${scale * 100}%`,
          left: `${(0.5 - scale * fraction.x) * 100}%`,
          top: `${(0.5 - scale * fraction.y) * 100}%`,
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

function OverlayCompare({
  mode,
  left,
  right,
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
}: {
  mode: Exclude<CompareMode, "side">;
  left: string;
  right: string;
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
}) {
  const t = useT();
  if (mode === "toggle") {
    return (
      <ZoomPane
        src={showLeft ? left : right}
        zoom={zoom}
        onZoom={onZoom}
        magnifier={magnifier}
        fraction={fraction}
        onFraction={onFraction}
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
        />
      </div>
      {magnifier && fraction && <Loupe src={left} fraction={fraction} />}
      {mode === "slider" && (
        <input
          className="slider"
          type="range"
          min={0}
          max={100}
          value={slider}
          aria-label={t("viewer-mode-slider")}
          onChange={(event) => onSlider(Number(event.target.value))}
        />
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
  details,
  thumbnailsDir,
  activeId,
  onSelect,
  onChanged,
}: {
  details: PictureDetails;
  thumbnailsDir: string;
  activeId: string;
  onSelect: (id: string) => void;
  onChanged: () => void;
}) {
  const t = useT();
  const { run, error, busy } = useAction();
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const makePrimary = (version: VersionInfo) =>
    run(async () => {
      await api.setPrimaryVersion(version.id);
      onChanged();
    });

  const remove = (version: VersionInfo) =>
    run(async () => {
      await api.removeVersion(version.id);
      setConfirmId(null);
      onChanged();
    });

  return (
    <div className="version-strip">
      {details.versions.map((version) => (
        <div
          key={version.id}
          className={version.id === activeId ? "version-item active" : "version-item"}
        >
          <button className="version-thumb" onClick={() => onSelect(version.id)}>
            <VersionThumb version={version} pictureId={details.id} thumbnailsDir={thumbnailsDir} />
          </button>
          <span>{t(`version-kind-${version.kind}`)}</span>
          {version.isPrimary && <span className="muted">{t("version-primary")}</span>}
          {!version.isPrimary && (
            <button className="small" disabled={busy} onClick={() => void makePrimary(version)}>
              {t("version-make-primary")}
            </button>
          )}
          {version.kind !== "original" && confirmId !== version.id && (
            <button className="small" disabled={busy} onClick={() => setConfirmId(version.id)}>
              {t("version-remove")}
            </button>
          )}
          {confirmId === version.id && (
            <button className="small danger" disabled={busy} onClick={() => void remove(version)}>
              {t("version-remove-yes")}
            </button>
          )}
        </div>
      ))}
      <ErrorText error={error} />
    </div>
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
