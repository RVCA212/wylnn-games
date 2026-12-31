/**
 * The light on the mountain, as a picture seen from above: red is the sun that reaches a place and how it falls there, green is the sky
 * that it sees, and blue is the rock: 0 where snow lies on it, and from 0.35 to 1 for dark rock to bright rock.
 */
import type { Rgb } from '../../src/world/light';
import { clamp, clamp01, mix, step } from '../../src/math/numbers';
import { MASSIF } from '../../src/world/massif';
import { cloudy, noise } from '../mountains/noise';
import { bytes, floats, parallel, task } from '../mountains/pool';
import { CELL, LONG, WIDE, softened, xOf, yOf } from './land';

/** The shade of the land itself: below this height a place gets no sun. It goes from point to point, away from the light. */
export function shadeOf(height: Float32Array, sun: Rgb): Float32Array {
  const flat = Math.hypot(sun[0], sun[1]);
  const [ux, uy] = [sun[0] / flat, sun[1] / flat];
  const alongX = Math.abs(ux) >= Math.abs(uy);
  const [n, m] = alongX ? [WIDE, LONG] : [LONG, WIDE];
  const at = (a: number, b: number): number => (alongX ? b * WIDE + a : a * WIDE + b);
  const main = alongX ? ux : uy;
  const side = (alongX ? uy : ux) / Math.abs(main);
  const drop = (CELL / Math.abs(main)) * (sun[2] / flat);
  const out = new Float32Array(WIDE * LONG).fill(-1e4);
  for (let k = 1; k < n; k += 1) {
    const a = main > 0 ? n - 1 - k : k;
    for (let b = 0; b < m; b += 1) {
      const from = clamp(b + side, 0, m - 1.001);
      const low = Math.floor(from);
      const [p, q] = [at(a + Math.sign(main), low), at(a + Math.sign(main), low + 1)];
      out[at(a, b)] = mix(Math.max(height[p]!, out[p]!), Math.max(height[q]!, out[q]!), from - low) - drop;
    }
  }
  return out;
}

/** The sky that a place sees, for every fourth point. */
const openness = task('massif sky', ({ height, out }: { height: Float32Array; out: Float32Array }, from, to) => {
  for (let j = from; j < to; j += 1) {
    for (let i = 0; i < WIDE / 4; i += 1) {
      const [x, y] = [i * 4 + 2, j * 4 + 2];
      const z = height[y * WIDE + x]!;
      let sum = 0;
      for (let k = 0; k < 14; k += 1) {
        const [dx, dy] = [Math.cos((k / 14) * Math.PI * 2), Math.sin((k / 14) * Math.PI * 2)];
        let steepest = -0.2;
        for (let r = 3; r < 260; r *= 1.42) {
          const [a, b] = [Math.round(x + dx * r), Math.round(y + dy * r)];
          if (a < 0 || b < 0 || a >= WIDE || b >= LONG) break;
          steepest = Math.max(steepest, (height[b * WIDE + a]! - z) / (r * CELL));
        }
        sum += 1 - Math.max(-0.06, steepest / Math.hypot(1, steepest));
      }
      out[(j * WIDE) / 4 + i] = sum / 14;
    }
  }
});

export interface Painted {
  pixels: Uint8Array;
  /** How much of a place is bare rock, 0 to 1. */
  bare: Float32Array;
}

