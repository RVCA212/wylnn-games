import { describe, expect, it } from 'vitest';
import { issue, orderForTap } from '../src/sim/commands';
import { BLAST, BUILDINGS, ERA_ADVANCE, TECHS, TICK_RATE, TOWER, UNITS, carryCapacity, towerRange, unitDamage } from '../src/sim/defs';
import { BERRIES, ORE, TREE } from '../src/sim/map';
import { step } from '../src/sim/step';
import { addBuilding, addUnit, index, tileAt, type Unit, type World } from '../src/sim/world';
import { flatWorld, holdOf, run, settlersOf } from './helpers';

const seconds = (value: number) => Math.round(value * TICK_RATE);

/** Puts a resource tile on a flat world. */
function plant(world: World, x: number, y: number, kind: number, amount: number): number {
  const tile = y * world.size + x;
  world.terrain[tile] = kind;
  world.amount[tile] = amount;
  index(world);
  return tile;
}

describe('a new match', () => {
  it('starts each clan with a hold, four settlers and the same resources', () => {
    const world = flatWorld();
    for (const owner of [0, 1]) {
      expect(holdOf(world, owner)).toBeDefined();
      expect(settlersOf(world, owner)).toHaveLength(4);
      expect(world.players[owner]!.resources).toEqual({ food: 200, wood: 200, ore: 0 });
      expect(world.players[owner]!.pop).toBe(4);
      expect(world.players[owner]!.popCap).toBe(BUILDINGS.hold.pop);
    }
  });

  it('puts nobody inside something solid', () => {
    const world = flatWorld();
    for (const unit of world.units) expect(world.blocked[tileAt(world, unit.x, unit.y)]).toBe(0);
  });
});

