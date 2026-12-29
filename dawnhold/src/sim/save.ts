/**
 * Turning a match into plain data for save data, and back.
 *
 * The map is stored as runs of equal tiles and only resource tiles that have
 * been worked on are listed with what they have left, so a saved match is a
 * small part of the 1 MB a game may keep.
 */
import { TRADE, UNITS, type Resource } from './defs';
import { fullAmount } from './map';
import { PLAYER_IDS, index, type Building, type PerPlayer, type Player, type Unit, type World } from './world';
import type { AiState } from './ai';
import type { Point } from './map';
import type { Vision } from './vision';

export const SAVE_VERSION = 1;

export interface SavedMatch {
  version: number;
  size: number;
  seed: number;
  rngState: number;
  tick: number;
  /** Pairs of (how many tiles, which terrain). */
  terrain: number[];
  /** Pairs of (tile, amount) for resource tiles that are no longer full. */
  amounts: number[];
  /** Pairs of (how many tiles, explored or not). */
  explored: number[];
  units: Unit[];
  buildings: Building[];
  nextId: number;
  players: PerPlayer<Player>;
  /** Missing in matches saved before there were markets. */
  prices?: Record<Resource, number>;
  ai: PerPlayer<AiState | null>;
  bases: PerPlayer<Point>;
}

function toRuns(values: Uint8Array): number[] {
  const runs: number[] = [];
  let at = 0;
  while (at < values.length) {
    const value = values[at]!;
    let length = 1;
    while (at + length < values.length && values[at + length] === value) length += 1;
    runs.push(length, value);
    at += length;
  }
  return runs;
}

function fromRuns(runs: number[], length: number): Uint8Array | null {
  const values = new Uint8Array(length);
  let at = 0;
  for (let i = 0; i + 1 < runs.length; i += 2) {
    const count = runs[i]!;
    if (!Number.isInteger(count) || count < 1 || at + count > length) return null;
    values.fill(runs[i + 1]!, at, at + count);
    at += count;
  }
  return at === length ? values : null;
}

export function saveMatch(world: World, vision: Vision): SavedMatch {
  const amounts: number[] = [];
  for (let tile = 0; tile < world.amount.length; tile += 1) {
    if (world.amount[tile] !== fullAmount(world.terrain[tile]!)) amounts.push(tile, world.amount[tile]!);
  }
  return {
    version: SAVE_VERSION,
    size: world.size,
    seed: world.seed,
    rngState: world.rngState,
    tick: world.tick,
    terrain: toRuns(world.terrain),
    amounts,
    explored: toRuns(vision.explored),
    // Paths are left out: units find them again.
    units: world.units.map((unit) => ({ ...unit, path: null, pathGoal: -1, pathIndex: 0 })),
    buildings: world.buildings,
    nextId: world.nextId,
    players: world.players,
    prices: world.prices,
    ai: world.ai,
    bases: world.bases,
  };
}

/**
 * The match and what the player had explored, from what `saveMatch` returned
 * (after a trip through JSON). Null when the data is not a match this version
 * can continue; the game then starts a new one.
 */
export function loadMatch(data: unknown): { world: World; explored: Uint8Array } | null {
  try {
    const saved = data as SavedMatch;
    if (!saved || saved.version !== SAVE_VERSION || !Number.isInteger(saved.size) || saved.size < 16 || saved.size > 128) return null;
    const tiles = saved.size * saved.size;
    const terrain = fromRuns(saved.terrain, tiles);
    const explored = fromRuns(saved.explored, tiles);
    if (!terrain || !explored) return null;
    if (!Array.isArray(saved.units) || !Array.isArray(saved.buildings) || !Array.isArray(saved.players)) return null;
    const clans = saved.players.length;
    if (clans < 2 || clans > PLAYER_IDS.length || saved.ai.length !== clans || saved.bases.length !== clans) return null;

    const amount = new Uint16Array(tiles);
    for (let tile = 0; tile < tiles; tile += 1) amount[tile] = fullAmount(terrain[tile]!);
    for (let i = 0; i + 1 < saved.amounts.length; i += 2) {
      const tile = saved.amounts[i]!;
      if (tile >= 0 && tile < tiles) amount[tile] = saved.amounts[i + 1]!;
    }

    const world: World = {
      size: saved.size,
      seed: saved.seed,
      rngState: saved.rngState,
      tick: saved.tick,
      terrain,
      amount,
      units: saved.units,
      buildings: saved.buildings,
      nextId: saved.nextId,
      players: saved.players,
      prices: saved.prices ?? { ...TRADE.prices },
      ai: saved.ai,
      bases: saved.bases,
      winner: -1,
      blocked: new Uint8Array(0),
      occupant: new Int32Array(0),
      unitsById: new Map(),
      buildingsById: new Map(),
      events: [],
      pathBudget: 0,
    };
    for (const unit of world.units) {
      if (typeof unit.x !== 'number' || typeof unit.y !== 'number' || !unit.order) return null;
      unit.path = null;
      // Matches saved before fighters gave up on enemies they cannot get to.
      unit.avoidId ??= 0;
      unit.avoidUntil ??= 0;
      // Matches saved when cannons were still siege rams, which had more health.
      // They, and all from before a barracks had levels, have the usual full health.
      unit.maxHp ??= UNITS[unit.type].hp;
      unit.hp = Math.min(unit.hp, unit.maxHp);
    }
    for (const building of world.buildings) {
      if (building.tx < 0 || building.ty < 0 || building.tx >= saved.size || building.ty >= saved.size) return null;
      // Matches saved before buildings had levels: a field had one settler at most.
      const old = building as Building & { workerId?: number };
      building.level ??= 1;
      building.workerIds ??= old.workerId ? [old.workerId] : [];
      delete old.workerId;
      // Matches saved before settlers could hide in the hold.
      building.sheltered ??= [];
      for (const unit of building.sheltered) unit.maxHp ??= UNITS[unit.type].hp;
    }
    index(world);
    return { world, explored };
  } catch {
    return null;
  }
}
