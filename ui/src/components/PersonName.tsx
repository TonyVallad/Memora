import { firstNickname, joinedName, type NamedPerson } from "../personLabel";

/** `Anthony Vallad` with the nickname in bold parentheses when there is one. */
export function PersonName({ person }: { person: NamedPerson }) {
  const name = joinedName(person.givenName, person.familyName) || person.displayName.trim();
  const nickname = firstNickname(person);
  if (!nickname || nickname.toLocaleLowerCase() === name.toLocaleLowerCase()) {
    return <span className="person-name">{name}</span>;
  }
  if (!name) {
    return (
      <span className="person-name">
        <strong>{nickname}</strong>
      </span>
    );
  }
  return (
    <span className="person-name">
      {name} (<strong>{nickname}</strong>)
    </span>
  );
}
