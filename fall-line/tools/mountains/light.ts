/** Sun, shade and the light of the sky on the land. */
import type { Rgb } from '../../src/world/light';
import { WIDE, blurred, resized, shared, smooth, type Grid } from './land';
import { clamp, step } from './noise';
import { floats, parallel, task } from './pool';

export interface Lit {
  n: number;
  height: Float32Array;
  /** Below this height a place is in the shade of something. */
  shade: Float32Array;
  /** Coarser grids: how much of the sky a place sees, and the light that the sunny slopes around it send. */
  m: number;
  open: Float32Array;
  bounce: Float32Array;
  /** Soft copies of the heights: what is lower than its surroundings holds snow. */
  soft: Float32Array;
  softer: Float32Array;
}

/** The shade of the land, from cell to cell away from the sun. */
function shadeOf(height: Float32Array, n: number, sun: Rgb): Float32Array {
  const cell = WIDE / n;
  const out = floats(n * n);
  const flat = Math.hypot(sun[0], sun[1]);
  const [ux, uy] = [sun[0] / flat, sun[1] / flat];
  const rise = sun[2] / flat;
  const alongX = Math.abs(ux) >= Math.abs(uy);
  const main = alongX ? ux : uy;
  const side = (alongX ? uy : ux) / Math.abs(main);
  const drop = (cell / Math.abs(main)) * rise;
  const dir = main > 0 ? 1 : -1;
  const at = alongX ? (a: number, b: number): number => b * n + a : (a: number, b: number): number => a * n + b;
  for (let k = 0; k < n; k += 1) {
    const a = dir > 0 ? n - 1 - k : k;
    const before = a + dir;
    for (let b = 0; b < n; b += 1) {
      if (k === 0) {
        out[at(a, b)] = -1e5;
        continue;
      }
      const from = b + side;
      const low = clamp(Math.floor(from), 0, n - 2);
      const t = clamp(from - low, 0, 1);
      const p = at(before, low);
      const q = at(before, low + 1);
      const top = Math.max(height[p]!, out[p]!) * (1 - t) + Math.max(height[q]!, out[q]!) * t;
      out[at(a, b)] = top - drop;
    }
  }
  return out;
}

const WAYS = 16;

const openness = task('openness', ({ height, n, out }: { height: Float32Array; n: number; out: Float32Array }, from, to) => {
  const cell = WIDE / n;
  for (let j = from; j < to; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const z = height[j * n + i]!;
      const gx = (height[j * n + Math.min(n - 1, i + 1)]! - height[j * n + Math.max(0, i - 1)]!) / (2 * cell);
      const gy = (height[Math.min(n - 1, j + 1) * n + i]! - height[Math.max(0, j - 1) * n + i]!) / (2 * cell);
      const l = 1 / Math.hypot(gx, gy, 1);
      let sum = 0;
      for (let k = 0; k < WAYS; k += 1) {
        const angle = ((k + 0.5) / WAYS) * Math.PI * 2;
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        let steepest = -3;
        for (let r = 1.2; r < 190; r *= 1.45) {
          const x = Math.round(i + dx * r);
          const y = Math.round(j + dy * r);
          if (x < 0 || y < 0 || x >= n || y >= n) break;
          const up = (height[y * n + x]! - z) / (Math.hypot(x - i, y - j) * cell);
          if (up > steepest) steepest = up;
        }
        const e = Math.atan(steepest);
        const s = Math.sin(e);
        const c = Math.cos(e);
        sum += Math.max(0, l * 0.5 * c * c + (-gx * dx - gy * dy) * l * 0.5 * (Math.PI / 2 - e - s * c));
      }
      out[j * n + i] = (sum * 2) / WAYS;
    }
  }
});

const thrown = task('thrown', ({ height, shade, n, out, sun }: { height: Float32Array; shade: Float32Array; n: number; out: Float32Array; sun: Rgb }, from, to) => {
  const cell = WIDE / n;
  for (let j = from; j < to; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const at = j * n + i;
      const gx = (height[j * n + Math.min(n - 1, i + 1)]! - height[j * n + Math.max(0, i - 1)]!) / (2 * cell);
      const gy = (height[Math.min(n - 1, j + 1) * n + i]! - height[Math.max(0, j - 1) * n + i]!) / (2 * cell);
      const l = 1 / Math.hypot(gx, gy, 1);
      const facing = Math.max(0, (-gx * sun[0] - gy * sun[1] + sun[2]) * l);
      out[at] = facing * step(-10, 10, height[at]! - shade[at]!);
    }
  }
});

export async function makeLit(grid: Grid, sun: Rgb): Promise<Lit> {
  const { n } = grid;
  const height = shared(grid.height);
  const shade = shadeOf(height, n, sun);
  const m = 1024;
  const coarse = await resized(height, n, m);
  const open = floats(m * m);
  await parallel(openness, { height: coarse, n: m, out: open }, m);
  const sunny = floats(m * m);
  await parallel(thrown, { height: coarse, shade: await resized(shade, n, m), n: m, out: sunny, sun }, m);
  const bounce = await blurred(sunny, m, 14);
  const cell = WIDE / n;
  const soft = await blurred(height, n, Math.max(1, Math.round(14 / cell)), 1);
  const softer = await blurred(height, n, Math.max(1, Math.round(60 / cell)), 1);
  return { n, height, shade, m, open, bounce, soft, softer };
}
