/** The sky behind the mountains. */
import type { Mood, Rgb } from '../../src/world/light';
import { clamp, mix } from './noise';

export type Color = [number, number, number];

/** The clear sky. */
export function clearSky(x: number, y: number, z: number, mood: Mood, sun: Rgb, out: Color): void {
  const high = Math.pow(clamp(z, 0, 1), 0.44);
  const near = Math.max(0, x * sun[0] + y * sun[1] + z * sun[2]);
  // Peach on the side of the sun, pink on the other one.
  const warm = 0.5 + 0.5 * (x * sun[0] + y * sun[1]) / Math.max(1e-6, Math.hypot(x, y) * Math.hypot(sun[0], sun[1]));
  // Round the sun the sky is pale first, and warm only close to it.
  const wide = near ** 9 * 0.45;
  const close = near ** 40 * 0.55 + near ** 400 * 3;
  for (let k = 0; k < 3; k += 1) {
    const base = mix(mix(mood.skyAway[k]!, mood.skyLow[k]!, warm), mood.skyHigh[k]!, high);
    out[k] = mix(base, mood.skyLow[k]! * 1.25, wide) + mood.glow[k]! * close;
  }
}
