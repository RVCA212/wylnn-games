import { describe, expect, it } from 'vitest';
import { issue } from '../src/sim/commands';
import { BUILDINGS, TICK_RATE, UNITS } from '../src/sim/defs';
import { loadMatch, saveMatch } from '../src/sim/save';
import { createVision } from '../src/sim/vision';
import { addBuilding, addUnit, index, tileAt, type Unit, type World } from '../src/sim/world';
import { flatWorld, holdOf, run, settlersOf } from './helpers';

const seconds = (count: number) => Math.round(count * TICK_RATE);
const WATER = 1;

/** A flat map with the holds far away in their corners, and no settlers in the way. */
function field(size = 64): World {
  const world = flatWorld(size);
  world.units = [];
  index(world);
  return world;
}

const attackMove = (world: World, units: Unit[], x: number, y: number) =>
  issue(world, 0, { type: 'move', unitIds: units.map((unit) => unit.id), x, y, attack: true, hunt: true });

describe('an attack move', () => {
  it('finds a building that is out of sight of the place it goes to, on any side', () => {
    for (const [dx, dy] of [[9, 0], [-10, 0], [0, 9], [0, -10], [7, 6], [-8, -7]] as const) {
      const world = field();
      const hut = addBuilding(world, 1, 'hut', 32 + dx, 32 + dy, true);
      hut.hp = 20;
      const wardens = [0, 1, 2].map((at) => addUnit(world, 0, 'warden', 28.5 + at, 32.5));
      attackMove(world, wardens, 32.5, 32.5);
      run(world, seconds(90));
      expect(world.buildingsById.has(hut.id), `${dx}, ${dy}`).toBe(false);
    }
  });

  it('goes on to the next enemy until the area is empty, then stands guard at the flag', () => {
    const world = field();
    const huts = [[40, 32], [36, 40], [24, 26]].map(([x, y]) => addBuilding(world, 1, 'hut', x!, y!, true));
    for (const hut of huts) hut.hp = 20;
    const settler = addUnit(world, 1, 'settler', 26.5, 38.5);
    const wardens = [0, 1, 2, 3].map((at) => addUnit(world, 0, 'warden', 28.5 + at, 32.5));
    attackMove(world, wardens, 32.5, 32.5);
    run(world, seconds(180));
    for (const enemy of [...huts, settler]) expect(enemy.hp).toBeLessThanOrEqual(0);
    for (const unit of wardens) {
      expect(unit.order.kind).toBe('idle');
      expect(Math.hypot(unit.x - 32.5, unit.y - 32.5)).toBeLessThan(2);
    }
  });

  it('leaves what is outside the area alone', () => {
    const world = field();
    const hut = addBuilding(world, 1, 'hut', 32, 50, true);
    const warden = addUnit(world, 0, 'warden', 32.5, 30.5);
    attackMove(world, [warden], 32.5, 32.5);
    run(world, seconds(120));
    expect(hut.hp).toBe(BUILDINGS.hut.hp);
    expect(warden.order.kind).toBe('idle');
  });

  it('brings the whole group to an enemy that one of them sees', () => {
    const world = field();
    const near = addUnit(world, 0, 'warden', 32.5, 32.5);
    const far = addUnit(world, 0, 'warden', 28.5, 32.5);
    const hut = addBuilding(world, 1, 'hut', 36, 32, true);
    for (const unit of [near, far]) unit.order = { kind: 'hunt', x: 32.5, y: 32.5, spot: { x: 32.5, y: 32.5 }, leg: 0 };
    expect(36 - far.x).toBeGreaterThan(UNITS.warden.sight);
    run(world, 6);
    expect([near.targetId, far.targetId]).toEqual([hut.id, hut.id]);
  });

  it('keeps slow and fast units together', () => {
    const world = field();
    const group = [addUnit(world, 0, 'rider', 30.5, 32.5), addUnit(world, 0, 'breaker', 30.5, 33.5), addUnit(world, 0, 'warden', 30.5, 31.5)];
    attackMove(world, group, 32.5, 32.5);
    let apart = 0;
    for (let i = 0; i < seconds(200) && group.some((unit) => unit.order.kind !== 'idle'); i += 1) {
      run(world, 1);
      for (const unit of group) apart = Math.max(apart, Math.hypot(unit.x - group[1]!.x, unit.y - group[1]!.y));
    }
    expect(group.map((unit) => unit.order.kind)).toEqual(['idle', 'idle', 'idle']);
    // One stretch between two lookouts, and a little for the places in the group.
    expect(apart).toBeLessThan(9);
  });

  it('comes to an end for a full army, on a map with water, and at the edge of the map', () => {
    for (const [x, y] of [[32.5, 32.5], [2.5, 32.5], [61.5, 40.5]] as const) {
      const world = field();
      for (let ty = 0; ty < world.size - 6; ty += 1) world.terrain[ty * world.size + 37] = WATER;
      for (let tx = 22; tx < 30; tx += 1) for (let ty = 34; ty < 42; ty += 1) world.terrain[ty * world.size + tx] = WATER;
      index(world);
      const army = Array.from({ length: 50 }, (_, at) => addUnit(world, 0, at % 5 === 0 ? 'rider' : 'warden', 10.5 + (at % 10), 48.5 + Math.floor(at / 10)));
      attackMove(world, army, x, y);
      run(world, seconds(300));
      expect(army.filter((unit) => unit.order.kind !== 'idle').length, `${x}, ${y}`).toBe(0);
    }
  });

  it('also searches after an enemy that was tapped, but a plain attack does not', () => {
    for (const hunt of [true, false]) {
      const world = field();
      const first = addBuilding(world, 1, 'hut', 32, 32, true);
      const second = addBuilding(world, 1, 'hut', 42, 32, true);
      first.hp = second.hp = 20;
      const warden = addUnit(world, 0, 'warden', 30.5, 32.5);
      issue(world, 0, { type: 'attack', unitIds: [warden.id], targetId: first.id, hunt });
      run(world, seconds(90));
      expect(first.hp).toBeLessThanOrEqual(0);
      expect(world.buildingsById.has(second.id)).toBe(!hunt);
    }
  });

  it('does not send fighters who only walk somewhere, or to a rally point, on a search', () => {
    const world = field();
    const hut = addBuilding(world, 1, 'hut', 41, 32, true);
    const units = [addUnit(world, 0, 'warden', 30.5, 32.5), addUnit(world, 0, 'warden', 30.5, 34.5)];
    issue(world, 0, { type: 'move', unitIds: [units[0]!.id], x: 32.5, y: 32.5, attack: false });
    issue(world, 0, { type: 'move', unitIds: [units[1]!.id], x: 32.5, y: 34.5, attack: true });
    run(world, seconds(30));
    expect(hut.hp).toBe(BUILDINGS.hut.hp);
    for (const unit of units) expect(unit.order.kind).toBe('idle');
  });

  it('goes on after the match is saved and loaded', () => {
    const world = field();
    const hut = addBuilding(world, 1, 'hut', 23, 32, true);
    hut.hp = 20;
    const warden = addUnit(world, 0, 'warden', 31.5, 32.5);
    attackMove(world, [warden], 32.5, 32.5);
    run(world, seconds(4));
    expect(warden.order.kind).toBe('hunt');
    const copy = loadMatch(JSON.parse(JSON.stringify(saveMatch(world, createVision(world.size)))))!.world;
    expect(copy.unitsById.get(warden.id)!.order).toEqual(warden.order);
    run(copy, seconds(90));
    expect(copy.buildingsById.has(hut.id)).toBe(false);
  });
});

