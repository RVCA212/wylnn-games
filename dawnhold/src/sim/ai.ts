/**
 * The computer opponent. It plays by the rules of everybody else: it sees the
 * same world, has the same costs and gives its orders through `issue`. What
 * makes a level easier or harder is how often it thinks, how large it lets its
 * economy grow and how early and how hard it attacks.
 */
import { canPlace, isQueued, issue } from './commands';
import {
  BUILDINGS,
  ERA_ADVANCE,
  LAST_ERA,
  RESOURCES,
  TECHS,
  TICK_RATE,
  TRADE,
  UNITS,
  nextLevel,
  type BuildingType,
  type Cost,
  type Resource,
  type TechId,
  type UnitType,
} from './defs';
import type { Point } from './map';
import { nextRandom } from './rng';
import {
  buildingCenter,
  canAfford,
  fieldRoom,
  fieldWorkers,
  isComplete,
  nearestResourceTile,
  popLimit,
  queuedPopulation,
  standing,
  type Building,
  type PlayerId,
  type Unit,
  type World,
} from './world';

export type AiLevel = 'easy' | 'normal' | 'hard';

interface LevelDef {
  /** Ticks between decisions. */
  interval: number;
  /** How many settlers it wants. */
  settlers: number;
  gatherBonus: number;
  /** No attack before this tick. */
  firstAttack: number;
  /** Fighters the first attack waits for, and how many more each later one needs. */
  attackAt: number;
  attackGrowth: number;
  /** It stops training fighters at this many. */
  army: number;
  /** Whether it researches upgrades, raises buildings to the next level, builds towers and trades. */
  upgrades: boolean;
  /** Last era it advances to. */
  lastEra: number;
  /** Most muster yards it builds. */
  yards: number;
}

const LEVELS: Readonly<Record<AiLevel, LevelDef>> = {
  easy: {
    interval: 30,
    settlers: 10,
    gatherBonus: 0.8,
    firstAttack: 6 * 60 * TICK_RATE,
    attackAt: 5,
    attackGrowth: 2,
    army: 12,
    upgrades: false,
    lastEra: 2,
    yards: 1,
  },
  normal: {
    interval: 15,
    settlers: 16,
    gatherBonus: 1,
    firstAttack: 4.5 * 60 * TICK_RATE,
    attackAt: 7,
    attackGrowth: 3,
    army: 24,
    upgrades: true,
    lastEra: LAST_ERA,
    yards: 2,
  },
  hard: {
    interval: 10,
    settlers: 22,
    gatherBonus: 1.15,
    firstAttack: 3.5 * 60 * TICK_RATE,
    attackAt: 8,
    attackGrowth: 4,
    army: 36,
    upgrades: true,
    lastEra: LAST_ERA,
    yards: 3,
  },
};

export interface AiState {
  level: AiLevel;
  gatherBonus: number;
  /** Tick of its next decision. */
  nextThink: number;
  /** True while its army is out to attack. */
  attacking: boolean;
  /** Fighters it wants before the next attack. */
  attackAt: number;
  /** The clan its army is out to attack. Missing before the first attack, and in matches saved when there was only one rival. */
  foe?: PlayerId;
}

export function createAi(level: AiLevel): AiState {
  const def = LEVELS[level];
  return { level, gatherBonus: def.gatherBonus, nextThink: def.interval, attacking: false, attackAt: def.attackAt };
}

/** Share of the settlers on food, wood and ore in each era. */
const SPLIT: ReadonlyArray<Readonly<Record<Resource, number>>> = [
  { food: 0.55, wood: 0.45, ore: 0 },
  { food: 0.45, wood: 0.3, ore: 0.25 },
  { food: 0.4, wood: 0.25, ore: 0.35 },
  { food: 0.4, wood: 0.25, ore: 0.35 },
];

/** How many cannons it wants in its army. */
const CANNONS = 3;

/** Settlers it wants before it leaves each era. */
const SETTLERS_FOR_ERA = [8, 12, 14];

const SMITHY_ORDER: readonly TechId[] = ['blades1', 'plating1', 'fletching1', 'blades2', 'plating2', 'fletching2'];
const STOREHOUSE_ORDER: readonly TechId[] = ['baskets', 'axes', 'picks', 'plough'];

