import { describe, expect, it } from 'vitest';
import { findSite } from '../src/sim/ai';
import { canPlace } from '../src/sim/commands';
import { BUILDINGS, LAST_ERA, TICK_RATE } from '../src/sim/defs';
import { loadMatch, saveMatch } from '../src/sim/save';
import { step } from '../src/sim/step';
import { createVision, updateVision } from '../src/sim/vision';
import { addBuilding, addUnit, popLimit, tileAt, type World } from '../src/sim/world';
import { newWorld, run } from './helpers';

const minutes = (value: number) => Math.round(value * 60 * TICK_RATE);

/** Things that must be true after every tick, whatever the players do. */
function check(world: World): void {
  for (const player of world.players) {
    expect(player.resources.food).toBeGreaterThanOrEqual(0);
    expect(player.resources.wood).toBeGreaterThanOrEqual(0);
    expect(player.resources.ore).toBeGreaterThanOrEqual(0);
    expect(player.popCap).toBeLessThanOrEqual(popLimit(world, player.id));
  }
  for (const unit of world.units) {
    expect(Number.isFinite(unit.x) && Number.isFinite(unit.y)).toBe(true);
    expect(unit.x).toBeGreaterThanOrEqual(0);
    expect(unit.y).toBeGreaterThanOrEqual(0);
    expect(unit.x).toBeLessThan(world.size);
    expect(unit.y).toBeLessThan(world.size);
  }
}

describe('the computer opponent', () => {
  it('builds up an economy and an army on its own', () => {
    const world = newWorld(3, [null, 'normal'], 64);
    run(world, minutes(6));
    const mine = (type: string) => world.buildings.filter((building) => building.owner === 1 && building.type === type).length;
    const units = world.units.filter((unit) => unit.owner === 1);
    expect(units.filter((unit) => unit.type === 'settler').length).toBeGreaterThanOrEqual(12);
    expect(units.filter((unit) => unit.type !== 'settler').length).toBeGreaterThanOrEqual(3);
    expect(mine('hut')).toBeGreaterThanOrEqual(2);
    expect(mine('musterYard')).toBe(1);
    expect(world.players[1].era).toBeGreaterThanOrEqual(1);
    expect(world.players[1].stats.gathered).toBeGreaterThan(1500);
    // The person's side has had no orders: nothing of theirs has moved or been spent.
    expect(world.players[0].resources).toEqual({ food: 200, wood: 200, ore: 0 });
  });

  it('never walks a unit into something solid', () => {
    const world = newWorld(5, ['normal', 'normal'], 48);
    for (let i = 0; i < minutes(5) && world.winner === -1; i += 1) {
      step(world);
      if (i % 7 !== 0) continue;
      check(world);
      for (const unit of world.units) {
        const tile = tileAt(world, unit.x, unit.y);
        // The only solid thing a unit can be in is a building that was just placed on top of it.
        if (world.blocked[tile]) expect(world.occupant[tile]).not.toBe(0);
      }
    }
  });

  it.each([
    [11, 'hard', 'easy'],
    [12, 'easy', 'hard'],
    [13, 'normal', 'easy'],
  ] as const)('wins a match against a weaker one (seed %i: %s against %s)', (seed, first, second) => {
    const world = newWorld(seed, [first, second], 64);
    for (let i = 0; i < minutes(40) && world.winner === -1; i += 1) {
      step(world);
      if (i % 50 === 0) check(world);
    }
    const stronger = first === 'easy' ? 1 : 0;
    expect(world.winner).toBe(stronger);
    expect(world.buildings.some((building) => building.owner !== stronger && building.type === 'hold')).toBe(false);
  });

  it('saves for cannons in the last era', () => {
    const world = newWorld(3, [null, 'normal'], 64);
    run(world, minutes(4));
    world.players[1].era = LAST_ERA;
    const home = world.bases[1];
    const site = findSite(world, 'siegeWorks', home.x, home.y, 4, 14)!;
    addBuilding(world, 1, 'siegeWorks', site.x, site.y, true);
    for (let at = 0; at < 8; at += 1) addUnit(world, 1, 'warden', home.x - 3 + at * 0.8, home.y + 4.5);
    const events = run(world, minutes(4));
    expect(events).toContainEqual(expect.objectContaining({ type: 'trained', owner: 1, unit: 'breaker' }));
  });

  it('plays the same match again from the same seed', () => {
    const play = () => {
      const world = newWorld(21, ['normal', 'hard'], 48);
      run(world, minutes(4));
      return JSON.stringify([world.players, world.units.map((unit) => [unit.id, unit.type, unit.x, unit.y, unit.hp]), world.buildings]);
    };
    expect(play()).toBe(play());
  });

  it('leaves a strip of open land around what it builds', () => {
    const world = newWorld(4, [null, null], 48);
    const base = world.bases[0];
    const site = findSite(world, 'musterYard', base.x, base.y, 4, 11)!;
    expect(site).not.toBeNull();
    expect(canPlace(world, 'musterYard', site.x, site.y)).toBe(true);
    const size = BUILDINGS.musterYard.size;
    for (let y = site.y - 1; y <= site.y + size; y += 1) {
      for (let x = site.x - 1; x <= site.x + size; x += 1) expect(world.occupant[y * world.size + x]).toBe(0);
    }
  });
});

