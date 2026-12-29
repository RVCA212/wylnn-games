import { describe, expect, it } from 'vitest';
import { distance, puttAt, lieAt, trace } from '../src/sim/aim';
import { advise } from '../src/sim/caddie';
import { levelOf } from '../src/sim/clubs';
import { totals } from '../src/sim/round';
import { CALM } from '../src/sim/turf';
import { SKILLS, dice, playRound } from './support/bot';
import { theLand } from './support/land';

const land = theLand();
const pro = levelOf('pro');
const holes = land.course.holes;

describe('the caddie', () => {
  it('hands over a long club on the tee of a par 4 or 5 and sends the ball down the fairway', () => {
    for (const hole of holes) {
      if (hole.par === 3) continue;
      const advice = advise(land, CALM, pro, hole, hole.pins[0]!, hole.tee, true, 9, true);
      expect(['D', '3W', '5W', '4i']).toContain(advice.club);
      expect(advice.type).toBe('full');
      expect(distance(hole.tee, advice.target)).toBeGreaterThan(170);
    }
  });

  it('goes for the green on a par 3', () => {
    for (const hole of holes) {
      if (hole.par !== 3) continue;
      const pin = hole.pins[1]!;
      const advice = advise(land, CALM, pro, hole, pin, hole.tee, true, 9, true);
      expect(distance(advice.target, pin)).toBeLessThan(20);
      expect(advice.club).not.toBe('D');
    }
  });

  it('takes the putter on the green, and reads the break when it may', () => {
    const hole = holes[8]!;
    const pin = hole.pins[0]!;
    const ball = { x: pin.x + 7, z: pin.z + 2 };
    expect(land.surfaceAt(ball.x, ball.z)).toBe('green');
    const read = advise(land, CALM, pro, hole, pin, ball, false, 9, true);
    expect(read.club).toBe('P');
    // Putted where the caddie says, the ball goes in or stops next to the hole.
    const plan = puttAt(ball, read.target);
    const path = trace(land, CALM, ball, plan, lieAt(land, ball, plan.heading), pro, 9, pin);
    expect(path.state === 'holed' || distance(path.rest, pin) < 0.6).toBe(true);
    // Without the read, the caddie just points a little past the hole.
    const flat = advise(land, CALM, pro, hole, pin, ball, false, 9, false);
    expect(distance(flat.target, pin)).toBeCloseTo(0.3, 1);
  });

  it('chips or pitches from beside the green, and splashes out of the sand', () => {
    const hole = holes[0]!;
    const pin = hole.pins[0]!;
    const short = { x: hole.green.x - hole.fx * 26, z: hole.green.z - hole.fz * 26 };
    const advice = advise(land, CALM, pro, hole, pin, short, false, 9, true);
    expect(['chip', 'full', 'flop']).toContain(advice.type);
    expect(['8i', 'PW', 'SW', 'LW']).toContain(advice.club);
    const bunker = hole.bunkers.at(-1)!;
    const sand = advise(land, CALM, pro, hole, pin, { x: bunker.x, z: bunker.z }, false, 9, true);
    expect(sand.type).toBe('splash');
  });

  it('allows for the wind only when it may', () => {
    const hole = holes[5]!;
    const pin = hole.pins[0]!;
    const wind = { ...CALM, windZ: 7 };
    const knowing = advise(land, wind, pro, hole, pin, hole.tee, true, 9, true);
    const blind = advise(land, wind, pro, hole, pin, hole.tee, true, 9, false);
    const still = advise(land, CALM, pro, hole, pin, hole.tee, true, 9, true);
    expect(distance(blind.target, still.target)).toBeLessThan(0.01);
    expect(blind.club).toBe(still.club);
    expect(knowing.club).toBeDefined();
  });
});

describe('players of different skill', () => {
  const front = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const score = (skill: keyof typeof SKILLS, level: 'casual' | 'pro' | 'tour') => {
    let strokes = 0;
    for (const seed of [1, 2]) {
      const played = playRound(land, { holes: front, level, weather: seed === 1 ? 'breeze' : 'still', seed }, SKILLS[skill], dice(50 + seed));
      expect(played.round.over).toBe(true);
      strokes += totals(played.round.cards).strokes;
    }
    return strokes / 2;
  };

  it('score in the order of their skill: who swings better, plays better golf', () => {
    const tour = score('tour', 'pro');
    const good = score('good', 'pro');
    const average = score('average', 'pro');
    const beginner = score('beginner', 'pro');
    expect(tour).toBeLessThan(good + 0.5);
    expect(good).toBeLessThan(average - 1);
    expect(average).toBeLessThan(beginner - 4);
    // Nine holes, par 36: under par for the best, well over for a beginner.
    expect(tour).toBeLessThan(34);
    expect(average).toBeGreaterThan(31);
    expect(average).toBeLessThan(44);
    expect(beginner).toBeGreaterThan(39);
  }, 120000);

  it('score better on the easy level than on the hard one', () => {
    expect(score('average', 'casual')).toBeLessThan(score('average', 'tour') - 2);
  }, 120000);
});
