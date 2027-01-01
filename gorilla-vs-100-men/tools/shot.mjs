/**
 * Takes pictures of a studio set (tools/browser/studio.ts) without a screen:
 *
 *     node tools/shot.mjs gorilla out.png turn=30,far=4,roar=1 turn=180,far=6
 *
 * Every group of options gives one picture; they end up side by side. `a=1:5:5` makes five pictures, with a from 1 to 5.
 * `columns=4` in the first group starts a new line after four.
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './browser.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const sharp = (await import('sharp')).default;
const here = path.dirname(fileURLToPath(import.meta.url));

export async function openPage(url) {
  const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', (message) => ['error', 'warning', 'info'].includes(message.type()) && console.log(`[${message.type()}]`, message.text().slice(0, 1500)));
  page.on('pageerror', (error) => console.log('[page]', error.message, error.stack?.split('\n').slice(0, 4).join(' | ')));
  await page.goto(url);
  return { browser, page };
}

/** Writes out `a=1:5:5`. */
function spread(groups) {
  return groups.flatMap((group) => {
    const found = /(\w+)=(-?[\d.]+):(-?[\d.]+):(\d+)/.exec(group);
    if (!found) return [group];
    const [all, name, from, to, count] = found;
    return Array.from({ length: Number(count) }, (_, i) => group.replace(all, `${name}=${(Number(from) + ((Number(to) - Number(from)) * i) / (Number(count) - 1)).toFixed(3)}`));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [set, out, ...groups] = process.argv.slice(2);
  const server = await serve({ port: 0, entries: { studio: path.join(here, 'browser/studio.ts') } });
  const { browser, page } = await openPage(`${server.url}/studio?set=${set}&mute&soft`);
  try {
    await page.waitForFunction(() => globalThis.studio, null, { timeout: 20000 });
    const shots = [];
    for (const group of spread(groups.length ? groups : ['turn=30'])) {
      const options = Object.fromEntries(group.split(',').map((pair) => pair.split('=')).map(([name, value]) => [name, Number.isNaN(Number(value)) ? value : Number(value)]));
      const { width = 900, height = 700 } = options;
      await page.setViewportSize({ width: Math.max(width, 200), height: Math.max(height, 200) });
      const begin = Date.now();
      await page.evaluate(async (all) => (await globalThis.studio).shot(all), { ...options, width, height });
      shots.push({ width, height, data: await page.locator('canvas').screenshot() });
      console.log(group, `${Date.now() - begin} ms`);
    }
    const columns = Number(/columns=(\d+)/.exec(groups.join())?.[1] ?? shots.length);
    const [each, tall] = [Math.max(...shots.map((shot) => shot.width)), Math.max(...shots.map((shot) => shot.height))];
    const width = each * Math.min(columns, shots.length);
    const height = tall * Math.ceil(shots.length / columns);
    const layers = shots.map((shot, i) => ({ input: shot.data, left: (i % columns) * each, top: Math.floor(i / columns) * tall }));
    const picture = sharp({ create: { width, height, channels: 3, background: '#000' } }).composite(layers);
    await (out.endsWith('.jpg') ? picture.jpeg({ quality: 88 }) : picture.png()).toFile(out);
  } finally {
    await browser.close();
    await server.close();
  }
}
