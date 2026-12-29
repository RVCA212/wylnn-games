/**
 * Makes the files in `assets/course` from the course as it is written down in `src/course/layout.ts`:
 *
 *   node tools/make-course.mjs             the height map and the pictures of turf, slopes and light
 *   node tools/make-course.mjs --preview map.png    only a map to look at
 *
 * Run it after every change to the course. A test fails while the files are older than the course.
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { courseKey } from './key.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const sharp = require('sharp');

const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'course-')), 'bake.mjs');
await esbuild.build({ entryPoints: [path.join(here, 'all.ts')], outfile, bundle: true, format: 'esm', platform: 'node', logLevel: 'error' });
const { DETAIL_SIZE, NOISE_SIZE, PICTURE, bakeLand, packLand, paint, paintDetail, paintNoise, paintShade, preview, report } = await import(pathToFileURL(outfile).href);

const began = Date.now();
const land = bakeLand();
console.log(report(land));

const previewAt = process.argv.indexOf('--preview');
if (previewAt >= 0) {
  const file = process.argv[previewAt + 1] ?? 'map.png';
  const { pixels, width, height, notes } = preview(land, Number(process.argv[previewAt + 2] ?? 1));
  await sharp(pixels, { raw: { width, height, channels: 3 } })
    .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${notes}</svg>`) }])
    .png()
    .toFile(file);
  console.log(`${file} (${Math.round((Date.now() - began) / 1000)} s)`);
} else {
  const [width, height] = PICTURE;
  const { turf, relief } = paint(land);
  const jpeg = { quality: 93, chromaSubsampling: '4:4:4', mozjpeg: true };
  await sharp(turf, { raw: { width, height, channels: 3 } }).jpeg(jpeg).toFile(path.join(here, '../assets/course/turf.jpg'));
  await sharp(relief, { raw: { width, height, channels: 3 } }).jpeg(jpeg).toFile(path.join(here, '../assets/course/relief.jpg'));
  await sharp(paintShade(land), { raw: { width, height, channels: 3 } }).jpeg({ ...jpeg, quality: 88 }).toFile(path.join(here, '../assets/course/shade.jpg'));
  await sharp(paintDetail(), { raw: { width: DETAIL_SIZE, height: DETAIL_SIZE, channels: 3 } }).jpeg({ ...jpeg, quality: 90 }).toFile(path.join(here, '../assets/course/detail.jpg'));
  await sharp(paintNoise(), { raw: { width: NOISE_SIZE, height: NOISE_SIZE, channels: 3 } }).jpeg({ ...jpeg, quality: 92 }).toFile(path.join(here, '../assets/course/noise.jpg'));
  // How far the pictures are from what was painted, after the JPEG has had its way with them.
  for (const [name, painted] of [['turf', turf], ['relief', relief]]) {
    const back = await sharp(path.join(here, `../assets/course/${name}.jpg`)).raw().toBuffer();
    let worst = 0;
    let sum = 0;
    for (let i = 0; i < painted.length; i += 1) {
      const off = Math.abs(painted[i] - back[i]);
      sum += off;
      if (off > worst) worst = off;
    }
    console.log(`${name}.jpg: off by ${(sum / painted.length).toFixed(2)} of 255 on average, ${worst} at worst`);
  }
  writeFileSync(path.join(here, '../assets/course/land.glb'), packLand(land));
  writeFileSync(
    path.join(here, '../assets/course/course.key.ts'),
    `/** The course that the files in this folder were made for. Written by \`tools/make-course.mjs\`. */\nexport const COURSE_KEY = '${courseKey()}';\n`,
  );
  console.log(`assets/course is new (${Math.round((Date.now() - began) / 1000)} s)`);
}