describe('gathering', () => {
  it('brings wood from a tree to the hold until the tree is gone', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const tree = plant(world, hold.tx + 6, hold.ty, TREE, 25);
    const ids = settlersOf(world, 0).map((unit) => unit.id);
    expect(issue(world, 0, { type: 'gather', unitIds: ids, tile: tree }).ok).toBe(true);

    const events = run(world, seconds(60));
    expect(world.players[0].resources.wood).toBe(225);
    expect(world.amount[tree]).toBe(0);
    expect(world.terrain[tree]).toBe(0);
    expect(world.blocked[tree]).toBe(0);
    expect(events).toContainEqual({ type: 'tile', tile: tree });
    // With nothing left to cut, the settlers wait for orders with empty hands.
    for (const unit of settlersOf(world, 0)) {
      expect(unit.order.kind).toBe('idle');
      expect(unit.carried).toBe(0);
    }
  });

  it('never carries more than a full load', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const ore = plant(world, hold.tx + 5, hold.ty + 1, ORE, 300);
    const [settler] = settlersOf(world, 0);
    issue(world, 0, { type: 'gather', unitIds: [settler!.id], tile: ore });
    let most = 0;
    for (let i = 0; i < seconds(60); i += 1) {
      run(world, 1);
      most = Math.max(most, settler!.carried);
    }
    expect(most).toBe(carryCapacity(world.players[0]));
    expect(world.players[0].resources.ore).toBeGreaterThan(0);
    expect(world.players[0].resources.ore + settler!.carried + world.amount[ore]!).toBe(300);
  });

  it('moves on to the next bush when one is empty', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const first = plant(world, hold.tx + 5, hold.ty, BERRIES, 6);
    const second = plant(world, hold.tx + 6, hold.ty + 2, BERRIES, 50);
    const [settler] = settlersOf(world, 0);
    issue(world, 0, { type: 'gather', unitIds: [settler!.id], tile: first });
    run(world, seconds(40));
    expect(world.amount[first]).toBe(0);
    expect(world.amount[second]).toBeLessThan(50);
    expect(settler!.order).toMatchObject({ kind: 'gather', tile: second });
  });

  it('takes a tree at the edge when told to cut one deep in a forest', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    for (let y = 0; y < 3; y += 1) for (let x = 0; x < 3; x += 1) plant(world, hold.tx + 6 + x, hold.ty - 6 + y, TREE, 60);
    const middle = (hold.ty - 5) * world.size + hold.tx + 7;
    const [settler] = settlersOf(world, 0);
    expect(issue(world, 0, { type: 'gather', unitIds: [settler!.id], tile: middle }).ok).toBe(true);
    expect(settler!.order).toMatchObject({ kind: 'gather', resource: 'wood' });
    expect((settler!.order as { tile: number }).tile).not.toBe(middle);
    run(world, seconds(30));
    expect(world.players[0].resources.wood).toBeGreaterThan(200);
  });

  it('brings a load to the drop-off it is told to, and waits there when it was not gathering', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const store = addBuilding(world, 0, 'storehouse', hold.tx + 10, hold.ty, true);
    const hut = addBuilding(world, 0, 'hut', hold.tx, hold.ty - 5, true);
    const [settler, other] = settlersOf(world, 0);
    settler!.carrying = 'food';
    settler!.carried = 4;
    const ids = [settler!.id, other!.id];
    expect(issue(world, 0, { type: 'deliver', unitIds: ids, buildingId: hut.id })).toEqual({ ok: false, why: 'invalid' });
    expect(issue(world, 0, { type: 'deliver', unitIds: [other!.id], buildingId: store.id })).toEqual({ ok: false, why: 'invalid' });

    // The hold is nearer, but the storehouse is what was asked for.
    expect(issue(world, 0, { type: 'deliver', unitIds: ids, buildingId: store.id }).ok).toBe(true);
    expect(other!.order.kind).toBe('idle');
    run(world, seconds(20));
    expect(world.players[0].resources.food).toBe(204);
    expect(settler).toMatchObject({ carried: 0, order: { kind: 'idle' } });
    expect(Math.abs(settler!.x - (store.tx + 1))).toBeLessThan(2.5);
  });

  it('refuses to gather from open land', () => {
    const world = flatWorld();
    const ids = settlersOf(world, 0).map((unit) => unit.id);
    expect(issue(world, 0, { type: 'gather', unitIds: ids, tile: 5 })).toEqual({ ok: false, why: 'invalid' });
  });

  it('gives food from a field without end, to one settler at a time', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const field = addBuilding(world, 0, 'field', hold.tx + 4, hold.ty, true);
    const [first, second] = settlersOf(world, 0);
    issue(world, 0, { type: 'farm', unitIds: [first!.id, second!.id], fieldId: field.id });
    expect(first!.order).toMatchObject({ kind: 'gather', fieldId: field.id });
    expect(second!.order.kind).toBe('idle');
    run(world, seconds(90));
    expect(world.players[0].resources.food).toBeGreaterThan(230);
    expect(field.workerIds).toEqual([first!.id]);
  });
});

