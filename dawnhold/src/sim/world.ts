/**
 * The state of a match and the small operations everything else is built from:
 * adding and removing units and buildings, and looking things up.
 *
 * Positions are in tiles. Tile (3, 5) covers x from 3 to 4 and y from 5 to 6,
 * and its middle is (3.5, 5.5). Time is counted in ticks (see TICK_RATE).
 */
import {
  BUILDINGS,
  HOLD,
  START_RESOURCES,
  START_SETTLERS,
  TRADE,
  UNITS,
  WORKPLACES,
  buildingHp,
  type BuildingType,
  type Cost,
  type Resource,
  type TechId,
  type UnitType,
} from './defs';
import type { AiLevel, AiState } from './ai';
import { BERRIES, GRASS, ORE, TREE, generateMap, mapSizeFor, type Point } from './map';

/** Everybody who can be in a match. A match has the first two to four of them. */
export const PLAYER_IDS = [0, 1, 2, 3] as const;
export type PlayerId = (typeof PLAYER_IDS)[number];

/** One entry for each player in the match. Only the ids of those players may be used to look one up. */
export type PerPlayer<T> = T[] & Record<PlayerId, T>;

export type Order =
  /**
   * Nothing to do; fighters take on enemies that come into view. With
   * `sparesBuildings`, after a plain walk, they leave buildings alone, so that
   * a group that was called off does not turn back to the building it was at.
   */
  | { kind: 'idle'; sparesBuildings?: boolean }
  /**
   * Walk to a point. With `attack`, fight whatever comes into view on the way.
   * `flag` is the point the whole group was sent to; each unit has its own spot
   * around it. Missing in matches saved before there were flags. With `hunt`,
   * the group searches the land around the flag when it gets there.
   */
  | { kind: 'move'; x: number; y: number; attack: boolean; flag?: Point; hunt?: boolean }
  /** Fight one enemy. `then` is what comes after that; without it, nothing. */
  | { kind: 'attack'; targetId: number; then?: Order }
  /**
   * Search the land around (x, y) for enemies, and fight all that are found:
   * the group walks from lookout to lookout, `leg` being the next one. When it
   * has seen everything, each unit stands guard at its own `spot`.
   */
  | { kind: 'hunt'; x: number; y: number; spot: Point; leg: number }
  /**
   * Bring in a resource, again and again: walk to the source (`go`), take from
   * it (`work`), carry the load to a drop-off (`return`). The source is a
   * resource tile, or the field or mine with id `fieldId` when that is not 0.
   * With neither (`tile` is -1) it only brings in the load it has.
   */
  | { kind: 'gather'; resource: Resource; tile: number; fieldId: number; phase: 'go' | 'work' | 'return' }
  /** Build or repair a building. */
  | { kind: 'build'; buildingId: number }
  /** Hide in the hold. `resume` is what the settler goes back to when it is let out. */
  | { kind: 'shelter'; buildingId: number; resume: Order };

export interface Unit {
  id: number;
  owner: PlayerId;
  type: UnitType;
  x: number;
  y: number;
  /** Where it was one tick ago, so that drawing can move it smoothly between ticks. */
  px: number;
  py: number;
  hp: number;
  /** Its full health: more than usual for a fighter from a barracks of level 3. */
  maxHp: number;
  /** The direction it looks in, in radians. */
  facing: number;
  order: Order;
  /** The enemy it is fighting right now, or 0. */
  targetId: number;
  /** An enemy it found no way to, or 0. Until the tick `avoidUntil` it does not pick that one again by itself. */
  avoidId: number;
  avoidUntil: number;
  /** Where a fighter without orders stands guard; it returns here after a chase. */
  homeX: number;
  homeY: number;
  /** Ticks until it can strike again. */
  cooldown: number;
  carrying: Resource | null;
  carried: number;
  /** Progress toward the next unit of the resource it is taking, 0 to 1. */
  work: number;
  /** The drop-off building it is walking to, or 0. */
  dropId: number;
  /** What it is doing, for the drawing code and for crowding. */
  action: 'stand' | 'walk' | 'work' | 'fight';

  // The way it is walking. None of this is saved; it is found again after loading.
  path: number[] | null;
  pathIndex: number;
  /** Identifies the goal `path` leads to; another goal needs another path. */
  pathGoal: number;
  pathReached: boolean;
  /** The exact spot at the end of the path. */
  destX: number;
  destY: number;
  /** Ticks in a row in which it could not move. */
  stuck: number;
  /** Tick at which its path to a moving target was last brought up to date. */
  chaseTick: number;
}

