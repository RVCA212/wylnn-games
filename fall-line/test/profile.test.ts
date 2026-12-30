import { describe, expect, it } from 'vitest';
import { FIELD, around, fieldOf, rankOf } from '../src/sim/field';
import { bank, medalOf, newProfile, readProfile } from '../src/sim/profile';
import { gapText, placeText, speedOf, timeText } from '../src/sim/words';
import { RUN } from '../src/world/runs';

const first = RUN;

describe('what the game remembers', () => {
  it('starts without a time', () => {
    const profile = newProfile();
    expect(profile.best).toEqual({});
  });

  it('comes back as it was saved', () => {
    const profile = newProfile();
    bank(profile, first, first.medals[1], 3, 'The Trees');
    bank(profile, first, first.medals[2], 3, 'The Cliffs');
    Object.assign(profile, { sound: false, ghost: false, metric: true, swapped: true, asked: true });
    expect(readProfile(JSON.parse(JSON.stringify(profile)))).toEqual(profile);
  });

  it('reads any save without trouble, also one from the time of the six slopes', () => {
    for (const saved of [undefined, null, 7, 'x', [], {}, { best: 3, run: 5, rides: 'many', sound: 1 }, { best: { [first.id]: NaN, nowhere: 9 } }, { best: { [first.id]: -4 } }]) expect(readProfile(saved)).toEqual(newProfile());
    expect(readProfile({ run: 'daybreak', best: { daybreak: 34_000 }, rides: 2.7, landings: 5 })).toEqual({ ...newProfile(), rides: 2, landings: 5 });
    expect(readProfile({ best: { [first.id]: first.medals[0] + 0.7 } }).best).toEqual({ [first.id]: first.medals[0] });
    expect(readProfile({ best: { [first.id]: 1e12 } }).best).toEqual({ [first.id]: 3_600_000 });
  });

  it('writes a ride down, and says what it was good for', () => {
    const profile = newProfile();
    const [bronze, silver] = first.medals;
    expect(bank(profile, first, bronze + 900, 0, 'The Trees')).toMatchObject({ route: 'The Trees', before: null, record: true, medal: 0, had: 0, rankBefore: null });
    const better = bank(profile, first, silver - 100, 2, 'The Ramps');
    expect(better).toMatchObject({ before: bronze + 900, record: true, medal: 2, had: 0 });
    expect(better.rank).toBeLessThan(better.rankBefore!);
    // Slower than before: the best time stays, and so does the place.
    expect(bank(profile, first, bronze - 1, 1, 'The Ramps')).toMatchObject({ before: silver - 100, record: false, medal: 1, had: 2, rank: better.rank, rankBefore: better.rank });
    expect(profile).toMatchObject({ rides: 3, landings: 3, best: { [first.id]: silver - 100 } });
  });

  it('keeps the fastest rides of this slope, the best one first', () => {
    const profile = newProfile();
    for (let i = 0; i < 30; i += 1) bank(profile, first, 40_000 + ((i * 7) % 30) * 100, 0, i % 2 ? 'The Ramps' : 'The Cliffs');
    expect(profile.runs.map(({ millis }) => millis)).toEqual(Array.from({ length: 20 }, (_, i) => 40_000 + i * 100));
    expect(profile.runs[0]!.millis).toBe(profile.best[first.id]);
    const runs = [{ route: 'The Gully', millis: 36_000 }, { route: 'The Ramps', millis: 38_000.4 }, { route: 'The Trees', millis: 36_500 }, { route: 'The Trees', millis: 'fast' }, 7, null];
    expect(readProfile({ runs }).runs).toEqual([{ route: 'The Trees', millis: 36_500 }, { route: 'The Ramps', millis: 38_000 }]);
  });

  it('gives a medal for a time that is just good enough', () => {
    first.medals.forEach((limit, i) => {
      expect(medalOf(first, limit)).toBe(i + 1);
      expect(medalOf(first, limit + 1)).toBe(i);
    });
    expect(medalOf(first, undefined)).toBe(0);
  });
});

describe('the start list', () => {
  it('has somebody to beat for everybody', () => {
    const run = RUN;
    const list = fieldOf(run);
    expect(list).toHaveLength(FIELD - 1);
    expect(new Set(list.map(({ name }) => name)).size).toBe(list.length);
    for (let i = 1; i < list.length; i += 1) expect(list[i]!.millis).toBeGreaterThan(list[i - 1]!.millis);
    // Some are better than crystal, and some have no medal.
    expect(medalOf(run, list[0]!.millis)).toBe(4);
    for (let medal = 0; medal <= 4; medal += 1) expect(list.some(({ millis }) => medalOf(run, millis) === medal)).toBe(true);
    // It is the same list every time.
    expect(fieldOf(run)).toBe(list);
  });

  it('puts a time in its place, with the neighbours round it', () => {
    const list = fieldOf(first);
    expect(rankOf(first, 1)).toBe(1);
    expect(rankOf(first, 9e6)).toBe(FIELD);
    const millis = list[6]!.millis + 1;
    expect(rankOf(first, millis)).toBe(8);
    expect(around(first, millis).map(({ rank, name, you }) => [rank, name, you])).toEqual([[7, list[6]!.name, false], [8, 'You', true], [9, list[7]!.name, false]]);
    expect(around(first, 1).map(({ rank }) => rank)).toEqual([1, 2]);
    expect(around(first, 9e6).map(({ rank }) => rank)).toEqual([FIELD - 1, FIELD]);
  });
});

describe('numbers in words', () => {
  it('reads like a clock', () => {
    expect([0, 7, 9999, 35062, 59999, 60000, 62340, 600001].map(timeText)).toEqual(['0.000', '0.007', '9.999', '35.062', '59.999', '1:00.000', '1:02.340', '10:00.001']);
    expect(timeText(34999.6)).toBe('35.000');
  });

  it('says who is ahead', () => {
    expect([-0.481, 0.13, 0, -0.001, 0.004, 12.3].map(gapText)).toEqual(['-0.48', '+0.13', '0.00', '0.00', '0.00', '+12.30']);
  });

  it('knows miles and kilometres, and counts places', () => {
    expect([speedOf(37, false), speedOf(37, true)]).toEqual([83, 133]);
    expect([1, 2, 3, 4, 11, 12, 13, 18, 21, 22, 23, 24, 101, 111].map(placeText)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '18th', '21st', '22nd', '23rd', '24th', '101st', '111th']);
  });
});
