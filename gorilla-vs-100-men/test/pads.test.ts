import { describe, expect, it } from 'vitest';
import { BUTTONS, createPads, donePads, dropPads, placePads, readPads, touchPads, type Pads } from '../src/ui/pads';
import { wished } from './stuff';

/** Phones and tablets on their side: width, height, and what is taken at the left, at the right and at the bottom. */
const SCREENS: readonly (readonly [number, number, number, number, number])[] = [
  [844, 390, 59, 59, 21],
  [932, 430, 59, 59, 21],
  [667, 375, 0, 0, 0],
  [740, 360, 32, 0, 0],
  [915, 412, 0, 40, 16],
  [1024, 768, 0, 0, 20],
  [1366, 1024, 0, 0, 20],
];
const PHONE = SCREENS[0]!;
const onScreen = ([width, height, left, right, bottom] = PHONE, swapped = false): Pads => {
  const pads = createPads();
  placePads(pads, width, height, { left, right, bottom }, swapped);
  return pads;
};
const wants = (pads: Pads, yaw = 0) => {
  const wish = wished();
  readPads(pads, wish, yaw);
  // No -0, please.
  wish.x += 0;
  wish.z += 0;
  return wish;
};
const at = (pads: Pads, name: (typeof BUTTONS)[number], id = 1) => ({ id, x: pads.buttons[name].x, y: pads.buttons[name].y });

describe('where the controls are', () => {
  it.each(SCREENS)('on a screen of %i × %i', (...screen) => {
    const [width, height, left, right, bottom] = screen;
    for (const swapped of [false, true]) {
      const pads = onScreen(screen, swapped);
      const all = BUTTONS.map((name) => pads.buttons[name]);
      for (const { x, y, r } of all) {
        expect(x - r).toBeGreaterThanOrEqual(left);
        expect(x + r).toBeLessThanOrEqual(width - right);
        expect(y - r).toBeGreaterThanOrEqual(0);
        expect(y + r).toBeLessThanOrEqual(height - bottom);
        // A thumb needs 44 points.
        expect(r * 2).toBeGreaterThan(44);
        // The upper right corner belongs to the pause button of the app.
        const [dx, dy] = [Math.max(0, width - right - 64 - x), Math.max(0, y - 64)];
        expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(r);
        // And the thumb on the stick has its own side.
        expect(Math.hypot(x - pads.restX, y - pads.restY)).toBeGreaterThan(r + pads.reach * 1.5);
      }
      all.forEach((a, i) => {
        for (const b of all.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r);
      });
      expect(pads.restX - pads.reach).toBeGreaterThanOrEqual(0);
      expect(pads.restY + pads.reach).toBeLessThanOrEqual(height);
    }
  });

  it('is the other way round for the left hand', () => {
    const [usual, swapped] = [onScreen(), onScreen(PHONE, true)];
    for (const name of BUTTONS) expect(swapped.buttons[name]).toMatchObject({ x: 844 - usual.buttons[name].x, y: usual.buttons[name].y });
    expect(swapped.restX).toBe(844 - usual.restX);
    touchPads(swapped, [{ id: 1, x: 700, y: 250 }, at(swapped, 'slam', 2)]);
    expect(swapped.stick).toBe(1);
    expect(wants(swapped).slam).toBe(true);
  });
});

