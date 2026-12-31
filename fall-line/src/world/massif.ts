/**
 * The mountain that the slope lies on, as the tools have made it: a sheet of heights with its corners close together where the
 * summit and the edges of the slope are, and the trees that stand on it. One sees all of it after the finish, from over the valley.
 */
import { clamp } from '../math/numbers';
import type { Vec3 } from '../math/vec';
import { packNumbers, unpackNumbers } from './pack';
import { AFTER, BEFORE, HALF, RUN } from './runs';
import { TREE } from './place';

/** The land that it covers: so many metres to each side, and from the back of the summit down into the valley. */
export const MASSIF = { side: 998.4, top: -920, low: 1742.4 } as const;

/** Its highest point. */
export const SUMMIT: Vec3 = { x: 8, y: -345, z: 264 };

/** Where the corners are: close together round `middle`, and farther and farther apart outside of `near` metres from there. */
function places(from: number, to: number, middle: number, near: number, coarse: number): number[] {
  const side = (end: number): number[] => {
    const list: number[] = [];
    const hand = Math.sign(end - middle);
    for (let far = 0; far < Math.abs(end - middle); far += 4.5 + (coarse - 4.5) * clamp((far - near) / 420, 0, 1)) list.push(middle + hand * far);
    list.push(end);
    return list;
  };
  return [...side(from).reverse(), ...side(to).slice(1)];
}

export const COLUMNS = places(-MASSIF.side, MASSIF.side, 0, 140, 15);
export const ROWS = places(MASSIF.top, MASSIF.low, -330, 140, 14);

/** Inside of the slope the sheet lies under the snow that one rides on, so nobody needs to draw it there. */
export const underSlope = (x: number, y: number): boolean => Math.abs(x) < HALF - 10 && y > -BEFORE + 10 && y < RUN.long + AFTER - 10;

export interface Massif {
  /** Row by row from the top, a height for each of `COLUMNS`. */
  heights: Float32Array;
  /** The same numbers as those of the trees of the slope, see `Place`. */
  trees: Float32Array;
  treeCount: number;
}

interface Notes {
  low: number;
  step: number;
}

export function packMassif({ heights, trees, treeCount }: Massif): Uint8Array {
  const low = heights.reduce((least, z) => Math.min(least, z), Infinity);
  const high = heights.reduce((most, z) => Math.max(most, z), -Infinity);
  const step = (high - low) / 65535;
  const spots = new Uint16Array(treeCount * 2);
  const looks = new Uint8Array(treeCount * 4);
  for (let i = 0; i < treeCount; i += 1) {
    const [x, y, , tall, kind, own, dark] = trees.subarray(i * TREE, i * TREE + TREE) as unknown as number[];
    spots[i * 2] = Math.round(((x! + MASSIF.side) / (2 * MASSIF.side)) * 65535);
    spots[i * 2 + 1] = Math.round(((y! - MASSIF.top) / (MASSIF.low - MASSIF.top)) * 65535);
    looks.set([Math.round(tall! * 8), kind!, Math.round(own! * 255), Math.round(dark! * 255)], i * 4);
  }
  const notes: Notes = { low, step };
  return packNumbers({ heights: Uint16Array.from(heights, (z) => Math.round((z - low) / step)), spots, looks }, notes);
}

export function unpackMassif(file: ArrayBuffer): Massif {
  const { notes, whole } = unpackNumbers<Notes>(file);
  const heights = Float32Array.from(whole('heights'), (value) => notes.low + notes.step * value);
  const [spots, looks] = [whole('spots'), whole('looks')];
  const treeCount = spots.length / 2;
  const trees = new Float32Array(treeCount * TREE);
  const wide = COLUMNS.length;
  let row = 0;
  for (let i = 0; i < treeCount; i += 1) {
    const x = (spots[i * 2]! / 65535) * 2 * MASSIF.side - MASSIF.side;
    const y = (spots[i * 2 + 1]! / 65535) * (MASSIF.low - MASSIF.top) + MASSIF.top;
    // It stands on the sheet that is drawn, not on the finer land that the tools know. The trees are sorted by their rows.
    while (row + 2 < ROWS.length && ROWS[row + 1]! <= y) row += 1;
    let [low, high] = [0, wide - 1];
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (COLUMNS[middle]! <= x) low = middle;
      else high = middle;
    }
    const [a, b] = [(x - COLUMNS[low]!) / (COLUMNS[high]! - COLUMNS[low]!), clamp((y - ROWS[row]!) / (ROWS[row + 1]! - ROWS[row]!), 0, 1)];
    const at = row * wide + low;
    const z = (heights[at]! * (1 - a) + heights[at + 1]! * a) * (1 - b) + (heights[at + wide]! * (1 - a) + heights[at + wide + 1]! * a) * b;
    trees.set([x, y, z - 0.3, looks[i * 4]! / 8, looks[i * 4 + 1]!, looks[i * 4 + 2]! / 255, looks[i * 4 + 3]! / 255], i * TREE);
  }
  return { heights, trees, treeCount };
}
