/**
 * Paints `assets/tex/sky-*.jpg`, `assets/tex/prints.png` and the pictures of the menus, in a browser.
 * Usage: node tools/bake-pictures.mjs    (needs Playwright with Chromium, and Python with Pillow for the JPEGs)
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOODS } from '../src/render/moods.ts';
import { PRINTS } from '../src/render/prints.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const tex = join(here, '../assets/tex/');
const ui = join(here, '../assets/ui/');
const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve('@wylnn/cli/package.json'))('esbuild');
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const temp = mkdtempSync(join(tmpdir(), 'crab-'));
const { outputFiles } = await build({ entryPoints: [join(here, 'park/page.js')], bundle: true, write: false, format: 'iife', charset: 'utf8' });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
page.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 600)));
page.on('pageerror', (e) => console.log(String(e)));
await page.setContent('<!doctype html><meta charset="utf-8">');
await page.addScriptTag({ content: outputFiles[0].text });
const bytes = (url) => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');

const jpeg = (png, to, quality) => {
  const from = join(temp, 'in.png');
  writeFileSync(from, png);
  execFileSync('python3', ['-c', 'import sys;from PIL import Image;Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2],quality=int(sys.argv[3]),subsampling=0,optimize=True)', from, to, String(quality)]);
};
if (!process.argv.includes('--no-sky')) for (const { id } of MOODS) jpeg(bytes(await page.evaluate((id) => window.sky(id, 2048, 768), id)), `${tex}sky-${id}.jpg`, 88);
writeFileSync(`${tex}prints.png`, bytes(await page.evaluate(([p, lb]) => window.prints(p, lb), [PRINTS, 9.8 / 1.5])));

const two = { krop: '#ffffff', bag: '#12161c', oeje: '#ff5a1f' };
writeFileSync(`${ui}logo.png`, bytes(await page.evaluate((c) => window.mark('samlet', 720, 775, c), two)));
writeFileSync(`${ui}crab.png`, bytes(await page.evaluate(() => window.mark('krabbe', 256, 232, '#ffffff'))));

const line = (d) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const mitten = (right) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 46" fill="#fff"><g${right ? ' transform="matrix(-1 0 0 1 44 0)"' : ''}><path d="M9 33V16.500C9 8.500 13 4 19 4s10 4.500 10 12.500v5l3.200-4.300c1.700-2.300 4.300-2.700 6.200-1.200 1.900 1.500 2.100 4 .5 6.100L29 33z"/><rect x="8" y="36" width="22" height="6" rx="2.500"/></g></svg>`;
const ICONS = {
  menu: line('<path d="M4 6.5h16M4 12h16M4 17.5h16"/>'),
  again: line('<path d="M19.6 12.5A7.6 7.6 0 1 1 17.300 6.600"/><path d="M19.3 2.800V7.600H14.500"/>'),
  close: line('<path d="M6 6l12 12M18 6L6 18"/>'),
  play: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M7 4.500v15a1 1 0 0 0 1.500.9l12-7.500a1 1 0 0 0 0-1.800l-12-7.500A1 1 0 0 0 7 4.500z" fill="#fff"/></svg>',
  mittenL: mitten(false),
  mittenR: mitten(true),
};
for (const [name, svg] of Object.entries(ICONS)) writeFileSync(`${ui}${name}.png`, bytes(await page.evaluate((s) => window.icon(s, 128), svg)));
await browser.close();
