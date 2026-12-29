/**
 * What a player can tell the clan to do. The person on the phone and the
 * computer opponent both go through `issue`, so both play by the same rules.
 */
import {
  BUILDINGS,
  ERA_ADVANCE,
  LAST_ERA,
  QUEUE_LIMIT,
  TECHS,
  TRADE,
  UNITS,
  WORKPLACES,
  nextLevel,
  type BuildingType,
  type Cost,
  type Resource,
  type TechId,
  type UnitType,
} from './defs';
import { GRASS, type Point } from './map';
import { lineClear } from './path';
import {
  addBuilding,
  buildingCenter,
  canAfford,
  fieldRoom,
  fieldWorkers,
  inMap,
  isComplete,
  maxHp,
  nearestOpenTile,
  nearestResourceTile,
  pay,
  refund,
  removeBuilding,
  resourceOfTerrain,
  tradeReturn,
  tileAt,
  isExposed,
  type Building,
  type Order,
  type PlayerId,
  type QueueItem,
  type Unit,
  type World,
} from './world';

export type Command =
  /** Walk to a point. With `attack`, fighters fight on the way; with `hunt` as well, they then search the land around it for more. */
  | { type: 'move'; unitIds: number[]; x: number; y: number; attack: boolean; hunt?: boolean }
  /** Fight one enemy. With `hunt`, fighters then search the land around it for more. */
  | { type: 'attack'; unitIds: number[]; targetId: number; hunt?: boolean }
  | { type: 'gather'; unitIds: number[]; tile: number }
  /** Work at a field or a mine. */
  | { type: 'farm'; unitIds: number[]; fieldId: number }
  /** Bring what they carry to this drop-off. */
  | { type: 'deliver'; unitIds: number[]; buildingId: number }
  /** Help to build, or repair, a building that is already placed. */
  | { type: 'build'; unitIds: number[]; buildingId: number }
  /** Place a new building and send these settlers to build it. */
  | { type: 'place'; unitIds: number[]; building: BuildingType; tx: number; ty: number }
  | { type: 'stop'; unitIds: number[] }
  /** Bring all settlers into the hold, where nobody can hurt them. */
  | { type: 'shelter'; buildingId: number }
  /** Let the settlers out of the hold, back to what they did before. */
  | { type: 'release'; buildingId: number }
  | { type: 'train'; buildingId: number; unit: UnitType }
  | { type: 'research'; buildingId: number; tech: TechId }
  | { type: 'advance'; buildingId: number }
  /** Raise a building to its next level, if it has one (see LEVEL_UPS). */
  | { type: 'upgrade'; buildingId: number }
  /** Give one lot of a resource for some of another at a market. */
  | { type: 'trade'; buildingId: number; give: Resource; get: Resource }
  /** Take an item out of a building's queue and get its cost back. */
  | { type: 'cancel'; buildingId: number; index: number }
  | { type: 'rally'; buildingId: number; x: number; y: number }
  | { type: 'demolish'; buildingId: number };

/** Why a command was refused. */
export type Refusal = 'resources' | 'era' | 'blocked' | 'queue' | 'requires' | 'invalid';
export type CommandResult = { ok: true; id: number } | { ok: false; why: Refusal };

const OK: CommandResult = { ok: true, id: 0 };
const refuse = (why: Refusal): CommandResult => ({ ok: false, why });

/** Gives a unit a new order and forgets what it was doing. */
export function setOrder(unit: Unit, order: Order): void {
  unit.order = order;
  unit.targetId = 0;
  unit.path = null;
  unit.pathGoal = -1;
  unit.work = 0;
  unit.dropId = 0;
  unit.stuck = 0;
  if (order.kind === 'idle') {
    unit.homeX = unit.x;
    unit.homeY = unit.y;
    unit.action = 'stand';
  }
}

function ownUnits(world: World, owner: PlayerId, ids: readonly number[]): Unit[] {
  const units: Unit[] = [];
  for (const id of ids) {
    const unit = world.unitsById.get(id);
    if (unit && unit.owner === owner && unit.hp > 0) units.push(unit);
  }
  return units;
}

