/**
 * The land as the game knows it: a height for every metre, the trees, and what grows where.
 *
 * The heights come from `assets/course/land.glb`, which `tools/make-course.mjs` makes. The file is a binary glTF
 * only on the outside: it holds no model, just the grid of heights and the list of trees.
 */
import { FENCE, HOLES, LAKE, LAND } from './layout';
import { inside, roundOutline } from './math';
import { APRON, FAR, FIRST_CUT, FRINGE, blobEdge, buildCourse, fairwayEdge, inBlob, teeEdge, wildAt, type Course } from './shapes';
import type { LandFrame, Surface } from './types';

export interface Tree {
  x: number;
  z: number;
  /** Height of the ground under it. */
  y: number;
  height: number;
  /** How wide its crown is, from the trunk. */
  radius: number;
  /** 0 is a pine, 1 a cypress bent by the wind. */
  kind: number;
}

/** How many numbers the file keeps for a tree. */
export const TREE_NUMBERS = 6;

export const lakeOutline = roundOutline(LAKE.outline, 8);
const lakeBox = (() => {
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  for (let i = 0; i < lakeOutline.length; i += 2) {
    x0 = Math.min(x0, lakeOutline[i]!);
    x1 = Math.max(x1, lakeOutline[i]!);
    z0 = Math.min(z0, lakeOutline[i + 1]!);
    z1 = Math.max(z1, lakeOutline[i + 1]!);
  }
  return { x0, z0, x1, z1 };
})();

/** Sand that is lower than this above the sea is beach. */
export const BEACH_TOP = 1.25;

export interface Land {
  frame: LandFrame;
  course: Course;
  /** How many heights there are from west to east and from north to south, one a metre. */
  columns: number;
  rows: number;
  /** The heights as the file has them. A height in metres is `low + step * value`. */
  heights: Uint16Array;
  low: number;
  step: number;
  trees: Tree[];
  heightAt(x: number, z: number): number;
  /** How much the ground rises toward the east and toward the south, as rise over run. */
  slopeAt(x: number, z: number, out: { x: number; z: number }): { x: number; z: number };
  /** The height of the water there, if the ground were low enough: the lake, or the sea. */
  waterAt(x: number, z: number): number;
  surfaceAt(x: number, z: number): Surface;
  /** The trees whose crowns may reach a point. The answer is a list the land owns: do not change it. */
  treesNear(x: number, z: number): ReadonlyArray<Tree>;
}

