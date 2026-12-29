import { describe, expect, it } from 'vitest';
import { issue } from '../src/sim/commands';
import { BARRACKS, BUILDINGS, HOLD, LAST_ERA, LEVEL_UPS, TICK_RATE, UNITS, towerDamage, towerRange } from '../src/sim/defs';
import { loadMatch, saveMatch } from '../src/sim/save';
import { createVision } from '../src/sim/vision';
import { addBuilding, addUnit, arrowsOf, countPopulation, maxHp, popLimit, type Building, type World } from '../src/sim/world';
import { buildHud } from '../src/ui/hudModel';
import { eraInfo, levelInfo, unitInfo, type Info } from '../src/ui/info';
import { act, advance, createSession } from '../src/ui/session';
import { flatWorld, holdOf, newWorld, run, settlersOf } from './helpers';

const seconds = (value: number) => Math.round(value * TICK_RATE);
const valueOf = (info: Info, label: string) => info.facts.find((fact) => fact.label === label)?.value;

/** A flat world in the last era with plenty of everything. */
function rich(): { world: World; hold: Building } {
  const world = flatWorld();
  world.players[0].era = LAST_ERA;
  Object.assign(world.players[0].resources, { food: 5000, wood: 5000, ore: 5000 });
  return { world, hold: holdOf(world, 0) };
}

/** A hold of `level` with this many settlers inside, and `enemies` spearmen of the other clan three tiles from its wall. */
function besieged(level: number, inside: number, enemies: number) {
  const { world, hold } = rich();
  hold.level = level;
  hold.hp = maxHp(hold);
  for (let more = settlersOf(world, 0).length; more < inside; more += 1) addUnit(world, 0, 'settler', hold.tx + 1.5, hold.ty - 0.5);
  for (const settler of settlersOf(world, 0).slice(inside)) settler.hp = 0;
  if (inside > 0) issue(world, 0, { type: 'shelter', buildingId: hold.id });
  run(world, seconds(10));
  expect(hold.sheltered).toHaveLength(inside);
  const foes = Array.from({ length: enemies }, (_, i) => addUnit(world, 1, 'warden', hold.tx + 6, hold.ty + 0.5 + i * 0.7));
  return { world, hold, foes };
}

const hit = (foes: Array<{ hp: number }>) => foes.filter((foe) => foe.hp < UNITS.warden.hp).length;

describe('the numbers', () => {
  it('are there for every level', () => {
    expect(HOLD.popLimit).toHaveLength(LEVEL_UPS.hold!.length + 1);
    expect(HOLD.arrows).toHaveLength(LEVEL_UPS.hold!.length + 1);
    expect(BARRACKS.speed).toHaveLength(LEVEL_UPS.musterYard!.length + 1);
    expect(BARRACKS.health).toHaveLength(LEVEL_UPS.musterYard!.length + 1);
  });

  it('let a hold shoot no further than it sees', () => {
    const sight = BUILDINGS.hold.sight + BUILDINGS.hold.size / 2;
    for (const level of [2, 3]) expect(towerRange({ techs: ['fletching1', 'fletching2'] }, level)).toBeLessThanOrEqual(sight);
  });
});