const paint = task(
  'massif paint',
  ({ height, soft, wide, shade, open, trees, pixels, bare, sun }: { height: Float32Array; soft: Float32Array; wide: Float32Array; shade: Float32Array; open: Float32Array; trees: Float32Array; pixels: Uint8Array; bare: Float32Array; sun: Rgb }, from, to) => {
    const slopeOf = (field: Float32Array, i: number, j: number, s: number): [number, number] => [
      (field[j * WIDE + Math.min(WIDE - 1, i + s)]! - field[j * WIDE + Math.max(0, i - s)]!) / (2 * s * CELL),
      (field[Math.min(LONG - 1, j + s) * WIDE + i]! - field[Math.max(0, j - s) * WIDE + i]!) / (2 * s * CELL),
    ];
    const [cw, ch] = [WIDE / 4, LONG / 4];
    for (let j = from; j < to; j += 1) {
      for (let i = 0; i < WIDE; i += 1) {
        const at = j * WIDE + i;
        const z = height[at]!;
        const [x, y] = [xOf(i), yOf(j)];
        const [gx, gy] = slopeOf(height, i, j, 1);
        const [sx, sy] = slopeOf(soft, i, j, 2);
        const [slope, around] = [Math.hypot(gx, gy), Math.hypot(sx, sy)];
        const hollow = (soft[at]! - z) / 2.4;
        const bowl = (wide[at]! - z) / 9;
        const patches = cloudy(x / 26, y / 26, z / 20, 301) + 0.6 * cloudy(x / 9, y / 9, z / 7, 302) + 0.4 * cloudy(x / 3.4, y / 3.4, z / 2.6, 303) - 1;
        // Snow lies where it is not too steep, in gullies more than on ribs.
        const holds = 1.62 - slope * 0.62 - around * 0.82 + clamp(hollow, -1, 1) * 0.3 + clamp(bowl, -1, 1) * 0.3 + patches * 0.5 + noise(x / 130, y / 130, 341) * 0.5 - step(70, 130, z) * 0.16 + step(-360, -480, z) * 0.34;
        const rock = step(0.1, -0.06, holds);
        bare[at] = rock;
        // Rock in level bands, darker where water runs down.
        const level = z / 3.1 + noise(x / 55, y / 55, 311) * 1.3 + noise(x / 11, y / 11, 312) * 0.3;
        const band = 0.5 + 0.5 * Math.sin(level * Math.PI * 2) * 0.6 + (cloudy(level * 1.7, 0.5, 0.5, 313) - 0.5) * 0.9;
        const grey = clamp01(0.42 + (band - 0.5) * 0.5 + (cloudy(x / 5, y / 5, z / 24, 314) - 0.5) * 0.5 + (cloudy(x / 60, y / 60, z / 40, 315) - 0.5) * 0.5);

        // The snow takes its shape from the wider land.
        const [nx, ny] = [mix(mix(gx, sx, 0.4), gx * 1.1, rock), mix(mix(gy, sy, 0.4), gy * 1.1, rock)];
        const l = 1 / Math.hypot(nx, ny, 1);
        const facing = (-nx * sun[0] - ny * sun[1] + sun[2]) * l;
        const falls = Math.max(facing, 0) * 0.82 + clamp01(facing * 0.5 + 0.25) * 0.18;
        const sunny = falls * step(-1.4, 1.1, z - shade[at]!) * (1 - trees[at]! * 0.94);
        const [u, v] = [clamp((i - 1.5) / 4, 0, cw - 1.001), clamp((j - 1.5) / 4, 0, ch - 1.001)];
        const [a, b] = [Math.floor(u), Math.floor(v)];
        const here = b * cw + a;
        const sky = mix(mix(open[here]!, open[here + 1]!, u - a), mix(open[here + cw]!, open[here + cw + 1]!, u - a), v - b) * (0.45 + 0.55 * l) * clamp(1 - hollow * 0.3, 0.4, 1.15) * (1 - trees[at]! * 0.12);
        pixels[at * 3] = Math.round(clamp01(sunny) * 255);
        pixels[at * 3 + 1] = Math.round(clamp01(sky) * 255);
        pixels[at * 3 + 2] = Math.round(rock * (0.35 + 0.65 * grey) * 255);
      }
    }
  },
);

/** `trees`: how deep the shadow of the trees is at a place, 0 to 1. Without a picture to make it only tells where the rock is bare. */
export async function paintMassif(height: Float32Array, shade: Float32Array, trees: Float32Array, sun: Rgb): Promise<Painted> {
  const open = floats((WIDE * LONG) / 16);
  await parallel(openness, { height, out: open }, LONG / 4);
  const [soft, wide] = [softened(height, 3, 1), softened(height, 13, 1)];
  const shared = (field: Float32Array): Float32Array => {
    const out = floats(field.length);
    out.set(field);
    return out;
  };
  const [pixels, bare] = [bytes(WIDE * LONG * 3), floats(WIDE * LONG)];
  await parallel(paint, { height, soft, wide, shade: shared(shade), open, trees: shared(trees), pixels, bare, sun }, LONG);
  return { pixels, bare };
}

export const spotOf = (x: number, y: number): number => clamp(Math.round((y - MASSIF.top) / CELL - 0.5), 0, LONG - 1) * WIDE + clamp(Math.round((x + MASSIF.side) / CELL - 0.5), 0, WIDE - 1);