function ownBuilding(world: World, owner: PlayerId, id: number): Building | null {
  const building = world.buildingsById.get(id);
  return building && building.owner === owner && building.hp > 0 ? building : null;
}

/**
 * Places for `count` units to stand around (x, y), nearest first, so that a
 * group sent to one point does not end up in a single heap.
 */
export function formationSlots(world: World, x: number, y: number, count: number): Point[] {
  const slots: Point[] = [];
  const spacing = 0.72;
  for (let ring = 0; slots.length < count && ring < 14; ring += 1) {
    for (let dy = -ring; dy <= ring && slots.length < count; dy += 1) {
      for (let dx = -ring; dx <= ring && slots.length < count; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const sx = x + dx * spacing;
        const sy = y + dy * spacing;
        if (!inMap(world, Math.floor(sx), Math.floor(sy)) || world.blocked[tileAt(world, sx, sy)]) continue;
        // Only spots that are in the same open area as the middle.
        if (ring > 0 && !lineClear(world.size, world.blocked, x, y, sx, sy)) continue;
        slots.push({ x: sx, y: sy });
      }
    }
  }
  while (slots.length < count) slots.push({ x, y });
  return slots;
}

/** The point a unit can really walk to when asked to go to (x, y). */
function walkablePoint(world: World, x: number, y: number): Point {
  const cx = Math.min(world.size - 0.01, Math.max(0, x));
  const cy = Math.min(world.size - 0.01, Math.max(0, y));
  if (!world.blocked[tileAt(world, cx, cy)]) return { x: cx, y: cy };
  const tile = nearestOpenTile(world, cx, cy, 12);
  if (tile === -1) return { x: cx, y: cy };
  return { x: (tile % world.size) + 0.5, y: Math.floor(tile / world.size) + 0.5 };
}

/** The orders that take a group to (x, y), one for each unit. */
function marchOrders(world: World, units: Unit[], x: number, y: number, attack: boolean, hunt: boolean): Order[] {
  const point = walkablePoint(world, x, y);
  const slots = formationSlots(world, point.x, point.y, units.length);
  return units.map((unit, at) => {
    const slot = slots[at]!;
    const fights = attack && UNITS[unit.type].cls !== 'worker';
    const order: Order = { kind: 'move', x: slot.x, y: slot.y, attack: fights, flag: { x, y } };
    return fights && hunt ? { ...order, hunt } : order;
  });
}

function sendTo(world: World, units: Unit[], x: number, y: number, attack: boolean, hunt: boolean = false): void {
  const orders = marchOrders(world, units, x, y, attack, hunt);
  units.forEach((unit, at) => setOrder(unit, orders[at]!));
}

/** What a settler that is called into the hold goes back to later: its work, or nothing. */
function workToResume(order: Order): Order {
  if (order.kind === 'build') return order;
  // Without a source it was only bringing in a load, and it takes that along.
  if (order.kind === 'gather' && (order.tile !== -1 || order.fieldId !== 0)) return { ...order, phase: 'go' };
  return { kind: 'idle' };
}

/** True when every tile under a new building of this type at (tx, ty) is open land without a building. */
export function canPlace(world: World, type: BuildingType, tx: number, ty: number): boolean {
  const size = BUILDINGS[type].size;
  for (let y = ty; y < ty + size; y += 1) {
    for (let x = tx; x < tx + size; x += 1) {
      if (!inMap(world, x, y)) return false;
      const tile = y * world.size + x;
      if (world.terrain[tile] !== GRASS || world.occupant[tile] !== 0) return false;
    }
  }
  return true;
}

/** Moves units that stand where a building was just placed to the nearest open tile. */
function clearFootprint(world: World, building: Building): void {
  const size = BUILDINGS[building.type].size;
  for (const unit of world.units) {
    if (unit.x < building.tx || unit.y < building.ty || unit.x >= building.tx + size || unit.y >= building.ty + size) continue;
    const tile = nearestOpenTile(world, unit.x, unit.y, size + 2);
    if (tile === -1) continue;
    unit.x = (tile % world.size) + 0.5;
    unit.y = Math.floor(tile / world.size) + 0.5;
    unit.px = unit.x;
    unit.py = unit.y;
    unit.path = null;
  }
}

