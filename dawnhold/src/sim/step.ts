/**
 * One tick of the match: buildings train and research, units walk, gather,
 * build and fight, the dead are removed and a winner is found.
 */
import { think } from './ai';
import { issue, orderForTap, setOrder } from './commands';
import {
  BLAST,
  BUILDINGS,
  ERA_ADVANCE,
  RESOURCES,
  TECHS,
  TICK_RATE,
  TOWER,
  TRADE,
  UNITS,
  WORKPLACES,
  carryCapacity,
  gatherRate,
  nextLevel,
  towerDamage,
  towerRange,
  trainSeconds,
  trainedHp,
  unitArmor,
  unitDamage,
  unitRange,
  type Resource,
} from './defs';
import { GRASS, type Point } from './map';
import { corridorClear, findPath, lineClear, type Goal } from './path';
import {
  addUnit,
  arrowsOf,
  buildingCenter,
  countPopulation,
  distanceToBuilding,
  fieldRoom,
  fieldWorkers,
  isComplete,
  isExposed,
  inMap,
  maxHp,
  nearestOpenTile,
  nearestResourceTile,
  removeBuilding,
  removeUnit,
  resourceOfTerrain,
  standing,
  tileAt,
  type Building,
  type GameEvent,
  type Order,
  type PlayerId,
  type QueueItem,
  type Unit,
  type World,
} from './world';

/** Tiles all path searches of one tick may look at together. Units that get no search wait a tick. */
const PATH_BUDGET = 1500;
/** Fighters look around for enemies this often, in ticks. */
const SCAN_TICKS = 5;
/** A fighter on guard does not follow an enemy further than this from its post. */
const LEASH = 10;
/** A group that searches for enemies does so up to this far from where it was sent, in tiles. */
const HUNT_REACH = 12;
/** It follows what it has found this much further. */
const HUNT_SLACK = 4;
/** It looks around from this many places, in a circle this far from the middle: together they show the whole area. */
const LOOKOUTS = 8;
const LOOKOUT_RING = 7;
/** A lookout that is more than this many tiles of walking away is on the other side of something: leave it out. */
const HUNT_DETOUR = 30;
/** For this long a fighter leaves an enemy alone that it found no way to. */
const AVOID_TICKS = 15 * TICK_RATE;
/** What sets one kind of target apart from the next, see `reluctance`. More than any distance that matters. */
const RANK = 100;
/** No new "you are under attack" event while the last hit is younger than this. */
const ALERT_TICKS = 10 * TICK_RATE;
/** Health a settler gives back to a damaged building per tick. */
const REPAIR_PER_TICK = 1.5;

const ARRIVED = 0;
const MOVING = 1;
const UNREACHABLE = 2;

/** Where units that reach the same tile stand, so that they do not hide each other. */
const SPOT_X = [0, 0.24, -0.24, 0.24, -0.24, 0, 0, 0.24, -0.24];
const SPOT_Y = [0, 0.24, 0.24, -0.24, -0.24, 0.24, -0.24, 0, 0];

type GatherOrder = Extract<Order, { kind: 'gather' }>;
type BuildOrder = Extract<Order, { kind: 'build' }>;
type ShelterOrder = Extract<Order, { kind: 'shelter' }>;
type HuntOrder = Extract<Order, { kind: 'hunt' }>;

interface Leash extends Point {
  length: number;
}

/** Advances the world by one tick and returns what happened since the last one. */
export function step(world: World): GameEvent[] {
  if (world.winner === -1) {
    world.tick += 1;
    world.pathBudget = PATH_BUDGET;
    countPopulation(world);

    for (const { id } of world.players) {
      const ai = world.ai[id];
      if (ai && world.tick >= ai.nextThink) think(world, id, ai);
    }
    for (const building of world.buildings) updateBuilding(world, building);
    if (world.tick % TRADE.driftTicks === 0) driftPrices(world);

    // Start with another unit each tick, so that the same units are not always
    // the ones that find the path budget used up.
    // A copy, because settlers that reach the hold to hide leave the list.
    const units = [...world.units];
    const count = units.length;
    const first = count > 0 ? world.tick % count : 0;
    for (let i = 0; i < count; i += 1) {
      const unit = units[(first + i) % count]!;
      unit.px = unit.x;
      unit.py = unit.y;
      if (unit.hp > 0) updateUnit(world, unit);
    }
    spread(world);
    bury(world);
  }
  const events = world.events;
  world.events = [];
  return events;
}

/** Moves every market price one step back toward its usual value. */
function driftPrices(world: World): void {
  for (const resource of RESOURCES) world.prices[resource] += Math.sign(TRADE.prices[resource] - world.prices[resource]);
}

// ---------------------------------------------------------------------------
// Buildings

function secondsFor(building: Building, item: QueueItem, era: number): number {
  if (item.kind === 'unit') return trainSeconds(item.unit, building.level);
  if (item.kind === 'tech') return TECHS[item.tech].seconds;
  if (item.kind === 'level') return nextLevel(building.type, building.level)?.seconds ?? 0;
  return ERA_ADVANCE[era]?.seconds ?? 0;
}

/** Ticks the first item of a building's queue needs in total. */
export function queueTicksNeeded(world: World, building: Building): number {
  const item = building.queue[0];
  return item ? Math.round(secondsFor(building, item, world.players[building.owner].era) * TICK_RATE) : 0;
}

