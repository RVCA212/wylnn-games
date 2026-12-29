/**
 * Three more pictures for the renderer, painted by `make-course.mjs`.
 *
 * Shade (as large as the turf picture): red is how much sun reaches the ground past hills and trees, green how
 * much of the sky the ground sees (little in a bunker or under a tree), blue how the grass differs from place
 * to place, with 128 for "as usual".
 *
 * Detail (repeats): red is fine grass, green are clumps, blue is raked sand.
 * Noise (repeats): red are clouds, green and blue are the slopes of small waves.
 */
import { LAND } from '../src/course/layout';
import type { Land } from '../src/course/land';
import { clamp, smoothstep, swell } from '../src/course/math';
import { SUN } from '../src/course/sun';
import { PICTURE } from './bake';

const byte = (value: number): number => Math.round(clamp(value, 0, 1) * 255);

/** How far the shadow of a point one metre up falls, toward the east and the south. */
const CAST = { x: -SUN.x / SUN.y, z: -SUN.z / SUN.y };
const SUN_FLAT = Math.hypot(SUN.x, SUN.z);
const SUN_RISE = SUN.y / SUN_FLAT;

const AROUND = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4 + 0.3), Math.sin((i * Math.PI) / 4 + 0.3)] as const);

export function paintShade(land: Land): Uint8Array {
  const [width, height] = PICTURE;
  const sun = new Float32Array(width * height).fill(1);
  const sky = new Float32Array(width * height).fill(1);
  const dx = SUN.x / SUN_FLAT;
  const dz = SUN.z / SUN_FLAT;
  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      const x = LAND.x0 + ((px + 0.5) / width) * LAND.width;
      const z = LAND.z0 + ((py + 0.5) / height) * LAND.depth;
      const h = land.heightAt(x, z) + 0.06;
      // Toward the sun: does a hill stand in the way?
      let lit = 1;
      for (let far = 1.2; far < 170 && lit > 0; far *= 1.32) {
        const over = h + far * SUN_RISE - land.heightAt(x + dx * far, z + dz * far);
        lit = Math.min(lit, 0.5 + (over * 7) / far);
      }
      // All round: how high does the ground stand against the sky?
      let closed = 0;
      for (const [ax, az] of AROUND) {
        let steep = 0;
        for (const far of [1.4, 3.5, 8, 17]) steep = Math.max(steep, (land.heightAt(x + ax * far, z + az * far) - h) / far);
        closed += steep / Math.sqrt(1 + steep * steep);
      }
      const i = py * width + px;
      sun[i] = clamp(lit, 0, 1);
      sky[i] = clamp(1 - (closed / AROUND.length) * 1.5, 0.25, 1);
    }
  }

  // The trees: a pine throws the shadow of a cone, a cypress that of a flat crown.
  const pixel = LAND.width / width;
  for (const tree of land.trees) {
    const pine = tree.kind < 0.5;
    const low = tree.height * (pine ? 0.22 : 0.52);
    const layers = 7;
    const reach = tree.radius + 1.5;
    const tipX = tree.x + CAST.x * tree.height;
    const tipZ = tree.z + CAST.z * tree.height;
    const px0 = Math.max(0, Math.floor((Math.min(tree.x, tipX) - reach - LAND.x0) / pixel));
    const px1 = Math.min(width - 1, Math.ceil((Math.max(tree.x, tipX) + reach - LAND.x0) / pixel));
    const py0 = Math.max(0, Math.floor((Math.min(tree.z, tipZ) - reach - LAND.z0) / pixel));
    const py1 = Math.min(height - 1, Math.ceil((Math.max(tree.z, tipZ) + reach - LAND.z0) / pixel));
    for (let py = py0; py <= py1; py += 1) {
      for (let px = px0; px <= px1; px += 1) {
        const x = LAND.x0 + (px + 0.5) * pixel;
        const z = LAND.z0 + (py + 0.5) * pixel;
        // The ground here may be higher or lower than at the foot of the tree.
        const lift = land.heightAt(x, z) - tree.y;
        let cover = 0;
        for (let k = 0; k <= layers; k += 1) {
          const share = k / layers;
          const up = low + (tree.height - low) * share - lift;
          if (up < 0) continue;
          const wide = pine ? tree.radius * (1 - share * 0.94) : tree.radius * Math.sqrt(Math.max(0, 1 - (share * 2 - 1) ** 2)) * 1.02;
          const gap = Math.hypot(x - tree.x - CAST.x * up, z - tree.z - CAST.z * up) - wide;
          cover = Math.max(cover, 1 - smoothstep(-0.9, 0.5, gap));
        }
        // The trunk.
        const along = ((x - tree.x) * CAST.x + (z - tree.z) * CAST.z) / (CAST.x * CAST.x + CAST.z * CAST.z);
        if (along > 0 && along < low + 0.5 - lift) {
          const off = Math.hypot(x - tree.x - CAST.x * along, z - tree.z - CAST.z * along);
          cover = Math.max(cover, 1 - smoothstep(0.1, 0.75, off));
        }
        const i = py * width + px;
        sun[i] = Math.min(sun[i]!, 1 - 0.86 * cover);
        // Under the crown there is less sky.
        const under = 1 - smoothstep(tree.radius * 0.3, tree.radius * 1.25, Math.hypot(x - tree.x, z - tree.z));
        sky[i] = Math.min(sky[i]!, 1 - 0.5 * under);
      }
    }
  }

  const shade = new Uint8Array(width * height * 3);
  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      const x = LAND.x0 + ((px + 0.5) / width) * LAND.width;
      const z = LAND.z0 + ((py + 0.5) / height) * LAND.depth;
      const i = py * width + px;
      const patch = 0.5 + swell(x / 41, z / 41, 51) * 0.2 + swell(x / 13, z / 13, 52) * 0.14 + swell(x / 4.7, z / 4.7, 53) * 0.09;
      shade[i * 3] = byte(sun[i]!);
      shade[i * 3 + 1] = byte(sky[i]!);
      shade[i * 3 + 2] = byte(patch);
    }
  }
  return shade;
}

