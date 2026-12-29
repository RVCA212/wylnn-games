import { describe, expect, it } from 'vitest';
import { issue } from '../src/sim/commands';
import { BUILDINGS, FIELD, LEVEL_UPS, TICK_RATE, TOWER, UNITS, buildingHp, towerRange, type BuildingType } from '../src/sim/defs';
import { loadMatch, saveMatch } from '../src/sim/save';
import { createVision } from '../src/sim/vision';
import { addBuilding, addUnit, fieldRoom, fieldWorkers, maxHp, type Building, type World } from '../src/sim/world';
import { buildHud } from '../src/ui/hudModel';
import { act, advance, createSession, type Cue } from '../src/ui/session';
import { flatWorld, holdOf, newWorld, run, settlersOf } from './helpers';

const seconds = (value: number) => Math.round(value * TICK_RATE);
const FIELD_UPS = LEVEL_UPS.field!;
const TOWER_UPS = LEVEL_UPS.watchtower!;

/** A flat world in the last era with plenty of everything, and one finished building next to the hold. */
function rich(type: BuildingType): { world: World; building: Building } {
  const world = flatWorld();
  world.players[0].era = 3;
  Object.assign(world.players[0].resources, { food: 1000, wood: 1000, ore: 1000 });
  const hold = holdOf(world, 0);
  return { world, building: addBuilding(world, 0, type, hold.tx + 4, hold.ty, true) };
}

const upgrade = (world: World, building: Building) => issue(world, 0, { type: 'upgrade', buildingId: building.id });

describe('raising a building to the next level', () => {
  it('takes wood and ore at once, and the level comes after its time', () => {
    const { world, building } = rich('watchtower');
    expect(upgrade(world, building).ok).toBe(true);
    expect(world.players[0].resources).toEqual({ food: 1000, wood: 920, ore: 940 });

    run(world, seconds(TOWER_UPS[0]!.seconds) - 1);
    expect(building.level).toBe(1);
    const events = run(world, 1);
    expect(building.level).toBe(2);
    expect(events).toContainEqual({ type: 'upgraded', owner: 0, building: 'watchtower', id: building.id, level: 2 });
  });

  it('is refused when it cannot be done, and nothing is taken', () => {
    const { world, building } = rich('watchtower');
    const player = world.players[0];
    player.era = 0;
    expect(upgrade(world, building)).toEqual({ ok: false, why: 'era' });
    player.era = 1;
    player.resources.ore = 59;
    expect(upgrade(world, building)).toEqual({ ok: false, why: 'resources' });
    player.resources.ore = 1000;
    building.progress = 0.5;
    expect(upgrade(world, building)).toEqual({ ok: false, why: 'invalid' });
    building.progress = 1;
    expect(issue(world, 1, { type: 'upgrade', buildingId: building.id })).toEqual({ ok: false, why: 'invalid' });
    expect(upgrade(world, addBuilding(world, 0, 'hut', building.tx, building.ty + 3, true))).toEqual({ ok: false, why: 'invalid' });
    expect(player.resources).toEqual({ food: 1000, wood: 1000, ore: 1000 });
  });

  it('goes one level at a time and stops at the last one', () => {
    const { world, building } = rich('field');
    expect(upgrade(world, building).ok).toBe(true);
    expect(upgrade(world, building)).toEqual({ ok: false, why: 'queue' });
    run(world, seconds(FIELD_UPS[0]!.seconds));
    expect(upgrade(world, building).ok).toBe(true);
    run(world, seconds(FIELD_UPS[1]!.seconds));
    expect(building.level).toBe(3);
    expect(upgrade(world, building)).toEqual({ ok: false, why: 'invalid' });
  });

  it('gives the full price back when it is taken out of the queue', () => {
    const { world, building } = rich('watchtower');
    building.level = 2;
    upgrade(world, building);
    expect(world.players[0].resources).toMatchObject({ wood: 1000 - TOWER_UPS[1]!.cost.wood!, ore: 1000 - TOWER_UPS[1]!.cost.ore! });
    issue(world, 0, { type: 'cancel', buildingId: building.id, index: 0 });
    expect(world.players[0].resources).toEqual({ food: 1000, wood: 1000, ore: 1000 });
    run(world, seconds(60));
    expect(building.level).toBe(2);
  });

  it('adds the health of the new level but does not repair', () => {
    const { world, building } = rich('watchtower');
    building.hp -= 100;
    upgrade(world, building);
    run(world, seconds(TOWER_UPS[0]!.seconds));
    expect(maxHp(building)).toBe(TOWER_UPS[0]!.hp);
    expect(building.hp).toBe(TOWER_UPS[0]!.hp - 100);

    // Settlers repair it up to what it can have now, not to what it had when it was new.
    issue(world, 0, { type: 'build', unitIds: settlersOf(world, 0).map((unit) => unit.id), buildingId: building.id });
    run(world, seconds(30));
    expect(building.hp).toBe(TOWER_UPS[0]!.hp);
  });

  it('has numbers for every level it sells', () => {
    expect(TOWER.damage).toHaveLength(TOWER_UPS.length + 1);
    expect(TOWER.range).toHaveLength(TOWER_UPS.length + 1);
    expect(FIELD.settlers).toHaveLength(FIELD_UPS.length + 1);
    expect(FIELD.speed).toHaveLength(FIELD_UPS.length + 1);
    expect([1, 2, 3].map((level) => buildingHp('watchtower', level))).toEqual([450, 650, 900]);
    expect(buildingHp('hut', 1)).toBe(BUILDINGS.hut.hp);
  });
});

