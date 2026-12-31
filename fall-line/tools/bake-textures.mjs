/**
 * Makes the pictures in `assets/tex` that repeat over the snow:
 *
 *   node tools/bake-textures.mjs
 *
 * `snow.jpg`: red and green are the slopes of small lumps and ripples, blue is clouds of light and dark.
 * `tracks.jpg`: the lines that others have left on the piste. Red and green are their slopes, across the piste and
 * down, blue is pressed (dark) and loose snow (light). It covers 24 by 64 metres, see `src/render/snow.ts`.
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sharp = createRequire(import.meta.url)('sharp');
const folder = path.join(here, '../assets/tex');
mkdirSync(folder, { recursive: true });

const SIZE = 512;

function hash(x, y, seed) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Noise that repeats after `wide` by `high` waves. */
function noise(u, v, wide, high, seed) {
  const x = u * wide;
  const y = v * high;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const s = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const t = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const way = (a, b) => {
    const angle = hash(((a % wide) + wide) % wide, ((b % high) + high) % high, seed) * Math.PI * 2;
    return Math.cos(angle) * (x - a) + Math.sin(angle) * (y - b);
  };
  const low = way(ix, iy) + (way(ix + 1, iy) - way(ix, iy)) * s;
  const top = way(ix, iy + 1) + (way(ix + 1, iy + 1) - way(ix, iy + 1)) * s;
  return low + (top - low) * t;
}

function layers(u, v, wide, high, seed, count, gain) {
  let sum = 0;
  let size = 1;
  for (let i = 0; i < count; i += 1) {
    sum += noise(u, v, wide << i, high << i, seed + i) * size;
    size *= gain;
  }
  return sum;
}

const height = new Float32Array(SIZE * SIZE);
const cloud = new Float32Array(SIZE * SIZE);
for (let j = 0; j < SIZE; j += 1) {
  for (let i = 0; i < SIZE; i += 1) {
    const u = i / SIZE;
    const v = j / SIZE;
    const lumps = layers(u, v, 5, 5, 1, 5, 0.52);
    // Ripples lie across the wind and are torn.
    const bend = noise(u, v, 4, 4, 20) * 0.06;
    const ripples = 1 - Math.abs(noise(u + bend, v + bend * 0.7, 7, 26, 30)) * 2;
    const grain = noise(u, v, 128, 128, 40) * 0.5 + noise(u, v, 256, 256, 41) * 0.5;
    height[j * SIZE + i] = lumps * 1.0 + ripples * 0.2 * (0.6 + noise(u, v, 3, 3, 50)) + grain * 0.045;
    cloud[j * SIZE + i] = layers(u, v, 4, 4, 60, 6, 0.6) * 0.8 + grain * 0.35;
  }
}
const pixels = Buffer.alloc(SIZE * SIZE * 3);
const at = (i, j) => height[(((j % SIZE) + SIZE) % SIZE) * SIZE + (((i % SIZE) + SIZE) % SIZE)];
const byte = (value) => Math.max(0, Math.min(255, Math.round(value)));
for (let j = 0; j < SIZE; j += 1) {
  for (let i = 0; i < SIZE; i += 1) {
    const o = (j * SIZE + i) * 3;
    pixels[o] = byte(127.5 + (at(i + 1, j) - at(i - 1, j)) * 1150);
    pixels[o + 1] = byte(127.5 + (at(i, j + 1) - at(i, j - 1)) * 1150);
    pixels[o + 2] = byte(127.5 + cloud[j * SIZE + i] * 150);
  }
}
async function save(name, data, width, quality) {
  const { size } = await sharp(data, { raw: { width, height: data.length / width / 3, channels: 3 } }).jpeg({ quality, chromaSubsampling: '4:4:4', mozjpeg: true }).toFile(path.join(folder, name));
  console.log(`${name} ${Math.round(size / 1024)} KB`);
}
await save('snow.jpg', pixels, SIZE, 88);