function updateBuilding(world: World, building: Building): void {
  if (building.hp <= 0 || !isComplete(building)) return;
  const arrows = arrowsOf(building);
  if (arrows > 0) shoot(world, building, arrows);

  const item = building.queue[0];
  if (!item) return;
  const player = world.players[building.owner];
  const needed = queueTicksNeeded(world, building);
  if (building.queueTicks < needed) {
    building.queueTicks += 1;
    if (building.queueTicks < needed) return;
  }

  if (item.kind === 'unit') {
    const def = UNITS[item.unit];
    const spot = player.pop + def.pop <= player.popCap ? doorOf(world, building) : null;
    if (!spot) {
      // No room, or walled in. Say so once, then wait.
      if (building.queueTicks === needed) {
        building.queueTicks = needed + 1;
        world.events.push({ type: 'crowded', owner: building.owner });
      }
      return;
    }
    const unit = addUnit(world, building.owner, item.unit, spot.x, spot.y);
    unit.hp = unit.maxHp = trainedHp(item.unit, building.level);
    player.pop += def.pop;
    player.stats.trained += 1;
    world.events.push({ type: 'trained', owner: building.owner, unit: item.unit, id: unit.id });
    if (building.rallyX >= 0) {
      const order = orderForTap(world, building.owner, [unit.id], building.rallyX, building.rallyY, () => true);
      // New fighters on their way to the rally point do fight what they meet.
      if (order) issue(world, building.owner, order.type === 'move' ? { ...order, attack: true } : order);
    }
  } else if (item.kind === 'tech') {
    player.techs.push(item.tech);
    world.events.push({ type: 'researched', owner: building.owner, tech: item.tech });
  } else if (item.kind === 'level') {
    // It gains the health the new level adds; damage it already had stays.
    const damage = maxHp(building) - building.hp;
    building.level += 1;
    building.hp = maxHp(building) - damage;
    world.events.push({ type: 'upgraded', owner: building.owner, building: building.type, id: building.id, level: building.level });
  } else {
    player.era += 1;
    world.events.push({ type: 'era', owner: building.owner, era: player.era });
  }
  building.queue.shift();
  building.queueTicks = 0;
}

/** An open tile next to the building for a new unit to appear on: the one nearest the rally point. */
function doorOf(world: World, building: Building): { x: number; y: number } | null {
  const size = BUILDINGS[building.type].size;
  const center = buildingCenter(building);
  // Without a rally point, units come out on the side that faces the middle of the map.
  const towardX = building.rallyX >= 0 ? building.rallyX : center.x;
  const towardY = building.rallyX >= 0 ? building.rallyY : center.y + (center.y < world.size / 2 ? size : -size);
  let best: { x: number; y: number } | null = null;
  let bestDistance = Infinity;
  for (let ty = building.ty - 1; ty <= building.ty + size; ty += 1) {
    for (let tx = building.tx - 1; tx <= building.tx + size; tx += 1) {
      if (tx < 0 || ty < 0 || tx >= world.size || ty >= world.size || world.blocked[ty * world.size + tx]) continue;
      const distance = Math.hypot(tx + 0.5 - towardX, ty + 0.5 - towardY);
      if (distance < bestDistance) {
        best = { x: tx + 0.5, y: ty + 0.5 };
        bestDistance = distance;
      }
    }
  }
  return best;
}

/** A watchtower, or a hold with settlers inside, shoots at the nearest enemies: one arrow at each, and more when there are fewer enemies than arrows. */
function shoot(world: World, tower: Building, arrows: number): void {
  if (tower.cooldown > 0) {
    tower.cooldown -= 1;
    return;
  }
  const player = world.players[tower.owner];
  const center = buildingCenter(tower);
  const reach = towerRange(player, tower.level);
  const targets: Array<{ unit: Unit; distance: number }> = [];
  for (const unit of world.units) {
    if (unit.owner === tower.owner || unit.hp <= 0) continue;
    const distance = Math.hypot(unit.x - center.x, unit.y - center.y) - UNITS[unit.type].radius;
    if (distance < reach) targets.push({ unit, distance });
  }
  if (targets.length === 0) return;
  targets.sort((a, b) => a.distance - b.distance);
  tower.cooldown = Math.round(TOWER.cooldown * TICK_RATE);
  for (let arrow = 0; arrow < arrows; arrow += 1) {
    const target = targets[arrow % targets.length]!.unit;
    if (target.hp <= 0) continue;
    hurtUnit(world, target, towerDamage(player, tower.level), tower.owner, tower);
    world.events.push({ type: 'strike', owner: tower.owner, weapon: 'arrow', x0: center.x, y0: center.y, x1: target.x, y1: target.y });
  }
}

// ---------------------------------------------------------------------------
// Damage

/** Something of `owner` at (x, y) was hit. */
function noteAttack(world: World, owner: PlayerId, x: number, y: number, attacker: Unit | Building): void {
  const player = world.players[owner];
  if (world.tick - player.lastAttackedTick > ALERT_TICKS) world.events.push({ type: 'attacked', owner, x, y });
  player.lastAttackedTick = world.tick;
  // A cannon can be out of sight of what it hits: help has to go to the attacker.
  const from = 'tx' in attacker ? buildingCenter(attacker) : attacker;
  player.lastAttackedX = from.x;
  player.lastAttackedY = from.y;
}

function hurtUnit(world: World, target: Unit, damage: number, by: PlayerId, attacker: Unit | Building): void {
  target.hp -= Math.max(1, damage - unitArmor(world.players[target.owner], target.type));
  noteAttack(world, target.owner, target.x, target.y, attacker);
  if (target.hp <= 0) {
    world.players[by].stats.kills += 1;
    world.players[target.owner].stats.lost += 1;
    return;
  }
  // A fighter that is hit while it has nothing better to do hits back.
  if (!picksFights(target)) return;
  if (!isHunting(target)) {
    if (target.targetId === 0 && !('tx' in attacker)) target.targetId = attacker.id;
    return;
  }
  // On a hunt it also leaves a building for that, and goes for a tower that shoots at it from out of sight.
  if (attacker.id === target.avoidId && world.tick < target.avoidUntil) return;
  if (target.targetId !== 0 && !isWorse(world, target, attacker.id)) return;
  target.targetId = attacker.id;
  target.path = null;
}

