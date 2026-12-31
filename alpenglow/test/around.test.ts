import type { LeaderboardEntry } from '@wylnn/sdk';
import { describe, expect, it } from 'vitest';
import { around } from '../src/ui/around';

const entry = (rank: number, you = false): LeaderboardEntry => ({ rank, name: `Rider${rank}`, you, result: { score: 20_000 - rank * 100 }, total: null });
/** What Wylnn answers for a list with so many riders, when the player is at `place`. */
const list = (riders: number, place: number | null) => ({
  entries: Array.from({ length: Math.min(10, riders) }, (_, i) => entry(i + 1, i + 1 === place)),
  you: place === null ? null : entry(place, true),
});
const ranks = (riders: number, place: number | null): number[] => around(list(riders, place)).map(({ rank }) => rank);

describe('the riders next to the player', () => {
  it('are the one before and the one after', () => {
    expect(ranks(10, 4)).toEqual([3, 4, 5]);
    expect(around(list(10, 4)).map(({ you }) => you)).toEqual([false, true, false]);
  });

  it('are missing at the ends of the list', () => {
    expect(ranks(5, 1)).toEqual([1, 2]);
    expect(ranks(5, 5)).toEqual([4, 5]);
    expect(ranks(1, 1)).toEqual([1]);
  });

  it('are only those that Wylnn tells about', () => {
    expect(ranks(40, 10)).toEqual([9, 10]);
    expect(ranks(40, 11)).toEqual([10, 11]);
    expect(ranks(40, 27)).toEqual([27]);
  });

  it('are nobody without a place', () => {
    expect(ranks(40, null)).toEqual([]);
  });
});
