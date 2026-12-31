/** Makes the files of the mountain round the slope: see `tools/bake-runs.mjs`. */
import type { Ground } from '../../src/world/ground';
import { MOOD, sunOf } from '../../src/world/light';
import { COLUMNS, MASSIF, ROWS, packMassif } from '../../src/world/massif';
import { rest } from '../mountains/pool';
import { CELL, LONG, WIDE, makeMassif } from './land';
import { paintMassif, shadeOf } from './paint';
import { plantMassif, shadowsOf } from './wood';

export async function bakeMassif(ground: Ground): Promise<{ file: Uint8Array; light: { pixels: Uint8Array; wide: number; tall: number }; trees: number }> {
  const sun = sunOf(MOOD);
  const height = await makeMassif(ground);
  const shade = shadeOf(height, sun);
  const none = new Float32Array(WIDE * LONG);
  const { bare } = await paintMassif(height, shade, none, sun);
  const trees = plantMassif(ground.course.plan, height, bare, shade);
  const { pixels } = await paintMassif(height, shade, shadowsOf(trees, height, sun), sun);
  await rest();
  const heights = new Float32Array(COLUMNS.length * ROWS.length);
  ROWS.forEach((y, j) =>
    COLUMNS.forEach((x, i) => {
      const [u, v] = [Math.min(WIDE - 1.001, Math.max(0, (x + MASSIF.side) / CELL - 0.5)), Math.min(LONG - 1.001, Math.max(0, (y - MASSIF.top) / CELL - 0.5))];
      const [a, b] = [Math.floor(u), Math.floor(v)];
      const [s, t] = [u - a, v - b];
      const at = b * WIDE + a;
      heights[j * COLUMNS.length + i] = (height[at]! * (1 - s) + height[at + 1]! * s) * (1 - t) + (height[at + WIDE]! * (1 - s) + height[at + WIDE + 1]! * s) * t;
    }),
  );
  const list = Float32Array.from(trees.flatMap(({ x, y, z, high, kind, own, dark }) => [x, y, z, high, kind, own, dark]));
  return { file: packMassif({ heights, trees: list, treeCount: trees.length }), light: { pixels, wide: WIDE, tall: LONG }, trees: trees.length };
}
