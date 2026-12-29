/** The three pictures that a mood needs: what lies ahead, what lies behind, and the sky overhead. */
import { PICTURE, develop, sunOf, type Mood } from '../../src/world/light';
import type { Grid } from './land';
import { makeLit } from './light';
import { clamp } from './noise';
import { takePicture, type View } from './picture';
import { bytes, parallel, task } from './pool';
import { clearSky, overcast, type Color } from './sky';

export interface Painted {
  wide: number;
  tall: number;
  pixels: Uint8Array;
}

/** The sky from `PICTURE.high` degrees up to straight overhead, as a disc: the middle is overhead, the rim is where the other pictures end. */
const paintTop = task('paintTop', ({ mood, size, pixels }: { mood: Mood; size: number; pixels: Uint8Array }, from, to) => {
  const sun = sunOf(mood);
  const color: Color = [0, 0, 0];
  for (let j = from; j < to; j += 1) {
    for (let i = 0; i < size; i += 1) {
      color[0] = color[1] = color[2] = 0;
      for (let k = 0; k < 4; k += 1) {
        const u = ((i + 0.25 + 0.5 * (k & 1)) / size) * 2 - 1;
        const v = 1 - ((j + 0.25 + 0.5 * (k >> 1)) / size) * 2;
        const away = Math.min(1.4, Math.hypot(u, v));
        const up = ((90 - away * (90 - PICTURE.high)) * Math.PI) / 180;
        const flat = Math.cos(up) / Math.max(1e-6, Math.hypot(u, v));
        const one: Color = [0, 0, 0];
        clearSky(u * flat, v * flat, Math.sin(up), mood, sun, one);
        overcast(u * flat, v * flat, Math.sin(up), mood, sun, one);
        for (let c = 0; c < 3; c += 1) color[c] = color[c]! + one[c]! / 4;
      }
      for (let c = 0; c < 3; c += 1) pixels[(j * size + i) * 3 + c] = clamp(Math.round(develop(color[c]!) * 255), 0, 255);
    }
  }
});

export async function paintMood(grid: Grid, mood: Mood, size = 1): Promise<{ front: Painted; back: Painted; top: Painted }> {
  const lit = await makeLit(grid, sunOf(mood));
  const take = async (view: View): Promise<Painted> => ({ wide: view.wide, tall: view.tall, pixels: (await takePicture(lit, mood, view)).pixels });
  const { low, high, wide, tall } = PICTURE;
  const front = await take({ left: -90, right: 90, low, high, wide: wide * size, tall: tall * size });
  const back = await take({ left: 90, right: 270, low, high, wide: (wide * size) / 2, tall: (tall * size) / 2 });
  const disc = 768 * size;
  const top: Painted = { wide: disc, tall: disc, pixels: bytes(disc * disc * 3) };
  await parallel(paintTop, { mood, size: disc, pixels: top.pixels }, disc, 8);
  return { front, back, top };
}
