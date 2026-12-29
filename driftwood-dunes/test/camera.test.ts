import { describe, expect, it } from 'vitest';
import { distance } from '../src/sim/aim';
import { aboveView, direct, headingOf, mirrorView, newDirector, newMirror, onScreen, pick, type Angle, type Fitting, type View } from '../src/sim/camera';
import { newPlay, setTarget, skipIntro, step, tap, type Play } from '../src/sim/play';
import { newRound } from '../src/sim/round';
import { DISPLAY_LAG } from '../src/sim/meter';
import { theLand } from './support/land';

const land = theLand();
const ASPECT = 390 / 844;
const FRAME = 1 / 60;

const floor = (x: number, z: number): number => Math.max(land.heightAt(x, z), land.waterAt(x, z));
const fresh = (hole: number): Play => newPlay(land, newRound({ holes: [hole], level: 'casual', weather: 'breeze', seed: 3 }, land));

describe('the camera', () => {
  it('flies over every hole above the ground and ends with the flag in the picture', () => {
    for (let hole = 0; hole < 18; hole += 1) {
      const play = fresh(hole);
      const director = newDirector();
      let now = 0;
      let view: View = director.view;
      while (play.phase === 'intro') {
        view = direct(director, play, 'behind', FRAME, ASPECT);
        expect(view.y - floor(view.x, view.z), `hole ${hole + 1}`).toBeGreaterThan(4);
        now += FRAME;
        step(play, FRAME, now);
        if (play.phase !== 'intro') break;
        const flag = onScreen(view, ASPECT, play.pin.x, land.heightAt(play.pin.x, play.pin.z) + 2, play.pin.z);
        if (play.time > 5.2) {
          expect(flag.ahead, `hole ${hole + 1}`).toBeGreaterThan(5);
          expect(Math.abs(flag.x), `hole ${hole + 1}`).toBeLessThan(0.9);
          expect(Math.abs(flag.y), `hole ${hole + 1}`).toBeLessThan(0.9);
        }
      }
    }
  });

  it('stands behind the ball with the ball and the mark in the picture, on every tee', () => {
    for (let hole = 0; hole < 18; hole += 1) {
      const play = fresh(hole);
      skipIntro(play);
      const director = newDirector();
      const view = direct(director, play, 'behind', FRAME, ASPECT);
      const from = play.round.ball;
      const ball = onScreen(view, ASPECT, from.x, land.heightAt(from.x, from.z), from.z);
      expect(ball.ahead).toBeGreaterThan(3);
      expect(Math.abs(ball.x)).toBeLessThan(0.2);
      // Below the middle, above the buttons.
      expect(ball.y).toBeLessThan(-0.2);
      expect(ball.y).toBeGreaterThan(-0.6);
      const mark = onScreen(view, ASPECT, play.target.x, land.heightAt(play.target.x, play.target.z), play.target.z);
      expect(mark.ahead).toBeGreaterThan(20);
      expect(Math.abs(mark.x), `hole ${hole + 1}`).toBeLessThan(0.2);
      expect(mark.y, `hole ${hole + 1}`).toBeLessThan(0.55);
      expect(view.y - floor(view.x, view.z)).toBeGreaterThan(1);
      // The camera looks the way the shot goes.
      const heading = Math.atan2(play.target.x - from.x, -(play.target.z - from.z));
      expect(Math.cos(headingOf(view) - heading)).toBeGreaterThan(0.999);
    }
  });

  it('shows the ball, the mark and the flag from above, and finds the ground under a finger', () => {
    for (let hole = 0; hole < 18; hole += 1) {
      const play = fresh(hole);
      skipIntro(play);
      const view = aboveView(play, ASPECT, { x: 0, y: 0, z: 0, toX: 0, toY: 0, toZ: 0, fov: 1 });
      for (const spot of [play.round.ball, play.target, play.pin]) {
        const seen = onScreen(view, ASPECT, spot.x, land.heightAt(spot.x, spot.z), spot.z);
        expect(Math.abs(seen.x), `hole ${hole + 1}`).toBeLessThan(0.95);
        expect(Math.abs(seen.y), `hole ${hole + 1}`).toBeLessThan(0.95);
        // And back from the picture to the ground.
        const back = pick(view, ASPECT, land, seen.x, seen.y)!;
        expect(distance(back, spot), `hole ${hole + 1}`).toBeLessThan(1.5);
      }
      // The flag is above the ball on the picture.
      const ball = onScreen(view, ASPECT, play.round.ball.x, 0, play.round.ball.z);
      const flag = onScreen(view, ASPECT, play.pin.x, 0, play.pin.z);
      expect(flag.y).toBeGreaterThan(ball.y);
    }
  });

  it('keeps the hole clear of the panels on the map, and holds the map still under the finger', () => {
    const band = { top: 0.14, bottom: 0.35 };
    for (let hole = 0; hole < 18; hole += 1) {
      const play = fresh(hole);
      skipIntro(play);
      const director = newDirector();
      direct(director, play, 'behind', FRAME, ASPECT, band);
      let view = direct(director, play, 'above', FRAME, ASPECT, band);
      for (let i = 0; i < 120; i += 1) view = direct(director, play, 'above', FRAME, ASPECT, band);
      for (const spot of [play.round.ball, play.target, play.pin]) {
        const seen = onScreen(view, ASPECT, spot.x, land.heightAt(spot.x, spot.z), spot.z);
        expect(Math.abs(seen.x), `hole ${hole + 1}`).toBeLessThan(0.95);
        // Below the panel at the top, above the words and the buttons at the bottom.
        expect(seen.y, `hole ${hole + 1}`).toBeLessThan(1 - 2 * band.top);
        expect(seen.y, `hole ${hole + 1}`).toBeGreaterThan(-1 + 2 * band.bottom);
      }
      // The mark goes somewhere else: the map stays where it was.
      const before = { ...view };
      setTarget(play, play.round.ball.x + 90, play.round.ball.z + 60);
      for (let i = 0; i < 30; i += 1) view = direct(director, play, 'above', FRAME, ASPECT, band);
      expect(Math.hypot(view.x - before.x, view.y - before.y, view.z - before.z)).toBeLessThan(0.01);
    }
  });

  it('says there is no ground in the sky', () => {
    const play = fresh(0);
    skipIntro(play);
    const view = direct(newDirector(), play, 'behind', FRAME, ASPECT);
    expect(pick(view, ASPECT, land, 0, 0.98)).toBeNull();
    const near = pick(view, ASPECT, land, 0, -0.9)!;
    expect(distance(near, play.round.ball)).toBeLessThan(8);
  });

  it('keeps the ball in the picture all the way: drives, approaches, chips and putts', () => {
    let seenLanding = false;
    let seenFollow = false;
    for (const hole of [0, 2, 6, 11, 15]) {
      const play = fresh(hole);
      skipIntro(play);
      const director = newDirector();
      let now = 0;
      let angle: Angle = 'behind';
      for (let frames = 0; frames < 60 * 240 && play.phase !== 'holeDone'; frames += 1) {
        if (play.phase === 'aim') {
          // Aim from above now and then: the swing still begins from behind.
          angle = play.round.strokes % 2 === 1 ? 'above' : 'behind';
          for (let i = 0; i < 40; i += 1) direct(director, play, angle, FRAME, ASPECT);
          tap(play, now);
          const top = now + play.plan.power * play.level.back + DISPLAY_LAG;
          while (now + FRAME < top) {
            now += FRAME;
            step(play, FRAME, now);
            direct(director, play, angle, FRAME, ASPECT);
          }
          tap(play, top);
          const strike = top + play.level.down;
          while (now + FRAME < strike) {
            now += FRAME;
            step(play, FRAME, now);
            direct(director, play, angle, FRAME, ASPECT);
          }
          tap(play, strike);
          continue;
        }
        now += FRAME;
        step(play, FRAME, now);
        const view = direct(director, play, angle, FRAME, ASPECT);
        expect(view.y - floor(view.x, view.z)).toBeGreaterThan(0.55);
        expect(Number.isFinite(view.x + view.y + view.z + view.toX + view.toY + view.toZ + view.fov)).toBe(true);
        if (play.phase === 'flight' && play.time > 0.5) {
          const { ball } = play;
          const seen = onScreen(view, ASPECT, ball.x, ball.y, ball.z);
          const where = `hole ${hole + 1}, stroke ${play.round.strokes + 1}, ${director.shot} at ${ball.time.toFixed(2)} s`;
          expect(seen.ahead, where).toBeGreaterThan(0.5);
          expect(Math.abs(seen.x), where).toBeLessThan(1);
          expect(Math.abs(seen.y), where).toBeLessThan(1);
          if (director.shot === 'landing') seenLanding = true;
          if (director.shot === 'follow') seenFollow = true;
        }
      }
      expect(play.phase).toBe('holeDone');
    }
    expect(seenLanding).toBe(true);
    expect(seenFollow).toBe(true);
  });

  it('shows the part of the outfit that the player picks in what the panel leaves free, from all sides', () => {
    const { tee } = land.course.holes[10]!;
    const ground = land.heightAt(tee.x, tee.z);
    /** From where to where on the golfer has to be seen for each. */
    const seen: Record<Fitting, readonly [number, number]> = { hat: [1.4, 1.79], top: [1, 1.5], legs: [0.02, 1.79], shoes: [0.02, 0.5] };
    const mirror = newMirror();
    const view = { ...newDirector().view };
    // A tall phone, and a small one with half of it covered.
    for (const [aspect, band] of [[390 / 844, { top: 0.07, bottom: 0.45 }], [320 / 568, { top: 0.1, bottom: 0.6 }]] as const) {
      for (const [part, [low, high]] of Object.entries(seen) as Array<[Fitting, readonly [number, number]]>) {
        mirror.part = part;
        for (let i = 0; i < 120; i += 1) mirrorView(mirror, land, tee, 1, band, FRAME, view);
        for (mirror.turn = -3; mirror.turn < 3; mirror.turn += 0.5) {
          mirrorView(mirror, land, tee, 1, band, FRAME, view);
          expect(view.y - floor(view.x, view.z)).toBeGreaterThan(0.2);
          for (const height of [low, high]) {
            const at = onScreen(view, aspect, tee.x, ground + height, tee.z);
            expect(at.ahead).toBeGreaterThan(0);
            expect(Math.abs(at.x)).toBeLessThan(0.1);
            // From the bottom of the picture, 0, to its top, 1.
            const up = at.y / 2 + 0.5;
            expect(up, `${part} ${height}`).toBeGreaterThan(band.bottom);
            expect(up, `${part} ${height}`).toBeLessThan(1 - band.top);
          }
        }
      }
    }
  });
});