function hurtBuilding(world: World, target: Building, damage: number, attacker: Unit): void {
  target.hp -= Math.max(1, damage);
  const center = buildingCenter(target);
  noteAttack(world, target.owner, center.x, center.y, attacker);
  if (target.hp <= 0) world.players[attacker.owner].stats.kills += 1;
}

/** Hurts the enemies around (x, y), where a cannonball has just hit `target`. */
function blast(world: World, x: number, y: number, damage: number, target: Unit | Building, cannon: Unit): void {
  for (const other of world.units) {
    if (other.owner === cannon.owner || other === target || other.hp <= 0) continue;
    if (Math.hypot(other.x - x, other.y - y) <= BLAST.radius) hurtUnit(world, other, damage * BLAST.share, cannon.owner, cannon);
  }
}

// ---------------------------------------------------------------------------
// Walking

const goal: Goal = { x0: 0, y0: 0, x1: 0, y1: 0, adjacent: false };

function tryStep(world: World, unit: Unit, x: number, y: number): boolean {
  if (x < 0.05 || y < 0.05 || x > world.size - 0.05 || y > world.size - 0.05) return false;
  const tile = tileAt(world, x, y);
  // A unit that is caught in a blocked tile may still walk out of it.
  if (world.blocked[tile] && tile !== tileAt(world, unit.x, unit.y)) return false;
  unit.x = x;
  unit.y = y;
  return true;
}

/** Moves a unit one tick toward a point. True when it has got there. */
function walkToward(world: World, unit: Unit, x: number, y: number): boolean {
  const dx = x - unit.x;
  const dy = y - unit.y;
  const distance = Math.hypot(dx, dy);
  const stride = UNITS[unit.type].speed / TICK_RATE;
  if (distance <= stride) {
    tryStep(world, unit, x, y);
    return true;
  }
  unit.action = 'walk';
  unit.facing = Math.atan2(dy, dx);
  const nx = unit.x + (dx / distance) * stride;
  const ny = unit.y + (dy / distance) * stride;
  // Slide along an obstacle when the straight step is not possible.
  if (tryStep(world, unit, nx, ny) || tryStep(world, unit, nx, unit.y) || tryStep(world, unit, unit.x, ny)) {
    unit.stuck = 0;
  } else {
    unit.stuck += 1;
    if (unit.stuck > 6) {
      unit.path = null;
      unit.stuck = 0;
    }
  }
  return false;
}

/**
 * Moves a unit one tick along its path to `target`, finding the path first if
 * it has none for this goal. `key` names the goal. For a goal that is a point,
 * (exactX, exactY) is where the unit stops.
 */
function travel(world: World, unit: Unit, target: Goal, key: number, exactX: number, exactY: number): number {
  const { size, blocked } = world;
  if (unit.path === null || unit.pathGoal !== key) {
    if (world.pathBudget <= 0) {
      unit.action = 'stand';
      return MOVING;
    }
    const from = tileAt(world, unit.x, unit.y);
    const result = findPath(size, blocked, from, target);
    world.pathBudget -= 40 + result.expanded;
    unit.path = result.path;
    unit.pathIndex = 0;
    unit.pathGoal = key;
    unit.pathReached = result.reached;
    unit.stuck = 0;
    if (result.reached && !target.adjacent) {
      unit.destX = exactX;
      unit.destY = exactY;
    } else if (result.path.length === 0) {
      unit.destX = unit.x;
      unit.destY = unit.y;
    } else {
      const last = result.path[result.path.length - 1]!;
      const spot = unit.id % SPOT_X.length;
      unit.destX = (last % size) + 0.5 + SPOT_X[spot]!;
      unit.destY = Math.floor(last / size) + 0.5 + SPOT_Y[spot]!;
    }
  }

  const path = unit.path;
  const end = path.length - 1;
  let at = unit.pathIndex;
  if (at <= end) {
    // A grid path zigzags. Skip ahead to the furthest of the next tiles that
    // can be reached in a straight line.
    for (let hops = 0; hops < 2 && at < end; hops += 1) {
      const next = path[at + 1]!;
      const nx = at + 1 === end ? unit.destX : (next % size) + 0.5;
      const ny = at + 1 === end ? unit.destY : Math.floor(next / size) + 0.5;
      if (!corridorClear(size, blocked, unit.x, unit.y, nx, ny, 0.22)) break;
      at += 1;
    }
    unit.pathIndex = at;
    // Something was built on the path: find another one next tick.
    if (blocked[path[at]!]) {
      unit.path = null;
      return MOVING;
    }
  }

  const last = at >= end;
  const tile = last ? 0 : path[at]!;
  const wx = last ? unit.destX : (tile % size) + 0.5;
  const wy = last ? unit.destY : Math.floor(tile / size) + 0.5;
  if (walkToward(world, unit, wx, wy)) {
    if (last) return unit.pathReached ? ARRIVED : UNREACHABLE;
    unit.pathIndex = at + 1;
  }
  // `walkToward` drops the path of a unit that is stuck.
  return MOVING;
}

function travelToPoint(world: World, unit: Unit, x: number, y: number): number {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  goal.x0 = goal.x1 = tx;
  goal.y0 = goal.y1 = ty;
  goal.adjacent = false;
  return travel(world, unit, goal, ty * world.size + tx, x, y);
}

