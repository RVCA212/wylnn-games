import { describe, expect, it } from 'vitest';
import { clockOf, createSession, gapOf, start, stepSession } from '../src/sim/session';
import { RUN } from '../src/world/runs';
import { done, dropped, nobody, placeOf, play, put, racerOf } from './support/ride';

describe('the clock', () => {
  it('stands until the gate opens, and starts once', () => {
    const session = createSession(placeOf(RUN.id));
    stepSession(session, { steer: 0, brake: 0, tap: true }, 0.1);
    expect(clockOf(session)).toBe(0);
    start(session);
    start(session);
    expect(session.cues).toEqual([{ kind: 'go' }]);
    play(session, nobody, 1);
    expect(clockOf(session)).toBeCloseTo(1000, -1);
  });

  it('stops at the line, in thousandths of a second, and not before', () => {
    const session = dropped(RUN.id);
    put(session, RUN.long - 30, 0, 30);
    const cues = play(session, nobody, done);
    expect(session.racer.y).toBeGreaterThanOrEqual(RUN.long);
    expect(cues.at(-1)).toEqual({ kind: 'finish', millis: session.millis });
    // 30 metres down a slope, at 30 metres a second.
    expect(session.millis).toBeGreaterThan(980);
    expect(session.millis).toBeLessThan(1100);
    const { millis } = session;
    play(session, nobody, 4);
    expect(session.millis).toBe(millis);
    expect(clockOf(session)).toBe(millis);
    expect(session.racer.mode).toBe('stop');
    expect(session.racer.speed).toBeLessThan(0.5);
  });

  it('is fair: a slow phone and a fast one give the same time', () => {
    const times = [1 / 30, 1 / 60, 1 / 120].map((frame) => {
      const session = dropped(RUN.id);
      // The same thumbs at the same moments, whatever the pictures do.
      play(session, ({ steps }) => ({ steer: Math.floor(steps / 60) % 2 ? 0.3 : -0.3 }), done, frame);
      return session.millis!;
    });
    expect(Math.max(...times) - Math.min(...times)).toBeLessThan(40);
  });

  it('does not lose or win time when a picture takes too long', () => {
    const session = dropped(RUN.id);
    stepSession(session, { steer: 0, brake: 0, tap: false }, 5);
    expect(clockOf(session)).toBeLessThanOrEqual(120);
  });
});

describe('what is counted', () => {
  it('is the speed, the air, the landings in the ring, the close calls and the falls', () => {
    for (const [cuts, jumps, air] of [[[], 2, 1.5], [[0], 3, 6], [[1], 4, 5]] as const) {
      const session = dropped(RUN.id);
      const cues = play(session, racerOf(session.place, { cuts }), done);
      const lands = cues.filter((cue) => cue.kind === 'land' && cue.landing.quality !== 'small');
      expect(session.tally).toMatchObject({ jumps: lands.length, good: lands.length, falls: 0, close: cues.filter(({ kind }) => kind === 'close').length });
      expect(session.tally.jumps).toBe(jumps);
      // From 90 to 100 miles an hour.
      expect(session.tally.top).toBeGreaterThan(40.2);
      expect(session.tally.top).toBeLessThan(44.8);
      expect(session.tally.air).toBeGreaterThan(air);
    }
  });
});

describe('the gap to the best ride', () => {
  it('grows while the racer is slower and shrinks while they are faster', () => {
    const best = dropped(RUN.id);
    play(best, racerOf(best.place, { lands: null }), done);
    const session = createSession(placeOf(RUN.id), best.recorder.tape);
    expect(gapOf(session)).toBeNull();
    start(session);
    play(session, racerOf(session.place, { lands: null }), 5);
    expect(Math.abs(gapOf(session)!)).toBeLessThan(0.02);
    play(session, () => ({ brake: 1 }), 1);
    const slow = gapOf(session)!;
    expect(slow).toBeGreaterThan(0.1);
    play(session, racerOf(session.place, {}), ({ racer }) => racer.y > RUN.long - 15);
    // What is on the clock at the finish is the gap that was shown just before.
    const last = gapOf(session)!;
    play(session, nobody, done);
    expect(Math.abs((session.millis! - best.millis!) / 1000 - last)).toBeLessThan(0.1);
    expect(gapOf(session)).toBeNull();
  });
});
