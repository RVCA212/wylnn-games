/**
 * Lets the players of test/bots.ts fight, to see how hard the game is:
 *
 *     node tools/balance.mjs                                   with the rules as they are
 *     node tools/balance.mjs '{}' '{"punch":0.008}'             and with others, one table for each
 *
 * BOTS=masher,player takes only some of them, SEEDS=20 more fights of each, FPS=30 a slower phone. The numbers behind the time are the men who are
 * left and the life of the gorilla after 15, 30, 45 ... seconds, in the middle of all fights that were still going on.
 */
import { Worker } from 'node:worker_threads';
import { mkdir } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { BOTS = 'holder,beginner,masher,player,expert', SEEDS = 12 } = process.env;
const variants = process.argv.slice(2).map((text) => JSON.parse(text));
if (!variants.length) variants.push({});
// The bundle stands where the tests stand, because they look for the files of the game from there.
const file = path.join(root, 'node_modules/.cache/balance/run.mjs');
await mkdir(path.dirname(file), { recursive: true });
await build({ entryPoints: [path.join(root, 'tools/balance/run.ts')], outfile: file, bundle: true, platform: 'node', format: 'esm', define: { 'import.meta.dirname': JSON.stringify(path.join(root, 'test')) }, conditions: ['wylnn-source'], logLevel: 'error' });

const tasks = variants.flatMap((rules) => BOTS.split(',').flatMap((name) => Array.from({ length: Number(SEEDS) }, (_, i) => ({ rules, name, seed: i + 1 }))));
const results = new Map();
let next = 0;
await Promise.all(
  Array.from({ length: availableParallelism() }, async () => {
    const worker = new Worker(file);
    worker.on('error', (error) => {
      throw error;
    });
    while (next < tasks.length) {
      const task = tasks[next++];
      results.set(task, await new Promise((resolve) => {
        worker.once('message', resolve);
        worker.postMessage(task);
      }));
    }
    await worker.terminate();
  }),
);
const middle = (all) => all.sort((a, b) => a - b)[Math.floor(all.length / 2)];
for (const rules of variants) {
  console.log(JSON.stringify(rules));
  for (const name of BOTS.split(',')) {
    const all = tasks.filter((task) => task.rules === rules && task.name === name).map((task) => results.get(task));
    const mean = (key) => all.reduce((sum, one) => sum + one[key], 0) / all.length;
    const marks = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => all.map(({ marks }) => marks.slice(i * 2, i * 2 + 2)).filter((mark) => mark.length)).filter((list) => list.length > all.length / 3);
    const outs = all.map((one) => Math.round(one.out)).sort((a, b) => a - b);
    console.log(`  ${name.padEnd(9)} won ${String(Math.round(mean('won') * 100)).padStart(3)} %  ${mean('time').toFixed(0).padStart(3)} s  out ${mean('out').toFixed(0).padStart(3)} (${outs[0]}–${outs.at(-1)})  life ${(mean('health') * 100).toFixed(0).padStart(3)} %  heaps ${mean('heaps').toFixed(1)}, first ${mean('first').toFixed(0)} s  roars ${mean('roars').toFixed(1)}  | ${marks.map((list) => `${middle(list.map(([left]) => left))}/${Math.round(middle(list.map(([, life]) => life)) * 100)}%`).join('  ')}`);
  }
}
