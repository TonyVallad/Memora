export interface NormBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * A window around `box` that is square on screen and stays inside the picture.
 * `imageAspect` is width / height. `margin` above 1 shows more of the picture
 * around the face instead of stretching the crop.
 */
export function faceWindow(box: NormBox, imageAspect: number, margin: number): NormBox {
  const aspect = imageAspect > 0 ? imageAspect : 1;
  const zoom = Math.min(3, Math.max(1, margin));
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  const wantWidth = Math.max(box.width * zoom, 0.001);
  const wantHeight = Math.max(box.height * zoom, 0.001);
  // A square of pixels needs normalized height = width × (image width / image height).
  let width = Math.max(wantWidth, wantHeight / aspect);
  let height = width * aspect;
  if (width > 1 || height > 1) {
    const scale = Math.min(1 / width, 1 / height);
    width *= scale;
    height *= scale;
  }
  const x = Math.min(Math.max(centerX - width / 2, 0), 1 - width);
  const y = Math.min(Math.max(centerY - height / 2, 0), 1 - height);
  return { x, y, width, height };
}
