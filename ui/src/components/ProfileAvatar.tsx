import type { FaceBox } from "../api";
import { Avatar } from "./Avatar";
import { ProfileCrop } from "./ProfileCrop";

/** Letter avatar, or the "me" face crop when one exists (never a gender portrait). */
export function ProfileAvatar({
  name,
  personId = "",
  avatar = null,
  thumbnailsDir = "",
  size = 40,
  margin = 1.6,
}: {
  name: string;
  personId?: string;
  avatar?: FaceBox | null;
  thumbnailsDir?: string;
  size?: number;
  margin?: number;
}) {
  if (avatar && thumbnailsDir && personId) {
    return (
      <span className="avatar profile-avatar-face" style={{ width: size, height: size }}>
        <ProfileCrop
          personId={personId}
          avatar={avatar}
          thumbnailsDir={thumbnailsDir}
          margin={margin}
        />
      </span>
    );
  }
  return <Avatar name={name} size={size} />;
}
