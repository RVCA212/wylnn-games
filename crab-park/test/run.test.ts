import { describe, expect, it } from 'vitest';
import { createRun, hudOf, learnPoses, spotOf, start, step, type Cue, type Run } from '../src/ride/run';
import { Pads } from '../src/ride/thumbs';
import { readPoses } from './poses';

const poses = readPoses();
const newRun = (spot: string): Run => {
  const run = createRun({ best: 0, step: 0, spot });
  learnPoses(run, poses);
  return run;
};
const DT = 1 / 60;

/** Plays with two thumbs like a person: winds up one way, flicks the other way at the lip, and grabs in the air. */
function jump(spot: string, [x, y]: readonly [number, number], grab: 'handL' | 'handR' | null = null, early = 0.25) {
  const run = newRun(spot);
  const pads = new Pads();
  pads.place(844, 390, { top: 0, right: 47, bottom: 21, left: 47 });
  const { rest, spots, right } = pads;
  const r = right.radius;
  const finger = (id: number, dx: number, dy: number, t: number) => ({ id, x: dx, y: dy, t });
  const heard: Cue['type'][] = [];
  const words = new Set<string>();
  let flicked = false;
  let grabbing = false;
  let t = 0;
  pads.touch([finger(1, rest.right.x, rest.right.y, 0)], [], false);
  pads.touch([finger(1, rest.right.x + x * r, rest.right.y + y * r, 0.05)], [], false);
  for (; t < 9; t += DT) {
    const { ctrl } = run.sim;
    if (!flicked && ctrl.lip && ctrl.lip.t < early) {
      flicked = true;
      for (let k = 1; k <= 4; k += 1) pads.touch([finger(1, rest.right.x + x * r * (1 - k / 2), rest.right.y + y * r * (1 - k / 2), t + k * 0.008)], [], false);
      pads.touch([], [finger(1, rest.right.x - x * r, rest.right.y - y * r, t + 0.034)], false);
    }
    if (grab && flicked && !ctrl.grounded && ctrl.airT > 0.25) {
      const holds = ctrl.airT < 1.0;
      if (holds && !grabbing) pads.touch([finger(2, spots[grab].x, spots[grab].y, t)], [], false);
      if (!holds && grabbing) pads.touch([], [finger(2, spots[grab].x, spots[grab].y, t)], false);
      grabbing = holds;
    }
    step(run, pads, DT, false);
    heard.push(...run.cues.splice(0).map(({ type }) => type));
    const { turned, grab: held } = hudOf(run);
    if (turned) words.add(turned);
    if (held) words.add(held.split(' ')[0]!);
    if (run.call && flicked) break;
  }
  return { run, heard, words, title: run.call?.title ?? '' };
}

describe('a ride', () => {
  it('begins with a skier who stands still, and rolls down the park', () => {
    const run = newRun('Top');
    const [x, y, z] = run.S;
    for (let i = 0; i < 180; i += 1) step(run, null, DT, false);
    expect(run.effects.crashed).toBe(false);
    expect(run.S[2]!).toBeLessThan(z! - 2);
    expect(run.S[1]!).toBeLessThan(y!);
    expect(Math.abs(run.S[0]! - x!)).toBeLessThan(0.5);
    expect(hudOf(run).speed).toBeGreaterThan(5);
  });

  it('gives a spin for a wind-up and a flick to the other side', () => {
    const { title, heard, run } = jump('Wall', [1, 0]);
    expect(title).toMatch(/\b(180|360|540|720)\b/);
    expect(heard).toContain('land');
    expect(run.best).toBeGreaterThan(100);
  });

  it('gives a grab for a mitten in the air', () => {
    const { heard, words } = jump('Wall', [1, 0], 'handR');
    expect(heard).toContain('grab');
    expect([...words].some((word) => /^(Safety|Mute|Stale|Japan|Critical|Nose|Tail)$/.test(word))).toBe(true);
  });

  it('gives a frontflip for a flick up and a backflip for a flick down', () => {
    expect(jump('Big Air', [0, 1]).title).toMatch(/frontflip/i);
    expect(jump('Big Air', [0, -1]).title).toMatch(/backflip/i);
  });

  it('slides a rail from the start at the rails', () => {
    const run = newRun('Rails');
    const heard: string[] = [];
    for (let i = 0; i < 60 * 5 && !run.call; i += 1) {
      step(run, null, DT, false);
      heard.push(...run.cues.splice(0).map(({ type }) => type));
    }
    expect(heard).toContain('rail');
    expect(run.call?.title).toMatch(/50-50|slide/i);
  });

  it('starts over at the same place, and tells about a fall', () => {
    const run = newRun('Wall');
    for (let i = 0; i < 30; i += 1) step(run, null, DT, false);
    run.sim.ctrl.crash('balance');
    step(run, null, DT, false);
    expect(run.call).toMatchObject({ title: 'Ouch', bad: true });
    expect(run.cues.some(({ type }) => type === 'crash')).toBe(true);
    start(run);
    expect(run.call).toBeNull();
    expect(run.effects.crashed).toBe(false);
    expect(-run.S[2]!).toBeCloseTo(spotOf('Wall').s, 0);
  });

  it('has every pose ready that a grab needs', () => {
    const { run } = jump('Wall', [1, 0], 'handL');
    expect(Object.keys(run.sim.rider.grabCache)).toHaveLength(poses.notes.keys.length);
  });
});