/** One round of decisions for the computer opponent that plays `id`. */
export function think(world: World, id: PlayerId, ai: AiState): void {
  const level = LEVELS[ai.level];
  ai.nextThink = world.tick + level.interval;

  const me = world.players[id];
  const mine = world.buildings.filter((building) => building.owner === id);
  const hold = mine.find((building) => building.type === 'hold');
  if (!hold) return;
  const home = buildingCenter(hold);
  const count = (type: BuildingType) => mine.filter((building) => building.type === type).length;
  const ready = (type: BuildingType) => mine.filter((building) => building.type === type && isComplete(building));

  const settlers: Unit[] = [];
  const fighters: Unit[] = [];
  for (const unit of world.units) {
    if (unit.owner !== id || unit.hp <= 0) continue;
    if (unit.type === 'settler') settlers.push(unit);
    else fighters.push(unit);
  }

  // --- What it is saving for ----------------------------------------------------
  // The next era comes first. Whatever else it buys must leave the price of the
  // era untouched, in the resources that the era is paid in.
  const advancing = isQueued(world, id, (item) => item.kind === 'era');
  const next = ERA_ADVANCE[me.era];
  const wantsEra = me.era < level.lastEra && next !== undefined && !advancing && settlers.length >= SETTLERS_FOR_ERA[me.era]! && count('musterYard') > 0;
  // After the last era it saves for cannons in the same way, once it has an army to guard them.
  const works = ready('siegeWorks').find((building) => building.queue.length === 0);
  const wantsCannon = works !== undefined && fighters.length >= level.attackAt && fighters.filter((unit) => unit.type === 'breaker').length < CANNONS;
  const reserve: Cost = wantsEra && next ? next.cost : wantsCannon ? UNITS.breaker.cost : {};
  const spare = (cost: Cost) => RESOURCES.every((kind) => me.resources[kind] - (cost[kind] ?? 0) >= ((cost[kind] ?? 0) > 0 ? (reserve[kind] ?? 0) : 0));

  /** Places a building and sends a settler: `builder`, or the nearest one that is not already building. */
  const raise = (type: BuildingType, near: Point, from: number, to: number, builder: Unit | null = null, urgent: boolean = false): boolean => {
    const def = BUILDINGS[type];
    if (def.era > me.era || !(urgent ? canAfford(me, def.cost) : spare(def.cost))) return false;
    const site = findSite(world, type, near.x, near.y, from, to);
    if (!site) return false;
    let nearest = Infinity;
    for (const settler of builder ? [] : settlers) {
      if (settler.order.kind === 'build') continue;
      const distance = Math.hypot(settler.x - site.x, settler.y - site.y);
      if (distance < nearest) {
        builder = settler;
        nearest = distance;
      }
    }
    if (!builder) return false;
    return issue(world, id, { type: 'place', unitIds: [builder.id], building: type, tx: site.x, ty: site.y }).ok;
  };
  const underWay = (type: BuildingType) => mine.some((building) => building.type === type && !isComplete(building));

  // --- Somewhere to live -----------------------------------------------------
  const expected = me.pop + queuedPopulation(world, id);
  if (me.popCap < popLimit(world, id) && expected >= me.popCap - 2 && !underWay('hut')) raise('hut', home, 3, 9, null, true);

  // --- Settlers ---------------------------------------------------------------
  const settlersComing = hold.queue.filter((item) => item.kind === 'unit').length;
  if (isComplete(hold) && settlers.length + settlersComing < level.settlers && settlersComing < 2) {
    issue(world, id, { type: 'train', buildingId: hold.id, unit: 'settler' });
  }

  // --- Who gathers what ---------------------------------------------------------
  // Each era has its own split, and a resource that is short gets more hands
  // than one that is piling up.
  const split = SPLIT[Math.min(LAST_ERA, advancing ? me.era + 1 : me.era)]!;
  const weight = (kind: Resource) => {
    const stock = me.resources[kind];
    return split[kind] * (stock < 150 ? 1.6 : stock > 1200 ? 0.35 : stock > 600 ? 0.7 : 1);
  };
  const totalWeight = weight('food') + weight('wood') + weight('ore');
  const working: Record<Resource, number> = { food: 0, wood: 0, ore: 0 };
  for (const settler of settlers) {
    if (settler.order.kind === 'gather') working[settler.order.resource] += 1;
  }
  const shortfall = (kind: Resource) => (weight(kind) / totalWeight) * settlers.length - working[kind];
  const byNeed = () => [...RESOURCES].sort((a, b) => shortfall(b) - shortfall(a));

  for (const settler of settlers) {
    if (settler.order.kind !== 'idle') continue;
    for (const resource of byNeed()) {
      if (employ(world, id, settler, resource, home, raise)) {
        working[resource] += 1;
        break;
      }
    }
  }
  // One settler per round changes from the resource with too many hands to the one with too few.
  const [most] = byNeed();
  const least = byNeed().at(-1)!;
  if (most && shortfall(most) >= 1 && shortfall(least) <= -1) {
    const mover =
      settlers.find((settler) => settler.order.kind === 'gather' && settler.order.resource === least && settler.order.fieldId === 0 && settler.carried === 0) ??
      settlers.find((settler) => settler.order.kind === 'gather' && settler.order.resource === least && settler.order.fieldId === 0);
    if (mover && employ(world, id, mover, most, home, raise)) {
      working[least] -= 1;
      working[most] += 1;
    }
  }

  // --- A storehouse where the walk to the hold has become long ----------------
  if (settlers.length >= 8 && !underWay('storehouse')) {
    for (const resource of ['wood', 'ore'] as const) {
      if (working[resource] < 3) continue;
      const tile = nearestResourceTile(world, resource, home.x, home.y, 30);
      if (tile === -1) continue;
      const source = { x: (tile % world.size) + 0.5, y: Math.floor(tile / world.size) + 0.5 };
      const covered = mine.some((building) => {
        if (!BUILDINGS[building.type].dropoff) return false;
        const center = buildingCenter(building);
        return Math.hypot(center.x - source.x, center.y - source.y) < 7;
      });
      if (!covered && raise('storehouse', source, 1, 5)) break;
    }
  }

  // --- The next era -----------------------------------------------------------
  if (wantsEra && next && canAfford(me, next.cost)) issue(world, id, { type: 'advance', buildingId: hold.id });

  // --- Trade ------------------------------------------------------------------
  // It turns what piles up into what it runs out of, one lot per round.
  const market = ready('market')[0];
  if (market) {
    const byStock = [...RESOURCES].sort((a, b) => me.resources[a] - me.resources[b]);
    const scarce = byStock[0]!;
    const plenty = byStock.at(-1)!;
    if (me.resources[scarce] < 150 && me.resources[plenty] - TRADE.lot >= (reserve[plenty] ?? 0) + 200) {
      issue(world, id, { type: 'trade', buildingId: market.id, give: plenty, get: scarce });
    }
  }

  // --- Buildings for the army ---------------------------------------------------
  const yards = ready('musterYard');
  const yardsBusy = yards.length > 0 && yards.every((yard) => yard.queue.length >= 2);
  if (count('musterYard') === 0) {
    if (settlers.length >= 7) raise('musterYard', home, 4, 11, null, true);
  } else if (me.era >= 1 && level.upgrades && count('smithy') === 0) raise('smithy', home, 4, 11);
  else if (me.era >= 2 && count('stable') === 0) raise('stable', home, 4, 12);
  else if (me.era >= 3 && count('siegeWorks') === 0) raise('siegeWorks', home, 4, 12);
  else if (me.era >= 1 && level.upgrades && count('watchtower') < me.era) raise('watchtower', home, 3, 6);
  else if (me.era >= 1 && level.upgrades && count('market') === 0) raise('market', home, 4, 12);
  else if (yardsBusy && count('musterYard') < level.yards && !underWay('musterYard')) raise('musterYard', home, 4, 12);

  // --- Fighters ----------------------------------------------------------------
  if (fighters.length < level.army) {
    const have = (type: UnitType) => fighters.filter((unit) => unit.type === type).length;
    const train = (building: Building, unit: UnitType) => {
      if (building.queue.length < 2 && UNITS[unit].era <= me.era && spare(UNITS[unit].cost)) {
        issue(world, id, { type: 'train', buildingId: building.id, unit });
      }
    };
    for (const yard of yards) {
      // Rangers when they can be paid for, wardens otherwise: an army is better than none.
      const ranger = me.era >= 1 && have('ranger') < have('warden') && spare(UNITS.ranger.cost);
      train(yard, ranger ? 'ranger' : 'warden');
    }
    for (const stable of ready('stable')) {
      if (have('rider') * 2 < have('warden') + have('ranger') + 2) train(stable, 'rider');
    }
    if (wantsCannon) issue(world, id, { type: 'train', buildingId: works.id, unit: 'breaker' });
  }

  // --- Upgrades ----------------------------------------------------------------
  if (level.upgrades) {
    const research = (building: Building | undefined, order: readonly TechId[]) => {
      if (!building || building.queue.length > 0) return;
      for (const tech of order) {
        const def = TECHS[tech];
        if (me.techs.includes(tech) || def.era > me.era || (def.requires && !me.techs.includes(def.requires))) continue;
        if (isQueued(world, id, (item) => item.kind === 'tech' && item.tech === tech)) continue;
        if (spare(def.cost)) issue(world, id, { type: 'research', buildingId: building.id, tech });
        return;
      }
    };
    research(ready('smithy')[0], SMITHY_ORDER);
    research(ready('storehouse')[0], STOREHOUSE_ORDER);

    // One building at a time goes to its next level, once the village has all it needs: the market is the last of it.
    if (count('market') > 0 && !mine.some((building) => building.queue.some((item) => item.kind === 'level'))) {
      // The hold and the barracks come after the others, because they train nobody in the meantime, and the hold only once there is no era left to wait for.
      const last = me.era >= level.lastEra ? [...yards, hold] : yards;
      for (const building of [...mine.filter((other) => other.type !== 'hold' && other.type !== 'musterYard'), ...last]) {
        const next = nextLevel(building.type, building.level);
        if (next && spare(next.cost) && issue(world, id, { type: 'upgrade', buildingId: building.id }).ok) break;
      }
    }
  }

  command(world, id, ai, level, fighters, home);
}

