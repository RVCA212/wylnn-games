import { describe, expect, it } from 'vitest';
import { MOST, type Landing } from '../src/sim/racer';
import { createSession, start, type Session } from '../src/sim/session';
import { heightAt } from '../src/world/ground';
import { RUN } from '../src/world/runs';
import { done, dropped, nobody, placeOf, play, put, racerOf, type Thumbs } from './support/ride';

const [RAMPS, CLIFFS] = [0, 1];

/** The first ramp of the run at the left. */
const rampOf = (session: Session): { x: number; y: number; long: number; half: number } => session.place.ground.kickers.filter(({ long }) => long > 20)[0]!;

/** Over that ramp with a button that goes down `pops` seconds before the lip, and `lands` seconds before the snow. */
function over(pops: number, lands: number | null): { landing: Landing; before: number; after: number; high: number } {
  const session = dropped(RUN.id);
  const { place, racer } = session;
  put(session, rampOf(session).y - 60, 0, 35, 0, RAMPS);
  const thumbs = racerOf(place, { cuts: [RAMPS], dare: 0.1, pops, lands });
  let high = 0;
  let before = 0;
  const cues = play(session, (now) => {
    if (racer.flight) {
      high = Math.max(high, racer.z - heightAt(place.ground, racer.x, racer.y));
      before = racer.speed;
    }
    return thumbs(now);
  }, ({ tally }) => tally.jumps > 0);
  play(session, nobody, 0.8);
  const land = cues.find((cue) => cue.kind === 'land')!;
  return { landing: (land as { landing: Landing }).landing, before, after: racer.speed, high };
}

describe('on the snow', () => {
  it('stands at the gate until it opens, and pushes off', () => {
    const session = dropped(RUN.id);
    expect(session.racer.mode).toBe('ride');
    play(session, nobody, 0.5);
    // More than the slope alone could give in that time.
    expect(session.racer.speed).toBeGreaterThan(8);
  });

  it('goes to the side that the thumb goes, and tighter the farther it goes', () => {
    const turns = [-1, -0.4, 0.4, 1].map((steer) => {
      const session = dropped(RUN.id);
      put(session, 90, 0, 20);
      play(session, () => ({ steer }), 0.8);
      return session.racer.heading;
    });
    expect(turns[0]).toBeLessThan(turns[1]! - 0.1);
    expect(turns[1]).toBeLessThan(-0.1);
    expect(turns[2]).toBeGreaterThan(0.1);
    expect(turns[3]).toBeGreaterThan(turns[2]! + 0.1);
  });

  it('is fastest straight and low, slower in a turn that slides, and slowest with the brakes on', () => {
    const speeds = ([{}, { steer: 0.6 }, { steer: 1 }, { brake: 1 }] as const).map((input) => {
      const session = dropped(RUN.id);
      put(session, 90, 0, 24);
      play(session, ({ racer }) => ('steer' in input ? { steer: racer.heading > 0.3 ? -input.steer : input.steer } : input), 1.2);
      return session.racer.speed;
    });
    expect(speeds[0]).toBeGreaterThan(speeds[1]!);
    expect(speeds[1]).toBeGreaterThan(speeds[2]! + 1);
    expect(speeds[2]).toBeGreaterThan(speeds[3]! + 1);
  });

  it('is slow in the deep snow beside the piste', () => {
    const [groomed, deep] = [0, 36].map((side) => {
      const session = dropped(RUN.id);
      put(session, 960, side, 28);
      session.racer.tree = Infinity;
      play(session, nobody, 2);
      return session.racer;
    });
    expect(groomed!.deep).toBe(0);
    expect(deep!.deep).toBeGreaterThan(0.9);
    expect(deep!.speed).toBeLessThan(groomed!.speed - 3);
  });
});

