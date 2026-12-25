import type { PictureAge } from "./api";
import type { Translate } from "./i18n";

/** The name parts used when showing or searching for a person. */
export interface NamedPerson {
  displayName: string;
  givenName?: string | null;
  familyName?: string | null;
  nicknames?: string[];
}

export type NamePart = "nickname" | "given" | "family";

/** `Anthony Vallad` from the two name parts, with either part optional. */
export function joinedName(given?: string | null, family?: string | null): string {
  return [given, family]
    .map((part) => part?.trim() ?? "")
    .filter((part) => part.length > 0)
    .join(" ");
}

/** Someone already stored under this given name and family name. */
export function findNamedPerson<T extends NamedPerson>(
  people: T[],
  given: string,
  family: string,
): T | undefined {
  const givenKey = given.trim().toLocaleLowerCase();
  const familyKey = family.trim().toLocaleLowerCase();
  const joined = joinedName(given, family).toLocaleLowerCase();
  return people.find((person) => {
    const sameParts =
      (person.givenName ?? "").trim().toLocaleLowerCase() === givenKey &&
      (person.familyName ?? "").trim().toLocaleLowerCase() === familyKey &&
      (givenKey.length > 0 || familyKey.length > 0);
    if (sameParts) return true;
    return joined.length > 0 && person.displayName.trim().toLocaleLowerCase() === joined;
  });
}

/** Name shown under a face on a picture: nickname and family name. */
export function picturePersonLabel(face: {
  personName?: string | null;
  givenName?: string | null;
  familyName?: string | null;
  nickname?: string | null;
}): string {
  const nickname = face.nickname?.trim() ?? "";
  const given = face.givenName?.trim() ?? "";
  const family = face.familyName?.trim() ?? "";
  const first = nickname || given;
  const name = [first, family].filter((part) => part.length > 0).join(" ");
  return name || (face.personName ?? "").trim();
}

/** Age line under a picture name. */
export function pictureAgeLabel(age: PictureAge | null | undefined, t: Translate): string | null {
  if (!age) return null;
  if (age.kind === "years") return t("picture-age-years", { years: age.years });
  if (age.kind === "yearsMonths") {
    const years = age.years > 0 ? t("picture-age-years", { years: age.years }) : "";
    const months =
      age.months > 0 || age.years === 0 ? t("picture-age-months", { months: age.months }) : "";
    if (years && months) return `${years} ${months}`;
    return years || months;
  }
  const weeks = age.weeks > 0 ? t("picture-age-weeks", { weeks: age.weeks }) : "";
  const days = age.days > 0 || age.weeks === 0 ? t("picture-age-days", { days: age.days }) : "";
  if (weeks && days) return t("picture-age-weeks-days", { weeks, days });
  return weeks || days;
}

/** The first nickname, used wherever a person is shown. */
export function firstNickname(person: NamedPerson): string {
  return person.nicknames?.map((item) => item.trim()).find((item) => item.length > 0) ?? "";
}

/** `Anthony Vallad (Tony)`, or `Anthony Vallad` when there is no nickname. */
export function personLabel(person: NamedPerson): string {
  const name = joinedName(person.givenName, person.familyName) || person.displayName.trim();
  const nickname = firstNickname(person);
  if (!nickname || nickname.toLocaleLowerCase() === name.toLocaleLowerCase()) return name;
  if (!name) return nickname;
  return `${name} (${nickname})`;
}

/**
 * True when the typed text is the start of the field being edited.
 * A name that is still one string is searched by its first word as the given
 * name and its last word as the family name.
 */
export function personMatches(person: NamedPerson, query: string, part: NamePart): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return false;
  if (part === "nickname") {
    return (person.nicknames ?? []).some((name) => startsWith(name, needle));
  }
  if (part === "given") {
    if (startsWith(person.givenName, needle)) return true;
    if (person.givenName?.trim()) return false;
    return startsWith(firstWord(person.displayName), needle);
  }
  if (startsWith(person.familyName, needle)) return true;
  if (person.familyName?.trim()) return false;
  return startsWith(lastWord(person.displayName), needle);
}

/** True when the query appears in the given name, family name, nickname, or full name. */
export function personMatchesAnyName(person: NamedPerson, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  const fields = [
    person.displayName,
    joinedName(person.givenName, person.familyName),
    person.givenName ?? "",
    person.familyName ?? "",
    ...(person.nicknames ?? []),
  ];
  return fields.some((field) => field.trim().toLocaleLowerCase().includes(needle));
}

function startsWith(value: string | null | undefined, needle: string): boolean {
  return (value ?? "").trim().toLocaleLowerCase().startsWith(needle);
}

function firstWord(value: string): string {
  return value.trim().split(/\s+/)[0] ?? "";
}

function lastWord(value: string): string {
  const words = value
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);
  return words.length > 1 ? (words[words.length - 1] ?? "") : "";
}
