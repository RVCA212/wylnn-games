/** Where the trees of a run stand. */
import { through } from '../../src/world/curve';
import { clamp01, step } from '../../src/math/numbers';
import { heightAt, type Ground } from '../../src/world/ground';
import type { Rgb } from '../../src/world/light';
import { BEFORE, HALF } from '../../src/world/runs';
import { hash, noise } from '../mountains/noise';

export interface Tree {
  x: number;
  y: number;
  z: number;
  /** In metres. */
  high: number;
  /** One of the pictures of a tree. */
  kind: number;
  /** 0 to 1, for small differences. */
  own: number;
  /** The share of the tree, from the snow up, that the sun does not reach. */
  dark: number;
}

/** How many pictures of trees there are, see `tools/trees/grow.ts`. */
const KINDS = 3;

export function plantTrees(ground: Ground): Tree[] {
  const { course } = ground;
  const { plan } = course;
  const left = through(plan.leftWoods);
  const right = through(plan.rightWoods);
  const trees: Tree[] = [];
  const near = new Map<number, Tree[]>();
  const cell = 3.1;
  const from = Math.ceil((-BEFORE + 6) / cell);
  const to = Math.floor((plan.long + 100) / cell);
  for (let j = from; j <= to; j += 1) {
    for (let i = Math.ceil(-(HALF - 8) / cell); i <= (HALF - 8) / cell; i += 1) {
      const h = hash(i, j, plan.seed * 31 + 7);
      const x = (i + ((h & 1023) / 1023 - 0.5) * 0.95) * cell;
      const y = (j + (((h >>> 10) & 1023) / 1023 - 0.5) * 0.95) * cell;
      const luck = (h >>> 20) / 4095;
      const side = x - course.way(y);
      const out = Math.abs(side) - course.wide(y);
      // Behind the finish the run ends at a wood.
      const end = step(plan.long + 60, plan.long + 72, y);
      if (out < 4.5 && end < 0.5) continue;
      if (plan.lift !== undefined && Math.abs(x - plan.lift) < 5.5) continue;
      if (Math.abs(y) < 16 && Math.abs(side) < 26) continue;
      if (y > plan.long - 8 && Math.abs(side) < 34 && end < 0.5) continue;
      const wood = Math.max(side < 0 ? left(y) : right(y), end * 0.96);
      // They stand in groups, thicker away from the piste, and here and there one alone.
      const group = step(-0.12, 0.3, noise(x / 24, y / 27, plan.seed + 90) + (wood - 0.5) * 0.5);
      const thick = wood * (0.12 + 0.88 * group) * (0.35 + 0.65 * Math.max(step(4, 18, out), end));
      if (luck > thick * 0.62) continue;
      const own = (hash(j, i, plan.seed + 5) & 4095) / 4095;
      const edge = step(22, 5, out);
      const high = (8.5 + 8 * own ** 1.5) * (1 - 0.32 * edge * (1 - own)) * (0.86 + 0.28 * group);
      const key = Math.floor(y / 8) * 1000 + Math.floor(x / 8);
      let close = false;
      for (let b = -1; b <= 1 && !close; b += 1) {
        for (let a = -1; a <= 1 && !close; a += 1) {
          for (const other of near.get(key + b * 1000 + a) ?? []) if (Math.hypot(other.x - x, other.y - y) < 1.5 + (other.high + high) * 0.055) close = true;
        }
      }
      if (close) continue;
      const tree: Tree = { x, y, z: heightAt(ground, x, y) - 0.15, high, kind: hash(i, j, 77) % KINDS, own, dark: 0 };
      trees.push(tree);
      const list = near.get(key);
      if (list) list.push(tree);
      else near.set(key, [tree]);
    }
  }
  return trees.sort((a, b) => a.y - b.y);
}

/** Finds out how far up each tree is in the shade: of the land, and of the trees between it and the sun. */
export function shadeTrees(ground: Ground, trees: readonly Tree[], sun: Rgb): void {
  const flat = Math.hypot(sun[0], sun[1]);
  const [ux, uy] = [sun[0] / flat, sun[1] / flat];
  const rise = sun[2] / flat;
  for (const [i, tree] of trees.entries()) {
    let top = tree.z;
    for (let far = 4; far < 150; far += 3) {
      const x = tree.x + ux * far;
      if (Math.abs(x) > HALF - 2) break;
      top = Math.max(top, heightAt(ground, x, tree.y + uy * far) - far * rise);
    }
    for (const step of [-1, 1]) {
      for (let k = i + step; k >= 0 && k < trees.length; k += step) {
        const other = trees[k]!;
        const [dx, dy] = [other.x - tree.x, other.y - tree.y];
        if (Math.abs(dy) > 48) break;
        const far = dx * ux + dy * uy;
        const off = Math.abs(dx * uy - dy * ux);
        if (far < 1 || far > 46) continue;
        // A slim cone: the farther off its middle, the lower the part that is in the way.
        const covers = 1 - off / (other.high * 0.13 + 0.3);
        if (covers > 0) top = Math.max(top, other.z + other.high * covers * 0.92 - far * rise);
      }
    }
    tree.dark = clamp01((top - tree.z) / tree.high);
  }
}
