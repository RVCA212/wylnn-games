/** The snow of a run, made from its plan: the slope, the piste with its banks, and the land beside it. */
import { through } from '../../src/world/curve';
import { clamp01, step } from '../../src/math/numbers';
import { createGround, type Ground } from '../../src/world/ground';
import { AFTER, BEFORE, GRID, HALF, courseOf, type RunPlan } from '../../src/world/runs';
import { fractal, noise } from '../mountains/noise';

export function shapeRun(plan: RunPlan): Ground {
  const course = courseOf(plan);
  const cols = (2 * HALF) / GRID + 1;
  const rows = (plan.long + BEFORE + AFTER) / GRID + 1;
  const heights = new Float32Array(cols * rows);
  const left = through(plan.left);
  const right = through(plan.right);
  const { seed } = plan;

  // The height of the middle of the piste, metre by metre.
  const parts = 8;
  const middle = new Float64Array(rows);
  let z = 0;
  let start = 0;
  for (let j = 0; j < rows; j += 1) {
    const at = j * GRID - BEFORE;
    if (Math.abs(at) < 1e-6) start = z;
    middle[j] = z;
    for (let k = 0; k < parts; k += 1) z -= (Math.tan((course.fall(at + ((k + 0.5) * GRID) / parts) * Math.PI) / 180) * GRID) / parts;
  }

  for (let j = 0; j < rows; j += 1) {
    const at = j * GRID - BEFORE;
    const way = course.way(at);
    const wide = course.wide(at);
    // Near the start and behind the finish the land is calm.
    const calm = step(-10, 40, at) * step(plan.long + 60, plan.long - 20, at);
    for (let i = 0; i < cols; i += 1) {
      const x = i * GRID - HALF;
      const side = x - way;
      const far = Math.abs(side);
      const kind = side < 0 ? left(at) : right(at);
      const out = Math.max(0, far - wide);
      let high = middle[j]! - start;
      // The piste is a shallow dish.
      high += 0.0011 * Math.min(far, wide + 4) ** 2;
      // A bank where the machines have pushed the snow, with gaps in it.
      const bank = (1.15 + 1.5 * noise(at / 46, side < 0 ? 3.5 : 8.5, seed)) * (kind < -0.4 ? 0.55 : 1) * calm;
      high += Math.max(0.15, bank) * step(0, 7.5, out);
      // The land beyond.
      const beyond = Math.max(0, out - 6);
      if (kind > 0) high += kind * (0.17 * beyond + 0.0016 * beyond * beyond);
      else high += kind * (0.03 * beyond + 0.0072 * beyond * beyond);
      // At the very edge it always falls, so that nobody sees where the world ends.
      const rim = Math.max(0, HALF - 26 - (HALF - Math.abs(x)) - 0) - (HALF - 52);
      if (rim > 0) high -= rim * rim * 0.004 * clamp01(1.2 - Math.max(0, kind));
      // Snow that the wind has shaped.
      const wild = step(1, 13, out) * calm;
      high += wild * (fractal(x / 21, at / 24, seed + 40, 3, 0.5) * 2.3 + Math.max(0, noise(x / 9, at / 10, seed + 50)) * 1.5);
      high += (1 - wild) * calm * fractal(x / 26, at / 34, seed + 60, 2, 0.4) * 0.42;
      heights[j * cols + i] = high;
    }
  }
  return createGround(plan, cols, rows, heights);
}
