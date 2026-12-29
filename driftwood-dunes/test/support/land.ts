import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readLand, type Land } from '../../src/course/land';

let land: Land | undefined;

/** The course as the game loads it, read from the file in `assets`. */
export function theLand(): Land {
  if (!land) {
    const bytes = readFileSync(fileURLToPath(new URL('../../assets/course/land.glb', import.meta.url)));
    land = readLand(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  }
  return land;
}
