/** Puts the letters of a line side by side, for the panels and for what is written on the picture. */
import { LETTERS, type Face } from './letters';

/** Its left and upper edge, how wide it is, where in it the letter begins, and how far it is from there to the next one. */
type Cell = readonly [x: number, y: number, wide: number, before: number, step: number];

/** All digits take as much room as the widest one, so numbers stay under each other and do not jump about while they count. */
const digitOf = (face: Face): number => Math.max(...[...'0123456789'].map((digit) => LETTERS[face].letters[digit]![4]));
const DIGIT: Readonly<Record<Face, number>> = { plain: digitOf('plain'), heavy: digitOf('heavy') };
const NONE: Cell = [0, 0, 0, 0, 0];

/** Calls `put` for each letter that can be seen, with the place where it begins. Gives back how wide the line is. All in pixels of the picture of the letters. */
export function lay(text: string, face: Face, even: boolean, put?: (cell: Cell, at: number) => void): number {
  const { letters, pairs } = LETTERS[face];
  let at = 0;
  for (let i = 0; i < text.length; i += 1) {
    const letter = text[i]!;
    const cell = letters[letter] ?? NONE;
    const fixed = even && letter >= '0' && letter <= '9';
    if (cell[2] > 0) put?.(cell, at + (fixed ? (DIGIT[face] - cell[4]) / 2 : 0));
    at += fixed ? DIGIT[face] : cell[4] + (even ? 0 : (pairs[text.slice(i, i + 2)] ?? 0));
  }
  return at;
}

/** How wide a line is whose capitals are `size` high. */
export const wideOf = (text: string, size: number, face: Face, even = false): number => (lay(text, face, even) * size) / LETTERS[face].cap;