describe('a better watchtower', () => {
  it('does more damage with each level', () => {
    const damageAt = (level: number) => {
      const world = flatWorld(40);
      addBuilding(world, 0, 'watchtower', 20, 20, true).level = level;
      const enemy = addUnit(world, 1, 'settler', 23.5, 20.5);
      run(world, 1);
      return UNITS.settler.hp - enemy.hp;
    };
    expect([1, 2, 3].map(damageAt)).toEqual([7, 10, 14]);
  });

  it('keeps shooting while it is raised', () => {
    const { world, building } = rich('watchtower');
    const enemy = addUnit(world, 1, 'settler', building.tx + 3.5, building.ty + 0.5);
    upgrade(world, building);
    run(world, seconds(2));
    expect(building.level).toBe(1);
    expect(enemy.hp).toBeLessThan(UNITS.settler.hp);
  });

  it('never reaches further than it sees', () => {
    const sight = BUILDINGS.watchtower.sight + BUILDINGS.watchtower.size / 2;
    for (const level of [1, 2, 3]) expect(towerRange({ techs: ['fletching1', 'fletching2'] }, level)).toBeLessThanOrEqual(sight);
  });
});

describe('a better field', () => {
  /** Food in three minutes from one field with as many settlers as it takes. */
  function harvest(level: number): number {
    const { world, building } = rich('field');
    building.level = level;
    issue(world, 0, { type: 'farm', unitIds: settlersOf(world, 0).map((unit) => unit.id), fieldId: building.id });
    expect(fieldWorkers(world, building)).toHaveLength(level);
    run(world, seconds(180));
    expect(fieldWorkers(world, building)).toHaveLength(level);
    return world.players[0].resources.food - 1000;
  }

  it('takes one more settler with each level and gives more food for each of them', () => {
    const [first, second, third] = [harvest(1), harvest(2), harvest(3)];
    expect(second! / 2).toBeGreaterThan(first!);
    expect(third! / 3).toBeGreaterThan(second! / 2);
  });

  it('keeps its settler while it is raised, then has room for another', () => {
    const { world, building } = rich('field');
    const [first, second, third] = settlersOf(world, 0);
    issue(world, 0, { type: 'farm', unitIds: [first!.id], fieldId: building.id });
    upgrade(world, building);
    run(world, seconds(FIELD_UPS[0]!.seconds));
    issue(world, 0, { type: 'farm', unitIds: [second!.id], fieldId: building.id });
    expect(fieldWorkers(world, building)).toEqual([first, second]);

    // Full: the one who came first makes room for the one the player sends.
    issue(world, 0, { type: 'farm', unitIds: [third!.id], fieldId: building.id });
    expect(fieldWorkers(world, building)).toEqual([second, third]);
    expect(first!.order.kind).toBe('idle');
  });

  it('sends those it has no room for to another field', () => {
    const { world, building } = rich('field');
    building.level = 2;
    const other = addBuilding(world, 0, 'field', building.tx, building.ty + 4, true);
    const ids = settlersOf(world, 0).map((unit) => unit.id);
    issue(world, 0, { type: 'farm', unitIds: ids, fieldId: building.id });
    expect(building.workerIds).toEqual(ids.slice(0, 2));
    expect(other.workerIds).toEqual(ids.slice(2, 3));
  });

  it('forgets a settler who got other work', () => {
    const { world, building } = rich('field');
    building.level = 2;
    const [first, second] = settlersOf(world, 0);
    issue(world, 0, { type: 'farm', unitIds: [first!.id, second!.id], fieldId: building.id });
    issue(world, 0, { type: 'stop', unitIds: [first!.id] });
    run(world, seconds(1));
    expect(fieldWorkers(world, building)).toEqual([second]);
  });
});