export type QueueItem = { kind: 'unit'; unit: UnitType } | { kind: 'tech'; tech: TechId } | { kind: 'era' } | { kind: 'level' };

export interface Building {
  id: number;
  owner: PlayerId;
  type: BuildingType;
  /** Its top-left tile. */
  tx: number;
  ty: number;
  /** 1 when it is built; see LEVEL_UPS. */
  level: number;
  hp: number;
  /** How far construction is, 0 to 1. A building works once this is 1. */
  progress: number;
  /** What it is training or researching; the first item is being worked on. */
  queue: QueueItem[];
  /** Ticks of work done on the first item. */
  queueTicks: number;
  /** Where new units walk to, or -1 for nowhere. */
  rallyX: number;
  rallyY: number;
  /** Ticks until a watchtower or a hold can shoot again. */
  cooldown: number;
  /** The settlers sent to work this field or mine. Some may have left since: ask `fieldWorkers`. */
  workerIds: number[];
  /** The settlers who hide in this hold. While they are inside, they are not in `World.units`. */
  sheltered: Unit[];
}

export interface PlayerStats {
  gathered: number;
  trained: number;
  built: number;
  kills: number;
  lost: number;
}

export interface Player {
  id: PlayerId;
  resources: Record<Resource, number>;
  /** 0 to 3, an index into ERA_NAMES. */
  era: number;
  techs: TechId[];
  pop: number;
  popCap: number;
  /** Multiplier on gathering; the computer opponent's level changes it. */
  gatherBonus: number;
  /** When something of this player's was last hit, and where the attacker was. */
  lastAttackedTick: number;
  lastAttackedX: number;
  lastAttackedY: number;
  stats: PlayerStats;
}

/** Things that happened during a tick. The screen turns them into sound, effects and messages. */
export type GameEvent =
  | { type: 'trained'; owner: PlayerId; unit: UnitType; id: number }
  | { type: 'built'; owner: PlayerId; building: BuildingType; id: number }
  | { type: 'researched'; owner: PlayerId; tech: TechId }
  /** A building has reached its next level. */
  | { type: 'upgraded'; owner: PlayerId; building: BuildingType; id: number; level: number }
  | { type: 'era'; owner: PlayerId; era: number }
  | { type: 'strike'; owner: PlayerId; weapon: 'blade' | 'arrow' | 'cannon'; x0: number; y0: number; x1: number; y1: number }
  | { type: 'death'; owner: PlayerId; building: boolean; x: number; y: number }
  /** `owner` is the player whose unit or building was hit. */
  | { type: 'attacked'; owner: PlayerId; x: number; y: number }
  /** A resource tile ran out and became open land. */
  | { type: 'tile'; tile: number }
  /** A unit is ready but the player has no room for it. */
  | { type: 'crowded'; owner: PlayerId }
  /** A clan has lost its hold and is out, and the match goes on without it. */
  | { type: 'fallen'; owner: PlayerId }
  | { type: 'over'; winner: PlayerId };

export interface World {
  size: number;
  seed: number;
  /** State of the random source (see rng.ts). */
  rngState: number;
  tick: number;
  terrain: Uint8Array;
  amount: Uint16Array;
  units: Unit[];
  buildings: Building[];
  nextId: number;
  players: PerPlayer<Player>;
  /** What each resource is worth at a market now, for every clan (see TRADE). */
  prices: Record<Resource, number>;
  /** The computer opponent of each player; null for a person. */
  ai: PerPlayer<AiState | null>;
  /** The middle of each player's first hold. */
  bases: PerPlayer<Point>;
  winner: PlayerId | -1;

  // Everything below is worked out from the fields above (see `index`).
  /** 1 where nothing can walk: water, resources, buildings. */
  blocked: Uint8Array;
  /** The id of the building on a tile, or 0. */
  occupant: Int32Array;
  unitsById: Map<number, Unit>;
  buildingsById: Map<number, Building>;
  /** What has happened in the tick that is being worked out. */
  events: GameEvent[];
  /** Path searches the current tick can still pay for. */
  pathBudget: number;
}

export interface WorldOptions {
  seed: number;
  /** Left out, the map is as large as the number of players asks for. */
  size?: number;
  /** The corner the first player starts in, 0 to 3. Left out, it is the south-west. */
  corner?: number;
  /** Who plays: one entry for each player, two to four. Null for a person, a level for the computer. */
  ai: ReadonlyArray<AiLevel | null>;
}