function travelToTile(world: World, unit: Unit, tile: number): number {
  const tx = tile % world.size;
  const ty = Math.floor(tile / world.size);
  goal.x0 = goal.x1 = tx;
  goal.y0 = goal.y1 = ty;
  goal.adjacent = true;
  return travel(world, unit, goal, world.size * world.size + tile, 0, 0);
}

function travelToBuilding(world: World, unit: Unit, building: Building): number {
  const size = BUILDINGS[building.type].size;
  goal.x0 = building.tx;
  goal.y0 = building.ty;
  goal.x1 = building.tx + size - 1;
  goal.y1 = building.ty + size - 1;
  goal.adjacent = true;
  return travel(world, unit, goal, world.size * world.size * 2 + building.id, 0, 0);
}

// ---------------------------------------------------------------------------
// Units

/** True for a fighter whose order lets it choose its own enemies. */
function picksFights(unit: Unit): boolean {
  const { order } = unit;
  return UNITS[unit.type].cls !== 'worker' && (order.kind === 'idle' || order.kind === 'hunt' || (order.kind === 'move' && order.attack));
}

/**
 * True for a fighter on an attack move of the player, on the way as well as in
 * the search after it. The computer opponent does not hunt: how hard it is to
 * beat depends on that.
 */
function isHunting(unit: Unit): boolean {
  const { order } = unit;
  return order.kind === 'hunt' || (order.kind === 'move' && order.hunt === true);
}

function updateUnit(world: World, unit: Unit): void {
  if (unit.cooldown > 0) unit.cooldown -= 1;
  const def = UNITS[unit.type];
  const order = unit.order;

  if (order.kind === 'attack') {
    if (!fight(world, unit, order.targetId, null)) setOrder(unit, order.then ?? { kind: 'idle' });
    return;
  }

  // Fighters without a pressing order deal with enemies they can see.
  if (picksFights(unit)) {
    if ((world.tick + unit.id) % SCAN_TICKS === 0) lookAround(world, unit);
    if (unit.targetId !== 0) {
      if (fight(world, unit, unit.targetId, leashOf(unit))) return;
      unit.targetId = 0;
      unit.path = null;
    }
  }

  switch (order.kind) {
    case 'idle':
      // Back to the post after a chase.
      if (def.cls !== 'worker' && Math.hypot(unit.x - unit.homeX, unit.y - unit.homeY) > 1.5) {
        if (travelToPoint(world, unit, unit.homeX, unit.homeY) !== MOVING) {
          unit.homeX = unit.x;
          unit.homeY = unit.y;
        }
      } else {
        unit.action = 'stand';
      }
      break;
    case 'move':
      if (travelToPoint(world, unit, order.x, order.y) === MOVING) break;
      if (order.hunt && order.flag) setOrder(unit, { kind: 'hunt', ...order.flag, spot: { x: order.x, y: order.y }, leg: 0 });
      else setOrder(unit, order.attack ? { kind: 'idle' } : { kind: 'idle', sparesBuildings: true });
      break;
    case 'hunt':
      hunt(world, unit, order);
      break;
    case 'gather':
      gather(world, unit, order);
      break;
    case 'build':
      build(world, unit, order);
      break;
    case 'shelter':
      shelter(world, unit, order);
      break;
  }
}

/** Where a fighter has to stay near while it fights: its post, or the middle of the land it searches. Null for anywhere. */
function leashOf(unit: Unit): Leash | null {
  const { order } = unit;
  if (order.kind === 'idle') return { x: unit.homeX, y: unit.homeY, length: LEASH };
  if (order.kind === 'hunt') return { x: order.x, y: order.y, length: HUNT_REACH + HUNT_SLACK };
  return null;
}

/** The point of a building that is nearest to (x, y). */
function nearestEdge(building: Building, x: number, y: number): Point {
  const size = BUILDINGS[building.type].size;
  return { x: Math.min(building.tx + size, Math.max(building.tx, x)), y: Math.min(building.ty + size, Math.max(building.ty, y)) };
}

/**
 * How little a fighter wants to take on an enemy that is `distance` away: it
 * picks the lowest. All fighters take units before buildings, the near ones
 * first. Those on a hunt look closer: what fights back comes first, then
 * settlers, then towers, then other buildings, and an enemy counts as a little
 * nearer when it is hurt already or when the fighter is strong against it.
 *
 * A cannon is too slow to chase anyone. It takes what fights back and is in its
 * reach, then what is nearest, buildings too, and settlers last.
 */
function reluctance(unit: Unit, enemy: Unit | Building, distance: number): number {
  const def = UNITS[unit.type];
  const tower = 'tx' in enemy && arrowsOf(enemy) > 0;
  if (def.cls === 'siege') {
    if (!('tx' in enemy) && UNITS[enemy.type].cls === 'worker') return 2 * RANK + distance;
    return ((tower || !('tx' in enemy)) && distance <= def.range ? 0 : RANK) + distance;
  }
  if (!isHunting(unit)) return ('tx' in enemy ? RANK : 0) + distance;
  if ('tx' in enemy) return (tower ? 2 : 3) * RANK + distance + (2 * enemy.hp) / maxHp(enemy);
  const other = UNITS[enemy.type];
  const rank = other.cls === 'worker' ? 1 : 0;
  return rank * RANK + distance + (2 * enemy.hp) / enemy.maxHp - ((def.bonus[other.cls] ?? 1) > 1 ? 2 : 0);
}

/** `reluctance` for the enemy with this id; Infinity when it is gone. */
function reluctanceById(world: World, unit: Unit, id: number): number {
  const enemy = world.unitsById.get(id);
  if (enemy) return enemy.hp > 0 ? reluctance(unit, enemy, Math.hypot(enemy.x - unit.x, enemy.y - unit.y)) : Infinity;
  const building = world.buildingsById.get(id);
  return building && building.hp > 0 ? reluctance(unit, building, distanceToBuilding(building, unit.x, unit.y)) : Infinity;
}