function costOf(building: Building, item: QueueItem, era: number): Cost {
  if (item.kind === 'unit') return UNITS[item.unit].cost;
  if (item.kind === 'tech') return TECHS[item.tech].cost;
  if (item.kind === 'level') return nextLevel(building.type, building.level)?.cost ?? {};
  return ERA_ADVANCE[era]?.cost ?? {};
}

/** True when the upgrade is being researched in one of the player's buildings. */
export function isQueued(world: World, owner: PlayerId, match: (item: QueueItem) => boolean): boolean {
  for (const building of world.buildings) {
    if (building.owner === owner && building.queue.some(match)) return true;
  }
  return false;
}

/** Carries out `command` for `owner`, or says why not. Nothing changes when a command is refused. */
export function issue(world: World, owner: PlayerId, command: Command): CommandResult {
  if (world.winner !== -1) return refuse('invalid');
  const player = world.players[owner];

  switch (command.type) {
    case 'move': {
      const units = ownUnits(world, owner, command.unitIds);
      if (units.length === 0) return refuse('invalid');
      sendTo(world, units, command.x, command.y, command.attack, command.hunt);
      return OK;
    }

    case 'stop': {
      for (const unit of ownUnits(world, owner, command.unitIds)) setOrder(unit, { kind: 'idle' });
      return OK;
    }

    case 'shelter': {
      const hold = ownBuilding(world, owner, command.buildingId);
      if (!hold || hold.type !== 'hold') return refuse('invalid');
      const settlers = world.units.filter((unit) => unit.owner === owner && unit.type === 'settler' && unit.hp > 0 && unit.order.kind !== 'shelter');
      if (settlers.length === 0) return refuse('invalid');
      for (const unit of settlers) setOrder(unit, { kind: 'shelter', buildingId: hold.id, resume: workToResume(unit.order) });
      return OK;
    }

    case 'release': {
      const hold = ownBuilding(world, owner, command.buildingId);
      if (!hold) return refuse('invalid');
      const inside = hold.sheltered;
      const coming = world.units.filter((unit) => unit.owner === owner && unit.hp > 0 && unit.order.kind === 'shelter');
      if (inside.length + coming.length === 0) return refuse('invalid');
      if (inside.length > 0) {
        const center = buildingCenter(hold);
        const door = nearestOpenTile(world, center.x, center.y, 12);
        if (door === -1) return refuse('blocked');
        const slots = formationSlots(world, (door % world.size) + 0.5, Math.floor(door / world.size) + 0.5, inside.length);
        inside.forEach((unit, at) => {
          unit.x = unit.px = slots[at]!.x;
          unit.y = unit.py = slots[at]!.y;
          world.units.push(unit);
          world.unitsById.set(unit.id, unit);
        });
        hold.sheltered = [];
      }
      for (const unit of [...inside, ...coming]) {
        if (unit.order.kind === 'shelter') setOrder(unit, unit.order.resume);
      }
      return OK;
    }

    case 'attack': {
      const enemy = world.unitsById.get(command.targetId);
      const building = world.buildingsById.get(command.targetId);
      const target = enemy ?? building;
      if (!target || target.owner === owner || target.hp <= 0) return refuse('invalid');
      const units = ownUnits(world, owner, command.unitIds);
      if (units.length === 0) return refuse('invalid');
      for (const unit of units) setOrder(unit, { kind: 'attack', targetId: target.id });
      if (command.hunt) {
        const fighters = units.filter((unit) => UNITS[unit.type].cls !== 'worker');
        const { x, y } = building ? buildingCenter(building) : enemy!;
        const orders = marchOrders(world, fighters, x, y, true, true);
        fighters.forEach((unit, at) => setOrder(unit, { kind: 'attack', targetId: target.id, then: orders[at]! }));
      }
      return OK;
    }

    case 'gather': {
      let tile = command.tile;
      const resource = resourceOfTerrain(world.terrain[tile] ?? GRASS);
      if (!resource || world.amount[tile] === 0) return refuse('invalid');
      // A tree in the middle of a forest cannot be reached: take the nearest one that can.
      if (!isExposed(world, tile)) {
        tile = nearestResourceTile(world, resource, (tile % world.size) + 0.5, Math.floor(tile / world.size) + 0.5, 12);
        if (tile === -1) return refuse('blocked');
      }
      const units = ownUnits(world, owner, command.unitIds);
      const settlers = units.filter((unit) => unit.type === 'settler');
      if (settlers.length === 0) return refuse('invalid');
      for (const unit of settlers) setOrder(unit, { kind: 'gather', resource, tile, fieldId: 0, phase: 'go' });
      const others = units.filter((unit) => unit.type !== 'settler');
      if (others.length > 0) sendTo(world, others, (tile % world.size) + 0.5, Math.floor(tile / world.size) + 0.5, true);
      return OK;
    }

    case 'farm': {
      const field = ownBuilding(world, owner, command.fieldId);
      const work = field && WORKPLACES[field.type];
      if (!field || !work) return refuse('invalid');
      const settlers = ownUnits(world, owner, command.unitIds).filter((unit) => unit.type === 'settler');
      if (settlers.length === 0) return refuse('invalid');
      // As many as the field or mine has room for: the others take others of its kind with room, if there are any.
      const fields = [field, ...world.buildings.filter((other) => other !== field && other.owner === owner && other.type === field.type)];
      let at = 0;
      for (const candidate of fields) {
        if (at >= settlers.length) break;
        const staying = fieldWorkers(world, candidate).filter((worker) => !settlers.includes(worker));
        // On the field that was asked for, the one who came first makes room when it is full.
        if (candidate === field && staying.length >= fieldRoom(field)) setOrder(staying.shift()!, { kind: 'idle' });
        const coming = settlers.slice(at, at + Math.max(0, fieldRoom(candidate) - staying.length));
        at += coming.length;
        candidate.workerIds = [...staying, ...coming].map((worker) => worker.id);
        for (const settler of coming) {
          setOrder(settler, isComplete(candidate) ? { kind: 'gather', resource: work.resource, tile: -1, fieldId: candidate.id, phase: 'go' } : { kind: 'build', buildingId: candidate.id });
        }
      }
      return OK;
    }

    case 'deliver': {
      const drop = ownBuilding(world, owner, command.buildingId);
      if (!drop) return refuse('invalid');
      const loaded = ownUnits(world, owner, command.unitIds).filter((unit) => canDeliver(unit, drop));
      if (loaded.length === 0) return refuse('invalid');
      for (const unit of loaded) {
        // One that was gathering goes back to that afterwards; the others wait for orders.
        const source = unit.order.kind === 'gather' ? unit.order : { kind: 'gather' as const, resource: unit.carrying!, tile: -1, fieldId: 0 };
        setOrder(unit, { ...source, phase: 'return' });
        unit.dropId = drop.id;
      }
      return OK;
    }

    case 'build': {
      const building = ownBuilding(world, owner, command.buildingId);
      if (!building) return refuse('invalid');
      const settlers = ownUnits(world, owner, command.unitIds).filter((unit) => unit.type === 'settler');
      if (settlers.length === 0) return refuse('invalid');
      for (const unit of settlers) setOrder(unit, { kind: 'build', buildingId: building.id });
      return OK;
    }

    case 'place': {
      const def = BUILDINGS[command.building];
      if (!def.buildable) return refuse('invalid');
      if (def.era > player.era) return refuse('era');
      if (!canAfford(player, def.cost)) return refuse('resources');
      if (!canPlace(world, command.building, command.tx, command.ty)) return refuse('blocked');
      pay(player, def.cost);
      const building = addBuilding(world, owner, command.building, command.tx, command.ty, false);
      clearFootprint(world, building);
      for (const unit of ownUnits(world, owner, command.unitIds)) {
        if (unit.type === 'settler') setOrder(unit, { kind: 'build', buildingId: building.id });
      }
      return { ok: true, id: building.id };
    }

    case 'train': {
      const building = ownBuilding(world, owner, command.buildingId);
      if (!building || !isComplete(building) || !BUILDINGS[building.type].trains.includes(command.unit)) return refuse('invalid');
      const def = UNITS[command.unit];
      if (def.era > player.era) return refuse('era');
      if (building.queue.length >= QUEUE_LIMIT) return refuse('queue');
      if (!canAfford(player, def.cost)) return refuse('resources');
      pay(player, def.cost);
      building.queue.push({ kind: 'unit', unit: command.unit });
      return OK;
    }

    case 'research': {
      const building = ownBuilding(world, owner, command.buildingId);
      if (!building || !isComplete(building) || !BUILDINGS[building.type].techs.includes(command.tech)) return refuse('invalid');
      const def = TECHS[command.tech];
      if (player.techs.includes(command.tech)) return refuse('invalid');
      if (isQueued(world, owner, (item) => item.kind === 'tech' && item.tech === command.tech)) return refuse('queue');
      if (def.era > player.era) return refuse('era');
      if (def.requires && !player.techs.includes(def.requires)) return refuse('requires');
      if (building.queue.length >= QUEUE_LIMIT) return refuse('queue');
      if (!canAfford(player, def.cost)) return refuse('resources');
      pay(player, def.cost);
      building.queue.push({ kind: 'tech', tech: command.tech });
      return OK;
    }

    case 'advance': {
      const building = ownBuilding(world, owner, command.buildingId);
      if (!building || building.type !== 'hold' || !isComplete(building)) return refuse('invalid');
      const step = ERA_ADVANCE[player.era];
      if (player.era >= LAST_ERA || !step) return refuse('invalid');
      if (isQueued(world, owner, (item) => item.kind === 'era')) return refuse('queue');
      if (building.queue.length >= QUEUE_LIMIT) return refuse('queue');
      if (!canAfford(player, step.cost)) return refuse('resources');
      pay(player, step.cost);
      building.queue.push({ kind: 'era' });
      return OK;
    }

    case 'upgrade': {
      const building = ownBuilding(world, owner, command.buildingId);
      const next = building && isComplete(building) ? nextLevel(building.type, building.level) : undefined;
      if (!building || !next) return refuse('invalid');
      if (building.queue.some((item) => item.kind === 'level')) return refuse('queue');
      if (next.era > player.era) return refuse('era');
      if (!canAfford(player, next.cost)) return refuse('resources');
      pay(player, next.cost);
      building.queue.push({ kind: 'level' });
      return OK;
    }

    case 'trade': {
      const building = ownBuilding(world, owner, command.buildingId);
      if (!building || building.type !== 'market' || !isComplete(building)) return refuse('invalid');
      const { give, get } = command;
      if (give === get) return refuse('invalid');
      if (player.resources[give] < TRADE.lot) return refuse('resources');
      player.resources[give] -= TRADE.lot;
      player.resources[get] += tradeReturn(world, give, get);
      world.prices[give] = Math.max(TRADE.lowest, world.prices[give] - TRADE.move);
      world.prices[get] = Math.min(TRADE.highest, world.prices[get] + TRADE.move);
      return OK;
    }

    case 'cancel': {
      const building = ownBuilding(world, owner, command.buildingId);
      const item = building?.queue[command.index];
      if (!building || !item) return refuse('invalid');
      refund(player, costOf(building, item, player.era));
      building.queue.splice(command.index, 1);
      if (command.index === 0) building.queueTicks = 0;
      return OK;
    }

    case 'rally': {
      const building = ownBuilding(world, owner, command.buildingId);
      if (!building || BUILDINGS[building.type].trains.length === 0) return refuse('invalid');
      building.rallyX = Math.min(world.size - 0.01, Math.max(0, command.x));
      building.rallyY = Math.min(world.size - 0.01, Math.max(0, command.y));
      return OK;
    }

    case 'demolish': {
      const building = ownBuilding(world, owner, command.buildingId);
      if (!building || building.type === 'hold') return refuse('invalid');
      // A building site gives back what has not been built yet; so does everything in the queue.
      if (!isComplete(building)) refund(player, BUILDINGS[building.type].cost, 1 - building.progress);
      for (const item of building.queue) refund(player, costOf(building, item, player.era));
      const half = BUILDINGS[building.type].size / 2;
      world.events.push({ type: 'death', owner, building: true, x: building.tx + half, y: building.ty + half });
      removeBuilding(world, building);
      return OK;
    }
  }
}