/** Finds work that brings in `resource` for an idle settler. */
function employ(
  world: World,
  id: PlayerId,
  settler: Unit,
  resource: Resource,
  home: Point,
  raise: (type: BuildingType, near: Point, from: number, to: number, builder: Unit | null, urgent: boolean) => boolean,
): boolean {
  /** Sends the settler to a field or mine with room, or to build another one. */
  const workAt = (type: 'field' | 'mine'): boolean => {
    for (const building of world.buildings) {
      if (building.owner !== id || building.type !== type) continue;
      if (fieldWorkers(world, building).length < fieldRoom(building)) return issue(world, id, { type: 'farm', unitIds: [settler.id], fieldId: building.id }).ok;
    }
    return raise(type, home, 2, 9, settler, true);
  };
  if (resource === 'food') {
    const berries = nearestResourceTile(world, 'food', home.x, home.y, 14);
    if (berries !== -1) return issue(world, id, { type: 'gather', unitIds: [settler.id], tile: berries }).ok;
    // No berries left near home: fields.
    return workAt('field');
  }
  const tile = nearestResourceTile(world, resource, home.x, home.y, 32);
  // No ore left within reach: mines, once the era allows them.
  if (tile === -1) return resource === 'ore' && workAt('mine');
  return issue(world, id, { type: 'gather', unitIds: [settler.id], tile }).ok;
}

