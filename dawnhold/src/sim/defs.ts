/**
 * The numbers of Dawnhold: what everything costs, how strong it is and when it
 * becomes available. The rules that read these numbers are in the other files
 * of `sim/`. Nothing in `sim/` knows about React or drawing.
 */

/** The rules advance in fixed steps, this many per second. */
export const TICK_RATE = 10;

export type Resource = 'food' | 'wood' | 'ore';
export const RESOURCES: readonly Resource[] = ['food', 'wood', 'ore'];
export type Cost = Readonly<Partial<Record<Resource, number>>>;

/**
 * Saved matches hold the ids of units and buildings, so an id stays when a name on
 * screen changes: a `warden` is a Spearman to the player, a `musterYard` a Barracks,
 * a `breaker` a Cannon.
 */
export type UnitType = 'settler' | 'warden' | 'ranger' | 'rider' | 'breaker';
export type UnitClass = 'worker' | 'infantry' | 'ranged' | 'mounted' | 'siege';
export type BuildingType =
  | 'hold'
  | 'hut'
  | 'storehouse'
  | 'field'
  | 'mine'
  | 'musterYard'
  | 'watchtower'
  | 'smithy'
  | 'market'
  | 'stable'
  | 'siegeWorks';
export type TechId =
  | 'baskets'
  | 'axes'
  | 'picks'
  | 'plough'
  | 'blades1'
  | 'blades2'
  | 'fletching1'
  | 'fletching2'
  | 'plating1'
  | 'plating2';

// ---------------------------------------------------------------------------
// Eras

/** A clan starts in the first era and can advance three times at its hold. */
export const ERA_NAMES = ['Ember Era', 'Hearth Era', 'Forge Era', 'Beacon Era'] as const;
export const LAST_ERA = ERA_NAMES.length - 1;

/** The clans, by player: the person's is the first one. */
export const CLAN_NAMES = ['Dawn', 'Dusk', 'Frost', 'Flame'] as const;

/** What it takes to leave era `index`. */
export const ERA_ADVANCE: ReadonlyArray<{ cost: Cost; seconds: number }> = [
  { cost: { food: 300, wood: 150 }, seconds: 30 },
  { cost: { food: 500, ore: 250 }, seconds: 40 },
  { cost: { food: 800, ore: 500 }, seconds: 50 },
];

// ---------------------------------------------------------------------------
// Population and economy

export const START_RESOURCES: Readonly<Record<Resource, number>> = { food: 200, wood: 200, ore: 0 };
export const START_SETTLERS = 4;
/** A settler carries this much before the "baskets" upgrade. */
export const CARRY_BASE = 10;
export const CARRY_BASKETS = 15;
/** Most items one building can have waiting. */
export const QUEUE_LIMIT = 5;

/** Units of a resource one settler takes out per second of work. */
export const GATHER_PER_SECOND: Readonly<Record<Resource | 'field' | 'mine', number>> = {
  food: 1.1,
  wood: 1.0,
  ore: 1.0,
  field: 0.75,
  mine: 0.6,
};

/**
 * Trade at a market: one lot of a resource for some of another. Both clans
 * share one price per resource, and the two prices decide how much comes back,
 * less what the market keeps. Each trade lowers the price of what was given
 * and raises that of what was taken, and prices drift back to `prices`.
 */
export const TRADE = {
  /** How much a player gives in one trade. */
  lot: 100,
  /** What the resources are worth in quiet times. Only their ratios matter. */
  prices: { food: 100, wood: 100, ore: 130 } as Readonly<Record<Resource, number>>,
  /** The part of the worth that comes back. */
  share: 0.55,
  /** How far one trade moves each of the two prices. */
  move: 3,
  /** Close enough together that nobody gains by pushing the prices apart and trading back. */
  lowest: 50,
  highest: 250,
  /** Ticks in which a price drifts by 1. */
  driftTicks: 3 * TICK_RATE,
} as const;

