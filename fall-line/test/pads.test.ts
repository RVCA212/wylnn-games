import { describe, expect, it } from 'vitest';
import { HOLDS, type Input } from '../src/sim/racer';
import { createPads, dropPads, placePads, readPads, touchPads, type Pads } from '../src/ui/pads';

/** The controls on a phone of 390 by 844 points. */
function pads(swapped = false): Pads {
  const made = createPads();
  placePads(made, 390, 844, 34, swapped);
  return made;
}

function read(from: Pads, dt = 1 / 60): Input {
  const input: Input = { steer: 0, brake: 0, tap: false };
  readPads(from, dt, input);
  return input;
}

describe('the arrows', () => {
  it('steer as far as the thumb slides, and on an arrow as hard as the edges hold', () => {
    const now = pads();
    const { restX: x, restY: y, apart } = now;
    touchPads(now, [{ id: 1, x, y }]);
    expect(read(now)).toEqual({ steer: 0, brake: 0, tap: false });
    touchPads(now, [{ id: 1, x: x + apart / 2, y }]);
    expect(read(now).steer).toBeCloseTo(HOLDS / 2, 5);
    touchPads(now, [{ id: 1, x: x + apart, y }]);
    expect(read(now).steer).toBeCloseTo(HOLDS, 5);
    touchPads(now, [{ id: 1, x: x - apart * 1.7, y }]);
    expect(read(now)).toEqual({ steer: -1, brake: 0, tap: false });
    touchPads(now, []);
    expect(read(now)).toEqual({ steer: 0, brake: 0, tap: false });
  });

  it('steer at once when the thumb comes down on one of them', () => {
    for (const hand of [-1, 1]) {
      const now = pads();
      touchPads(now, [{ id: 1, x: now.restX + hand * now.apart, y: now.restY }]);
      expect(read(now).steer).toBeCloseTo(hand * HOLDS, 5);
    }
  });

  it('come to a thumb that lands anywhere on their half, and go home afterwards', () => {
    const now = pads();
    touchPads(now, [{ id: 3, x: 150, y: 500 }]);
    expect([now.midX, now.midY]).toEqual([150, 500]);
    expect(read(now)).toMatchObject({ steer: 0, brake: 0 });
    touchPads(now, [{ id: 3, x: 150 + now.apart, y: 480 }]);
    expect(read(now).steer).toBeCloseTo(HOLDS, 5);
    dropPads(now);
    for (let i = 0; i < 60; i += 1) read(now);
    expect(now.midX).toBeCloseTo(now.restX, 1);
    expect(now.midY).toBeCloseTo(now.restY, 1);
  });

  it('come along with a thumb that goes far, so that the way back is short', () => {
    const now = pads();
    const { restX: x, restY: y, apart } = now;
    touchPads(now, [{ id: 1, x, y }]);
    touchPads(now, [{ id: 1, x: x + 140, y }]);
    expect(read(now).steer).toBe(1);
    touchPads(now, [{ id: 1, x: x + 140 - apart * 2.2, y }]);
    expect(read(now).steer).toBeLessThan(-0.4);
  });
});

describe('the buttons', () => {
  it('jump once for each time the thumb goes down', () => {
    const now = pads();
    const finger = { id: 2, x: now.jumpX, y: now.jumpY };
    touchPads(now, [finger]);
    expect(read(now).tap).toBe(true);
    touchPads(now, [{ ...finger, x: finger.x + 3 }]);
    expect(read(now).tap).toBe(false);
    touchPads(now, []);
    touchPads(now, [finger]);
    expect(read(now).tap).toBe(true);
  });

  it('do not lose a jump that goes down and up between two pictures', () => {
    const now = pads();
    touchPads(now, [{ id: 2, x: 320, y: 700 }]);
    touchPads(now, []);
    expect(read(now).tap).toBe(true);
    expect(read(now).tap).toBe(false);
  });

  it('jump anywhere on their half, while the other thumb steers', () => {
    const now = pads();
    const left = { id: 1, x: now.restX + 30, y: now.restY };
    touchPads(now, [left]);
    touchPads(now, [left, { id: 2, x: 230, y: 380 }]);
    expect(read(now)).toMatchObject({ tap: true, brake: 0 });
    expect(read(now).steer).toBeGreaterThan(0.4);
    // A third finger changes nothing.
    touchPads(now, [left, { id: 2, x: 230, y: 380 }, { id: 7, x: 300, y: 300 }]);
    expect(read(now).tap).toBe(false);
    expect([now.steering, now.jumping]).toEqual([1, 2]);
  });

  it('brake as long as the thumb is on the small one, and that is no jump', () => {
    const now = pads();
    touchPads(now, [{ id: 2, x: now.brakeX, y: now.brakeY }]);
    expect(read(now)).toEqual({ steer: 0, brake: 1, tap: false });
    expect(read(now).brake).toBe(1);
    // The other thumb can jump and steer all the same.
    touchPads(now, [{ id: 2, x: now.brakeX, y: now.brakeY }, { id: 5, x: now.jumpX, y: now.jumpY }]);
    expect(read(now)).toEqual({ steer: 0, brake: 1, tap: true });
    touchPads(now, []);
    expect(read(now)).toEqual({ steer: 0, brake: 0, tap: false });
  });
});

describe('the places of the controls', () => {
  it('are mirrored for the left hand', () => {
    const [now, other] = [pads(), pads(true)];
    expect(other.restX).toBeCloseTo(390 - now.restX, 5);
    expect(other.jumpX).toBeCloseTo(390 - now.jumpX, 5);
    expect(other.brakeX).toBeCloseTo(390 - now.brakeX, 5);
    touchPads(other, [{ id: 1, x: 330, y: 700 }, { id: 2, x: 60, y: 600 }]);
    expect([other.steering, other.jumping]).toEqual([1, 2]);
  });

  it('are inside of the screen on every phone and tablet, and do not touch each other', () => {
    for (const [width, height, bottom] of [[320, 568, 0], [360, 640, 0], [375, 667, 0], [390, 844, 34], [430, 932, 34], [820, 1180, 20], [1024, 1366, 20]] as const) {
      for (const swapped of [false, true]) {
        const now = createPads();
        placePads(now, width, height, bottom, swapped);
        const circles = [[now.restX - now.apart, now.restY, now.arrowRadius], [now.restX + now.apart, now.restY, now.arrowRadius], [now.jumpX, now.jumpY, now.jumpRadius], [now.brakeX, now.brakeY, now.brakeRadius]] as const;
        for (const [x, y, radius] of circles) {
          expect(x - radius).toBeGreaterThan(8);
          expect(x + radius).toBeLessThan(width - 8);
          expect(y + radius).toBeLessThan(height - bottom);
        }
        circles.forEach(([x, y, radius], i) => {
          for (const other of circles.slice(i + 1)) expect(Math.hypot(x - other[0], y - other[1])).toBeGreaterThan(radius + other[2] + 4);
        });
        expect(now.arrowRadius).toBeGreaterThan(29);
        expect(now.jumpRadius).toBeLessThan(60);
      }
    }
  });
});
