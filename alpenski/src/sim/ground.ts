/**
 * The park as the rules see it: how high the snow is, the jumps, the rails and what is hard. The shapes come from
 * `src/core/terrain.js`. x is to the right, y down the park and z up, all in metres.
 */
import { PARK } from '../core/baner';
import { Terrain } from '../core/terrain';

export interface Spot {
  z: number;
  /** How the snow rises to the right and down the park, in metres for each metre. */
  gx: number;
  gy: number;
}

/** The parts of the park, from the top. A trick on each of them fills its diamond. */
export const STAGES = ['Rails', 'The Drop', 'The Wall', 'Tubes', 'Big Air'] as const;

export interface Jump {
  /** The middle of its edge. */
  x: number;
  y: number;
  /** The way up to the edge, and half its width. */
  long: number;
  half: number;
  stage: number;
  /** An edge of the hill itself, and not a ramp. */
  edge: boolean;
  /** Flights that come down between these two places end on the steep snow. */
  near: number;
  far: number;
}

export interface Rail {
  x: number;
  from: number;
  to: number;
  /** The heights along it, evenly spread. */
  heights: readonly number[];
  half: number;
  /** A box is flat and wide, a tube is round. */
  box: boolean;
  stage: number;
}

export interface Ground {
  terrain: Terrain;
  jumps: readonly Jump[];
  rails: readonly Rail[];
  /** Trunks and poles: x, y, the height of the snow, how thick and how high. In the order of y. */
  posts: readonly { x: number; y: number; z: number; r: number; high: number }[];
  /** Half the width of the park. */
  half: number;
}

export const START = 3;
/** The end of the ride: the flat snow under the last landing. */
export const FINISH = 392;
/** The stage that a place down the park belongs to. */
const stageAt = (y: number): number => (y < 90 ? 0 : y < 140 ? 1 : y < 205 ? 2 : y < 300 ? 3 : 4);

export function createGround(): Ground {
  const terrain = new Terrain(PARK);
  const jumps: Jump[] = [
    ...terrain.kickers.map(({ lip, L, halfW, P }) => ({ x: lip.x, y: -lip.z, long: L, half: halfW, stage: stageAt(-lip.z), edge: false, near: -lip.z + P.gap + 3, far: -lip.z + P.gap + P.landLen * 0.9 })),
    ...terrain.knaek.map(({ lip, halfW, P }) => ({ x: lip.x, y: -lip.z, long: 7, half: halfW, stage: stageAt(-lip.z), edge: true, near: -lip.z + 6, far: -lip.z + P.landLen })),
  ].sort((a, b) => a.y - b.y);
  const rails = terrain.rails.map(({ pts, hw, tube, smin, smax }) => ({ x: pts[0]!.x, from: smin, to: smax, heights: pts.map(({ y }) => y), half: hw, box: !tube, stage: stageAt(smin) }));
  const posts = terrain.obstacles.map(({ x, z, y, r, h }) => ({ x, y: -z, z: y, r, high: h })).sort((a, b) => a.y - b.y);
  return { terrain, jumps, rails, posts, half: terrain.half };
}

const sample: Record<string, unknown> = {};
/** Beside the park the skis sink into the deep snow a little. */
const SINK = 0.6;

export function groundAt({ terrain }: Ground, x: number, y: number, out: Spot): Spot {
  const { h, nx, ny, nz } = terrain.sample(x, -y, sample);
  out.z = h + terrain.powder(x, -y) * SINK;
  out.gx = -nx / ny;
  out.gy = nz / ny;
  return out;
}

export const heightAt = ({ terrain }: Ground, x: number, y: number): number => terrain.height(x, -y) + terrain.powder(x, -y) * SINK;

/** How high the top of a rail is, and how it rises. */
export function railAt({ from, to, heights }: Rail, y: number): { z: number; slope: number } {
  const apart = (to - from) / (heights.length - 1);
  const at = Math.min(heights.length - 1.001, Math.max(0, (y - from) / apart));
  const i = Math.floor(at);
  const [a, b] = [heights[i]!, heights[i + 1]!];
  return { z: a + (b - a) * (at - i), slope: (b - a) / apart };
}
