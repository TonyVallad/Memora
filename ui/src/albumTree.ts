import type { AlbumSummary } from "./api";

/** The album and every album under it. */
export function albumTreeIds(albums: AlbumSummary[], id: string): Set<string> {
  const ids = new Set([id]);
  const queue = [id];
  for (let current = queue.pop(); current !== undefined; current = queue.pop()) {
    for (const album of albums) {
      if (album.parentId !== current || ids.has(album.id)) continue;
      ids.add(album.id);
      queue.push(album.id);
    }
  }
  return ids;
}

/** Albums from the root down to `id`, included. Empty for the library root. */
export function albumTrail(albums: AlbumSummary[], id: string | null): AlbumSummary[] {
  const byId = new Map(albums.map((album) => [album.id, album]));
  const trail: AlbumSummary[] = [];
  let current = id === null ? undefined : byId.get(id);
  while (current && !trail.includes(current)) {
    trail.unshift(current);
    current = current.parentId === null ? undefined : byId.get(current.parentId);
  }
  return trail;
}
