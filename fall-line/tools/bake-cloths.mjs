/**
 * Draws the cloths of the flags into `assets/tex/cloths.jpg`:
 *
 *   node tools/bake-cloths.mjs
 *
 * `src/render/shapes.ts` says which part of the picture is what.
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sharp = createRequire(import.meta.url)('sharp');
const folder = path.join(here, '../assets/tex');
mkdirSync(folder, { recursive: true });

const INK = '#171a30';
const RED = '#f0441c';
const DEEP = '#cf3012';
const WHITE = '#f7f9fd';

const box = (x, y, wide, high, color) => `<rect x="${x}" y="${y}" width="${wide}" height="${high}" fill="${color}"/>`;
const parts = [box(0, 0, 640, 512, '#fff')];
// The small flag, 160 by 92: a white wave runs through it.
parts.push(box(0, 0, 160, 92, RED), `<path d="M-4 58 C40 74 60 22 100 34 S146 46 164 30" fill="none" stroke="${WHITE}" stroke-width="17"/>`);
// Tall flags, 128 by 384 each: red with a white stripe, white with a red one, and the checks of the finish.
const flag = (x, cloth, low, stripe) => {
  parts.push(`<linearGradient id="f${x}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${cloth}"/><stop offset="1" stop-color="${low}"/></linearGradient>`, box(x, 96, 128, 384, `url(#f${x})`));
  parts.push(`<path d="M${x} 268 L${x + 128} 196 V262 L${x} 334 Z" fill="${stripe}"/>`);
};
flag(0, RED, DEEP, WHITE);
flag(128, WHITE, '#dfe6f2', RED);
parts.push(box(256, 96, 128, 384, WHITE));
for (let row = 0; row < 12; row += 1) for (let i = 0; i < 4; i += 1) if ((row + i) % 2) parts.push(box(256 + i * 32, 96 + row * 32, 32, 32, INK));

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="512">${parts.join('')}</svg>`;
const { size } = await sharp(Buffer.from(svg)).flatten({ background: '#ffffff' }).jpeg({ quality: 90, chromaSubsampling: '4:4:4', mozjpeg: true }).toFile(path.join(folder, 'cloths.jpg'));
console.log(`cloths.jpg ${Math.round(size / 1024)} KB`);
