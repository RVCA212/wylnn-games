import type { Land } from '../../src/course/land';
import type { Surface } from '../../src/course/types';

/** A flat piece of ground with one surface everywhere, for measuring the ball. `rise` tilts it up toward the east. */
export function flatLand(surface: Surface, rise = 0): Land {
  return {
    heightAt: (x: number) => x * rise,
    slopeAt: (_x: number, _z: number, out: { x: number; z: number }) => {
      out.x = rise;
      out.z = 0;
      return out;
    },
    waterAt: () => -1000,
    surfaceAt: () => surface,
    treesNear: () => [],
    trees: [],
  } as unknown as Land;
}
