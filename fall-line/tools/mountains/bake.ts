/** Paints the mountains, see `tools/bake-mountains.mjs`. The same file runs in the workers. */
import { MOOD } from '../../src/world/light';
import { makeLand } from './land';
import { paintMood, type Painted } from './paint';
import { rest } from './pool';

export async function bake(save: (name: string, picture: Painted) => Promise<void>, say: (text: string) => void): Promise<void> {
  const grid = await makeLand(4096, say);
  const { front, back, top } = await paintMood(grid, MOOD);
  await save('front', front);
  await save('back', back);
  await save('top', top);
  await rest();
}