/** How much a fresh resource tile holds. */
export const NODE_AMOUNT = { tree: 60, berries: 125, ore: 300 } as const;

// ---------------------------------------------------------------------------
// Units

export interface UnitDef {
  name: string;
  cls: UnitClass;
  cost: Cost;
  /** Room it takes up in the population. */
  pop: number;
  hp: number;
  /** Tiles per second. */
  speed: number;
  damage: number;
  /** Reach beyond its own body, in tiles. */
  range: number;
  /** Seconds between strikes. */
  cooldown: number;
  armor: number;
  /** How far it sees, in tiles. */
  sight: number;
  trainSeconds: number;
  /** First era it can be trained in. */
  era: number;
  /** Body radius in tiles. */
  radius: number;
  /** How high its figure is, in tiles. */
  tall: number;
  /** Damage multiplier against a class of unit. */
  bonus: Partial<Record<UnitClass, number>>;
  /** Damage multiplier against buildings. */
  vsBuildings: number;
  blurb: string;
}

export const UNITS: Readonly<Record<UnitType, UnitDef>> = {
  settler: {
    name: 'Settler',
    cls: 'worker',
    cost: { food: 50 },
    pop: 1,
    hp: 30,
    speed: 2.0,
    damage: 2,
    range: 0.25,
    cooldown: 1.5,
    armor: 0,
    sight: 5,
    trainSeconds: 12,
    era: 0,
    radius: 0.28,
    tall: 0.9,
    bonus: {},
    vsBuildings: 0.5,
    blurb: 'Gathers food, wood and ore. Builds and repairs.',
  },
  warden: {
    name: 'Spearman',
    cls: 'infantry',
    cost: { food: 50, wood: 20 },
    pop: 1,
    hp: 60,
    speed: 1.8,
    damage: 6,
    range: 0.25,
    cooldown: 1.2,
    armor: 1,
    sight: 5,
    trainSeconds: 14,
    era: 0,
    radius: 0.3,
    tall: 0.94,
    bonus: { mounted: 1.75 },
    vsBuildings: 0.4,
    blurb: 'Spear and shield. Strong against riders.',
  },
  ranger: {
    name: 'Archer',
    cls: 'ranged',
    cost: { wood: 40, ore: 25 },
    pop: 1,
    hp: 38,
    speed: 2.0,
    damage: 6,
    range: 4.5,
    cooldown: 1.5,
    armor: 0,
    sight: 6,
    trainSeconds: 16,
    era: 1,
    radius: 0.28,
    tall: 0.82,
    bonus: { infantry: 2 },
    vsBuildings: 0.2,
    blurb: 'Shoots from a distance. Strong against spearmen.',
  },
  rider: {
    name: 'Rider',
    cls: 'mounted',
    cost: { food: 70, ore: 40 },
    pop: 1,
    hp: 85,
    speed: 3.2,
    damage: 8,
    range: 0.3,
    cooldown: 1.3,
    armor: 1,
    sight: 6,
    trainSeconds: 18,
    era: 2,
    radius: 0.34,
    tall: 1.22,
    bonus: { ranged: 1.75, siege: 2.5, worker: 1.25 },
    vsBuildings: 0.4,
    blurb: 'Fast. Strong against archers and cannons.',
  },
  breaker: {
    name: 'Cannon',
    cls: 'siege',
    cost: { wood: 180, ore: 240 },
    pop: 4,
    hp: 100,
    speed: 1.1,
    damage: 40,
    // Further than any watchtower, and no further than it sees.
    range: 8,
    cooldown: 5.0,
    armor: 0,
    sight: 9,
    trainSeconds: 40,
    era: 3,
    radius: 0.45,
    tall: 0.9,
    bonus: {},
    vsBuildings: 4,
    blurb: 'Hits troops and buildings from far away. Slow: keep riders off it.',
  },
};

/** A cannonball also hurts the enemies this near to where it lands, in tiles, for this share of its damage. */
export const BLAST = { radius: 1.2, share: 0.5 } as const;

