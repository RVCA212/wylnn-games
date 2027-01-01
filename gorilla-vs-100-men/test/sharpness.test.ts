import { expect, it } from 'vitest';
import { createSharpness, watchPace } from '../src/render/sharpness';

/** Plays for so many seconds on a phone that needs `cost(pixels)` seconds for a picture. Gives back how often the sharpness changed. */
const run = (density: number, cost: (pixels: number) => number, seconds = 120) => {
  const state = createSharpness(density);
  let changes = 0;
  for (let time = 0; time < seconds; ) {
    const dt = Math.max(1 / 60, cost(state.pixels));
    time += dt;
    changes += watchPace(state, dt) ? 1 : 0;
  }
  return { ...state, changes };
};

it('leaves a fast phone alone', () => {
  expect(run(3, () => 0.008)).toMatchObject({ pixels: 2, changes: 0 });
  expect(run(1, () => 0.008)).toMatchObject({ pixels: 1, changes: 0 });
  // A picture now and then that takes longer does not matter.
  let many = 0;
  expect(run(3, () => ((many += 1) % 40 ? 0.01 : 0.06))).toMatchObject({ pixels: 2, changes: 0 });
});

it('takes pixels away from a slow one, until it is fast enough', () => {
  const { pixels, changes } = run(3, (sharp) => 0.0085 * sharp * sharp);
  expect(pixels).toBeLessThan(2);
  expect(pixels).toBeGreaterThanOrEqual(1.25);
  expect(0.0085 * pixels * pixels).toBeLessThan(1 / 40);
  expect(changes).toBeLessThan(4);
});

it('gives them back when they were not the reason', () => {
  // A phone that saves its battery: 30 pictures a second, whatever they cost.
  expect(run(3, () => 1 / 30)).toMatchObject({ pixels: 2, settled: true });
  // And one that is slow, but at least faster than before, keeps what it has.
  expect(run(3, (sharp) => 0.02 + 0.01 * sharp * sharp)).toMatchObject({ pixels: 1.25, settled: true });
});