describe('a better hold', () => {
  it('trains nobody while it is raised, and gains health', () => {
    const { world, hold } = rich();
    expect(issue(world, 0, { type: 'upgrade', buildingId: hold.id }).ok).toBe(true);
    issue(world, 0, { type: 'train', buildingId: hold.id, unit: 'settler' });
    run(world, seconds(LEVEL_UPS.hold![0]!.seconds));
    expect(hold).toMatchObject({ level: 2, hp: LEVEL_UPS.hold![0]!.hp });
    expect(settlersOf(world, 0)).toHaveLength(4);
    run(world, seconds(UNITS.settler.trainSeconds));
    expect(settlersOf(world, 0)).toHaveLength(5);
  });

  it('needs the Forge Era for level 2 and the Beacon Era for level 3', () => {
    const { world, hold } = rich();
    const upgrade = () => issue(world, 0, { type: 'upgrade', buildingId: hold.id });
    world.players[0].era = 1;
    expect(upgrade()).toEqual({ ok: false, why: 'era' });
    world.players[0].era = 2;
    hold.level = 2;
    expect(upgrade()).toEqual({ ok: false, why: 'era' });
  });

  it('shoots only from level 2 on, and only with settlers inside', () => {
    for (const [level, inside, arrows] of [[1, 4, 0], [2, 0, 0], [2, 1, 1], [2, 4, 1], [2, 5, 2], [2, 16, 4], [2, 20, 4], [3, 8, 2]] as const) {
      const { world, hold, foes } = besieged(level, inside, 6);
      expect(arrowsOf(hold), `level ${level}, ${inside} inside`).toBe(arrows);
      run(world, 1);
      expect(hit(foes), `level ${level}, ${inside} inside`).toBe(arrows);
    }
  });

  it('shoots like a watchtower of its level, more than once at an enemy who is alone', () => {
    const { world, foes } = besieged(2, 8, 1);
    const events = run(world, 1);
    expect(events.filter((event) => event.type === 'strike' && event.owner === 0)).toHaveLength(2);
    expect(foes[0]!.hp).toBe(UNITS.warden.hp - 2 * (towerDamage({ techs: [] }, 2) - UNITS.warden.armor));
  });

  it('counts an enemy that several arrows hit as one kill', () => {
    const { world, foes } = besieged(3, 16, 1);
    foes[0]!.hp = 1;
    run(world, 1);
    expect(world.players[0].stats.kills).toBe(1);
    expect(world.players[1].stats.lost).toBe(1);
  });

  it('stops when the settlers go back to work', () => {
    const { world, hold } = besieged(2, 4, 0);
    issue(world, 0, { type: 'release', buildingId: hold.id });
    const foe = addUnit(world, 1, 'settler', hold.tx + 6, hold.ty + 1);
    run(world, seconds(3));
    expect(foe.hp).toBe(UNITS.settler.hp);
  });

  it('lets the clan grow to 80 people at level 3, with huts for them', () => {
    const { world, hold } = rich();
    const cap = () => {
      countPopulation(world);
      return world.players[0].popCap;
    };
    hold.level = 3;
    expect(cap()).toBe(BUILDINGS.hold.pop);
    for (let hut = 0; hut < 16; hut += 1) addBuilding(world, 0, 'hut', (hut % 8) * 3, 24 + Math.floor(hut / 8) * 3, true);
    expect([1, 2, 3].map((level) => ((hold.level = level), cap()))).toEqual([60, 60, 80]);
    // The other clan has its own hold.
    expect(popLimit(world, 1)).toBe(60);
  });
});

describe('a better barracks', () => {
  /** The barracks of this level, and how long it takes to train a spearman there. */
  function train(level: number) {
    const { world, hold } = rich();
    const yard = addBuilding(world, 0, 'musterYard', hold.tx + 5, hold.ty, true);
    yard.level = level;
    issue(world, 0, { type: 'train', buildingId: yard.id, unit: 'warden' });
    let ticks = 0;
    while (!world.units.some((unit) => unit.type === 'warden') && ticks < 1000) {
      run(world, 1);
      ticks += 1;
    }
    return { world, ticks, warden: world.units.find((unit) => unit.type === 'warden')! };
  }

  it('trains faster from level 2 on', () => {
    const usual = seconds(UNITS.warden.trainSeconds);
    expect([1, 2, 3].map((level) => train(level).ticks)).toEqual([usual, Math.round(usual / 1.25), Math.round(usual / 1.25)]);
  });

  it('gives new fighters more health at level 3', () => {
    expect([1, 2, 3].map((level) => train(level).warden)).toMatchObject([{ hp: 60, maxHp: 60 }, { hp: 60, maxHp: 60 }, { hp: 72, maxHp: 72 }]);
  });

  it('leaves the fighters of other buildings as they are', () => {
    const { world, hold } = rich();
    addBuilding(world, 0, 'musterYard', hold.tx + 5, hold.ty, true).level = 3;
    const stable = addBuilding(world, 0, 'stable', hold.tx + 5, hold.ty + 5, true);
    issue(world, 0, { type: 'train', buildingId: stable.id, unit: 'rider' });
    run(world, seconds(UNITS.rider.trainSeconds));
    expect(world.units.find((unit) => unit.type === 'rider')).toMatchObject({ hp: UNITS.rider.hp, maxHp: UNITS.rider.hp });
  });

  it('keeps that health in a saved match, and gives units from older ones the usual', () => {
    const { world, warden } = train(3);
    issue(world, 0, { type: 'shelter', buildingId: holdOf(world, 0).id });
    run(world, seconds(10));
    const saved = JSON.parse(JSON.stringify(saveMatch(world, createVision(world.size))));
    expect(loadMatch(saved)!.world.unitsById.get(warden.id)).toMatchObject({ hp: 72, maxHp: 72 });

    for (const unit of [...saved.units, ...saved.buildings.flatMap((building: Building) => building.sheltered)]) delete unit.maxHp;
    const old = loadMatch(saved)!.world;
    expect(old.unitsById.get(warden.id)).toMatchObject({ hp: 60, maxHp: 60 });
    expect(holdOf(old, 0).sheltered.map((unit) => unit.maxHp)).toEqual([30, 30, 30, 30]);
  });
});

