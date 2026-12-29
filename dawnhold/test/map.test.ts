import { describe, expect, it } from 'vitest';
import { BERRIES, GRASS, ORE, TREE, WATER, generateMap } from '../src/sim/map';

describe('the map generator', () => {
  it('gives the same map for the same seed', () => {
    const a = generateMap(42);
    const b = generateMap(42);
    expect(Array.from(a.terrain)).toEqual(Array.from(b.terrain));
    expect(a.bases).toEqual(b.bases);
  });

  it('gives different maps for different seeds', () => {
    expect(Array.from(generateMap(1).terrain)).not.toEqual(Array.from(generateMap(2).terrain));
  });

  it.each([1, 2, 3, 99, 2026, -5])('is the same land for both clans (seed %i)', (seed) => {
    const { size, terrain, amount, bases } = generateMap(seed);
    const last = size * size - 1;
    for (let tile = 0; tile <= last; tile += 1) {
      expect(terrain[last - tile]).toBe(terrain[tile]);
      expect(amount[last - tile]).toBe(amount[tile]);
    }
    expect(bases[1]).toEqual({ x: size - 1 - bases[0].x, y: size - 1 - bases[0].y });
  });

  it.each([1, 2, 3, 99, 2026, -5])('has room for a hold and every resource near it (seed %i)', (seed) => {
    const { size, terrain, amount, bases } = generateMap(seed);
    const base = bases[0];
    for (let y = base.y - 3; y <= base.y + 3; y += 1) {
      for (let x = base.x - 3; x <= base.x + 3; x += 1) expect(terrain[y * size + x]).toBe(GRASS);
    }
    const near = new Set<number>();
    for (let y = base.y - 12; y <= base.y + 12; y += 1) {
      for (let x = base.x - 12; x <= base.x + 12; x += 1) {
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const kind = terrain[y * size + x]!;
        near.add(kind);
        if (kind === TREE || kind === BERRIES || kind === ORE) expect(amount[y * size + x]).toBeGreaterThan(0);
        else expect(amount[y * size + x]).toBe(0);
      }
    }
    expect(near.has(TREE) && near.has(BERRIES) && near.has(ORE)).toBe(true);
  });

  it('has water, forest and a good share of open land', () => {
    const { terrain } = generateMap(11);
    const count = (kind: number) => terrain.filter((value) => value === kind).length;
    expect(count(WATER)).toBeGreaterThan(20);
    expect(count(TREE)).toBeGreaterThan(200);
    expect(count(GRASS)).toBeGreaterThan(terrain.length * 0.5);
  });

  it.each([2, 3, 4])('can start the first player in every corner, with the second across (%i clans)', (clans) => {
    const corners = [0, 1, 2, 3].map((corner) => {
      const { size, bases } = generateMap(7, 64, clans, corner);
      expect(bases[1]).toEqual({ x: size - 1 - bases[0].x, y: size - 1 - bases[0].y });
      return `${bases[0].x < size / 2} ${bases[0].y < size / 2}`;
    });
    expect(new Set(corners).size).toBe(4);
  });

  it('makes smaller maps too', () => {
    const { size, terrain } = generateMap(5, 32);
    expect(size).toBe(32);
    expect(terrain.length).toBe(32 * 32);
  });
});
