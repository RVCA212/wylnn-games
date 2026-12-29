/**
 * A short code for the course as it is written down. The files in `assets/course` remember the code they were
 * made for, and a test fails when it is no longer the same.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const FILES = ['../src/course/layout.ts', '../src/course/shapes.ts', '../src/course/math.ts', '../src/course/types.ts', '../src/course/land.ts', '../src/course/sun.ts', '../src/course/pictures.ts', 'terrain.ts', 'bake.ts', 'light.ts'];

export function courseKey() {
  const hash = createHash('sha256');
  for (const file of FILES) hash.update(readFileSync(path.join(here, file)));
  return hash.digest('hex').slice(0, 16);
}
