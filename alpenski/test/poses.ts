import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { PoseNotes } from '../src/sim/tumble';
import { unpackNumbers } from '../src/world/pack';

/** The poses that the game loads, straight from the file. */
export function readPoses() {
  const file = readFileSync(path.join(__dirname, '../assets/poses.glb'));
  return unpackNumbers<PoseNotes>(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
}
