import { describe, expect, it } from 'vitest';
import { direct, headingOf, newDirector, type Angle } from '../src/sim/camera';
import { askCaddie, clubsHere, goOn, newPlay, setClub, setCurve, setTarget, setType, skipIntro, step, stepClub, stopSwing, takeRelief, tap, typesHere, type Play } from '../src/sim/play';
import { MOST_OVER, newRound, type Setup } from '../src/sim/round';
import { readRound } from '../src/sim/save';
import { buildHud } from '../src/ui/hudModel';
import { theLand } from './support/land';

const land = theLand();
const FRAME = 1 / 60;
const ASPECT = 390 / 844;
const BAND = { top: 0.13, bottom: 0.35 };

/** Numbers from 0 to 1 that are the same every time for the same seed. */
function dice(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LEVELS: ReadonlyArray<Setup['level']> = ['casual', 'pro', 'tour'];
const WEATHERS: ReadonlyArray<Setup['weather']> = ['still', 'breeze', 'gale', 'rain'];

/**
 * A player who does not know the game and tries everything: marks anywhere, the wrong clubs, taps at any time
 * or not at all, the menu in the middle of a swing. The round has to come to its end all the same.
 */
function playWildly(seed: number): { play: Play; frames: number; swings: number; kinds: Set<string> } {
  const roll = dice(seed);
  const round = newRound({ holes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17], level: LEVELS[seed % 3]!, weather: WEATHERS[seed % 4]!, seed }, land);
  const play = newPlay(land, round, 0.03);
  const director = newDirector();
  const { frame: edge } = land;
  let now = 50;
  let frames = 0;
  let swings = 0;
  let angle: Angle = 'behind';
  const kinds = new Set<string>();
  /** The phase, asked for again: taps and frames change it. */
  const phase = (): Play['phase'] => play.phase;
  const where = (): string => `seed ${seed}, hole ${play.hole.index + 1}, stroke ${play.round.strokes + 1}, ${play.phase}, frame ${frames}`;

  const frame = (): void => {
    now += FRAME;
    frames += 1;
    const stored = step(play, FRAME, now);
    play.cues.length = 0;
    if (play.phase === 'swing') angle = 'behind';
    const view = direct(director, play, angle, FRAME, ASPECT, BAND);
    if (!Number.isFinite(view.x + view.y + view.z + view.toX + view.toY + view.toZ + view.fov)) throw new Error(`the camera is lost: ${where()}`);
    if (!Number.isFinite(play.ball.x + play.ball.y + play.ball.z)) throw new Error(`the ball is lost: ${where()}`);
    if (frames % 9 === 0) buildHud(play, frames % 2 ? 'yards' : 'metres', angle, headingOf(view), frames % 11);
    if (stored) {
      if (play.outcome) kinds.add(play.outcome.kind);
      // What is stored after a stroke can be read again: on the same hole, or on the next tee when this hole is done.
      const copy = readRound(JSON.parse(JSON.stringify(play.round)), land);
      if (copy === null) throw new Error(`the round cannot be read back: ${where()}`);
      const done = play.outcome !== null && play.outcome.kind !== 'play' && play.outcome.kind !== 'water' && play.outcome.kind !== 'out';
      if (copy.cards.length !== play.round.cards.length || copy.at !== play.round.at + (done ? 1 : 0)) throw new Error(`the round came back as another one: ${where()}`);
    }
  };
  /** Frames until the phase is another one. It may not take longer than `most` seconds. */
  const through = (phase: Play['phase'], most: number): void => {
    const from = frames;
    while (play.phase === phase) {
      frame();
      if ((frames - from) * FRAME > most) throw new Error(`stuck: ${where()}`);
    }
  };

  for (let guard = 0; play.phase !== 'roundDone'; guard += 1) {
    if (guard > 20000) throw new Error(`the round does not end: ${where()}`);
    if (play.phase === 'intro') {
      if (roll() < 0.7) skipIntro(play);
      else through('intro', 7);
    } else if (play.phase === 'aim') {
      // The ball always lies somewhere it can be played from.
      const ball = play.round.ball;
      const surface = land.surfaceAt(ball.x, ball.z);
      if (surface === 'water' || surface === 'out') throw new Error(`the ball lies in ${surface}: ${where()}`);
      if (play.round.strokes >= play.hole.par + MOST_OVER) throw new Error(`too many strokes: ${where()}`);
      // Fiddling.
      const fiddles = Math.floor(roll() * 5);
      for (let i = 0; i < fiddles; i += 1) {
        const what = roll();
        if (what < 0.3) {
          // A mark anywhere: far away, behind, on the ball itself, off the map.
          const far = roll() < 0.15 ? 0 : roll() * roll() * 420;
          const turn = roll() * Math.PI * 2;
          setTarget(play, ball.x + Math.sin(turn) * far, ball.z + Math.cos(turn) * far);
        } else if (what < 0.4) {
          setTarget(play, edge.x0 + (roll() * 1.2 - 0.1) * edge.width, edge.z0 + (roll() * 1.2 - 0.1) * edge.depth);
        } else if (what < 0.55) {
          stepClub(play, roll() < 0.5);
        } else if (what < 0.65) {
          const clubs = clubsHere(play);
          setClub(play, clubs[Math.floor(roll() * clubs.length)]!);
        } else if (what < 0.75) {
          const types = typesHere(play);
          setType(play, types[Math.floor(roll() * types.length)]!);
        } else if (what < 0.85) {
          setCurve(play, roll() * 2.4 - 1.2);
        } else if (what < 0.93) {
          askCaddie(play);
        } else if (what < 0.96) {
          takeRelief(play);
          if (phase() !== 'aim') break;
        } else {
          angle = angle === 'behind' ? 'above' : 'behind';
        }
        for (let wait = Math.floor(roll() * 4); wait > 0; wait -= 1) frame();
        if (!Number.isFinite(play.plan.power + play.plan.heading + play.target.x + play.target.z)) throw new Error(`the plan is lost: ${where()}`);
        if (play.preview.count < 2) throw new Error(`no line to show: ${where()}`);
      }
      if (phase() !== 'aim') continue;
      // Most of the time the caddie is asked again, so that the round gets somewhere.
      if (roll() < 0.55) askCaddie(play);
      // The swing: taps at the right time, at any time, or not at all.
      tap(play, now);
      swings += 1;
      const care = roll();
      if (care < 0.08) {
        // A pause in the backswing.
        for (let wait = Math.floor(roll() * 30); wait > 0 && phase() === 'swing'; wait -= 1) frame();
        stopSwing(play);
        continue;
      }
      if (care < 0.16) {
        // No second tap at all.
        through('swing', 5);
        continue;
      }
      const top = now + (care < 0.6 ? play.plan.power : roll() * 1.3) * play.level.back + 0.045;
      while (now + FRAME < top && phase() === 'swing') frame();
      if (phase() !== 'swing') continue;
      tap(play, Math.max(now, top));
      if (phase() !== 'swing') continue;
      if (roll() < 0.1) {
        // No third tap.
        through('swing', 5);
        continue;
      }
      const strike = now + play.level.down + (care < 0.6 ? (roll() - 0.5) * 0.08 : (roll() - 0.5) * 0.5);
      while (now + FRAME < strike && phase() === 'swing') frame();
      if (phase() === 'swing') tap(play, Math.max(now, strike));
      // More taps while the club comes down and the ball flies do nothing.
      tap(play, now);
    } else if (play.phase === 'swing') {
      through('swing', 5);
    } else if (play.phase === 'flight') {
      if (roll() < 0.3) tap(play, now);
      through('flight', 70);
    } else if (play.phase === 'result') {
      through('result', 6);
    } else if (play.phase === 'holeDone') {
      for (let wait = Math.floor(roll() * 20); wait > 0; wait -= 1) frame();
      const card = play.card;
      if (!card || card.strokes < 1 || card.strokes > card.par + MOST_OVER) throw new Error(`a card that cannot be: ${where()}`);
      goOn(play);
    }
  }
  return { play, frames, swings, kinds };
}

describe('wild thumbs', () => {
  it('cannot get a round stuck: every one of them comes to its end with a full card', () => {
    const kinds = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { play, swings, kinds: seen } = playWildly(seed);
      expect(play.phase).toBe('roundDone');
      expect(play.round.over).toBe(true);
      expect(play.round.cards).toHaveLength(18);
      expect(swings).toBeGreaterThan(40);
      for (const kind of seen) kinds.add(kind);
    }
    // Between them they have found everything that can happen to a ball.
    for (const kind of ['play', 'holed', 'gimme', 'water', 'out', 'pickup']) expect(kinds, kind).toContain(kind);
  }, 240000);
});
