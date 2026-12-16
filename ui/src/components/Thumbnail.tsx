import type { PictureThumb } from "../api";
import { useT } from "../i18n";
import { thumbnailUrl } from "../thumbnails";

export function Thumbnail({
  picture,
  thumbnailsDir,
}: {
  picture: PictureThumb;
  thumbnailsDir: string;
}) {
  const t = useT();
  if (!picture.hasThumbnail) {
    return <div className="thumb placeholder">{t("thumbnail-unavailable")}</div>;
  }
  return (
    <img
      className="thumb"
      src={thumbnailUrl(thumbnailsDir, picture.id)}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
    />
  );
}
