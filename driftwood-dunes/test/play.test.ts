import { describe, expect, it } from 'vitest';
import { distance } from '../src/sim/aim';
import { DISPLAY_LAG } from '../src/sim/meter';
import { askCaddie, clubsHere, goOn, meterOf, newPlay, setClub, setCurve, setTarget, setType, skipIntro, step, stepClub, stopSwing, swingOf, takeRelief, tap, typesHere, type Cue, type Play } from '../src/sim/play';
import { newRound, type Setup } from '../src/sim/round';
import { theLand } from './support/land';

const land = theLand();
const FRAME = 1 / 60;
const setup = (holes: number[], level: Setup['level'] = 'casual', weather: Setup['weather'] = 'breeze'): Setup => ({ holes, level, weather, seed: 7 });

/** A thumb that taps at the times it means to, give or take `late` seconds on the third tap. */
class Thumb {
  now = 100;
  heard: Cue[] = [];
  constructor(readonly play: Play) {}

  frame(): boolean {
    this.now += FRAME;
    const stored = step(this.play, FRAME, this.now);
    this.heard.push(...this.play.cues);
    this.play.cues.length = 0;
    return stored;
  }

  /** Frames until the phase is no longer this one. */
  wait(phase: Play['phase'], most = 4000): void {
    for (let i = 0; i < most && this.play.phase === phase; i += 1) this.frame();
  }

  swing(late = 0, powerOff = 0): void {
    const { play } = this;
    expect(play.phase).toBe('aim');
    const wanted = play.plan.power + powerOff;
    tap(play, this.now);
    const top = this.now + wanted * play.level.back + DISPLAY_LAG;
    while (this.now + FRAME < top) this.frame();
    tap(play, top);
    const strike = top + play.level.down + late;
    while (this.now + FRAME < strike) this.frame();
    tap(play, strike);
  }

  /** Plays the hole out with swings as good as that. */
  holeOut(late = 0): void {
    for (let shots = 0; shots < 14 && this.play.phase !== 'holeDone'; shots += 1) {
      this.swing(late);
      this.wait('swing');
      this.wait('flight');
      this.wait('result');
    }
  }
}