describe('training', () => {
  it('takes the cost at once and delivers the unit after its training time', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    expect(issue(world, 0, { type: 'train', buildingId: hold.id, unit: 'settler' }).ok).toBe(true);
    expect(world.players[0].resources.food).toBe(150);

    run(world, seconds(UNITS.settler.trainSeconds) - 1);
    expect(settlersOf(world, 0)).toHaveLength(4);
    const events = run(world, 1);
    expect(settlersOf(world, 0)).toHaveLength(5);
    expect(events).toContainEqual(expect.objectContaining({ type: 'trained', owner: 0, unit: 'settler' }));
    expect(world.players[0].stats.trained).toBe(1);
  });

  it('is refused without the resources, and nothing is taken', () => {
    const world = flatWorld();
    world.players[0].resources.food = 49;
    expect(issue(world, 0, { type: 'train', buildingId: holdOf(world, 0).id, unit: 'settler' })).toEqual({ ok: false, why: 'resources' });
    expect(world.players[0].resources.food).toBe(49);
  });

  it('cannot use a building of the other clan', () => {
    const world = flatWorld();
    expect(issue(world, 0, { type: 'train', buildingId: holdOf(world, 1).id, unit: 'settler' }).ok).toBe(false);
    expect(world.players[1].resources.food).toBe(200);
  });

  it('waits when there is no room, and goes on when a hut is built', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    world.players[0].resources.food = 1000;
    for (let i = 0; i < 3; i += 1) issue(world, 0, { type: 'train', buildingId: hold.id, unit: 'settler' });
    const events = run(world, seconds(UNITS.settler.trainSeconds * 3 + 5));
    expect(world.players[0].pop).toBe(BUILDINGS.hold.pop);
    expect(hold.queue).toHaveLength(1);
    expect(events.filter((event) => event.type === 'crowded')).toHaveLength(1);

    addBuilding(world, 0, 'hut', hold.tx + 5, hold.ty, true);
    run(world, 2);
    expect(world.players[0].pop).toBe(BUILDINGS.hold.pop + 1);
    expect(hold.queue).toHaveLength(0);
  });

  it('gives the cost back when an item is cancelled', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    issue(world, 0, { type: 'train', buildingId: hold.id, unit: 'settler' });
    run(world, 30);
    expect(issue(world, 0, { type: 'cancel', buildingId: hold.id, index: 0 }).ok).toBe(true);
    expect(world.players[0].resources.food).toBe(200);
    expect(hold.queue).toHaveLength(0);
    expect(hold.queueTicks).toBe(0);
  });

  it('sends a new settler to work when the rally point is on a resource', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const tree = plant(world, hold.tx + 6, hold.ty, TREE, 60);
    issue(world, 0, { type: 'rally', buildingId: hold.id, x: hold.tx + 6.5, y: hold.ty + 0.5 });
    issue(world, 0, { type: 'train', buildingId: hold.id, unit: 'settler' });
    run(world, seconds(UNITS.settler.trainSeconds) + 1);
    const newest = settlersOf(world, 0).at(-1)!;
    expect(newest.order).toMatchObject({ kind: 'gather', tile: tree });
  });
});

