import { useState } from "react";

import { faceWindow } from "../faceWindow";
import { thumbnailUrl } from "../thumbnails";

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
}) {
  const [failed, setFailed] = useState(false);
  const [aspect, setAspect] = useState<number | null>(null);
  if (failed || width <= 0 || height <= 0) return <div className="thumb placeholder" />;
  const window = aspect ? faceWindow({ x, y, width, height }, aspect, margin) : null;
  return (
    <div className="face-crop">
      <img
        src={thumbnailUrl(thumbnailsDir, pictureId)}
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
          window
            ? {
                width: `${100 / window.width}%`,
                height: `${100 / window.height}%`,
                left: `${(-window.x / window.width) * 100}%`,
                top: `${(-window.y / window.height) * 100}%`,
              }
            : { visibility: "hidden" }
        }
      />
    </div>
  );
}
