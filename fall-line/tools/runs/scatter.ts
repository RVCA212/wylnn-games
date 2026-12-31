/** Where the rocks of the slope lie: beside the cliffs and under them, and beside the runs, alone or in small groups, half under the snow. */
import { through } from '../../src/world/curve';
import { groundAt, heightAt, type Ground } from '../../src/world/ground';
import { ROCK } from '../../src/world/place';
import { HALF } from '../../src/world/runs';
import { hash } from '../mountains/noise';
import type { Tree } from './plant';

/** A tower of rock. Its top is in a ball of this size around this place. */
export interface Tower {
  x: number;
  y: number;
  z: number;
  size: number;
  own: number;
}

/** How high the towers beside a cliff stand over its edge, from the way to the outside. */
const TOWERS = [6, 9.5, 12, 11, 8, 5];

/** A row of towers stands on both sides of every cliff: from far away one sees where the edge is, and flies out through the gap. */
export function towersOf(ground: Ground): Tower[] {
  const { plan, lanes } = ground.course;
  const all = plan.cliffs.flatMap(({ at, cut }, k) => {
    const { way, wide } = lanes[cut]!;
    const edge = heightAt(ground, way(at), at - 3);
    return [-1, 1].flatMap((hand) =>
      TOWERS.map((high, n) => {
        const r = (m: number): number => (hash(k * 100 + n * 10 + hand, m, plan.seed + 970) & 4095) / 4095;
        const size = 2.2 + 0.8 * r(0);
        return { x: way(at) + hand * (wide(at) + size + 0.4 + 3.3 * n), y: at - 2.5 - 2.5 * r(1), z: edge + high * (0.82 + 0.36 * r(2)) - size, size, own: r(3) };
      }),
    );
  });
  // Where the land rises, the last ones of a row would be under the snow.
  return all.filter(({ x, y, z, size }) => z - heightAt(ground, x, y) > size * 0.5);
}

export function scatterRocks(ground: Ground, trees: readonly Tree[]): number[] {
  const { course } = ground;
  const { plan } = course;
  const rocks: number[][] = [];
  const many = through(plan.rocks);
  const dice = (a: number, seed: number) => (n: number): number => (hash(a, n, plan.seed + seed) & 4095) / 4095;
  const put = (x: number, y: number, size: number, own: number, z = heightAt(ground, x, y) - size * 0.12): void => {
    rocks.push([x, y, z, size, own]);
  };
  for (const { x, y, z, size, own } of towersOf(ground)) put(x, y, size, own, z);
  // The walls of the cliffs, and the towers, are made in `src/render/cliffs.ts`. What has broken off lies under them.
  plan.cliffs.forEach(({ at }, k) => {
    const spot = { z: 0, gx: 0, gy: 0 };
    // The lip of a ramp on another run is no wall: the snow counts as it lies without the jumps.
    const bare = (x: number, y: number): number => groundAt(ground, x, y, spot, false).z;
    for (let x = -HALF + 12, n = 0; x < HALF - 10; n += 1) {
      const r = dice(k * 1000 + n, 900);
      // Where the wall is steepest here.
      let [y, most] = [at, 0];
      for (let to = at - 4; to < at + 5; to += 0.5) if (groundAt(ground, x, to, spot, false).gy < most) [y, most] = [to, spot.gy];
      const size = 1.2 + 1.8 * r(0) ** 1.6;
      x += size * (0.75 + 0.9 * r(1));
      if (bare(x, y - 2.6) - bare(x, y + 2.6) > 3.5 && r(5) < 0.4) put(x, y + 2.6 + 2.4 * r(7), size * (0.3 + 0.3 * r(8)), r(10));
    }
  });
  plan.boulders.forEach(({ at, side, size }, k) => put(course.way(at) + side, at, size, dice(k, 950)(3)));
  // Along the edges of the runs, but not where the machines go.
  for (const [k, way] of [{ ...course, from: 52, to: plan.long - 60 }, ...course.lanes.filter(({ cut }) => !cut.groomed)].entries()) {
    for (let at = way.from; at < way.to; at += 13) {
      for (const hand of [-1, 1]) {
        const r = dice(Math.round(at) * 4 + k * 2 + (hand > 0 ? 1 : 0), 400);
        if (r(0) > many(at)) continue;
        const out = 1.6 + 9 * r(1) ** 1.6;
        const count = 1 + Math.floor(r(2) * 2.6);
        const large = 1.15 + 2.3 * r(3) ** 2;
        for (let n = 0; n < count; n += 1) {
          const size = n === 0 ? large : large * (0.35 + 0.35 * r(10 + n));
          const y = at + r(4) * 12 + (n ? (r(20 + n) - 0.5) * large * 3.4 : 0);
          const x = way.way(y) + hand * (way.wide(y) + out + size + (n ? r(30 + n) * large * 1.4 : 0));
          if (trees.some((tree) => Math.abs(tree.y - y) < 4 && Math.hypot(tree.x - x, tree.y - y) < size + 0.8)) continue;
          // Never on a way down, and not in the wall of a cliff.
          if (course.out(x, y) < size + 0.7 || Math.abs(groundAt(ground, x, y, { z: 0, gx: 0, gy: 0 }).gy) > 0.9) continue;
          put(x, y, size, r(40 + n));
        }
      }
    }
  }
  rocks.sort((a, b) => a[1]! - b[1]!);
  const list = rocks.flat();
  if (list.length !== rocks.length * ROCK) throw new Error('A rock has other numbers than the game expects');
  return list;
}
