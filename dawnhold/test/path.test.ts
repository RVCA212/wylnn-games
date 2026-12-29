import { describe, expect, it } from 'vitest';
import { corridorClear, findPath, lineClear, type Goal } from '../src/sim/path';

const SIZE = 10;
const at = (x: number, y: number) => y * SIZE + x;
const point = (x: number, y: number): Goal => ({ x0: x, y0: y, x1: x, y1: y, adjacent: false });

function grid(...walls: Array<[number, number]>): Uint8Array {
  const blocked = new Uint8Array(SIZE * SIZE);
  for (const [x, y] of walls) blocked[at(x, y)] = 1;
  return blocked;
}

function length(path: number[], start: number): number {
  let total = 0;
  let previous = start;
  for (const tile of path) {
    const dx = Math.abs((tile % SIZE) - (previous % SIZE));
    const dy = Math.abs(Math.floor(tile / SIZE) - Math.floor(previous / SIZE));
    expect(Math.max(dx, dy)).toBe(1);
    total += dx + dy === 2 ? Math.SQRT2 : 1;
    previous = tile;
  }
  return total;
}

describe('findPath', () => {
  it('goes straight across open land', () => {
    const result = findPath(SIZE, grid(), at(1, 1), point(6, 1));
    expect(result.reached).toBe(true);
    expect(result.path).toEqual([at(2, 1), at(3, 1), at(4, 1), at(5, 1), at(6, 1)]);
  });

  it('uses diagonals', () => {
    const result = findPath(SIZE, grid(), at(0, 0), point(4, 4));
    expect(result.path).toHaveLength(4);
    expect(length(result.path, at(0, 0))).toBeCloseTo(4 * Math.SQRT2);
  });

  it('returns an empty path when it starts at the goal', () => {
    expect(findPath(SIZE, grid(), at(3, 3), point(3, 3))).toMatchObject({ path: [], reached: true });
  });

  it('walks around a wall', () => {
    const wall: Array<[number, number]> = [];
    for (let y = 0; y < 8; y += 1) wall.push([5, y]);
    const blocked = grid(...wall);
    const result = findPath(SIZE, blocked, at(2, 2), point(8, 2));
    expect(result.reached).toBe(true);
    for (const tile of result.path) expect(blocked[tile]).toBe(0);
    expect(result.path).toContain(at(5, 8));
    expect(result.path[result.path.length - 1]).toBe(at(8, 2));
  });

  it('does not cut the corner of a blocked tile', () => {
    // From (1,1) to (2,2) with (2,1) blocked: the diagonal step would clip the corner.
    const result = findPath(SIZE, grid([2, 1]), at(1, 1), point(2, 2));
    expect(result.path).toEqual([at(1, 2), at(2, 2)]);
  });

  it('does not squeeze between two tiles that touch at a corner', () => {
    const result = findPath(SIZE, grid([2, 1], [1, 2]), at(1, 1), point(2, 2));
    expect(result.reached).toBe(true);
    expect(result.path.length).toBeGreaterThan(2);
  });

  it('stops next to a blocked tile when asked for a neighbor', () => {
    const blocked = grid([6, 4]);
    const result = findPath(SIZE, blocked, at(1, 4), { x0: 6, y0: 4, x1: 6, y1: 4, adjacent: true });
    expect(result.reached).toBe(true);
    const end = result.path[result.path.length - 1]!;
    expect(blocked[end]).toBe(0);
    expect(Math.max(Math.abs((end % SIZE) - 6), Math.abs(Math.floor(end / SIZE) - 4))).toBe(1);
  });

  it('is already there when it stands next to the rectangle', () => {
    const blocked = grid([4, 4], [5, 4], [4, 5], [5, 5]);
    const result = findPath(SIZE, blocked, at(3, 3), { x0: 4, y0: 4, x1: 5, y1: 5, adjacent: true });
    expect(result).toMatchObject({ path: [], reached: true });
  });

  it('leads as close as it can when the goal is walled in', () => {
    const blocked = grid([6, 5], [8, 5], [7, 4], [7, 6], [6, 4], [8, 4], [6, 6], [8, 6]);
    const result = findPath(SIZE, blocked, at(1, 5), point(7, 5));
    expect(result.reached).toBe(false);
    const end = result.path[result.path.length - 1]!;
    expect(end % SIZE).toBe(5);
    expect(Math.floor(end / SIZE)).toBe(5);
  });

  it('can leave a blocked tile it starts on', () => {
    const result = findPath(SIZE, grid([3, 3]), at(3, 3), point(6, 3));
    expect(result.reached).toBe(true);
  });

  it('gives the same answer when asked twice', () => {
    const blocked = grid([4, 2], [4, 3], [4, 4], [4, 5]);
    const first = findPath(SIZE, blocked, at(1, 3), point(8, 4));
    const second = findPath(SIZE, blocked, at(1, 3), point(8, 4));
    expect(second.path).toEqual(first.path);
  });
});

describe('lineClear', () => {
  it('is true across open land and false through a wall', () => {
    expect(lineClear(SIZE, grid(), 0.5, 0.5, 8.5, 6.5)).toBe(true);
    expect(lineClear(SIZE, grid([4, 3]), 0.5, 3.5, 8.5, 3.5)).toBe(false);
    expect(lineClear(SIZE, grid([4, 3]), 0.5, 4.5, 8.5, 4.5)).toBe(true);
  });

  it('ignores the tile it starts in and refuses a blocked end', () => {
    expect(lineClear(SIZE, grid([1, 1]), 1.5, 1.5, 4.5, 1.5)).toBe(true);
    expect(lineClear(SIZE, grid([4, 1]), 1.5, 1.5, 4.5, 1.5)).toBe(false);
  });

  it('does not pass through the corner between two blocked tiles', () => {
    expect(lineClear(SIZE, grid([2, 1], [1, 2]), 1.5, 1.5, 2.5, 2.5)).toBe(false);
    expect(lineClear(SIZE, grid([2, 1]), 1.5, 1.5, 2.5, 2.5)).toBe(false);
    expect(lineClear(SIZE, grid(), 1.5, 1.5, 2.5, 2.5)).toBe(true);
  });

  it('refuses a line that leaves the map', () => {
    expect(lineClear(SIZE, grid(), 5.5, 5.5, 12, 5.5)).toBe(false);
  });

  it('works in every direction', () => {
    const blocked = grid([5, 5]);
    for (const [x, y] of [[2.5, 5.5], [8.5, 5.5], [5.5, 2.5], [5.5, 8.5], [2.5, 2.5], [8.5, 8.5], [2.5, 8.5], [8.5, 2.5]] as const) {
      expect(lineClear(SIZE, blocked, x, y, 11 - x, 11 - y)).toBe(false);
      expect(lineClear(SIZE, grid(), x, y, 11 - x, 11 - y)).toBe(true);
    }
  });
});

describe('corridorClear', () => {
  it('needs room on both sides of the line', () => {
    // A line along the edge of a blocked tile: clear in the middle, not for a body.
    const blocked = grid([4, 3]);
    expect(lineClear(SIZE, blocked, 0.5, 4.1, 8.5, 4.1)).toBe(true);
    expect(corridorClear(SIZE, blocked, 0.5, 4.1, 8.5, 4.1, 0.25)).toBe(false);
    expect(corridorClear(SIZE, blocked, 0.5, 4.5, 8.5, 4.5, 0.25)).toBe(true);
  });
});