/** True when a unit or a building of `owner` is near enough to (x, y) to see it. */
function clanSees(world: World, owner: PlayerId, x: number, y: number): boolean {
  return (
    world.units.some((unit) => unit.owner === owner && unit.hp > 0 && Math.hypot(unit.x - x, unit.y - y) < UNITS[unit.type].sight) ||
    world.buildings.some((building) => building.owner === owner && distanceToBuilding(building, x, y) < BUILDINGS[building.type].sight)
  );
}

/**
 * The id of the enemy a fighter would best take on of those it sees, or 0. One
 * that searches an area also knows of the enemies there that others of its clan see.
 */
function findTarget(world: World, unit: Unit): number {
  const { order } = unit;
  const { sight } = UNITS[unit.type];
  const area = order.kind === 'hunt' ? order : null;
  let best = 0;
  let lowest = Infinity;
  const consider = (enemy: Unit | Building, x: number, y: number) => {
    if (enemy.owner === unit.owner || enemy.hp <= 0) return;
    if (enemy.id === unit.avoidId && world.tick < unit.avoidUntil) return;
    const distance = Math.hypot(x - unit.x, y - unit.y);
    const fromMiddle = area ? Math.hypot(x - area.x, y - area.y) : 0;
    const near = distance < sight && fromMiddle <= HUNT_REACH + HUNT_SLACK;
    if (!near && (!area || fromMiddle > HUNT_REACH)) return;
    const cost = reluctance(unit, enemy, distance);
    if (cost >= lowest || (!near && !clanSees(world, unit.owner, x, y))) return;
    best = enemy.id;
    lowest = cost;
  };
  for (const other of world.units) consider(other, other.x, other.y);
  if (order.kind === 'idle' && order.sparesBuildings) return best;
  for (const building of world.buildings) {
    const edge = nearestEdge(building, unit.x, unit.y);
    consider(building, edge.x, edge.y);
  }
  return best;
}

/** Gives a fighter a target. One on a hunt also changes to a better one than it has. */
function lookAround(world: World, unit: Unit): void {
  if (!isHunting(unit)) {
    if (unit.targetId === 0) unit.targetId = findTarget(world, unit);
    return;
  }
  const found = findTarget(world, unit);
  if (found === 0 || found === unit.targetId) return;
  if (unit.targetId !== 0 && !isWorse(world, unit, found)) {
    // On its way to an enemy, it does not walk past another one that it can hit from here.
    if (unit.action === 'fight' || gapTo(world, unit, found) > reachOf(world, unit, found)) return;
  }
  unit.targetId = found;
  unit.path = null;
}

/** True when the target a fighter has is of a kind that can wait while it deals with enemy `id`. */
function isWorse(world: World, unit: Unit, id: number): boolean {
  return reluctanceById(world, unit, unit.targetId) - reluctanceById(world, unit, id) > RANK / 2;
}

/** The open space between a fighter and an enemy, in tiles; Infinity when that is gone. */
function gapTo(world: World, unit: Unit, id: number): number {
  const { radius } = UNITS[unit.type];
  const enemy = world.unitsById.get(id);
  if (enemy) return Math.hypot(enemy.x - unit.x, enemy.y - unit.y) - UNITS[enemy.type].radius - radius;
  const building = world.buildingsById.get(id);
  return building ? distanceToBuilding(building, unit.x, unit.y) - radius : Infinity;
}

/** How wide that space may be for a strike. */
function reachOf(world: World, unit: Unit, id: number): number {
  const range = unitRange(world.players[unit.owner], unit.type);
  // From any tile next to a building, its wall is in reach.
  return world.buildingsById.has(id) ? Math.max(range, 0.8) : range;
}

/**
 * There is no way to the enemy a fighter goes after. On a hunt, or when it was
 * told to attack this one, it remembers that and turns to something else:
 * false. Otherwise it waits where it is, for the enemy to come.
 */
function waitsFor(world: World, unit: Unit, id: number): boolean {
  if (unit.order.kind !== 'attack' && !isHunting(unit)) {
    unit.path = null;
    unit.action = 'stand';
    return true;
  }
  unit.avoidId = id;
  unit.avoidUntil = world.tick + AVOID_TICKS;
  return false;
}

/**
 * One tick of fighting the enemy with id `targetId`: strike when it is in
 * reach, otherwise go after it. False when there is nothing (left) to fight,
 * the enemy is off the leash, or the fighter gives up on it.
 */
