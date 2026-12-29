/**
 * The light on the snow of a run, as a picture seen from above: red is the sun that reaches a place,
 * green is the sky that it sees, and blue are the tracks that others have left.
 */
import type { Rgb } from '../../src/world/light';
import { clamp, clamp01, step } from '../../src/math/numbers';
import { groundAt, type Ground } from '../../src/world/ground';
import { ROCK } from '../../src/world/place';
import { AFTER, BEFORE, HALF } from '../../src/world/runs';
import { hash, noise } from '../mountains/noise';
import type { Tree } from './plant';

export const LIGHT_WIDE = 512;
export const LIGHT_LONG = 4096;

export function shine(ground: Ground, trees: readonly Tree[], rocks: Float32Array, sun: Rgb): Uint8Array {
  const { plan } = ground.course;
  const long = plan.long + BEFORE + AFTER;
  const [w, h] = [LIGHT_WIDE, LIGHT_LONG];
  const [px, py] = [(2 * HALF) / w, long / h];
  const height = new Float32Array(w * h);
  const spot = { z: 0, gx: 0, gy: 0 };
  for (let j = 0; j < h; j += 1) for (let i = 0; i < w; i += 1) height[j * w + i] = groundAt(ground, (i + 0.5) * px - HALF, (j + 0.5) * py - BEFORE, spot).z;

  // Houses and rocks throw their shade like a hill of the same height, but the snow under them stays where it is.
  const solid = Float32Array.from(height);
  const raise = (x: number, y: number, reach: number, top: (dx: number, dy: number) => number): void => {
    for (let j = Math.max(0, Math.floor((y - reach + BEFORE) / py)); j <= Math.min(h - 1, (y + reach + BEFORE) / py); j += 1) {
      for (let i = Math.max(0, Math.floor((x - reach + HALF) / px)); i <= Math.min(w - 1, (x + reach + HALF) / px); i += 1) {
        const here = j * w + i;
        solid[here] = Math.max(solid[here]!, top((i + 0.5) * px - HALF - x, (j + 0.5) * py - BEFORE - y));
      }
    }
  };
  for (const { at, side, turn, size = 1 } of plan.huts) {
    const x = ground.course.way(at) + side;
    const foot = groundAt(ground, x, at, spot).z;
    const [c, s] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
    raise(x, at, 9 * size, (dx, dy) => {
      const [r, f] = [Math.abs(dx * c + dy * s), Math.abs(dx * s - dy * c)];
      return r < 5.4 * size && f < 5 * size ? foot + (5.9 - 0.5 * r) * size : -1e4;
    });
  }
  for (let k = 0; k < rocks.length; k += ROCK) {
    const [x, y, z, size] = [rocks[k]!, rocks[k + 1]!, rocks[k + 2]!, rocks[k + 3]!];
    raise(x, y, size, (dx, dy) => z + size * 0.95 * Math.sqrt(Math.max(0, 1 - (dx * dx + dy * dy) / (size * size * 0.9))));
  }

  // ---- The sun. The shade of the snow itself goes from cell to cell, away from the light.
  const flat = Math.hypot(sun[0], sun[1]);
  const [ux, uy] = [sun[0] / flat, sun[1] / flat];
  const rise = sun[2] / flat;
  const sunny = new Float32Array(w * h).fill(1);
  const shade = new Float32Array(w * h).fill(-1e4);
  const alongX = Math.abs(ux) / px >= Math.abs(uy) / py;
  const [n, m] = alongX ? [w, h] : [h, w];
  const at = (a: number, b: number): number => (alongX ? b * w + a : a * w + b);
  const main = alongX ? ux / px : uy / py;
  const side = (alongX ? uy / py : ux / px) / Math.abs(main);
  const dir = main > 0 ? 1 : -1;
  for (let k = 1; k < n; k += 1) {
    const a = dir > 0 ? n - 1 - k : k;
    for (let b = 0; b < m; b += 1) {
      const from = clamp(b + side, 0, m - 1.001);
      const low = Math.floor(from);
      const t = from - low;
      const p = at(a + dir, low);
      const q = at(a + dir, low + 1);
      const top = Math.max(solid[p]!, shade[p]!) * (1 - t) + Math.max(solid[q]!, shade[q]!) * t - rise / Math.abs(main);
      const here = at(a, b);
      shade[here] = top;
      sunny[here] = step(-0.16, 0.1, height[here]! - top);
    }
  }
  // Each tree throws the shadow of a slim, ragged cone.
  for (const tree of trees) {
    const wide = tree.high * 0.17 + 0.5;
    const reach = Math.min(150, (tree.high + 14) / rise);
    const steps = Math.ceil(reach / 0.3);
    const seed = (tree.own * 9999) | 0;
    for (let k = 0; k < steps; k += 1) {
      const far = k * 0.3;
      const soft = 0.12 + far * 0.012;
      for (let off = -wide - soft; off <= wide + soft; off += 0.3) {
        const x = tree.x - ux * far - uy * off;
        const y = tree.y - uy * far + ux * off;
        const i = Math.round((x + HALF) / px - 0.5);
        const j = Math.round((y + BEFORE) / py - 0.5);
        if (i < 0 || j < 0 || i >= w || j >= h) continue;
        const here = j * w + i;
        const up = height[here]! + far * rise - tree.z;
        if (up < 0 || up > tree.high) continue;
        const share = up / tree.high;
        const tiers = 0.72 + 0.4 * (1 - ((share * 8.5 + tree.own) % 1)) + 0.2 * noise(up * 1.7, off > 0 ? 3 : 7, seed);
        const radius = share < 0.06 ? 0.2 : (wide - 0.35) * (1 - share) ** 0.85 * tiers + 0.06;
        const dark = step(radius + soft, radius - soft, Math.abs(off)) * 0.94;
        if (1 - dark < sunny[here]!) sunny[here] = 1 - dark;
      }
    }
  }

  // ---- The sky, on a coarser grid.
  const [cw, ch] = [w >> 2, h >> 2];
  const open = new Float32Array(cw * ch);
  const cx = px * 4;
  const cy = py * 4;
  for (let j = 0; j < ch; j += 1) {
    for (let i = 0; i < cw; i += 1) {
      const z = height[(j * 4 + 2) * w + i * 4 + 2]!;
      let sum = 0;
      for (let k = 0; k < 12; k += 1) {
        const dx = Math.cos((k / 12) * Math.PI * 2);
        const dy = Math.sin((k / 12) * Math.PI * 2);
        let steepest = -0.2;
        for (let r = 1.4; r < 44; r *= 1.5) {
          const a = Math.round((i * 4 + 2) + (dx * r) / px);
          const b = Math.round((j * 4 + 2) + (dy * r) / py);
          if (a < 0 || b < 0 || a >= w || b >= h) break;
          steepest = Math.max(steepest, (height[b * w + a]! - z) / r);
        }
        const s = steepest / Math.hypot(1, steepest);
        sum += 1 - Math.max(-0.06, s);
      }
      open[j * cw + i] = sum / 12;
    }
  }
  for (const tree of trees) {
    const reach = 7;
    for (let b = Math.floor((tree.y + BEFORE - reach) / cy); b <= (tree.y + BEFORE + reach) / cy; b += 1) {
      for (let a = Math.floor((tree.x + HALF - reach) / cx); a <= (tree.x + HALF + reach) / cx; a += 1) {
        if (a < 0 || b < 0 || a >= cw || b >= ch) continue;
        const d = Math.hypot((a + 0.5) * cx - HALF - tree.x, (b + 0.5) * cy - BEFORE - tree.y);
        const here = b * cw + a;
        open[here] = open[here]! * (1 - 0.5 * Math.exp(-((d / 1.6) ** 2)) - 0.24 * Math.exp(-((d / 4.4) ** 2)));
      }
    }
  }

  // Rocks and houses hide a part of the sky from the snow next to them.
  const hide = (x: number, y: number, size: number, strong: number): void => {
    const reach = size * 2.6;
    for (let b = Math.max(0, Math.floor((y + BEFORE - reach) / cy)); b <= Math.min(ch - 1, (y + BEFORE + reach) / cy); b += 1) {
      for (let a = Math.max(0, Math.floor((x + HALF - reach) / cx)); a <= Math.min(cw - 1, (x + HALF + reach) / cx); a += 1) {
        const d = Math.hypot((a + 0.5) * cx - HALF - x, (b + 0.5) * cy - BEFORE - y) / size;
        open[b * cw + a] = open[b * cw + a]! * (1 - strong * Math.exp(-((d / 1.25) ** 4)));
      }
    }
  };
  for (let k = 0; k < rocks.length; k += ROCK) hide(rocks[k]!, rocks[k + 1]!, rocks[k + 3]!, 0.5);
  for (const { at, side, size = 1 } of plan.huts) hide(ground.course.way(at) + side, at, 5 * size, 0.55);

  // ---- Tracks of the others: long, even turns in the soft snow beside the piste, as deep as a board.
  const track = new Float32Array(w * h);
  for (let k = 0; k < 16; k += 1) {
    const r = (n2: number): number => (hash(k, n2, plan.seed + 700) & 4095) / 4095;
    const from = r(1) * plan.long * 0.85;
    const until = from + 160 + r(2) * 420;
    const hand = r(3) < 0.5 ? -1 : 1;
    const lane = 7 + r(4) * 20;
    const swing = 2.4 + r(5) * 3.4;
    const beat = 17 + r(6) * 14;
    for (let y = from; y < until; y += 0.2) {
      const phase = (y / beat) * Math.PI * 2 + 2 * noise(y / 90, 0.5, k + 300);
      const x = ground.course.way(y) + hand * (ground.course.wide(y) + lane + 5 * noise(y / 120, 1.5, k + 320)) + Math.sin(phase) * swing;
      const deep = 0.6 + 0.4 * Math.abs(Math.cos(phase));
      const fade = step(from, from + 25, y) * step(until, until - 25, y);
      const [u, v] = [(x + HALF) / px - 0.5, (y + BEFORE) / py - 0.5];
      for (let j = Math.ceil(v - 2); j <= v + 2; j += 1) {
        for (let i = Math.ceil(u - 2); i <= u + 2; i += 1) {
          if (i < 0 || j < 0 || i >= w || j >= h) continue;
          const d = Math.hypot((i - u) * px, (j - v) * py);
          track[j * w + i] = Math.max(track[j * w + i]!, deep * fade * Math.exp(-((d / 0.42) ** 2)));
        }
      }
    }
  }

  const out = new Uint8Array(w * h * 3);
  for (let j = 0; j < h; j += 1) {
    for (let i = 0; i < w; i += 1) {
      const here = j * w + i;
      const u = clamp((i - 1.5) / 4, 0, cw - 1.001);
      const v = clamp((j - 1.5) / 4, 0, ch - 1.001);
      const [a, b] = [u | 0, v | 0];
      const [s, t] = [u - a, v - b];
      const sky = (open[b * cw + a]! * (1 - s) + open[b * cw + a + 1]! * s) * (1 - t) + (open[(b + 1) * cw + a]! * (1 - s) + open[(b + 1) * cw + a + 1]! * s) * t;
      out[here * 3] = Math.round(clamp01(sunny[here]!) * 255);
      out[here * 3 + 1] = Math.round(clamp01(sky) * 255);
      out[here * 3 + 2] = Math.round(clamp01(track[here]!) * 255);
    }
  }
  return out;
}
