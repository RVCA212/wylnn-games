import { describe, expect, it } from 'vitest';
import { bank, medalOf, newProfile, readProfile, restore } from '../src/sim/profile';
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
    expect(bank(profile, first, bronze + 900, 0, 'The Trees')).toMatchObject({ route: 'The Trees', before: null, record: true, medal: 0, had: 0 });
    expect(bank(profile, first, silver - 100, 2, 'The Ramps')).toMatchObject({ before: bronze + 900, record: true, medal: 2, had: 0 });
    // Slower than before: the best time stays.
    expect(bank(profile, first, bronze - 1, 1, 'The Ramps')).toMatchObject({ before: silver - 100, record: false, medal: 1, had: 2 });
    expect(profile).toMatchObject({ rides: 3, landings: 3, best: { [first.id]: silver - 100 } });
  });

  it('keeps the fastest rides of this slope, the best one first', () => {
    const profile = newProfile();
    for (let i = 0; i < 30; i += 1) bank(profile, first, 40_000 + ((i * 7) % 30) * 100, 0, i % 2 ? 'The Ramps' : 'The Cliffs');
    expect(profile.runs.map(({ millis }) => millis)).toEqual(Array.from({ length: 20 }, (_, i) => 40_000 + i * 100));
    expect(profile.runs[0]!.millis).toBe(profile.best[first.id]);
    const slope = first.id;
    // A ride from before the slope was changed has the name of the old one, or none at all.
    const runs = [{ slope, route: 'The Gully', millis: 36_000 }, { slope, route: 'The Ramps', millis: 38_000.4 }, { slope, route: 'The Trees', millis: 36_500 }, { slope, route: 'The Trees', millis: 'fast' }, { slope: 'evergreen', route: 'The Trees', millis: 34_500 }, { route: 'The Trees', millis: 34_600 }, 7, null];
    expect(readProfile({ runs }).runs).toEqual([{ slope, route: 'The Trees', millis: 36_500 }, { slope, route: 'The Ramps', millis: 38_000 }]);
  });

  it('keeps what was ridden while the slope had another name', () => {
    const runs = [{ slope: 'evergreen-4', route: 'The Ramps', millis: 37_100 }, { slope: first.id, route: 'The Cliffs', millis: 36_900 }];
    const profile = readProfile({ best: { [first.id]: 36_900, 'evergreen-4': 37_100, evergreen: 30_500 }, runs });
    expect(profile.best).toEqual({ [first.id]: 36_900 });
    expect(profile.runs).toEqual([runs[1], { ...runs[0], slope: first.id }]);
    expect(readProfile({ best: { 'evergreen-4': 37_100 } }).best).toEqual({ [first.id]: 37_100 });
  });

  it('gets a best time back from its tape when the save has lost it, and only then', () => {
    const lost = readProfile({ best: { 'evergreen-4': 38_000 }, runs: [{ slope: 'evergreen-4', route: 'The Trees', millis: 38_000 }] });
    restore(lost, 'The Cliffs', 36_500);
    expect(lost.best).toEqual({ [first.id]: 36_500 });
    expect(lost.runs.map(({ route }) => route)).toEqual(['The Cliffs', 'The Trees']);
    const empty = newProfile();
    restore(empty, 'The Cliffs', Infinity);
    expect(empty).toEqual(newProfile());
    // The same ride once more, or a slower one: nothing changes.
    for (const millis of [36_496, 36_503, 37_000]) restore(lost, 'The Cliffs', millis);
    expect(lost.best).toEqual({ [first.id]: 36_500 });
    expect(lost.runs).toHaveLength(2);
  });

  it('gives a medal for a time that is just good enough', () => {
    first.medals.forEach((limit, i) => {
      expect(medalOf(first, limit)).toBe(i + 1);
      expect(medalOf(first, limit + 1)).toBe(i);
    });
    expect(medalOf(first, undefined)).toBe(0);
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
