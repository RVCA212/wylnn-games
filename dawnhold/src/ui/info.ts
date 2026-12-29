/**
 * What the popup says about a button that is held down. The numbers come from
 * the rules, with the upgrades the player has, so that they are always the real ones.
 */
import {
  BLAST,
  BUILDINGS,
  BUILD_MENU,
  ERA_ADVANCE,
  ERA_NAMES,
  HOLD,
  LEVEL_UPS,
  TECHS,
  UNITS,
  WORKPLACES,
  buildingHp,
  nextLevel,
  towerDamage,
  towerRange,
  trainSeconds,
  trainedHp,
  unitArmor,
  unitDamage,
  unitRange,
  type BuildingType,
  type TechId,
  type UnitClass,
  type UnitType,
  type Upgrades,
} from '../sim/defs';

export interface Fact {
  label: string;
  value: string;
}

export interface Info {
  title: string;
  /** What it does, in a sentence or two. */
  text: string;
  facts: Fact[];
}

export interface Clan extends Upgrades {
  era: number;
}

const UNIT_TYPES = Object.keys(UNITS) as UnitType[];
const TECH_IDS = Object.keys(TECHS) as TechId[];

const FOES: Record<UnitClass, string> = {
  worker: 'settlers',
  infantry: 'spearmen',
  ranged: 'archers',
  mounted: 'riders',
  siege: 'cannons',
};

const fact = (label: string, value: string | number): Fact => ({ label, value: String(value) });
/** At most one digit after the point. */
const round = (value: number): number => Math.round(value * 10) / 10;

function needs(clan: Clan, era: number): Fact[] {
  return era > clan.era ? [fact('Needs', ERA_NAMES[era] ?? '')] : [];
}

/** A number that changes; nothing when it stays the same. */
function change(label: string, before: number, after: number, measure: string = ''): Fact[] {
  return before === after ? [] : [fact(label, `${round(before)} → ${round(after)}${measure}`)];
}

export function buildingInfo(clan: Clan, type: BuildingType): Info {
  const def = BUILDINGS[type];
  const facts = needs(clan, def.era);
  if (def.trains.length > 0) {
    const names = def.trains.map((unit) => (UNITS[unit].era > def.era ? `${UNITS[unit].name} (${ERA_NAMES[UNITS[unit].era]})` : UNITS[unit].name));
    facts.push(fact('Trains', names.join(', ')));
  }
  const settlers = WORKPLACES[type]?.settlers;
  if (settlers) {
    const first = settlers[0]!;
    const last = settlers[settlers.length - 1]!;
    facts.push(fact('Settlers at work', last > first ? `${first}, later ${last}` : first));
  }
  if (type === 'watchtower') facts.push(fact('Damage', towerDamage(clan, 1)), fact('Reach', `${towerRange(clan, 1)} tiles`));
  // The second step of an upgrade is left out: it appears when the first one is done.
  const techs = def.techs.filter((tech) => !TECHS[tech].requires);
  if (techs.length > 0) facts.push(fact('Upgrades', techs.map((tech) => TECHS[tech].name).join(', ')));
  const levels = LEVEL_UPS[type];
  if (levels) facts.push(fact('Upgrades', `up to level ${levels.length + 1}`));
  facts.push(fact('Health', def.hp), fact('Time to build', `${def.buildSeconds} s with 1 settler`));
  return { title: def.name, text: def.blurb, facts };
}

/** `level` is that of the building that trains it. */
export function unitInfo(clan: Clan, type: UnitType, level: number = 1): Info {
  const def = UNITS[type];
  const damage = unitDamage(clan, type);
  const armor = unitArmor(clan, type);
  const facts = needs(clan, def.era);
  facts.push(fact('Health', trainedHp(type, level)));
  if (armor > 0) facts.push(fact('Armor', armor));
  facts.push(fact('Damage', damage));
  for (const [cls, factor] of Object.entries(def.bonus) as Array<[UnitClass, number]>) facts.push(fact(`Damage to ${FOES[cls]}`, round(damage * factor)));
  facts.push(fact('Damage to buildings', round(damage * def.vsBuildings)));
  if (def.cls === 'siege') facts.push(fact('Damage around the hit', round(damage * BLAST.share)));
  if (def.cls === 'ranged' || def.cls === 'siege') facts.push(fact('Reach', `${unitRange(clan, type)} tiles`));
  if (def.pop > 1) facts.push(fact('Takes up', `room for ${def.pop} people`));
  facts.push(fact('Time to train', `${round(trainSeconds(type, level))} s`));
  return { title: def.name, text: def.blurb, facts };
}

