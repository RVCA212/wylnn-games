/**
 * Times the rules of the game without a compiler, because a phone has none for a game: `node tools/speed.mjs`.
 * At 60 pictures a second there are 16.7 ms for everything.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const file = path.join(root, 'node_modules/.cache/balance/speed.mjs');
await build({ entryPoints: [path.join(root, 'tools/balance/speed.ts')], outfile: file, bundle: true, platform: 'node', format: 'esm', define: { 'import.meta.dirname': JSON.stringify(path.join(root, 'test')) }, conditions: ['wylnn-source'], logLevel: 'error' });
for (const flags of [['--jitless'], []]) {
  console.log(flags.length ? 'without a compiler:' : 'with one:');
  spawnSync(process.execPath, [...flags, file], { stdio: 'inherit' });
}