function createPlayer(id: PlayerId): Player {
  return {
    id,
    resources: { ...START_RESOURCES },
    era: 0,
    techs: [],
    pop: 0,
    popCap: 0,
    gatherBonus: 1,
    lastAttackedTick: -10000,
    lastAttackedX: 0,
    lastAttackedY: 0,
    stats: { gathered: 0, trained: 0, built: 0, kills: 0, lost: 0 },
  };
}

/** A new match: the map, a hold for each clan and its first settlers. */
export function createWorld(options: WorldOptions, createAi: (level: AiLevel) => AiState): World {
  const ids = PLAYER_IDS.slice(0, options.ai.length);
  const map = generateMap(options.seed, options.size ?? mapSizeFor(ids.length), ids.length, options.corner);
  const tiles = map.size * map.size;
  const world: World = {
    size: map.size,
    seed: options.seed,
    rngState: (options.seed ^ 0x5bd1e995) | 0,
    tick: 0,
    terrain: map.terrain,
    amount: map.amount,
    units: [],
    buildings: [],
    nextId: 1,
    players: ids.map(createPlayer) as PerPlayer<Player>,
    prices: { ...TRADE.prices },
    ai: ids.map(() => null) as PerPlayer<AiState | null>,
    bases: map.bases,
    winner: -1,
    blocked: new Uint8Array(tiles),
    occupant: new Int32Array(tiles),
    unitsById: new Map(),
    buildingsById: new Map(),
    events: [],
    pathBudget: 0,
  };
  index(world);

  for (const id of ids) {
    const base = map.bases[id];
    const hold = addBuilding(world, id, 'hold', base.x - 1, base.y - 1, true);
    // The settlers start in a row on the side of the hold that faces the middle of the map.
    const side = base.y < map.size / 2 ? 1 : -1;
    for (let i = 0; i < START_SETTLERS; i += 1) {
      addUnit(world, id, 'settler', base.x - 1.5 + i + 0.5, base.y + 0.5 + side * 2.5);
    }
    hold.rallyX = -1;
    const level = options.ai[id];
    if (level) {
      const ai = createAi(level);
      world.ai[id] = ai;
      world.players[id].gatherBonus = ai.gatherBonus;
    }
  }
  countPopulation(world);
  return world;
}

/** Rebuilds everything that is worked out from the saved part of a world. */
export function index(world: World): void {
  const tiles = world.size * world.size;
  world.blocked = new Uint8Array(tiles);
  world.occupant = new Int32Array(tiles);
  for (let tile = 0; tile < tiles; tile += 1) {
    if (world.terrain[tile] !== GRASS) world.blocked[tile] = 1;
  }
  world.unitsById = new Map();
  world.buildingsById = new Map();
  for (const unit of world.units) world.unitsById.set(unit.id, unit);
  for (const building of world.buildings) {
    world.buildingsById.set(building.id, building);
    occupy(world, building, building.id);
  }
}

function occupy(world: World, building: Building, id: number): void {
  const size = BUILDINGS[building.type].size;
  for (let y = building.ty; y < building.ty + size; y += 1) {
    for (let x = building.tx; x < building.tx + size; x += 1) {
      const tile = y * world.size + x;
      world.occupant[tile] = id;
      world.blocked[tile] = id !== 0 || world.terrain[tile] !== GRASS ? 1 : 0;
    }
  }
}

export function addUnit(world: World, owner: PlayerId, type: UnitType, x: number, y: number): Unit {
  const unit: Unit = {
    id: world.nextId++,
    owner,
    type,
    x,
    y,
    px: x,
    py: y,
    hp: UNITS[type].hp,
    maxHp: UNITS[type].hp,
    facing: owner === 0 ? -Math.PI / 4 : (Math.PI * 3) / 4,
    order: { kind: 'idle' },
    targetId: 0,
    avoidId: 0,
    avoidUntil: 0,
    homeX: x,
    homeY: y,
    cooldown: 0,
    carrying: null,
    carried: 0,
    work: 0,
    dropId: 0,
    action: 'stand',
    path: null,
    pathIndex: 0,
    pathGoal: -1,
    pathReached: false,
    destX: x,
    destY: y,
    stuck: 0,
    chaseTick: -1000,
  };
  world.units.push(unit);
  world.unitsById.set(unit.id, unit);
  return unit;
}

