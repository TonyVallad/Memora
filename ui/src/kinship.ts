import type { Kinship } from "./api";
import type { Translate } from "./i18n";

/** A sentence such as "Your aunt (paternal side)", in the current language. */
export function kinshipLabel(t: Translate, kinship: Kinship): string {
  return shape(phrase(t, kinship), true);
}

function phrase(t: Translate, kinship: Kinship): string {
  if (kinship.kind === "self") return t("kin-you");
  if (kinship.kind === "partnerOf" && kinship.through) {
    return t("kin-partner-of", { who: phrase(t, kinship.through) });
  }
  if (kinship.kind === "inLaw" && kinship.through) {
    return t("kin-in-law", { person: noun(t, kinship.through) });
  }
  const label = t("kin-label", { person: noun(t, kinship), gender: genderOf(kinship) });
  const sided =
    kinship.side && showsSide(kinship.kind)
      ? t("kin-with-side", { label, side: kinship.side })
      : label;
  if (kinship.adoptive && kinship.kind !== "parent" && kinship.kind !== "child") {
    return t("kin-adoptive", { label: sided });
  }
  return sided;
}

function noun(t: Translate, kinship: Kinship): string {
  return t(nounKey(kinship.kind), {
    gender: genderOf(kinship),
    greats: kinship.greats,
    degree: kinship.degree,
    removal: kinship.removal,
    half: kinship.half ? "yes" : "no",
    adoptive: kinship.adoptive ? "yes" : "no",
  });
}

function nounKey(kind: string): string {
  switch (kind) {
    case "parent":
      return "kin-noun-parent";
    case "child":
      return "kin-noun-child";
    case "sibling":
      return "kin-noun-sibling";
    case "ancestor":
      return "kin-noun-ancestor";
    case "descendant":
      return "kin-noun-descendant";
    case "pibling":
      return "kin-noun-pibling";
    case "nibling":
      return "kin-noun-nibling";
    case "cousin":
      return "kin-noun-cousin";
    case "stepParent":
      return "kin-noun-step-parent";
    case "stepChild":
      return "kin-noun-step-child";
    case "stepSibling":
      return "kin-noun-step-sibling";
    default:
      return "kin-noun-partner";
  }
}

function genderOf(kinship: Kinship): string {
  return kinship.gender === "female" || kinship.gender === "male" ? kinship.gender : "other";
}

function showsSide(kind: string): boolean {
  return kind === "ancestor" || kind === "pibling" || kind === "cousin";
}

function shape(text: string, capital: boolean): string {
  const first = text.charAt(0);
  const rest = text.slice(1);
  return (capital ? first.toLocaleUpperCase() : first.toLocaleLowerCase()) + rest;
}