describe('playing', () => {
  it('flies over the hole first, then waits for the player to aim', () => {
    const play = newPlay(land, newRound(setup([2]), land));
    expect(play.phase).toBe('intro');
    const thumb = new Thumb(play);
    thumb.wait('intro');
    expect(play.phase).toBe('aim');
    expect(play.time).toBeLessThan(0.1);
    // The caddie has handed over a club and set a mark near the hole.
    expect(play.club).not.toBe('P');
    expect(distance(play.target, play.pin)).toBeLessThan(25);
    expect(play.preview.count).toBeGreaterThan(10);
  });

  it('plays a par 3 from the tee into the hole with three well-timed taps a shot', () => {
    const play = newPlay(land, newRound(setup([2]), land));
    skipIntro(play);
    const thumb = new Thumb(play);
    thumb.holeOut();
    expect(play.phase).toBe('holeDone');
    expect(play.round.cards).toHaveLength(1);
    expect(play.card!.strokes).toBeLessThanOrEqual(4);
    expect(play.card!.strokes).toBeGreaterThanOrEqual(1);
    expect(thumb.heard).toContain('iron');
    expect(thumb.heard).toContain('swish');
    expect(thumb.heard.some((cue) => cue === 'cup' || cue === 'putt')).toBe(true);
    expect(play.lastSwing!.contact).toBe('perfect');
    goOn(play);
    expect(play.phase).toBe('roundDone');
    expect(play.round.over).toBe(true);
  });

  it('plays worse with worse timing', () => {
    const strokes = (late: number): number => {
      let sum = 0;
      for (const hole of [0, 2, 5, 8]) {
        const play = newPlay(land, newRound(setup([hole], 'pro'), land));
        skipIntro(play);
        new Thumb(play).holeOut(late);
        sum += play.round.cards[0]?.strokes ?? 12;
      }
      return sum;
    };
    expect(strokes(0)).toBeLessThan(strokes(0.07));
  });

  it('moves the golfer with the meter: up with the power, down to the ball, and through', () => {
    const play = newPlay(land, newRound(setup([0]), land));
    skipIntro(play);
    const thumb = new Thumb(play);
    expect(swingOf(play, thumb.now)).toEqual({ part: 'back', at: 0 });
    tap(play, thumb.now);
    expect(play.phase).toBe('swing');
    for (let i = 0; i < 30; i += 1) thumb.frame();
    const back = swingOf(play, thumb.now);
    expect(back.part).toBe('back');
    expect(back.at).toBeCloseTo(0.5 / play.level.back, 1);
    expect(meterOf(play, thumb.now).phase).toBe('back');
    tap(play, thumb.now);
    const top = thumb.now;
    for (let i = 0; i < 12; i += 1) thumb.frame();
    const down = swingOf(play, thumb.now);
    expect(down.part).toBe('down');
    expect(down.at).toBeLessThan(back.at);
    expect(down.at).toBeGreaterThan(0);
    tap(play, top + play.level.down);
    expect(play.impactAt).not.toBeNull();
    thumb.wait('swing');
    expect(play.phase).toBe('flight');
    expect(play.ball.state).toBe('air');
    for (let i = 0; i < 40; i += 1) thumb.frame();
    expect(swingOf(play, thumb.now).part).toBe('through');
    expect(swingOf(play, thumb.now).at).toBeGreaterThan(0.5);
    // The cameras know where the ball will come down before it does.
    expect(distance(play.forecast.landing, play.round.ball)).toBeGreaterThan(40);
    thumb.wait('flight');
    expect(distance(play.forecast.rest, play.ball)).toBeLessThan(6);
  });

  it('calls a swing off on a pause, and swings by itself when the third tap never comes', () => {
    const play = newPlay(land, newRound(setup([0]), land));
    skipIntro(play);
    const thumb = new Thumb(play);
    tap(play, thumb.now);
    for (let i = 0; i < 20; i += 1) thumb.frame();
    stopSwing(play);
    expect(play.phase).toBe('aim');
    expect(play.round.strokes).toBe(0);
    // A backswing that is never stopped is called off too.
    tap(play, thumb.now);
    thumb.wait('swing');
    expect(play.phase).toBe('aim');
    // Two taps, and no third.
    tap(play, thumb.now);
    for (let i = 0; i < 40; i += 1) thumb.frame();
    tap(play, thumb.now);
    thumb.wait('swing');
    expect(play.phase).toBe('flight');
    expect(play.lastSwing!.missed).toBe(true);
    expect(['fat', 'thin', 'poor']).toContain(play.lastSwing!.contact);
  });

  it('lets the player change the club, the kind of shot, the shape and the mark', () => {
    const play = newPlay(land, newRound(setup([0], 'pro'), land));
    skipIntro(play);
    const tee = play.round.ball;
    expect(clubsHere(play)).toContain('D');
    expect(typesHere(play)).toEqual(['full', 'punch']);
    const first = play.club;
    stepClub(play, false);
    expect(play.club).not.toBe(first);
    expect(play.ownClub).toBe(true);
    // With a short club the mark comes back to where that club can reach.
    setClub(play, '9i');
    setTarget(play, tee.x, tee.z + 300);
    expect(distance(tee, play.target)).toBeLessThan(160);
    expect(play.plan.power).toBe(1);
    setType(play, 'punch');
    expect(play.type).toBe('punch');
    const straight = play.plan.heading;
    setCurve(play, 1);
    expect(play.plan.heading).not.toBeCloseTo(straight, 3);
    // The caddie takes over again when asked.
    askCaddie(play);
    expect(play.ownClub).toBe(false);
    expect(play.curve).toBe(0);
    expect(play.club).toBe(first);
    // Without a club of the player's own, the club follows the mark.
    setTarget(play, tee.x - 5, tee.z + 120);
    expect(['8i', '9i', 'PW', '7i']).toContain(play.club);
    setClub(play, 'P');
    expect(play.type).toBe('putt');
    expect(distance(play.target, play.pin)).toBeLessThan(0.01);
  });

  it('shows a putt on the easy level, a part of it on the middle one, and nothing on the hard one', () => {
    for (const [level, reveal] of [['casual', 1], ['pro', 0.35], ['tour', 0]] as const) {
      const round = newRound(setup([8], level), land);
      const pin = land.course.holes[8]!.pins[(7 + 16) % land.course.holes[8]!.pins.length]!;
      round.ball = { x: pin.x + 5, z: pin.z + 1 };
      round.strokes = 2;
      const play = newPlay(land, round);
      expect(play.phase).toBe('aim');
      expect(play.club).toBe('P');
      expect(play.reveal).toBe(reveal);
      // The mark of a putt sits at two thirds of the meter.
      expect(play.plan.power).toBeCloseTo(2 / 3, 2);
    }
  });

  it('takes a ball back for a stroke, and goes on to the next tee after a hole', () => {
    const play = newPlay(land, newRound(setup([2, 3]), land));
    skipIntro(play);
    const thumb = new Thumb(play);
    expect(takeRelief(play)).toBe(false);
    thumb.swing(0.2);
    thumb.wait('swing');
    thumb.wait('flight');
    thumb.wait('result');
    if (play.phase === 'aim' && distance(play.round.ball, play.round.from) > 1) {
      const strokes = play.round.strokes;
      expect(takeRelief(play)).toBe(true);
      expect(play.round.strokes).toBe(strokes + 1);
      expect(play.round.ball).toEqual(play.round.from);
    }
    thumb.holeOut();
    expect(play.phase).toBe('holeDone');
    goOn(play);
    expect(play.phase).toBe('intro');
    expect(play.hole.index).toBe(3);
    expect(play.round.ball).toEqual(land.course.holes[3]!.tee);
  });
});
