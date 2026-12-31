import { describe, expect, it } from 'vitest';
import { PARTS } from '../src/sim/body';
import { FINISH, STAGES, groundAt, heightAt } from '../src/sim/ground';
import type { Hard } from '../src/sim/rider';
import { flips, grabs, over, place, ride, spins, type Thumbs } from './play';

const nothing: Thumbs = () => ({});
const LEVELS: readonly Hard[] = [0, 1, 2];
const JUMPS = [2, 3, 4] as const;

describe('the ride', () => {
  it('comes down without a thumb, over the first rail and every jump', () => {
    for (const hard of LEVELS) {
      const { session } = ride(nothing, { hard });
      expect(session.phase).toBe('done');
      expect(session.tally.falls).toBe(0);
      expect(session.time).toBeLessThan(35);
      expect(session.diamonds).toEqual(['done', 'missed', 'missed', 'missed', 'missed']);
    }
  });
  it('stays on the snow, and comes to a stop soon after the finish', () => {
    const { session } = ride(nothing, { each: ({ rider }) => expect(rider.z).toBeGreaterThan(heightAt(place.ground, rider.x, rider.y) - 0.05) });
    expect(session.rider.y).toBeGreaterThanOrEqual(FINISH);
  });
  it('gets back from beside the park when nobody steers', () => {
    const { session } = ride(({ time }) => ({ steer: time < 6 ? 1 : 0 }));
    expect(session.phase).toBe('done');
    expect(Math.abs(session.rider.x)).toBeLessThan(place.ground.half + 2);
  });
  it('ends flights off the jumps on the steep snow, with time for a trick', () => {
    for (const stage of JUMPS) {
      let time = 0;
      const { session } = ride(over(stage, nothing), { stop: ({ rider }) => time > 0.5 && !rider.flight, each: ({ rider }) => (time = rider.flight?.stage === stage ? rider.flight.time : time) });
      const { rider } = session;
      expect(time).toBeGreaterThan(1.7);
      expect(time).toBeLessThan(3.4);
      expect(groundAt(place.ground, rider.x, rider.y, { z: 0, gx: 0, gy: 0 }).gy).toBeLessThan(-0.3);
    }
  });
});

describe('tricks', () => {
  const name = (thumbs: Thumbs, hard: Hard = 0): string => {
    const { tally } = ride(thumbs, { hard }).session;
    const { core, extras } = tally.tricks.find(({ metres }) => !metres) ?? { core: 'none', extras: [] };
    return [core, ...extras].join(' ') + (tally.falls ? ' fall' : '');
  };
  it('lands flips on every jump, however hard it is', () => {
    for (const hard of LEVELS) for (const stage of JUMPS) expect(name(over(stage, flips(1)), hard)).toBe('Backflip Safety');
    expect(name(over(4, flips(2)))).toBe('Double Backflip Safety');
    expect(name(over(4, flips(1, { slideY: 1 })))).toBe('Frontflip Safety');
  });
  it('spins to both sides', () => {
    expect(name(over(2, spins(2)))).toBe('Right 360');
    expect(name(over(4, spins(3, -1)))).toBe('Left 540');
  });
  it('corks', () => {
    expect(name(over(4, flips(1, { steer: 1 })))).toMatch(/^Cork \d+/);
    expect(name(over(4, flips(1, { steer: 1, slideY: 1 })))).toMatch(/^Misty \d+/);
  });
  it('grabs by where the thumb is', () => {
    expect(name(over(2, grabs(0)))).toBe('Safety grab');
    expect(name(over(2, grabs(1)))).toBe('Tail grab');
    expect(name(over(2, grabs(-1)))).toBe('Mute grab');
  });
  it('flies off The Drop with the button held, and fills its diamond', () => {
    expect(ride(over(1, flips(1))).session.diamonds[1]).toBe('done');
  });
  it('falls when the flip never ends, gets up, and rides on', () => {
    const { session, cues } = ride(over(2, () => ({ hold: true, slideY: -1 })));
    expect(session.tally.falls).toBe(1);
    expect(cues).toContain('fall');
    expect(session.diamonds[2]).toBe('missed');
    expect(session.phase).toBe('done');
  });
  it('gives more for a row of tricks', () => {
    const every: Thumbs = (session) => Object.assign({}, ...[1, 2, 3, 4].map((stage) => over(stage, flips(1))(session)).filter((input) => Object.values(input).some(Boolean)));
    const { session } = ride(every);
    expect(session.diamonds).toEqual(STAGES.map(() => 'done'));
    expect(session.chain).toBe(5);
    expect(session.score).toBeGreaterThan(3500);
  });
});

describe('rails', () => {
  it('slides sideways, and comes off forwards', () => {
    const { session } = ride(({ rider }) => ({ steer: rider.slide && rider.slide.yaw < 1.2 ? 1 : 0 }), { stop: ({ rider }) => rider.y > 85 });
    expect(session.tally.tricks[0]!.core).toMatch(/^Rail slide/);
    expect(session.rider.backwards).toBe(false);
  });
  it('is on all three rails at the top, and on a tube after a jump', () => {
    for (const x of [-7.4, 0, 7.4]) expect(ride(nothing, { x, stop: ({ rider }) => rider.y > 85 }).session.tally.metres).toBeGreaterThan(8);
    const { session, cues } = ride(({ rider }) => ({ steer: rider.y > 80 && !rider.slide ? Math.max(-1, Math.min(1, (7.4 - rider.x) * 0.25 - rider.heading * 1.5)) * (rider.flight ? 0.35 : 1) : 0 }));
    expect(session.diamonds[3]).toBe('done');
    expect(cues.filter((cue) => cue === 'rail').length).toBeGreaterThan(0);
  });
  it('jumps off with the button', () => {
    const { session } = ride(({ rider }) => ({ hold: rider.slide !== null && rider.slide.time > 0.2 && rider.slide.time < 0.5 }), { stop: ({ rider }) => rider.y > 68 });
    expect(session.rider.slide).toBeNull();
  });
});

describe('random thumbs', () => {
  it('never break the ride or the body', () => {
    let seed = 7;
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const hard of LEVELS) {
      let left = 0;
      let input = {};
      const { session } = ride(() => {
        left -= 1;
        if (left < 0) {
          left = 10 + random() * 40;
          input = { steer: random() * 2 - 1, hold: random() < 0.5, slideX: random() * 3 - 1.5, slideY: random() * 3 - 1.5 };
        }
        return input;
      }, { hard, each: ({ body, camera, rider }) => {
        if (body.S.length !== PARTS * 7 || !body.S.every(Number.isFinite) || ![camera.x, camera.y, camera.z, camera.yaw, camera.pitch, rider.x, rider.y, rider.z].every(Number.isFinite)) throw new Error('not a number');
      } });
      expect(session.phase).toBe('done');
    }
  });
});