describe('the stick', () => {
  it('goes where the thumb is, and he runs where it points, as the picture looks', () => {
    const pads = onScreen();
    touchPads(pads, [{ id: 4, x: 200, y: 250 }]);
    expect(wants(pads)).toMatchObject({ x: 0, z: 0 });
    touchPads(pads, [{ id: 4, x: 200, y: 200 }]);
    expect(wants(pads).z).toBeCloseTo(1);
    expect(wants(pads).x).toBeCloseTo(0);
    // The picture looks along x: then that is ahead.
    expect(wants(pads, Math.PI / 2).x).toBeCloseTo(1);
    touchPads(pads, [{ id: 4, x: 260, y: 200 }]);
    touchPads(pads, [{ id: 4, x: 320, y: 200 }]);
    // To the right is minus x when one looks along z.
    expect(wants(pads).x).toBeLessThan(-0.95);
    touchPads(pads, []);
    expect(wants(pads)).toMatchObject({ x: 0, z: 0 });
    expect([pads.baseX, pads.baseY]).toEqual([pads.restX, pads.restY]);
  });

  it('never wants more than all, and does nothing for a thumb that only trembles', () => {
    const pads = onScreen();
    touchPads(pads, [{ id: 1, x: 150, y: 250 }]);
    touchPads(pads, [{ id: 1, x: 154, y: 247 }]);
    expect(wants(pads)).toMatchObject({ x: 0, z: 0 });
    for (let angle = 0; angle < 6.3; angle += 0.3) {
      touchPads(pads, [{ id: 1, x: 150 + Math.cos(angle) * 300, y: 250 + Math.sin(angle) * 300 }]);
      const { x, z } = wants(pads, angle);
      expect(Math.hypot(x, z)).toBeCloseTo(1);
    }
  });

  it('turns round at once after a long pull', () => {
    const pads = onScreen();
    touchPads(pads, [{ id: 1, x: 100, y: 250 }]);
    touchPads(pads, [{ id: 1, x: 300, y: 250 }]);
    expect(wants(pads).x).toBeCloseTo(-1);
    touchPads(pads, [{ id: 1, x: 205, y: 250 }]);
    expect(wants(pads).x).toBeGreaterThan(0.95);
  });
});

describe('the buttons', () => {
  it('keep a tap until the fight has seen it, however short it was', () => {
    for (const name of BUTTONS) {
      const pads = onScreen();
      touchPads(pads, [at(pads, name)]);
      touchPads(pads, []);
      expect(wants(pads)[name]).toBe(true);
      expect(BUTTONS.filter((other) => wants(pads)[other])).toEqual([name]);
      donePads(pads);
      expect(wants(pads)[name]).toBe(false);
    }
  });

  it('go on only with the large one while it is down', () => {
    for (const name of BUTTONS) {
      const pads = onScreen();
      touchPads(pads, [at(pads, name)]);
      donePads(pads);
      touchPads(pads, [at(pads, name)]);
      expect(wants(pads)[name]).toBe(name === 'swipe');
    }
  });

  it('take a thumb that misses by a bit, and one that slides over', () => {
    const pads = onScreen();
    const { x, y, r } = pads.buttons.roar;
    touchPads(pads, [{ id: 1, x: x - r * 1.25, y }]);
    expect(wants(pads).roar).toBe(true);
    donePads(pads);
    touchPads(pads, []);
    touchPads(pads, [at(pads, 'swipe')]);
    donePads(pads);
    touchPads(pads, [at(pads, 'slam')]);
    expect(wants(pads)).toMatchObject({ slam: true, swipe: false });
  });

  it('work while the other thumb holds the stick, and while a third finger turns the picture', () => {
    const pads = onScreen();
    const stick = { id: 1, x: 150, y: 250 };
    touchPads(pads, [stick]);
    touchPads(pads, [{ ...stick, y: 180 }, at(pads, 'swipe', 2)]);
    touchPads(pads, [{ ...stick, y: 180 }, at(pads, 'swipe', 2), { id: 3, x: 560, y: 120 }]);
    expect(pads.taps).toBe(3);
    touchPads(pads, [{ ...stick, y: 180 }, at(pads, 'swipe', 2), { id: 3, x: 600, y: 120 }]);
    expect(pads.turn).toBeGreaterThan(0.2);
    expect(wants(pads)).toMatchObject({ swipe: true });
    expect(wants(pads).z).toBeCloseTo(1);
  });

  it('forget everything when the touches are lost', () => {
    const pads = onScreen();
    touchPads(pads, [{ id: 1, x: 150, y: 250 }, at(pads, 'grab', 2), { id: 3, x: 500, y: 100 }]);
    dropPads(pads);
    expect(wants(pads)).toEqual(wished());
    expect(pads).toMatchObject({ stick: null, look: null, taps: 0, turn: 0, known: [] });
    expect(Object.values(pads.buttons).every(({ finger }) => finger === null)).toBe(true);
  });
});
