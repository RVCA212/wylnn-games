import { describe, expect, it } from 'vitest';
import { bank, newProfile } from '../src/sim/profile';
import { createShow, enter, shownOf, stepShow } from '../src/sim/show';
import { heightAt, hoodAt } from '../src/world/ground';
import { RUNS, runOf } from '../src/world/runs';
import { aim, both, dropped, flips, placeOf, play } from './support/ride';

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
    const { kickers } = placeOf('glacier-mile').ground;
    for (const kicker of kickers) {
      const at = (along: number, across = 0): number => hoodAt(kickers, kicker.x + kicker.dx * along + kicker.dy * across, kicker.y + kicker.dy * along - kicker.dx * across);
      let before = at(-kicker.long - 1);
      expect(before).toBe(0);
      for (let along = -kicker.long - 1; along < 14; along += 0.1) {
        const now = at(along);
        expect(Math.abs(now - before)).toBeLessThan(0.06);
        if (along < 0) expect(now).toBeGreaterThanOrEqual(kicker.radius - Math.sqrt(kicker.radius ** 2 - Math.max(0, along + kicker.long) ** 2) - 1e-6);
        before = now;
      }
      expect(at(13)).toBe(0);
      expect(at(-1, kicker.half + 6)).toBe(0);
      expect(at(-1, kicker.half - 0.5)).toBeCloseTo(at(-1), 6);
    }
  });

  it('keeps the rider in the picture, below its middle', () => {
    const session = dropped('ridge-line');
    let [left, right, low, high] = [0, 0, Infinity, -Infinity];
    play(session, (now) => {
      const { camera, pose } = now;
      if (now.time > 1) {
        const [x, y, z] = [pose.x - camera.x, pose.y - camera.y, pose.z + 0.8 - camera.z];
        const flat = Math.hypot(x, y);
        const side = Math.atan2(x, y) - camera.yaw;
        const up = Math.atan2(z, flat) - camera.pitch;
        left = Math.min(left, side);
        right = Math.max(right, side);
        low = Math.min(low, up);
        high = Math.max(high, up);
        expect(flat).toBeGreaterThan(2.5);
        expect(flat).toBeLessThan(12);
      }
      return both(aim, flips(1))(now);
    }, ({ phase }) => phase === 'done', 1 / 60);
    // A phone shows 17 degrees to each side, and more than 30 up and down.
    expect(Math.max(-left, right)).toBeLessThan(0.26);
    expect(low).toBeGreaterThan(-0.34);
    expect(high).toBeLessThan(0.3);
  });

  it.each([['spruce-alley', 5], ['ridge-line', 8], ['last-light', 13]] as const)('films the one who tumbles, wherever they roll, until they stand again: %s', (id, seed) => {
    const random = dice(seed);
    const session = dropped(id);
    const { body, camera, rider } = session;
    let [next, falls, across, low, high] = [0, 0, 0, 0, 0];
    let [steer, hold, down] = [0, false, false];
    play(session, ({ time }) => {
      const hips = body.places[0]!;
      if (body.fall || body.rise) {
        if (!down) falls += 1;
        const [x, y] = [hips.x - camera.x, hips.y - camera.y];
        const half = Math.tan((camera.fov * Math.PI) / 360);
        // 1 is the edge of the picture, on a phone that is twice as high as it is wide.
        across = Math.max(across, Math.abs(Math.tan(Math.atan2(x, y) - camera.yaw)) / (half / 2));
        const up = Math.tan(Math.atan2(hips.z - camera.z, Math.hypot(x, y)) - camera.pitch) / half;
        [low, high] = [Math.min(low, up), Math.max(high, up)];
      }
      down = body.fall !== null || body.rise !== null;
      if (time >= next) {
        next = time + 0.1 + random() * 0.9;
        [steer, hold] = [random() < 0.4 ? 0 : random() * 2 - 1, random() < 0.5];
      }
      return { steer, hold, slideY: -1 };
    }, ({ phase }) => phase === 'done', 1 / 60);
    expect(falls).toBeGreaterThan(5);
    expect(rider.mode).not.toBe('fall');
    expect(across).toBeLessThan(0.9);
    // The controls begin below 0.6.
    expect(low).toBeGreaterThan(-0.75);
    expect(high).toBeLessThan(0.7);
  });

  it.each([['first-chair', 1], ['spruce-alley', 2], ['ridge-line', 3], ['last-light', 4], ['hairpins', 5], ['home-run', 6]] as const)('stays calm when the thumbs do anything at all: %s', (id, seed) => {
    const random = dice(seed);
    const show = createShow(placeOf(id), newProfile());
    enter(show, 'drop');
    const input = { steer: 0, hold: false, slideX: 0, slideY: 0 };
    let [next, clock, stuck, jolt, lowest] = [0, 0, 0, 0, Infinity];
    let before: { x: number; y: number; z: number; v: number[] | null } | null = null;
    while (!show.signs.includes('finish')) {
      if (clock >= next) {
        next = clock + 0.05 + random() * 0.8;
        Object.assign(input, { steer: random() < 0.35 ? 0 : random() * 2 - 1, hold: random() < 0.5, slideX: random() * 3 - 1.5, slideY: random() * 3 - 1.5 });
      }
      const dt = random() < 0.01 ? 1 / 12 : 1 / 60;
      show.signs.length = 0;
      stepShow(show, input, dt);
      clock += dt;
      const { rider } = show.session;
      show.session.cues.length = 0;
      const { camera, body } = shownOf(show);
      if (body.rows.some((value) => !Number.isFinite(value)) || !Number.isFinite(camera.x + camera.y + camera.z + camera.yaw + camera.pitch)) throw new Error('A picture without a place');
      stuck = rider.mode !== 'stop' && show.scene === 'run' && Math.hypot(rider.vx, rider.vy) < 2 ? stuck + dt : 0;
      expect(stuck).toBeLessThan(2);
      expect(clock).toBeLessThan(260);
      if (show.scene !== 'run') continue;
      lowest = Math.min(lowest, camera.z - heightAt(show.place.ground, camera.x, camera.y));
      const v: number[] | null = before && [(camera.x - before.x) / dt, (camera.y - before.y) / dt, (camera.z - before.z) / dt];
      if (v && before!.v) jolt = Math.max(jolt, Math.hypot(...v.map((value, i) => value - before!.v![i]!)));
      before = { x: camera.x, y: camera.y, z: camera.z, v };
    }
    expect(jolt).toBeLessThan(9);
    expect(lowest).toBeGreaterThan(0.45);
    const { score, time, tally } = show.session;
    bank(newProfile(), runOf(id).id, tally, score);
    // What the leaderboard takes, see `wylnn.json`.
    expect(score).toBeLessThan(200_000);
    expect(score / time).toBeLessThan(1500);
  });
});

it('has a plan for every run that is played here', () => {
  expect(RUNS.map(({ id }) => id)).toEqual(['first-chair', 'spruce-alley', 'glacier-mile', 'ridge-line', 'last-light', 'new-snow', 'wolf-gully', 'hairpins', 'airline', 'home-run']);
});