describe('building', () => {
  it('places a hut, builds it and makes room for five more', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const [settler] = settlersOf(world, 0);
    const placed = issue(world, 0, { type: 'place', unitIds: [settler!.id], building: 'hut', tx: hold.tx + 5, ty: hold.ty });
    expect(placed.ok).toBe(true);
    expect(world.players[0].resources.wood).toBe(200 - 40);
    const hut = world.buildings.at(-1)!;
    expect(hut.progress).toBe(0);
    expect(world.blocked[hut.ty * world.size + hut.tx]).toBe(1);

    const events = run(world, seconds(BUILDINGS.hut.buildSeconds + 8));
    expect(hut.progress).toBe(1);
    expect(hut.hp).toBeCloseTo(BUILDINGS.hut.hp, 3);
    expect(events).toContainEqual({ type: 'built', owner: 0, building: 'hut', id: hut.id });
    expect(world.players[0].popCap).toBe(BUILDINGS.hold.pop + BUILDINGS.hut.pop);
    expect(settler!.order.kind).toBe('idle');
  });

  it('is faster with more builders', () => {
    const time = (builders: number) => {
      const world = flatWorld();
      const hold = holdOf(world, 0);
      const ids = settlersOf(world, 0).slice(0, builders).map((unit) => unit.id);
      issue(world, 0, { type: 'place', unitIds: ids, building: 'storehouse', tx: hold.tx + 5, ty: hold.ty });
      const site = world.buildings.at(-1)!;
      let ticks = 0;
      while (site.progress < 1 && ticks < 2000) {
        run(world, 1);
        ticks += 1;
      }
      return ticks;
    };
    expect(time(3)).toBeLessThan(time(1) * 0.6);
  });

  it('refuses a place that is taken, a later era and an empty purse', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const ids = settlersOf(world, 0).map((unit) => unit.id);
    expect(issue(world, 0, { type: 'place', unitIds: ids, building: 'hut', tx: hold.tx + 2, ty: hold.ty })).toEqual({ ok: false, why: 'blocked' });
    expect(issue(world, 0, { type: 'place', unitIds: ids, building: 'hut', tx: -1, ty: 3 })).toEqual({ ok: false, why: 'blocked' });
    expect(issue(world, 0, { type: 'place', unitIds: ids, building: 'smithy', tx: hold.tx + 6, ty: hold.ty })).toEqual({ ok: false, why: 'era' });
    expect(issue(world, 0, { type: 'place', unitIds: ids, building: 'hold', tx: hold.tx + 6, ty: hold.ty })).toEqual({ ok: false, why: 'invalid' });
    world.players[0].resources.wood = 10;
    expect(issue(world, 0, { type: 'place', unitIds: ids, building: 'hut', tx: hold.tx + 6, ty: hold.ty })).toEqual({ ok: false, why: 'resources' });
    expect(world.buildings).toHaveLength(2);
    expect(world.players[0].resources.wood).toBe(10);
  });

  it('moves units out from under a new building', () => {
    const world = flatWorld();
    const [settler] = settlersOf(world, 0);
    // The settlers start in the row above the hold; the hut goes on that row and the one above it.
    const tx = Math.floor(settler!.x);
    const ty = Math.floor(settler!.y) - 1;
    expect(issue(world, 0, { type: 'place', unitIds: [], building: 'hut', tx, ty }).ok).toBe(true);
    expect(tileAt(world, settler!.x, settler!.y)).not.toBe(ty * world.size + tx + world.size);
    for (const unit of world.units) expect(world.blocked[tileAt(world, unit.x, unit.y)]).toBe(0);
  });

  it('puts the builder of a field to work on it', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const [settler] = settlersOf(world, 0);
    issue(world, 0, { type: 'place', unitIds: [settler!.id], building: 'field', tx: hold.tx + 4, ty: hold.ty + 1 });
    run(world, seconds(BUILDINGS.field.buildSeconds + 40));
    expect(settler!.order).toMatchObject({ kind: 'gather', resource: 'food' });
    expect(world.players[0].resources.food).toBeGreaterThan(200);
  });

  it('gives back what is not built yet when a site is taken down', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    issue(world, 0, { type: 'place', unitIds: [], building: 'musterYard', tx: hold.tx + 5, ty: hold.ty });
    const site = world.buildings.at(-1)!;
    expect(issue(world, 0, { type: 'demolish', buildingId: site.id }).ok).toBe(true);
    expect(world.players[0].resources.wood).toBe(200);
    expect(world.buildings).toHaveLength(2);
    expect(world.blocked[site.ty * world.size + site.tx]).toBe(0);
    expect(issue(world, 0, { type: 'demolish', buildingId: hold.id }).ok).toBe(false);
  });

  it('repairs a damaged building', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    hold.hp = 1000;
    const ids = settlersOf(world, 0).map((unit) => unit.id);
    const order = orderForTap(world, 0, ids, hold.tx + 1.5, hold.ty + 1.5, () => true);
    expect(order).toMatchObject({ type: 'build', buildingId: hold.id });
    issue(world, 0, order!);
    run(world, seconds(30));
    expect(hold.hp).toBeGreaterThan(1000);
  });
});

