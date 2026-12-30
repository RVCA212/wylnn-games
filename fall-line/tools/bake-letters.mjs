/**
 * Puts the letters of the game on one picture, white on nothing, and writes down where each of them is.
 *
 *     node tools/bake-letters.mjs
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SLANT, facesOf, word } from './letters.mjs';

const game = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const sharp = createRequire(import.meta.url)('sharp');

/** A capital is so many pixels high: the numbers and the headings are heavy and large, the other words small. */
const CAPS = { plain: 54, heavy: 92 };
const WIDE = 1536;
/** Pixels between a letter and the edge of its cell, so that no letter shows a piece of the next one. */
const ROOM = 5;
/** The two arrows of the controls are lines with round ends, and take the places of these signs. */
const ARROWS = { '<': 'M38 -90L8 -50L38 -10', '>': 'M8 -90L38 -50L8 -10' };
const [ARROW, THICK] = [46, 17];

/** From where to where a letter goes, on both axes, in hundredths of a capital. */
function boxOf(outline) {
  const numbers = outline.match(/-?[\d.]+/g)?.map(Number) ?? [0, 0];
  const [xs, ys] = [numbers.filter((_, i) => i % 2 === 0), numbers.filter((_, i) => i % 2 === 1)];
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), low: Math.max(...ys) };
}

let [x, y] = [0, 0];
let body = '';
const faces = {};
for (const [face, { glyphs, pairs }] of facesOf()) {
  const cap = CAPS[face];
  const k = cap / 100;
  const boxes = Object.values(glyphs).map(([, outline]) => boxOf(outline));
  const over = Math.ceil(-Math.min(...boxes.map(({ top }) => top)) * k) - cap + ROOM;
  const line = over + cap + Math.ceil(Math.max(...boxes.map(({ low }) => low)) * k) + ROOM;
  const letters = {};
  for (const [letter, glyph] of Object.entries(glyphs)) {
    const arrow = face === 'plain' && ARROWS[letter];
    const [step, outline] = arrow ? [ARROW, arrow] : glyph;
    const [left, right] = arrow ? [0, ARROW] : [boxOf(outline).left, boxOf(outline).right];
    const before = Math.ceil(-left * k) + ROOM;
    const cell = before + Math.ceil(right * k) + ROOM;
    if (x + cell > WIDE) [x, y] = [0, y + line];
    if (arrow) body += `<path transform="translate(${x + before} ${y + over + cap}) scale(${k})" d="${arrow}" fill="none" stroke="#fff" stroke-width="${THICK}" stroke-linecap="round" stroke-linejoin="round"/>`;
    else if (outline) body += word(letter, x + before, y + over + cap, cap, '#fff', { face });
    letters[letter] = outline ? [x, y, cell, before, Math.round(step * k * 10) / 10] : [0, 0, 0, 0, Math.round(step * k * 10) / 10];
    x += outline ? cell : 0;
  }
  faces[face] = { cap, over, line, letters, pairs: Object.fromEntries(Object.entries(pairs).map(([pair, step]) => [pair, Math.round(step * k * 10) / 10])) };
  [x, y] = [0, y + line];
}
mkdirSync(path.join(game, 'assets/ui'), { recursive: true });
await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDE}" height="${y}">${body}</svg>`)).png({ compressionLevel: 9, palette: true, colours: 32 }).toFile(path.join(game, 'assets/ui/letters.png'));

const key = (letter) => (/^[A-Za-z]+$|^\d$/.test(letter) ? letter : JSON.stringify(letter));
const listOf = (entries, wide) => entries.map(([name, value]) => `${key(name)}: ${JSON.stringify(value).replaceAll(',', ', ')}`).reduce((rows, entry) => (rows.length && rows.at(-1).length + entry.length < wide ? [...rows.slice(0, -1), `${rows.at(-1)} ${entry},`] : [...rows, `${entry},`]), []);
writeFileSync(
  path.join(game, 'src/ui/letters.ts'),
  `/** Where the letters are on \`assets/ui/letters.png\`. Written by \`tools/bake-letters.mjs\`, do not change it by hand. */

/** \`plain\` stands upright, \`heavy\` leans to the right. */
export type Face = 'plain' | 'heavy';

export interface Letters {
  /** How high a capital is, how much of a cell is over it, and how high the cells are, in pixels. */
  cap: number;
  over: number;
  line: number;
  /** For each letter the left and upper edge of its cell, how wide it is, where in it the letter begins, and how far it is from there to the next one. */
  letters: Readonly<Record<string, readonly [number, number, number, number, number]>>;
  /** Letters that stand closer together, or farther apart, by so many pixels. */
  pairs: Readonly<Record<string, number>>;
}

/** The size of the picture, and how far the top of a heavy letter leans over its foot. */
export const SHEET = { wide: ${WIDE}, high: ${y}, lean: ${SLANT} } as const;

export const LETTERS: Readonly<Record<Face, Letters>> = {
${Object.entries(faces)
  .map(
    ([face, { cap, over, line, letters, pairs }]) => `  ${face}: {
    cap: ${cap},
    over: ${over},
    line: ${line},
    letters: {
${listOf(Object.entries(letters), 150).map((row) => `      ${row}`).join('\n')}
    },
    pairs: {
${listOf(Object.entries(pairs), 150).map((row) => `      ${row}`).join('\n')}
    },
  },`,
  )
  .join('\n')}
};
`,
);
console.log(`${Object.values(faces).map(({ letters }) => Object.keys(letters).length).join(' + ')} letters, ${WIDE} x ${y}`);
