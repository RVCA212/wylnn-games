/** The times of day. The numbers are those of skispil (`TIMES` in its `render/world.js`). */
export type Rgb = readonly [number, number, number];

export type MoodId = 'morning' | 'sunset' | 'night';

export interface Mood {
  id: MoodId;
  name: string;
  /** Where the sun is: 90 is straight down the hill, 180 is to the left; and how high, in degrees. */
  az: number;
  el: number;
  sun: Rgb;
  /** How strong it is. */
  si: number;
  top: Rgb;
  hor: Rgb;
  fog: Rgb;
  env: number;
  exp: number;
  glint: number;
  night?: boolean;
  /** How much the air covers per metre. */
  luftD: number;
  luftG: number;
  /** What only the picture of the sky needs. */
  sky: Record<string, number | readonly number[]>;
}

export const MOODS: readonly Mood[] = [
  { id: 'morning', name: 'Morning', az: 147, el: 30, sun: [1, 0.9, 0.75], si: 4.4, top: [0.022, 0.125, 0.48], hor: [0.43, 0.65, 0.95], fog: [0.42, 0.62, 0.92], env: 0.58, exp: 0.9, glint: 1, luftG: 0.3, luftD: 0.00015, sky: { skyer: 0.37, skyBase: 1.5, skyTyk: 1.7, skyLys: 1.15, skyNed: 0.2, skySeed: 3.7, 'slør': 0.4, dis: 0.3 } },
  { id: 'sunset', name: 'Sunset', az: 122, el: 8.5, sun: [1, 0.65, 0.4], si: 5.4, top: [0.075, 0.17, 0.5], hor: [0.76, 0.47, 0.4], fog: [0.5, 0.38, 0.5], env: 0.72, exp: 0.95, glint: 0.8, luftG: 0.6, luftD: 0.00018, sky: { skyer: 0.36, skyBase: 2, skyTyk: 1.2, skyLys: 1, skyNed: 0.1, skySeed: 6.1, 'slør': 0.6, dis: 0.85, baelte: [0.26, 0.1, 0.16] } },
  { id: 'night', name: 'Night', az: 118, el: 33, sun: [0.55, 0.7, 1], si: 0.5, top: [0.004, 0.009, 0.032], hor: [0.02, 0.036, 0.085], fog: [0.012, 0.022, 0.055], env: 0.55, exp: 1.25, glint: 1.2, night: true, luftG: 0.05, luftD: 0.0002, sky: { skyer: 0.34, skyBase: 1.9, skyTyk: 1, skyLys: 0.1, skySeed: 21.4, 'slør': 0, dis: 0.1, nord: 1 } },
];

export const moodOf = (id: MoodId): Mood => MOODS.find((mood) => mood.id === id) ?? MOODS[0]!;

/** From a place to the sun. */
export function sunOf({ az, el }: Mood): [number, number, number] {
  const a = (az * Math.PI) / 180;
  const e = (el * Math.PI) / 180;
  return [Math.cos(a) * Math.cos(e), Math.sin(e), -Math.sin(a) * Math.cos(e)];
}

/** What reaches the snow: straight from the sun, from the sky above, and back from the snow below. */
export function lightOf(mood: Mood): { sunlight: Rgb; skylight: Rgb; bounce: Rgb } {
  const e = Math.max(0.3, Math.sin((mood.el * Math.PI) / 180));
  const each = (f: (i: 0 | 1 | 2) => number): Rgb => [f(0), f(1), f(2)];
  const clouds = mood.night ? 0 : 0.2;
  return {
    sunlight: each((i) => (mood.sun[i] * mood.si) / Math.PI),
    skylight: each((i) => mood.env * (mood.hor[i] * 0.55 + mood.top[i] * 0.45 + clouds) + (mood.night ? 0.01 : 0.03)),
    bounce: each((i) => mood.env * (mood.sun[i] * mood.si * 0.16 * e + mood.hor[i] * 0.34)),
  };
}

/** The tone mapping "neutral" of the Khronos Group, as three.js has it, for the tools. The game has it in `look.ts`. */
export function neutral(r: number, g: number, b: number): [number, number, number] {
  const least = Math.min(r, g, b);
  const off = least < 0.08 ? least - 6.25 * least * least : 0.04;
  let c: [number, number, number] = [r - off, g - off, b - off];
  const peak = Math.max(...c);
  if (peak < 0.76) return c;
  const next = 1 - 0.0576 / (peak + 0.24 - 0.76);
  c = [(c[0] * next) / peak, (c[1] * next) / peak, (c[2] * next) / peak];
  const k = 1 - 1 / (0.15 * (peak - next) + 1);
  return [c[0] + (next - c[0]) * k, c[1] + (next - c[1]) * k, c[2] + (next - c[2]) * k];
}
