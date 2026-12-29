/**
 * Finds every pose in which a hand reaches a ski, so that no phone has to do it during a jump.
 *
 *     node tools/bake-poses.mjs
 *
 * Needed again only when the body, the skis or the grabs change (`src/core/config.js`).
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const game = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { outputFiles } = await build({ stdin: { contents: "export { Sim } from './src/core/sim.js'; export { alleGreb, loesAlt, pak } from './src/core/reach.js'; export { packNumbers } from './src/world/pack.ts';", resolveDir: game }, bundle: true, write: false, format: 'esm', platform: 'node' });
const { Sim, alleGreb, loesAlt, pak, packNumbers } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

const { rider } = new Sim();
for (const axis of [2, 0, 1, 3, 4, 5, 6, 7, 8, 9]) for (const grab of alleGreb('ski', rider.cfg.grabs, false)) loesAlt(rider, grab, axis);
const keys = Object.keys(rider.grabCache);
const rows = keys.map((key) => pak(rider.grabCache[key]).flat());
const wide = rows[0].length;
if (rows.some((row) => row.length !== wide)) throw new Error('The rows are not equally long');
const file = packNumbers({ rows: Float32Array.from(rows.flat()) }, { keys, wide });
writeFileSync(path.join(game, 'assets/poses.glb'), file);
console.log(`${keys.length} poses of ${wide} numbers, ${Math.round(file.length / 1024)} KB`);
