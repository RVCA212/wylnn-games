/**
 * Draws the icons, the medals, the name of the game, the tracks beside the menu and the edge of the panels.
 *
 *     node tools/bake-icons.mjs
 */
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SLANT, wideOf, word } from './letters.mjs';

const game = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const sharp = createRequire(import.meta.url)('sharp');
const out = path.join(game, 'assets/ui');
mkdirSync(out, { recursive: true });
const [INK, ORANGE, WHITE, PAPER] = ['#1a1a2e', '#ff5a1f', '#fbf8f8', '#f7f3f3'];

const line = (d, width = 9) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const full = (d) => `<path d="${d}" fill="#fff" fill-rule="evenodd"/>`;

/** White pictures on a square of 96: the game gives them their colors. */
const ICONS = {
  again: `${line('M69 33 A29 29 0 1 0 76 55', 10)}${full('M84 16 L56 24 Q52 26 55 30 L74 46 Q78 48 79 43 Z')}`,
  close: line('M26 26 L70 70 M70 26 L26 70', 11),
  pause: full('M33 20 h8 a4 4 0 0 1 4 4 v48 a4 4 0 0 1 -4 4 h-8 a4 4 0 0 1 -4 -4 v-48 a4 4 0 0 1 4 -4 Z M55 20 h8 a4 4 0 0 1 4 4 v48 a4 4 0 0 1 -4 4 h-8 a4 4 0 0 1 -4 -4 v-48 a4 4 0 0 1 4 -4 Z'),
};
const draw = (wide, high, body) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${wide}" height="${high}" viewBox="0 0 ${wide} ${high}">${body}</svg>`));
for (const [name, body] of Object.entries(ICONS)) await draw(96, 96, body).png({ compressionLevel: 9, palette: true }).toFile(path.join(out, `${name}.png`));

// ---- The medals: a disc on a ribbon, with the line of the game on it.
/** The line of a turn, from the top to the bottom of a square of 100. */
const TURN = 'M63 8 C82 22 78 38 56 47 C30 58 26 74 42 92';
const MEDALS = {
  bronze: ['#f7bd8f', '#c9743c', '#8f4a22'],
  silver: ['#ffffff', '#b4bfd2', '#76829c'],
  gold: ['#ffe58a', '#f7b321', '#b87408'],
  crystal: ['#e9fdff', '#5fd6f7', '#1b86b8'],
};
for (const [name, [light, middle, dark]] of Object.entries(MEDALS)) {
  await draw(
    192,
    192,
    `<defs><linearGradient id="a" x1="0" y1="0" x2="0.5" y2="1"><stop offset="0" stop-color="${light}"/><stop offset="0.52" stop-color="${middle}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
     <linearGradient id="b" x1="0.2" y1="0" x2="0.7" y2="1"><stop offset="0" stop-color="${middle}"/><stop offset="1" stop-color="${light}"/></linearGradient></defs>
     <path d="M52 2 H92 L118 62 H82 Z" fill="${ORANGE}"/><path d="M140 2 H100 L74 62 H110 Z" fill="${INK}"/>
     <circle cx="96" cy="118" r="68" fill="${dark}"/><circle cx="96" cy="115" r="68" fill="url(#a)"/><circle cx="96" cy="115" r="53" fill="${dark}" opacity="0.5"/><circle cx="96" cy="117" r="52" fill="url(#b)"/>
     <g transform="translate(52 72) scale(0.88)"><path d="${TURN}" fill="none" stroke="${dark}" stroke-width="15" stroke-linecap="round" opacity="0.55" transform="translate(0 3)"/><path d="${TURN}" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round"/></g>`,
  ).png({ compressionLevel: 9 }).toFile(path.join(out, `${name}.png`));
}

