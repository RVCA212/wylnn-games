import { describe, expect, it } from 'vitest';
import { MEN } from '../src/sim/crowd';
import { LONGEST, SHORTEST, bank, isBetter, newProfile, readProfile, timeText } from '../src/sim/profile';
import { sleeper } from './bots';
import { byBot, freshBattle, play } from './stuff';
import listing from '../wylnn.json';

describe('what the game remembers', () => {
  it('comes back as it was saved', () => {
    const profile = newProfile();
    bank(profile, { men: 63, millis: 71_000 });
    bank(profile, { men: MEN, millis: 98_765 });
    Object.assign(profile, { sound: false, swapped: true, asked: true });
    expect(readProfile(JSON.parse(JSON.stringify(profile)))).toEqual(profile);
  });

  it('reads any save without trouble', () => {
    for (const saved of [undefined, null, 7, 'x', [], {}, { best: 3, fights: 'many', sound: 1 }, { best: { men: NaN, millis: 5 } }, { best: { men: 0, millis: 50_000 } }, { best: { men: 12 } }]) expect(readProfile(saved)).toEqual(newProfile());
    expect(readProfile({ best: { men: 1000, millis: 1e15 }, fights: 2.7, wins: -4 })).toEqual({ ...newProfile(), best: { men: MEN, millis: LONGEST }, fights: 2 });
  });

  it('keeps the best fight: first the men count, and then the time', () => {
    const profile = newProfile();
    expect(bank(profile, { men: 40, millis: 60_000 })).toBe(true);
    expect(bank(profile, { men: 39, millis: 30_000 })).toBe(false);
    expect(bank(profile, { men: 40, millis: 60_000 })).toBe(false);
    expect(bank(profile, { men: 40, millis: 59_999 })).toBe(true);
    expect(bank(profile, { men: MEN, millis: 300_000 })).toBe(true);
    expect(profile).toEqual({ ...newProfile(), best: { men: MEN, millis: 300_000 }, fights: 5, wins: 1, out: 40 * 3 + 39 + MEN });
    expect(isBetter({ men: 1, millis: 1 }, null)).toBe(true);
  });

  it('is not proud of a fight in which nobody fell', () => {
    const profile = newProfile();
    expect(bank(profile, { men: 0, millis: 40_000 })).toBe(false);
    expect(profile).toMatchObject({ best: null, fights: 1 });
  });

  it('writes times as on a clock', () => {
    expect([0, 999, 9_950, 60_000, 83_456, LONGEST].map(timeText)).toEqual(['0:00.0', '0:00.9', '0:09.9', '1:00.0', '1:23.4', '30:00.0']);
  });
});

describe('the list of all players', () => {
  const { men, millis } = listing.leaderboards.result;

  it('has the limits of the game', () => {
    expect(men).toMatchObject({ min: 1, max: MEN });
    expect(millis).toMatchObject({ min: SHORTEST, max: LONGEST });
    expect(listing.leaderboards.boards.toughest.rank).toEqual([{ men: 'highest' }, { millis: 'lowest' }]);
  });

  it('takes every real fight: also the quickest way to lose is longer than the shortest time', () => {
    for (const seed of [1, 2, 3]) {
      const battle = freshBattle(seed);
      battle.fight();
      play(battle, byBot(battle, sleeper()), () => battle.stage !== 'fight');
      expect(battle.time * 1000).toBeGreaterThan(SHORTEST * 1.3);
    }
    // And all of them in the shortest time would be a wonder.
    expect(MEN / men.maxPerSecond).toBeLessThan(40);
  });
});
