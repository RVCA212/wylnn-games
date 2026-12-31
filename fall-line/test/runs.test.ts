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
/** So many trees stand between the edges of the middle run. */
const DENSE = 550;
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
    expect(slope.values).toContain(RUN.id);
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
  it('goes right through the trees: two lines wind between them, and trunks are close', () => {
    let inside = 0;
    for (let i = 0; i < treeCount; i += 1) {
      const [x, y] = [trees[i * TREE]!, trees[i * TREE + 1]!];
      if (course.out(x, y) > 0) continue;
      inside += 1;
      // One who stays on a line hits nothing.
      for (const line of course.threads(y)) expect(Math.abs(x - line)).toBeGreaterThan(1.1);
    }
    // The wood is dense: there is no way through it but the lines.
    expect(inside).toBeGreaterThan(DENSE);
    for (const thread of [0, 1]) {
      const session = dropped(RUN.id);
      play(session, racerOf(place, { thread }), done);
      expect(session.tally.close).toBeGreaterThan(1);
    }
  });

  it('has two kickers far apart, each in a small clearing, and the lines part and cross again between them', () => {
    const jumps = jumpsOf(TREES);
    expect(jumps).toHaveLength(2);
    expect(jumps[1]!.y - jumps[0]!.y).toBeGreaterThan(280);
    for (const { x, y, dx, dy, long, half, gap } of jumps) {
      // Both lines go over it.
      for (const line of course.threads(y - long)) expect(Math.abs(line - (x - dx * long))).toBeLessThan(1.5);
      for (let i = 0; i < treeCount; i += 1) {
        const [treeX, treeY] = [trees[i * TREE]!, trees[i * TREE + 1]!];
        const [beyond, right] = [(treeX - x) * dx + (treeY - y) * dy, (treeX - x) * dy - (treeY - y) * dx];
        // Nothing stands on it, or right under the flight.
        if (beyond > -long - 10 && beyond < gap + 20) expect(Math.abs(right)).toBeGreaterThan(half + 1.5);
      }
    }
    const swings: number[] = [];
    for (let y = jumps[0]!.y + 100; y < jumps[1]!.y - 30; y += 2) swings.push(course.threads(y)[1]! - course.way(y));
    expect(Math.max(...swings.map(Math.abs))).toBeGreaterThan(4);
  });

  it('has crooked kickers: they point out of the way, one end of the lip is higher, and the snow under them leans', () => {
    const sides = jumpsOf(TREES).map((kicker) => {
      const { x, y, dx, dy, half } = kicker;
      const at = (right: number): [number, number] => [x + dy * right - dx * 0.01, y - dx * right - dy * 0.01];
      const [left, right] = [kickerAt(kicker, ...at(-half)), kickerAt(kicker, ...at(half))];
      const hand = Math.sign(right - left);
      expect(Math.abs(right - left)).toBeGreaterThan(0.7);
      // The higher end is on the higher side of the slope, and the lip points up to there.
      expect(hand * (heightAt(ground, x + 9, y + 12) - heightAt(ground, x - 9, y + 12))).toBeGreaterThan(3);
      expect(hand * Math.atan2(dx, dy)).toBeGreaterThan(0.2);
      // After the landing one has to go to the other side.
      expect(hand * course.bend(TREES, y + 90)).toBeLessThan(-0.05);
      return hand;
    });
    expect(sides).toEqual([1, -1]);
  });

  it.each([0, 1])('lets nobody fly too fast: trees stand right behind both landings, line %s', (thread) => {
    /** Where one hits something with this speed at the lip of one jump, and a sensible one everywhere else. */
    const hitsOf = (pace: number, lip: number): number[] => {
      const session = dropped(RUN.id);
      const { tally, racer } = session;
      const [calm, fast] = [racerOf(place, { thread }), racerOf(place, { thread, pace })];
      const hits: number[] = [];
      let [falls, touch] = [0, 0];
      play(session, (now) => (racer.y < lip && racer.y > lip - 120 ? fast : calm)(now), done, undefined, () => {
        if (tally.falls > falls || (racer.touch > 0 && touch <= 0)) hits.push(racer.y);
        [falls, touch] = [tally.falls, racer.touch];
      });
      return hits;
    };
    for (const { y } of jumpsOf(TREES)) {
      // 60 and 74 miles an hour are fine. Without the brakes one lands too late to get round the trees.
      for (const pace of [27, 33]) expect(hitsOf(pace, y)).toEqual([]);
      expect(hitsOf(99, y).some((at) => at > y + 45 && at < y + 75)).toBe(true);
    }
  });

  it('ends with a drop over rocks that needs no kicker', () => {
    const [at] = RUN.rolls.filter((roll) => roll.at > RUN.jumps.at(-1)!.at + 100 && roll.at < RUN.glade.to).map((roll) => roll.at);
    const session = dropped(RUN.id);
    let flew = 0;
    play(session, racerOf(place, { thread: 1, jumps: false }), done, undefined, ({ racer }) => {
      if (racer.flight && racer.y > at! && racer.y < at! + 40) flew = Math.max(flew, racer.flight.time);
    });
    expect(flew).toBeGreaterThan(0.6);
    expect(RUN.boulders.filter((rock) => rock.at > at! && rock.at < at! + 40).length).toBeGreaterThan(1);
  });

  it('is the straightest one', () => {
    const [trees, ramps, cliffs] = [TREES, RAMPS, CLIFFS].map((lane) => {
      const { from, to } = course.lanes[Math.max(0, lane)]!;
      let long = 0;
      for (let y = from; y < to; y += 1) long += Math.hypot(course.middle(lane, y + 1) - course.middle(lane, y), 1);
      return long;
    });
    expect(trees).toBeLessThan(ramps! - 5);
    expect(trees).toBeLessThan(cliffs! - 5);
  });
});

