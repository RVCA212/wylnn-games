import { describe, expect, it } from 'vitest';
import { newProfile, readProfile } from '../src/profile';

describe('the profile', () => {
  it('is new when nothing or nonsense was saved', () => {
    for (const saved of [undefined, null, 7, 'x', [], { spot: 'Moon', mood: 3, view: null, outfit: 'none', lessons: 99, best: Number.NaN, sound: 'yes' }]) expect(readProfile(saved)).toEqual(newProfile());
  });
  it('comes back as it was saved', () => {
    const profile = { ...newProfile(), spot: 'Big Air', mood: 'night' as const, view: 'film' as const, outfit: 'crab', sound: false, inverted: true, lessons: 5, best: 1234, bestName: '720 Mute' };
    expect(readProfile(JSON.parse(JSON.stringify(profile)))).toEqual(profile);
  });
});
