/** Makes the files of one run: see `tools/bake-runs.mjs`. */
import { MOODS, sunOf, type Rgb } from '../../src/world/light';
import { ROCK, packPlace } from '../../src/world/place';
import { sunSideOf, type RunPlan } from '../../src/world/runs';
import { plantTrees, shadeTrees } from './plant';
import { scatterRocks } from './scatter';
import { shapeRun } from './shape';
import { LIGHT_LONG, LIGHT_WIDE, shine } from './shine';

export { RUNS } from '../../src/world/runs';
export { LIGHT_LONG, LIGHT_WIDE };

/** The sun as a run sees it, which does not always go the way that the picture of the mountains looks. */
export function sunFor(plan: RunPlan): Rgb {
  const mood = MOODS.find(({ id }) => id === plan.mood)!;
  return sunOf({ ...mood, sunSide: sunSideOf(plan, mood) });
}

export function bakeRun(plan: RunPlan): { file: Uint8Array; light: Uint8Array; trees: number; rocks: number } {
  const ground = shapeRun(plan);
  const trees = plantTrees(ground);
  shadeTrees(ground, trees, sunFor(plan));
  const rocks = Float32Array.from(scatterRocks(ground, trees));
  const list = Float32Array.from(trees.flatMap(({ x, y, z, high, kind, own, dark }) => [x, y, z, high, kind, own, dark]));
  return { file: packPlace({ ground, trees: list, treeCount: trees.length, rocks, rockCount: rocks.length / ROCK }), light: shine(ground, trees, rocks, sunFor(plan)), trees: trees.length, rocks: rocks.length / ROCK };
}
