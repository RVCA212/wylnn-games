import { describe, expect, it } from 'vitest';
import type { Input, Landing } from '../src/sim/rider';
import { createSession, stepSession, type Session } from '../src/sim/session';
import { heightAt } from '../src/world/ground';
import { ROCK, TREE } from '../src/world/place';
import { RUNS, RUN_OUT, gateHalfOf } from '../src/world/runs';
import { cross, dot, normalize, type Vec3 } from '../src/math/vec';
import { FRAME, aim, both, corks, dropped, flips, flying, nobody, placeOf, play, put, spins, type Thumbs } from './support/ride';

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
    play(session, () => ({ steer: 1, hold: true }), 2);
    expect(session.rider.mode).toBe('gate');
    expect(session.rider.y).toBe(y);
    expect(session.time).toBe(0);
  });

  it.each(each)('%s can be ridden without a thumb on the glass, and with one that takes the gates', (_, id) => {
    for (const thumbs of [nobody, aim, both(aim, ({ rider }) => ({ hold: rider.flight === null }))]) {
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
      play(session, ({ time }) => ({ steer: [0.5, -0.8, 0, 0.3][Math.floor(time * 3 + 1e-6) % 4]!, slideY: -1, hold: Math.floor(time + 1e-6) % 5 === 3 }), 14, frame);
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
    const speeds = [nobody, (({ time }) => ({ steer: Math.sin(time * 4) })) as Thumbs, (() => ({ hold: true })) as Thumbs].map((thumbs) => {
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
      const cues = play(session, ({ time }) => ({ hold: time - from < held }), ({ rider }) => rider.flight !== null);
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
  it('does a backflip when the thumb slides down, and lands it when the button is let go in time', () => {
    const { landing, session } = jump(flips(1));
    expect(landing).toBe('perfect');
    expect(session.tally.tricks.map(({ name }) => name)).toEqual(['Backflip Indy']);
  });

  it('does a front flip when the thumb slides up', () => {
    const { landing, session } = jump(flips(1, { slideY: 1 }));
    expect(landing).toBe('perfect');
    expect(session.tally.tricks.map(({ name }) => name)).toEqual(['Frontflip Indy']);
  });

  it('falls when the button is held until the snow and the turn is only half done, and is up again two seconds later', () => {
    const { landing, session } = jump(({ rider }) => ({ hold: rider.flight !== null && rider.flight.left < 1.62, slideY: -1 }));
    expect(landing).toBe('crash');
    expect(session.rider.mode).toBe('fall');
    expect(session.tally.falls).toBe(1);
    expect(play(session, nobody, 2.4)).toContain('up');
    expect(session.rider.mode).toBe('ride');
    expect(session.rider.speed).toBeGreaterThan(6);
  });

  it('does not count a flip as neat when it is let go much too early', () => {
    const { landing } = jump(({ rider }) => ({ hold: flying(rider) && Math.abs(rider.flight!.flip) < 2.2, slideY: -1 }));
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
    for (const way of [1, -1]) {
      const { session, landing } = jump(corks(2, way), { big: 2 });
      expect(session.tally.tricks.map(({ name }) => name)).toEqual(['Cork 720 Indy']);
      expect(landing).toBe('perfect');
      expect(jump(corks(2, way, { slideY: 1 }), { big: 2 }).session.tally.tricks[0]!.name).toBe('Misty 720 Indy');
    }
  });

  it('goes on with a flat half turn when only the button is let go', () => {
    const { session, landing } = jump(({ rider }) => {
      if (!flying(rider)) return {};
      const { over, spin } = rider.flight!;
      return Math.abs(spin) > Math.PI - 0.5 ? {} : { steer: 1, hold: over < Math.PI * 2 - 0.6, slideY: -1 };
    }, { big: 2 });
    expect(session.tally.tricks[0]!.name).toBe('Cork 540 Indy');
    expect(session.rider.backwards).toBe(true);
    expect(landing).not.toBe('crash');
  });

  it('turns a cork round one axis, that does not tumble', () => {
    let [most, before] = [0, null as [Vec3, Vec3, Vec3] | null];
    const axes: Vec3[] = [];
    jump((session) => {
      const { pose: { nose, up }, rider } = session;
      const now: [Vec3, Vec3, Vec3] = [{ ...nose }, { ...up }, cross(nose, up)];
      if (before && rider.flight && rider.flight.time > 0.5 && rider.flight.left > 0.5) {
        const parts = now.map((v, i) => cross(before![i]!, v));
        axes.push(normalize(parts.reduce((a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }))));
      }
      before = now;
      return rider.flight ? { hold: true, slideY: -1, steer: 1 } : {};
    }, { id: 'glacier-mile', big: 2, speed: 26 });
    for (const a of axes) for (const b of axes) most = Math.max(most, Math.acos(Math.min(1, dot(a, b))));
    expect(axes.length).toBeGreaterThan(30);
    // The slope under the flight turns by about 35 degrees from the lip to the landing, and the axis goes with it.
    expect(most).toBeLessThan(0.75);
  });

  it('has a hand on the board while the button is down, and does not turn', () => {
    // Pressed in the air, or held on the snow for speed and then over the lip.
    for (const thumbs of [({ rider }) => ({ hold: rider.flight !== null && rider.flight.time > 0.2 }), () => ({ hold: true })] as Thumbs[]) {
      const { session, landing } = jump(thumbs);
      expect(session.tally.tricks.map((trick) => trick.name)).toEqual(['Indy']);
      expect(landing).toBe('perfect');
    }
    // A tap is a short grab.
    const tap = jump(({ rider: { flight } }) => ({ hold: flight !== null && flight.time > 0.4 && flight.time < 0.8 }));
    expect(tap.session.tally.tricks[0]!.name).toBe('Indy');
    expect(tap.session.tally.tricks[0]!.points).toBeLessThan(180);
  });

  it.each(each)('%s never throws anybody into a flip who only holds the button', (_, id) => {
    const session = dropped(id);
    let turned = 0;
    play(session, both(aim, ({ time }) => ({ hold: true, slideX: 0.4 * Math.sin(time), slideY: 0.4 * Math.cos(time * 1.7) })), ({ phase, rider }) => {
      turned = Math.max(turned, rider.flight?.over ?? 0);
      return phase === 'done';
    });
    expect(turned).toBe(0);
    expect(session.tally.falls).toBe(0);
  });

  it('flips at the lip when the thumb has slid down on the snow already', () => {
    const { session, landing } = jump(({ rider }) => ({ hold: rider.flight === null || rider.flight.over < Math.PI * 2 - 1.1, slideY: -1 }));
    expect(session.tally.tricks.map((trick) => trick.name)).toEqual(['Backflip Indy']);
    expect(landing).toBe('perfect');
  });

  it('goes on with a flip when the thumb comes back to the middle, until it lets go', () => {
    const { session, landing } = jump(({ rider: { flight } }) => (flight && flight.over < Math.PI * 2 - 1.1 ? { hold: true, slideY: flight.time > 0.2 && flight.time < 0.4 ? 1 : 0 } : {}));
    expect(session.tally.tricks.map((trick) => trick.name)).toEqual(['Frontflip Indy']);
    expect(landing).toBe('perfect');
    // Pressed again after that, it only holds the board.
    const again = jump(({ rider }) => {
      if (!flying(rider)) return {};
      const { over, flat, way } = rider.flight!;
      return way === 0 || (over < Math.PI * 2 - 1.1 && !flat) ? { hold: true, slideY: -1 } : { hold: flat };
    }, { big: 2 });
    expect(again.session.tally.tricks[0]!.flips).toBe(1);
    expect(again.landing).toBe('perfect');
  });

  it('takes another grab when the thumb slides aside, mirrored for the other stance', () => {
    const slides: [string, Partial<Input>, string, string][] = [
      ['', { slideX: 1 }, 'Tail', 'Method'],
      ['', { slideX: -1 }, 'Method', 'Tail'],
      ['Backflip ', { slideX: 1, slideY: -1 }, 'Stalefish', 'Melon'],
      ['Backflip ', { slideX: -1, slideY: -1 }, 'Melon', 'Stalefish'],
      ['Frontflip ', { slideX: 1, slideY: 1 }, 'Nose', 'Mute'],
      ['Frontflip ', { slideX: -1, slideY: 1 }, 'Mute', 'Nose'],
    ];
    for (const [flip, slide, regular, goofy] of slides) {
      for (const [stance, name] of [[1, regular], [-1, goofy]] as const) {
        // The thumb takes a moment to get there, and does not stay all the way out.
        const { session, landing } = jump(({ rider: { flight } }) => {
          if (!flight || flight.left < 0.6 || flight.over > Math.PI * 2 - 1.1) return {};
          const far = Math.min(1, flight.time / 0.2) * (flight.time > 0.6 ? 0.3 : 1);
          return { hold: true, slideX: (slide.slideX ?? 0) * far, slideY: (slide.slideY ?? 0) * far };
        }, { stance, big: 2 });
        expect(session.tally.tricks.map((trick) => trick.name)).toEqual([flip + name]);
        expect(landing).toBe('perfect');
      }
    }
  });

  it('grabs in a spin without a flip', () => {
    const spin = jump(({ rider }) => (rider.flight ? { hold: rider.flight.left > 0.6, slideX: -1, ...spins(3)({ rider } as Session) } : {}), { big: 2 });
    expect(spin.session.tally.tricks[0]!.name).toBe('Backside 540 Method');
    expect(spin.landing).toBe('perfect');
  });

  it('asks for more on harder runs', () => {
    // The same flip, let go with a little less than a third of the turn to go, in the same words on each run.
    const soon = (id: string): Landing => jump(({ rider }) => ({ hold: flying(rider) && rider.flight!.over < Math.PI * 2 - 1.55, slideY: -1 }), { id, big: 0, speed: 24 }).landing;
    expect(soon('first-chair')).toBe('perfect');
    expect(soon('last-light')).not.toBe('perfect');
    // Let go much too early, nobody brings the rider round any more.
    const early = ({ rider }: Session): Partial<Input> => ({ hold: flying(rider) && rider.flight!.left < 1.4 && rider.flight!.left > 0.85, slideY: -1 });
    expect(jump(early, { id: 'ridge-line', big: 0, speed: 21 }).landing).toMatch(/shaky|crash/);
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

describe('the harder rules of the last runs', () => {
  /** Comes down from the first big jump leaning so far over, in radians. */
  const leaning = (id: string, over: number): Landing => {
    const session = dropped(id);
    const { rider } = session;
    const kicker = session.place.ground.kickers.find(({ big }) => big === 0)!;
    put(session, kicker.y - kicker.long - 6, kicker.x - session.place.ground.course.way(kicker.y), 20);
    play(session, nobody, () => rider.flight !== null, 1 / 120);
    play(session, () => {
      if (rider.flight) Object.assign(rider.flight, { over, axis: Math.PI / 2, way: 1, flat: false, rate: 0 });
      return {};
    }, () => rider.flight === null, 1 / 120);
    return rider.landing;
  };

  it('make a fall of a landing that is shaky elsewhere, sooner on each run', () => {
    const landings = (over: number): Landing[] => ['ridge-line', 'hairpins', 'airline', 'home-run'].map((id) => leaning(id, over));
    expect(landings(0.4)).toEqual(['clean', 'clean', 'clean', 'clean']);
    expect(landings(0.7)).toEqual(['shaky', 'shaky', 'shaky', 'crash']);
    expect(landings(0.82)).toEqual(['shaky', 'shaky', 'crash', 'crash']);
    expect(landings(0.95)).toEqual(['shaky', 'crash', 'crash', 'crash']);
  });

  it('make the gates tighter from run to run, and only there', () => {
    const halves = RUNS.map(gateHalfOf);
    expect(new Set(halves.slice(0, 7)).size).toBe(1);
    halves.slice(7).forEach((half, i) => expect(half).toBeLessThan(halves[6 + i]!));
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
    for (let i = 0; i < 100; i += 1) stepSession(session, { steer: 0.2, hold: i % 9 === 0, slideX: 0, slideY: 0 }, 0.1);
    expect(Number.isFinite(session.rider.x + session.rider.y + session.rider.z)).toBe(true);
    expect(session.rider.y).toBeGreaterThan(60);
  });
});
