/**
 * The letters of the game, as outlines. They are Barlow Condensed by the Barlow project authors, under the SIL Open Font
 * License, see `letters/OFL.txt`: `plain` is the bold one, that stands upright, and `heavy` the extra bold one, that
 * leans to the right. A capital is 100 high, with its foot on 0.
 */
import { readFileSync } from 'node:fs';

const FACES = JSON.parse(readFileSync(new URL('letters/barlow.json', import.meta.url), 'utf8'));
/** How far the top of a heavy letter leans over its foot, as a share of its height. All plates lean like that too. */
export const SLANT = 0.21;
export const facesOf = () => Object.entries(FACES);

/** How far it is from a letter to the next one. */
const stepOf = ({ glyphs, pairs }, letter, next) => glyphs[letter][0] + (pairs[letter + next] ?? 0);

/** How wide a word is when its capitals are `size` high. */
export function wideOf(word, size, face = 'heavy') {
  return ([...word].reduce((sum, letter, i) => sum + stepOf(FACES[face], letter, word[i + 1]), 0) * size) / 100;
}

/** A word in one color, for an SVG picture. `x`, `y` is its foot at the left, in the middle, or at the right end. */
export function word(words, x, y, size, color, { align = 'left', face = 'heavy' } = {}) {
  const k = size / 100;
  let at = x - wideOf(words, size, face) * (align === 'middle' ? 0.5 : align === 'right' ? 1 : 0);
  return [...words]
    .map((letter, i) => {
      const path = `<path transform="translate(${at.toFixed(2)} ${y.toFixed(2)}) scale(${k})" d="${FACES[face].glyphs[letter][1]}" fill="${color}"/>`;
      at += stepOf(FACES[face], letter, words[i + 1]) * k;
      return path;
    })
    .join('');
}