function fight(world: World, unit: Unit, targetId: number, leash: Leash | null): boolean {
  const def = UNITS[unit.type];
  const player = world.players[unit.owner];
  const enemy = world.unitsById.get(targetId);
  const building = enemy ? undefined : world.buildingsById.get(targetId);

  let aimX: number;
  let aimY: number;
  if (enemy) {
    if (enemy.hp <= 0 || enemy.owner === unit.owner) return false;
    aimX = enemy.x;
    aimY = enemy.y;
  } else if (building) {
    if (building.hp <= 0 || building.owner === unit.owner) return false;
    ({ x: aimX, y: aimY } = nearestEdge(building, unit.x, unit.y));
  } else {
    return false;
  }
  if (leash && Math.hypot(aimX - leash.x, aimY - leash.y) > leash.length) return false;

  if (gapTo(world, unit, targetId) <= reachOf(world, unit, targetId)) {
    unit.path = null;
    unit.action = 'fight';
    unit.facing = Math.atan2(aimY - unit.y, aimX - unit.x);
    if (unit.cooldown <= 0) {
      unit.cooldown = Math.round(def.cooldown * TICK_RATE);
      const damage = unitDamage(player, unit.type);
      if (enemy) hurtUnit(world, enemy, damage * (def.bonus[UNITS[enemy.type].cls] ?? 1), unit.owner, unit);
      else if (building) hurtBuilding(world, building, damage * def.vsBuildings, unit);
      if (def.cls === 'siege') blast(world, aimX, aimY, damage, (enemy ?? building)!, unit);
      const weapon = def.cls === 'siege' ? 'cannon' : def.cls === 'ranged' ? 'arrow' : 'blade';
      world.events.push({ type: 'strike', owner: unit.owner, weapon, x0: unit.x, y0: unit.y, x1: aimX, y1: aimY });
    }
    return true;
  }

  if (building) {
    const result = travelToBuilding(world, unit, building);
    if (result === UNREACHABLE) return waitsFor(world, unit, targetId);
    if (result === ARRIVED) unit.action = 'stand';
    return true;
  }
  if (enemy) {
    // Straight at it when nothing is in the way: no search, and it follows every move.
    if (corridorClear(world.size, world.blocked, unit.x, unit.y, enemy.x, enemy.y, 0.2)) {
      unit.path = null;
      walkToward(world, unit, enemy.x, enemy.y);
      return true;
    }
    // Otherwise a path to the tile it is on, looked up again now and then.
    let tile = unit.pathGoal;
    if (unit.path === null || world.tick - unit.chaseTick >= 8) {
      tile = tileAt(world, enemy.x, enemy.y);
      unit.chaseTick = world.tick;
    }
    const result = travelToPoint(world, unit, (tile % world.size) + 0.5, Math.floor(tile / world.size) + 0.5);
    if (result === UNREACHABLE) return waitsFor(world, unit, targetId);
    if (result === ARRIVED) unit.path = null;
  }
  return true;
}

/**
 * Where a group looks around on leg `leg` of its search, or null when nobody
 * can stand there. The first place is on the far side, seen from the clan's own
 * hold, because that is where the enemies are; the others follow in a circle.
 */
function lookout(world: World, owner: PlayerId, area: Point, leg: number): Point | null {
  const base = world.bases[owner];
  const angle = Math.atan2(area.y - base.y, area.x - base.x) + (leg * 2 * Math.PI) / LOOKOUTS;
  const x = area.x + Math.cos(angle) * LOOKOUT_RING;
  const y = area.y + Math.sin(angle) * LOOKOUT_RING;
  if (!inMap(world, Math.floor(x), Math.floor(y))) return null;
  if (!world.blocked[tileAt(world, x, y)]) return { x, y };
  const tile = nearestOpenTile(world, x, y, 3);
  return tile === -1 ? null : { x: (tile % world.size) + 0.5, y: Math.floor(tile / world.size) + 0.5 };
}

/** True while others of the group still have to come to where this unit is in the search. Those who fight are not waited for. */
function isAhead(world: World, unit: Unit, order: HuntOrder): boolean {
  return world.units.some((other) => {
    if (other.owner !== unit.owner || other.hp <= 0 || other.targetId !== 0) return false;
    const theirs = other.order;
    if (theirs.kind === 'hunt') return theirs.leg < order.leg && theirs.x === order.x && theirs.y === order.y;
    return theirs.kind === 'move' && theirs.hunt === true && theirs.flag?.x === order.x && theirs.flag.y === order.y;
  });
}

/** One tick of searching while there is no enemy in view: the group walks from lookout to lookout, and stays together. */
function hunt(world: World, unit: Unit, order: HuntOrder): void {
  if (order.leg >= LOOKOUTS) {
    setOrder(unit, { kind: 'move', ...order.spot, attack: true });
    return;
  }
  if (isAhead(world, unit, order)) {
    unit.action = 'stand';
    return;
  }
  const place = lookout(world, unit.owner, order, order.leg);
  if (place) {
    // Everybody keeps the place in the group that they have at the flag, where the land allows it.
    let x = place.x + order.spot.x - order.x;
    let y = place.y + order.spot.y - order.y;
    if (!lineClear(world.size, world.blocked, place.x, place.y, x, y)) ({ x, y } = place);
    const moving = travelToPoint(world, unit, x, y) === MOVING;
    const detour = unit.path !== null && unit.path.length - unit.pathIndex > HUNT_DETOUR;
    // Close by is close enough to look around.
    if (moving && !detour && Math.hypot(x - unit.x, y - unit.y) > 2) return;
  }
  order.leg += 1;
  unit.path = null;
}

function nearestDropoff(world: World, unit: Unit): Building | null {
  let best: Building | null = null;
  let nearest = Infinity;
  for (const building of world.buildings) {
    if (building.owner !== unit.owner || building.hp <= 0 || !isComplete(building) || !BUILDINGS[building.type].dropoff) continue;
    const center = buildingCenter(building);
    const distance = Math.hypot(center.x - unit.x, center.y - unit.y);
    if (distance < nearest) {
      best = building;
      nearest = distance;
    }
  }
  return best;
}

/** True when a field or a mine has room for `unit` next to the others who work it. */
function hasRoom(world: World, field: Building, unit: Unit): boolean {
  return fieldWorkers(world, field).filter((worker) => worker !== unit).length < fieldRoom(field);
}

/** Puts a settler on the list of a field or a mine, and takes those who have left off it. */
function joinField(world: World, field: Building, unit: Unit): void {
  if (field.workerIds.includes(unit.id)) return;
  field.workerIds = [...fieldWorkers(world, field).map((worker) => worker.id), unit.id];
}

