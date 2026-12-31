/** The snow of a slope, made from its plan: the piste with its banks, the cuts, the waves, and the land beside them. */
import { through } from '../../src/world/curve';
import { clamp, step } from '../../src/math/numbers';
import { createGround, type Ground } from '../../src/world/ground';
import { AFTER, BEFORE, GRID, HALF, courseOf, rollsAt, type RunPlan } from '../../src/world/runs';
import { fractal, noise } from '../mountains/noise';

export function shapeRun(plan: RunPlan): Ground {
  const course = courseOf(plan);
  const cols = (2 * HALF) / GRID + 1;
  const rows = (plan.long + BEFORE + AFTER) / GRID + 1;
  const heights = new Float32Array(cols * rows);
  const left = through(plan.left);
  const right = through(plan.right);
  const bowl = through(plan.bowl);
  const camber = through(plan.camber);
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
    // Near the start and behind the finish the land is calm.
    const calm = step(-10, 40, at) * step(plan.long + 60, plan.long - 20, at);
    const ways: { x: number; wide: number; over: (at: number) => number; share: number; bowl: number; camber: number }[] = [{ x: course.way(at), wide: course.wide(at), over: () => 0, share: 1, bowl: bowl(at), camber: camber(at) }];
    for (const lane of course.lanes) {
      if (at < lane.from - 20 || at > lane.to + 20) continue;
      // It comes out of the piste softly, and goes back into it the same way.
      ways.push({ x: lane.way(at), wide: lane.wide(at), over: lane.over, bowl: 0.0011, camber: 0, share: step(lane.from - 20, lane.from + 10, at) * step(lane.to + 20, lane.to - 10, at) });
    }
    const lowest = Math.min(...ways.map(({ x, wide }) => x - wide));
    for (let i = 0; i < cols; i += 1) {
      const x = i * GRID - HALF;
      // How high the ways lie: near one of them it is that one that counts.
      let sum = 0;
      let all = 0;
      let out = 1e9;
      let near = ways[0]!;
      // The edge of a cliff is not a straight line.
      const crooked = at + 2.1 * noise(x / 6.5, at / 90, seed + 70);
      for (const way of ways) {
        const far = Math.max(0, Math.abs(x - way.x) - way.wide);
        const weight = way.share / (1 + (far / 2.4) ** 2) ** 2;
        // A groomed run is a shallow dish, the gully a deep one.
        sum += weight * (way.over(crooked) + way.bowl * Math.min(Math.abs(x - way.x), way.wide + 4) ** 2 + way.camber * clamp(x - way.x, -way.wide - 4, way.wide + 4));
        all += weight;
        if (far < out && way.share > 0.5) [out, near] = [far, way];
      }
      let high = middle[j]! - start + sum / all;
      const side = x < near.x ? -1 : 1;
      const outside = x < lowest || ways.every((way) => x > way.x);
      const kind = outside ? (side < 0 ? left(at) : right(at)) : 0.7;
      // A bank where the machines have pushed the snow, with gaps in it.
      const deep = 1 + 60 * (near.bowl - 0.0011);
      const bank = deep * (1.05 + 1.4 * noise(at / 46, side < 0 ? 3.5 : 8.5, seed)) * (kind < -0.4 ? 0.55 : 1) * calm;
      high += Math.max(0.15, bank) * step(0, 7.5, out);
      // The land beyond.
      const beyond = Math.max(0, out - 6);
      if (kind > 0) high += kind * (0.17 * beyond + 0.0016 * beyond * beyond);
      else high += kind * (0.03 * beyond + 0.0072 * beyond * beyond);
      // Snow that the wind has shaped.
      const wild = step(1, 13, out) * calm;
      high += wild * (fractal(x / 21, at / 24, seed + 40, 3, 0.5) * 2.3 + Math.max(0, noise(x / 9, at / 10, seed + 50)) * 1.5);
      high += (1 - wild) * calm * fractal(x / 26, at / 34, seed + 60, 2, 0.4) * 0.34;
      high += rollsAt(plan, at) * step(9, 0, Math.abs(x - ways[0]!.x) - ways[0]!.wide);
      // The snow lies higher round a rock.
      for (const { at: y, side: off, size } of plan.boulders) {
        const far = Math.hypot(x - course.way(y) - off, at - y) / (size * 2.2);
        if (far < 1) high += 0.4 * size * step(1, 0.2, far);
      }
      heights[j * cols + i] = high;
    }
  }
  return createGround(plan, cols, rows, heights);
}
