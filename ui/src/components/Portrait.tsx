import female from "../assets/portraits/female.png";
import male from "../assets/portraits/male.png";
import unspecified from "../assets/portraits/unspecified.png";

/** A stand-in when a person has no picture yet. */
export function Portrait({ gender }: { gender?: string | null }) {
  const src = gender === "female" ? female : gender === "male" ? male : unspecified;
  return <img className="thumb portrait" src={src} alt="" />;
}