// ---- The upper edge of a panel goes up to the right, and an orange line runs along it.
const [EDGE_WIDE, EDGE_HIGH, THICK] = [1200, 102, 24];
await draw(EDGE_WIDE, EDGE_HIGH, `<path d="M0 ${EDGE_HIGH - THICK} L${EDGE_WIDE} 0 V${EDGE_HIGH} H0 Z" fill="${ORANGE}"/><path d="M0 ${EDGE_HIGH} L${EDGE_WIDE} ${THICK} V${EDGE_HIGH} H0 Z" fill="${PAPER}"/>`).png({ compressionLevel: 9 }).toFile(path.join(out, 'edge.png'));
// The slanted end of a plate: a triangle with its right side full. Turned round it is the other end.
await draw(Math.round(200 * SLANT), 200, `<path d="M0 200 L${200 * SLANT - 1} 0 H${200 * SLANT} V200 Z" fill="#fff"/>`).png({ compressionLevel: 9 }).toFile(path.join(out, 'cap.png'));

// ---- The name of the game: the fall line, the straightest way down, goes right through it.
{
  const [wide, high, cap] = [1000, 250, 168];
  const foot = 205;
  const size = (cap * 850) / wideOf('FALL LINE', cap);
  const [from, to] = [[-20, 74], [930, 186]];
  const way = `M${from.join(' ')} L${to.join(' ')}`;
  await draw(
    wide,
    high,
    `<mask id="m"><rect width="${wide}" height="${high}" fill="#fff"/><path d="${way}" stroke="#000" stroke-width="29" fill="none"/></mask>
     <g mask="url(#m)">${word('FALL LINE', 14, foot, size, INK)}</g>
     <path d="${way}" stroke="${ORANGE}" stroke-width="11" fill="none"/><circle cx="${to[0]}" cy="${to[1]}" r="20" fill="${ORANGE}"/>`,
  ).png({ compressionLevel: 9 }).toFile(path.join(out, 'logo.png'));
}

// ---- The tracks of two skis beside the menu. A dot stands at the first line of it.
{
  const [wide, high, dot] = [112, 920, 280];
  const track = (x) => {
    const at = (y) => `${(x + 24 * Math.sin((y / 330) * Math.PI * 2 - 1.1)).toFixed(1)} ${y}`;
    return `M${Array.from({ length: high / 10 + 1 }, (_, i) => at(i * 10)).join(' L')}`;
  };
  const middle = 56 + 24 * Math.sin((dot / 330) * Math.PI * 2 - 1.1);
  await draw(
    wide,
    high,
    `<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${INK}" stop-opacity="0"/><stop offset="0.14" stop-color="${INK}" stop-opacity="0.95"/><stop offset="${dot / high}" stop-color="${INK}" stop-opacity="0.95"/><stop offset="${dot / high + 0.01}" stop-color="${INK}" stop-opacity="0.34"/><stop offset="0.8" stop-color="${INK}" stop-opacity="0.3"/><stop offset="1" stop-color="${INK}" stop-opacity="0"/></linearGradient>
     <path d="${track(47)}" stroke="url(#g)" stroke-width="6" fill="none"/><path d="${track(65)}" stroke="url(#g)" stroke-width="6" fill="none"/>
     <circle cx="${middle}" cy="${dot}" r="31" fill="${WHITE}"/><circle cx="${middle}" cy="${dot}" r="23" fill="${ORANGE}"/>`,
  ).png({ compressionLevel: 9 }).toFile(path.join(out, 'tracks.png'));
}

// A soft shade, dark at one end and clear at the other, behind words on the picture.
const steps = 128;
const fade = Buffer.alloc(4 * steps * 4);
for (let y = 0; y < steps; y += 1) {
  const t = y / (steps - 1);
  const alpha = Math.round(255 * t * t * (3 - 2 * t));
  for (let x = 0; x < 4; x += 1) fade.set([255, 255, 255, alpha], (y * 4 + x) * 4);
}
await sharp(fade, { raw: { width: 4, height: steps, channels: 4 } }).png({ compressionLevel: 9 }).toFile(path.join(out, 'fade.png'));
console.log(`${Object.keys(ICONS).length} icons, ${Object.keys(MEDALS).length} medals, the name, the tracks`);
