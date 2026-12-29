/**
 * A small seeded random source (mulberry32). Its whole state is one number
 * that lives on the object passed in, so it is saved together with the world
 * and the same seed always gives the same match.
 */
export function nextRandom(source: { rngState: number }): number {
  source.rngState = (source.rngState + 0x6d2b79f5) | 0;
  let t = source.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
