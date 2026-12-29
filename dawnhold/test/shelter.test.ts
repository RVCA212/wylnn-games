import { describe, expect, it } from 'vitest';
import { issue } from '../src/sim/commands';
import { TICK_RATE } from '../src/sim/defs';
import { loadMatch, saveMatch } from '../src/sim/save';
import { createVision } from '../src/sim/vision';
import { addBuilding, addUnit, countPopulation } from '../src/sim/world';
import { buildHud } from '../src/ui/hudModel';
import { act, createSession } from '../src/ui/session';
import { flatWorld, holdOf, run, settlersOf } from './helpers';

/** A world in which all four settlers of the first clan hide in its hold. */
function hidden() {
  const world = flatWorld();
  const hold = holdOf(world, 0);
  expect(issue(world, 0, { type: 'shelter', buildingId: hold.id }).ok).toBe(true);
  run(world, 10 * TICK_RATE);
  expect(hold.sheltered).toHaveLength(4);
  return { world, hold };
}

describe('hiding in the hold', () => {
  it('takes all settlers of the clan off the map, and nobody else', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const warden = addUnit(world, 0, 'warden', hold.tx + 5, hold.ty + 5);
    issue(world, 0, { type: 'shelter', buildingId: hold.id });
    run(world, 10 * TICK_RATE);
    expect(settlersOf(world, 0)).toHaveLength(0);
    expect(hold.sheltered).toHaveLength(4);
    expect(world.units).toContain(warden);
    expect(settlersOf(world, 1)).toHaveLength(4);
  });

  it('still counts them as people of the clan', () => {
    const { world } = hidden();
    countPopulation(world);
    expect(world.players[0].pop).toBe(4);
  });

  it('keeps them from harm: an attacker loses its target', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const [settler] = settlersOf(world, 0);
    const enemy = addUnit(world, 1, 'warden', settler!.x + 6, settler!.y);
    issue(world, 1, { type: 'attack', unitIds: [enemy.id], targetId: settler!.id });
    issue(world, 0, { type: 'shelter', buildingId: hold.id });
    run(world, 20 * TICK_RATE);
    expect(hold.sheltered).toHaveLength(4);
    expect(world.players[0].stats.lost).toBe(0);
    expect(enemy.order.kind).toBe('idle');
  });

  it('brings in what they carry', () => {
    const world = flatWorld();
    const [settler] = settlersOf(world, 0);
    settler!.carrying = 'wood';
    settler!.carried = 7;
    const before = world.players[0].resources.wood;
    issue(world, 0, { type: 'shelter', buildingId: holdOf(world, 0).id });
    run(world, 10 * TICK_RATE);
    expect(world.players[0].resources.wood).toBe(before + 7);
    expect(settler!.carried).toBe(0);
  });

  it('lets them out next to the hold, back to their work', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const field = addBuilding(world, 0, 'field', hold.tx + 5, hold.ty, true);
    const [farmer, other] = settlersOf(world, 0);
    issue(world, 0, { type: 'farm', unitIds: [farmer!.id], fieldId: field.id });
    run(world, 5 * TICK_RATE);
    issue(world, 0, { type: 'shelter', buildingId: hold.id });
    run(world, 10 * TICK_RATE);
    expect(hold.sheltered).toHaveLength(4);

    expect(issue(world, 0, { type: 'release', buildingId: hold.id }).ok).toBe(true);
    expect(hold.sheltered).toHaveLength(0);
    expect(settlersOf(world, 0)).toHaveLength(4);
    for (const unit of settlersOf(world, 0)) expect(world.blocked[Math.floor(unit.y) * world.size + Math.floor(unit.x)]).toBe(0);
    expect(farmer!.order).toMatchObject({ kind: 'gather', fieldId: field.id });
    expect(other!.order.kind).toBe('idle');
    run(world, 10 * TICK_RATE);
    expect(farmer!.action).toBe('work');
  });

  it('calls back those who are still on the way', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const far = addUnit(world, 0, 'settler', 28, 28);
    issue(world, 0, { type: 'shelter', buildingId: hold.id });
    run(world, 3);
    issue(world, 0, { type: 'release', buildingId: hold.id });
    expect(far.order.kind).toBe('idle');
    expect(settlersOf(world, 0)).toHaveLength(5);
  });

  it('is refused for other buildings, other clans, and when there is nobody to move', () => {
    const { world, hold } = hidden();
    const hut = addBuilding(world, 0, 'hut', hold.tx + 6, hold.ty, true);
    expect(issue(world, 0, { type: 'shelter', buildingId: hut.id }).ok).toBe(false);
    expect(issue(world, 0, { type: 'shelter', buildingId: hold.id }).ok).toBe(false);
    expect(issue(world, 1, { type: 'release', buildingId: hold.id }).ok).toBe(false);
    expect(issue(world, 1, { type: 'release', buildingId: holdOf(world, 1).id }).ok).toBe(false);
  });

  it('survives saving, and older saved matches still load', () => {
    const { world } = hidden();
    const saved = JSON.parse(JSON.stringify(saveMatch(world, createVision(world.size))));
    const copy = loadMatch(saved)!.world;
    expect(issue(copy, 0, { type: 'release', buildingId: holdOf(copy, 0).id }).ok).toBe(true);
    run(copy, 5);
    expect(settlersOf(copy, 0)).toHaveLength(4);

    const old = JSON.parse(JSON.stringify(saveMatch(flatWorld(), createVision(32))));
    for (const building of old.buildings) delete building.sheltered;
    const loaded = loadMatch(old)!.world;
    run(loaded, 1);
    expect(loaded.players[0].pop).toBe(4);
  });

  it('has its buttons on the hold', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const session = createSession(world, null, () => {});
    session.selectedBuilding = hold.id;
    const button = (key: string) => buildHud(session).buttons.find((entry) => entry.key === key);
    expect(button('shelter')).toMatchObject({ label: 'Hide settlers', dim: false });
    expect(button('release')).toBeUndefined();

    act(session, { type: 'shelter' });
    expect(button('shelter')).toMatchObject({ dim: true });
    expect(button('release')).toMatchObject({ label: 'Back to work' });
    run(world, 10 * TICK_RATE);
    expect(buildHud(session).detail).toBe('4 settlers hide here.');

    act(session, { type: 'release' });
    expect(button('release')).toBeUndefined();
    expect(settlersOf(world, 0)).toHaveLength(4);
  });
});