describe('a jump', () => {
  it('goes higher with a push, and highest right at the lip', () => {
    const [none, early, late] = [over(-1, null), over(0.6, null), over(0.05, null)];
    expect(early.high).toBeGreaterThan(none.high + 0.2);
    expect(late.high).toBeGreaterThan(early.high + 0.2);
    expect(late.landing.air).toBeGreaterThan(none.landing.air);
    // From a great ramp one is over the tops of small trees, for a good two seconds.
    expect(late.high).toBeGreaterThan(5);
    expect(late.landing.air).toBeGreaterThan(2);
  });

  it('ends in the ring when the button goes down just before the snow, and that gives up to 18 miles an hour', () => {
    const [perfect, good, early, missed] = [over(0.05, 0.05), over(0.05, 0.2), over(0.05, 0.5), over(0.05, null)];
    expect([perfect, good, early, missed].map(({ landing }) => landing.quality)).toEqual(['perfect', 'good', 'early', 'missed']);
    // 18 miles an hour are 8.05 metres a second. A great ramp gives all of it.
    expect(MOST).toBeCloseTo(18 / 2.237, 2);
    expect(perfect.landing.cost).toBeCloseTo(-MOST, 1);
    expect(good.landing.cost).toBeGreaterThan(perfect.landing.cost + 3);
    expect(good.landing.cost).toBeLessThan(0);
    expect(perfect.after).toBeGreaterThan(perfect.before + 2);
    // Stiff legs lose about ten miles an hour there, and a thumb that cannot wait loses nearly all that a landing can take.
    expect(missed.landing.cost).toBeGreaterThan(3);
    expect(early.landing.cost).toBeGreaterThan(missed.landing.cost + 2);
    expect(early.landing.cost).toBeGreaterThan(MOST - 1);
    expect(early.landing.cost).toBeLessThanOrEqual(MOST);
    for (const { before, after } of [early, missed]) expect(after).toBeLessThan(before);
  });

  it('forgives a thumb that comes a moment after the snow', () => {
    const session = dropped(RUN.id);
    const { place, racer } = session;
    put(session, rampOf(session).y - 60, 0, 35, 0, RAMPS);
    const up = racerOf(place, { cuts: [RAMPS], dare: 0.1, pops: 0.05, lands: null });
    const cues = play(session, (now) => (racer.late ? { tap: true } : up(now)), ({ tally }) => tally.jumps > 0);
    expect(cues.find((cue) => cue.kind === 'land')).toMatchObject({ landing: { quality: 'good' } });
  });

  it('is a hop when there is no lip near', () => {
    const session = dropped(RUN.id);
    put(session, 100, 0, 20);
    let pressed = false;
    const cues = play(session, () => ({ tap: !pressed && (pressed = true) }), 1.2);
    expect(cues.map(({ kind }) => kind)).toEqual(['pop', 'land']);
    // It is over too soon for a ring.
    expect(cues[1]).toMatchObject({ landing: { quality: 'small', cost: 0 } });
  });

  it('can be steered a little while it lasts', () => {
    const [left, right] = [-1, 1].map((steer) => {
      const session = dropped(RUN.id);
      put(session, rampOf(session).y - 60, 0, 35, 0, RAMPS);
      const up = racerOf(session.place, { cuts: [RAMPS], dare: 0.1, pops: 0.05, lands: null });
      play(session, (now) => (now.racer.flight ? { steer } : up(now)), ({ tally }) => tally.jumps > 0);
      return session.racer.x;
    });
    expect(right! - left!).toBeGreaterThan(10);
    expect(right! - left!).toBeLessThan(30);
  });

  it('is not made by the side of a ramp: one gets over it where it is low, and slides along it where it is a wall', () => {
    const session = dropped(RUN.id);
    const { place, racer } = session;
    const ramp = rampOf(session);
    for (const hand of [-1, 1]) {
      for (const before of [22, 15, 6]) {
        put(session, ramp.y - before, hand * 9, 34, hand * -0.25, RAMPS);
        let [quickest, highest, last] = [0, 0, racer.x];
        const cues = play(session, nobody, ({ racer: { y } }) => y > ramp.y - 0.5, 1 / 120, () => {
          highest = Math.max(highest, racer.z - heightAt(place.ground, racer.x, racer.y));
          quickest = Math.max(quickest, Math.abs(racer.x - last));
          last = racer.x;
        });
        // Nobody is thrown up, or from one place to another.
        expect(highest).toBeLessThan(0.6);
        expect(quickest).toBeLessThan(0.25);
        const across = Math.abs(racer.x - ramp.x);
        if (before > 20) expect(across).toBeLessThan(ramp.half);
        else {
          expect(across).toBeGreaterThan(ramp.half);
          expect(cues.map(({ kind }) => kind)).toContain('net');
        }
        expect(racer.speed).toBeGreaterThan(30);
      }
    }
  });

  it('is the drop itself at the edge of a cliff: with a push or without one, slow or fast, nobody meets the rock', () => {
    for (const { at } of RUN.cliffs) {
      for (const speed of [18, 26, 34, 42]) {
        for (const pops of [-1, 0.05]) {
          const session = dropped(RUN.id);
          const { racer } = session;
          put(session, at - 30, 0, speed, 0, CLIFFS);
          const cues = play(session, racerOf(session.place, { cuts: [CLIFFS], dare: 0.1, pops, lands: 0.05 }), ({ racer: { y, mode } }) => y > at + 50 && mode !== 'air');
          expect(cues.some(({ kind }) => kind === 'fall' || kind === 'graze')).toBe(false);
          expect(racer.mode).toBe('ride');
          expect(racer.y).toBeLessThan(at + 130);
        }
      }
    }
  });
});

