import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { api, type FaceView, type VersionInfo } from "../api";
import { boxOnVersion, facesOnVersion } from "../alignment";
import { faceWindow } from "../faceWindow";
import { useT } from "../i18n";
import { pictureAgeLabel, picturePersonLabel } from "../personLabel";
import { thumbnailUrl } from "../thumbnails";

const PREVIEW_EVENT = "memora-dismiss-preview";

/** Closes every hover preview. Call this when the page or the camera moves. */
export function dismissPreviews(): void {
  window.dispatchEvent(new Event(PREVIEW_EVENT));
}

function useDismissPreview(setAnchor: (value: DOMRect | null) => void): void {
  useEffect(() => {
    const close = () => setAnchor(null);
    window.addEventListener(PREVIEW_EVENT, close);
    return () => window.removeEventListener(PREVIEW_EVENT, close);
  }, [setAnchor]);
}

/** Crop coordinates for the thumbnail that shows the favorite, or the original when it is not aligned. */
export function cropThumb(face: {
  pictureId: string;
  cropThumbId?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  cropX?: number;
  cropY?: number;
  cropWidth?: number;
  cropHeight?: number;
}): { pictureId: string; x: number; y: number; width: number; height: number } {
  return {
    pictureId: face.cropThumbId || face.pictureId,
    x: face.cropX ?? face.x,
    y: face.cropY ?? face.y,
    width: face.cropWidth ?? face.width,
    height: face.cropHeight ?? face.height,
  };
}

/** Shows the face by cropping the picture's thumbnail. The picture file is not changed. */
export function FaceCrop({
  pictureId,
  thumbnailsDir,
  x,
  y,
  width,
  height,
  alt,
  margin = 1.6,
  preview = false,
}: {
  pictureId: string;
  thumbnailsDir: string;
  x: number;
  y: number;
  width: number;
  height: number;
  alt: string;
  /** How far to zoom out around the face. 1 keeps the box; higher shows more around it. */
  margin?: number;
  /** `true` shows the whole picture with the face marked. `"crop"` shows this crop, larger. */
  preview?: boolean | "crop";
}) {
  const [failed, setFailed] = useState(false);
  const [aspect, setAspect] = useState<number | null>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  useDismissPreview(setAnchor);
  if (failed || width <= 0 || height <= 0 || !thumbnailsDir) {
    return <div className="thumb placeholder" />;
  }
  const frame = aspect ? faceWindow({ x, y, width, height }, aspect, margin) : null;
  const src = thumbnailUrl(thumbnailsDir, pictureId);
  if (!src) return <div className="thumb placeholder" />;
  return (
    <div
      className="face-crop"
      onMouseEnter={
        preview ? (event) => setAnchor(event.currentTarget.getBoundingClientRect()) : undefined
      }
      onMouseLeave={preview ? () => setAnchor(null) : undefined}
    >
      {preview && anchor && preview !== "crop" && (
        <FacePreview
          thumbId={pictureId}
          fallbackId={pictureId}
          thumbnailsDir={thumbnailsDir}
          faces={[{ x, y, width, height, name: null, highlight: true }]}
          showNames={false}
          anchor={anchor}
        />
      )}
      {preview === "crop" && anchor && frame && (
        <CropPreview
          anchor={anchor}
          pictureId={pictureId}
          thumbnailsDir={thumbnailsDir}
          frame={frame}
        />
      )}
      <img
        src={src}
        alt={alt}
        draggable={false}
        onError={() => setFailed(true)}
        onLoad={(event) => {
          const image = event.currentTarget;
          if (image.naturalWidth > 0 && image.naturalHeight > 0) {
            setAspect(image.naturalWidth / image.naturalHeight);
          }
        }}
        style={
          frame
            ? {
                width: `${100 / frame.width}%`,
                height: `${100 / frame.height}%`,
                left: `${(-frame.x / frame.width) * 100}%`,
                top: `${(-frame.y / frame.height) * 100}%`,
              }
            : { visibility: "hidden" }
        }
      />
    </div>
  );
}

