/** Small helpers for directions and places in space. The world uses metres: x is to the right, y down the valley and z up. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const UP: Readonly<Vec3> = { x: 0, y: 0, z: 1 };

export function vec(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z };
}

export function copy(a: Readonly<Vec3>): Vec3 {
  return { x: a.x, y: a.y, z: a.z };
}

export function add(a: Readonly<Vec3>, b: Readonly<Vec3>): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub(a: Readonly<Vec3>, b: Readonly<Vec3>): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale(a: Readonly<Vec3>, k: number): Vec3 {
  return { x: a.x * k, y: a.y * k, z: a.z * k };
}

/** `a + b * k`. */
export function addScaled(a: Readonly<Vec3>, b: Readonly<Vec3>, k: number): Vec3 {
  return { x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k };
}

export function dot(a: Readonly<Vec3>, b: Readonly<Vec3>): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross(a: Readonly<Vec3>, b: Readonly<Vec3>): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

export function length(a: Readonly<Vec3>): number {
  return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
}

/** A vector of length 1 along `a`, or `fallback` when `a` has no length. */
export function normalize(a: Readonly<Vec3>, fallback: Readonly<Vec3> = UP): Vec3 {
  const size = length(a);
  if (size < 1e-9) return copy(fallback);
  return { x: a.x / size, y: a.y / size, z: a.z / size };
}

export function lerp(a: Readonly<Vec3>, b: Readonly<Vec3>, t: number): Vec3 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}

/** The part of `a` that lies in the plane with normal `n` (`n` has length 1). */
export function reject(a: Readonly<Vec3>, n: Readonly<Vec3>): Vec3 {
  const along = dot(a, n);
  return { x: a.x - n.x * along, y: a.y - n.y * along, z: a.z - n.z * along };
}

/** Turns `a` by `angle` radians around `axis` (length 1), counterclockwise when the axis points at the viewer. */
export function rotateAround(a: Readonly<Vec3>, axis: Readonly<Vec3>, angle: number): Vec3 {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const along = dot(a, axis) * (1 - cos);
  const side = cross(axis, a);
  return {
    x: a.x * cos + side.x * sin + axis.x * along,
    y: a.y * cos + side.y * sin + axis.y * along,
    z: a.z * cos + side.z * sin + axis.z * along,
  };
}