describe('the choice of a target', () => {
  it('turns from a building to a fighter that comes into view', () => {
    const world = field();
    const hut = addBuilding(world, 1, 'hut', 34, 32, true);
    const warden = addUnit(world, 0, 'warden', 33.5, 32.5);
    attackMove(world, [warden], 33.5, 32.5);
    run(world, seconds(3));
    expect(warden.targetId).toBe(hut.id);
    const enemy = addUnit(world, 1, 'warden', 30.5, 32.5);
    run(world, 6);
    expect(warden.targetId).toBe(enemy.id);
  });

  it('prefers a fighter to a settler, and a settler to a building', () => {
    const world = field();
    const warden = addUnit(world, 0, 'warden', 32.5, 32.5);
    attackMove(world, [warden], 32.5, 32.5);
    const hut = addBuilding(world, 1, 'hut', 34, 32, true);
    run(world, 6);
    expect(warden.targetId).toBe(hut.id);
    const settler = addUnit(world, 1, 'settler', 32.5, 35.5);
    run(world, 6);
    expect(warden.targetId).toBe(settler.id);
    const ranger = addUnit(world, 1, 'ranger', 28.5, 32.5);
    run(world, 6);
    expect(warden.targetId).toBe(ranger.id);
  });

  it('stays on the enemy it was told to attack', () => {
    const world = field();
    const hut = addBuilding(world, 1, 'hut', 34, 32, true);
    const warden = addUnit(world, 0, 'warden', 33.5, 32.5);
    issue(world, 0, { type: 'attack', unitIds: [warden.id], targetId: hut.id, hunt: true });
    addUnit(world, 1, 'settler', 31.5, 32.5);
    run(world, seconds(5));
    expect(warden.order).toMatchObject({ kind: 'attack', targetId: hut.id });
    expect(hut.hp).toBeLessThan(BUILDINGS.hut.hp);
  });

  it('keeps cannons on buildings while only settlers are near, and turns them to fighters in their reach', () => {
    const world = field();
    const hut = addBuilding(world, 1, 'hut', 34, 32, true);
    const cannon = addUnit(world, 0, 'breaker', 30.5, 32.5);
    attackMove(world, [cannon], 30.5, 32.5);
    addUnit(world, 1, 'settler', 28.5, 32.5);
    run(world, seconds(1));
    expect(cannon.targetId).toBe(hut.id);
    const warden = addUnit(world, 1, 'warden', 24.5, 32.5);
    run(world, seconds(1));
    expect(cannon.targetId).toBe(warden.id);
  });

  it('goes for a watchtower that shoots at it from out of sight', () => {
    const world = field();
    const tower = addBuilding(world, 1, 'watchtower', 38, 32, true);
    const warden = addUnit(world, 0, 'warden', 32.2, 32.5);
    expect(tower.tx - warden.x).toBeGreaterThan(UNITS.warden.sight);
    attackMove(world, [warden], 32.2, 32.5);
    run(world, seconds(2));
    expect(warden.targetId).toBe(tower.id);
  });

  it('is the plain one for fighters who are not on an attack move of the player', () => {
    const world = field();
    const hut = addBuilding(world, 1, 'hut', 34, 32, true);
    const warden = addUnit(world, 0, 'warden', 33.5, 32.5);
    run(world, 6);
    expect(warden.targetId).toBe(hut.id);
    addUnit(world, 1, 'settler', 31.5, 32.5);
    run(world, 6);
    expect(warden.targetId).toBe(hut.id);
  });

  it('gives up on a building that it cannot get to, and takes one that it can', () => {
    const world = field();
    const shut = addBuilding(world, 1, 'hut', 35, 32, true);
    for (let y = 30; y <= 35; y += 1) for (let x = 33; x <= 38; x += 1) if (!world.occupant[tileAt(world, x, y)]) world.terrain[y * world.size + x] = WATER;
    index(world);
    const open = addBuilding(world, 1, 'hut', 24, 32, true);
    open.hp = 20;
    const warden = addUnit(world, 0, 'warden', 31.5, 32.5);
    attackMove(world, [warden], 31.5, 32.5);
    run(world, seconds(200));
    expect(shut.hp).toBe(BUILDINGS.hut.hp);
    expect(world.buildingsById.has(open.id)).toBe(false);
    // An order for that one enemy ends as well.
    issue(world, 0, { type: 'attack', unitIds: [warden.id], targetId: shut.id });
    run(world, seconds(30));
    expect(warden.order.kind).toBe('idle');
  });
});

it('settlers in a group on an attack move just walk along', () => {
  const world = flatWorld();
  const hold = holdOf(world, 0);
  const [settler] = settlersOf(world, 0);
  issue(world, 0, { type: 'move', unitIds: [settler!.id], x: hold.tx + 8.5, y: hold.ty - 4.5, attack: true, hunt: true });
  run(world, seconds(20));
  expect(settler!.order.kind).toBe('idle');
});