describe('upgrades on the screen', () => {
  function open(type: BuildingType) {
    const { world, building } = rich(type);
    const cues: Cue[] = [];
    const session = createSession(world, null, (cue) => cues.push(cue));
    session.selectedBuilding = building.id;
    const button = () => buildHud(session).buttons.find((entry) => entry.key === 'upgrade');
    return { world, building, session, cues, button };
  }

  it('offers the next level with its price and what it brings', () => {
    const { world, session, building, button } = open('field');
    expect(buildHud(session).title).toBe('Field, level 1');
    expect(button()).toMatchObject({ label: 'Upgrade', purpose: '2 settlers', cost: [{ resource: 'wood', amount: 60, short: false }], dim: false });
    world.players[0].era = 0;
    expect(button()).toMatchObject({ purpose: '2 settlers', note: 'Hearth Era', dim: true });
    world.players[0].era = 3;
    building.level = 3;
    expect(button()).toBeUndefined();
  });

  it('shows the progress and says when the level is there', () => {
    const { session, cues, building, button } = open('watchtower');
    act(session, { type: 'upgrade' });
    expect(session.toasts.at(-1)!.text).toBe(`Level 2: ${TOWER_UPS[0]!.blurb}`);
    expect(buildHud(session).queue).toEqual([{ label: 'Level 2', progress: 0 }]);
    expect(button()).toMatchObject({ note: 'In progress', dim: true });
    for (let frame = 0; frame < (TOWER_UPS[0]!.seconds + 1) * 20; frame += 1) advance(session, 1 / 20);
    expect(building.level).toBe(2);
    expect(session.toasts.map((toast) => toast.text)).toContain('Watchtower is now level 2');
    expect(cues).toContain('upgrade');
    expect(buildHud(session)).toMatchObject({ title: 'Watchtower, level 2', health: 1 });
  });

  it('says why it cannot be done', () => {
    const { world, session, building } = open('watchtower');
    world.players[0].resources.ore = 0;
    act(session, { type: 'upgrade' });
    expect(session.toasts.at(-1)!.text).toBe('Not enough ore');
    world.players[0].era = 1;
    building.level = 2;
    act(session, { type: 'upgrade' });
    expect(session.toasts.at(-1)!.text).toBe('Needs the Forge Era');
  });

  it('counts the settlers on a field that has room for more than one', () => {
    const { world, session, building } = open('field');
    building.level = 3;
    expect(buildHud(session).detail).toContain('No settler here');
    const ids = settlersOf(world, 0).slice(0, 2).map((unit) => unit.id);
    issue(world, 0, { type: 'farm', unitIds: ids, fieldId: building.id });
    expect(buildHud(session).detail).toBe('2 of 3 settlers work here.');
  });
});

describe('levels in other places', () => {
  it('loads a match from before there were levels', () => {
    const { world, building } = rich('field');
    const [settler] = settlersOf(world, 0);
    issue(world, 0, { type: 'farm', unitIds: [settler!.id], fieldId: building.id });
    const saved = JSON.parse(JSON.stringify(saveMatch(world, createVision(world.size))));
    for (const entry of saved.buildings) {
      entry.workerId = entry.workerIds[0] ?? 0;
      delete entry.workerIds;
      delete entry.level;
    }
    const copy = loadMatch(saved)!.world;
    expect(copy.buildings).toEqual(world.buildings);
    const before = copy.players[0].resources.food;
    run(copy, seconds(60));
    expect(copy.players[0].resources.food).toBeGreaterThan(before);
  });

  it('loads a match from when cannons were siege rams, which had more health', () => {
    const { world } = rich('field');
    const cannon = addUnit(world, 0, 'breaker', 10.5, 10.5);
    cannon.hp = 150;
    const copy = loadMatch(JSON.parse(JSON.stringify(saveMatch(world, createVision(world.size)))))!.world;
    expect(copy.unitsById.get(cannon.id)!.hp).toBe(UNITS.breaker.hp);
  });

  it.each(['normal', 'hard'] as const)('the computer opponent (%s) raises its towers and fields', (level) => {
    const world = newWorld(14, [level, 'normal'], 64);
    const raised = new Set<BuildingType>();
    let most = 0;
    for (let i = 0; i < 20 * 60 * TICK_RATE && world.winner === -1 && !(raised.has('field') && raised.has('watchtower') && most > 1); i += 1) {
      for (const event of run(world, 1)) if (event.type === 'upgraded' && event.owner === 0) raised.add(event.building);
      for (const building of world.buildings) {
        if (building.type !== 'field') continue;
        const workers = fieldWorkers(world, building).length;
        expect(workers).toBeLessThanOrEqual(fieldRoom(building));
        if (building.owner === 0) most = Math.max(most, workers);
      }
    }
    expect([...raised]).toEqual(expect.arrayContaining(['field', 'watchtower']));
    // It also sends the settlers a larger field has room for.
    expect(most).toBeGreaterThan(1);
  });

  it('the easy computer opponent does not', () => {
    const world = newWorld(5, [null, 'easy'], 48);
    expect(run(world, 12 * 60 * TICK_RATE).some((event) => event.type === 'upgraded')).toBe(false);
  });
});
