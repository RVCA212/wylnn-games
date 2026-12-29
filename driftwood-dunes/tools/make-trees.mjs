/**
 * Paints the leaves of the trees into `assets/course/boughs.jpg`. Run it after a change in `tools/boughs.ts`:
 *
 *   node tools/make-trees.mjs
 */
import { mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const sharp = require('sharp');

const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'boughs-')), 'boughs.mjs');
await esbuild.build({ entryPoints: [path.join(here, 'boughs.ts')], outfile, bundle: true, format: 'esm', platform: 'node', logLevel: 'error' });
const { BOUGH_SIZE, paintBoughs } = await import(pathToFileURL(outfile).href);

const { size } = await sharp(paintBoughs(), { raw: { width: BOUGH_SIZE * 2, height: BOUGH_SIZE, channels: 3 } })
  .jpeg({ quality: 86, chromaSubsampling: '4:4:4', mozjpeg: true })
  .toFile(path.join(here, '../assets/course/boughs.jpg'));
console.log(`boughs.jpg ${Math.round(size / 1024)} KB`);
