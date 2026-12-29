import { describe, expect, it } from 'vitest';
import { createSession, start, timesOf, type Session } from '../src/sim/session';
import { RUNS } from '../src/world/runs';
import { aim, both, dropped, flips, nobody, placeOf, play, put } from './support/ride';

const done = ({ phase }: Session): boolean => phase === 'done';

describe('one way down', () => {
  it('starts once, with the first diamond lit', () => {
    const session = createSession(placeOf('first-chair'), 1, true);
    expect(session.diamonds).toEqual(['now', 'later', 'later', 'later']);
    start(session);
    start(session);
    expect(session.cues).toEqual(['go']);
    expect(session.score).toBe(0);
  });

  it('gives points for gates, and more in a row', () => {
    const session = dropped('first-chair');
    const cues = play(session, aim, done);
    const { gates } = session.place.ground.course.plan;
    expect(session.tally.gates).toBe(gates.length);
    expect(cues.filter((cue) => cue === 'gate')).toHaveLength(gates.length);
    expect(cues.filter((cue) => cue === 'flow').length).toBeGreaterThan(2);
    // 50 for each, times 1, 1.5, 2, 2.5 and 3.
    expect(session.score).toBe(gates.reduce((sum, _, i) => sum + 50 * timesOf(i), 0));
    expect(cues.at(-1)).toBe('finish');
  });

  it('halves the row at a gate that was missed', () => {
    const session = dropped('first-chair');
    session.chain = 9;
    put(session, 100, 0, 15);
    const cues = play(session, () => ({ steer: -1 }), ({ gate }) => gate > 1);
    expect(cues).toContain('miss');
    expect(session.chain).toBe(4);
    expect(session.gates[1]).toBe(-1);
  });

  it('fills a diamond for every big jump with a trick', () => {
    const session = dropped('first-chair');
    const seen: string[] = [];
    const cues = play(session, both(aim, flips(1)), (now) => {
      const row = now.diamonds.map((diamond) => diamond[0]).join('');
      if (seen.at(-1) !== row) seen.push(row);
      return done(now);
    });
    expect(seen).toEqual(['nlll', 'dnll', 'ddnl', 'dddn', 'dddd']);
    expect(session.tally.tricks).toHaveLength(4);
    expect(session.tally.perfects).toBe(4);
    expect(cues.filter((cue) => cue === 'perfect')).toHaveLength(4);
    expect(session.tally.best?.name).toBe('Backflip');
  });

  it('leaves the diamond of a jump dark that was ridden without a trick, or ridden past', () => {
    const session = dropped('first-chair');
    const kicker = session.place.ground.kickers.find(({ big }) => big === 1)!;
    // Past the first one, and straight over the second.
    put(session, kicker.y - 30, 12, 15);
    play(session, nobody, ({ rider }) => rider.y > kicker.y + 32 && !rider.flight);
    expect(session.diamonds.slice(0, 3)).toEqual(['missed', 'missed', 'now']);
  });

  it('takes the row and the points away at a fall', () => {
    const session = dropped('last-light');
    const kicker = session.place.ground.kickers.find(({ big }) => big === 1)!;
    session.chain = 7;
    put(session, kicker.y - 40, 0, 22);
    const { score } = session;
    // Held to the snow, the second turn is only half done.
    const cues = play(session, both(aim, ({ rider }) => ({ flip: rider.flight !== null && rider.flight.left < 1.62 })), ({ tally }) => tally.falls > 0);
    expect(cues).toContain('fall');
    expect(session.chain).toBe(0);
    expect(session.score).toBe(score);
    expect(session.callout).toMatchObject({ tag: 'Fall', points: 0 });
    expect(session.diamonds[1]).toBe('missed');
    expect(session.tally.falls).toBe(1);
  });

  it('keeps the best trick on film, from before the jump until after the landing', () => {
    const session = dropped('ridge-line');
    play(session, both(aim, flips(2)), done);
    const tape = session.film.best!;
    expect(tape.title).toBe(session.tally.best!.name);
    expect(tape.points).toBe(session.tally.bestPoints);
    expect(tape.poses[0]!.mode).not.toBe('air');
    expect(tape.poses.at(-1)!.mode).not.toBe('air');
    expect(tape.poses.some(({ mode }) => mode === 'air')).toBe(true);
    expect(tape.poses.length).toBeLessThan(401);
    expect(tape.poses.length * tape.beat).toBeGreaterThan(3);
    // No holes in it.
    for (let i = 1; i < tape.poses.length; i += 1) {
      const [a, b] = [tape.poses[i - 1]!, tape.poses[i]!];
      expect(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)).toBeLessThan(2.6);
    }
  });

  it('is no longer and worth no less with slow motion', () => {
    const [fast, slow] = [false, true].map((slowMotion) => {
      const session = dropped('first-chair', { slowMotion });
      play(session, both(aim, flips(1)), done);
      return session;
    });
    expect(Math.abs(slow!.time - fast!.time)).toBeLessThan(1);
    expect(slow!.tally.perfects).toBe(4);
    expect(slow!.score).toBe(fast!.score);
  });

  it('fits into what the leaderboard takes', () => {
    // Far more than anybody can do: triple flips with a grab on every jump, all neat, at the highest multiple.
    for (const { gates, jumps } of RUNS) expect(gates.length * 150 + jumps.length * ((2200 * 1.1 + 400) * 1.1 * 3 + 100)).toBeLessThan(200_000);
  });
});
