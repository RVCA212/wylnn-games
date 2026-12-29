import { describe, expect, it } from 'vitest';
import type { GolferLook } from '../src/render/golfer';
import { newShowing, showPlay } from '../src/render/show';
import type { Stage } from '../src/render/stage';
import { newDirector } from '../src/sim/camera';
import { newPlay, skipIntro } from '../src/sim/play';
import { newRound } from '../src/sim/round';
import { theLand } from './support/land';

/** A stage that draws nothing and only listens to how the golfer is posed. */
function listeningStage(heard: (...pose: Parameters<GolferLook['pose']>) => void): Stage {
  const quiet = new Proxy({}, { get: () => () => {} });
  return {
    ground: quiet,
    ball: quiet,
    flag: quiet,
    path: quiet,
    trail: quiet,
    beacon: quiet,
    overlay: quiet,
    golfer: { feet: { x: 0, y: 0, z: 0 }, pose: heard, hide: () => {} },
    weather: () => {},
    draw: () => {},
  } as unknown as Stage;
}

describe('a round on the stage', () => {
  it('lets the golfer breathe, however long the round takes', () => {
    const land = theLand();
    const play = newPlay(land, newRound({ holes: [0], level: 'casual', weather: 'breeze', seed: 1 }, land));
    skipIntro(play);
    const breaths: number[] = [];
    const stage = listeningStage((_x, _z, _heading, _hold, _moment, manner) => breaths.push(manner.breath));
    const showing = newShowing();
    const { view } = newDirector();
    // The first minute, and one in the third hour.
    for (const start of [0, 2.5 * 3600]) {
      for (let at = 0; at < 60; at += 0.1) {
        play.clock = start + at;
        showPlay(stage, showing, play, view, play.clock, 0.1, 0, null);
      }
    }
    // The rig takes a breath from -1 to 1: more than that carries the hips away from the feet.
    expect(Math.min(...breaths)).toBeGreaterThanOrEqual(-1);
    expect(Math.max(...breaths)).toBeLessThanOrEqual(1);
    // And it does breathe.
    expect(Math.min(...breaths)).toBeLessThan(-0.9);
    expect(Math.max(...breaths)).toBeGreaterThan(0.9);
  });
});