describe('eras and upgrades', () => {
  it('advances at the hold and opens what the next era brings', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const yard = addBuilding(world, 0, 'musterYard', hold.tx + 5, hold.ty, true);
    Object.assign(world.players[0].resources, { food: 1000, wood: 1000, ore: 1000 });
    expect(issue(world, 0, { type: 'train', buildingId: yard.id, unit: 'ranger' })).toEqual({ ok: false, why: 'era' });

    expect(issue(world, 0, { type: 'advance', buildingId: hold.id }).ok).toBe(true);
    expect(world.players[0].resources.food).toBe(1000 - ERA_ADVANCE[0]!.cost.food!);
    expect(issue(world, 0, { type: 'advance', buildingId: hold.id })).toEqual({ ok: false, why: 'queue' });

    const events = run(world, seconds(ERA_ADVANCE[0]!.seconds));
    expect(world.players[0].era).toBe(1);
    expect(events).toContainEqual({ type: 'era', owner: 0, era: 1 });
    expect(issue(world, 0, { type: 'train', buildingId: yard.id, unit: 'ranger' }).ok).toBe(true);
  });

  it('researches an upgrade once and applies it', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const smithy = addBuilding(world, 0, 'smithy', hold.tx + 5, hold.ty, true);
    world.players[0].era = 1;
    Object.assign(world.players[0].resources, { food: 1000, wood: 1000, ore: 1000 });

    expect(issue(world, 0, { type: 'research', buildingId: smithy.id, tech: 'blades2' })).toEqual({ ok: false, why: 'era' });
    world.players[0].era = 2;
    expect(issue(world, 0, { type: 'research', buildingId: smithy.id, tech: 'blades2' })).toEqual({ ok: false, why: 'requires' });
    expect(issue(world, 0, { type: 'research', buildingId: smithy.id, tech: 'blades1' }).ok).toBe(true);
    expect(issue(world, 0, { type: 'research', buildingId: smithy.id, tech: 'blades1' })).toEqual({ ok: false, why: 'queue' });

    const before = unitDamage(world.players[0], 'warden');
    run(world, seconds(TECHS.blades1.seconds));
    expect(world.players[0].techs).toEqual(['blades1']);
    expect(unitDamage(world.players[0], 'warden')).toBe(before + 2);
    expect(unitDamage(world.players[0], 'ranger')).toBe(UNITS.ranger.damage);
    expect(issue(world, 0, { type: 'research', buildingId: smithy.id, tech: 'blades1' })).toEqual({ ok: false, why: 'invalid' });
  });
});

describe('moving', () => {
  it('walks a group to a point and spreads it out there', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const ids = settlersOf(world, 0).map((unit) => unit.id);
    issue(world, 0, { type: 'move', unitIds: ids, x: hold.tx + 10.5, y: hold.ty - 6.5, attack: false });
    run(world, seconds(20));
    const settlers = settlersOf(world, 0);
    for (const unit of settlers) {
      expect(unit.order.kind).toBe('idle');
      expect(Math.hypot(unit.x - (hold.tx + 10.5), unit.y - (hold.ty - 6.5))).toBeLessThan(2);
    }
    for (const a of settlers) {
      for (const b of settlers) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.3);
    }
  });

  it('walks around water to the other side', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    for (let y = 0; y < world.size - 3; y += 1) plant(world, hold.tx + 8, y, 1, 0);
    const [settler] = settlersOf(world, 0);
    issue(world, 0, { type: 'move', unitIds: [settler!.id], x: hold.tx + 12.5, y: hold.ty + 0.5, attack: false });
    for (let i = 0; i < seconds(60) && settler!.order.kind !== 'idle'; i += 1) {
      run(world, 1);
      expect(world.blocked[tileAt(world, settler!.x, settler!.y)]).toBe(0);
    }
    expect(settler!.x).toBeGreaterThan(hold.tx + 9);
  });

  it('goes to the nearest open spot when sent into water', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    plant(world, hold.tx + 8, hold.ty, 1, 0);
    const [settler] = settlersOf(world, 0);
    issue(world, 0, { type: 'move', unitIds: [settler!.id], x: hold.tx + 8.5, y: hold.ty + 0.5, attack: false });
    run(world, seconds(20));
    expect(settler!.order.kind).toBe('idle');
    expect(Math.hypot(settler!.x - (hold.tx + 8.5), settler!.y - (hold.ty + 0.5))).toBeLessThan(2);
  });

  it('stops on command', () => {
    const world = flatWorld();
    const [settler] = settlersOf(world, 0);
    issue(world, 0, { type: 'move', unitIds: [settler!.id], x: 20, y: 5, attack: false });
    run(world, 10);
    issue(world, 0, { type: 'stop', unitIds: [settler!.id] });
    const { x, y } = settler!;
    run(world, 20);
    expect(settler!.x).toBeCloseTo(x, 1);
    expect(settler!.y).toBeCloseTo(y, 1);
  });

  it('ignores orders for units of the other clan', () => {
    const world = flatWorld();
    const theirs = settlersOf(world, 1).map((unit) => unit.id);
    expect(issue(world, 0, { type: 'move', unitIds: theirs, x: 5, y: 5, attack: false }).ok).toBe(false);
  });
});