describe('saving', () => {
  it('brings a match back as it was', () => {
    const world = newWorld(8, [null, 'normal'], 48);
    const vision = createVision(world.size);
    run(world, minutes(3));
    updateVision(world, 0, vision);

    const text = JSON.stringify(saveMatch(world, vision));
    expect(text.length).toBeLessThan(200 * 1024);
    const loaded = loadMatch(JSON.parse(text))!;
    expect(loaded).not.toBeNull();

    const copy = loaded.world;
    expect(copy.tick).toBe(world.tick);
    expect(copy.players).toEqual(world.players);
    expect(Array.from(copy.terrain)).toEqual(Array.from(world.terrain));
    expect(Array.from(copy.amount)).toEqual(Array.from(world.amount));
    expect(Array.from(copy.blocked)).toEqual(Array.from(world.blocked));
    expect(Array.from(loaded.explored)).toEqual(Array.from(vision.explored));
    expect(copy.units.map((unit) => [unit.id, unit.x, unit.y, unit.hp, unit.order])).toEqual(
      world.units.map((unit) => [unit.id, unit.x, unit.y, unit.hp, unit.order]),
    );
    expect(copy.buildings).toEqual(world.buildings);
    expect(copy.ai).toEqual(world.ai);

    // And it can be played on.
    run(copy, minutes(2));
    check(copy);
    expect(copy.players[1].stats.gathered).toBeGreaterThan(world.players[1].stats.gathered);
  });

  it('refuses data that is not a saved match', () => {
    expect(loadMatch(null)).toBeNull();
    expect(loadMatch({})).toBeNull();
    expect(loadMatch({ version: 99 })).toBeNull();
    const world = newWorld(8, [null, null], 32);
    const saved = saveMatch(world, createVision(world.size));
    expect(loadMatch({ ...saved, terrain: [5, 0] })).toBeNull();
    expect(loadMatch({ ...saved, units: 'none' })).toBeNull();
    expect(loadMatch(JSON.parse(JSON.stringify(saved)))).not.toBeNull();
  });
});

describe('vision', () => {
  it('shows the land around what a player owns and remembers it', () => {
    const world = newWorld(8, [null, null], 48);
    const vision = createVision(world.size);
    updateVision(world, 0, vision);
    const home = world.bases[0];
    const far = world.bases[1];
    expect(vision.visible[home.y * world.size + home.x]).toBe(1);
    expect(vision.visible[far.y * world.size + far.x]).toBe(0);
    expect(vision.explored[far.y * world.size + far.x]).toBe(0);

    // A settler walks off; the place it left stays explored but is no longer visible.
    const settler = world.units.find((unit) => unit.owner === 0)!;
    settler.x = 24.5;
    settler.y = 24.5;
    updateVision(world, 0, vision);
    expect(vision.visible[24 * world.size + 24]).toBe(1);
    settler.x = home.x + 0.5;
    settler.y = home.y - 2.5;
    updateVision(world, 0, vision);
    expect(vision.visible[24 * world.size + 24]).toBe(0);
    expect(vision.explored[24 * world.size + 24]).toBe(1);
  });
});