export interface HoverFace {
  x: number;
  y: number;
  width: number;
  height: number;
  name: string | null;
  age?: string | null;
  highlight?: boolean;
}

/** The whole picture, larger, while the pointer is over `children`. */
export function PictureHover({
  pictureId,
  thumbId,
  /** When the preferred thumb file is missing. Defaults to `pictureId`. */
  fallbackId,
  thumbnailsDir,
  x,
  y,
  width,
  height,
  versionId,
  mark = true,
  showNames = false,
  /** When set, used instead of a single mark box (e.g. after loading faces). */
  faces,
  children,
}: {
  pictureId: string;
  /** Thumbnail file id (picture id or original version id). Defaults to pictureId. */
  thumbId?: string;
  fallbackId?: string;
  thumbnailsDir: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Version the mark box was stored on. Defaults to the original. */
  versionId?: string;
  /** Draw the highlight face box (profile galleries). */
  mark?: boolean;
  /** Load tagged faces and put names under each (boxes only when highlighted). */
  showNames?: boolean;
  faces?: HoverFace[];
  children: ReactNode;
}) {
  const t = useT();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [loaded, setLoaded] = useState<HoverFace[] | null>(null);
  const [versions, setVersions] = useState<VersionInfo[] | null>(null);
  useDismissPreview(setAnchor);
  const previewThumb = thumbId || pictureId;
  const previewFallback = fallbackId || pictureId;

  useEffect(() => {
    if (!anchor || (!showNames && !mark)) return;
    let cancelled = false;
    void Promise.all([
      api.getPictureDetails(pictureId),
      showNames ? api.pictureFaces(pictureId) : Promise.resolve([] as FaceView[]),
    ])
      .then(([details, list]) => {
        if (cancelled) return;
        setVersions(details.versions);
        const target = previewVersion(details.versions, pictureId, previewThumb);
        if (!showNames || !target) {
          setLoaded([]);
          return;
        }
        setLoaded(
          facesOnVersion(list, details.versions, target)
            .filter((face) => face.status === "confirmed" && face.personId && face.personName)
            .map((face) => ({
              x: face.x,
              y: face.y,
              width: face.width,
              height: face.height,
              name: picturePersonLabel(face),
              age: pictureAgeLabel(face.pictureAge, t),
              highlight: false,
            })),
        );
      })
      .catch((error: unknown) => console.error("[faces]", error));
    return () => {
      cancelled = true;
    };
  }, [anchor, showNames, mark, pictureId, previewThumb, t]);

  const target = versions ? previewVersion(versions, pictureId, previewThumb) : null;
  const placedMark =
    mark && width > 0 && height > 0 && versions && target
      ? boxOnVersion(
          {
            versionId:
              versionId ?? versions.find((version) => version.kind === "original")?.id ?? "",
            x,
            y,
            width,
            height,
          },
          versions,
          target,
        )
      : null;
  const markFace: HoverFace | null = placedMark
    ? { ...placedMark, name: null, highlight: true }
    : null;

  let previewFaces: HoverFace[] = [];
  if (faces && faces.length > 0) {
    previewFaces = faces;
  } else if (showNames && loaded) {
    previewFaces = loaded;
    if (markFace) {
      const already = previewFaces.some(
        (face) => Math.abs(face.x - markFace.x) < 0.02 && Math.abs(face.y - markFace.y) < 0.02,
      );
      if (!already) previewFaces = [...previewFaces, markFace];
      else {
        previewFaces = previewFaces.map((face) =>
          Math.abs(face.x - markFace.x) < 0.02 && Math.abs(face.y - markFace.y) < 0.02
            ? { ...face, highlight: true }
            : face,
        );
      }
    }
  } else if (markFace) {
    previewFaces = [markFace];
  }

  return (
    <span
      className="picture-hover"
      onMouseEnter={(event) => setAnchor(event.currentTarget.getBoundingClientRect())}
      onMouseLeave={() => {
        setAnchor(null);
        setLoaded(null);
        setVersions(null);
      }}
    >
      {children}
      {anchor && (
        <FacePreview
          thumbId={previewThumb}
          fallbackId={previewFallback}
          thumbnailsDir={thumbnailsDir}
          faces={previewFaces}
          showNames={showNames}
          anchor={anchor}
        />
      )}
    </span>
  );
}

