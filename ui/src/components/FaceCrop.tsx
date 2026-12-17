import { useState } from "react";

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
}: {
  pictureId: string;
  thumbnailsDir: string;
  x: number;
  y: number;
  width: number;
  height: number;
  alt: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed || width <= 0 || height <= 0) return <div className="thumb placeholder" />;
  return (
    <div className="face-crop">
      <img
        src={thumbnailUrl(thumbnailsDir, pictureId)}
        alt={alt}
        draggable={false}
        onError={() => setFailed(true)}
        style={{
          width: `${100 / width}%`,
          height: `${100 / height}%`,
          left: `${(-x / width) * 100}%`,
          top: `${(-y / height) * 100}%`,
        }}
      />
    </div>
  );
}
