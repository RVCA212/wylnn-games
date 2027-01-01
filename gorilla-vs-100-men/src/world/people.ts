/** Who the hundred men are: which of the ten figures each of them has, and the colors of his hair and his clothes. */
import { createRoll } from '../math/numbers';
import { MEN } from '../sim/crowd';

/** What men wear who have washed it often: there is a strong color here and there, and the rest is white, blue, green and brown. */
const TOPS = ['#e9e5da', '#6f8199', '#4f6b3f', '#a8966f', '#ded9cc', '#3a4761', '#8e3f31', '#c29a38', '#2c2e31', '#aebccb', '#5d6745', '#5b2a2f', '#e4dfd2', '#56759a', '#85888a', '#6a5340', '#3f6c66', '#b0623a', '#cfc1a0', '#6b6379', '#2f4a38', '#f0ede4'];
const TROUSERS = ['#4a678c', '#7d97b3', '#2b3b54', '#9b8a67', '#b7a684', '#5f4d3c', '#2e2f32', '#5a6148', '#7f8184', '#55708f'];
const DARK = ['#17100d', '#2a1a11', '#0d0c0c', '#3a2416', '#1f1713'];
const GREY = ['#7f7f7c', '#56544f'];
const LIGHT = ['#6b4523', '#a5793c', '#7a3b1b', '#c09a56', ...DARK];
/** These figures have a darker face, or black hair goes with the rest of them. */
const DARK_ONLY = [1, 2, 4, 7, 9];

/** sRGB in, light out. */
const light = (color: string, k: number): number => (parseInt(color.slice(1 + k * 2, 3 + k * 2), 16) / 255) ** 2.2;

export interface People {
  kinds: Uint8Array;
  /** For each man skin, hair, shirt, trousers, and what keeps its color: four numbers each. */
  tints: Float32Array;
}

export function createPeople(seed = 7): People {
  const roll = createRoll(seed);
  const kinds = new Uint8Array(MEN);
  const tints = new Float32Array(MEN * 5 * 4);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(roll() * list.length)]!;
  for (let i = 0; i < MEN; i += 1) {
    // Ten in a row are ten different ones.
    const kind = (i * 7 + Math.floor(i / 10) * 3) % 10;
    kinds[i] = kind;
    const put = (part: number, color: string | null, scale: number, gloss: number) => {
      for (let k = 0; k < 3; k += 1) tints[(i * 5 + part) * 4 + k] = (color ? light(color, k) : 1) * scale;
      tints[(i * 5 + part) * 4 + 3] = gloss;
    };
    put(0, null, 0.9 + roll() * 0.18, 0.16);
    put(1, roll() < 0.1 ? pick(GREY) : DARK_ONLY.includes(kind) ? pick(DARK) : pick(LIGHT), 2, 0.1);
    // The pictures of the clothes are grey, and the middle of grey is a half.
    put(2, pick(TOPS), 1.6, 0.02);
    put(3, pick(TROUSERS), 1.7, 0.02);
    put(4, null, 1, 0.08);
  }
  return { kinds, tints };
}