export function addBuilding(world: World, owner: PlayerId, type: BuildingType, tx: number, ty: number, complete: boolean): Building {
  const def = BUILDINGS[type];
  const building: Building = {
    id: world.nextId++,
    owner,
    type,
    tx,
    ty,
    level: 1,
    // A building site starts with a little health, so that it can be attacked and repaired.
    hp: complete ? def.hp : Math.max(1, Math.round(def.hp * 0.05)),
    progress: complete ? 1 : 0,
    queue: [],
    queueTicks: 0,
    rallyX: -1,
    rallyY: -1,
    cooldown: 0,
    workerIds: [],
    sheltered: [],
  };
  world.buildings.push(building);
  world.buildingsById.set(building.id, building);
  occupy(world, building, building.id);
  return building;
}

/** Takes a building off the map. Units that were heading for it notice by themselves. */
export function removeBuilding(world: World, building: Building): void {
  const at = world.buildings.indexOf(building);
  if (at === -1) return;
  world.buildings.splice(at, 1);
  world.buildingsById.delete(building.id);
  occupy(world, building, 0);
}

export function removeUnit(world: World, unit: Unit): void {
  const at = world.units.indexOf(unit);
  if (at === -1) return;
  world.units.splice(at, 1);
  world.unitsById.delete(unit.id);
}

// ---------------------------------------------------------------------------
// Looking things up

export function tileAt(world: World, x: number, y: number): number {
  return Math.floor(y) * world.size + Math.floor(x);
}

export function inMap(world: World, tx: number, ty: number): boolean {
  return tx >= 0 && ty >= 0 && tx < world.size && ty < world.size;
}

export function buildingCenter(building: Building): Point {
  const half = BUILDINGS[building.type].size / 2;
  return { x: building.tx + half, y: building.ty + half };
}

/** Distance from a point to the nearest edge of a building; 0 inside it. */
export function distanceToBuilding(building: Building, x: number, y: number): number {
  const size = BUILDINGS[building.type].size;
  const dx = Math.max(building.tx - x, 0, x - (building.tx + size));
  const dy = Math.max(building.ty - y, 0, y - (building.ty + size));
  return Math.hypot(dx, dy);
}

export function isComplete(building: Building): boolean {
  return building.progress >= 1;
}

/** Full health of a building at the level it has. */
export function maxHp(building: Building): number {
  return buildingHp(building.type, building.level);
}

/** How many arrows a building shoots at once; 0 when it does not shoot. A hold needs settlers inside for that. */
export function arrowsOf(building: Building): number {
  if (!isComplete(building)) return 0;
  if (building.type === 'watchtower') return 1;
  if (building.type !== 'hold') return 0;
  return Math.min(HOLD.arrows[building.level - 1]!, Math.ceil(building.sheltered.length / HOLD.crew));
}

/** The settlers who work a field or a mine, or are building it to work it next. */
export function fieldWorkers(world: World, field: Building): Unit[] {
  const workers: Unit[] = [];
  for (const id of field.workerIds) {
    const unit = world.unitsById.get(id);
    if (!unit || unit.hp <= 0) continue;
    const { order } = unit;
    if ((order.kind === 'gather' && order.fieldId === field.id) || (order.kind === 'build' && order.buildingId === field.id)) workers.push(unit);
  }
  return workers;
}

/** How many settlers can work a field or a mine at the level it has; 0 for other buildings. */
export function fieldRoom(field: Building): number {
  return WORKPLACES[field.type]?.settlers[field.level - 1] ?? 0;
}

/** Which resource a terrain kind gives, if any. */
export function resourceOfTerrain(terrain: number): Resource | null {
  if (terrain === TREE) return 'wood';
  if (terrain === BERRIES) return 'food';
  if (terrain === ORE) return 'ore';
  return null;
}

/** True when a settler can stand next to this tile: one of its eight neighbors is open. */
export function isExposed(world: World, tile: number): boolean {
  const { size, blocked } = world;
  const x = tile % size;
  const y = (tile - x) / size;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      if (!blocked[ny * size + nx]) return true;
    }
  }
  return false;
}

/**
 * The closest tile to (x, y) that gives `resource`, still has some and can be
 * stood next to, within `reach` tiles. Returns -1 when there is none.
 */
