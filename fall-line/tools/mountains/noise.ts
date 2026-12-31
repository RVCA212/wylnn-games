/** Random numbers that belong to a place: the same place always gets the same one. */

const WAYS = 256;
const wayX = new Float32Array(WAYS);
const wayY = new Float32Array(WAYS);
for (let i = 0; i < WAYS; i += 1) {
  wayX[i] = Math.cos((i / WAYS) * Math.PI * 2);
  wayY[i] = Math.sin((i / WAYS) * Math.PI * 2);
}

export function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Smooth hills and hollows about one unit wide, from about -0.7 to 0.7. */
export function noise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hash(ix, iy, seed) & 255;
  const b = hash(ix + 1, iy, seed) & 255;
  const c = hash(ix, iy + 1, seed) & 255;
  const d = hash(ix + 1, iy + 1, seed) & 255;
  const na = wayX[a]! * fx + wayY[a]! * fy;
  const nb = wayX[b]! * (fx - 1) + wayY[b]! * fy;
  const nc = wayX[c]! * fx + wayY[c]! * (fy - 1);
  const nd = wayX[d]! * (fx - 1) + wayY[d]! * (fy - 1);
  const low = na + (nb - na) * u;
  return low + (nc + (nd - nc) * u - low) * v;
}

/** Noise with finer and finer noise on top. */
export function fractal(x: number, y: number, seed: number, octaves: number, gain = 0.5): number {
  let sum = 0;
  let size = 1;
  for (let i = 0; i < octaves; i += 1) {
    sum += noise(x, y, seed + i) * size;
    // Turned a little each time, so that the grids of the octaves do not line up.
    const nx = 1.62 * x + 1.18 * y;
    y = 1.62 * y - 1.18 * x;
    x = nx;
    size *= gain;
  }
  return sum;
}

/** Noise with sharp crests, from 0 to about 1. */
export function crests(x: number, y: number, seed: number, octaves: number, gain = 0.5): number {
  let sum = 0;
  let size = 1;
  let carry = 1;
  let most = 0;
  for (let i = 0; i < octaves; i += 1) {
    const crest = 1 - Math.min(1, Math.abs(noise(x, y, seed + i)) * 2.2);
    const sharp = crest * crest;
    sum += sharp * size * carry;
    most += size;
    carry = Math.min(1, sharp * 1.6);
    const nx = 1.62 * x + 1.18 * y;
    y = 1.62 * y - 1.18 * x;
    x = nx;
    size *= gain;
  }
  return sum / most;
}

/** Smooth random values in space, from 0 to 1. */
export function cloudy(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const w = fz * fz * (3 - 2 * fz);
  const low = seed + Math.imul(iz, 7919);
  const high = low + 7919;
  const a = hash(ix, iy, low);
  const b = hash(ix + 1, iy, low);
  const c = hash(ix, iy + 1, low);
  const d = hash(ix + 1, iy + 1, low);
  const e = hash(ix, iy, high);
  const f = hash(ix + 1, iy, high);
  const g = hash(ix, iy + 1, high);
  const h = hash(ix + 1, iy + 1, high);
  const ab = a + (b - a) * u;
  const cd = c + (d - c) * u;
  const ef = e + (f - e) * u;
  const gh = g + (h - g) * u;
  const below = ab + (cd - ab) * v;
  const above = ef + (gh - ef) * v;
  return (below + (above - below) * w) / 4294967295;
}

export const clamp = (value: number, low: number, high: number): number => (value < low ? low : value > high ? high : value);
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export function step(from: number, to: number, value: number): number {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}
