import { describe, expect, it } from 'vitest';
import type { Input, Landing } from '../src/sim/rider';
import { createSession, stepSession, type Session } from '../src/sim/session';
import { heightAt } from '../src/world/ground';
import { ROCK, TREE } from '../src/world/place';
import { RUNS, RUN_OUT } from '../src/world/runs';
import { FRAME, aim, both, dropped, flips, flying, nobody, placeOf, play, put, spins, type Thumbs } from './support/ride';

const each = RUNS.map(({ name, id }) => [name, id] as const);
const sideOf = ({ rider, place }: Session): number => rider.x - place.ground.course.way(rider.y);

/** Rides straight at a jump that counts and does something in the air: how it landed, and the session after it. */
function jump(thumbs: Thumbs, { id = 'first-chair', big = 0, speed = 21, stance = 1 as 1 | -1 } = {}): { landing: Landing; session: Session } {
  const session = dropped(id, { stance });
  const kicker = session.place.ground.kickers.find((entry) => entry.big === big)!;
  put(session, kicker.y - 40, kicker.x - session.place.ground.course.way(kicker.y), speed);
  play(session, both(aim, thumbs), ({ rider }) => rider.flight !== null && rider.flight.kicker >= 0);
  expect(session.rider.flight?.kicker).toBeGreaterThanOrEqual(0);
  play(session, thumbs, ({ rider }) => rider.flight === null);
  return { landing: session.rider.landing, session };
}

describe('the way down', () => {
  it('waits at the gate until the start', () => {
    const session = createSession(placeOf('first-chair'), 1, true);
    const { y } = session.rider;
    play(session, () => ({ steer: 1, flip: true }), 2);
    expect(session.rider.mode).toBe('gate');
    expect(session.rider.y).toBe(y);
    expect(session.time).toBe(0);
  });

  it.each(each)('%s can be ridden without a thumb on the glass, and with one that takes the gates', (_, id) => {
    for (const thumbs of [nobody, aim, both(aim, ({ rider }) => ({ flip: rider.flight === null }))]) {
      const session = dropped(id);
      const { rider } = session;
      const { long } = session.place.ground.course.plan;
      let [leap, before, deepest] = [0, rider.z, 0];
      play(session, thumbs, (now) => {
        // Up and down no faster than the ride goes: nobody is lifted over a wall.
        leap = Math.max(leap, Math.abs(rider.z - before) - Math.hypot(rider.vx, rider.vy, rider.vz) * FRAME);
        before = rider.z;
        deepest = Math.max(deepest, heightAt(session.place.ground, rider.x, rider.y) - rider.z);
        return now.phase === 'done';
      });
      expect(session.phase).toBe('done');
      expect(session.tally.falls).toBe(0);
      expect(leap).toBeLessThan(0.25);
      expect(deepest).toBeLessThan(0.02);
      expect(session.time).toBeGreaterThan(50);
      expect(session.time).toBeLessThan(100);
      expect(session.tally.fastest).toBeGreaterThan(26);
      // Behind the line everybody stops before the net.
      play(session, nobody, 8);
      expect(rider.speed).toBe(0);
      expect(rider.y).toBeGreaterThan(long + 5);
      expect(rider.y).toBeLessThan(long + RUN_OUT - 5);
    }
  });

  it('is the same at 30, 60 and 120 pictures a second', () => {
    const ends = [1 / 30, 1 / 60, 1 / 120].map((frame) => {
      const session = dropped('spruce-alley');
      // The thumb holds still for a third of a second at a time, so that it does the same in all three.
      play(session, ({ time }) => ({ steer: [0.5, -0.8, 0, 0.3][Math.floor(time * 3 + 1e-6) % 4]!, flip: Math.floor(time + 1e-6) % 5 === 3 }), 14, frame);
      return session.rider;
    });
    for (const { x, y, speed } of ends.slice(1)) {
      expect(x).toBeCloseTo(ends[0]!.x, 0);
      expect(y).toBeCloseTo(ends[0]!.y, 0);
      expect(speed).toBeCloseTo(ends[0]!.speed, 1);
    }
  });
});

