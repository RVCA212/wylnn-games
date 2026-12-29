/** Paints the mountains, see `tools/bake-mountains.mjs`. The same file runs in the workers. */
import { MOODS } from '../../src/world/light';
import { makeLand } from './land';
import { paintMood, type Painted } from './paint';
import { rest } from './pool';

export { MOODS };

export async function bake(only: string | undefined, save: (name: string, picture: Painted) => Promise<void>, say: (text: string) => void): Promise<void> {
  const grid = await makeLand(4096, say);
  for (const mood of MOODS) {
    if (only && only !== mood.id) continue;
    const { front, back, top } = await paintMood(grid, mood);
    await save(mood.id, front);
    await save(`${mood.id}-back`, back);
    await save(`${mood.id}-top`, top);
    say(mood.id);
  }
  await rest();
}