/** Where the army goes: to the defense of the base, to the attack, or back home. */
function command(world: World, id: PlayerId, ai: AiState, level: LevelDef, fighters: Unit[], home: Point): void {
  const me = world.players[id];
  const rivals = standing(world).filter((other) => other !== id);
  const middle = world.size / 2;
  const towardMiddle = Math.hypot(middle - home.x, middle - home.y) || 1;
  // The army waits a few tiles in front of the hold, on the side of the middle of the map.
  const post = { x: home.x + ((middle - home.x) / towardMiddle) * 6, y: home.y + ((middle - home.y) / towardMiddle) * 6 };
  const free = (unit: Unit) => unit.targetId === 0 && unit.order.kind === 'idle';
  const send = (units: Unit[], x: number, y: number) => {
    if (units.length > 0) issue(world, id, { type: 'move', unitIds: units.map((unit) => unit.id), x, y, attack: true });
  };

  // Somebody is hitting the base: everyone who is near and free goes there.
  const underAttack = world.tick - me.lastAttackedTick < 5 * TICK_RATE;
  const attackNearHome = Math.hypot(me.lastAttackedX - home.x, me.lastAttackedY - home.y) < 18;
  if (underAttack && attackNearHome) {
    send(
      fighters.filter((unit) => free(unit) && Math.hypot(unit.x - home.x, unit.y - home.y) < 24),
      me.lastAttackedX,
      me.lastAttackedY,
    );
    return;
  }

  if (ai.attacking) {
    if (fighters.length < Math.max(2, Math.floor(ai.attackAt / 3))) {
      // The attack is spent. Fall back and come again with more.
      ai.attacking = false;
      ai.attackAt = Math.min(level.army, ai.attackAt + level.attackGrowth);
      if (fighters.length > 0) issue(world, id, { type: 'move', unitIds: fighters.map((unit) => unit.id), x: post.x, y: post.y, attack: false });
      return;
    }
    // Fighters that have run out of things to do go for the nearest enemy building.
    const idle = fighters.filter(free);
    if (idle.length === 0) return;
    const lead = idle[0]!;
    const foe = ai.foe ?? rivals[0];
    let target: Point | null = null;
    let nearest = Infinity;
    for (const building of world.buildings) {
      if (building.owner !== foe) continue;
      const center = buildingCenter(building);
      const distance = Math.hypot(center.x - lead.x, center.y - lead.y);
      if (distance < nearest) {
        target = center;
        nearest = distance;
      }
    }
    if (target) send(idle, target.x, target.y);
    // Another clan was faster and the foe is gone: pick the next one.
    else ai.attacking = false;
    return;
  }

  if (fighters.length >= ai.attackAt && world.tick >= level.firstAttack) {
    // Any rival can be next, so that the computer opponents do not all turn on the same clan.
    const foe = rivals.length > 1 ? rivals[Math.floor(nextRandom(world) * rivals.length)]! : rivals[0];
    if (foe === undefined) return;
    ai.attacking = true;
    ai.foe = foe;
    const target = world.bases[foe];
    send(fighters, target.x + 0.5, target.y + 0.5);
    return;
  }
  // New fighters gather at the post.
  send(
    fighters.filter((unit) => free(unit) && Math.hypot(unit.x - post.x, unit.y - post.y) > 5),
    post.x,
    post.y,
  );
}