// ---------------------------------------------------------------------------
// Buildings

export interface BuildingDef {
  name: string;
  /** Tiles along each side. */
  size: number;
  cost: Cost;
  hp: number;
  /** Seconds one settler needs to build it. */
  buildSeconds: number;
  era: number;
  /** Population room it adds. */
  pop: number;
  sight: number;
  /** Settlers can bring resources here. */
  dropoff: boolean;
  trains: readonly UnitType[];
  techs: readonly TechId[];
  /** Settlers can place it. */
  buildable: boolean;
  /** What it is for, in two or three words, on its button in the build menu. */
  purpose: string;
  blurb: string;
}

export const BUILDINGS: Readonly<Record<BuildingType, BuildingDef>> = {
  hold: {
    name: 'Hold',
    size: 3,
    cost: {},
    hp: 1400,
    buildSeconds: 0,
    era: 0,
    pop: 6,
    sight: 8,
    dropoff: true,
    trains: ['settler'],
    techs: [],
    buildable: false,
    purpose: '',
    blurb: 'The heart of the clan. Lose it and the match is over.',
  },
  hut: {
    name: 'Hut',
    size: 2,
    cost: { wood: 40 },
    hp: 250,
    buildSeconds: 12,
    era: 0,
    pop: 5,
    sight: 3,
    dropoff: false,
    trains: [],
    techs: [],
    buildable: true,
    purpose: 'room for 5',
    blurb: 'Room for 5 more people.',
  },
  field: {
    name: 'Field',
    size: 2,
    cost: { wood: 50 },
    hp: 120,
    buildSeconds: 10,
    era: 0,
    pop: 0,
    sight: 2,
    dropoff: false,
    trains: [],
    techs: [],
    buildable: true,
    purpose: 'grows food',
    blurb: 'Food that never runs out. Upgrade it for more settlers.',
  },
  mine: {
    name: 'Mine',
    size: 2,
    cost: { wood: 150 },
    hp: 300,
    buildSeconds: 25,
    era: 2,
    pop: 0,
    sight: 2,
    dropoff: false,
    trains: [],
    techs: [],
    buildable: true,
    purpose: 'digs ore',
    blurb: 'Ore that never runs out, but slower than ore on the map.',
  },
  storehouse: {
    name: 'Storehouse',
    size: 2,
    cost: { wood: 80 },
    hp: 350,
    buildSeconds: 18,
    era: 0,
    pop: 0,
    sight: 4,
    dropoff: true,
    trains: [],
    techs: ['baskets', 'axes', 'picks', 'plough'],
    buildable: true,
    purpose: 'drop-off point',
    blurb: 'Settlers bring resources here. Put it near trees or ore.',
  },
  musterYard: {
    name: 'Barracks',
    size: 3,
    cost: { wood: 120 },
    hp: 600,
    buildSeconds: 30,
    era: 0,
    pop: 0,
    sight: 4,
    dropoff: false,
    trains: ['warden', 'ranger'],
    techs: [],
    buildable: true,
    purpose: 'trains fighters',
    blurb: 'Trains fighters: spearmen and, from the Hearth Era, archers.',
  },
  watchtower: {
    name: 'Watchtower',
    size: 1,
    cost: { wood: 70, ore: 50 },
    hp: 450,
    buildSeconds: 25,
    era: 1,
    pop: 0,
    sight: 7,
    dropoff: false,
    trains: [],
    techs: [],
    buildable: true,
    purpose: 'shoots arrows',
    blurb: 'Shoots at enemies that come near.',
  },
  smithy: {
    name: 'Smithy',
    size: 2,
    cost: { wood: 100, ore: 60 },
    hp: 500,
    buildSeconds: 28,
    era: 1,
    pop: 0,
    sight: 4,
    dropoff: false,
    trains: [],
    techs: ['blades1', 'blades2', 'fletching1', 'fletching2', 'plating1', 'plating2'],
    buildable: true,
    purpose: 'stronger army',
    blurb: 'Better weapons and armor for your fighters.',
  },
  market: {
    name: 'Market',
    size: 3,
    cost: { wood: 120 },
    hp: 500,
    buildSeconds: 28,
    era: 1,
    pop: 0,
    sight: 4,
    dropoff: false,
    trains: [],
    techs: [],
    buildable: true,
    purpose: 'swaps goods',
    blurb: 'Trade one resource for another. Each trade moves the prices, for every clan.',
  },
  stable: {
    name: 'Stable',
    size: 3,
    cost: { wood: 150, ore: 60 },
    hp: 600,
    buildSeconds: 32,
    era: 2,
    pop: 0,
    sight: 4,
    dropoff: false,
    trains: ['rider'],
    techs: [],
    buildable: true,
    purpose: 'trains riders',
    blurb: 'Trains riders.',
  },
  siegeWorks: {
    name: 'Siege Workshop',
    size: 3,
    cost: { wood: 160, ore: 120 },
    hp: 600,
    buildSeconds: 36,
    era: 3,
    pop: 0,
    sight: 4,
    dropoff: false,
    trains: ['breaker'],
    techs: [],
    buildable: true,
    purpose: 'builds cannons',
    blurb: 'Builds cannons.',
  },
};

