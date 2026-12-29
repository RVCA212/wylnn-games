import { describe, expect, it } from 'vitest';
import { issue, orderForTap } from '../src/sim/commands';
import { BUILDINGS, MINE, TICK_RATE, gatherRate } from '../src/sim/defs';
import { ORE } from '../src/sim/map';
import { loadMatch, saveMatch } from '../src/sim/save';
import { createVision } from '../src/sim/vision';
import { addBuilding, fieldRoom, fieldWorkers, type Building, type World } from '../src/sim/world';
import { buildHud } from '../src/ui/hudModel';
import { createSession } from '../src/ui/session';
import { flatWorld, holdOf, newWorld, run, settlersOf } from './helpers';

const seconds = (value: number) => Math.round(value * TICK_RATE);

/** A flat world, without any ore on the map, and one finished mine next to the hold. */
function withMine(): { world: World; mine: Building; ids: number[] } {
  const world = flatWorld();
  world.players[0].era = BUILDINGS.mine.era;
  const hold = holdOf(world, 0);
  const mine = addBuilding(world, 0, 'mine', hold.tx + 4, hold.ty, true);
  return { world, mine, ids: settlersOf(world, 0).map((unit) => unit.id) };
}

describe('a mine', () => {
  it('can be built from the Forge Era on, and its builder goes to work in it', () => {
    const world = flatWorld();
    const player = world.players[0];
    const hold = holdOf(world, 0);
    const [settler] = settlersOf(world, 0);
    const place = () => issue(world, 0, { type: 'place', unitIds: [settler!.id], building: 'mine', tx: hold.tx + 4, ty: hold.ty });
    for (const era of [0, 1]) {
      player.era = era;
      expect(place()).toEqual({ ok: false, why: 'era' });
    }
    player.era = 2;
    expect(place().ok).toBe(true);
    run(world, seconds(BUILDINGS.mine.buildSeconds + 40));
    expect(settler!.order).toMatchObject({ kind: 'gather', resource: 'ore' });
    expect(player.resources.ore).toBeGreaterThan(0);
  });

  it('gives ore without end to as many settlers as it has room for', () => {
    const { world, mine, ids } = withMine();
    issue(world, 0, { type: 'farm', unitIds: ids, fieldId: mine.id });
    expect(fieldWorkers(world, mine).map((unit) => unit.id)).toEqual(ids.slice(0, MINE.settlers[0]));
    run(world, seconds(600));
    expect(fieldWorkers(world, mine)).toHaveLength(MINE.settlers[0]);
    // More than any tile of ore holds.
    expect(world.players[0].resources.ore).toBeGreaterThan(600);
    expect(world.players[0].resources.food).toBe(200);
  });

  it('is slower than ore on the map, and Hard Picks help in both', () => {
    const plain = { techs: [], gatherBonus: 1 };
    const picks = { techs: ['picks' as const], gatherBonus: 1 };
    expect(gatherRate(plain, 'ore', 1)).toBeLessThan(gatherRate(plain, 'ore', 0));
    expect(gatherRate(picks, 'ore', 1)).toBeCloseTo(gatherRate(plain, 'ore', 1) * 1.25);
    expect(gatherRate(picks, 'ore', 0)).toBeCloseTo(gatherRate(plain, 'ore', 0) * 1.25);
  });

  it('sends those it has no room for to another mine, never to a field', () => {
    const { world, mine, ids } = withMine();
    const field = addBuilding(world, 0, 'field', mine.tx, mine.ty + 4, true);
    issue(world, 0, { type: 'farm', unitIds: ids, fieldId: mine.id });
    expect(field.workerIds).toEqual([]);
    const other = addBuilding(world, 0, 'mine', mine.tx, mine.ty - 4, true);
    issue(world, 0, { type: 'farm', unitIds: ids, fieldId: mine.id });
    expect(other.workerIds).toEqual(ids.slice(MINE.settlers[0]));
  });

  it('sends its settlers to another mine when it falls, and lets them rest when there is none', () => {
    const { world, mine, ids } = withMine();
    addBuilding(world, 0, 'field', mine.tx, mine.ty + 4, true);
    const other = addBuilding(world, 0, 'mine', mine.tx, mine.ty - 4, true);
    const [settler] = settlersOf(world, 0);
    issue(world, 0, { type: 'farm', unitIds: [ids[0]!], fieldId: mine.id });
    issue(world, 0, { type: 'demolish', buildingId: mine.id });
    run(world, 1);
    expect(settler!.order).toMatchObject({ kind: 'gather', resource: 'ore', fieldId: other.id });
    issue(world, 0, { type: 'demolish', buildingId: other.id });
    run(world, 1);
    expect(settler!.order.kind).toBe('idle');
  });

  it('is worked by a tap, and says on the screen who works in it', () => {
    const { world, mine, ids } = withMine();
    const session = createSession(world, null, () => {});
    session.selectedBuilding = mine.id;
    expect(buildHud(session)).toMatchObject({ title: 'Mine', detail: 'No settler here. Select one, then tap the mine.' });

    const command = orderForTap(world, 0, ids.slice(0, 2), mine.tx + 1, mine.ty + 1, () => true)!;
    expect(command).toEqual({ type: 'farm', unitIds: ids.slice(0, 2), fieldId: mine.id });
    issue(world, 0, command);
    expect(buildHud(session).detail).toBe('2 of 3 settlers work here.');

    session.selectedBuilding = 0;
    session.selectedUnits = new Set([ids[0]!]);
    expect(buildHud(session).detail).toBe('Working in a mine');
  });

  it('goes on after a match is saved and loaded', () => {
    const { world, mine, ids } = withMine();
    issue(world, 0, { type: 'farm', unitIds: ids, fieldId: mine.id });
    run(world, seconds(20));
    const copy = loadMatch(JSON.parse(JSON.stringify(saveMatch(world, createVision(world.size)))))!.world;
    const before = copy.players[0].resources.ore;
    run(copy, seconds(60));
    expect(copy.players[0].resources.ore).toBeGreaterThan(before);
  });

  it('is what the computer opponent turns to when the ore on the map is gone, but not before the Forge Era', () => {
    const world = newWorld(3, [null, 'normal'], 64);
    for (let tile = 0; tile < world.terrain.length; tile += 1) {
      if (world.terrain[tile] === ORE) world.amount[tile] = 0;
    }
    const player = world.players[1];
    const mines = () => world.buildings.filter((building) => building.owner === 1 && building.type === 'mine');
    player.era = 1;
    run(world, seconds(180));
    expect(mines()).toEqual([]);
    player.era = 2;
    run(world, seconds(240));
    expect(mines().length).toBeGreaterThan(0);
    for (const mine of mines()) expect(fieldWorkers(world, mine).length).toBeLessThanOrEqual(fieldRoom(mine));
    expect(world.units.some((unit) => unit.owner === 1 && unit.order.kind === 'gather' && unit.order.resource === 'ore' && unit.order.fieldId !== 0)).toBe(true);
  });
});