export function makeLand(heights: Uint16Array, columns: number, rows: number, low: number, step: number, trees: Tree[]): Land {
  const frame = LAND;
  const course = buildCourse(HOLES, frame);

  const heightAt = (x: number, z: number): number => {
    let fx = x - frame.x0;
    let fz = z - frame.z0;
    if (fx < 0) fx = 0;
    else if (fx > columns - 1.0001) fx = columns - 1.0001;
    if (fz < 0) fz = 0;
    else if (fz > rows - 1.0001) fz = rows - 1.0001;
    const c = fx | 0;
    const r = fz | 0;
    const tx = fx - c;
    const tz = fz - r;
    const i = r * columns + c;
    const a = heights[i]!;
    const b = heights[i + 1]!;
    const d = heights[i + columns]!;
    const e = heights[i + columns + 1]!;
    return low + step * (a + (b - a) * tx + (d - a) * tz + (a - b - d + e) * tx * tz);
  };

  // The slope at a point of the grid, from its neighbours on both sides. In between the slope changes smoothly,
  // so a rolling ball never meets a crease.
  const east = (c: number, r: number): number => {
    const i = r * columns;
    return (heights[i + (c + 1 < columns ? c + 1 : c)]! - heights[i + (c > 0 ? c - 1 : c)]!) * (c > 0 && c + 1 < columns ? 0.5 : 1);
  };
  const south = (c: number, r: number): number => {
    return (heights[(r + 1 < rows ? r + 1 : r) * columns + c]! - heights[(r > 0 ? r - 1 : r) * columns + c]!) * (r > 0 && r + 1 < rows ? 0.5 : 1);
  };
  const slopeAt = (x: number, z: number, out: { x: number; z: number }) => {
    let fx = x - frame.x0;
    let fz = z - frame.z0;
    if (fx < 0) fx = 0;
    else if (fx > columns - 1.0001) fx = columns - 1.0001;
    if (fz < 0) fz = 0;
    else if (fz > rows - 1.0001) fz = rows - 1.0001;
    const c = fx | 0;
    const r = fz | 0;
    const tx = fx - c;
    const tz = fz - r;
    const w00 = (1 - tx) * (1 - tz);
    const w10 = tx * (1 - tz);
    const w01 = (1 - tx) * tz;
    const w11 = tx * tz;
    out.x = step * (east(c, r) * w00 + east(c + 1, r) * w10 + east(c, r + 1) * w01 + east(c + 1, r + 1) * w11);
    out.z = step * (south(c, r) * w00 + south(c + 1, r) * w10 + south(c, r + 1) * w01 + south(c + 1, r + 1) * w11);
    return out;
  };

  const waterAt = (x: number, z: number): number => {
    if (x < lakeBox.x0 || x > lakeBox.x1 || z < lakeBox.z0 || z > lakeBox.z1) return 0;
    return inside(lakeOutline, x, z) ? LAKE.level : 0;
  };

  const { holes } = course;
  const surfaceAt = (x: number, z: number): Surface => {
    if (z < FENCE.north || x > FENCE.east) return 'out';
    const h = heightAt(x, z);
    if (h < waterAt(x, z) - 0.03) return 'water';
    const near = course.near(x, z);
    // Greens first: most questions come from a ball that rolls on one.
    let green = FAR;
    for (let index = 0, bits = near; bits !== 0; index += 1, bits >>>= 1) {
      if ((bits & 1) === 0) continue;
      const edge = blobEdge(holes[index]!.green, x, z);
      if (edge < 0) return 'green';
      if (edge < green) green = edge;
    }
    for (let index = 0, bits = near; bits !== 0; index += 1, bits >>>= 1) {
      if ((bits & 1) === 0) continue;
      const bunkers = holes[index]!.bunkers;
      for (let i = 0; i < bunkers.length; i += 1) if (inBlob(bunkers[i]!, x, z)) return 'sand';
    }
    if (green < FRINGE) return 'fringe';
    let fair = green - APRON;
    for (let index = 0, bits = near; bits !== 0 && fair >= 0; index += 1, bits >>>= 1) {
      if ((bits & 1) === 0) continue;
      const hole = holes[index]!;
      if (teeEdge(hole, x, z) < 0) return 'tee';
      const edge = fairwayEdge(hole, x, z);
      if (edge < fair) fair = edge;
    }
    if (fair < 0) return 'fairway';
    if (h < BEACH_TOP) return 'sand';
    if (fair < FIRST_CUT) return 'semi';
    return wildAt(x, z, fair) > 0.5 ? 'fescue' : 'rough';
  };

  // Which trees stand where, so that a flying ball only asks the few around it.
  const GROVE = 16;
  const groveColumns = Math.ceil(frame.width / GROVE);
  const groveRows = Math.ceil(frame.depth / GROVE);
  const groves: Tree[][] = [];
  const none: Tree[] = [];
  for (const tree of trees) {
    const c0 = Math.max(0, Math.floor((tree.x - tree.radius - frame.x0) / GROVE));
    const c1 = Math.min(groveColumns - 1, Math.floor((tree.x + tree.radius - frame.x0) / GROVE));
    const r0 = Math.max(0, Math.floor((tree.z - tree.radius - frame.z0) / GROVE));
    const r1 = Math.min(groveRows - 1, Math.floor((tree.z + tree.radius - frame.z0) / GROVE));
    for (let r = r0; r <= r1; r += 1) for (let c = c0; c <= c1; c += 1) (groves[r * groveColumns + c] ??= []).push(tree);
  }
  const treesNear = (x: number, z: number): ReadonlyArray<Tree> => {
    const c = Math.floor((x - frame.x0) / GROVE);
    const r = Math.floor((z - frame.z0) / GROVE);
    return c < 0 || r < 0 || c >= groveColumns || r >= groveRows ? none : (groves[r * groveColumns + c] ?? none);
  };

  return { frame, course, columns, rows, heights, low, step, trees, heightAt, slopeAt, waterAt, surfaceAt, treesNear };
}

const GLB = 0x46546c67;

/** Reads `land.glb`. */
export function readLand(bytes: ArrayBuffer): Land {
  const view = new DataView(bytes);
  if (view.getUint32(0, true) !== GLB) throw new Error('land.glb is not a binary glTF file');
  const jsonLength = view.getUint32(12, true);
  let text = '';
  const letters = new Uint8Array(bytes, 20, jsonLength);
  for (let i = 0; i < letters.length; i += 1) text += String.fromCharCode(letters[i]!);
  const json = JSON.parse(text) as {
    bufferViews: { byteOffset: number; byteLength: number }[];
    extras: { land: { columns: number; rows: number; low: number; step: number; trees: number } };
  };
  const binary = 20 + jsonLength + 8;
  const { columns, rows, low, step, trees: count } = json.extras.land;
  const heights = new Uint16Array(bytes, binary + json.bufferViews[0]!.byteOffset, columns * rows);
  const numbers = new Float32Array(bytes, binary + json.bufferViews[1]!.byteOffset, count * TREE_NUMBERS);
  const trees: Tree[] = [];
  for (let i = 0; i < count; i += 1) {
    const at = i * TREE_NUMBERS;
    trees.push({ x: numbers[at]!, z: numbers[at + 1]!, y: numbers[at + 2]!, height: numbers[at + 3]!, radius: numbers[at + 4]!, kind: numbers[at + 5]! });
  }
  return makeLand(heights, columns, rows, low, step, trees);
}
