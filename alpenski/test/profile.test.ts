import { describe, expect, it } from 'vitest';
import { bank, diamondsOf, newProfile, readProfile } from '../src/sim/profile';
import { flips, over, ride } from './play';

describe('the profile', () => {
  it('is new when nothing or nonsense was saved', () => {
    for (const saved of [undefined, null, 7, 'x', [], { mood: 3, outfit: 'none', lessons: 99, bests: 4, goals: { morning: Number.NaN }, sound: 'yes' }]) expect(readProfile(saved)).toEqual(newProfile());
  });
  it('keeps what still makes sense from an older save', () => {
    const old = { spot: 'Big Air', mood: 'night', view: 'film', outfit: 'ember', sound: false, inverted: true, lessons: 5, best: 1234, bestName: '720 Mute' };
    expect(readProfile(old)).toEqual({ ...newProfile(), mood: 'night', outfit: 'ember', sound: false });
  });
  it('comes back as it was saved', () => {
    const profile = { ...newProfile(), mood: 'sunset' as const, outfit: 'ember', swapped: true, lessons: ['steer'], rides: 3, bests: { morning: 1234 }, goals: { morning: 5 } };
    expect(readProfile(JSON.parse(JSON.stringify(profile)))).toEqual(profile);
  });
  it('gets diamonds for goals, each of them once', () => {
    const profile = newProfile();
    const { tally, score } = ride(over(4, flips(1))).session;
    const first = bank(profile, 'morning', tally, score);
    expect(first.goals.map(({ fresh }) => fresh)).toEqual([true, true, false]);
    expect(first.record).toBe(true);
    const second = bank(profile, 'morning', tally, score);
    expect(second.goals.some(({ fresh }) => fresh)).toBe(false);
    expect(second.record).toBe(false);
    expect(diamondsOf(profile)).toBe(2);
  });
});
