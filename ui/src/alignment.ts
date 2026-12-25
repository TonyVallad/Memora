import type { FaceView, VersionInfo } from "./api";

/** Where a version sits in the original's pixels. `scale` is original pixels per version pixel. */
export interface Placement {
  x: number;
  y: number;
  scale: number;
}

/** The shared canvas is the original. The image rectangle is this version inside it. */
export interface AlignFrame {
  canvasW: number;
  canvasH: number;
  imageX: number;
  imageY: number;
  imageW: number;
  imageH: number;
}

const STATUS_RANK: Record<string, number> = { confirmed: 3, suggested: 2, unknown: 1 };

/** Pixel size of the picture as it is shown, after EXIF orientation. */
export function orientedSize(version: VersionInfo): { w: number; h: number } | null {
  if (!version.width || !version.height) return null;
  const swap = version.orientation != null && version.orientation >= 5 && version.orientation <= 8;
  return swap ? { w: version.height, h: version.width } : { w: version.width, h: version.height };
}

export function referenceVersion(versions: VersionInfo[]): VersionInfo | null {
  return versions.find((version) => version.kind === "original") ?? versions[0] ?? null;
}

/** Stored placement. The original is the origin. Unaligned versions return null. */
export function placementOf(version: VersionInfo, reference: VersionInfo): Placement | null {
  if (version.kind === "verso") return null;
  if (version.id === reference.id) return { x: 0, y: 0, scale: 1 };
  if (version.alignScale > 0) {
    return { x: version.alignX, y: version.alignY, scale: version.alignScale };
  }
  return null;
}

export function frameFor(version: VersionInfo, reference: VersionInfo): AlignFrame | null {
  const canvas = orientedSize(reference);
  const image = orientedSize(version);
  if (!canvas || !image) return null;
  const place = placementOf(version, reference);
  if (!place) return null;
  return {
    canvasW: canvas.w,
    canvasH: canvas.h,
    imageX: place.x,
    imageY: place.y,
    imageW: image.w * place.scale,
    imageH: image.h * place.scale,
  };
}

/** Same framing when the aspects match; otherwise the version is centered and fitted. */
export function resetPlacement(version: VersionInfo, reference: VersionInfo): Placement {
  const image = orientedSize(version);
  const canvas = orientedSize(reference);
  if (!image || !canvas || image.w <= 0 || image.h <= 0) return { x: 0, y: 0, scale: 1 };
  const scaleX = canvas.w / image.w;
  const scaleY = canvas.h / image.h;
  if (Math.abs(scaleX - scaleY) / Math.max(scaleX, scaleY) < 0.03) {
    return { x: 0, y: 0, scale: (scaleX + scaleY) / 2 };
  }
  const scale = Math.min(scaleX, scaleY);
  return {
    x: (canvas.w - image.w * scale) / 2,
    y: (canvas.h - image.h * scale) / 2,
    scale,
  };
}

type Box = [number, number, number, number];

/** Same mapping as `project_box` in memora-core. */
function projectBox(
  box: Box,
  source: Placement,
  sourceW: number,
  sourceH: number,
  target: Placement,
  targetW: number,
  targetH: number,
): Box {
  const [x, y, w, h] = box;
  const sx = source.x + x * sourceW * source.scale;
  const sy = source.y + y * sourceH * source.scale;
  const sw = w * sourceW * source.scale;
  const sh = h * sourceH * source.scale;
  const denomX = targetW * target.scale;
  const denomY = targetH * target.scale;
  if (denomX <= 0 || denomY <= 0) return box;
  return [(sx - target.x) / denomX, (sy - target.y) / denomY, sw / denomX, sh / denomY];
}

function unitOverlap(box: Box): number {
  const [x, y, w, h] = box;
  if (w <= 0 || h <= 0) return 0;
  const overlapW = Math.min(x + w, 1) - Math.max(x, 0);
  const overlapH = Math.min(y + h, 1) - Math.max(y, 0);
  if (overlapW <= 0 || overlapH <= 0) return 0;
  return (overlapW * overlapH) / (w * h);
}

function iou(a: Box, b: Box): number {
  const overlapW = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]);
  const overlapH = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
  const overlap = Math.max(0, overlapW) * Math.max(0, overlapH);
  const area = a[2] * a[3] + b[2] * b[3] - overlap;
  return area <= 0 ? 0 : overlap / area;
}

/** Moves one stored box onto `target`. Null when the version is a verso or cannot be placed. */
export function boxOnVersion(
  box: { versionId: string; x: number; y: number; width: number; height: number },
  versions: VersionInfo[],
  target: VersionInfo,
): { x: number; y: number; width: number; height: number } | null {
  if (target.kind === "verso") return null;
  const reference = referenceVersion(versions);
  const source = versions.find((version) => version.id === box.versionId);
  const sourceSize = source ? orientedSize(source) : null;
  const targetSize = orientedSize(target);
  const sourcePlace = source && reference ? placementOf(source, reference) : null;
  const targetPlace = reference ? placementOf(target, reference) : null;
  if (!source || !sourceSize || !targetSize || !sourcePlace || !targetPlace) {
    return box.versionId === target.id
      ? { x: box.x, y: box.y, width: box.width, height: box.height }
      : null;
  }
  const projected = projectBox(
    [box.x, box.y, box.width, box.height],
    sourcePlace,
    sourceSize.w,
    sourceSize.h,
    targetPlace,
    targetSize.w,
    targetSize.h,
  );
  if (unitOverlap(projected) < 0.35) return null;
  return { x: projected[0], y: projected[1], width: projected[2], height: projected[3] };
}

/** Faces of the picture, moved onto `target` and collapsed when they are the same face. */
export function facesOnVersion(
  faces: FaceView[],
  versions: VersionInfo[],
  target: VersionInfo,
): FaceView[] {
  if (target.kind === "verso") return [];
  const reference = referenceVersion(versions);
  const targetSize = orientedSize(target);
  const targetPlace = reference ? placementOf(target, reference) : null;
  if (!reference || !targetSize || !targetPlace) {
    return faces.filter((face) => face.versionId === target.id);
  }
  const projected: FaceView[] = [];
  for (const face of faces) {
    const source = versions.find((version) => version.id === face.versionId);
    const sourceSize = source ? orientedSize(source) : null;
    const sourcePlace = source ? placementOf(source, reference) : null;
    if (!source || !sourceSize || !sourcePlace) {
      if (face.versionId === target.id) projected.push(face);
      continue;
    }
    const box = projectBox(
      [face.x, face.y, face.width, face.height],
      sourcePlace,
      sourceSize.w,
      sourceSize.h,
      targetPlace,
      targetSize.w,
      targetSize.h,
    );
    if (unitOverlap(box) < 0.35) continue;
    projected.push({
      ...face,
      versionId: target.id,
      x: box[0],
      y: box[1],
      width: box[2],
      height: box[3],
    });
  }
  projected.sort((a, b) => (STATUS_RANK[b.status] ?? 0) - (STATUS_RANK[a.status] ?? 0));
  const kept: FaceView[] = [];
  for (const face of projected) {
    const box: Box = [face.x, face.y, face.width, face.height];
    const duplicate = kept.some(
      (other) => iou(box, [other.x, other.y, other.width, other.height]) > 0.45,
    );
    if (duplicate) continue;
    kept.push(face);
  }
  return kept;
}