/** The order of the build menu. */
export const BUILD_MENU: readonly BuildingType[] = [
  'hut',
  'field',
  'storehouse',
  'musterYard',
  'watchtower',
  'smithy',
  'market',
  'mine',
  'stable',
  'siegeWorks',
];

// ---------------------------------------------------------------------------
// Building levels

/**
 * Every building starts at level 1. Some can be raised at the building itself, one
 * level at a time. A field and a watchtower go on working in the meantime; a hold
 * and a barracks train nobody until it is done.
 */
export interface LevelUpDef {
  cost: Cost;
  seconds: number;
  era: number;
  /** Health of the building at this level. */
  hp: number;
  /** What it brings, in two or three words, on its button. */
  purpose: string;
  blurb: string;
}

/** What it takes to reach level 2, level 3 and so on. */
export const LEVEL_UPS: Readonly<Partial<Record<BuildingType, readonly LevelUpDef[]>>> = {
  hold: [
    { cost: { wood: 250, ore: 200 }, seconds: 40, era: 2, hp: 2000, purpose: 'shoots arrows', blurb: 'Hidden settlers shoot arrows: 1 for every 4 of them.' },
    { cost: { food: 400, wood: 300, ore: 300 }, seconds: 60, era: 3, hp: 2600, purpose: 'larger clan', blurb: 'Your clan can grow to 80 people, if you build huts.' },
  ],
  musterYard: [
    { cost: { wood: 120, ore: 80 }, seconds: 25, era: 2, hp: 800, purpose: 'trains faster', blurb: 'Trains fighters 25% faster.' },
    { cost: { food: 150, wood: 150, ore: 150 }, seconds: 35, era: 3, hp: 1000, purpose: 'tougher fighters', blurb: 'New fighters from here have 20% more health.' },
  ],
  field: [
    { cost: { wood: 60 }, seconds: 15, era: 1, hp: 160, purpose: '2 settlers', blurb: 'Room for 2 settlers, each 20% faster.' },
    { cost: { wood: 100, ore: 40 }, seconds: 25, era: 2, hp: 200, purpose: '3 settlers', blurb: 'Room for 3 settlers, each 40% faster than at level 1.' },
  ],
  watchtower: [
    { cost: { wood: 80, ore: 60 }, seconds: 25, era: 1, hp: 650, purpose: 'hits harder', blurb: 'More damage, more health and a longer reach.' },
    { cost: { wood: 140, ore: 120 }, seconds: 35, era: 2, hp: 900, purpose: 'hits harder', blurb: 'Twice the damage and health of a new tower.' },
  ],
};

