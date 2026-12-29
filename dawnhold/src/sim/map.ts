/**
 * The valley: a square grid of tiles, and the generator that fills it.
 *
 * The generator paints every feature once for each corner that can have a clan:
 * where it was asked to, and turned around the middle of the map. Two clans
 * share a map of two equal halves; three or four share one of four equal
 * quarters, and with three clans one quarter has nobody in it. All clans
 * therefore get exactly the same land, and no seed can be unfair.
 */
import { NODE_AMOUNT } from './defs';
import { nextRandom } from './rng';
import type { PerPlayer } from './world';

export const GRASS = 0;
export const WATER = 1;
export const TREE = 2;
export const BERRIES = 3;
export const ORE = 4;

export const DEFAULT_MAP_SIZE = 64;

/** The more clans, the larger the map: each has about as much land as in a match of two. */
export function mapSizeFor(clans: number): number {
  return clans <= 2 ? DEFAULT_MAP_SIZE : clans === 3 ? 80 : 96;
}

/** Tiles around a base that the generator keeps free. */
const BASE_CLEARING = 4;

export interface Point {
  x: number;
  y: number;
}

export interface GeneratedMap {
  size: number;
  /** One of GRASS, WATER, TREE, BERRIES, ORE per tile, row by row. */
  terrain: Uint8Array;
  /** What is left in a resource tile. */
  amount: Uint16Array;
  /** The tile in the middle of each clan's hold. */
  bases: PerPlayer<Point>;
}

/** How much a resource tile of this kind holds when it is new. */
export function fullAmount(terrain: number): number {
  if (terrain === TREE) return NODE_AMOUNT.tree;
  if (terrain === BERRIES) return NODE_AMOUNT.berries;
  if (terrain === ORE) return NODE_AMOUNT.ore;
  return 0;
}

/** `corner` is where the first player starts: 0 to 3 quarter turns from the south-west. */
export function generateMap(seed: number, size: number = DEFAULT_MAP_SIZE, clans: number = 2, corner: number = 0): GeneratedMap {
  // A seed can produce a map where water or forest cuts the clans off from each
  // other. Such a map is thrown away and the next seed is tried.
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const map = paintMap((seed + attempt * 7919) | 0, size, clans, corner, false);
    if (isPlayable(map)) return map;
  }
  return paintMap(seed | 0, size, clans, corner, true);
}

