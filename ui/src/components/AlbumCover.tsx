import { useState } from "react";

import type { PictureThumb } from "../api";
import { coverUrl } from "../thumbnails";
import { Thumbnail } from "./Thumbnail";

/** Stored square cover, or the picture thumbnail until that crop exists. */
export function AlbumCover({
  albumId,
  picture,
  thumbnailsDir,
  className = "thumb",
}: {
  albumId: string;
  picture: PictureThumb | null;
  thumbnailsDir: string;
  className?: string;
}) {
  const cacheKey = picture ? `${picture.id}:${picture.primaryVersionId ?? ""}` : "";
  const token = `${albumId}:${cacheKey}`;
  const [failedToken, setFailedToken] = useState<string | null>(null);

  if (!picture) return null;
  if (failedToken === token || !thumbnailsDir) {
    return <Thumbnail picture={picture} thumbnailsDir={thumbnailsDir} />;
  }
  return (
    <img
      className={className}
      src={coverUrl(thumbnailsDir, albumId, cacheKey)}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailedToken(token)}
    />
  );
}
