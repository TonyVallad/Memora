import { useState } from "react";

import type { FaceBox } from "../api";
import { profileUrl } from "../thumbnails";
import { cropThumb, FaceCrop } from "./FaceCrop";
import { Portrait } from "./Portrait";

/** Stored profile face, or a crop of the thumbnail until that file exists. */
export function ProfileCrop({
  personId,
  avatar = null,
  thumbnailsDir,
  margin = 1.6,
  className = "thumb",
  gender = null,
}: {
  personId: string;
  avatar?: FaceBox | null;
  thumbnailsDir: string;
  margin?: number;
  className?: string;
  gender?: "female" | "male" | "other" | null;
}) {
  const token = avatar ? `${personId}:${avatar.id}:${avatar.cropThumbId}:${margin}` : personId;
  const [failedToken, setFailedToken] = useState<string | null>(null);

  if (failedToken === token || !thumbnailsDir || !personId) {
    if (avatar) {
      return (
        <FaceCrop {...cropThumb(avatar)} thumbnailsDir={thumbnailsDir} alt="" margin={margin} />
      );
    }
    return <Portrait gender={gender} />;
  }
  return (
    <img
      className={className}
      src={profileUrl(thumbnailsDir, personId, token)}
      alt=""
      draggable={false}
      onError={() => setFailedToken(token)}
    />
  );
}