/** The nearest finished field or mine of the unit's owner that gives `resource` and has room for it. */
function freeField(world: World, unit: Unit, resource: Resource): Building | null {
  let best: Building | null = null;
  let nearest = 16;
  for (const building of world.buildings) {
    if (building.owner !== unit.owner || WORKPLACES[building.type]?.resource !== resource || building.hp <= 0 || !isComplete(building)) continue;
    if (!hasRoom(world, building, unit)) continue;
    const center = buildingCenter(building);
    const distance = Math.hypot(center.x - unit.x, center.y - unit.y);
    if (distance < nearest) {
      best = building;
      nearest = distance;
    }
  }
  return best;
}

/** Adds what a settler carries to the stock of its clan. */
function unload(world: World, unit: Unit): void {
  const player = world.players[unit.owner];
  if (unit.carrying) {
    player.resources[unit.carrying] += unit.carried;
    player.stats.gathered += unit.carried;
  }
  unit.carried = 0;
}

function gather(world: World, unit: Unit, order: GatherOrder): void {
  const player = world.players[unit.owner];
  const capacity = carryCapacity(player);

  // A load of another resource, or a full load, goes to a drop-off first.
  if (order.phase !== 'return' && unit.carried > 0 && (unit.carrying !== order.resource || unit.carried >= capacity)) {
    order.phase = 'return';
  }

  if (order.phase === 'return') {
    let drop = world.buildingsById.get(unit.dropId);
    if (!drop || drop.hp <= 0) {
      drop = nearestDropoff(world, unit) ?? undefined;
      unit.dropId = drop?.id ?? 0;
    }
    if (!drop) {
      unit.action = 'stand';
      return;
    }
    const result = travelToBuilding(world, unit, drop);
    if (result === MOVING) return;
    unit.dropId = 0;
    if (result === UNREACHABLE) {
      unit.path = null;
      unit.action = 'stand';
      return;
    }
    unload(world, unit);
    order.phase = 'go';
    if (order.tile === -1 && order.fieldId === 0) setOrder(unit, { kind: 'idle' });
    return;
  }

  if (order.fieldId !== 0) {
    let field = world.buildingsById.get(order.fieldId);
    if (!field || field.hp <= 0 || field.owner !== unit.owner || !isComplete(field) || !hasRoom(world, field, unit)) {
      field = freeField(world, unit, order.resource) ?? undefined;
      if (!field) {
        setOrder(unit, { kind: 'idle' });
        return;
      }
      order.fieldId = field.id;
      order.phase = 'go';
    }
    joinField(world, field, unit);
    if (order.phase === 'go') {
      const result = travelToBuilding(world, unit, field);
      if (result === MOVING) return;
      if (result === UNREACHABLE) {
        setOrder(unit, { kind: 'idle' });
        return;
      }
      order.phase = 'work';
      unit.work = 0;
      const center = buildingCenter(field);
      unit.facing = Math.atan2(center.y - unit.y, center.x - unit.x);
    }
    unit.action = 'work';
    unit.carrying = order.resource;
    unit.work += gatherRate(player, order.resource, field.level) / TICK_RATE;
    while (unit.work >= 1 && unit.carried < capacity) {
      unit.work -= 1;
      unit.carried += 1;
    }
    return;
  }

  let tile = order.tile;
  const gone = world.amount[tile] === 0 || resourceOfTerrain(world.terrain[tile] ?? GRASS) !== order.resource;
  if (gone || (order.phase === 'go' && !isExposed(world, tile))) {
    // This one is used up, or shut in: take the nearest one like it.
    const size = world.size;
    tile = nearestResourceTile(world, order.resource, (tile % size) + 0.5, Math.floor(tile / size) + 0.5, 10);
    if (tile === -1) {
      // Nothing left around here. Bring in what is in hand, then wait for orders.
      if (unit.carried > 0) order.phase = 'return';
      else setOrder(unit, { kind: 'idle' });
      return;
    }
    order.tile = tile;
    order.phase = 'go';
  }

  if (order.phase === 'go') {
    const result = travelToTile(world, unit, tile);
    if (result === MOVING) return;
    if (result === UNREACHABLE) {
      setOrder(unit, { kind: 'idle' });
      return;
    }
    order.phase = 'work';
    unit.work = 0;
    unit.facing = Math.atan2(Math.floor(tile / world.size) + 0.5 - unit.y, (tile % world.size) + 0.5 - unit.x);
  }

  unit.action = 'work';
  unit.carrying = order.resource;
  unit.work += gatherRate(player, order.resource, 0) / TICK_RATE;
  while (unit.work >= 1 && unit.carried < capacity && world.amount[tile]! > 0) {
    unit.work -= 1;
    unit.carried += 1;
    world.amount[tile]! -= 1;
  }
  if (world.amount[tile] === 0) {
    world.terrain[tile] = GRASS;
    if (world.occupant[tile] === 0) world.blocked[tile] = 0;
    world.events.push({ type: 'tile', tile });
  }
}

function build(world: World, unit: Unit, order: BuildOrder): void {
  const building = world.buildingsById.get(order.buildingId);
  if (!building || building.hp <= 0 || building.owner !== unit.owner) {
    setOrder(unit, { kind: 'idle' });
    return;
  }
  const def = BUILDINGS[building.type];
  if (isComplete(building) && building.hp >= maxHp(building)) {
    nextJob(world, unit, building);
    return;
  }
  const result = travelToBuilding(world, unit, building);
  if (result === MOVING) return;
  if (result === UNREACHABLE) {
    setOrder(unit, { kind: 'idle' });
    return;
  }

  unit.action = 'work';
  const center = buildingCenter(building);
  unit.facing = Math.atan2(center.y - unit.y, center.x - unit.x);
  if (isComplete(building)) {
    building.hp = Math.min(maxHp(building), building.hp + REPAIR_PER_TICK);
    return;
  }
  const share = 1 / (def.buildSeconds * TICK_RATE);
  building.progress = Math.min(1, building.progress + share);
  building.hp = Math.min(def.hp, building.hp + def.hp * share);
  if (building.progress >= 1) {
    world.players[unit.owner].stats.built += 1;
    world.events.push({ type: 'built', owner: unit.owner, building: building.type, id: building.id });
  }
}

