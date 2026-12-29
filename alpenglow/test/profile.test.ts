import { describe, expect, it } from 'vitest';
import { goalsOf } from '../src/sim/goals';
import { BOARDS, JACKETS, outfitOf } from '../src/sim/outfits';
import { bank, diamondsOf, newProfile, reached, readProfile } from '../src/sim/profile';
import type { Tally } from '../src/sim/session';
import type { Trick } from '../src/sim/tricks';
import { RUNS } from '../src/world/runs';

const tally = (more: Partial<Tally> = {}): Tally => ({ tricks: [], best: null, bestPoints: 0, gates: 3, gatesInAll: 17, perfects: 0, falls: 0, air: 2, fastest: 28, time: 66, ...more });
const trick = (more: Partial<Trick> = {}): Trick => ({ name: 'Backflip', core: 'Backflip', extras: [], points: 500, flips: 1, halves: 0, front: false, grab: '', ...more });

describe('what the game remembers', () => {
  it('starts with one run, one jacket and one board', () => {
    const profile = newProfile();
    expect(diamondsOf(profile)).toBe(0);
    expect(profile.run).toBe(RUNS[0]!.id);
    for (const list of [JACKETS, BOARDS]) expect(list[0]!.opens).toBe(0);
  });

  it('comes back as it was saved', () => {
    const profile = newProfile();
    bank(profile, 'first-chair', tally({ gates: 17, tricks: [trick()] }), 6750);
    Object.assign(profile, { run: 'spruce-alley', stance: -1, swapped: true, sound: false, lessons: ['steer', 'flip'], asked: true });
    expect(readProfile(JSON.parse(JSON.stringify(profile)))).toEqual(profile);
  });

  it('reads any save without trouble, and lets nobody have what is not open yet', () => {
    for (const saved of [undefined, null, 7, 'x', [], {}, { best: 3, goals: [], run: 5, lessons: {}, rides: 'many' }, { best: { 'first-chair': NaN, nowhere: 9 }, goals: { 'first-chair': -4 }, stance: 3 }]) expect(readProfile(saved)).toEqual(newProfile());
    const greedy = readProfile({ run: 'last-light', jacket: JACKETS.at(-1)!.id, board: BOARDS.at(-1)!.id, goals: { 'first-chair': 999, 'spruce-alley': 1.9 }, best: { 'first-chair': 1e12 }, rides: 2.7 });
    expect(greedy.run).toBe('first-chair');
    expect(greedy.jacket).toBe(JACKETS[0]!.id);
    expect(greedy.board).toBe(BOARDS[0]!.id);
    expect(greedy.goals).toEqual({ 'first-chair': 7, 'spruce-alley': 1 });
    expect(greedy.best['first-chair']).toBe(9_999_999);
    expect(greedy.rides).toBe(2);
  });

  it('writes the goals of a ride down, and says what is new and what it opens', () => {
    const profile = newProfile();
    const first = bank(profile, 'first-chair', tally({ tricks: [trick()] }), 900);
    expect(first.goals.map(({ done, fresh }) => [done, fresh])).toEqual([[true, true], [false, false], [false, false]]);
    expect(first).toMatchObject({ before: 0, record: true });
    expect(first.opened.filter(({ kind }) => kind === 'run').map(({ name }) => name)).toEqual(['Spruce Alley']);
    const second = bank(profile, 'first-chair', tally({ gates: 17 }), 700);
    // What was done once stays done.
    expect(second.goals.map(({ done, now, fresh }) => [done, now, fresh])).toEqual([[true, false, false], [true, true, true], [false, false, false]]);
    expect(second).toMatchObject({ before: 900, record: false });
    expect(profile.best['first-chair']).toBe(900);
    expect(profile.rides).toBe(2);
    expect(reached(profile.goals['first-chair']!)).toBe(2);
  });

  it('opens every jacket and every board before the last diamond', () => {
    const all = RUNS.length * 3;
    for (const { opens } of [...JACKETS, ...BOARDS]) expect(opens).toBeLessThanOrEqual(all);
    for (const { id } of JACKETS) for (const board of BOARDS) expect(outfitOf({ jacket: id, board: board.id }).board).toBe(board.row);
  });
});

describe('the goals', () => {
  it('look at what was done on the way down', () => {
    const met = (id: string, more: Partial<Tally>, score = 0): boolean[] => goalsOf({ id }).map((goal) => goal.done(tally(more), score));
    expect(met('first-chair', {}, 4999)).toEqual([false, false, false]);
    expect(met('first-chair', { tricks: [trick()], gates: 17 }, 5000)).toEqual([true, true, true]);
    expect(met('spruce-alley', { tricks: [trick({ flips: 0, halves: 1 })] })[0]).toBe(false);
    expect(met('spruce-alley', { tricks: [trick({ flips: 0, halves: 2 })] })[0]).toBe(true);
    const grabs = ['Indy', 'Method', 'Tail'].map((grab) => trick({ grab }));
    expect(met('glacier-mile', { tricks: grabs.slice(1) })[0]).toBe(false);
    expect(met('glacier-mile', { tricks: [grabs[0]!, ...grabs.slice(0, 2), trick()] })[0]).toBe(false);
    expect(met('glacier-mile', { tricks: grabs })[0]).toBe(true);
    expect(met('ridge-line', { tricks: [trick({ halves: 1 })], falls: 1 }, 9500)).toEqual([true, false, false]);
    expect(met('ridge-line', {}, 9500)[1]).toBe(true);
    expect(met('last-light', { perfects: 4, tricks: [trick({ flips: 3 })] }, 18000)).toEqual([true, true, true]);
    expect(met('new-snow', { tricks: [trick({ flips: 0, halves: 3 })], gates: 17 }, 12000)).toEqual([true, true, true]);
    expect(met('airline', { tricks: [trick({ flips: 0, halves: 5 })], perfects: 6 }, 29999)).toEqual([false, false, false]);
    expect(met('home-run', { tricks: [...grabs, trick({ grab: 'Mute' }), trick({ grab: 'Nose' })] }, 24000)).toEqual([true, true, true]);
  });
});