/** `plain` leaves out everything but the resources next to the bases; such a map is always playable. */
function paintMap(seed: number, size: number, clans: number, corner: number, plain: boolean): GeneratedMap {
  const source = { rngState: seed };
  const random = () => nextRandom(source);
  const between = (low: number, high: number) => low + Math.floor(random() * (high - low + 1));

  const terrain = new Uint8Array(size * size);
  const amount = new Uint16Array(size * size);
  const inset = Math.max(5, Math.round(size * 0.15));
  /** Turns a tile by a quarter of a circle around the middle of the map. */
  const quarter = ({ x, y }: Point): Point => ({ x: size - 1 - y, y: x });
  /** A tile and its twins: the same place as seen from each corner that can have a clan. */
  const twins = (tile: Point): Point[] => {
    const next = quarter(tile);
    const across = quarter(next);
    return clans === 2 ? [tile, across] : [tile, across, next, quarter(across)];
  };
  let first: Point = { x: inset, y: size - 1 - inset };
  for (let turns = corner; turns > 0; turns -= 1) first = quarter(first);
  // The corners in the order the players get them: the second player is always across from the first.
  const corners = twins(first);
  const home = corners[0]!;

  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < size && y < size;
  const baseDistance = (x: number, y: number) => Math.min(...corners.map((corner) => Math.hypot(x - corner.x, y - corner.y)));
  const inClearing = (x: number, y: number) => corners.some((corner) => Math.max(Math.abs(x - corner.x), Math.abs(y - corner.y)) <= BASE_CLEARING);
  const free = (x: number, y: number) => inside(x, y) && terrain[y * size + x] === GRASS && !inClearing(x, y);

  /** Sets a tile and its twins. */
  const paint = (x: number, y: number, kind: number) => {
    for (const twin of twins({ x, y })) {
      terrain[twin.y * size + twin.x] = kind;
      amount[twin.y * size + twin.x] = fullAmount(kind);
    }
  };

  /** Grows an irregular patch of `count` tiles from a starting tile. */
  const patch = (cx: number, cy: number, count: number, kind: number, allowed: (x: number, y: number) => boolean) => {
    if (!free(cx, cy) || !allowed(cx, cy)) return 0;
    const cells: Point[] = [{ x: cx, y: cy }];
    paint(cx, cy, kind);
    for (let tries = count * 24; cells.length < count && tries > 0; tries -= 1) {
      const from = cells[Math.floor(random() * cells.length)]!;
      const direction = Math.floor(random() * 4);
      const x = from.x + (direction === 0 ? 1 : direction === 1 ? -1 : 0);
      const y = from.y + (direction === 2 ? 1 : direction === 3 ? -1 : 0);
      if (!free(x, y) || !allowed(x, y)) continue;
      paint(x, y, kind);
      cells.push({ x, y });
    }
    return cells.length;
  };

  const anywhere = () => ({ x: between(1, size - 2), y: between(1, size - 2) });
  const farFromBases = (distance: number) => (x: number, y: number) => baseDistance(x, y) >= distance;

  if (!plain) {
    // Lakes first: everything else goes around them.
    for (let i = between(2, 3); i > 0; i -= 1) {
      const at = anywhere();
      patch(at.x, at.y, between(10, 26), WATER, farFromBases(size * 0.2));
    }
  }

  // Each base gets wood, berries and ore within a short walk, in three
  // different directions.
  const turn = random() * Math.PI * 2;
  const near = (angle: number, distance: number): Point => ({
    x: Math.round(home.x + Math.cos(angle) * distance),
    y: Math.round(home.y + Math.sin(angle) * distance),
  });
  const third = (Math.PI * 2) / 3;
  const place = (angle: number, distance: number, count: number, kind: number) => {
    // If the spot is taken or off the map, try a little further round.
    for (let step = 0; step < 12; step += 1) {
      const at = near(angle + step * 0.5, distance);
      if (patch(at.x, at.y, count, kind, () => true) >= Math.min(count, 3)) return;
    }
  };
  place(turn, BASE_CLEARING + 4, 26, TREE);
  place(turn + third + (random() - 0.5) * 0.5, BASE_CLEARING + 2, 6, BERRIES);
  place(turn + 2 * third + (random() - 0.5) * 0.5, BASE_CLEARING + 3, 6, ORE);

  if (!plain) {
    // How many of each, for as many per tile as on a default map for two: more twins need fewer originals.
    const scale = ((size * size) / (DEFAULT_MAP_SIZE * DEFAULT_MAP_SIZE)) * (2 / corners.length);
    for (let i = Math.round(between(7, 9) * scale); i > 0; i -= 1) {
      const at = anywhere();
      patch(at.x, at.y, between(14, 42), TREE, farFromBases(BASE_CLEARING + 4));
    }
    for (let i = Math.round(2 * scale); i > 0; i -= 1) {
      const at = anywhere();
      patch(at.x, at.y, between(4, 5), BERRIES, farFromBases(size * 0.2));
    }
    for (let i = Math.round(2 * scale); i > 0; i -= 1) {
      const at = anywhere();
      patch(at.x, at.y, between(4, 6), ORE, farFromBases(size * 0.2));
    }
    // The richest ore is in the middle of the map, the same distance from all clans.
    const middle = Math.floor(size / 2);
    patch(middle - 1, middle - between(1, 3), 5, ORE, () => true);
    // Single trees, so that open land does not look mown.
    for (let i = Math.round(24 * scale); i > 0; i -= 1) {
      const at = anywhere();
      if (free(at.x, at.y) && baseDistance(at.x, at.y) > BASE_CLEARING + 3) paint(at.x, at.y, TREE);
    }
  }

  return { size, terrain, amount, bases: corners.slice(0, clans) as PerPlayer<Point> };
}

/**
 * True when a settler can walk from one hold to every other, a good part of the
 * map is open land, and each kind of resource can be reached near the base.
 */
function isPlayable(map: GeneratedMap): boolean {
  const { size, terrain, bases } = map;
  const reached = new Uint8Array(size * size);
  const queue = new Int32Array(size * size);
  let head = 0;
  let tail = 0;
  const start = bases[0].y * size + bases[0].x;
  reached[start] = 1;
  queue[tail++] = start;
  let open = 0;
  while (head < tail) {
    const tile = queue[head++]!;
    open += 1;
    const x = tile % size;
    const y = (tile - x) / size;
    if (x > 0) visit(tile - 1);
    if (x < size - 1) visit(tile + 1);
    if (y > 0) visit(tile - size);
    if (y < size - 1) visit(tile + size);
  }
  function visit(tile: number) {
    if (reached[tile] || terrain[tile] !== GRASS) return;
    reached[tile] = 1;
    queue[tail++] = tile;
  }

  if (bases.some((base) => !reached[base.y * size + base.x])) return false;
  if (open < size * size * 0.5) return false;

  // A resource counts when it is close to the base and open land touches it.
  const found = new Set<number>();
  const reach = 12;
  for (let y = Math.max(1, bases[0].y - reach); y <= Math.min(size - 2, bases[0].y + reach); y += 1) {
    for (let x = Math.max(1, bases[0].x - reach); x <= Math.min(size - 2, bases[0].x + reach); x += 1) {
      const tile = y * size + x;
      const kind = terrain[tile]!;
      if (kind === GRASS || kind === WATER) continue;
      if (reached[tile - 1] || reached[tile + 1] || reached[tile - size] || reached[tile + size]) found.add(kind);
    }
  }
  return found.has(TREE) && found.has(BERRIES) && found.has(ORE);
}
