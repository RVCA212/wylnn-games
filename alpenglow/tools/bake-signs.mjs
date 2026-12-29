/**
 * Draws the cloths, signs and boards along the runs into `assets/tex/signs.jpg`:
 *
 *   node tools/bake-signs.mjs
 *
 * `src/render/furnish.ts` says which part of the picture is what. It needs the font Liberation Sans.
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sharp = createRequire(import.meta.url)('sharp');
const folder = path.join(here, '../assets/tex');
mkdirSync(folder, { recursive: true });

const BLUE = '#1233b4';
const DEEP = '#0c1f7d';
const NAVY = '#131a35';
const YELLOW = '#ffd92e';
const ORANGE = '#f0641e';
const WHITE = '#f6f8fc';

/** Two peaks, the mark of the game, `s` high, with its foot in the middle at x, y. */
const peaks = (x, y, s, color) =>
  `<g transform="translate(${x} ${y}) scale(${s})" fill="${color}"><path d="M-0.98 0 L-0.3 -1 L0.02 -0.54 L-0.3 0 Z"/><path d="M-0.08 0 L0.36 -0.74 L0.86 0 Z"/></g>`;
const text = (x, y, size, color, words, extra = '') =>
  `<text x="${x}" y="${y}" font-family="Liberation Sans" font-weight="bold" font-style="italic" font-size="${size}" fill="${color}" ${extra}>${words}</text>`;
const middle = 'text-anchor="middle"';

const parts = [];
// 0, 0: the band over the start, 1024 by 128.
parts.push(`<rect x="0" y="0" width="1024" height="128" fill="${NAVY}"/><rect x="0" y="112" width="1024" height="16" fill="${YELLOW}"/>`);
parts.push(peaks(208, 92, 66, YELLOW), text(290, 92, 92, WHITE, 'ALPENGLOW'));
// 0, 128: the band over the finish, 1024 by 128.
parts.push(`<rect x="0" y="128" width="1024" height="128" fill="${BLUE}"/>`);
for (let i = 0; i < 64; i += 1) for (const row of [0, 1]) if ((i + row) % 2 === 0) parts.push(`<rect x="${i * 16}" y="${128 + row * 14}" width="16" height="14" fill="${WHITE}"/><rect x="${i * 16}" y="${228 + row * 14}" width="16" height="14" fill="${WHITE}"/>`);
parts.push(text(512, 221, 76, WHITE, 'FINISH', middle), peaks(250, 219, 48, YELLOW), peaks(790, 219, 48, YELLOW));
// The tall flags, 128 by 384 each: blue, blue the other way, yellow, orange.
const flag = (x, cloth, low, mark, word) => {
  parts.push(`<linearGradient id="f${x}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${cloth}"/><stop offset="1" stop-color="${low}"/></linearGradient>`);
  parts.push(`<rect x="${x}" y="256" width="128" height="384" fill="url(#f${x})"/>`, peaks(x + 66, 350, 58, mark));
  parts.push(`<g transform="translate(${x + 78} 618) rotate(-90)">${text(0, 0, 36, mark, word)}</g>`);
};
flag(0, '#1638c6', DEEP, WHITE, 'ALPENGLOW');
flag(128, YELLOW, '#ffc21a', NAVY, 'ALPENGLOW');
flag(256, ORANGE, '#d8480f', WHITE, 'ALPENGLOW');
flag(384, '#e9eef8', '#c9d6ee', '#1233b4', 'ALPENGLOW');
// Round signs with the grade of a run, 128 each.
const sign = (x, color, word) => parts.push(`<rect x="${x}" y="256" width="128" height="128" fill="${color}"/><circle cx="${x + 64}" cy="320" r="58" fill="none" stroke="${WHITE}" stroke-width="7"/>`, text(x + 61, 344, 66, WHITE, word, middle));
sign(512, '#1246c8', '7');
sign(640, '#cf2318', '12');
sign(768, '#16181d', '21');
sign(896, '#ff8a1c', '!');
// Boards along the nets, 512 by 64 each, two on top of each other.
const board = (y, ground, front, words) => {
  parts.push(`<rect x="512" y="${y}" width="512" height="64" fill="${ground}"/>`, text(768, y + 47, 44, front, words, middle));
};
board(384, WHITE, '#1233b4', 'EDELWEISS SOUND');
board(448, YELLOW, NAVY, 'BERGBAHNEN');
board(512, '#d3341a', WHITE, 'F\u00d6HN BOARDS');
board(576, NAVY, WHITE, 'GIPFEL COFFEE');
// Arrows for the steep turns, 256 by 128, and a white place for everything that has only its own color.
parts.push(`<rect x="0" y="640" width="256" height="128" fill="${ORANGE}"/>`);
for (let i = 0; i < 3; i += 1) parts.push(`<path d="M${30 + i * 74} 662 l42 42 l-42 42 h30 l42 -42 l-42 -42 Z" fill="${WHITE}"/>`);
parts.push(`<rect x="256" y="640" width="768" height="128" fill="#ffffff"/>`);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="768">${parts.join('')}</svg>`;
const { size } = await sharp(Buffer.from(svg)).flatten({ background: '#ffffff' }).jpeg({ quality: 88, chromaSubsampling: '4:4:4', mozjpeg: true }).toFile(path.join(folder, 'signs.jpg'));
console.log(`signs.jpg ${Math.round(size / 1024)} KB`);
