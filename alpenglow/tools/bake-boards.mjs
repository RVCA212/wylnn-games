/**
 * Draws the graphics of the boards, `assets/tex/boards.jpg`: for each board a row with its top and a row with its base, the nose on the right.
 *
 *   node tools/bake-boards.mjs
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sharp = createRequire(import.meta.url)('sharp');
const WIDE = 1024;
const HIGH = 102;

const word = (text, x, y, size, color, extra = '') =>
  `<text x="${x}" y="${y}" font-family="Liberation Sans" font-weight="bold" font-style="italic" font-size="${size}" fill="${color}" ${extra}>${text}</text>`;
/** The mark of the game: two peaks. */
const peaks = (x, y, s, color) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 20 L11 0 L17 9 L10 20 Z M13 20 L22 5 L31 20 Z" fill="${color}"/>`;
const random = (seed) => {
  let h = seed;
  return () => {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    return ((h ^= h >>> 15) >>> 0) / 4294967296;
  };
};
/** A line of summits from left to right. */
function ridge(seed, y, high, color, from = 0, to = WIDE) {
  const r = random(seed);
  let d = `M${from} ${HIGH} L${from} ${y}`;
  for (let x = from; x < to; ) {
    const w = 14 + r() * 34;
    d += ` L${x + w * 0.5} ${y - high * (0.35 + 0.65 * r())} L${x + w} ${y - high * 0.2 * r()}`;
    x += w;
  }
  return `<path d="${d} L${to} ${HIGH} Z" fill="${color}"/>`;
}
const stripes = (x, colors, w, lean = 26) => colors.map((c, i) => `<path d="M${x + i * w} 0 h${w + 0.6} l${-lean} ${HIGH} h${-w - 0.6} Z" fill="${c}"/>`).join('');

