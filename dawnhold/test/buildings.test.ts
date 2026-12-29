import { describe, expect, it } from 'vitest';
import { box, drawingOrder, layOut, type Block } from '../src/draw/blocks';
import { BUILDING_HEIGHT, BUILDING_SIDE, buildingModel, isSolid } from '../src/draw/buildings';
import { RISE, type Material, type Rgb } from '../src/draw/mesh';
import { BUILDINGS, LAST_ERA, type BuildingType } from '../src/sim/defs';

const COLORS: Partial<Record<Material, Rgb>> = { fire: [1, 0, 0], water: [0, 0, 1] };
const paint = (material: Material): Rgb => COLORS[material] ?? [0.5, 0.5, 0.5];
const TYPES = Object.keys(BUILDINGS) as BuildingType[];
const brightness = (color: readonly number[]) => color[0]! + color[1]! + color[2]!;

describe('laying blocks flat', () => {
  it('shows the south side, the east side and the top of a box', () => {
    const { shapes, top } = layOut([box('stone', [0, 0, 0], [1, 1, 1])], paint);
    expect(shapes).toHaveLength(3);
    // The corner in the north is the highest one on screen.
    expect(top).toBeCloseTo(RISE);
  });

  it('lights the top most, and the south side more than the east side', () => {
    const [south, east, top] = layOut([box('stone', [0, 0, 0], [1, 1, 1])], paint).shapes.map((shape) => brightness(shape.color));
    expect(top).toBeGreaterThan(south!);
    expect(south).toBeGreaterThan(east! + 0.2);
  });

  it('draws what is behind first, in whatever order the blocks come', () => {
    const behind = box('stone', [0, 0, 0], [1, 1, 1]);
    const south = box('stone', [0, 1.2, 0], [1, 2, 1]);
    const east = box('stone', [1.2, 0, 0], [2, 1, 1]);
    const above = box('stone', [0, 0, 1], [1, 1, 2]);
    const order = (blocks: Block[]) => drawingOrder(blocks).map((at) => blocks[at]);
    for (const front of [south, east, above]) {
      expect(order([behind, front])).toEqual([behind, front]);
      expect(order([front, behind])).toEqual([behind, front]);
    }
    expect(order([above, east, south, behind])[0]).toBe(behind);
  });

  it('draws the block in front over the one behind', () => {
    const red = box('fire', [1, 1, 0], [2, 2, 1]);
    const blue = box('water', [0, 0, 0], [1, 1, 1]);
    const last = layOut([red, blue], paint).shapes.at(-1)!;
    expect(last.color[0]).toBeGreaterThan(last.color[2]);
  });

  it('gives each block an edge line and a shadow that falls to the north-east', () => {
    const { outline, shadow } = layOut([box('stone', [0, 0, 0], [1, 1, 1])], paint);
    expect(outline).toHaveLength(1);
    const across = shadow[0]!.filter((_, i) => i % 2 === 0);
    // On screen that is to the right: further than the east corner of the box.
    expect(Math.max(...across)).toBeGreaterThan(1.3);
    expect(Math.min(...across)).toBeGreaterThan(-1.01);
  });
});

describe('the buildings', () => {
  const looks = TYPES.flatMap((type) => [0, 1, 2, 3].flatMap((era) => [1, 2, 3].map((level) => [type, era, level] as const)));

  it.each(looks)('draws a sound %s in era %i at level %i', (type, era, level) => {
    const size = BUILDINGS[type].size;
    const model = buildingModel(type, era, level);
    const drawing = layOut(model.blocks, paint);
    expect(drawing.shapes.length).toBeGreaterThan(20);
    const points = [...drawing.shapes.map((shape) => shape.points), ...drawing.outline, ...drawing.shadow].flat();
    expect(points.every(Number.isFinite)).toBe(true);
    expect(drawing.shapes.every((shape) => shape.color.every((value) => value >= 0 && value <= 1))).toBe(true);
    // The scene and the taps count on these.
    expect(Math.max(...model.blocks.map((block) => block.max[2]))).toBeLessThan(BUILDING_HEIGHT);
    expect(Math.max(...points.filter((_, i) => i % 2 === 0).map(Math.abs))).toBeLessThan(size + BUILDING_SIDE);
    // It stands on its own ground: only roofs and the like reach a little over the edge.
    for (const block of model.blocks) {
      expect(Math.min(block.min[0], block.min[1])).toBeGreaterThan(-0.3);
      expect(Math.max(block.max[0], block.max[1])).toBeLessThan(size + 0.3);
    }
    // Fires and smoke start on the building.
    for (const [x, y, z] of [...model.fires, ...model.smoke]) {
      expect(Math.min(x, y, z)).toBeGreaterThanOrEqual(0);
      expect(Math.max(x, y)).toBeLessThanOrEqual(size);
    }
  });

  it('gives the hold another look in every era, each one higher than the one before', () => {
    const tops = [0, 1, 2, 3].map((era) => layOut(buildingModel('hold', era, 1).blocks, paint).top);
    for (let era = 1; era <= LAST_ERA; era += 1) expect(tops[era]).toBeGreaterThan(tops[era - 1]! + 0.1);
  });

  it.each(TYPES)('gives the %s another look in every era it can be built in', (type) => {
    const look = (era: number) => JSON.stringify(layOut(buildingModel(type, era, 1).blocks, paint).shapes);
    for (let era = BUILDINGS[type].era + 1; era <= LAST_ERA; era += 1) expect(look(era)).not.toBe(look(era - 1));
    // A clan cannot have it before its era: it is shown as it will be then.
    expect(look(0)).toBe(look(BUILDINGS[type].era));
  });

  it.each([
    ['field', 1],
    ['watchtower', 1],
    ['hold', LAST_ERA],
    ['musterYard', LAST_ERA],
  ] as const)('gives the %s another look at every level', (type, era) => {
    const look = (level: number) => JSON.stringify(layOut(buildingModel(type, era, level).blocks, paint).shapes);
    expect(look(2)).not.toBe(look(1));
    expect(look(3)).not.toBe(look(2));
  });

  it('knows where a building is solid, for a finger on it', () => {
    // Inside the hall of the first hold, and high over its yard.
    expect(isSolid('hold', 0, 1, 1.5, 1.2, 0.5)).toBe(true);
    expect(isSolid('hold', 0, 1, 1.5, 1.2, 3)).toBe(false);
    expect(isSolid('hold', 0, 1, 2.9, 2.9, 1.5)).toBe(false);
    // Under the ridge of its roof, and beside the ridge: there is air, although the box around the roof is there.
    expect(isSolid('hold', 0, 1, 1.35, 1.5, 1.7)).toBe(true);
    expect(isSolid('hold', 0, 1, 1.35, 0.7, 1.7)).toBe(false);
    expect(isSolid('hold', 0, 1, 1.35, 2.3, 1.7)).toBe(false);
    // The ground itself is no part of it.
    expect(isSolid('market', 2, 1, 0.15, 2.85, 0)).toBe(false);
  });
});
