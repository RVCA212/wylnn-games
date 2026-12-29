import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dailyBattle, dayName, loadDaily, loadWin, today, winOf } from '../src/daily';
import { createAi } from '../src/sim/ai';
import { saveMatch } from '../src/sim/save';
import { createVision } from '../src/sim/vision';
import { createWorld, type World } from '../src/sim/world';
import { run } from './helpers';

const DAY = '2026-12-28';
const NOW = new Date('2026-12-28T18:00:00Z');

function worldOf(day: string): World {
  const { seed, corner, rivals } = dailyBattle(day);
  return createWorld({ seed, corner, ai: [null, ...rivals] }, createAi);
}

/** One number for the whole map: any other tile gives another number. */
function mapNumber(world: World): number {
  let hash = 0;
  for (const tile of world.terrain) hash = (Math.imul(hash, 31) + tile) >>> 0;
  return hash;
}

const days = (count: number) => Array.from({ length: count }, (_, at) => new Date(Date.UTC(2026, 11, 28 + at)).toISOString().slice(0, 10));

describe('the battle of a day', () => {
  it('is the same each time', () => {
    expect(dailyBattle(DAY)).toEqual(dailyBattle(DAY));
    const [one, other] = [worldOf(DAY), worldOf(DAY)];
    run(one, 600);
    run(other, 600);
    expect(JSON.stringify(one.units)).toBe(JSON.stringify(other.units));
  });

  it('has another map every day of a year', () => {
    expect(new Set(days(365).map((day) => mapNumber(worldOf(day)))).size).toBe(365);
  });

  it('has the rivals of the day of the week', () => {
    expect(days(7).map((day) => dailyBattle(day).rivals.join(' '))).toEqual([
      'easy',
      'normal',
      'easy easy',
      'normal normal',
      'hard',
      'normal normal normal',
      'hard hard',
    ]);
  });

  // Players with an older version of the game compete on the same list. When this fails, the change to the
  // maps gives them another map than players with the new version, on the day that it comes out.
  it('has the map that is already out', () => {
    expect(mapNumber(worldOf(DAY))).toBe(2681842496);
  });
});

describe('days', () => {
  it('are those of the place where the player is', () => {
    expect(today(new Date(2027, 0, 5, 0, 1))).toBe('2027-01-05');
    expect(today(new Date(2027, 0, 5, 23, 59))).toBe('2027-01-05');
  });

  it('have a name', () => {
    expect(dayName(DAY)).toBe('Monday 28 December');
    expect(dayName('2027-01-05')).toBe('Tuesday 5 January');
  });
});

describe('a win', () => {
  const won = (ticks: number): World => Object.assign(worldOf(DAY), { winner: 0, tick: ticks });

  it('is for the leaderboards with a run only', () => {
    expect(winOf({ day: DAY, run: 'abc' }, won(5009))).toEqual({ day: DAY, run: 'abc', seconds: 500, lost: 0 });
    expect(winOf({ day: DAY, run: null }, won(5009))).toBeNull();
    expect(winOf({ day: DAY, run: 'abc' }, Object.assign(won(5009), { winner: 1 }))).toBeNull();
  });

  it('has the fields that wylnn.json describes', () => {
    const { result } = JSON.parse(readFileSync('wylnn.json', 'utf8')).leaderboards;
    const { run: _, ...sent } = winOf({ day: DAY, run: 'abc' }, won(5009))!;
    expect(Object.keys(sent).sort()).toEqual(Object.keys(result).sort());
    expect(DAY >= result.day.from).toBe(true);
  });

  it('is kept until it is too old', () => {
    const win = { day: DAY, run: 'abc', seconds: 500, lost: 3 };
    expect(loadWin(win, NOW)).toEqual(win);
    expect(loadWin(win, new Date('2027-01-12T00:00:00Z'))).toBeNull();
    expect(loadWin(null, NOW)).toBeNull();
  });
});

describe('a saved daily battle', () => {
  const saved = () => {
    const world = worldOf(DAY);
    run(world, 50);
    return JSON.parse(JSON.stringify({ day: DAY, run: 'abc', match: saveMatch(world, createVision(world.size)) }));
  };

  it('goes on with its day and its run', () => {
    const loaded = loadDaily(saved(), NOW)!;
    expect([loaded.day, loaded.run, loaded.world.tick]).toEqual([DAY, 'abc', 50]);
    expect(loadDaily({ ...saved(), run: null }, NOW)!.run).toBeNull();
  });

  it('is left out when it is too old or damaged', () => {
    expect(loadDaily(saved(), new Date('2027-01-12T00:00:00Z'))).toBeNull();
    expect(loadDaily({ ...saved(), day: 5 }, NOW)).toBeNull();
    expect(loadDaily({ ...saved(), match: {} }, NOW)).toBeNull();
    expect(loadDaily(null, NOW)).toBeNull();
  });
});