// ---- The tracks.
const [WIDE, TALL] = [1024, 1024];
const [ACROSS, ALONG] = [24, 64];
const [cx, cy] = [ACROSS / WIDE, ALONG / TALL];
const deep = new Float32Array(WIDE * TALL);
const loose = new Float32Array(WIDE * TALL);
const luck = (k, n) => hash(k, n, 77);
/** One line in the snow: a groove, and beside it the snow that came out of it. */
function groove(middle, width, strength) {
  for (let j = 0; j < TALL; j += 1) {
    const y = (j + 0.5) * cy;
    const x = middle(y);
    const lean = (middle(y + 0.05) - middle(y - 0.05)) / 0.1;
    const flat = 1 / Math.hypot(lean, 1);
    const w = width(y);
    const strong = strength(y);
    if (strong <= 0.01) continue;
    const reach = w * 4 + 0.05;
    for (let i = Math.floor((x - reach) / cx); i <= (x + reach) / cx; i += 1) {
      const d = ((i + 0.5) * cx - x) * flat;
      const o = j * WIDE + (((i % WIDE) + WIDE) % WIDE);
      const cut = Math.exp(-((d / w) ** 2)) * strong;
      const heap = Math.exp(-(((Math.abs(d) - w * 2) / (w * 0.75)) ** 2)) * strong;
      // A new line cuts through the old ones.
      deep[o] = deep[o] * (1 - cut * 0.8) - cut + heap * 0.55;
      loose[o] = loose[o] * (1 - cut) - cut * 0.75 + heap;
    }
  }
}
for (let k = 0; k < 15; k += 1) {
  const x0 = ((k + 0.2 + 0.6 * luck(k, 1)) / 15) * ACROSS;
  const waves = 1 + Math.floor(luck(k, 2) * 3.4);
  const swing = (1.1 + 2.6 * luck(k, 3)) / Math.sqrt(waves);
  const [p, q] = [luck(k, 4) * 7, luck(k, 5) * 7];
  const turns = (Math.PI * 2) / ALONG;
  const middle = (y) => x0 + Math.sin(y * turns * waves + p) * swing + Math.sin(y * turns * (waves + 1) + q) * swing * 0.28;
  const fade = (y) => Math.max(0, Math.min(1, 0.62 + 1.1 * noise(0.5, y / ALONG, 1, 5, 200 + k))) * (0.4 + 0.6 * luck(k, 6));
  // How hard the turn is: there the edge digs in, and pushes more snow aside.
  const turning = (y) => Math.abs(Math.sin(y * turns * waves + p));
  if (k % 3 === 1) groove(middle, (y) => 0.05 + 0.075 * turning(y), (y) => fade(y) * (0.6 + 0.4 * turning(y)));
  else {
    const apart = 0.14 + 0.07 * luck(k, 7);
    for (const hand of [-1, 1]) groove((y) => middle(y) + hand * apart * (1 + 0.25 * Math.sin(y * turns * (waves + 2) + q)), () => 0.036, (y) => fade(y) * (0.55 + 0.45 * turning(y)));
  }
}
const marks = Buffer.alloc(WIDE * TALL * 3);
const down = (i, j) => deep[(((j % TALL) + TALL) % TALL) * WIDE + (((i % WIDE) + WIDE) % WIDE)];
for (let j = 0; j < TALL; j += 1) {
  for (let i = 0; i < WIDE; i += 1) {
    const o = (j * WIDE + i) * 3;
    marks[o] = byte(127.5 + (down(i + 1, j) - down(i - 1, j)) * 105);
    marks[o + 1] = byte(127.5 + (down(i, j + 1) - down(i, j - 1)) * 105 * (cx / cy));
    marks[o + 2] = byte(127.5 + loose[j * WIDE + i] * 120);
  }
}
await save('tracks.jpg', marks, WIDE, 80);
