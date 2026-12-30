import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { medalOf } from '../src/sim/profile';
import { routeOf } from '../src/sim/tape';
import { heightAt, kickerAt } from '../src/world/ground';
import { unpackNumbers } from '../src/world/pack';
import { ROCK, TREE, printOf, type Notes } from '../src/world/place';
import { FORK, JOIN, RUN, dropOf } from '../src/world/runs';
import game from '../wylnn.json';
import { done, dropped, placeOf, play, racerOf, type Style } from './support/ride';

const place = placeOf(RUN.id);
const { ground, trees, treeCount, rocks, rockCount } = place;
const { course, kickers } = ground;
const [TREES, RAMPS, CLIFFS] = [-1, 0, 1];
const routes = [['The Trees', TREES, { thread: 0 }], ['The Trees, the other line', TREES, { thread: 1 }], ['The Ramps', RAMPS, { cuts: [RAMPS] }], ['The Cliffs', CLIFFS, { cuts: [CLIFFS] }]] as const;
/** The jumps of a run, from the top. */
const jumpsOf = (lane: number): typeof kickers => kickers.filter(({ x, y }) => Math.abs(x - course.middle(lane, y)) < 1).sort((a, b) => a.y - b.y);

/** Rides down in a style without a fall, and gives the time in thousandths of a second. */
function timeOf(style: Style): number {
  const session = dropped(RUN.id);
  play(session, racerOf(place, style), done);
  if (session.tally.falls > 0) throw new Error('A fall');
  return session.millis!;
}

describe('the slope', () => {
  it('is the one that the leaderboard knows', () => {
    const { slope, millis } = game.leaderboards.result;
    expect(slope.values.at(-1)).toBe(RUN.id);
    // Nobody will ever be faster than this, and that keeps made-up times out.
    expect(RUN.medals[3]).toBeGreaterThan(millis.min);
  });

  it('has a file that belongs to the plan', () => {
    const { buffer, byteOffset, byteLength } = readFileSync(resolve(import.meta.dirname, `../assets/runs/${RUN.id}.glb`));
    // It does not? Then run `node tools/bake-runs.mjs`.
    expect(unpackNumbers<Notes>(buffer.slice(byteOffset, byteOffset + byteLength) as ArrayBuffer).notes.plan).toBe(printOf(RUN));
  });

  it.each(routes)('goes down all the way: %s', (_, lane) => {
    const x = (y: number): number => (lane < 0 || y < course.lanes[lane]!.from || y > course.lanes[lane]!.to ? course.way(y) : course.lanes[lane]!.way(y));
    let high = Infinity;
    for (let y = 0; y < RUN.long; y += 20) {
      const now = heightAt(ground, x(y), y);
      expect(now).toBeLessThan(high);
      high = now;
    }
    expect(heightAt(ground, course.way(0), 0) - heightAt(ground, course.way(RUN.long), RUN.long)).toBeCloseTo(dropOf(RUN), -1);
  });

  it('lies in a wood of thousands of trees, and none of them stands on the open runs', () => {
    expect(treeCount).toBeGreaterThan(6000);
    for (let i = 0; i < treeCount; i += 1) {
      const [x, y] = [trees[i * TREE]!, trees[i * TREE + 1]!];
      if (y < 0 || y > RUN.long || course.out(x, y) > 0) continue;
      expect(course.lane(x, y)).toBe(TREES);
      expect(y).toBeGreaterThan(RUN.glade.from);
      expect(y).toBeLessThan(RUN.glade.to);
    }
  });

  it('has rocks on its runs only right under a cliff, where one flies over them, and where the plan has one', () => {
    for (let i = 0; i < rockCount; i += 1) {
      const [x, y] = [rocks[i * ROCK]!, rocks[i * ROCK + 1]!];
      if (y < 0 || y > RUN.long || course.out(x, y) > 0) continue;
      const under = course.lane(x, y) === CLIFFS && RUN.cliffs.some(({ at }) => y > at && y < at + 7);
      expect(under || RUN.boulders.some((one) => Math.hypot(y - one.at, x - course.way(one.at) - one.side) < one.size)).toBe(true);
    }
  });
});

describe('the run in the middle', () => {
  it('goes right through the trees: two lines wind between them, and many trunks are close', () => {
    let inside = 0;
    for (let i = 0; i < treeCount; i += 1) {
      const [x, y] = [trees[i * TREE]!, trees[i * TREE + 1]!];
      if (course.out(x, y) > 0) continue;
      inside += 1;
      // One who stays on a line hits nothing.
      for (const line of course.threads(y)) expect(Math.abs(x - line)).toBeGreaterThan(2);
    }
    expect(inside).toBeGreaterThan(400);
    for (const thread of [0, 1]) {
      const session = dropped(RUN.id);
      play(session, racerOf(place, { thread }), done);
      expect(session.tally.close).toBeGreaterThan(6);
    }
  });

  it('is the straightest one', () => {
    const [trees, ramps, cliffs] = [TREES, RAMPS, CLIFFS].map((lane) => {
      const { from, to } = course.lanes[Math.max(0, lane)]!;
      let long = 0;
      for (let y = from; y < to; y += 1) long += Math.hypot(course.middle(lane, y + 1) - course.middle(lane, y), 1);
      return long;
    });
    expect(trees).toBeLessThan(ramps! - 10);
    expect(trees).toBeLessThan(cliffs! - 10);
  });
});

