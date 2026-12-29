/**
 * Paints the trees into `assets/tex/trees.jpg`. Run it after a change in `tools/trees`:
 *
 *   node tools/bake-trees.mjs
 */
import { mkdirSync, mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const sharp = require('sharp');

const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'bake-')), 'trees.mjs');
await esbuild.build({ entryPoints: [path.join(here, 'trees/bake.ts')], outfile, bundle: true, format: 'esm', platform: 'node', logLevel: 'error' });
const { bakeTrees } = await import(pathToFileURL(outfile).href);

const folder = path.join(here, '../assets/tex');
mkdirSync(folder, { recursive: true });
const { pixels, wide, high } = bakeTrees((text) => console.log(text));
const { size } = await sharp(Buffer.from(pixels), { raw: { width: wide, height: high, channels: 3 } })
  .jpeg({ quality: 88, chromaSubsampling: '4:4:4', mozjpeg: true })
  .toFile(path.join(folder, 'trees.jpg'));
console.log(`trees.jpg ${Math.round(size / 1024)} KB`);
