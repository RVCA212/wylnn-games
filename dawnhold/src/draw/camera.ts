/**
 * The camera: which part of the map is on screen, and how large.
 *
 * The map is seen from the south-east and from above, as in the old strategy
 * games: a tile is a diamond, wider than it is high, and what stands on the map
 * rises straight up the screen (see RISE in mesh.ts). `x` and `y` are the map
 * position in the middle of the screen; `zoom` is how many points on screen half
 * the width of a tile is.
 */
export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export const MIN_ZOOM = 14;
export const MAX_ZOOM = 64;

/**
 * How high above the ground the viewer is, as an angle. At 90 degrees the map is
 * seen from straight above; the lower it is, the more the sides of things show.
 */
export const VIEW_ANGLE = (40 * Math.PI) / 180;
/**
 * How far down the flat picture of the map one tile to the east or to the south
 * goes. A circle on the ground is an oval there, and this is its height for a
 * width of 1.
 */
export const DOWN = Math.sin(VIEW_ANGLE);

/**
 * Where a map position is on the flat picture of the map, in which a tile is 2
 * wide and 2 * DOWN high: east is to the lower right, south to the lower left.
 */
export const flatX = (x: number, y: number): number => x - y;
export const flatY = (x: number, y: number): number => (x + y) * DOWN;

export function clampCamera(camera: Camera, mapSize: number): void {
  camera.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, camera.zoom));
  camera.x = Math.min(mapSize, Math.max(0, camera.x));
  camera.y = Math.min(mapSize, Math.max(0, camera.y));
}

/** How far apart two points on the ground are when they are (dx, dy) points apart on screen. */
function onGround(camera: Camera, dx: number, dy: number): { x: number; y: number } {
  const across = dx / camera.zoom;
  const down = dy / camera.zoom / DOWN;
  return { x: (down + across) / 2, y: (down - across) / 2 };
}

/** The map position on the ground under a point on screen. */
export function toWorld(camera: Camera, width: number, height: number, screenX: number, screenY: number): { x: number; y: number } {
  const from = onGround(camera, screenX - width / 2, screenY - height / 2);
  return { x: camera.x + from.x, y: camera.y + from.y };
}

/** Where a map position on the ground is on screen. */
export function toScreen(camera: Camera, width: number, height: number, x: number, y: number): { x: number; y: number } {
  return {
    x: flatX(x - camera.x, y - camera.y) * camera.zoom + width / 2,
    y: flatY(x - camera.x, y - camera.y) * camera.zoom + height / 2,
  };
}

/** Moves the camera by a drag of (dx, dy) points: the map follows the finger. */
export function panBy(camera: Camera, dx: number, dy: number, mapSize: number): void {
  const by = onGround(camera, dx, dy);
  camera.x -= by.x;
  camera.y -= by.y;
  clampCamera(camera, mapSize);
}

/** Zooms by `factor` so that the map position under (screenX, screenY) stays under it. */
export function zoomAt(camera: Camera, width: number, height: number, screenX: number, screenY: number, factor: number, mapSize: number): void {
  const before = toWorld(camera, width, height, screenX, screenY);
  camera.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, camera.zoom * factor));
  const from = onGround(camera, screenX - width / 2, screenY - height / 2);
  camera.x = before.x - from.x;
  camera.y = before.y - from.y;
  clampCamera(camera, mapSize);
}