export function nearestResourceTile(world: World, resource: Resource, x: number, y: number, reach: number): number {
  const { size, terrain, amount } = world;
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  let best = -1;
  let bestDistance = Infinity;
  for (let ring = 0; ring <= reach; ring += 1) {
    // Anything in a later ring is at least `ring` tiles away.
    if (best !== -1 && bestDistance <= ring - 1) break;
    for (let ty = cy - ring; ty <= cy + ring; ty += 1) {
      if (ty < 0 || ty >= size) continue;
      const edgeRow = ty === cy - ring || ty === cy + ring;
      for (let tx = cx - ring; tx <= cx + ring; tx += edgeRow ? 1 : ring * 2 || 1) {
        if (tx < 0 || tx >= size) continue;
        const tile = ty * size + tx;
        if (amount[tile] === 0 || resourceOfTerrain(terrain[tile]!) !== resource) continue;
        const distance = Math.hypot(tx + 0.5 - x, ty + 0.5 - y);
        if (distance < bestDistance && isExposed(world, tile)) {
          best = tile;
          bestDistance = distance;
        }
      }
    }
  }
  return best;
}

/** The closest open tile to (x, y), looking up to `reach` tiles away. Returns -1 when there is none. */
export function nearestOpenTile(world: World, x: number, y: number, reach: number = 8): number {
  const { size, blocked } = world;
  const cx = Math.min(size - 1, Math.max(0, Math.floor(x)));
  const cy = Math.min(size - 1, Math.max(0, Math.floor(y)));
  let best = -1;
  let bestDistance = Infinity;
  for (let ring = 0; ring <= reach; ring += 1) {
    if (best !== -1 && bestDistance <= ring - 1) break;
    for (let ty = cy - ring; ty <= cy + ring; ty += 1) {
      if (ty < 0 || ty >= size) continue;
      const edgeRow = ty === cy - ring || ty === cy + ring;
      for (let tx = cx - ring; tx <= cx + ring; tx += edgeRow ? 1 : ring * 2 || 1) {
        if (tx < 0 || tx >= size) continue;
        const tile = ty * size + tx;
        if (blocked[tile]) continue;
        const distance = Math.hypot(tx + 0.5 - x, ty + 0.5 - y);
        if (distance < bestDistance) {
          best = tile;
          bestDistance = distance;
        }
      }
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Resources and population

export function canAfford(player: Player, cost: Cost): boolean {
  return (
    player.resources.food >= (cost.food ?? 0) &&
    player.resources.wood >= (cost.wood ?? 0) &&
    player.resources.ore >= (cost.ore ?? 0)
  );
}

export function pay(player: Player, cost: Cost): void {
  player.resources.food -= cost.food ?? 0;
  player.resources.wood -= cost.wood ?? 0;
  player.resources.ore -= cost.ore ?? 0;
}

export function refund(player: Player, cost: Cost, share: number = 1): void {
  player.resources.food += Math.floor((cost.food ?? 0) * share);
  player.resources.wood += Math.floor((cost.wood ?? 0) * share);
  player.resources.ore += Math.floor((cost.ore ?? 0) * share);
}

/** How much of `get` a market gives for one lot of `give` now. */
export function tradeReturn(world: World, give: Resource, get: Resource): number {
  return Math.round((TRADE.lot * TRADE.share * world.prices[give]) / world.prices[get]);
}

/** The players who are still in the match: those with a hold. */
export function standing(world: World): PlayerId[] {
  return PLAYER_IDS.filter((id) => world.buildings.some((building) => building.owner === id && building.type === 'hold'));
}

/** The most people a clan can have, however many huts it builds. */
export function popLimit(world: World, id: PlayerId): number {
  const hold = world.buildings.find((building) => building.owner === id && building.type === 'hold');
  return HOLD.popLimit[(hold?.level ?? 1) - 1]!;
}

/** Brings `pop` and `popCap` of all players up to date. */
export function countPopulation(world: World): void {
  for (const player of world.players) {
    player.pop = 0;
    player.popCap = 0;
  }
  for (const unit of world.units) {
    if (unit.hp > 0) world.players[unit.owner].pop += UNITS[unit.type].pop;
  }
  for (const building of world.buildings) {
    for (const unit of building.sheltered) world.players[unit.owner].pop += UNITS[unit.type].pop;
    if (isComplete(building) && building.hp > 0) world.players[building.owner].popCap += BUILDINGS[building.type].pop;
  }
  for (const player of world.players) player.popCap = Math.min(popLimit(world, player.id), player.popCap);
}

/** Room that units in training will take up once they are ready. */
export function queuedPopulation(world: World, owner: PlayerId): number {
  let total = 0;
  for (const building of world.buildings) {
    if (building.owner !== owner) continue;
    for (const item of building.queue) {
      if (item.kind === 'unit') total += UNITS[item.unit].pop;
    }
  }
  return total;
}