/** Version whose thumbnail is on screen. The picture id means the favorite. */
function previewVersion(
  versions: VersionInfo[],
  pictureId: string,
  thumbId: string,
): VersionInfo | null {
  if (thumbId !== pictureId) {
    return versions.find((version) => version.id === thumbId) ?? null;
  }
  return (
    versions.find((version) => version.isPrimary) ??
    versions.find((version) => version.kind === "original") ??
    versions[0] ??
    null
  );
}

function FacePreview({
  thumbId,
  fallbackId,
  thumbnailsDir,
  faces,
  showNames,
  anchor,
}: {
  thumbId: string;
  /** Used when the preferred version thumb file is missing (common for older libraries). */
  fallbackId: string;
  thumbnailsDir: string;
  faces: HoverFace[];
  showNames: boolean;
  anchor: DOMRect;
}) {
  const [failedThumb, setFailedThumb] = useState<string | null>(null);
  const srcId = failedThumb === thumbId ? fallbackId : thumbId;

  return createPortal(
    <div className="face-preview" style={previewStyle(anchor)}>
      <div className="face-preview-frame">
        <img
          src={thumbnailUrl(thumbnailsDir, srcId)}
          alt=""
          draggable={false}
          onError={() => {
            if (srcId !== fallbackId) setFailedThumb(thumbId);
          }}
        />
        {faces.map((face, index) => {
          if (face.width <= 0 || face.height <= 0) return null;
          const left = face.x * 100;
          const top = face.y * 100;
          const boxWidth = face.width * 100;
          const boxHeight = face.height * 100;
          return (
            <span key={index} className="face-preview-layer">
              {face.highlight && (
                <span
                  className="face-preview-box highlight"
                  style={{
                    left: `${left}%`,
                    top: `${top}%`,
                    width: `${boxWidth}%`,
                    height: `${boxHeight}%`,
                  }}
                />
              )}
              {showNames && face.name && (
                <span
                  className="face-preview-label"
                  style={{
                    left: `${left + boxWidth / 2}%`,
                    top: `${top + boxHeight}%`,
                  }}
                >
                  <span className="face-preview-name">{face.name}</span>
                  {face.age && <span className="face-label-age">{face.age}</span>}
                </span>
              )}
            </span>
          );
        })}
      </div>
    </div>,
    document.body,
  );
}

function CropPreview({
  anchor,
  pictureId,
  thumbnailsDir,
  frame,
}: {
  anchor: DOMRect;
  pictureId: string;
  thumbnailsDir: string;
  frame: { x: number; y: number; width: number; height: number };
}) {
  return createPortal(
    <div className="face-preview face-preview-crop" style={previewStyle(anchor)}>
      <div className="face-crop">
        <img
          src={thumbnailUrl(thumbnailsDir, pictureId)}
          alt=""
          draggable={false}
          style={{
            width: `${100 / frame.width}%`,
            height: `${100 / frame.height}%`,
            left: `${(-frame.x / frame.width) * 100}%`,
            top: `${(-frame.y / frame.height) * 100}%`,
          }}
        />
      </div>
    </div>,
    document.body,
  );
}

function previewStyle(anchor: DOMRect): CSSProperties {
  const maxWidth = Math.min(560, window.innerWidth * 0.62);
  const gap = 12;
  let left = anchor.right + gap;
  if (left + maxWidth > window.innerWidth - 8) {
    left = Math.max(8, anchor.left - gap - maxWidth);
  }
  const top = Math.min(Math.max(8, anchor.top), Math.max(8, window.innerHeight - 480));
  return { left, top };
}
