/** A run as the tools have made it: its snow and its trees. */
import { createGround, type Ground } from './ground';
import { MOODS } from './light';
import { packNumbers, unpackNumbers } from './pack';
import { GRID, HALF, KICKERS, runOf, sunSideOf, type RunPlan } from './runs';

export const TREE = 7;
export const ROCK = 5;

export interface Place {
  ground: Ground;
  /**
   * For each tree: x, y, z, its height, its kind, a number of its own from 0 to 1, and how much of it, from the
   * snow up, stands in the shade of its neighbours and of the land. From the top of the run to the bottom.
   */
  trees: Float32Array;
  treeCount: number;
  /** For each rock: x, y, z, how far it reaches to the side, and a number of its own. They are in the same order as the trees. */
  rocks: Float32Array;
  rockCount: number;
}

/** How the heights are kept: as whole numbers, over a plane that falls as evenly as the run does. `z = low + step * number - fall * row`. */
export interface Notes {
  run: string;
  /** See `printOf`. */
  plan: number;
  low: number;
  step: number;
  fall: number;
}

const COLS = (2 * HALF) / GRID + 1;

/** All that the file of a run is made from, as one number. When it is no longer the one in the file, the run has to be baked again. */
export function printOf({ name, about, opens, grade, hard, ...plan }: RunPlan): number {
  const mood = MOODS.find(({ id }) => id === plan.mood)!;
  const text = JSON.stringify([plan, KICKERS, sunSideOf({ name, about, opens, grade, hard, ...plan }, mood), mood.sunHigh]);
  let print = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) print = Math.imul(print ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return print;
}

export function packPlace({ ground, trees, rocks }: Place): Uint8Array {
  const { heights, rows } = ground;
  const fall = (heights[COLS >> 1]! - heights[(rows - 1) * COLS + (COLS >> 1)]!) / (rows - 1);
  const over = Float64Array.from(heights, (z, i) => z + fall * Math.floor(i / COLS));
  const low = over.reduce((least, z) => Math.min(least, z), Infinity);
  const high = over.reduce((most, z) => Math.max(most, z), -Infinity);
  const step = (high - low) / 65535;
  const { plan } = ground.course;
  const notes: Notes = { run: plan.id, plan: printOf(plan), low, step, fall };
  return packNumbers({ heights: Uint16Array.from(over, (z) => Math.round((z - low) / step)), trees, rocks }, notes);
}

export function unpackPlace(file: ArrayBuffer): Place {
  const { notes, whole, floats } = unpackNumbers<Notes>(file);
  const { run, low, step, fall } = notes;
  const plan = runOf(run);
  const from = whole('heights');
  const heights = new Float32Array(from.length);
  const rows = from.length / COLS;
  for (let j = 0, i = 0; j < rows; j += 1) for (const end = i + COLS; i < end; i += 1) heights[i] = low + step * from[i]! - fall * j;
  const trees = floats('trees');
  const rocks = floats('rocks');
  return { ground: createGround(plan, COLS, rows, heights), trees, treeCount: trees.length / TREE, rocks, rockCount: rocks.length / ROCK };
}