/** Walks to the hold and goes in. Inside, a settler is off the map: nobody can see or hit it. */
function shelter(world: World, unit: Unit, order: ShelterOrder): void {
  const hold = world.buildingsById.get(order.buildingId);
  if (!hold || hold.hp <= 0) {
    setOrder(unit, { kind: 'idle' });
    return;
  }
  const result = travelToBuilding(world, unit, hold);
  if (result === MOVING) return;
  if (result === UNREACHABLE) {
    setOrder(unit, order.resume);
    return;
  }
  unload(world, unit);
  unit.path = null;
  unit.action = 'stand';
  removeUnit(world, unit);
  hold.sheltered.push(unit);
}

/** What a settler does when the building it worked on is finished. */
function nextJob(world: World, unit: Unit, finished: Building): void {
  const work = WORKPLACES[finished.type];
  if (work && hasRoom(world, finished, unit)) {
    joinField(world, finished, unit);
    setOrder(unit, { kind: 'gather', resource: work.resource, tile: -1, fieldId: finished.id, phase: 'go' });
    return;
  }
  // Another building site close by?
  let next: Building | null = null;
  let nearest = 14;
  for (const building of world.buildings) {
    if (building.owner !== unit.owner || isComplete(building) || building.hp <= 0) continue;
    const center = buildingCenter(building);
    const distance = Math.hypot(center.x - unit.x, center.y - unit.y);
    if (distance < nearest) {
      next = building;
      nearest = distance;
    }
  }
  setOrder(unit, next ? { kind: 'build', buildingId: next.id } : { kind: 'idle' });
}

// ---------------------------------------------------------------------------
// After the units have moved

/** Pushes units that overlap a little apart, so that a group does not collapse into one spot. */
function spread(world: World): void {
  const units = world.units;
  const count = units.length;
  for (let i = 0; i < count; i += 1) {
    const a = units[i]!;
    const radiusA = UNITS[a.type].radius;
    // Units that work or fight hold their ground; the others make room.
    const fixedA = a.action === 'work' || a.action === 'fight';
    for (let j = i + 1; j < count; j += 1) {
      const b = units[j]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const room = (radiusA + UNITS[b.type].radius) * 0.9;
      if (dx >= room || dx <= -room || dy >= room || dy <= -room) continue;
      const fixedB = b.action === 'work' || b.action === 'fight';
      if (fixedA && fixedB) continue;
      const squared = dx * dx + dy * dy;
      if (squared >= room * room) continue;

      let distance = Math.sqrt(squared);
      let ux: number;
      let uy: number;
      if (distance < 0.001) {
        // Exactly on top of each other: pick a direction from the ids, so that it is the same every time.
        const angle = (a.id * 31 + b.id * 17) % 360;
        ux = Math.cos((angle * Math.PI) / 180);
        uy = Math.sin((angle * Math.PI) / 180);
        distance = 0;
      } else {
        ux = dx / distance;
        uy = dy / distance;
      }
      const push = (room - distance) * 0.4;
      const shareA = fixedA ? 0 : fixedB ? 1 : 0.5;
      const shareB = fixedB ? 0 : fixedA ? 1 : 0.5;
      if (shareA > 0) nudge(world, a, -ux * push * shareA, -uy * push * shareA);
      if (shareB > 0) nudge(world, b, ux * push * shareB, uy * push * shareB);
    }
  }
}

function nudge(world: World, unit: Unit, dx: number, dy: number): void {
  const x = unit.x + dx;
  const y = unit.y + dy;
  if (x < 0.05 || y < 0.05 || x > world.size - 0.05 || y > world.size - 0.05) return;
  if (world.blocked[tileAt(world, x, y)]) return;
  unit.x = x;
  unit.y = y;
}

/**
 * Removes what has died. A clan whose hold has fallen is out: all it still has
 * goes down with the hold. The match ends when one clan is left, or when the
 * clan of a person is out.
 */
function bury(world: World): void {
  for (let i = world.units.length - 1; i >= 0; i -= 1) {
    const unit = world.units[i]!;
    if (unit.hp > 0) continue;
    world.events.push({ type: 'death', owner: unit.owner, building: false, x: unit.x, y: unit.y });
    world.units.splice(i, 1);
    world.unitsById.delete(unit.id);
  }
  const fallen: PlayerId[] = [];
  for (let i = world.buildings.length - 1; i >= 0; i -= 1) {
    const building = world.buildings[i]!;
    if (building.hp > 0) continue;
    if (building.type === 'hold') fallen.push(building.owner);
    const center = buildingCenter(building);
    world.events.push({ type: 'death', owner: building.owner, building: true, x: center.x, y: center.y });
    world.players[building.owner].stats.lost += 1;
    removeBuilding(world, building);
  }

  for (const id of fallen.sort()) {
    const left = standing(world);
    if (left.length <= 1 || world.ai[id] === null) {
      // Nobody is left when the last holds fall in the same tick: then the first of them counts as lost.
      world.winner = left[0] ?? (id === 0 ? 1 : 0);
      world.events.push({ type: 'over', winner: world.winner });
      break;
    }
    for (const unit of world.units) if (unit.owner === id) unit.hp = 0;
    for (const building of world.buildings) if (building.owner === id) building.hp = 0;
    world.events.push({ type: 'fallen', owner: id });
  }
}
