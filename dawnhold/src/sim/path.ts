/**
 * Finding a way across the tile grid.
 *
 * `findPath` is A* over the eight neighbors of a tile. It never cuts the corner
 * of a blocked tile, so a path that works for the middle of a unit also works
 * for its body. `lineClear` answers whether a unit can walk straight from one
 * point to another; the movement code uses it to skip the zigzag of a grid path.
 */

/** Where a path should end, as a rectangle of tiles with inclusive edges. */
export interface Goal {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** True to stop on a tile next to the rectangle (a tree, a building), false to stop inside it. */
  adjacent: boolean;
}

export interface PathResult {
  /** Tiles to walk through, in order, without the tile the path starts on. */
  path: number[];
  /** False when the goal cannot be reached; the path then leads as close as possible. */
  reached: boolean;
  /** Tiles the search looked at: a measure of how much work it was. */
  expanded: number;
}

const SQRT2 = Math.SQRT2;

// Scratch memory, reused by every search on a map of the same size. A tile's
// entries are valid only when its stamp is the number of the current search.
let scratchTiles = 0;
let cost = new Float32Array(0);
let parent = new Int32Array(0);
let opened = new Uint32Array(0);
let closed = new Uint32Array(0);
let search = 0;

// A binary heap of tiles ordered by estimated total cost.
const heapTile: number[] = [];
const heapScore: number[] = [];

function push(tile: number, score: number): void {
  let index = heapTile.length;
  heapTile.push(tile);
  heapScore.push(score);
  while (index > 0) {
    const up = (index - 1) >> 1;
    if (heapScore[up]! <= score) break;
    heapTile[index] = heapTile[up]!;
    heapScore[index] = heapScore[up]!;
    index = up;
  }
  heapTile[index] = tile;
  heapScore[index] = score;
}

function pop(): number {
  const top = heapTile[0]!;
  const tile = heapTile.pop()!;
  const score = heapScore.pop()!;
  const length = heapTile.length;
  if (length > 0) {
    let index = 0;
    for (;;) {
      let child = index * 2 + 1;
      if (child >= length) break;
      if (child + 1 < length && heapScore[child + 1]! < heapScore[child]!) child += 1;
      if (heapScore[child]! >= score) break;
      heapTile[index] = heapTile[child]!;
      heapScore[index] = heapScore[child]!;
      index = child;
    }
    heapTile[index] = tile;
    heapScore[index] = score;
  }
  return top;
}

/** Walking distance from a tile to the goal if nothing were in the way. Zero means "this tile is a goal". */
function estimate(x: number, y: number, goal: Goal): number {
  const dx = x < goal.x0 ? goal.x0 - x : x > goal.x1 ? x - goal.x1 : 0;
  const dy = y < goal.y0 ? goal.y0 - y : y > goal.y1 ? y - goal.y1 : 0;
  if (goal.adjacent) {
    // Inside the rectangle is not a place to stand; next to it is.
    if (dx === 0 && dy === 0) return 1;
    if (dx <= 1 && dy <= 1) return 0;
    return dx + dy + (SQRT2 - 2) * Math.min(dx, dy) - SQRT2;
  }
  return dx + dy + (SQRT2 - 2) * Math.min(dx, dy);
}

/**
 * The shortest path from tile `start` to `goal` on a square map of `size`
 * tiles a side. `blocked[tile]` is non-zero where nothing can walk. The start
 * tile may be blocked (a unit can be caught inside a new building); it is left
 * all the same.
 */