describe('fighting', () => {
  it('lets a warden kill a settler and counts it', () => {
    const world = flatWorld(40);
    const victim = addUnit(world, 1, 'settler', 20.5, 20.5);
    const warden = addUnit(world, 0, 'warden', 17.5, 23.5);
    expect(issue(world, 0, { type: 'attack', unitIds: [warden.id], targetId: victim.id }).ok).toBe(true);
    const events = run(world, seconds(20));
    expect(world.unitsById.has(victim.id)).toBe(false);
    expect(world.players[0].stats.kills).toBe(1);
    expect(world.players[1].stats.lost).toBe(1);
    expect(events).toContainEqual(expect.objectContaining({ type: 'attacked', owner: 1 }));
    expect(events).toContainEqual(expect.objectContaining({ type: 'death', owner: 1, building: false }));
    expect(warden.order.kind).toBe('idle');
  });

  it('makes idle fighters take on enemies that come near, and hit back', () => {
    const world = flatWorld(40);
    const mine = addUnit(world, 0, 'warden', 20.5, 20.5);
    const theirs = addUnit(world, 1, 'warden', 23.5, 20.5);
    run(world, seconds(30));
    expect(world.unitsById.has(mine.id) && world.unitsById.has(theirs.id)).toBe(false);
  });

  it('leaves the building it attacks when told to walk, and stays away from it', () => {
    for (const type of ['warden', 'ranger', 'rider', 'breaker'] as const) {
      const world = flatWorld();
      const hold = holdOf(world, 1);
      for (const settler of settlersOf(world, 1)) settler.hp = 0;
      const unit = addUnit(world, 0, type, hold.tx - 1, hold.ty + 1.5);
      issue(world, 0, { type: 'attack', unitIds: [unit.id], targetId: hold.id });
      run(world, seconds(3));
      expect(hold.hp, type).toBeLessThan(BUILDINGS.hold.hp);

      // The new spot is still in sight of the hold.
      issue(world, 0, { type: 'move', unitIds: [unit.id], x: hold.tx - 4, y: hold.ty + 1.5, attack: false });
      const { hp } = hold;
      run(world, seconds(20));
      expect(hold.hp, type).toBe(hp);
      expect(Math.hypot(unit.x - (hold.tx - 4), unit.y - (hold.ty + 1.5)), type).toBeLessThan(0.5);

      // It still takes on an enemy unit that comes near.
      const enemy = addUnit(world, 1, 'settler', unit.x - 1.5, unit.y);
      run(world, seconds(20));
      expect(enemy.hp, type).toBeLessThanOrEqual(0);
    }
  });

  it('attacks buildings it meets on an attack move', () => {
    const world = flatWorld();
    const hold = holdOf(world, 1);
    for (const settler of settlersOf(world, 1)) settler.hp = 0;
    const warden = addUnit(world, 0, 'warden', hold.tx - 8, hold.ty + 1.5);
    issue(world, 0, { type: 'move', unitIds: [warden.id], x: hold.tx - 3, y: hold.ty + 1.5, attack: true });
    run(world, seconds(20));
    expect(hold.hp).toBeLessThan(BUILDINGS.hold.hp);
  });

  it('settlers do not start fights', () => {
    const world = flatWorld(40);
    const settler = addUnit(world, 0, 'settler', 20.5, 20.5);
    const other = addUnit(world, 1, 'settler', 21.5, 20.5);
    run(world, seconds(10));
    expect(settler.hp).toBe(UNITS.settler.hp);
    expect(other.hp).toBe(UNITS.settler.hp);
  });

  it('follows the counters: wardens beat riders, riders beat rangers, rangers beat wardens', () => {
    const duel = (a: 'warden' | 'rider' | 'ranger', b: 'warden' | 'rider' | 'ranger') => {
      const world = flatWorld(40);
      const first = addUnit(world, 0, a, 18.5, 20.5);
      const second = addUnit(world, 1, b, 23.5, 20.5);
      run(world, seconds(90));
      return world.unitsById.has(first.id) ? a : world.unitsById.has(second.id) ? b : 'nobody';
    };
    expect(duel('warden', 'rider')).toBe('warden');
    expect(duel('rider', 'ranger')).toBe('rider');
    expect(duel('ranger', 'warden')).toBe('ranger');
  });

  it('lets rangers strike from a distance', () => {
    const world = flatWorld(40);
    const ranger = addUnit(world, 0, 'ranger', 18.5, 20.5);
    const target = addUnit(world, 1, 'settler', 22.5, 20.5);
    issue(world, 0, { type: 'attack', unitIds: [ranger.id], targetId: target.id });
    const events = run(world, seconds(3));
    expect(events).toContainEqual(expect.objectContaining({ type: 'strike', weapon: 'arrow' }));
    expect(Math.hypot(ranger.x - target.x, ranger.y - target.y)).toBeGreaterThan(3);
  });

  it('a watchtower shoots at enemies in reach, and only when it is built', () => {
    const world = flatWorld(40);
    const tower = addBuilding(world, 0, 'watchtower', 20, 20, false);
    const enemy = addUnit(world, 1, 'settler', 23.5, 20.5);
    run(world, seconds(5));
    expect(enemy.hp).toBe(UNITS.settler.hp);
    tower.progress = 1;
    run(world, seconds(5));
    expect(enemy.hp).toBeLessThan(UNITS.settler.hp);
  });

  it('breakers bring down buildings much faster than wardens', () => {
    const damageBy = (type: 'breaker' | 'warden') => {
      const world = flatWorld(40);
      const hut = addBuilding(world, 1, 'hut', 22, 20, true);
      const unit = addUnit(world, 0, type, 20.5, 20.5);
      issue(world, 0, { type: 'attack', unitIds: [unit.id], targetId: hut.id });
      run(world, seconds(12));
      return BUILDINGS.hut.hp - Math.max(0, hut.hp);
    };
    expect(damageBy('breaker')).toBeGreaterThan(damageBy('warden') * 5);
  });

  it('lets a cannon hit troops and buildings from further than a watchtower can shoot', () => {
    const best = { techs: ['fletching1', 'fletching2'] as const };
    expect(UNITS.breaker.range).toBeGreaterThan(towerRange(best, TOWER.range.length));
    // A unit does not shoot at what it cannot see, also at the edge of its reach.
    expect(UNITS.breaker.sight).toBeGreaterThan(UNITS.breaker.range + UNITS.breaker.radius + UNITS.rider.radius);

    const world = flatWorld(40);
    const cannon = addUnit(world, 0, 'breaker', 12.5, 20.5);
    const tower = addBuilding(world, 1, 'watchtower', 20, 20, true);
    const events = run(world, seconds(3 * UNITS.breaker.cooldown));
    expect(world.buildingsById.has(tower.id)).toBe(false);
    expect(cannon).toMatchObject({ x: 12.5, y: 20.5, hp: UNITS.breaker.hp });
    expect(events).toContainEqual(expect.objectContaining({ type: 'strike', weapon: 'cannon' }));

    const warden = addUnit(world, 1, 'warden', 20.5, 20.5);
    run(world, seconds(UNITS.breaker.cooldown));
    expect(warden.hp).toBeLessThan(UNITS.warden.hp);
  });

  it('hurts the enemies around the place where a cannonball lands, but not friends and those further off', () => {
    const world = flatWorld(40);
    const cannon = addUnit(world, 0, 'breaker', 12.5, 20.5);
    const target = addUnit(world, 1, 'rider', 19.5, 20.5);
    const near = addUnit(world, 1, 'rider', 20.4, 20.5);
    const far = addUnit(world, 1, 'rider', 19.5, 23.5);
    const friend = addUnit(world, 0, 'rider', 19.5, 19.6);
    issue(world, 0, { type: 'attack', unitIds: [cannon.id], targetId: target.id });
    step(world);
    const lost = (unit: Unit) => UNITS[unit.type].hp - unit.hp;
    const { damage } = UNITS.breaker;
    const { armor } = UNITS.rider;
    // The friend has struck the target or the one beside it as well.
    expect(lost(target) + lost(near)).toBeGreaterThanOrEqual(damage - armor + damage * BLAST.share - armor);
    expect(lost(near)).toBeGreaterThanOrEqual(damage * BLAST.share - armor);
    expect(lost(near)).toBeLessThan(lost(target));
    expect(lost(far)).toBe(0);
    expect(lost(friend)).toBeLessThan(damage * BLAST.share - armor);
  });

  it('sends the help of a computer clan to the attacker, which can be far from what it hits', () => {
    const world = flatWorld(40);
    const hut = addBuilding(world, 1, 'hut', 20, 20, true);
    const cannon = addUnit(world, 0, 'breaker', 12.5, 20.5);
    issue(world, 0, { type: 'attack', unitIds: [cannon.id], targetId: hut.id });
    const events = run(world, 1);
    expect(world.players[1]).toMatchObject({ lastAttackedTick: world.tick, lastAttackedX: cannon.x, lastAttackedY: cannon.y });
    // The alarm of a player still shows what was hit.
    expect(events).toContainEqual({ type: 'attacked', owner: 1, x: 21, y: 21 });
  });

  it('lets riders who get to a cannon that stands alone bring it down', () => {
    const world = flatWorld(40);
    const cannon = addUnit(world, 0, 'breaker', 12.5, 20.5);
    const riders = [19.5, 21.5].map((y) => addUnit(world, 1, 'rider', 21, y));
    run(world, seconds(20));
    expect(world.unitsById.has(cannon.id)).toBe(false);
    expect(riders.some((rider) => rider.hp > 0)).toBe(true);
  });

  it('ends the match when a hold falls', () => {
    const world = flatWorld();
    const hold = holdOf(world, 1);
    hold.hp = 30;
    const breaker = addUnit(world, 0, 'breaker', hold.tx - 1.5, hold.ty + 1.5);
    issue(world, 0, { type: 'attack', unitIds: [breaker.id], targetId: hold.id });
    const events = run(world, seconds(10));
    expect(world.winner).toBe(0);
    expect(events).toContainEqual({ type: 'over', winner: 0 });
    const tick = world.tick;
    run(world, 5);
    expect(world.tick).toBe(tick);
    expect(issue(world, 0, { type: 'stop', unitIds: [breaker.id] }).ok).toBe(false);
  });
});

