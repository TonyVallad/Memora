import { useState } from "react";

import type { PictureThumb } from "../api";
import { useT } from "../i18n";
import { displayThumbId, thumbCacheKey, thumbnailUrl } from "../thumbnails";

export function Thumbnail({
  picture,
  thumbnailsDir,
  /** Load this version's thumb instead of the display preference. */
  versionId = null,
  /** When no versionId is set: favorite (primary) thumb, or original. Covers stay on favorite. */
  showFavorite = true,
}: {
  picture: PictureThumb;
  thumbnailsDir: string;
  versionId?: string | null;
  showFavorite?: boolean;
}) {
  const t = useT();
  const preferred = versionId || displayThumbId(picture, showFavorite);
  const cacheKey = versionId ? null : thumbCacheKey(picture, showFavorite);
  const [failedPreferred, setFailedPreferred] = useState<string | null>(null);
  const srcId = failedPreferred === preferred ? picture.id : preferred;

  const image = !picture.hasThumbnail ? (
    <div className="thumb placeholder">{t("thumbnail-unavailable")}</div>
  ) : (
    <img
      className="thumb"
      src={thumbnailUrl(thumbnailsDir, srcId, srcId === picture.id ? cacheKey : null)}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => {
        if (srcId !== picture.id) setFailedPreferred(preferred);
      }}
    />
  );

  if (!picture.video) return image;
  return (
    <span className="thumb-frame">
      {image}
      <span className="video-mark">
        <span className="video-play" aria-hidden="true" />
        {picture.fileName ? <span className="video-name">{picture.fileName}</span> : null}
      </span>
    </span>
  );
}