/**
 * A place for a building of this type between `from` and `to` tiles from
 * (x, y): the nearest one where the building and a strip of one tile around
 * it are open, so that buildings never close a way.
 */
export function findSite(world: World, type: BuildingType, x: number, y: number, from: number, to: number): Point | null {
  const size = BUILDINGS[type].size;
  const cx = Math.floor(x - size / 2);
  const cy = Math.floor(y - size / 2);
  for (let ring = from; ring <= to; ring += 1) {
    let best: Point | null = null;
    let nearest = Infinity;
    for (let dy = -ring; dy <= ring; dy += 1) {
      for (let dx = -ring; dx <= ring; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const tx = cx + dx;
        const ty = cy + dy;
        if (!canPlace(world, type, tx, ty) || !hasMargin(world, tx, ty, size)) continue;
        const distance = Math.hypot(tx + size / 2 - x, ty + size / 2 - y);
        if (distance < nearest) {
          best = { x: tx, y: ty };
          nearest = distance;
        }
      }
    }
    if (best) return best;
  }
  return null;
}

function hasMargin(world: World, tx: number, ty: number, size: number): boolean {
  for (let y = ty - 1; y <= ty + size; y += 1) {
    for (let x = tx - 1; x <= tx + size; x += 1) {
      if (x < 0 || y < 0 || x >= world.size || y >= world.size) return false;
      if (world.occupant[y * world.size + x] !== 0) return false;
    }
  }
  return true;
}
