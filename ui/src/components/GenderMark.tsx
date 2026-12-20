import { useT } from "../i18n";

/** Same ♂ / ♀ mark used on the family tree. */
export function GenderMark({ gender }: { gender: string | null | undefined }) {
  const t = useT();
  if (gender !== "female" && gender !== "male") return null;
  const mark = gender === "female" ? "♀" : "♂";
  return (
    <span className={`gender ${gender}`} title={t(`people-gender-${gender}`)}>
      {mark}
    </span>
  );
}
