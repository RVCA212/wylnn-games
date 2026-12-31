import { describe, expect, it } from 'vitest';
import { lineOf, noteOf } from '../src/sim/compare';
import { BEAT, lengthOf, millisOf, momentOf, packTape, placeAt, timeAt, unpackTape } from '../src/sim/tape';
import { RUN } from '../src/world/runs';
import { done, dropped, nobody, play, racerOf } from './support/ride';

/** A whole ride. */
function ridden(lands: number | null = 0.05): ReturnType<typeof dropped> {
  const session = dropped(RUN.id);
  play(session, racerOf(session.place, { cuts: [0], lands }), done);
  return session;
}

describe('a ride on tape', () => {
  it('shows the racer where they were', () => {
    const session = dropped(RUN.id);
    const thumbs = racerOf(session.place, {});
    const seen: [number, number, number, number][] = [];
    play(session, (now) => {
      const { x, y, z } = now.was;
      seen.push([(now.steps - 1) / 120, x, y, z]);
      return thumbs(now);
    }, done);
    const { tape } = session.recorder;
    let worst = 0;
    for (const [time, x, y, z] of seen.slice(60, -20)) {
      const at = momentOf(tape, time - 1 / 120);
      worst = Math.max(worst, Math.hypot(at.x - x, at.y - y, at.z - z));
    }
    expect(worst).toBeLessThan(0.5);
  });

  it('knows when the racer came by, and goes only forward', () => {
    const { recorder } = ridden();
    let before = -1;
    for (let y = 0; y < 980; y += 13) {
      const time = timeAt(recorder.tape, y);
      expect(time).toBeGreaterThan(before);
      expect(momentOf(recorder.tape, time).y).toBeCloseTo(y, 0);
      before = time;
    }
  });

  it('comes back from the save as it was, and is small', () => {
    const session = ridden();
    const seconds = session.millis! / 1000;
    const list = packTape(session.recorder.tape, seconds);
    // All of the save data together may take a megabyte.
    expect(JSON.stringify(list).length).toBeLessThan(40_000);
    const tape = unpackTape(JSON.parse(JSON.stringify(list)))!;
    expect(lengthOf(tape)).toBeGreaterThan(seconds - BEAT);
    for (let i = 0; i < tape.count; i += 9) {
      const [a, b] = [placeAt(tape, i), placeAt(session.recorder.tape, i)];
      expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(0.02);
    }
  });

  it('knows its time, also when it comes from the save', () => {
    for (const lands of [0.05, 0.16, null]) {
      const session = ridden(lands);
      expect(millisOf(session.recorder.tape, RUN.long + 50)).toBe(Infinity);
      // The results come a moment after the finish line.
      play(session, nobody, 1);
      const tape = unpackTape(packTape(session.recorder.tape, session.millis! / 1000))!;
      expect(Math.abs(millisOf(tape, RUN.long) - session.millis!)).toBeLessThan(5);
    }
  });

  it('is not made of anything else', () => {
    for (const saved of [null, undefined, 7, 'x', {}, [], [1, 2, 3], Array(400).fill(0.5), Array(441).fill('1')]) expect(unpackTape(saved)).toBeNull();
  });
});

describe('two rides held against each other', () => {
  it('tell where the most was won or lost: behind a landing, and not before the first one', () => {
    const [good, bad] = [ridden(), ridden(null)];
    const [won, lost] = [noteOf(good.recorder.tape, good.millis! / 1000, bad.recorder.tape)!, noteOf(bad.recorder.tape, bad.millis! / 1000, good.recorder.tape)!];
    expect(won.seconds).toBeGreaterThan(0.2);
    expect(lost.seconds).toBeLessThan(-0.2);
    for (const { at } of [won, lost]) expect(at.y).toBeGreaterThan(420);
  });

  it('have nothing to tell when there is only one, or when both are the same', () => {
    const { recorder, millis } = ridden();
    expect(noteOf(recorder.tape, millis! / 1000, null)).toBeNull();
    expect(noteOf(recorder.tape, millis! / 1000, recorder.tape)).toBeNull();
  });

  it('are a line from the start to the finish, and no farther', () => {
    const { recorder, millis } = ridden();
    const line = lineOf(recorder.tape, millis! / 1000);
    expect(line[0]!.y).toBeLessThan(0);
    expect(line.at(-1)!.y).toBeGreaterThan(RUN.long - 5);
    expect(line.at(-1)!.y).toBeLessThan(RUN.long + 1);
    for (let i = 1; i < line.length; i += 1) expect(line[i]!.y).toBeGreaterThanOrEqual(line[i - 1]!.y);
  });
});

it('stands still before its beginning and after its end', () => {
  const session = dropped(RUN.id);
  play(session, nobody, 3);
  const { tape } = session.recorder;
  for (const time of [-1, 99]) expect(momentOf(tape, time).speed).toBe(0);
  expect(momentOf(tape, 1.5).speed).toBeGreaterThan(5);
});
