/** Small arithmetic that everything uses. */

export const TAU = Math.PI * 2;

export const clamp = (value: number, low = 0, high = 1): number => (value < low ? low : value > high ? high : value);
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 0 below a, 1 above b, and soft in between. */
export function smoothstep(a: number, b: number, value: number): number {
  const t = clamp((value - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** How much of the way to go in `dt` seconds to follow something softly: the same at every frame rate. */
export const follow = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/** An angle from -π to π. */
export function wrap(angle: number): number {
  const a = angle % TAU;
  return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a;
}

/** Turns `from` towards `to` by at most `step`, the short way round. */
export function turnTo(from: number, to: number, step: number): number {
  const way = wrap(to - from);
  return wrap(from + clamp(way, -step, step));
}

export type Roll = () => number;

/** Random numbers from 0 to 1 that are the same every time for the same seed. */
export function createRoll(seed: number): Roll {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
