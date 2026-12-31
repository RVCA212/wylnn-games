/** Where the trees of a slope stand: thick beside the runs and between them, and here and there right in the middle one. */
import { through } from '../../src/world/curve';
import { clamp01, step } from '../../src/math/numbers';
import { groundAt, heightAt, type Ground } from '../../src/world/ground';
import type { Rgb } from '../../src/world/light';
import { BEFORE, HALF } from '../../src/world/runs';
import { hash, noise } from '../mountains/noise';
import { towersOf } from './scatter';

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

/** The lines through the glade are free for so many metres to each side. */
const FREE = 3.2;
/** Trunks in the glade are at least so far apart: room to change one's mind. */
const APART = 4;
/** The clearing of a kicker in the wood is small. It begins so many metres before its foot and ends so many behind its landing, and it is wider than the kicker by so many to each side. */
const CLEAR_BEFORE = 12;
const CLEAR_BEHIND = 10;
const CLEAR_BESIDE = 1.4;

export function plantTrees(ground: Ground): Tree[] {
  const { course } = ground;
  const { plan } = course;
  const { glade } = plan;
  const left = through(plan.leftWoods);
  const right = through(plan.rightWoods);
  const towers = towersOf(ground);
  const clearings = ground.kickers.filter(({ gap, x, y }) => gap > 0 && course.lane(x, y) < 0);
  const trees: Tree[] = [];
  const near = new Map<number, Tree[]>();
  const spot = { z: 0, gx: 0, gy: 0 };
  const cell = 2.9;
  const put = (tree: Tree): void => {
    trees.push(tree);
    const key = Math.floor(tree.y / 8) * 1000 + Math.floor(tree.x / 8);
    const list = near.get(key);
    if (list) list.push(tree);
    else near.set(key, [tree]);
  };
  // First those of the plan: they hide a lip, stand beside a flight, or wait behind a landing.
  plan.jumps.forEach(({ trees: own = [] }, k) => {
    const { x: lipX, y: lipY, dx, dy } = ground.kickers[k]!;
    own.forEach(([beyond, right], n) => {
      const [x, y] = [lipX + dx * beyond + dy * right, lipY + dy * beyond - dx * right];
      const luck = (hash(k, n, plan.seed + 6) & 4095) / 4095;
      put({ x, y, z: heightAt(ground, x, y) - 0.15, high: 15 + 5 * luck, kind: hash(k, n, 77) % KINDS, own: luck, dark: 0 });
    });
  });
  const from = Math.ceil((-BEFORE + 6) / cell);
  const to = Math.floor((plan.long + 124) / cell);
  for (let j = from; j <= to; j += 1) {
    for (let i = Math.ceil(-(HALF - 6) / cell); i <= (HALF - 6) / cell; i += 1) {
      const h = hash(i, j, plan.seed * 31 + 7);
      const x = (i + ((h & 1023) / 1023 - 0.5) * 0.95) * cell;
      const y = (j + (((h >>> 10) & 1023) / 1023 - 0.5) * 0.95) * cell;
      const luck = (h >>> 20) / 4095;
      const side = x - course.way(y);
      const woods = y > glade.from && y < glade.to;
      const inside = woods && Math.abs(side) < course.wide(y) + 3;
      if (course.threads(y).some((one) => Math.abs(one - x) < FREE + 0.5 * luck)) continue;
      // Who flies does not steer much: every kicker in the wood stands in a clearing. What waits behind the landing is in the plan.
      if (clearings.some((kicker) => {
        const along = (x - kicker.x) * kicker.dx + (y - kicker.y) * kicker.dy;
        return along > -kicker.long - CLEAR_BEFORE && along < kicker.gap + kicker.landing + CLEAR_BEHIND && Math.abs((x - kicker.x) * kicker.dy - (y - kicker.y) * kicker.dx) < kicker.half + kicker.soft + CLEAR_BESIDE + 0.05 * Math.max(0, along);
      })) continue;
      // The middle run has no edge where trees stand in it: there only the other runs count.
      const out = Math.min(...course.lanes.map((lane) => (y >= lane.from && y <= lane.to ? Math.abs(x - lane.way(y)) - lane.wide(y) : 99)), woods ? 99 : course.out(x, y));
      const between = course.lanes.some((lane) => y > lane.from && y < lane.to && (x - lane.way(y)) * side < 0);
      // Behind the finish the run ends at a wood.
      const end = step(plan.long + 84, plan.long + 98, y);
      if (out < 2.6 && end < 0.5) continue;
      if (Math.abs(y) < 18 && Math.abs(side) < 26) continue;
      if (y > plan.long - 8 && Math.abs(side) < 38 && end < 0.5) continue;
      const wood = Math.max(side < 0 ? left(y) : right(y), end, between || inside ? 1 : 0);
      // They stand in groups, with small clearings between them, and here and there one alone in front.
      const group = step(-0.3, 0.12, noise(x / 24, y / 27, plan.seed + 90) + (wood - 0.5) * 0.4);
      const thick = wood * (0.16 + 0.84 * group) * (0.45 + 0.55 * Math.max(step(3, 11, out), end));
      if (luck > (inside ? 0.86 : thick * 0.95)) continue;
      // Nothing grows on a wall of rock, or right under it.
      if (Math.abs(groundAt(ground, x, y, spot).gy) > 0.85 || Math.abs(groundAt(ground, x, y - 5, spot).gy) > 0.95) continue;
      // Nothing hides the towers beside a cliff from those who come down.
      if (towers.some((tower) => Math.abs(tower.x - x) < tower.size + 1.5 && y > tower.y - 26 && y < tower.y + tower.size + 2)) continue;
      if (plan.boulders.some((rock) => Math.hypot(rock.at - y, rock.side + course.way(rock.at) - x) < rock.size + 2)) continue;
      const own = (hash(j, i, plan.seed + 5) & 4095) / 4095;
      const edge = step(16, 3, out);
      const high = (10 + 11 * own ** 1.4) * (1 - 0.3 * edge * (1 - own)) * (0.84 + 0.3 * group);
      const key = Math.floor(y / 8) * 1000 + Math.floor(x / 8);
      let close = false;
      for (let b = -1; b <= 1 && !close; b += 1) {
        for (let a = -1; a <= 1 && !close; a += 1) {
          for (const other of near.get(key + b * 1000 + a) ?? []) if (Math.hypot(other.x - x, other.y - y) < (inside ? APART : 1.6 + (other.high + high) * 0.055)) close = true;
        }
      }
      if (close) continue;
      put({ x, y, z: heightAt(ground, x, y) - 0.15, high, kind: hash(i, j, 77) % KINDS, own, dark: 0 });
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
        // A full cone: the farther off its middle, the lower the part that is in the way.
        const covers = 1 - (off / (other.high * 0.15 + 0.3)) ** 1.5;
        if (covers > 0) top = Math.max(top, other.z + other.high * covers * 0.92 - far * rise);
      }
    }
    tree.dark = clamp01((top - tree.z) / tree.high);
  }
}
