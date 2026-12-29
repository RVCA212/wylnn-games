/**
 * Paints the mountains round the runs, in the light of each mood, into `assets/sky`. Run it after a change
 * to `src/world/light.ts` or to anything in `tools/mountains`:
 *
 *   node tools/bake-mountains.mjs [the id of a mood, all of them when left out]
 *
 * It takes about two minutes.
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

const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'bake-')), 'mountains.mjs');
await esbuild.build({ entryPoints: [path.join(here, 'mountains/bake.ts')], outfile, bundle: true, format: 'esm', platform: 'node', logLevel: 'error' });
const { bake } = await import(pathToFileURL(outfile).href);

const folder = path.join(here, '../assets/sky');
mkdirSync(folder, { recursive: true });
const began = Date.now();
await bake(
  process.argv[2],
  async (name, { wide, tall, pixels }) => {
    await sharp(Buffer.from(pixels), { raw: { width: wide, height: tall, channels: 3 } })
      .jpeg({ quality: name.includes('-') ? 82 : 84, mozjpeg: true })
      .toFile(path.join(folder, `${name}.jpg`));
  },
  (text) => console.log(`${Math.round((Date.now() - began) / 1000)} s: ${text}`),
);