describe('what stands beside the piste', () => {
  /** Straight out of the piste and into the woods. */
  const out: Thumbs = ({ racer }) => ({ steer: racer.heading < 0.7 ? 1 : 0 });

  it('ends a ride into a tree with a fall, and the racer gets up and goes on', () => {
    const session = dropped(RUN.id);
    put(session, 420, 0, 24);
    const cues = play(session, out, ({ tally }) => tally.falls > 0);
    expect(cues.at(-1)).toMatchObject({ kind: 'fall', why: 'tree' });
    expect(play(session, nobody, 3.5).map(({ kind }) => kind)).toContain('up');
    expect(session.racer.mode).toBe('ride');
    play(session, racerOf(session.place, {}), ({ millis }) => millis !== null);
    expect(session.millis).not.toBeNull();
  });

  it('counts a trunk that goes by close, takes speed for one that is touched, and more for one that is hit', () => {
    const { ground } = placeOf(RUN.id);
    const [x, y] = [ground.course.way(980), 980];
    /** Goes by `off` metres beside a tree that stands alone on the open face. */
    const past = (off: number): { kinds: string[]; lost: number } => {
      const session = createSession({ ground, trees: Float32Array.of(x, y, heightAt(ground, x, y), 12, 0, 0, 0), treeCount: 1, rocks: new Float32Array(), rockCount: 0 });
      start(session);
      put(session, y - 8, off, 30);
      const kinds = play(session, nobody, ({ racer }) => racer.y > y + 3).map(({ kind }) => kind);
      return { kinds, lost: 30 - session.racer.speed };
    };
    expect(past(3).kinds).toEqual([]);
    expect(past(1.6)).toMatchObject({ kinds: ['close'] });
    const touched = past(0.68);
    expect(touched.kinds).toContain('graze');
    expect(touched.kinds).not.toContain('fall');
    expect(touched.lost).toBeGreaterThan(5);
    expect(touched.lost).toBeLessThan(13);
    expect(past(0.1).kinds).toContain('fall');
  });

  it('is a net at the finish, and that throws nobody', () => {
    const session = dropped(RUN.id);
    put(session, RUN.long - 40, 0, 25);
    const cues = play(session, () => ({ steer: 1 }), 4);
    expect(cues.map(({ kind }) => kind)).toContain('net');
    expect(session.tally.falls).toBe(0);
  });

  it('leads everybody in to the finish, also from deep in the woods, and never pulls them there', () => {
    for (const side of [-1, 1]) {
      const session = dropped(RUN.id);
      const { racer } = session;
      const { way } = session.place.ground.course;
      // At the edge of the world.
      put(session, RUN.long - 260, side * 80 - way(RUN.long - 260), 20);
      let [quickest, before] = [0, racer.x];
      play(session, () => ({ steer: side }), done, 1 / 120, () => {
        if (racer.mode !== 'fall') quickest = Math.max(quickest, Math.abs(racer.x - before) * 120);
        before = racer.x;
      });
      expect(session.millis).not.toBeNull();
      // Around a tree they go by most of a metre at once.
      expect(quickest).toBeLessThan(110);
    }
  });

  it('is nothing to get stuck at: one who stands goes on without help', () => {
    const session = dropped(RUN.id);
    put(session, 200, 30, 1, 1.3);
    play(session, nobody, 2);
    expect(session.racer.speed).toBeGreaterThan(3);
    expect(Math.abs(session.racer.heading)).toBeLessThan(0.9);
  });
});
