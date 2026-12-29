import { describe, expect, it } from 'vitest';
import type { Input } from '../src/sim/rider';
import { createPads, dropPads, placePads, readPads, touchPads, type Pads } from '../src/ui/pads';

/** The controls on a phone of 390 by 844 points. */
function pads(swapped = false): Pads {
  const made = createPads();
  placePads(made, 390, 844, 34, swapped);
  return made;
}

function read(from: Pads, dt = 1 / 60): Input {
  const input: Input = { steer: 0, flip: false, slideX: 0, slideY: 0 };
  readPads(from, dt, input);
  return input;
}

describe('the dial', () => {
  it('steers as far as the thumb slides, up to the rim', () => {
    const now = pads();
    const { restX: x, restY: y } = now;
    touchPads(now, [{ id: 1, x, y }]);
    expect(read(now).steer).toBe(0);
    touchPads(now, [{ id: 1, x: x + 15, y }]);
    const some = read(now).steer;
    expect(some).toBeGreaterThan(0.3);
    expect(some).toBeLessThan(0.7);
    touchPads(now, [{ id: 1, x: x - 60, y: y + 20 }]);
    expect(read(now).steer).toBe(-1);
    touchPads(now, []);
    expect(read(now)).toEqual({ steer: 0, flip: false, slideX: 0, slideY: 0 });
  });

  it('comes to a thumb that lands anywhere on its half, and goes home afterwards', () => {
    const now = pads();
    touchPads(now, [{ id: 3, x: 150, y: 500 }]);
    expect([now.dialX, now.dialY]).toEqual([150, 500]);
    expect(read(now).steer).toBe(0);
    touchPads(now, [{ id: 3, x: 180, y: 480 }]);
    expect(read(now).steer).toBeGreaterThan(0.8);
    dropPads(now);
    for (let i = 0; i < 60; i += 1) read(now);
    expect(now.dialX).toBeCloseTo(now.restX, 1);
    expect(now.dialY).toBeCloseTo(now.restY, 1);
  });

  it('comes along with a thumb that goes far, so that the way back is short', () => {
    const now = pads();
    const { restX: x, restY: y } = now;
    touchPads(now, [{ id: 1, x, y }]);
    touchPads(now, [{ id: 1, x: x + 110, y }]);
    expect(read(now).steer).toBe(1);
    touchPads(now, [{ id: 1, x: x + 110 - now.dialRadius * 1.7, y }]);
    expect(read(now).steer).toBeLessThan(-0.5);
  });
});

describe('the button', () => {
  it('is held by its own thumb while the other one steers, in any order', () => {
    const now = pads();
    const left = { id: 1, x: now.restX + 20, y: now.restY };
    const right = { id: 2, x: now.flipX, y: now.flipY };
    touchPads(now, [right]);
    touchPads(now, [right, left]);
    expect(read(now)).toMatchObject({ flip: true });
    expect(read(now).steer).toBeGreaterThan(0.4);
    touchPads(now, [left]);
    expect(read(now).flip).toBe(false);
    expect(read(now).steer).toBeGreaterThan(0.4);
    touchPads(now, [left, right]);
    touchPads(now, [right]);
    expect(read(now)).toMatchObject({ flip: true, steer: 0 });
  });

  it('tells how far the thumb slid: to the right and up', () => {
    const now = pads();
    touchPads(now, [{ id: 2, x: 320, y: 700 }]);
    touchPads(now, [{ id: 2, x: 320 + 46, y: 700 - 92 }]);
    expect(read(now)).toMatchObject({ flip: true, slideX: 1, slideY: 2 });
    touchPads(now, []);
    expect(read(now)).toMatchObject({ flip: false, slideX: 0, slideY: 0 });
  });

  it('stays with its thumb when that slides over to the other half', () => {
    const now = pads();
    touchPads(now, [{ id: 2, x: 210, y: 700 }]);
    touchPads(now, [{ id: 2, x: 100, y: 700 }]);
    expect(read(now)).toMatchObject({ flip: true, steer: 0 });
    // A third finger changes nothing.
    touchPads(now, [{ id: 2, x: 100, y: 700 }, { id: 7, x: 300, y: 300 }]);
    expect(now.pressing).toBe(2);
    expect(now.steering).toBeNull();
  });
});

describe('the places of the controls', () => {
  it('are mirrored for the left hand', () => {
    const [now, other] = [pads(), pads(true)];
    expect(other.restX).toBeGreaterThan(195);
    expect(other.flipX).toBeLessThan(195);
    expect(Math.abs(other.flipX - (390 - now.flipX))).toBeLessThan(1);
    touchPads(other, [{ id: 1, x: 330, y: 700 }]);
    expect(other.steering).toBe(1);
  });

  it('are inside of the screen and apart from each other on every phone and tablet', () => {
    for (const [width, height, bottom] of [[320, 568, 0], [375, 667, 0], [390, 844, 34], [430, 932, 34], [820, 1180, 20], [1024, 1366, 20]] as const) {
      const now = createPads();
      placePads(now, width, height, bottom, false);
      expect(now.restX - now.dialRadius).toBeGreaterThan(8);
      expect(now.flipX + now.flipRadius).toBeLessThan(width - 8);
      expect(now.restY + now.dialRadius).toBeLessThan(height - bottom);
      expect(now.flipX - now.flipRadius - now.restX - now.dialRadius).toBeGreaterThan(60);
      expect(now.dialRadius).toBeGreaterThan(35);
      expect(now.dialRadius).toBeLessThan(70);
    }
  });
});