const BOARDS = {
  alpenglow: [
    `<defs><linearGradient id="a"><stop offset="0" stop-color="#5fa3d8"/><stop offset=".13" stop-color="#2d5d95"/><stop offset=".24" stop-color="#17203f"/><stop offset="1" stop-color="#17203f"/></linearGradient></defs>
     <rect width="${WIDE}" height="${HIGH}" fill="url(#a)"/>${peaks(92, 38, 1.5, '#ffffff')}
     ${word('ALPENGLOW', 372, 67, 46, '#f4f6fa', 'letter-spacing="7"')}${peaks(806, 34, 1.7, '#ffffff')}
     ${stripes(880, ['#f4f4f2', '#f07a22', '#f07a22', '#e6571a'], 20)}<path d="M960 0 H1024 V102 H934 Z" fill="#f4f1ea"/>`,
    `<rect width="${WIDE}" height="${HIGH}" fill="#f3efe6"/><path d="M0 0 H250 L210 102 H0 Z" fill="#1b2546"/>${stripes(250, ['#f07a22', '#f3efe6', '#f7c93d'], 22, 40)}
     ${word('ALPENGLOW', 356, 76, 66, '#1b2546', 'letter-spacing="4"')}<path d="M850 0 H1024 V102 H810 Z" fill="#e8591b"/>${peaks(888, 30, 2.1, '#ffffff')}`,
  ],
  edelweiss: [
    `<rect width="${WIDE}" height="${HIGH}" fill="#eee9dc"/>${ridge(5, 96, 40, '#c9d3cd')}${ridge(9, 104, 34, '#6d8a80')}
     ${[150, 330, 512, 694, 874].map((x) => `<g transform="translate(${x} 44)">${Array.from({ length: 8 }, (_, i) => `<ellipse transform="rotate(${i * 45})" cx="0" cy="-19" rx="6.4" ry="15" fill="#ffffff" stroke="#9db0a6" stroke-width="1.4"/>`).join('')}<circle r="7" fill="#e6c14b"/></g>`).join('')}`,
    `<rect width="${WIDE}" height="${HIGH}" fill="#476a60"/>${word('EDELWEISS', 300, 74, 62, '#f2eee2', 'letter-spacing="9"')}<circle cx="170" cy="51" r="24" fill="#e6c14b"/><circle cx="852" cy="51" r="24" fill="#e6c14b"/>`,
  ],
  foehn: [
    `<defs><linearGradient id="f"><stop offset="0" stop-color="#0f7f8b"/><stop offset=".45" stop-color="#33b7a7"/><stop offset=".72" stop-color="#ffb27a"/><stop offset="1" stop-color="#f0567a"/></linearGradient></defs>
     <rect width="${WIDE}" height="${HIGH}" fill="url(#f)"/>${Array.from({ length: 9 }, (_, i) => `<path d="M0 ${8 + i * 12} C 260 ${-26 + i * 14}, 520 ${46 + i * 9}, 1024 ${2 + i * 13}" stroke="#ffffff" stroke-opacity="${0.16 + (i % 3) * 0.13}" stroke-width="3" fill="none"/>`).join('')}
     ${word('FÖHN', 446, 70, 52, '#ffffff', 'letter-spacing="10"')}`,
    `<rect width="${WIDE}" height="${HIGH}" fill="#ffd9b8"/>${stripes(120, ['#f0567a', '#ff8d6b', '#ffb27a', '#33b7a7', '#0f7f8b'], 34, 44)}${stripes(720, ['#0f7f8b', '#33b7a7', '#ffb27a', '#ff8d6b', '#f0567a'], 34, 44)}${word('FÖHN', 402, 76, 68, '#0f5f6b', 'letter-spacing="12"')}`,
  ],
  map: [
    `<rect width="${WIDE}" height="${HIGH}" fill="#dfeaf1"/>${Array.from({ length: 11 }, (_, i) => `<path d="M0 ${-14 + i * 13} C 180 ${30 + i * 8}, 330 ${-36 + i * 15}, 520 ${14 + i * 10} S 860 ${-20 + i * 13}, 1024 ${20 + i * 9}" stroke="#a9c3d3" stroke-width="1.7" fill="none"/>`).join('')}
     <path d="M70 18 C 240 92, 380 8, 560 60 S 850 88, 965 36" stroke="#1f63c4" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M150 82 C 330 30, 470 96, 640 32 S 860 30, 930 76" stroke="#d8322b" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M70 18 L 420 74 L 640 32 L 965 36" stroke="#20242c" stroke-width="4" stroke-dasharray="12 8" fill="none"/>
     ${[[70, 18], [560, 60], [640, 32], [965, 36]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="#ffffff" stroke="#20242c" stroke-width="4"/>`).join('')}`,
    `<rect width="${WIDE}" height="${HIGH}" fill="#1f63c4"/>${word('LOST AGAIN', 300, 74, 62, '#ffffff', 'letter-spacing="6"')}<circle cx="190" cy="51" r="26" fill="#d8322b"/><path d="M836 77 L862 25 L888 77 Z" fill="#20242c"/>`,
  ],
  midnight: [
    `<rect width="${WIDE}" height="${HIGH}" fill="#0d1020"/>${(() => { const r = random(41); return Array.from({ length: 130 }, () => `<circle cx="${r() * WIDE}" cy="${r() * 74}" r="${0.6 + r() * 1.5}" fill="#ffffff" fill-opacity="${0.35 + r() * 0.65}"/>`).join(''); })()}
     ${ridge(17, 92, 50, '#28335f')}${ridge(23, 104, 38, '#e8f24a')}<circle cx="812" cy="30" r="15" fill="#f6f3df"/>`,
    `<rect width="${WIDE}" height="${HIGH}" fill="#e8f24a"/>${word('AFTER DARK', 292, 75, 64, '#0d1020', 'letter-spacing="6"')}${stripes(110, ['#0d1020', '#e8f24a', '#0d1020', '#e8f24a', '#0d1020'], 16, 30)}${stripes(850, ['#0d1020', '#e8f24a', '#0d1020', '#e8f24a', '#0d1020'], 16, 30)}`,
  ],
};

const rows = Object.values(BOARDS).flat();
const folder = path.join(here, '../assets/tex');
mkdirSync(folder, { recursive: true });
const parts = await Promise.all(rows.map((body) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDE}" height="${HIGH}">${body}</svg>`)).png().toBuffer()));
const { size } = await sharp({ create: { width: WIDE, height: 1024, channels: 3, background: '#17203f' } })
  .composite(parts.map((input, i) => ({ input, left: 0, top: i * HIGH })))
  .jpeg({ quality: 88, chromaSubsampling: '4:4:4', mozjpeg: true })
  .toFile(path.join(folder, 'boards.jpg'));
console.log(`boards.jpg ${Math.round(size / 1024)} KB: ${Object.keys(BOARDS).join(', ')}`);