describe('one tap', () => {
  it('means attack on an enemy, gather on a resource and walk elsewhere', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const tree = plant(world, hold.tx + 6, hold.ty, TREE, 60);
    const settler = settlersOf(world, 0)[0]!;
    const warden = addUnit(world, 0, 'warden', hold.tx + 4.5, hold.ty + 4.5);
    const enemy = settlersOf(world, 1)[0]!;
    const sees = () => true;

    expect(orderForTap(world, 0, [settler.id], hold.tx + 6.5, hold.ty + 0.5, sees)).toEqual({ type: 'gather', unitIds: [settler.id], tile: tree });
    expect(orderForTap(world, 0, [warden.id], hold.tx + 6.5, hold.ty + 0.5, sees)).toMatchObject({ type: 'move', attack: false });
    expect(orderForTap(world, 0, [warden.id], hold.tx + 6.5, hold.ty + 0.5, sees, true)).toMatchObject({ type: 'move', attack: true });
    expect(orderForTap(world, 0, [warden.id], enemy.x, enemy.y, sees)).toEqual({ type: 'attack', unitIds: [warden.id], targetId: enemy.id });
    expect(orderForTap(world, 0, [warden.id], enemy.x, enemy.y, () => false)).toMatchObject({ type: 'move' });
    expect(orderForTap(world, 0, [warden.id], enemy.x, enemy.y, sees, true)).toMatchObject({ type: 'attack', targetId: enemy.id });
    const theirHold = holdOf(world, 1);
    expect(orderForTap(world, 0, [warden.id], theirHold.tx + 1.5, theirHold.ty + 1.5, sees)).toMatchObject({ type: 'attack', targetId: theirHold.id });
    expect(orderForTap(world, 0, [], 5, 5, sees)).toBeNull();
    expect(orderForTap(world, 0, [enemy.id], 5, 5, sees)).toBeNull();
  });
});
