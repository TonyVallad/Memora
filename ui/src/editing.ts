import type { GpsPosition, MetadataPatch, PictureDetails, PlaceName } from "./api";
import { fromDateDraft, toDateDraft, type DateDraft } from "./dates";

/** Form state of the metadata editor, as typed. */
export interface MetadataDraft {
  date: DateDraft;
  description: string;
  /** Comma-separated. */
  keywords: string;
  place: Record<keyof PlaceName, string>;
  latitude: string;
  longitude: string;
}

export type DraftError = "invalidDate" | "invalidGps";

export const PLACE_FIELDS: (keyof PlaceName)[] = ["location", "city", "region", "country"];

export function toMetadataDraft(details: PictureDetails | null): MetadataDraft {
  return {
    date: toDateDraft(details?.date ?? null, details?.time ?? null),
    description: details?.description ?? "",
    keywords: details?.keywords.join(", ") ?? "",
    place: {
      location: details?.place.location ?? "",
      city: details?.place.city ?? "",
      region: details?.place.region ?? "",
      country: details?.place.country ?? "",
    },
    latitude: details?.gps ? String(details.gps.latitude) : "",
    longitude: details?.gps ? String(details.gps.longitude) : "",
  };
}

export function parseKeywords(text: string): string[] {
  return text
    .split(",")
    .map((k) => k.trim())
    .filter((k) => k !== "");
}

function placeFromDraft(place: MetadataDraft["place"]): PlaceName {
  const value = (text: string) => (text.trim() === "" ? null : text.trim());
  return {
    location: value(place.location),
    city: value(place.city),
    region: value(place.region),
    country: value(place.country),
  };
}

/** `null` when both fields are empty. */
function gpsFromDraft(
  draft: MetadataDraft,
  altitude: number | null,
): GpsPosition | null | "invalid" {
  const lat = draft.latitude.trim().replace(",", ".");
  const lng = draft.longitude.trim().replace(",", ".");
  if (lat === "" && lng === "") return null;
  const latitude = Number(lat);
  const longitude = Number(lng);
  const valid =
    lat !== "" &&
    lng !== "" &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180;
  return valid ? { latitude, longitude, altitude } : "invalid";
}

/** Fields that differ from the picture's current values; untouched fields are kept. */
export function pictureEditPatch(
  details: PictureDetails,
  draft: MetadataDraft,
): MetadataPatch | DraftError {
  const initial = toMetadataDraft(details);
  const patch: MetadataPatch = {};

  if (JSON.stringify(draft.date) !== JSON.stringify(initial.date)) {
    const date = fromDateDraft(draft.date);
    if (date === "invalid") return "invalidDate";
    patch.date = date.date
      ? { op: "set", value: { date: date.date, time: date.time } }
      : { op: "clear" };
  }
  if (draft.latitude !== initial.latitude || draft.longitude !== initial.longitude) {
    const gps = gpsFromDraft(draft, null);
    if (gps === "invalid") return "invalidGps";
    patch.gps = gps ? { op: "set", value: gps } : { op: "clear" };
  }
  if (JSON.stringify(draft.place) !== JSON.stringify(initial.place)) {
    patch.place = { op: "set", value: placeFromDraft(draft.place) };
  }
  if (draft.description !== initial.description) {
    const text = draft.description.trim();
    patch.description = text ? { op: "set", value: text } : { op: "clear" };
  }
  if (draft.keywords !== initial.keywords) {
    patch.keywords = { op: "set", value: parseKeywords(draft.keywords) };
  }
  return patch;
}

export type BulkField = "date" | "place" | "gps" | "description" | "keywordsAdd" | "keywordsRemove";

export interface BulkDraft extends MetadataDraft {
  apply: Record<BulkField, boolean>;
  keywordsRemove: string;
}

export function emptyBulkDraft(): BulkDraft {
  return {
    ...toMetadataDraft(null),
    keywordsRemove: "",
    apply: {
      date: false,
      place: false,
      gps: false,
      description: false,
      keywordsAdd: false,
      keywordsRemove: false,
    },
  };
}

/** Only the ticked fields; an empty value clears the field on every picture. */
export function bulkEditPatch(draft: BulkDraft): MetadataPatch | DraftError {
  const patch: MetadataPatch = {};
  if (draft.apply.date) {
    const date = fromDateDraft(draft.date);
    if (date === "invalid") return "invalidDate";
    patch.date = date.date
      ? { op: "set", value: { date: date.date, time: date.time } }
      : { op: "clear" };
  }
  if (draft.apply.gps) {
    const gps = gpsFromDraft(draft, null);
    if (gps === "invalid") return "invalidGps";
    patch.gps = gps ? { op: "set", value: gps } : { op: "clear" };
  }
  if (draft.apply.place) {
    patch.place = { op: "set", value: placeFromDraft(draft.place) };
  }
  if (draft.apply.description) {
    const text = draft.description.trim();
    patch.description = text ? { op: "set", value: text } : { op: "clear" };
  }
  if (draft.apply.keywordsAdd || draft.apply.keywordsRemove) {
    patch.keywords = {
      op: "change",
      value: {
        add: draft.apply.keywordsAdd ? parseKeywords(draft.keywords) : [],
        remove: draft.apply.keywordsRemove ? parseKeywords(draft.keywordsRemove) : [],
      },
    };
  }
  return patch;
}

export function isEmptyPatch(patch: MetadataPatch): boolean {
  return Object.keys(patch).length === 0;
}
