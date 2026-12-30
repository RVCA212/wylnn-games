/**
 * Makes `assets/racer.glb` from the shapes in `tools/racer/body.ts`:
 *
 *   node tools/bake-racer.mjs
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const esbuild = createRequire(import.meta.url)('esbuild');
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'bake-')), 'racer.mjs');
await esbuild.build({ entryPoints: [path.join(here, 'racer/bake.ts')], outfile, bundle: true, format: 'esm', platform: 'node', logLevel: 'error' });
const { bakeRacer } = await import(pathToFileURL(outfile).href);
const file = bakeRacer(console.log);
writeFileSync(path.join(here, '../assets/racer.glb'), file);
console.log(`racer.glb ${Math.round(file.length / 1024)} KB`);
