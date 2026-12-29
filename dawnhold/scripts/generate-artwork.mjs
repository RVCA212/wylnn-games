#!/usr/bin/env node
/**
 * Generates the artwork of Dawnhold. The results are committed;
 * run this again only to change them:
 *
 *   node scripts/generate-artwork.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Canvas, hex, mix, starPoints, verticalGradient } from './lib/raster.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function save(relative, buffer) {
  const file = path.join(root, relative);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, buffer);
  console.log(`${relative}  ${(buffer.length / 1024).toFixed(1)} KB`);
}

const DAWN_HIGH = hex('#14262B');
const DAWN_MID = hex('#3C5148');
const DAWN_LOW = hex('#F0A44A');
const DAWN_SUN = hex('#FFD98A');
const DAWN_HILL_FAR = hex('#2B5A38');
const DAWN_HILL = hex('#1F4429');
const DAWN_HILL_NEAR = hex('#15301D');
const DAWN_STONE = hex('#10160F');
const DAWN_AMBER = hex('#F2B33D');
const DAWN_VIOLET = hex('#8E6BE8');
const DAWN_FIRE = hex('#FF8A2B');

/** Night above, the first light at the horizon. `horizon` is where the light is strongest, 0..1 down the picture. */
function dawnSky(height, horizon) {
  return (_x, y) => {
    const t = Math.min(1, Math.max(0, y / (height * horizon)));
    return t < 0.6 ? mix(DAWN_HIGH, DAWN_MID, t / 0.6) : mix(DAWN_MID, DAWN_LOW, (t - 0.6) / 0.4);
  };
}

/** A hill: the top of a very large circle. */
function dawnHill(canvas, cx, top, radius, color) {
  canvas.circle(cx, top + radius, radius, color);
}

/** A keep seen from the side, dark against the sky, with a lit gate and a pennant. `width` is that of its body. */
function dawnKeep(canvas, cx, base, width, pennant) {
  const height = width * 1.15;
  const left = cx - width / 2;
  const top = base - height;
  const tooth = width * 0.24;
  canvas.roundedRect(left, top, width, height, width * 0.03, DAWN_STONE);
  for (const x of [left - width * 0.03, cx - tooth / 2, left + width * 1.03 - tooth]) {
    canvas.roundedRect(x, top - tooth * 0.7, tooth, tooth, width * 0.02, DAWN_STONE);
  }
  // The gate, with the fire of the hold behind it.
  canvas.glow(cx, base - width * 0.22, width * 0.62, [DAWN_FIRE[0], DAWN_FIRE[1], DAWN_FIRE[2], 0.55]);
  canvas.circle(cx, base - width * 0.31, width * 0.15, DAWN_FIRE);
  canvas.roundedRect(cx - width * 0.15, base - width * 0.31, width * 0.3, width * 0.31, 0, DAWN_FIRE);
  canvas.circle(cx, base - width * 0.24, width * 0.08, DAWN_SUN);
  canvas.roundedRect(cx - width * 0.08, base - width * 0.24, width * 0.16, width * 0.24, 0, DAWN_SUN);
  // The pennant.
  const pole = top - tooth * 0.7;
  canvas.polyline([[cx, pole + width * 0.04], [cx, pole - width * 0.5]], width * 0.035, DAWN_STONE);
  canvas.polygon([[cx, pole - width * 0.52], [cx + width * 0.42, pole - width * 0.4], [cx, pole - width * 0.26]], pennant);
}

function dawnTree(canvas, cx, cy, radius) {
  canvas.circle(cx, cy, radius, hex('#163A22'));
  canvas.circle(cx - radius * 0.14, cy - radius * 0.16, radius * 0.74, hex('#2E6C3B'));
  canvas.circle(cx - radius * 0.3, cy - radius * 0.34, radius * 0.32, hex('#4B8F4C'));
}

/** A round hut with a thatched roof. */
function dawnHut(canvas, cx, base, width) {
  canvas.roundedRect(cx - width * 0.36, base - width * 0.34, width * 0.72, width * 0.36, width * 0.04, hex('#4E341D'));
  canvas.polygon([[cx - width * 0.56, base - width * 0.3], [cx, base - width * 0.86], [cx + width * 0.56, base - width * 0.3]], hex('#C9A85C'));
  canvas.polygon([[cx - width * 0.56, base - width * 0.3], [cx, base - width * 0.86], [cx, base - width * 0.3]], hex('#9C7F3D'));
}

function dawnholdIcon(size) {
  const canvas = new Canvas(size, size);
  canvas.background(dawnSky(size, 0.7));
  canvas.glow(size * 0.5, size * 0.66, size * 0.62, [DAWN_SUN[0], DAWN_SUN[1], DAWN_SUN[2], 0.7]);
  canvas.circle(size * 0.5, size * 0.66, size * 0.27, DAWN_SUN);
  dawnHill(canvas, size * 0.1, size * 0.68, size * 0.9, DAWN_HILL_FAR);
  dawnHill(canvas, size * 0.95, size * 0.72, size * 0.8, DAWN_HILL);
  dawnKeep(canvas, size * 0.5, size * 0.8, size * 0.3, DAWN_AMBER);
  dawnHill(canvas, size * 0.5, size * 0.78, size * 1.5, DAWN_HILL_NEAR);
  dawnTree(canvas, size * 0.16, size * 0.8, size * 0.085);
  dawnTree(canvas, size * 0.28, size * 0.86, size * 0.065);
  dawnTree(canvas, size * 0.84, size * 0.82, size * 0.08);
  return canvas.toPng();
}

function dawnholdCover(width, height) {
  const canvas = new Canvas(width, height);
  canvas.background(dawnSky(height, 0.72));
  canvas.glow(width * 0.5, height * 0.66, height * 0.95, [DAWN_SUN[0], DAWN_SUN[1], DAWN_SUN[2], 0.75]);
  canvas.circle(width * 0.5, height * 0.68, height * 0.2, DAWN_SUN);
  // The far ridge, with the hold of the Dusk clan on it.
  dawnHill(canvas, width * 0.86, height * 0.56, width * 0.36, DAWN_HILL_FAR);
  dawnKeep(canvas, width * 0.83, height * 0.585, height * 0.11, DAWN_VIOLET);
  dawnHill(canvas, width * 0.52, height * 0.7, width * 0.9, DAWN_HILL_FAR);
  // The near hill, with the hold of the Dawn clan and its huts.
  dawnHill(canvas, width * 0.2, height * 0.6, width * 0.5, DAWN_HILL);
  dawnKeep(canvas, width * 0.24, height * 0.66, height * 0.24, DAWN_AMBER);
  dawnHut(canvas, width * 0.375, height * 0.725, height * 0.13);
  dawnHut(canvas, width * 0.085, height * 0.7, height * 0.11);
  dawnHill(canvas, width * 0.5, height * 0.82, width * 1.6, DAWN_HILL_NEAR);
  const trees = [
    [0.03, 0.86, 0.07], [0.14, 0.9, 0.055], [0.33, 0.88, 0.06], [0.47, 0.92, 0.05], [0.58, 0.86, 0.065],
    [0.66, 0.93, 0.05], [0.74, 0.87, 0.07], [0.86, 0.91, 0.06], [0.95, 0.85, 0.075],
  ];
  for (const [x, y, r] of trees) dawnTree(canvas, width * x, height * y, height * r);
  return canvas.toPng();
}

save('assets/icon.png', dawnholdIcon(512));
save('assets/cover.png', dawnholdCover(1280, 720));
