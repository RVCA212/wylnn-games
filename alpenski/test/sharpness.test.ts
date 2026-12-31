import { describe, expect, it } from 'vitest';
import { createSharpness, watchPace, type Sharpness } from '../src/render/sharpness';

/** Lets pictures go by that take as long as the phone says for a number of pixels, and tells how often that number changed. */
function show(state: Sharpness, seconds: number, takes: (pixels: number) => number): number {
  let changes = 0;
  for (let time = 0; time < seconds; ) {
    const dt = takes(state.pixels);
    time += dt;
    if (watchPace(state, dt)) changes += 1;
  }
  return changes;
}

/** A screen shows a picture only every sixtieth of a second. */
const shown = (seconds: number): number => Math.ceil(seconds * 60 - 1e-6) / 60;

describe('how sharp the picture is', () => {
  it('stays the sharpest on a fast phone, also when a picture is late now and then', () => {
    const state = createSharpness(3);
    expect(state.pixels).toBe(2);
    let n = 0;
    expect(show(state, 120, () => ((n += 1) % 20 === 0 ? 1 / 15 : 1 / 60))).toBe(0);
    expect(show(state, 60, () => 1 / 120)).toBe(0);
  });

  it('has fewer pixels where that makes it faster, and no fewer than needed', () => {
    const weak = createSharpness(3);
    // 27 ms for each picture with the most pixels.
    expect(show(weak, 60, (pixels) => shown(0.00675 * pixels * pixels))).toBe(2);
    expect(weak.pixels).toBe(1.5);
    const weaker = createSharpness(3);
    show(weaker, 60, (pixels) => shown(0.02 * pixels * pixels));
    expect(weaker.pixels).toBe(1.25);
  });

  it('is the sharpest again when fewer pixels do not help, as in a phone that saves its battery', () => {
    const state = createSharpness(3);
    expect(show(state, 60, () => 1 / 30)).toBe(4);
    expect(state.pixels).toBe(2);
    // And it does not try again and again.
    expect(show(state, 600, () => 1 / 30)).toBe(0);
  });

  it('leaves a coarse screen as it is', () => {
    const state = createSharpness(1);
    expect(show(state, 60, () => 1 / 20)).toBe(0);
    expect(state.pixels).toBe(1);
  });
});