export function techInfo(clan: Clan, tech: TechId): Info {
  const def = TECHS[tech];
  const after: Upgrades = { techs: [...clan.techs, tech] };
  const facts = needs(clan, def.era);
  for (const unit of UNIT_TYPES) {
    const { name } = UNITS[unit];
    facts.push(
      ...change(`${name} damage`, unitDamage(clan, unit), unitDamage(after, unit)),
      ...change(`${name} reach`, unitRange(clan, unit), unitRange(after, unit)),
      ...change(`${name} armor`, unitArmor(clan, unit), unitArmor(after, unit)),
    );
  }
  facts.push(...change('Tower damage', towerDamage(clan, 1), towerDamage(after, 1)), ...change('Tower reach', towerRange(clan, 1), towerRange(after, 1)));
  const next = TECH_IDS.find((other) => TECHS[other].requires === tech);
  if (next) facts.push(fact('Next step', TECHS[next].name));
  facts.push(fact('Time', `${def.seconds} s`));
  return { title: def.name, text: def.blurb, facts };
}

/** The step from `level` to the next one, which has to exist. */
export function levelInfo(clan: Clan, type: BuildingType, level: number): Info {
  const def = nextLevel(type, level)!;
  const facts = needs(clan, def.era);
  const settlers = WORKPLACES[type]?.settlers;
  if (settlers) facts.push(...change('Settlers at work', settlers[level - 1]!, settlers[level]!));
  if (type === 'watchtower') {
    facts.push(...change('Damage', towerDamage(clan, level), towerDamage(clan, level + 1)), ...change('Reach', towerRange(clan, level), towerRange(clan, level + 1)));
  }
  if (type === 'hold') {
    facts.push(...change('Most people', HOLD.popLimit[level - 1]!, HOLD.popLimit[level]!), ...change('Most arrows at once', HOLD.arrows[level - 1]!, HOLD.arrows[level]!));
    // Before it shoots, its arrows have no damage to compare with.
    if (HOLD.arrows[level - 1] === 0) facts.push(fact('Damage of an arrow', towerDamage(clan, level + 1)));
    else facts.push(...change('Damage of an arrow', towerDamage(clan, level), towerDamage(clan, level + 1)));
  }
  if (type === 'musterYard') {
    for (const unit of BUILDINGS[type].trains) {
      facts.push(
        ...change(`${UNITS[unit].name} health`, trainedHp(unit, level), trainedHp(unit, level + 1)),
        ...change(`${UNITS[unit].name} training`, trainSeconds(unit, level), trainSeconds(unit, level + 1), ' s'),
      );
    }
  }
  facts.push(...change('Health', buildingHp(type, level), buildingHp(type, level + 1)), fact('Time', `${def.seconds} s`));
  return { title: `${BUILDINGS[type].name}, level ${level + 1}`, text: def.blurb, facts };
}

/** The era after the clan's own, which has to exist. */
export function eraInfo(clan: Clan): Info {
  const era = clan.era + 1;
  const buildings = BUILD_MENU.filter((type) => BUILDINGS[type].era === era).map((type) => BUILDINGS[type].name);
  const units = UNIT_TYPES.filter((type) => UNITS[type].era === era).map((type) => UNITS[type].name);
  const upgrades = TECH_IDS.filter((tech) => TECHS[tech].era === era).map((tech) => TECHS[tech].name);
  for (const type of ['hold', ...BUILD_MENU] as const) {
    LEVEL_UPS[type]?.forEach((step, at) => {
      if (step.era === era) upgrades.push(`${BUILDINGS[type].name} level ${at + 2}`);
    });
  }
  const facts: Fact[] = [];
  if (buildings.length > 0) facts.push(fact('Buildings', buildings.join(', ')));
  if (units.length > 0) facts.push(fact('Fighters', units.join(', ')));
  if (upgrades.length > 0) facts.push(fact('Upgrades', upgrades.join(', ')));
  facts.push(fact('Time', `${ERA_ADVANCE[clan.era]!.seconds} s`));
  return { title: ERA_NAMES[era]!, text: 'The next step for your clan. It makes these available:', facts };
}

export const RALLY_INFO: Info = {
  title: 'Rally',
  text: 'Press this, then tap the map. Everyone trained here from then on goes to that place.',
  facts: [],
};

export const SHELTER_INFO: Info = {
  title: 'Hide settlers',
  text: 'All your settlers stop work and go into the hold. Enemies cannot hurt them there, but they gather nothing. From level 2 on, the hold shoots arrows while they are inside.',
  facts: [],
};

export const RELEASE_INFO: Info = {
  title: 'Back to work',
  text: 'The settlers come out of the hold and go back to what they did before.',
  facts: [],
};

export const ATTACK_MOVE_INFO: Info = {
  title: 'Attack move',
  text: 'Press this, then tap the map. Your fighters go there, attack the enemies they meet, and then search the land around it for more.',
  facts: [],
};
