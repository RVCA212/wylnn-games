import { describe, expect, it } from 'vitest';
import { emptyInput } from '../src/core/controller';
import { Pads, straighten, Thumb } from '../src/ride/thumbs';

const insets = { top: 0, right: 47, bottom: 21, left: 47 };
const glass = () => {
  const pads = new Pads();
  pads.place(844, 390, insets);
  return pads;
};
const finger = (id: number, x: number, y: number, t: number) => ({ id, x, y, t });

describe('a thumb', () => {
  it('has its middle where it lands, and takes it along over the rim', () => {
    const thumb = new Thumb();
    thumb.radius = 50;
    thumb.down(100, 100, 0);
    expect([thumb.x, thumb.y]).toEqual([0, 0]);
    thumb.move(200, 100, 0.1);
    expect(thumb.x).toBeCloseTo(1);
    expect(thumb.middleX).toBeCloseTo(150);
    thumb.move(150, 100, 0.2);
    expect(thumb.x).toBeCloseTo(0);
  });

  it('stays out after a flick, and goes back after a slow lift', () => {
    for (const [flicks, seconds, stays] of [[true, 0.01, true], [true, 0.12, false], [false, 0.01, false]] as const) {
      const thumb = new Thumb(flicks);
      thumb.radius = 50;
      thumb.down(100, 100, 0);
      for (let i = 1; i <= 24; i += 1) thumb.move(100 - i * 2, 100, (i * seconds) / 6);
      expect(thumb.up(4 * seconds)).toBe(stays);
      expect(thumb.x < -0.5).toBe(stays);
    }
  });

  it('waits for the lip before it goes back', () => {
    const thumb = new Thumb(true);
    thumb.radius = 50;
    thumb.down(100, 100, 0);
    thumb.move(60, 100, 0.02);
    thumb.up(0.02);
    for (let i = 0; i < 48; i += 1) thumb.tick(1 / 60, true);
    expect(thumb.x).toBeLessThan(-0.7);
    for (let i = 0; i < 60; i += 1) thumb.tick(1 / 60, true);
    expect(thumb.free).toBe(true);
  });

  it('is straightened close to level, and not on the diagonal', () => {
    expect(straighten(1, 0.2)[1]).toBeCloseTo(0);
    const [x, y] = straighten(0.7, 0.7);
    expect(x).toBeCloseTo(y);
  });
});

describe('the glass', () => {
  it('gives each half of the screen to its own thumb', () => {
    const pads = glass();
    pads.touch([finger(1, 200, 200, 0), finger(2, 600, 200, 0)], [], false);
    pads.touch([finger(1, 260, 200, 0.1), finger(2, 600, 140, 0.1)], [], false);
    const out = pads.read(emptyInput(), 1 / 60, false, false);
    expect(out.lean).toBeGreaterThan(0.9);
    expect(out.ty).toBeGreaterThan(0.9);
    expect(pads.read(emptyInput(), 1 / 60, false, true).ty).toBeLessThan(-0.9);
  });

  it('knows its buttons, and lets them go', () => {
    const pads = glass();
    const { x, y } = pads.spots.pop;
    pads.touch([finger(3, x, y, 0)], [], false);
    expect(pads.read(emptyInput(), 1 / 60, false, false).crouch).toBe(1);
    pads.touch([], [finger(3, x, y, 0.3)], false);
    expect(pads.read(emptyInput(), 1 / 60, false, false).crouch).toBe(0);
    pads.touch([finger(4, x, y, 1)], [], false);
    // The phone took the finger away without a word.
    pads.touch([], [], false);
    expect(pads.pressed.pop).toBe(false);
  });

  it('starts again on a tap after a fall only, and not for a thumb that was down already', () => {
    const pads = glass();
    pads.touch([finger(1, 200, 200, 0)], [], false);
    pads.touch([], [finger(1, 200, 200, 0.1)], true);
    expect(pads.taps).toEqual([]);
    pads.touch([finger(2, 200, 200, 1)], [], true);
    pads.touch([], [finger(2, 203, 200, 1.1)], true);
    expect(pads.taps).toEqual(['again']);
  });

  it('keeps all buttons on the screen, apart from each other, and out of the corner of the app', () => {
    for (const [width, height] of [[667, 375], [844, 390], [956, 440], [1194, 834]] as const) {
      const pads = new Pads();
      pads.place(width, height, insets);
      const spots = Object.entries(pads.spots);
      for (const [name, { x, y, r }] of spots) {
        expect(x - r, name).toBeGreaterThanOrEqual(insets.left);
        expect(x + r, name).toBeLessThanOrEqual(width - insets.right);
        expect(y - r, name).toBeGreaterThanOrEqual(0);
        expect(Math.hypot(width - insets.right - x, y) > 60, name).toBe(true);
      }
      for (const [a, one] of spots) for (const [b, two] of spots) if (a < b) expect(Math.hypot(one.x - two.x, one.y - two.y), `${a} ${b}`).toBeGreaterThan(one.r + two.r);
    }
  });
});
