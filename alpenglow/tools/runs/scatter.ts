/** Where the rocks of a run lie: beside the piste, alone or in small groups, half under the snow. */
import { heightAt, type Ground } from '../../src/world/ground';
import { ROCK } from '../../src/world/place';
import { hash } from '../mountains/noise';
import type { Tree } from './plant';

export function scatterRocks(ground: Ground, trees: readonly Tree[]): number[] {
  const { course } = ground;
  const { plan } = course;
  const rocks: number[][] = [];
  for (let at = 52, k = 0; at < plan.long - 60; at += 19, k += 1) {
    for (const hand of [-1, 1]) {
      const r = (n: number): number => (hash(k * 2 + (hand > 0 ? 1 : 0), n, plan.seed + 400) & 4095) / 4095;
      if (r(0) > plan.rocks) continue;
      const out = 5.5 + 13 * r(1) ** 1.6;
      const count = 1 + Math.floor(r(2) * 2.6);
      const large = 1.15 + 1.9 * r(3) ** 2;
      for (let n = 0; n < count; n += 1) {
        const size = n === 0 ? large : large * (0.35 + 0.35 * r(10 + n));
        const y = at + r(4) * 12 + (n ? (r(20 + n) - 0.5) * large * 3.4 : 0);
        const x = course.way(y) + hand * (course.wide(y) + out + size + (n ? r(30 + n) * large * 1.4 : 0));
        if (trees.some((tree) => Math.abs(tree.y - y) < 4 && Math.hypot(tree.x - x, tree.y - y) < size + 0.8)) continue;
        if (plan.lift !== undefined && Math.abs(x - plan.lift) < size + 4) continue;
        if (plan.huts.some((hut) => Math.hypot(hut.at - y, hut.side + course.way(hut.at) - x) < 14)) continue;
        rocks.push([x, y, heightAt(ground, x, y) - size * 0.12, size, r(40 + n)]);
      }
    }
  }
  rocks.sort((a, b) => a[1]! - b[1]!);
  const list = rocks.flat();
  if (list.length !== rocks.length * ROCK) throw new Error('A rock has other numbers than the game expects');
  return list;
}
