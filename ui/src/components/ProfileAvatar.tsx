import type { FaceBox } from "../api";
import { Avatar } from "./Avatar";
import { FaceCrop } from "./FaceCrop";

/** Letter avatar, or the "me" face crop when one exists (never a gender portrait). */
export function ProfileAvatar({
  name,
  avatar = null,
  thumbnailsDir = "",
  size = 40,
  margin = 1.6,
}: {
  name: string;
  avatar?: FaceBox | null;
  thumbnailsDir?: string;
  size?: number;
  margin?: number;
}) {
  if (avatar && thumbnailsDir) {
    return (
      <span className="avatar profile-avatar-face" style={{ width: size, height: size }}>
        <FaceCrop
          pictureId={avatar.pictureId}
          thumbnailsDir={thumbnailsDir}
          x={avatar.x}
          y={avatar.y}
          width={avatar.width}
          height={avatar.height}
          alt=""
          margin={margin}
        />
      </span>
    );
  }
  return <Avatar name={name} size={size} />;
}
