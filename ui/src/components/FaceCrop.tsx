import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { faceWindow } from "../faceWindow";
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
          pictureId={pictureId}
          thumbnailsDir={thumbnailsDir}
          x={x}
          y={y}
          width={width}
          height={height}
          anchor={anchor}
          mark
          names={[]}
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

/** The whole picture, larger, with one face marked, while the pointer is over `children`. */
export function PictureHover({
  pictureId,
  thumbnailsDir,
  x,
  y,
  width,
  height,
  mark = true,
  names = [],
  children,
}: {
  pictureId: string;
  thumbnailsDir: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Draw the face box. Album and event galleries leave this off. */
  mark?: boolean;
  /** Confirmed names drawn under the picture when the names toggle is on. */
  names?: string[];
  children: ReactNode;
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  useDismissPreview(setAnchor);
  return (
    <span
      className="picture-hover"
      onMouseEnter={(event) => setAnchor(event.currentTarget.getBoundingClientRect())}
      onMouseLeave={() => setAnchor(null)}
    >
      {children}
      {anchor && (
        <FacePreview
          pictureId={pictureId}
          thumbnailsDir={thumbnailsDir}
          x={x}
          y={y}
          width={width}
          height={height}
          anchor={anchor}
          mark={mark}
          names={names}
        />
      )}
    </span>
  );
}

function FacePreview({
  pictureId,
  thumbnailsDir,
  x,
  y,
  width,
  height,
  anchor,
  mark,
  names,
}: {
  pictureId: string;
  thumbnailsDir: string;
  x: number;
  y: number;
  width: number;
  height: number;
  anchor: DOMRect;
  mark: boolean;
  names: string[];
}) {
  return createPortal(
    <div className="face-preview" style={previewStyle(anchor)}>
      <div className="face-preview-frame">
        <img src={thumbnailUrl(thumbnailsDir, pictureId)} alt="" draggable={false} />
        {mark && width > 0 && height > 0 && (
          <span
            className="face-preview-box"
            style={{
              left: `${x * 100}%`,
              top: `${y * 100}%`,
              width: `${width * 100}%`,
              height: `${height * 100}%`,
            }}
          />
        )}
      </div>
      {names.length > 0 && <p className="face-preview-names">{names.join(", ")}</p>}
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
