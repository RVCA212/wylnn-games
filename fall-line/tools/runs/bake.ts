/** Makes the files of one run: see `tools/bake-runs.mjs`. */
import { MOOD, sunOf } from '../../src/world/light';
import type { Ground } from '../../src/world/ground';
import { ROCK, packPlace } from '../../src/world/place';
import type { RunPlan } from '../../src/world/runs';
import { plantTrees, shadeTrees } from './plant';
import { scatterRocks } from './scatter';
import { shapeRun } from './shape';
import { LIGHT_LONG, LIGHT_WIDE, shine } from './shine';

export { RUN } from '../../src/world/runs';
export { bakeMassif } from '../massif/bake';
export { LIGHT_LONG, LIGHT_WIDE };

export function bakeRun(plan: RunPlan): { ground: Ground; file: Uint8Array; light: Uint8Array; trees: number; rocks: number } {
  const ground = shapeRun(plan);
  const sun = sunOf(MOOD);
  const trees = plantTrees(ground);
  shadeTrees(ground, trees, sun);
  const rocks = Float32Array.from(scatterRocks(ground, trees));
  const list = Float32Array.from(trees.flatMap(({ x, y, z, high, kind, own, dark }) => [x, y, z, high, kind, own, dark]));
  return { ground, file: packPlace({ ground, trees: list, treeCount: trees.length, rocks, rockCount: rocks.length / ROCK }), light: shine(ground, trees, rocks, sun), trees: trees.length, rocks: rocks.length / ROCK };
}