describe('the new levels on the screen', () => {
  it('has the button and says what each level brings', () => {
    const { world, hold } = rich();
    const session = createSession(world, null, () => {});
    session.selectedBuilding = hold.id;
    const button = () => buildHud(session).buttons.find((entry) => entry.key === 'upgrade');
    expect(buildHud(session).title).toBe('Hold, level 1');
    expect(button()).toMatchObject({ purpose: 'shoots arrows', dim: false });
    act(session, { type: 'upgrade' });
    for (let frame = 0; frame < (LEVEL_UPS.hold![0]!.seconds + 1) * 20; frame += 1) advance(session, 1 / 20);
    expect(buildHud(session).title).toBe('Hold, level 2');

    act(session, { type: 'shelter' });
    run(world, seconds(10));
    expect(buildHud(session).detail).toBe('4 settlers hide here. The hold shoots arrows.');
  });

  it('shows the numbers in the popups', () => {
    const clan = { era: LAST_ERA, techs: [] };
    expect(levelInfo(clan, 'hold', 1).facts).toMatchObject([
      { label: 'Most arrows at once', value: '0 → 4' },
      { label: 'Damage of an arrow', value: '10' },
      { label: 'Health', value: '1400 → 2000' },
      { label: 'Time', value: '40 s' },
    ]);
    expect(valueOf(levelInfo(clan, 'hold', 2), 'Most people')).toBe('60 → 80');
    expect(valueOf(levelInfo(clan, 'musterYard', 1), 'Spearman training')).toBe('14 → 11.2 s');
    expect(valueOf(levelInfo(clan, 'musterYard', 2), 'Archer health')).toBe('38 → 46');
    expect(valueOf(unitInfo(clan, 'warden', 3), 'Health')).toBe('72');
    expect(valueOf(unitInfo(clan, 'warden', 3), 'Time to train')).toBe('11.2 s');
    expect(valueOf(eraInfo({ era: 1, techs: [] }), 'Upgrades')).toContain('Hold level 2');
    expect(valueOf(eraInfo({ era: 2, techs: [] }), 'Upgrades')).toBe('Hold level 3, Barracks level 3');
  });

  it('says what makes room for more people', () => {
    const { world, hold } = rich();
    const session = createSession(world, null, () => {});
    session.selectedBuilding = hold.id;
    const advice = () => {
      countPopulation(world);
      world.players[0].pop = world.players[0].popCap;
      act(session, { type: 'train', unit: 'settler' });
      issue(world, 0, { type: 'cancel', buildingId: hold.id, index: 0 });
      return session.toasts.at(-1)!.text;
    };
    expect(advice()).toBe('No room yet. Build huts.');
    for (let hut = 0; hut < 16; hut += 1) addBuilding(world, 0, 'hut', (hut % 8) * 3, 24 + Math.floor(hut / 8) * 3, true);
    expect(advice()).toBe('No room yet. Upgrade the hold to level 3.');
    hold.level = 3;
    expect(advice()).toBe('No room yet. Your clan is at its largest.');
  });
});

describe('the computer opponent', () => {
  it('raises its barracks and its hold when it can pay for all it wants', () => {
    const world = newWorld(3, [null, 'normal'], 64);
    const raised = new Set<string>();
    for (let i = 0; i < 15 * 60 * TICK_RATE && holdOf(world, 1).level < 3; i += 1) {
      Object.assign(world.players[1].resources, { food: 5000, wood: 5000, ore: 5000 });
      // The match has to go on: the other clan does nothing to defend itself.
      holdOf(world, 0).hp = BUILDINGS.hold.hp;
      for (const event of run(world, 1)) {
        if (event.type !== 'upgraded') continue;
        raised.add(`${event.building} ${event.level}`);
        // Not before its last era: the hold could not advance in the meantime.
        if (event.building === 'hold') expect(world.players[1].era).toBe(LAST_ERA);
      }
    }
    expect([...raised]).toEqual(expect.arrayContaining(['musterYard 2', 'musterYard 3', 'hold 2', 'hold 3']));
  });
});