describe('the run at the left', () => {
  it('has two ramps that stand high over the snow, each with a clear way to it and a slope to land on', () => {
    const ramps = jumpsOf(RAMPS);
    expect(ramps).toHaveLength(2);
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

describe('between the ramps', () => {
  it('is a long way with bends to both sides, and not one line from ramp to ramp', () => {
    const [first, second] = jumpsOf(RAMPS);
    expect(second!.y - first!.y).toBeGreaterThan(400);
    // From where one lands after the first ramp to the way up the second.
    const bends: number[] = [];
    for (let y = first!.y + first!.gap + first!.landing; y < second!.y - second!.long - 20; y += 1) bends.push(course.bend(RAMPS, y));
    expect(Math.max(...bends)).toBeGreaterThan(0.25);
    expect(Math.min(...bends)).toBeLessThan(-0.25);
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

  it('are worth what they ask for: the trees are the fastest, but only with their jumps', () => {
    const [trees, ramps, cliffs] = [timeOf({ thread: 1 }), timeOf({ cuts: [RAMPS] }), timeOf({ cuts: [CLIFFS] })];
    expect(trees).toBeLessThan(Math.min(ramps, cliffs) - 150);
    // The two others are as good as each other.
    expect(Math.abs(ramps - cliffs)).toBeLessThan(500);
    // A clean ride with perfect landings is worth the crystal on each of them, and not by much.
    for (const time of [trees, ramps, cliffs]) expect(medalOf(RUN, time)).toBe(4);
    expect(trees).toBeGreaterThan(RUN.medals[3] * 0.96);
    // One who does not push off the kickers in the trees loses to a clean ride down each of the others, and one who misses the landings there loses a second more.
    expect(timeOf({ thread: 1, jumps: false })).toBeGreaterThan(Math.max(ramps, cliffs) + 50);
    expect(timeOf({ thread: 1, lands: null })).toBeGreaterThan(Math.max(ramps, cliffs) + 1000);
  });

  it('win every medal, and each one asks for more', () => {
    expect([...RUN.medals]).toEqual([...RUN.medals].sort((a, b) => b - a));
    // Landings that are only good are worth gold. With all landings missed it is silver, and one fall more makes it bronze.
    expect(medalOf(RUN, timeOf({ cuts: [RAMPS], lands: 0.16 }))).toBe(3);
    const missed = timeOf({ cuts: [RAMPS], lands: null });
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
