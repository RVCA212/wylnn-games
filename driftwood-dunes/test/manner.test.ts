import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { act, newActing } from '../src/golfer/manner';
import { readModel } from '../src/golfer/model';
import { BONES, HOLDS, ROWS, ballSpot, newPosed, poseGolfer, skeletonOf, type Manner, type Posed, type Vec3 } from '../src/golfer/rig';
import { holdOf } from '../src/render/show';
import { newPlay, skipIntro, step, swingOf, tap, type Outcome, type Play } from '../src/sim/play';
import { newRound } from '../src/sim/round';
import { theLand } from './support/land';

const file = readFileSync(new URL('../assets/person/person.glb', import.meta.url));
const model = readModel(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
const skeleton = skeletonOf(model.joints);
const land = theLand();
const FRAME = 1 / 60;
const far = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

interface Seen {
  phase: Play['phase'];
  time: number;
  hold: keyof typeof HOLDS;
  manner: Manner;
  posed: Posed;
}

/** Stands `back` metres from a hole, or on its tee, waits, and plays one shot. Tells every frame of it. */
function shot(q: { hole?: number; back?: number; wait?: number; late?: number; off?: number }): { seen: Seen[]; play: Play; ended: Outcome['kind'] | undefined } {
  const round = newRound({ holes: [q.hole ?? 0], level: 'casual', weather: 'still', seed: 7 }, land);
  if (q.back !== undefined) {
    const { pin } = newPlay(land, round);
    const [dx, dz] = [round.ball.x - pin.x, round.ball.z - pin.z];
    const scale = q.back / Math.hypot(dx, dz);
    round.ball = { x: pin.x + dx * scale, z: pin.z + dz * scale };
    round.shots = round.strokes = 2;
  }
  const play = newPlay(land, round);
  skipIntro(play);
  const acting = newActing();
  const seen: Seen[] = [];
  let now = 100;
  const frame = (): void => {
    now += FRAME;
    step(play, FRAME, now);
    const hold = holdOf(play.club, play.type);
    const manner = { ...act(acting, play, FRAME) };
    seen.push({ phase: play.phase, time: play.time, hold, manner, posed: poseGolfer(skeleton, HOLDS[hold], swingOf(play, now), newPosed(), manner) });
  };
  while (play.time < (q.wait ?? 0.2)) frame();
  tap(play, now);
  const top = now + play.plan.power * (1 + (q.off ?? 0)) * play.level.back;
  while (now + FRAME < top) frame();
  tap(play, top);
  const strike = top + play.level.down + (q.late ?? 0);
  while (now + FRAME < strike) frame();
  tap(play, strike);
  let ended: Outcome['kind'] | undefined;
  while (play.phase === 'swing' || play.phase === 'flight' || play.phase === 'result') {
    ended = play.outcome?.kind ?? ended;
    frame();
  }
  // The last frame is already of what comes next.
  seen.pop();
  return { seen, play, ended };
}

const SHOTS = {
  drive: shot({ wait: 11 }),
  hurried: shot({ wait: 1.35 }),
  poor: shot({ late: 0.09 }),
  iron: shot({ hole: 2, wait: 3.6 }),
  chip: shot({ back: 24, wait: 2 }),
  putt: shot({ back: 2.5, wait: 4 }),
  short: shot({ back: 6, off: -0.45 }),
};

describe('what the golfer does besides the swing', () => {
  it('never lets go of the club, but for joy', () => {
    for (const { seen } of Object.values(SHOTS)) {
      for (const { posed, manner } of seen) {
        expect(far(posed.wrists[0], posed.grips[0])).toBeLessThan(0.012);
        if (manner.cheer === 0) expect(far(posed.wrists[1], posed.grips[1])).toBeLessThan(0.012);
      }
    }
  });

  it('only turns its bones, and keeps the club out of the ground', () => {
    let worst = 0;
    let lowest = Infinity;
    for (const { seen } of Object.values(SHOTS)) {
      for (const { posed } of seen) {
        lowest = Math.min(lowest, posed.club.head.z);
        for (let bone = 0; bone < BONES.length; bone += 1) {
          const m = posed.bones.subarray(bone * ROWS, bone * ROWS + ROWS);
          for (const a of [0, 4, 8]) for (const b of [0, 4, 8]) worst = Math.max(worst, Math.abs(m[a]! * m[b]! + m[a + 1]! * m[b + 1]! + m[a + 2]! * m[b + 2]! - (a === b ? 1 : 0)));
        }
      }
    }
    expect(worst).toBeLessThan(1e-4);
    expect(lowest).toBeGreaterThan(-0.005);
  });

  it('moves smoothly before the shot, and after it', () => {
    for (const { seen } of Object.values(SHOTS)) {
      for (let i = 1; i < seen.length; i += 1) {
        const [a, b] = [seen[i - 1]!, seen[i]!];
        // The swing itself is as fast as it is.
        if (b.phase === 'swing' || (b.phase === 'flight' && b.time < 0.55)) continue;
        for (const wrist of [0, 1] as const) expect(far(a.posed.wrists[wrist], b.posed.wrists[wrist])).toBeLessThan(0.07);
        expect(far(a.posed.club.head, b.posed.club.head)).toBeLessThan(0.12);
        // The head and the hips: how far each has moved.
        for (const bone of [0, 4]) {
          const place = (p: Posed): Vec3 => {
            const m = p.bones.subarray(bone * ROWS);
            const at = skeleton.at[bone]!;
            return { x: m[0]! * at.x + m[1]! * at.y + m[2]! * at.z + m[3]!, y: m[4]! * at.x + m[5]! * at.y + m[6]! * at.z + m[7]!, z: m[8]! * at.x + m[9]! * at.y + m[10]! * at.z + m[11]! };
          };
          expect(far(place(a.posed), place(b.posed))).toBeLessThan(0.02);
        }
      }
    }
  });

  it('waggles the club and looks at the target while it waits, but only looks over a putt', () => {
    const waiting = (seen: Seen[]): Manner[] => seen.filter((s) => s.phase === 'aim').map((s) => s.manner);
    const most = (manners: Manner[], of: 'waggle' | 'look'): number => Math.max(...manners.map((m) => m[of]));
    expect(most(waiting(SHOTS.drive.seen), 'waggle')).toBeGreaterThan(0.95);
    expect(most(waiting(SHOTS.drive.seen), 'look')).toBeGreaterThan(0.95);
    expect(most(waiting(SHOTS.putt.seen), 'waggle')).toBe(0);
    expect(most(waiting(SHOTS.putt.seen), 'look')).toBeGreaterThan(0.95);
  });

  it('is back at the ball when it strikes, whenever the tap comes', () => {
    for (const { seen } of Object.values(SHOTS)) {
      const last = seen.filter((s) => s.phase === 'swing').at(-1)!;
      expect(last.manner.waggle).toBe(0);
      expect(last.manner.look).toBe(0);
      const hold = HOLDS[last.hold];
      const { club } = poseGolfer(skeleton, hold, { part: 'down', at: 0 }, newPosed(), last.manner);
      expect(far(club.head, { ...ballSpot(hold), z: club.head.z })).toBeLessThan(0.02);
    }
  });

  it('holds the finish of a good strike, and drops the club after a poor one', () => {
    const restAt = (seen: Seen[], time: number): number => seen.find((s) => s.phase === 'flight' && s.time >= time)!.manner.rest;
    expect(SHOTS.drive.play.lastSwing!.contact).toBe('perfect');
    expect(restAt(SHOTS.drive.seen, 2.3)).toBe(0);
    expect(['poor', 'fat', 'thin']).toContain(SHOTS.poor.play.lastSwing!.contact);
    expect(restAt(SHOTS.poor.seen, 1.8)).toBeGreaterThan(0.6);
  });

  it('lifts the putter for a putt that drops, and hangs its head for one that does not', () => {
    const result = (seen: Seen[]): Manner[] => seen.filter((s) => s.phase === 'result').map((s) => s.manner);
    expect(SHOTS.putt.ended).toBe('holed');
    expect(Math.max(...result(SHOTS.putt.seen).map((m) => m.cheer))).toBeGreaterThan(0.95);
    expect(Math.max(...result(SHOTS.putt.seen).map((m) => m.slump))).toBe(0);
    expect(SHOTS.short.ended).toBe('play');
    expect(Math.max(...result(SHOTS.short.seen).map((m) => m.slump))).toBe(1);
    expect(Math.max(...result(SHOTS.short.seen).map((m) => m.cheer))).toBe(0);
  });
});
