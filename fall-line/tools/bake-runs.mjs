/**
 * Makes the snow, the trees and the light of the slope, and of the whole mountain round it, in `assets/runs`. Run it after a
 * change to its plan in `src/world/runs.ts`, or to anything in `tools/runs` or `tools/massif`:
 *
 *   node tools/bake-runs.mjs
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const sharp = require('sharp');

const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'bake-')), 'runs.mjs');
await esbuild.build({ entryPoints: [path.join(here, 'runs/bake.ts')], outfile, bundle: true, format: 'esm', platform: 'node', logLevel: 'error' });
const { RUN: plan, LIGHT_WIDE, LIGHT_LONG, bakeRun, bakeMassif } = await import(pathToFileURL(outfile).href);

const folder = path.join(here, '../assets/runs');
mkdirSync(folder, { recursive: true });
const began = Date.now();
const { ground, file, light, trees, rocks } = bakeRun(plan);
writeFileSync(path.join(folder, `${plan.id}.glb`), file);
const { size } = await sharp(light, { raw: { width: LIGHT_WIDE, height: LIGHT_LONG, channels: 3 } })
  .jpeg({ quality: 84, chromaSubsampling: '4:4:4', mozjpeg: true })
  .toFile(path.join(folder, `${plan.id}.jpg`));
console.log(`${plan.id}: ${trees} trees, ${rocks} rocks, ${Math.round(file.length / 1024)} KB and ${Math.round(size / 1024)} KB, ${((Date.now() - began) / 1000).toFixed(1)} s`);

const massif = await bakeMassif(ground);
writeFileSync(path.join(folder, 'massif.glb'), massif.file);
const { pixels, wide, tall } = massif.light;
const picture = await sharp(Buffer.from(pixels), { raw: { width: wide, height: tall, channels: 3 } })
  .jpeg({ quality: 80, chromaSubsampling: '4:4:4', mozjpeg: true })
  .toFile(path.join(folder, 'massif.jpg'));
console.log(`massif: ${massif.trees} trees, ${Math.round(massif.file.length / 1024)} KB and ${Math.round(picture.size / 1024)} KB, ${((Date.now() - began) / 1000).toFixed(1)} s`);
