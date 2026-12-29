import { describe, expect, it } from 'vitest';
import { RISE, ball, dome, flatten, tube, type Flat, type Material, type Rgb } from '../src/draw/mesh';
import { FIGURE_REACH, LOOKS, modelOf, type Look, type Motion } from '../src/draw/models';
import { UNITS, type UnitType } from '../src/sim/defs';

const SOUTH = Math.PI / 2;
const COLORS: Partial<Record<Material, Rgb>> = { fire: [1, 0, 0], water: [0, 0, 1] };
const paint = (material: Material): Rgb => COLORS[material] ?? [0.5, 0.5, 0.5];

const pose = (look: Look, motion: Motion, t: number, facing = 0): Flat => flatten(modelOf(look, motion, t), facing, paint);
const xs = (flat: Flat) => flat.points.filter((_, i) => i % 2 === 0);
const ys = (flat: Flat) => flat.points.filter((_, i) => i % 2 === 1);

/** The color of the triangle that is drawn last, which is the one on top. */
function onTop(flat: Flat): number[] {
  const corner = flat.indices[flat.indices.length - 1]!;
  return flat.colors.slice(corner * 3, corner * 3 + 3);
}

describe('laying a figure flat', () => {
  it('moves what is high up the screen, and leaves the ground as it is', () => {
    const low = pose('mason', 'stand', 0);
    // The boots are around the spot the figure stands on, the hat is above it.
    expect(Math.max(...ys(low))).toBeLessThan(0.15);
    expect(Math.min(...ys(low))).toBeLessThan(-0.7);
  });

  it('draws what is nearer to the viewer on top', () => {
    const north = ball('water', [0, -0.3, 0.2], 0.1);
    const south = ball('fire', [0, 0.3, 0.2], 0.1);
    for (const solids of [[north, south], [south, north]]) {
      const [red, , blue] = onTop(flatten(solids, 0, paint));
      expect(red).toBeGreaterThan(blue!);
    }
    // Turned around, the other one is in front.
    const [red, , blue] = onTop(flatten([north, south], Math.PI, paint));
    expect(blue).toBeGreaterThan(red!);
  });

  it('leaves out the sides that look away', () => {
    const whole = ball('fire', [0, 0, 0], 1);
    const seen = flatten([whole], 0, paint).indices.length / 3;
    const all = whole.faces.reduce((sum, face) => sum + face.length - 2, 0);
    expect(seen).toBeGreaterThan(all * 0.3);
    expect(seen).toBeLessThan(all * 0.7);
  });

  it('lights the top of a ball more than its underside', () => {
    const { points, colors } = flatten([ball('fire', [0, 0, 0], 1)], 0, paint);
    const heights = points.filter((_, i) => i % 2 === 1);
    const top = heights.indexOf(Math.min(...heights));
    const bottom = heights.indexOf(Math.max(...heights));
    expect(colors[top * 3]).toBeGreaterThan(colors[bottom * 3]! + 0.2);
  });

  it('draws an edge line around the outside', () => {
    const flat = flatten([tube('fire', [0, 0, 0], [1, 0, 0], 0.1)], 0, paint);
    const edge = flat.outline[0]!;
    expect(Math.min(...edge.filter((_, i) => i % 2 === 0))).toBeLessThan(Math.min(...xs(flat)));
    expect(Math.max(...edge.filter((_, i) => i % 2 === 1))).toBeGreaterThan(Math.max(...ys(flat)));
  });

  it('keeps a helmet on top of the head inside it', () => {
    const head = ball('water', [0, 0, 0.6], 0.15);
    const helmet = dome('fire', [0, 0, 0.61], [0, 0, 1], 0.17, 1.5);
    const [red, , blue] = onTop(flatten([helmet, head], 0, paint));
    expect(red).toBeGreaterThan(blue!);
  });
});

describe('the models', () => {
  it.each(LOOKS)('draws a sound %s in every direction and at every step', (look) => {
    for (const motion of ['stand', 'walk', 'act'] as const) {
      for (let step = 0; step < 6; step += 1) {
        for (let turn = 0; turn < 8; turn += 1) {
          const flat = pose(look, motion, step / 6, (turn * Math.PI) / 4);
          const corners = flat.points.length / 2;
          expect(flat.colors).toHaveLength(corners * 3);
          expect(flat.indices.length).toBeGreaterThan(0);
          expect(flat.indices.every((i) => i >= 0 && i < corners)).toBe(true);
          expect(flat.colors.every((value) => value >= 0 && value <= 1)).toBe(true);
          // The scene counts on this: it leaves out units that are further than this outside the screen.
          expect([...flat.points, ...flat.outline.flat(), ...flat.shadow.flat()].every((value) => Math.abs(value) < FIGURE_REACH)).toBe(true);
        }
      }
    }
  });

  it.each(['warden', 'rider'] as const)('lets the %s reach out furthest when its blow lands', (look) => {
    // It looks to the right of the screen, which is north-east on the map.
    const reach = (t: number) => Math.max(...xs(pose(look, 'act', t, -Math.PI / 4)));
    expect(reach(0)).toBeGreaterThan(reach(0.5) + 0.1);
    expect(reach(0.5)).toBeGreaterThan(reach(0.88));
  });

  it('throws the cannon back when it fires, and rolls it forward again before the next shot', () => {
    const reach = (t: number) => Math.max(...xs(pose('breaker', 'act', t, -Math.PI / 4)));
    expect(reach(0)).toBeLessThan(reach(0.95) - 0.1);
    expect(reach(0.5)).toBeCloseTo(reach(0.95));
  });

  it.each(['settler', 'warden', 'ranger', 'rider', 'breaker'] as const)('fills the height at which a tap finds a %s', (type: UnitType) => {
    const flat = pose(type === 'settler' ? 'mason' : type, 'stand', 0, SOUTH);
    expect(Math.min(...ys(flat))).toBeLessThan(-UNITS[type].tall * RISE + 0.05);
  });
});