// ---------------------------------------------------------------------------
// One tap, the right order

/** The living unit closest to (x, y) within `reach` tiles that `accept` lets through. */
export function unitNear(world: World, x: number, y: number, reach: number, accept: (unit: Unit) => boolean): Unit | null {
  let best: Unit | null = null;
  let bestDistance = reach;
  for (const unit of world.units) {
    if (unit.hp <= 0) continue;
    const distance = Math.hypot(unit.x - x, unit.y - y) - UNITS[unit.type].radius;
    if (distance < bestDistance && accept(unit)) {
      best = unit;
      bestDistance = distance;
    }
  }
  return best;
}

export function buildingAt(world: World, x: number, y: number): Building | null {
  if (!inMap(world, Math.floor(x), Math.floor(y))) return null;
  return world.buildingsById.get(world.occupant[tileAt(world, x, y)]!) ?? null;
}

/** True when the unit has a load that `building` takes, and is not on its way there with it yet. */
export function canDeliver(unit: Unit, building: Building): boolean {
  return unit.carried > 0 && unit.dropId !== building.id && isComplete(building) && BUILDINGS[building.type].dropoff;
}

/**
 * Works out what a tap at (x, y) means for the selected units: attack an
 * enemy, gather from a resource, build, work a field or a mine, bring in a load, or walk there. `sees` says
 * whether the player can currently see a tile, so that a tap cannot find
 * enemies in the dark. A walk is a plain one, without fights on the way, unless
 * `attackMove` is on; that also sends settlers along in place of to work, and
 * has the fighters search the land around the tap for more enemies.
 */
