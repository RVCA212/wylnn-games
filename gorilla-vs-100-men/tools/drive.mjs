/**
 * Plays the real game with a script, without a screen, and takes pictures of it:
 *
 *     node tools/drive.mjs out/ 'start; run 500; shot fight; hold w; run 2000; press j; run 400; shot hit; let w'
 *
 *     start            waits for the title and presses "Fight"
 *     tap id           presses a button of a panel
 *     run ms           time goes on, without drawing
 *     hold k, let k    a key goes down or up, see browser/keys.ts. `press k` does both
 *     shot name        draws and saves a picture
 *     auto player 3    a bot of test/bots.ts plays, with this seed
 *     until code       time goes on until this is true in the page, where `battle` is the fight
 *     do code          runs code in the page
 *
 * WIDTH, HEIGHT and INSETS (left,top,right,bottom) are those of the phone, DENSITY its pixels for each point.
 */
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './browser.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const { WIDTH = 844, HEIGHT = 390, INSETS = '59,0,59,21', DENSITY = 1, SAVE = '', QUERY = '' } = process.env;
const [folder, script = ''] = process.argv.slice(2);
await mkdir(folder, { recursive: true });
const server = await serve({ port: 0, entries: { play: path.join(here, 'browser/play.tsx') } });
const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu'] });
const begin = Date.now();
const said = (text) => console.log(`${((Date.now() - begin) / 1000).toFixed(1)} s`, text);
try {
  const page = await browser.newPage({ viewport: { width: Number(WIDTH), height: Number(HEIGHT) }, deviceScaleFactor: Number(DENSITY), hasTouch: true });
  page.on('console', (message) => (['error', 'warning'].includes(message.type()) || message.text().startsWith('chip:')) && said(`[${message.type()}] ${message.text().slice(0, 600)}`));
  page.on('pageerror', (error) => said(`[page] ${error.message} ${error.stack?.split('\n').slice(0, 4).join(' | ')}`));
  if (SAVE) await page.addInitScript((save) => localStorage.setItem('gorilla:profile', save), SAVE);
  await page.goto(`${server.url}/play?soft&step&mute&insets=${INSETS}${QUERY}`);
  await page.waitForFunction(() => globalThis.dev?.clock);
  const run = (ms, draws = false) =>
    page.evaluate(
      async ([ms, draws]) => {
        const { dev } = globalThis;
        dev.blind = !draws;
        for (let t = 0; t < ms; t += 1000 / 60) {
          dev.clock.step(1000 / 60);
          // The timers of the game get their turn too.
          if (Math.round(t) % 50 < 17) await new Promise((resolve) => setTimeout(resolve, 0));
        }
        dev.blind = false;
      },
      [ms, draws],
    );
  const shot = async (name) => {
    await page.evaluate(async () => {
      globalThis.dev.blind = false;
      globalThis.dev.clock.step(16);
      await globalThis.dev.show();
    });
    await page.screenshot({ path: path.join(folder, `${name}.png`) });
    said(`picture ${name}`);
  };
  const there = async (id, seconds = 60) => {
    for (let i = 0; i < seconds * 10; i += 1) {
      if (await page.locator(`[data-testid="${id}"]`).count()) return;
      await run(100);
      await page.waitForTimeout(40);
    }
    throw new Error(`no ${id}`);
  };
  for (const line of script.split(';').map((part) => part.trim()).filter(Boolean)) {
    const [word, ...rest] = line.split(' ');
    const what = rest.join(' ');
    if (word === 'start') {
      await there('title');
      await run(900);
      await page.locator('[data-testid="start"]').click();
      await run(50);
    } else if (word === 'wait') await there(what);
    else if (word === 'tap') {
      await there(what);
      await page.locator(`[data-testid="${what}"]`).click({ force: true });
      await page.waitForTimeout(260);
      await run(50);
      await page.waitForTimeout(260);
    } else if (word === 'run') await run(Number(what));
    else if (word === 'hold') await page.keyboard.down(what);
    else if (word === 'let') await page.keyboard.up(what);
    else if (word === 'press') {
      await page.keyboard.down(what);
      await run(40);
      await page.keyboard.up(what);
    } else if (word === 'shot') await shot(what);
    else if (word === 'auto') await page.evaluate(([name, seed]) => globalThis.dev.auto(name, Number(seed ?? 1)), rest);
    else if (word === 'until') {
      const found = await page.evaluate(async (code) => {
        const { dev } = globalThis;
        const test = new Function(`return ${code}`);
        dev.blind = true;
        for (let i = 0; i < 60 * 240; i += 1) {
          if (test()) return true;
          // After the end of the fight nothing more comes.
          if (globalThis.battle.stage !== 'fight' && globalThis.battle.since > 8) return false;
          dev.clock.step(1000 / 60);
          if (i % 4 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
        }
        return false;
      }, what);
      said(`${what}: ${found}, ${await page.evaluate(() => `${globalThis.battle.time.toFixed(1)} s, ${globalThis.battle.crowd.left} left`)}`);
    }
    else if (word === 'do') said(JSON.stringify(await page.evaluate(what)));
    else throw new Error(`What is "${word}"?`);
  }
} finally {
  await browser.close();
  await server.close();
}
