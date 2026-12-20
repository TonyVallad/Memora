import { firstNickname, joinedName, type NamedPerson } from "../personLabel";
import { GenderMark } from "./GenderMark";

/** `Anthony Vallad` with the nickname in parentheses when there is one. */
export function PersonName({
  person,
  gender,
}: {
  person: NamedPerson;
  /** When set, shows ♂/♀ after the legal name so a wrapped nickname stays centered. */
  gender?: string | null;
}) {
  const name = joinedName(person.givenName, person.familyName) || person.displayName.trim();
  const nickname = firstNickname(person);
  const mark = gender ? <GenderMark gender={gender} /> : null;
  if (!nickname || nickname.toLocaleLowerCase() === name.toLocaleLowerCase()) {
    return (
      <span className="person-name">
        {name}
        {mark}
      </span>
    );
  }
  if (!name) {
    return (
      <span className="person-name">
        {nickname}
        {mark}
      </span>
    );
  }
  return (
    <span className="person-name">
      <span className="person-name-primary">
        {name}
        {mark}
      </span>{" "}
      ({nickname})
    </span>
  );
}