/** Noise from 0 to 1 that repeats after `period` units. */
function tile(x: number, y: number, period: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const corner = (cx: number, cy: number): number => {
    const wx = ((cx % period) + period) % period;
    const wy = ((cy % period) + period) % period;
    let h = Math.imul(wx, 374761393) ^ Math.imul(wy, 668265263) ^ Math.imul(seed, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const a = corner(ix, iy);
  const b = corner(ix + 1, iy);
  const c = corner(ix, iy + 1);
  const d = corner(ix + 1, iy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Several sizes of that noise on top of each other. `x` and `y` go from 0 to 1 across the picture. */
function cloudy(x: number, y: number, first: number, octaves: number, seed: number): number {
  let sum = 0;
  let weight = 0;
  let size = first;
  let strength = 1;
  for (let i = 0; i < octaves; i += 1) {
    sum += tile(x * size, y * size, size, seed + i * 7) * strength;
    weight += strength;
    size *= 2;
    strength *= 0.5;
  }
  return sum / weight;
}

function dice(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DETAIL_SIZE = 512;

export function paintDetail(): Uint8Array {
  const size = DETAIL_SIZE;
  const blades = new Float32Array(size * size);
  const roll = dice(77);
  // Blades of grass seen from above: many short strokes, lighter and darker.
  for (let n = 0; n < 26000; n += 1) {
    let x = roll() * size;
    let y = roll() * size;
    const angle = roll() * Math.PI * 2;
    const long = 3 + roll() * 9;
    const tone = (roll() - 0.45) * 0.9;
    const bend = (roll() - 0.5) * 0.25;
    let way = angle;
    for (let s = 0; s < long; s += 1) {
      const ix = ((Math.floor(x) % size) + size) % size;
      const iy = ((Math.floor(y) % size) + size) % size;
      blades[iy * size + ix]! += tone * (1 - s / long) * 0.8;
      x += Math.cos(way);
      y += Math.sin(way);
      way += bend;
    }
  }
  const out = new Uint8Array(size * size * 3);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = y * size + x;
      // A little of the neighbours, so that no pixel stands alone.
      const soft =
        (blades[i]! * 4 +
          blades[y * size + ((x + 1) % size)]! +
          blades[y * size + ((x + size - 1) % size)]! +
          blades[((y + 1) % size) * size + x]! +
          blades[((y + size - 1) % size) * size + x]!) /
        8;
      const u = x / size;
      const v = y / size;
      const clumps = cloudy(u, v, 6, 5, 11);
      const grain = roll();
      const ripple = Math.sin((v * 46 + cloudy(u, v, 4, 3, 31) * 5.5) * Math.PI * 2) * 0.5 + 0.5;
      out[i * 3] = byte(0.5 + soft * 0.42);
      out[i * 3 + 1] = byte(0.5 + (clumps - 0.5) * 1.9);
      out[i * 3 + 2] = byte(0.5 + (grain - 0.5) * 0.5 + (ripple - 0.5) * 0.34 + (cloudy(u, v, 8, 3, 41) - 0.5) * 0.3);
    }
  }
  return out;
}

export const NOISE_SIZE = 256;

export function paintNoise(): Uint8Array {
  const size = NOISE_SIZE;
  const out = new Uint8Array(size * size * 3);
  const wave = (u: number, v: number): number => cloudy(u, v, 5, 4, 91);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      const i = (y * size + x) * 3;
      const cloud = cloudy(u, v, 3, 6, 61);
      const e = 1 / size;
      out[i] = byte(0.5 + (cloud - 0.5) * 2.1);
      out[i + 1] = byte(0.5 + ((wave(u + e, v) - wave(u - e, v)) / (2 * e)) * 0.11);
      out[i + 2] = byte(0.5 + ((wave(u, v + e) - wave(u, v - e)) / (2 * e)) * 0.11);
    }
  }
  return out;
}
