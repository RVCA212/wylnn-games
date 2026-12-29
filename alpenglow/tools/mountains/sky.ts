/** The sky behind the mountains. */
import type { Mood, Rgb } from '../../src/world/light';
import { clamp, fractal, mix, noise, step } from './noise';

export type Color = [number, number, number];

/** The clear sky. */
export function clearSky(x: number, y: number, z: number, mood: Mood, sun: Rgb, out: Color): void {
  const high = Math.pow(clamp(z, 0, 1), 0.55);
  const near = Math.max(0, x * sun[0] + y * sun[1] + z * sun[2]);
  // Round the sun the sky is pale first, and warm only close to it.
  const wide = near ** 5 * 0.5;
  const close = near ** 40 * 0.55 + near ** 400 * 3;
  for (let k = 0; k < 3; k += 1) {
    const base = mix(mood.skyLow[k]!, mood.skyHigh[k]!, high);
    out[k] = mix(base, mood.skyLow[k]! * 1.25, wide) + mood.glow[k]! * close;
  }
}

/** How thick the clouds are over a place on the map, in units of about two kilometres. */
function thickness(x: number, y: number, cover: number): number {
  // Drawn out by the wind, and torn at the edges.
  const wx = x + noise(x * 0.7, y * 0.7, 201) * 0.9 + noise(x * 2.1, y * 2.1, 203) * 0.26;
  const wy = y + noise(x * 0.7, y * 0.7, 202) * 0.7 + noise(x * 2.1, y * 2.1, 204) * 0.2;
  const u = wx * 0.94 + wy * 0.34;
  const v = wy * 0.94 - wx * 0.34;
  const large = fractal(u * 0.3, v * 0.62, 211, 2, 0.5);
  const fine = fractal(u * 0.95, v * 2.3, 221, 6, 0.56);
  return large * 0.95 + fine * 0.62 + (cover - 0.62) * 0.95;
}

/** Puts the clouds over the color of the clear sky. */
export function overcast(x: number, y: number, z: number, mood: Mood, sun: Rgb, color: Color): void {
  if (z < 0.012) return;
  const far = 1 / (z + 0.035);
  const px = x * far * 1.25;
  const py = y * far * 1.25;
  const here = thickness(px, py, mood.clouds);
  if (here <= 0) return;
  const cover = 1 - Math.exp(-here * 7.5);
  // Light has to come through the cloud between here and the sun.
  let above = 0;
  const flat = Math.hypot(sun[0], sun[1]);
  for (let k = 1; k <= 4; k += 1) above += Math.max(0, thickness(px + (sun[0] / flat) * k * 0.075, py + (sun[1] / flat) * k * 0.075, mood.clouds));
  const lit = Math.exp(-above * 1.15) * 0.82 + 0.18 * Math.exp(-here * 1.5);
  const near = Math.max(0, x * sun[0] + y * sun[1] + z * sun[2]);
  const silver = near ** 8 * (1 - cover) * 1.4;
  // Far clouds sink into the haze at the horizon.
  const seen = cover * step(0.012, 0.16, z) * 0.96;
  for (let k = 0; k < 3; k += 1) {
    const cloud = mix(mood.cloudShade[k]!, mood.cloudLit[k]!, clamp(lit * 1.18, 0, 1)) + mood.glow[k]! * silver;
    color[k] = mix(color[k]!, cloud, seen);
  }
}
