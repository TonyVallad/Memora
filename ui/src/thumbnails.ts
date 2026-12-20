import { convertFileSrc } from "@tauri-apps/api/core";

/** Must match `thumbnail_path` in `memora-core/src/thumbnails.rs`. */
export function thumbnailUrl(thumbnailsDir: string, id: string): string {
  if (!thumbnailsDir || !id) return "";
  const sep = thumbnailsDir.includes("\\") ? "\\" : "/";
  return convertFileSrc([thumbnailsDir, id.slice(0, 2), `${id}.jpg`].join(sep));
}

/** Full picture. `relativePath` uses `/`, as stored in the library index. */
export function pictureUrl(libraryPath: string, relativePath: string): string {
  if (!libraryPath || !relativePath) return "";
  const sep = libraryPath.includes("\\") ? "\\" : "/";
  return convertFileSrc([libraryPath, ...relativePath.split("/")].join(sep));
}
