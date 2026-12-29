/**
 * Draws the icons and the slanted shapes of the panels: white pictures, the game gives them their colors.
 *
 *     node tools/bake-icons.mjs
 */
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const game = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const sharp = createRequire(import.meta.url)('sharp');
const out = path.join(game, 'assets/ui');
mkdirSync(out, { recursive: true });

const line = (d, width = 9) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const full = (d) => `<path d="${d}" fill="#fff" fill-rule="evenodd"/>`;

/** Everything on a square of 96. */
const ICONS = {
  // Two summits, the front one with its shoulder of snow cut out.
  peaks: full('M4 80 L34 24 Q38 17 42 24 L52 42 L62 27 Q66 21 70 27 L93 74 Q95 80 89 80 Z M38 36 L29 53 L36 49 L41 55 L47 50 Z'),
  left: line('M58 20 L32 48 L58 76', 12),
  right: line('M38 20 L64 48 L38 76', 12),
  close: line('M26 26 L70 70 M70 26 L26 70', 11),
  check: line('M20 50 L40 70 L76 28', 13),
  menu: full('M20 24 h56 a5 5 0 0 1 0 10 h-56 a5 5 0 0 1 0 -10 Z M20 43 h56 a5 5 0 0 1 0 10 h-56 a5 5 0 0 1 0 -10 Z M20 62 h56 a5 5 0 0 1 0 10 h-56 a5 5 0 0 1 0 -10 Z'),
  again: `${line('M27 33 A29 29 0 1 1 20 55', 10)}${full('M12 16 L40 24 Q44 26 41 30 L22 46 Q18 48 17 43 Z')}`,
  lock: `${line('M32 44 V32 a16 16 0 0 1 32 0 V44', 9)}${full('M24 42 h48 a7 7 0 0 1 7 7 v28 a7 7 0 0 1 -7 7 h-48 a7 7 0 0 1 -7 -7 v-28 a7 7 0 0 1 7 -7 Z M48 54 a6.5 6.5 0 0 0 -3.4 12 l-1.6 9 h10 l-1.6 -9 a6.5 6.5 0 0 0 -3.4 -12 Z')}`,
  jacket: full('M34 14 L20 20 Q11 24 9 34 L4 66 Q4 70 8 71 L17 73 Q21 73 22 69 L26 48 V78 Q26 83 31 83 H45.5 V26 Z M62 14 L76 20 Q85 24 87 34 L92 66 Q92 70 88 71 L79 73 Q75 73 74 69 L70 48 V78 Q70 83 65 83 H50.5 V26 Z M38 11 Q48 17 58 11 L60 13 L48 24 L36 13 Z'),
  board: full('M20 76 Q8 66 22 48 L52 18 Q70 6 78 16 Q88 24 78 42 L46 74 Q30 88 20 76 Z M38 43 L48 53 L54 47 L44 37 Z M28 55 L38 65 L43 60 L33 50 Z'),
  ranks: full('M36 20 h24 a4 4 0 0 1 4 4 V84 H32 V24 a4 4 0 0 1 4 -4 Z M10 46 h18 V84 H6 V50 a4 4 0 0 1 4 -4 Z M68 56 h18 a4 4 0 0 1 4 4 V84 H68 Z'),
  sliders: `${line('M14 28 H82 M14 68 H82', 8)}<circle cx="60" cy="28" r="14" fill="#fff"/><circle cx="34" cy="68" r="14" fill="#fff"/>`,
  play: full('M30 18 Q30 11 36 15 L78 43 Q84 48 78 53 L36 81 Q30 85 30 78 Z'),
  star: full('M48 8 L60 36 L90 38 L67 57 L75 87 L48 70 L21 87 L29 57 L6 38 L36 36 Z'),
  // A hand that shows where the thumb goes.
  thumb: full('M42 12 a9 9 0 0 1 9 9 V44 l19 4 q10 2 9 13 l-2 15 q-2 12 -14 12 H46 q-8 0 -13 -7 L17 58 q-3 -5 1 -8 q5 -4 10 1 l5 5 V21 a9 9 0 0 1 9 -9 Z'),
};

for (const [name, body] of Object.entries(ICONS)) {
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">${body}</svg>`)).png({ compressionLevel: 9, palette: true }).toFile(path.join(out, `${name}.png`));
}

// The ends of a slanted panel: a triangle with its right side full. It is stretched to the height of the panel; turned round it is the other end.
await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="52" height="200" viewBox="0 0 52 200"><path d="M0.6 200 L50 0 H52 V200 Z" fill="#fff"/></svg>')).png({ compressionLevel: 9 }).toFile(path.join(out, 'cap.png'));
// Lines of speed beside the name of a trick.
const dash = (y, from, to, high) => `<path d="M${from + high * 0.25} ${y} H${to + high * 0.25} L${to} ${y + high} H${from} Z" fill="#fff"/>`;
await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120" viewBox="0 0 160 120">${dash(8, 92, 150, 9)}${dash(30, 40, 144, 11)}${dash(55, 74, 137, 9)}${dash(77, 4, 131, 11)}${dash(101, 60, 124, 9)}</svg>`)).png({ compressionLevel: 9 }).toFile(path.join(out, 'speed.png'));
// A soft shade, dark below and clear above, behind the words at the edges of the picture.
const high = 128;
const fade = Buffer.alloc(4 * high * 4);
for (let y = 0; y < high; y += 1) {
  const t = y / (high - 1);
  const alpha = Math.round(255 * t * t * (3 - 2 * t));
  for (let x = 0; x < 4; x += 1) fade.set([255, 255, 255, alpha], (y * 4 + x) * 4);
}
await sharp(fade, { raw: { width: 4, height: high, channels: 4 } }).png({ compressionLevel: 9 }).toFile(path.join(out, 'fade.png'));
console.log(`${Object.keys(ICONS).length + 3} pictures`);