/**
 * A hold at level 1, 2 and 3: the most people its clan can have, and the most
 * arrows it shoots at once. It takes `crew` settlers inside for each arrow, which
 * is like that of a watchtower of the same level.
 */
export const HOLD = { popLimit: [60, 60, 80], arrows: [0, 4, 4], crew: 4 } as const;

/** How fast a barracks trains at level 1, 2 and 3, and the health of its new fighters, both as a share of the usual. */
export const BARRACKS = { speed: [1, 1.25, 1.25], health: [1, 1, 1.2] } as const;

/** Damage and reach at level 1, 2 and 3. With both archer upgrades, a tower still reaches no further than it sees. */
export const TOWER = { damage: [7, 10, 14], range: [6, 6.5, 6.5], cooldown: 1.5 } as const;

/** How many settlers can work a field at level 1, 2 and 3, and how fast each of them is. */
export const FIELD = { settlers: [1, 2, 3], speed: [1, 1.2, 1.4] } as const;

/** How many settlers can work a mine. It has one level only. */
export const MINE = { settlers: [3] } as const;

/** The buildings that settlers work at for a resource that never runs out. */
export const WORKPLACES: Readonly<Partial<Record<BuildingType, { resource: Resource; settlers: readonly number[] }>>> = {
  field: { resource: 'food', settlers: FIELD.settlers },
  mine: { resource: 'ore', settlers: MINE.settlers },
};

/** The step from `level` to the next one, if there is one. */
export function nextLevel(type: BuildingType, level: number): LevelUpDef | undefined {
  return LEVEL_UPS[type]?.[level - 1];
}

/** Full health of a building at `level`. */
export function buildingHp(type: BuildingType, level: number): number {
  return LEVEL_UPS[type]?.[level - 2]?.hp ?? BUILDINGS[type].hp;
}

// ---------------------------------------------------------------------------
// Upgrades

export interface TechDef {
  name: string;
  cost: Cost;
  seconds: number;
  era: number;
  /** Upgrade that has to be researched first. */
  requires?: TechId;
  blurb: string;
}

export const TECHS: Readonly<Record<TechId, TechDef>> = {
  baskets: { name: 'Woven Baskets', cost: { food: 80, wood: 60 }, seconds: 20, era: 0, blurb: 'Settlers carry 15, not 10.' },
  axes: { name: 'Keen Axes', cost: { food: 120, ore: 40 }, seconds: 25, era: 1, blurb: 'Wood comes in 25% faster.' },
  picks: { name: 'Hard Picks', cost: { food: 120, wood: 80 }, seconds: 25, era: 1, blurb: 'Ore comes in 25% faster.' },
  plough: { name: 'Ox Plough', cost: { wood: 120, ore: 40 }, seconds: 25, era: 1, blurb: 'Fields give 30% more food.' },
  blades1: { name: 'Tempered Blades', cost: { food: 100, ore: 80 }, seconds: 30, era: 1, blurb: 'Spearmen and riders hit harder (+2).' },
  blades2: {
    name: 'Folded Blades',
    cost: { food: 200, ore: 180 },
    seconds: 40,
    era: 2,
    requires: 'blades1',
    blurb: 'Spearmen and riders hit harder again (+2).',
  },
  fletching1: { name: 'Fletching', cost: { wood: 100, ore: 60 }, seconds: 30, era: 1, blurb: 'Archers and towers: +1 damage, +0.5 reach.' },
  fletching2: {
    name: 'Barbed Shafts',
    cost: { wood: 200, ore: 150 },
    seconds: 40,
    era: 2,
    requires: 'fletching1',
    blurb: 'Archers and towers: +2 damage, +0.5 reach.',
  },
  plating1: { name: 'Hide Plating', cost: { food: 120, ore: 80 }, seconds: 30, era: 1, blurb: 'All fighters: +1 armor.' },
  plating2: {
    name: 'Scale Plating',
    cost: { food: 220, ore: 200 },
    seconds: 40,
    era: 2,
    requires: 'plating1',
    blurb: 'All fighters: +1 armor again.',
  },
};