export function findPath(size: number, blocked: Uint8Array, start: number, goal: Goal, limit: number = size * size): PathResult {
  const tiles = size * size;
  if (scratchTiles !== tiles) {
    scratchTiles = tiles;
    cost = new Float32Array(tiles);
    parent = new Int32Array(tiles);
    opened = new Uint32Array(tiles);
    closed = new Uint32Array(tiles);
    search = 0;
  }
  search += 1;
  heapTile.length = 0;
  heapScore.length = 0;

  const startX = start % size;
  const startY = (start - startX) / size;
  let best = start;
  let bestEstimate = estimate(startX, startY, goal);
  if (bestEstimate === 0) return { path: [], reached: true, expanded: 0 };

  cost[start] = 0;
  parent[start] = -1;
  opened[start] = search;
  push(start, bestEstimate);

  let expanded = 0;
  let end = -1;
  while (heapTile.length > 0 && expanded < limit) {
    const tile = pop();
    if (closed[tile] === search) continue;
    closed[tile] = search;
    expanded += 1;

    const x = tile % size;
    const y = (tile - x) / size;
    const remaining = estimate(x, y, goal);
    if (remaining === 0) {
      end = tile;
      break;
    }
    if (remaining < bestEstimate) {
      bestEstimate = remaining;
      best = tile;
    }

    const here = cost[tile]!;
    const west = x > 0 && !blocked[tile - 1];
    const east = x < size - 1 && !blocked[tile + 1];
    const north = y > 0 && !blocked[tile - size];
    const south = y < size - 1 && !blocked[tile + size];
    if (west) relax(tile - 1, x - 1, y, here + 1, tile);
    if (east) relax(tile + 1, x + 1, y, here + 1, tile);
    if (north) relax(tile - size, x, y - 1, here + 1, tile);
    if (south) relax(tile + size, x, y + 1, here + 1, tile);
    // Diagonal steps need both tiles beside them free: no squeezing past corners.
    if (north && west && !blocked[tile - size - 1]) relax(tile - size - 1, x - 1, y - 1, here + SQRT2, tile);
    if (north && east && !blocked[tile - size + 1]) relax(tile - size + 1, x + 1, y - 1, here + SQRT2, tile);
    if (south && west && !blocked[tile + size - 1]) relax(tile + size - 1, x - 1, y + 1, here + SQRT2, tile);
    if (south && east && !blocked[tile + size + 1]) relax(tile + size + 1, x + 1, y + 1, here + SQRT2, tile);
  }

  function relax(tile: number, x: number, y: number, next: number, from: number): void {
    if (closed[tile] === search) return;
    if (opened[tile] === search && cost[tile]! <= next) return;
    opened[tile] = search;
    cost[tile] = next;
    parent[tile] = from;
    push(tile, next + estimate(x, y, goal));
  }

  const reached = end !== -1;
  const path: number[] = [];
  for (let tile = reached ? end : best; tile !== start && tile !== -1; tile = parent[tile]!) path.push(tile);
  path.reverse();
  return { path, reached, expanded };
}

/**
 * True when the straight line from (x0, y0) to (x1, y1), in tile units, only
 * crosses tiles that can be walked on. The tile the line starts in is not
 * looked at. A line that passes exactly through the corner between two tiles
 * needs both of them free.
 */
export function lineClear(size: number, blocked: Uint8Array, x0: number, y0: number, x1: number, y1: number): boolean {
  let tx = Math.floor(x0);
  let ty = Math.floor(y0);
  const endX = Math.floor(x1);
  const endY = Math.floor(y1);
  if (endX < 0 || endY < 0 || endX >= size || endY >= size) return false;

  const dx = x1 - x0;
  const dy = y1 - y0;
  const stepX = dx > 0 ? 1 : -1;
  const stepY = dy > 0 ? 1 : -1;
  // How far along the line (0 to 1) one whole tile is, and where the next tile edge is.
  const perTileX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const perTileY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  let nextX = dx !== 0 ? (dx > 0 ? tx + 1 - x0 : x0 - tx) * perTileX : Infinity;
  let nextY = dy !== 0 ? (dy > 0 ? ty + 1 - y0 : y0 - ty) * perTileY : Infinity;

  for (let guard = size * 4; (tx !== endX || ty !== endY) && guard > 0; guard -= 1) {
    if (Math.abs(nextX - nextY) < 1e-9) {
      const sideA = ty * size + tx + stepX;
      const sideB = (ty + stepY) * size + tx;
      tx += stepX;
      ty += stepY;
      nextX += perTileX;
      nextY += perTileY;
      if (tx < 0 || ty < 0 || tx >= size || ty >= size) return false;
      if (blocked[sideA] || blocked[sideB]) return false;
    } else if (nextX < nextY) {
      tx += stepX;
      nextX += perTileX;
    } else {
      ty += stepY;
      nextY += perTileY;
    }
    if (tx < 0 || ty < 0 || tx >= size || ty >= size) return false;
    if (blocked[ty * size + tx]) return false;
  }
  return true;
}

/**
 * `lineClear` for something with a body: two parallel lines, `half` tiles to
 * each side of the middle, both have to be clear.
 */
export function corridorClear(
  size: number,
  blocked: Uint8Array,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  half: number,
): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const length = Math.hypot(dx, dy);
  if (length < 1e-6) return true;
  const sideX = (-dy / length) * half;
  const sideY = (dx / length) * half;
  return (
    lineClear(size, blocked, x0 + sideX, y0 + sideY, x1 + sideX, y1 + sideY) &&
    lineClear(size, blocked, x0 - sideX, y0 - sideY, x1 - sideX, y1 - sideY)
  );
}
