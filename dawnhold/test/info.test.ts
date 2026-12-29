import { describe, expect, it } from 'vitest';
import { BUILDINGS, BUILD_MENU, ERA_NAMES, LAST_ERA, LEVEL_UPS, TECHS, UNITS, type BuildingType, type TechId, type UnitType } from '../src/sim/defs';
import { addBuilding } from '../src/sim/world';
import { buildHud } from '../src/ui/hudModel';
import { buildingInfo, eraInfo, levelInfo, techInfo, unitInfo, type Info } from '../src/ui/info';
import { act, createSession } from '../src/ui/session';
import { flatWorld, holdOf, settlersOf } from './helpers';

const START = { era: 0, techs: [] };
const valueOf = (info: Info, label: string) => info.facts.find((fact) => fact.label === label)?.value;

/** A match in its last era in which one finished building of `type` is selected. */
function open(type: BuildingType, era: number = LAST_ERA) {
  const world = flatWorld();
  world.players[0].era = era;
  const building = type === 'hold' ? holdOf(world, 0) : addBuilding(world, 0, type, 18, 18, true);
  const session = createSession(world, null, () => {});
  session.selectedBuilding = building.id;
  return { world, building, session, buttons: () => buildHud(session).buttons };
}

describe('the popup of a button', () => {
  it('is there for every building in the build menu, with the price also before its era', () => {
    const world = flatWorld();
    const session = createSession(world, null, () => {});
    session.selectedUnits.add(settlersOf(world, 0)[0]!.id);
    act(session, { type: 'menu', menu: 'build' });
    const { buttons, detail } = buildHud(session);
    expect(detail).toContain('Press and hold');
    for (const type of BUILD_MENU) {
      const info = buttons.find((button) => button.key === type)!.info!;
      expect(info).toMatchObject({ title: BUILDINGS[type].name, text: BUILDINGS[type].blurb });
      expect(info.cost.map((part) => part.amount)).toEqual(Object.values(BUILDINGS[type].cost));
      expect(valueOf(info, 'Needs')).toBe(BUILDINGS[type].era > 0 ? ERA_NAMES[BUILDINGS[type].era] : undefined);
    }
    expect(buttons.find((button) => button.key === 'back')!.info).toBeNull();
  });

  it('is there for everything a building trains, researches or becomes', () => {
    for (const type of ['hold', ...BUILD_MENU] as BuildingType[]) {
      for (const era of [0, LAST_ERA]) {
        const silent = open(type, era)
          .buttons()
          .filter((button) => !button.info && !button.key.startsWith('trade-') && button.key !== 'demolish');
        expect(silent, `${type} in era ${era}`).toEqual([]);
      }
    }
  });

  it('stays the same while the item is in progress', () => {
    const { world, session, buttons } = open('smithy');
    Object.assign(world.players[0].resources, { food: 1000, wood: 1000, ore: 1000 });
    const button = () => buttons().find((entry) => entry.key === 'blades1')!;
    const before = button().info!;
    act(session, { type: 'research', tech: 'blades1' });
    expect(button()).toMatchObject({ note: 'In progress', cost: [], dim: true });
    expect(button().info).toEqual(before);
  });

  it('has no label twice', () => {
    const infos = [
      ...(Object.keys(BUILDINGS) as BuildingType[]).map((type) => buildingInfo(START, type)),
      ...(Object.keys(UNITS) as UnitType[]).map((type) => unitInfo(START, type)),
      ...(Object.keys(TECHS) as TechId[]).map((tech) => techInfo(START, tech)),
      ...(Object.keys(LEVEL_UPS) as BuildingType[]).flatMap((type) => LEVEL_UPS[type]!.map((_, at) => levelInfo(START, type, at + 1))),
      ...ERA_NAMES.slice(1).map((_, era) => eraInfo({ era, techs: [] })),
    ];
    for (const info of infos) {
      const labels = info.facts.map((fact) => fact.label);
      expect(new Set(labels).size, info.title).toBe(labels.length);
    }
  });
});

describe('what the popup says', () => {
  it('tells what a building offers', () => {
    expect(valueOf(buildingInfo(START, 'musterYard'), 'Trains')).toBe('Spearman, Archer (Hearth Era)');
    expect(valueOf(buildingInfo(START, 'smithy'), 'Upgrades')).toBe('Tempered Blades, Fletching, Hide Plating');
    expect(valueOf(buildingInfo(START, 'field'), 'Settlers at work')).toBe('1, later 3');
    expect(valueOf(buildingInfo(START, 'mine'), 'Settlers at work')).toBe('3');
  });

  it('counts the upgrades the player has', () => {
    expect(valueOf(unitInfo(START, 'warden'), 'Damage to riders')).toBe('10.5');
    expect(valueOf(unitInfo({ era: 1, techs: ['blades1'] }, 'warden'), 'Damage to riders')).toBe('14');
    expect(valueOf(unitInfo(START, 'breaker'), 'Damage to buildings')).toBe('160');
    expect(valueOf(unitInfo(START, 'breaker'), 'Damage around the hit')).toBe('20');
    expect(valueOf(unitInfo(START, 'breaker'), 'Reach')).toBe('8 tiles');
  });

  it('shows what an upgrade changes, and nothing it leaves alone', () => {
    expect(techInfo({ era: 1, techs: [] }, 'blades1').facts).toEqual([
      { label: 'Spearman damage', value: '6 → 8' },
      { label: 'Rider damage', value: '8 → 10' },
      { label: 'Next step', value: 'Folded Blades' },
      { label: 'Time', value: '30 s' },
    ]);
    expect(valueOf(techInfo({ era: 2, techs: ['blades1'] }, 'blades2'), 'Spearman damage')).toBe('8 → 10');
    expect(valueOf(techInfo(START, 'fletching1'), 'Tower reach')).toBe('6 → 6.5');
  });

  it('shows what the next level of a building brings', () => {
    expect(levelInfo({ era: 2, techs: [] }, 'field', 2)).toMatchObject({
      title: 'Field, level 3',
      facts: [
        { label: 'Settlers at work', value: '2 → 3' },
        { label: 'Health', value: '160 → 200' },
        { label: 'Time', value: '25 s' },
      ],
    });
    expect(valueOf(levelInfo(START, 'watchtower', 1), 'Damage')).toBe('7 → 10');
  });

  it('lists what an era opens', () => {
    const info = eraInfo({ era: 1, techs: [] });
    expect(info.title).toBe('Forge Era');
    expect(valueOf(info, 'Buildings')).toBe('Mine, Stable');
    expect(valueOf(info, 'Fighters')).toBe('Rider');
    expect(valueOf(info, 'Upgrades')).toContain('Field level 3');
  });
});