// ---------------------------------------------------------------------------
// What a player's upgrades do to the numbers above

export interface Upgrades {
  techs: readonly TechId[];
}

export function unitDamage(player: Upgrades, type: UnitType): number {
  const def = UNITS[type];
  let damage = def.damage;
  if (def.cls === 'infantry' || def.cls === 'mounted') {
    if (player.techs.includes('blades1')) damage += 2;
    if (player.techs.includes('blades2')) damage += 2;
  } else if (def.cls === 'ranged') {
    if (player.techs.includes('fletching1')) damage += 1;
    if (player.techs.includes('fletching2')) damage += 2;
  }
  return damage;
}

export function unitRange(player: Upgrades, type: UnitType): number {
  const def = UNITS[type];
  if (def.cls !== 'ranged') return def.range;
  return def.range + (player.techs.includes('fletching1') ? 0.5 : 0) + (player.techs.includes('fletching2') ? 0.5 : 0);
}

export function unitArmor(player: Upgrades, type: UnitType): number {
  const def = UNITS[type];
  if (def.cls === 'worker') return def.armor;
  return def.armor + (player.techs.includes('plating1') ? 1 : 0) + (player.techs.includes('plating2') ? 1 : 0);
}

export function towerDamage(player: Upgrades, level: number): number {
  return TOWER.damage[level - 1]! + (player.techs.includes('fletching1') ? 1 : 0) + (player.techs.includes('fletching2') ? 2 : 0);
}

export function towerRange(player: Upgrades, level: number): number {
  return TOWER.range[level - 1]! + (player.techs.includes('fletching1') ? 0.5 : 0) + (player.techs.includes('fletching2') ? 0.5 : 0);
}

export function carryCapacity(player: Upgrades): number {
  return player.techs.includes('baskets') ? CARRY_BASKETS : CARRY_BASE;
}

/** Units of `resource` per second for one settler. `level` is that of the field or mine it comes from, or 0 for a resource tile. */
export function gatherRate(player: Upgrades & { gatherBonus: number }, resource: Resource, level: number): number {
  const fromField = level > 0 && resource === 'food';
  const fromMine = level > 0 && resource === 'ore';
  let rate = fromField ? GATHER_PER_SECOND.field * FIELD.speed[level - 1]! : GATHER_PER_SECOND[fromMine ? 'mine' : resource];
  if (fromField && player.techs.includes('plough')) rate *= 1.3;
  if (resource === 'wood' && player.techs.includes('axes')) rate *= 1.25;
  if (resource === 'ore' && player.techs.includes('picks')) rate *= 1.25;
  return rate * player.gatherBonus;
}

/** Which building trains a unit. */
export function trainerOf(unit: UnitType): BuildingType {
  for (const type of Object.keys(BUILDINGS) as BuildingType[]) {
    if (BUILDINGS[type].trains.includes(unit)) return type;
  }
  throw new Error(`No building trains ${unit}.`);
}

/** Seconds it takes to train a unit at a building of `level`. */
export function trainSeconds(type: UnitType, level: number): number {
  const usual = UNITS[type].trainSeconds;
  return trainerOf(type) === 'musterYard' ? usual / BARRACKS.speed[level - 1]! : usual;
}

/** Full health of a unit that was trained at a building of `level`. */
export function trainedHp(type: UnitType, level: number): number {
  const usual = UNITS[type].hp;
  return trainerOf(type) === 'musterYard' ? Math.round(usual * BARRACKS.health[level - 1]!) : usual;
}

/** Which building researches an upgrade. */
export function researcherOf(tech: TechId): BuildingType {
  for (const type of Object.keys(BUILDINGS) as BuildingType[]) {
    if (BUILDINGS[type].techs.includes(tech)) return type;
  }
  throw new Error(`No building researches ${tech}.`);
}
