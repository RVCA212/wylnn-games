/** Small helpers for the flat map of the course: x goes east, z goes south, both in metres. */

export interface Vec2 {
  x: number;
  z: number;
}

export const DEG = Math.PI / 180;
export const YARD = 0.9144;
export const FOOT = 0.3048;

export function clamp(value: number, low: number, high: number): number {
  return value < low ? low : value > high ? high : value;
}

export function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** 0 at `from`, 1 at `to`, and smooth in between. `from` may be the larger one. */
export function smoothstep(from: number, to: number, value: number): number {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

/** The value of a line through the points `[at, value]`, which are in rising order of `at`. Flat beyond its ends. */
export function along(points: ReadonlyArray<readonly [number, number]>, at: number): number {
  const first = points[0]!;
  if (at <= first[0]) return first[1];
  for (let i = 1; i < points.length; i += 1) {
    const b = points[i]!;
    if (at <= b[0]) {
      const a = points[i - 1]!;
      return mix(a[1], b[1], (at - a[0]) / (b[0] - a[0] || 1));
    }
  }
  return points[points.length - 1]![1];
}

/** A number from 0 to 1 that is always the same for the same corner of a grid. */
function corner(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth noise from 0 to 1. One hill and one valley fit into about two units. */
export function noise(x: number, z: number, seed = 0): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = corner(ix, iz, seed);
  const b = corner(ix + 1, iz, seed);
  const c = corner(ix, iz + 1, seed);
  const d = corner(ix + 1, iz + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Smooth hills and valleys from about -1 to 1. Unlike `noise` it has no liking for straight lines along the grid. */
export function swell(x: number, z: number, seed = 0): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const lean = (cx: number, cz: number, dx: number, dz: number): number => {
    const angle = corner(cx, cz, seed) * Math.PI * 2;
    return Math.cos(angle) * dx + Math.sin(angle) * dz;
  };
  const a = lean(ix, iz, fx, fz);
  const b = lean(ix + 1, iz, fx - 1, fz);
  const c = lean(ix, iz + 1, fx, fz - 1);
  const d = lean(ix + 1, iz + 1, fx - 1, fz - 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.5;
}

/** Numbers from 0 to 1, the same every time for the same seed. */
export function dice(seed: number): () => number {
  let state = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How far the point is from the piece of line from a to b, and how far along it the nearest point is, from 0 to 1. */
export function toSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): { far: number; t: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return { far: Math.hypot(px - ax - dx * t, pz - az - dz * t), t };
}

/** Whether a point is inside a closed outline, given as x and z in turn. */
export function inside(outline: ArrayLike<number>, px: number, pz: number): boolean {
  let within = false;
  const count = outline.length / 2;
  for (let i = 0, j = count - 1; i < count; j = i, i += 1) {
    const xi = outline[i * 2]!;
    const zi = outline[i * 2 + 1]!;
    const xj = outline[j * 2]!;
    const zj = outline[j * 2 + 1]!;
    if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) within = !within;
  }
  return within;
}

/** How far a point is inside a closed outline: above 0 inside, below 0 outside. */
export function insideBy(outline: ArrayLike<number>, px: number, pz: number): number {
  let nearest = Infinity;
  const count = outline.length / 2;
  for (let i = 0, j = count - 1; i < count; j = i, i += 1) {
    const { far } = toSegment(px, pz, outline[j * 2]!, outline[j * 2 + 1]!, outline[i * 2]!, outline[i * 2 + 1]!);
    if (far < nearest) nearest = far;
  }
  return inside(outline, px, pz) ? nearest : -nearest;
}

/** A smooth closed curve through the given points, as x and z in turn, `steps` pieces for each point. */
export function roundOutline(points: ReadonlyArray<readonly [number, number]>, steps = 6): Float32Array {
  const count = points.length;
  const out = new Float32Array(count * steps * 2);
  for (let i = 0; i < count; i += 1) {
    const p0 = points[(i + count - 1) % count]!;
    const p1 = points[i]!;
    const p2 = points[(i + 1) % count]!;
    const p3 = points[(i + 2) % count]!;
    for (let k = 0; k < steps; k += 1) {
      const t = k / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      for (const axis of [0, 1] as const) {
        out[(i * steps + k) * 2 + axis] =
          0.5 * (2 * p1[axis] + (-p0[axis] + p2[axis]) * t + (2 * p0[axis] - 5 * p1[axis] + 4 * p2[axis] - p3[axis]) * t2 + (-p0[axis] + 3 * p1[axis] - 3 * p2[axis] + p3[axis]) * t3);
      }
    }
  }
  return out;
}

/** A smooth open curve through the given points, as x and z in turn. */
export function roundLine(points: ReadonlyArray<readonly [number, number]>, steps = 6): Float32Array {
  const count = points.length;
  const out: number[] = [];
  for (let i = 0; i + 1 < count; i += 1) {
    const p0 = points[Math.max(0, i - 1)]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[Math.min(count - 1, i + 2)]!;
    for (let k = 0; k < steps; k += 1) {
      const t = k / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      for (const axis of [0, 1] as const) {
        out.push(0.5 * (2 * p1[axis] + (-p0[axis] + p2[axis]) * t + (2 * p0[axis] - 5 * p1[axis] + 4 * p2[axis] - p3[axis]) * t2 + (-p0[axis] + 3 * p1[axis] - 3 * p2[axis] + p3[axis]) * t3));
      }
    }
  }
  const last = points[count - 1]!;
  out.push(last[0], last[1]);
  return new Float32Array(out);
}