describe('carving', () => {
  it('goes where the dial points, the same to both sides, and softly', () => {
    const ways = [1, -1].map((steer) => {
      const session = dropped('glacier-mile');
      put(session, 90, 0, 16);
      const headings: number[] = [];
      play(session, () => { headings.push(session.rider.heading); return { steer }; }, 0.9);
      const jolt = Math.max(...headings.slice(1).map((heading, i) => Math.abs(heading - headings[i]!)));
      expect(jolt).toBeLessThan(3 * FRAME);
      return sideOf(session);
    });
    expect(ways[0]).toBeGreaterThan(4);
    expect(ways[1]).toBeLessThan(-4);
    expect(ways[0]! + ways[1]!).toBeLessThan(1.5);
  });

  it('comes back to the way of the piste when the thumb lets go', () => {
    const session = dropped('glacier-mile');
    put(session, 90, 0, 16);
    play(session, () => ({ steer: 0.7 }), 0.6);
    const { rider } = session;
    const { course } = session.place.ground;
    expect(rider.heading - Math.atan(course.lean(rider.y))).toBeGreaterThan(0.4);
    play(session, nobody, 1.5);
    expect(Math.abs(rider.heading - Math.atan(course.lean(rider.y)))).toBeLessThan(0.15);
  });

  it('is slower in hard turns, and faster in a tuck', () => {
    const speeds = [nobody, (({ time }) => ({ steer: Math.sin(time * 4) })) as Thumbs, (() => ({ flip: true })) as Thumbs].map((thumbs) => {
      const session = dropped('glacier-mile');
      put(session, 60, 0, 15);
      play(session, thumbs, 4);
      return session.rider.speed;
    });
    expect(speeds[1]).toBeLessThan(speeds[0]! - 0.5);
    expect(speeds[2]).toBeGreaterThan(speeds[0]! + 0.5);
  });

  it('jumps when the button is let go, higher the longer it was down', () => {
    const tops = [0.1, 0.7].map((held) => {
      const session = dropped('glacier-mile');
      put(session, 60, 0, 14);
      const from = session.time;
      const cues = play(session, ({ time }) => ({ flip: time - from < held }), ({ rider }) => rider.flight !== null);
      expect(cues).toContain('pop');
      play(session, nobody, ({ rider }) => rider.flight === null);
      return session.tally.air;
    });
    expect(tops[0]).toBeGreaterThan(0.3);
    expect(tops[1]).toBeGreaterThan(tops[0]! * 1.2);
  });

  it('is slow in the deep snow, and the bank leads back to the piste', () => {
    const session = dropped('first-chair');
    const { course } = session.place.ground;
    put(session, 640, course.wide(640) + 8, 18, 0.1);
    play(session, nobody, 0.4);
    expect(session.rider.deep).toBeGreaterThan(0.8);
    play(session, nobody, 6);
    expect(Math.abs(sideOf(session))).toBeLessThan(course.wide(session.rider.y) + 1);
    expect(session.rider.deep).toBeLessThan(0.2);
  });
});

describe('in the air', () => {
  it('does a backflip while the button is down, and lands it when it is let go in time', () => {
    const { landing, session } = jump(flips(1));
    expect(landing).toBe('perfect');
    expect(session.tally.tricks.map(({ name }) => name)).toEqual(['Backflip']);
  });

  it('does a front flip when the thumb slides up', () => {
    const { landing, session } = jump(flips(1, { slideY: 1 }));
    expect(landing).toBe('perfect');
    expect(session.tally.tricks.map(({ name }) => name)).toEqual(['Frontflip']);
  });

  it('falls when the button is held until the snow and the turn is only half done, and is up again two seconds later', () => {
    const { landing, session } = jump(({ rider }) => ({ flip: rider.flight !== null && rider.flight.left < 1.62 }));
    expect(landing).toBe('crash');
    expect(session.rider.mode).toBe('fall');
    expect(session.tally.falls).toBe(1);
    expect(play(session, nobody, 2.4)).toContain('up');
    expect(session.rider.mode).toBe('ride');
    expect(session.rider.speed).toBeGreaterThan(6);
  });

  it('does not count a flip as neat when it is let go much too early', () => {
    const { landing } = jump(({ rider }) => ({ flip: flying(rider) && Math.abs(rider.flight!.flip) < 2.2 }));
    expect(landing).not.toBe('perfect');
  });

  it('spins to both sides, and rides on backwards after half a turn', () => {
    for (const way of [1, -1]) {
      const half = jump(spins(1, way));
      expect(half.landing).toBe('perfect');
      expect(half.session.tally.tricks[0]!.halves).toBe(1);
      expect(half.session.rider.backwards).toBe(true);
      const whole = jump(spins(2, way), { big: 2 });
      expect(whole.session.tally.tricks[0]!.halves).toBe(2);
      expect(whole.session.rider.backwards).toBe(false);
    }
  });

  it('puts flips and spins together', () => {
    const { session, landing } = jump(both(flips(1), spins(2, -1)), { big: 2 });
    expect(session.tally.tricks.map(({ name }) => name)).toEqual(['Cork 720']);
    expect(['perfect', 'clean']).toContain(landing);
  });

  it('grabs the board where the thumb slides, mirrored for the other stance', () => {
    const slides: [Partial<Input>, string, string][] = [
      [{ slideX: 1 }, 'Indy', 'Melon'],
      [{ slideX: -1 }, 'Melon', 'Indy'],
      [{ slideX: 0.9, slideY: -0.9 }, 'Stalefish', 'Method'],
      [{ slideX: -0.9, slideY: -0.9 }, 'Method', 'Stalefish'],
      [{ slideY: -1 }, 'Tail', 'Tail'],
    ];
    for (const [slide, regular, goofy] of slides) {
      for (const [stance, name] of [[1, regular], [-1, goofy]] as const) {
        const { session, landing } = jump(({ rider }) => (rider.flight && rider.flight.left > 0.75 ? { flip: true, ...slide } : {}), { stance, big: 2 });
        const [trick] = session.tally.tricks;
        expect(trick?.grab).toBe(name);
        expect(landing).not.toBe('crash');
      }
    }
  });

  it('lands without a trick when nobody does anything', () => {
    const { landing, session } = jump(nobody);
    expect(landing).toBe('perfect');
    expect(session.tally.tricks).toEqual([]);
    expect(session.tally.bestPoints).toBe(0);
  });

  it.each(each)('%s has jumps that a flip fits into at any speed one can have there', (_, id) => {
    const { kickers } = placeOf(id).ground;
    for (const { big, most } of kickers.filter((kicker) => kicker.big >= 0)) {
      for (const speed of [16, 22, 30, 36]) {
        const { landing, session } = jump(flips(1), { id, big, speed });
        expect([speed, landing]).toEqual([speed, 'perfect']);
        expect(session.tally.air).toBeGreaterThan(1.7);
        expect(session.tally.air).toBeLessThan(most + 0.4);
      }
    }
  });
});

