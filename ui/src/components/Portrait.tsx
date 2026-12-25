import type { FaceBox } from "../api";
import female from "../assets/portraits/female.png";
import male from "../assets/portraits/male.png";
import unspecified from "../assets/portraits/unspecified.png";
import { cropThumb, FaceCrop } from "./FaceCrop";

/** A stand-in when a person has no picture yet. */
export function Portrait({ gender }: { gender?: string | null }) {
  const src = gender === "female" ? female : gender === "male" ? male : unspecified;
  return <img className="thumb portrait" src={src} alt="" />;
}

/** Profile crop, or the gender portrait when that person has no picture yet. */
export function PersonPhoto({
  person,
  thumbnailsDir,
  margin,
}: {
  person: { avatar: FaceBox | null; gender?: string | null } | undefined;
  thumbnailsDir: string;
  margin?: number;
}) {
  if (person?.avatar && thumbnailsDir) {
    return (
      <FaceCrop
        {...cropThumb(person.avatar)}
        thumbnailsDir={thumbnailsDir}
        alt=""
        margin={margin}
      />
    );
  }
  if (!person) return null;
  return <Portrait gender={person.gender} />;
}