export function orderForTap(
  world: World,
  owner: PlayerId,
  unitIds: number[],
  x: number,
  y: number,
  sees: (tile: number) => boolean,
  attackMove: boolean = false,
): Command | null {
  const units = ownUnits(world, owner, unitIds);
  if (units.length === 0 || !inMap(world, Math.floor(x), Math.floor(y))) return null;
  const ids = units.map((unit) => unit.id);
  const settlers = units.filter((unit) => unit.type === 'settler');
  const hunt = attackMove ? { hunt: true } : {};

  const enemy = unitNear(world, x, y, 0.45, (unit) => unit.owner !== owner && sees(tileAt(world, unit.x, unit.y)));
  if (enemy) return { type: 'attack', unitIds: ids, targetId: enemy.id, ...hunt };

  const tile = tileAt(world, x, y);
  const building = buildingAt(world, x, y);
  if (building) {
    if (building.owner !== owner) return { type: 'attack', unitIds: ids, targetId: building.id, ...hunt };
    if (settlers.length > 0 && !attackMove) {
      const settlerIds = settlers.map((unit) => unit.id);
      if (!isComplete(building) || building.hp < maxHp(building)) {
        return { type: 'build', unitIds: settlerIds, buildingId: building.id };
      }
      if (WORKPLACES[building.type]) return { type: 'farm', unitIds: settlerIds, fieldId: building.id };
      if (settlers.some((unit) => canDeliver(unit, building))) return { type: 'deliver', unitIds: settlerIds, buildingId: building.id };
    }
    return { type: 'move', unitIds: ids, x, y, attack: attackMove, ...hunt };
  }

  if (settlers.length > 0 && !attackMove && resourceOfTerrain(world.terrain[tile]!) && world.amount[tile]! > 0) {
    return { type: 'gather', unitIds: ids, tile };
  }
  return { type: 'move', unitIds: ids, x, y, attack: attackMove, ...hunt };
}
