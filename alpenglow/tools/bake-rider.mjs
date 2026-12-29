/**
 * Makes `assets/rider.glb` from the shapes in `tools/rider/body.ts`:
 *
 *   node tools/bake-rider.mjs
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const esbuild = createRequire(import.meta.url)('esbuild');
const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'bake-')), 'rider.mjs');
await esbuild.build({ entryPoints: [path.join(here, 'rider/bake.ts')], outfile, bundle: true, format: 'esm', platform: 'node', logLevel: 'error' });
const { bakeRider } = await import(pathToFileURL(outfile).href);
const file = bakeRider(console.log);
writeFileSync(path.join(here, '../assets/rider.glb'), file);
console.log(`rider.glb ${Math.round(file.length / 1024)} KB`);