describe('flights from the jumps', () => {
  it.each(each)('%s: whoever steers hard on the way up still comes down on the piste, or close to it', (_, id) => {
    const { kickers, course } = placeOf(id).ground;
    const beside: number[] = [];
    for (const [index, kicker] of kickers.entries()) {
      for (const steer of [-1, 1]) {
        for (const speed of [18, 30]) {
          const session = dropped(id);
          const { rider } = session;
          put(session, kicker.y - kicker.long - 6, kicker.x - course.way(kicker.y), speed);
          play(session, () => ({ steer }), () => rider.flight?.kicker === index || rider.y > kicker.y + 3);
          if (rider.flight?.kicker !== index) continue;
          play(session, nobody, () => rider.flight === null);
          beside.push(Math.abs(sideOf(session)) - course.wide(rider.y));
        }
      }
    }
    expect(beside.length).toBeGreaterThan(kickers.length);
    expect(Math.max(...beside)).toBeLessThan(12);
    expect(beside.filter((metres) => metres > 0).length).toBeLessThan(beside.length / 3);
  });

  it('are not pulled aside when they would end on the piste anyway', () => {
    const session = dropped('first-chair');
    const { rider } = session;
    const { kickers, course } = session.place.ground;
    const kicker = kickers.find(({ big }) => big === 0)!;
    put(session, kicker.y - 30, kicker.x - course.way(kicker.y), 22);
    play(session, nobody, () => rider.flight !== null);
    const { vx } = rider;
    play(session, nobody, () => rider.flight!.left < 0.3);
    expect(rider.vx).toBe(vx);
  });
});

describe('what stands in the way', () => {
  it('stops nobody for long: trees and rocks are a fall when hit hard', () => {
    const place = placeOf('spruce-alley');
    for (const [list, size, count] of [[place.trees, TREE, place.treeCount], [place.rocks, ROCK, place.rockCount]] as const) {
      const { course } = place.ground;
      let hits = 0;
      for (let i = 0; i < count && hits < 6; i += 1) {
        const [x, y] = [list[i * size]!, list[i * size + 1]!];
        const out = Math.abs(x - course.way(y)) - course.wide(y);
        if (out > 9 || y < 120 || y > 1400) continue;
        hits += 1;
        const session = dropped('spruce-alley');
        const from = y - (list === place.rocks ? list[i * size + 3]! : 0) - 3;
        put(session, from, x - course.way(from), 18, -Math.atan(course.lean(from)));
        expect(play(session, nobody, 0.5)).toContain('tree');
        expect(session.rider.mode).toBe('fall');
        // It goes on down the hill, back to the piste.
        const { rider } = session;
        const at = rider.y;
        play(session, nobody, 10);
        expect(rider.y).toBeGreaterThan(at + 60);
        expect(Math.abs(sideOf(session))).toBeLessThan(course.wide(rider.y) + 2);
      }
      expect(hits).toBeGreaterThan(2);
    }
  });

  it('keeps everybody inside of the nets', () => {
    for (const { id } of RUNS) {
      const { course } = placeOf(id).ground;
      for (const { hand, from, to, off } of course.nets) {
        const session = dropped(id);
        const at = Math.max(5, from + 2);
        put(session, at, hand * (course.wide(at) - 1), 20);
        let past = -Infinity;
        play(session, () => ({ steer: hand }), ({ rider }) => {
          if (rider.y < to) past = Math.max(past, hand * (rider.x - course.way(rider.y)) - course.wide(rider.y) - off);
          return rider.y > to || rider.speed === 0;
        });
        expect(past).toBeLessThan(0);
      }
    }
  });

  it('goes on when a picture takes very long', () => {
    const session = dropped('first-chair');
    for (let i = 0; i < 100; i += 1) stepSession(session, { steer: 0.2, flip: i % 9 === 0, slideX: 0, slideY: 0 }, 0.1);
    expect(Number.isFinite(session.rider.x + session.rider.y + session.rider.z)).toBe(true);
    expect(session.rider.y).toBeGreaterThan(60);
  });
});
