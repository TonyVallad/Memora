import { convertFileSrc } from "@tauri-apps/api/core";

/** Ids used to pick which thumbnail file to load for a picture. */
export interface ThumbIds {
  id: string;
  primaryVersionId?: string | null;
  originalVersionId?: string | null;
}

/**
 * Thumbnail file id for gallery grids and covers.
 * Favorite (default): the gallery thumb under the picture id (kept in sync with
 * the primary by `set_primary`). Pair with [`thumbCacheKey`] so the URL changes
 * when the favorite changes (webview cache). Original: original version id when
 * it differs; Thumbnail falls back to the picture id if that file is missing.
 */
export function displayThumbId(picture: ThumbIds, showFavorite = true): string {
  if (showFavorite) {
    return picture.id;
  }
  if (
    picture.originalVersionId &&
    picture.primaryVersionId &&
    picture.originalVersionId !== picture.primaryVersionId
  ) {
    return picture.originalVersionId;
  }
  return picture.id;
}

/** Query value so a rewritten picture-id thumb is not served from a stale cache. */
export function thumbCacheKey(picture: ThumbIds, showFavorite = true): string | null {
  if (showFavorite) {
    return picture.primaryVersionId ?? null;
  }
  return picture.originalVersionId ?? null;
}

/** Must match `thumbnail_path` in `memora-core/src/thumbnails.rs`. */
export function thumbnailUrl(thumbnailsDir: string, id: string, cacheKey?: string | null): string {
  if (!thumbnailsDir || !id) return "";
  const sep = thumbnailsDir.includes("\\") ? "\\" : "/";
  const base = convertFileSrc([thumbnailsDir, id.slice(0, 2), `${id}.jpg`].join(sep));
  if (!cacheKey) return base;
  return `${base}${base.includes("?") ? "&" : "?"}v=${encodeURIComponent(cacheKey)}`;
}

function dataDir(thumbnailsDir: string): string {
  return thumbnailsDir.replace(/[\\/]thumbnails[\\/]?$/, "");
}

function cropUrl(dir: string, folder: string, id: string, cacheKey?: string | null): string {
  if (!dir || !id) return "";
  const sep = dir.includes("\\") ? "\\" : "/";
  const base = convertFileSrc([dataDir(dir), folder, id.slice(0, 2), `${id}.jpg`].join(sep));
  if (!cacheKey) return base;
  return `${base}${base.includes("?") ? "&" : "?"}v=${encodeURIComponent(cacheKey)}`;
}

/** Square album cover stored under `.memora/covers`, not in the picture library. */
export function coverUrl(thumbnailsDir: string, albumId: string, cacheKey?: string | null): string {
  return cropUrl(thumbnailsDir, "covers", albumId, cacheKey);
}

/** Square profile face stored under `.memora/profiles`, not in the picture library. */
export function profileUrl(
  thumbnailsDir: string,
  personId: string,
  cacheKey?: string | null,
): string {
  return cropUrl(thumbnailsDir, "profiles", personId, cacheKey);
}

/** Full picture. `relativePath` uses `/`, as stored in the library index. */
export function pictureUrl(
  libraryPath: string,
  relativePath: string,
  cacheKey?: string | null,
): string {
  if (!libraryPath || !relativePath) return "";
  const sep = libraryPath.includes("\\") ? "\\" : "/";
  const base = convertFileSrc([libraryPath, ...relativePath.split("/")].join(sep));
  if (!cacheKey) return base;
  return `${base}${base.includes("?") ? "&" : "?"}v=${encodeURIComponent(cacheKey)}`;
}
