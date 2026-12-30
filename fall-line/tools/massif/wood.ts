/** The trees on the mountain round the slope: thick woods with clearings and white lanes between them, thinner and lower up to the rocks. */
import { clamp01, step } from '../../src/math/numbers';
import type { Rgb } from '../../src/world/light';
import { MASSIF } from '../../src/world/massif';
import { AFTER, BEFORE, HALF, type RunPlan } from '../../src/world/runs';
import { fractal, hash, noise } from '../mountains/noise';
import { CELL, LONG, WIDE } from './land';
import { spotOf } from './paint';

export interface Tree {
  x: number;
  y: number;
  z: number;
  high: number;
  kind: number;
  own: number;
  dark: number;
}

const GRID = 8.2;

export function plantMassif(plan: RunPlan, height: Float32Array, bare: Float32Array, shade: Float32Array): Tree[] {
  const trees: Tree[] = [];
  const end = plan.long + AFTER;
  for (let j = Math.ceil(-190 / GRID); j < (MASSIF.low - 30) / GRID; j += 1) {
    for (let i = Math.ceil(-(MASSIF.side - 30) / GRID); i <= (MASSIF.side - 30) / GRID; i += 1) {
      const h = hash(i, j, plan.seed * 37 + 11);
      const x = (i + ((h & 1023) / 1023 - 0.5) * 0.95) * GRID;
      const y = (j + (((h >>> 10) & 1023) / 1023 - 0.5) * 0.95) * GRID;
      const luck = (h >>> 20) / 4095;
      const beside = Math.max(Math.abs(x) - HALF, -BEFORE - y, y - end);
      if (beside < 1.5) continue;
      const at = spotOf(x, y);
      const z = height[at]!;
      if (bare[at]! > 0.3 || z < -770) continue;
      const slope = Math.hypot(height[at + 3]! - height[at - 3]!, height[at + 3 * WIDE]! - height[at - 3 * WIDE]!) / (6 * CELL);
      if (slope > 1.02) continue;
      // Avalanches keep some lanes free: long ones, straight down.
      const lane = Math.abs(noise(x / 92 + 0.35 * noise(y / 240, 3.5, 71), y / 620, 72));
      const group = fractal(x / 105, y / 120, 73, 3, 0.55);
      const crest = step(-2, 26, z + 12 * noise(x / 60, y / 60, 74));
      const thick = clamp01((0.36 + group * 1.9 + step(-60, -420, z) * 0.2) * step(0.03, 0.13, lane) - crest * 1.1 - Math.max(0, slope - 0.62) * 1.1);
      // Next to the slope they are as thick as on it: nobody sees where it ends.
      const near = step(46, 8, beside) * step(24, -6, z);
      if (luck > Math.max(thick, near * 0.8) * 0.9) continue;
      const own = (hash(j, i, plan.seed + 5) & 4095) / 4095;
      const high = (10.5 + 9.5 * own ** 1.3) * (1 - 0.42 * step(-60, 14, z));
      trees.push({ x, y, z, high, kind: hash(i, j, 77) % 3, own, dark: clamp01((shade[at]! - z) / high) });
    }
  }
  return trees.sort((a, b) => a.y - b.y);
}

/** The shadows of the trees on the snow: each one is that of a full, ragged cone. */
export function shadowsOf(trees: readonly Tree[], height: Float32Array, sun: Rgb): Float32Array {
  const out = new Float32Array(WIDE * LONG);
  const flat = Math.hypot(sun[0], sun[1]);
  const [ux, uy] = [sun[0] / flat, sun[1] / flat];
  const rise = sun[2] / flat;
  for (const tree of trees) {
    const wide = tree.high * 0.165 + 0.4;
    // The long shadows of the low sun would leave no snow in the light: from far away one sees better without their ends.
    for (let far = 0; far < 60; far += 0.8) {
      for (let off = -wide - 0.8; off <= wide + 0.8; off += 0.8) {
        const [i, j] = [Math.round((tree.x - ux * far - uy * off + MASSIF.side) / CELL - 0.5), Math.round((tree.y - uy * far + ux * off - MASSIF.top) / CELL - 0.5)];
        if (i < 0 || j < 0 || i >= WIDE || j >= LONG) continue;
        const here = j * WIDE + i;
        const share = (height[here]! + far * rise - tree.z) / tree.high;
        if (share < 0 || share > 1) continue;
        const reach = wide * (1 - share) ** 0.68;
        out[here] = Math.max(out[here]!, step(reach + 0.9, reach - 0.7, Math.abs(off)) * step(60, 24, far));
      }
    }
  }
  return out;
}
