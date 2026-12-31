import { describe, expect, it } from 'vitest';
import { feelCue } from '../src/sim/camera';
import { IDLE, again, createShow, leaveGate, playAgain, rise, shownOf, stepShow } from '../src/sim/show';
import type { Landing } from '../src/sim/racer';
import { heightAt, hoodAt } from '../src/world/ground';
import { RUN } from '../src/world/runs';
import game from '../wylnn.json';
import { FRAME, placeOf, racerOf } from './support/ride';

/** The same row of numbers from 0 to 1 every time. */
function dice(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0;
    state ^= state >>> 12;
    return ((state >>> 0) % 1000003) / 1000003;
  };
}

describe('the one who films', () => {
  it('goes over the jumps on a soft way, never through their snow', () => {
    const { kickers } = placeOf(RUN.id).ground;
    expect(kickers.length).toBeGreaterThan(5);
    for (const kicker of kickers) {
      const at = (along: number): number => hoodAt(kickers, kicker.x + kicker.dx * along, kicker.y + kicker.dy * along);
      let before = at(-kicker.long - 1);
      expect(before).toBe(0);
      for (let along = -kicker.long - 1; along < 14; along += 0.1) {
        const now = at(along);
        expect(Math.abs(now - before)).toBeLessThan(0.07);
        before = now;
      }
      expect(at(13)).toBe(0);
    }
  });

  it.each([['The Trees', []], ['The Ramps', [0]], ['The Cliffs', [1]]] as const)('keeps the racer in the picture between the clock and the controls: %s', (_, cuts) => {
    const show = createShow(placeOf(RUN.id), null);
    again(show, null);
    leaveGate(show);
    const thumbs = racerOf(show.place, { cuts });
    let [side, low, high] = [0, 0, 0];
    while (show.session.millis === null) {
      stepShow(show, { ...IDLE, ...thumbs(show.session) }, FRAME);
      const { view, racer } = show;
      const [x, y, z] = [racer.pose.x - view.x, racer.pose.y - view.y, racer.pose.z + 0.8 - view.z];
      const half = Math.tan((view.fov * Math.PI) / 360);
      // 1 is the edge of the picture, on a phone that is twice as high as it is wide.
      side = Math.max(side, Math.abs(Math.tan(Math.atan2(x, y) - view.yaw)) / (half * 0.46));
      const up = Math.tan(Math.atan2(z, Math.hypot(x, y)) - view.pitch) / half;
      [low, high] = [Math.min(low, up), Math.max(high, up)];
    }
    expect(side).toBeLessThan(0.75);
    expect(low).toBeGreaterThan(-0.7);
    expect(high).toBeLessThan(0.5);
  });

  it('lets the racer get away for a moment after a landing that gives speed, and then catches up', () => {
    const gapsOf = (gift: number): number[] => {
      const show = createShow(placeOf(RUN.id), null);
      again(show, null);
      leaveGate(show);
      const gaps: number[] = [];
      for (let i = 0; i < 540; i += 1) {
        if (i === 300) feelCue(show.camera, { kind: 'land', landing: { quality: 'perfect', hit: 0, cost: -gift } as Landing });
        stepShow(show, IDLE, FRAME);
        gaps.push(Math.hypot(show.racer.pose.x - show.view.x, show.racer.pose.y - show.view.y));
      }
      return gaps;
    };
    const [plain, pushed] = [gapsOf(0), gapsOf(8)];
    expect(pushed[330]! - plain[330]!).toBeGreaterThan(0.6);
    expect(Math.abs(pushed[539]! - plain[539]!)).toBeLessThan(0.15);
  });

  it.each([1, 2, 3, 4, 5, 6])('stays calm when the thumbs do anything at all: %s', (seed) => {
    const random = dice(seed);
    const show = createShow(placeOf(RUN.id), null);
    again(show, null);
    leaveGate(show);
    const input = { steer: 0, brake: 0, tap: false };
    let [next, clock, stuck, jolt, lowest] = [0, 0, 0, 0, Infinity];
    let before: { x: number; y: number; z: number; v: number[] | null } | null = null;
    while (show.session.millis === null) {
      input.tap = random() < 0.04;
      if (clock >= next) {
        next = clock + 0.05 + random() * 0.8;
        Object.assign(input, { steer: random() < 0.35 ? 0 : random() * 2 - 1, brake: random() < 0.12 ? random() : 0 });
      }
      const dt = random() < 0.01 ? 1 / 12 : 1 / 60;
      stepShow(show, input, dt);
      clock += dt;
      const { racer } = show.session;
      show.session.cues.length = 0;
      const { view, body } = shownOf(show, dt);
      if (body.rows.some((value) => !Number.isFinite(value)) || !Number.isFinite(view.x + view.y + view.z + view.yaw + view.pitch)) throw new Error('A picture without a place');
      // Nobody gets stuck, wherever they end up.
      stuck = Math.hypot(racer.vx, racer.vy) < 2 && input.brake < 0.2 ? stuck + dt : 0;
      expect(stuck).toBeLessThan(2);
      expect(clock).toBeLessThan(400);
      lowest = Math.min(lowest, view.z - heightAt(show.place.ground, view.x, view.y));
      const v: number[] | null = before && [(view.x - before.x) / dt, (view.y - before.y) / dt, (view.z - before.z) / dt];
      // Close to the wall of a cliff the snow under the camera is suddenly metres higher. Only few ever get there from the side.
      const wall = RUN.cliffs.some(({ at }) => Math.abs(view.y - at) < 12) && racer.x > 30;
      if (v && before!.v && !wall) jolt = Math.max(jolt, Math.hypot(...v.map((value, i) => value - before!.v![i]!)));
      before = { x: view.x, y: view.y, z: view.z, v };
    }
    expect(jolt).toBeLessThan(7);
    expect(lowest).toBeGreaterThan(0.3);
    const { min, max } = game.leaderboards.result.millis;
    expect(show.session.millis).toBeGreaterThan(min);
    expect(show.session.millis).toBeLessThan(max);
  });

  it('never goes under the snow after the finish, in the replay, or on the way up', () => {
    for (const cuts of [[], [0], [1]]) {
      const show = createShow(placeOf(RUN.id), null);
      again(show, null);
      leaveGate(show);
      const thumbs = racerOf(show.place, { cuts });
      while (show.session.millis === null) stepShow(show, { ...IDLE, ...thumbs(show.session) }, FRAME);
      let lowest = Infinity;
      const look = (seconds: number): void => {
        for (let time = 0; time < seconds; time += FRAME) {
          stepShow(show, IDLE, FRAME);
          const { x, y, z } = show.view;
          lowest = Math.min(lowest, z - heightAt(show.place.ground, x, y));
        }
      };
      look(3);
      rise(show);
      look(3);
      playAgain(show);
      look(show.session.millis / 1000 + 2);
      expect(lowest).toBeGreaterThan(0.2);
    }
  });
});