describe('the run at the left', () => {
  it('has three ramps that stand high over the snow, each with a clear way to it and a slope to land on', () => {
    const ramps = jumpsOf(RAMPS);
    expect(ramps).toHaveLength(3);
    for (const ramp of ramps) {
      expect(ramp.x).toBeLessThan(course.way(ramp.y) - 40);
      expect(kickerAt(ramp, ramp.x, ramp.y - 0.01)).toBeGreaterThan(4);
      expect(ramp.half * 2).toBeGreaterThan(12);
      const fallAt = (y: number): number => (heightAt(ground, course.middle(RAMPS, y - 5), y - 5) - heightAt(ground, course.middle(RAMPS, y + 5), y + 5)) / 10;
      // Flat under the flight, and steep where it ends.
      expect(fallAt(ramp.y + 82)).toBeGreaterThan(fallAt(ramp.y + 25) + 0.15);
    }
  });
});

describe('the run at the right', () => {
  it('has three cliffs, each higher than the one before it, from side to side', () => {
    expect(RUN.cliffs.map(({ cut }) => cut)).toEqual([CLIFFS, CLIFFS, CLIFFS]);
    const drops = RUN.cliffs.map(({ at }) => {
      const [x, half] = [course.middle(CLIFFS, at), course.lanes[CLIFFS]!.wide(at)];
      expect(x).toBeGreaterThan(course.way(at) + 40);
      const falls = [-0.8, 0, 0.8].map((side) => heightAt(ground, x + side * half, at - 3) - heightAt(ground, x + side * half, at + 5));
      return Math.min(...falls);
    });
    // Eight metres of the slope alone go down by three.
    expect(drops[0]).toBeGreaterThan(5);
    expect(drops[1]).toBeGreaterThan(drops[0]! + 1);
    expect(drops[2]).toBeGreaterThan(drops[1]! + 1);
    expect(jumpsOf(CLIFFS).map(({ y }) => y + 1)).toEqual(RUN.cliffs.map(({ at }) => at));
  });
});

describe('the three runs', () => {
  it.each(routes)('can be ridden without a fall, and the tape knows which one it was: %s', (_, lane, style) => {
    const session = dropped(RUN.id);
    play(session, racerOf(place, style), done);
    expect(session.tally.falls).toBe(0);
    expect(session.tally.good).toBe(session.tally.jumps);
    expect(session.tally.good).toBeGreaterThan(1);
    expect(routeOf(session.recorder.tape, course)).toBe(lane);
  });

  it('lie apart: nobody is on two of them', () => {
    for (let y = FORK; y < JOIN; y += 10) {
      for (const lane of course.lanes) expect(Math.abs(lane.way(y) - course.way(y))).toBeGreaterThan(lane.wide(y) + course.wide(y));
    }
  });

  it('are worth what they ask for: the trees are the fastest, and that is where the crystal hangs', () => {
    const [trees, ramps, cliffs] = [timeOf({ thread: 0 }), timeOf({ cuts: [RAMPS] }), timeOf({ cuts: [CLIFFS] })];
    expect(trees).toBeLessThan(Math.min(ramps, cliffs) - 700);
    expect(medalOf(RUN, trees)).toBe(4);
    expect(trees).toBeGreaterThan(RUN.medals[3] * 0.96);
    // The two others are as good as each other, and worth gold.
    expect(Math.abs(ramps - cliffs)).toBeLessThan(500);
    expect([medalOf(RUN, ramps), medalOf(RUN, cliffs)]).toEqual([3, 3]);
  });

  it('win every medal, and each one asks for more', () => {
    expect([...RUN.medals]).toEqual([...RUN.medals].sort((a, b) => b - a));
    // With all landings missed it is silver, and one fall more makes it bronze.
    const missed = timeOf({ dare: 0.1, lands: null, pops: 0.4, cuts: [RAMPS] });
    expect(medalOf(RUN, missed)).toBe(2);
    expect(medalOf(RUN, missed + 4000)).toBe(1);
  });

  it('are faster with perfect landings, and slower with missed ones', () => {
    for (const cuts of [[], [RAMPS], [CLIFFS]]) {
      const [flown, missed] = [timeOf({ cuts }), timeOf({ cuts, lands: null })];
      expect(missed).toBeGreaterThan(flown + (cuts.length ? 2000 : 500));
    }
  });
});
