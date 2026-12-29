import { describe, expect, it } from 'vitest';
import { aimWith, fullCarry } from '../src/sim/aim';
import { BALL_RADIUS, newBall, playOut, strike } from '../src/sim/ball';
import { CLUBS, launchFor, levelOf, puttSpeed, typesFor, windowFor, type Lie, type Plan } from '../src/sim/clubs';
import { CALM } from '../src/sim/turf';
import { flatLand } from './support/flat';

const pro = levelOf('pro');
const fairway: Lie = { surface: 'fairway', rise: 0, tilt: 0 };
const plan = (club: Plan['club'], type: Plan['type'] = 'full', power = 1): Plan => ({ club, type, heading: 0, power, curve: 0, reach: 10 });

describe('the clubs', () => {
  it('are fourteen, each shorter than the one before', () => {
    expect(CLUBS).toHaveLength(14);
    const carries = CLUBS.filter((club) => club.id !== 'P').map((club) => fullCarry(club.id, 'full', pro));
    for (let i = 1; i < carries.length; i += 1) expect(carries[i]!).toBeLessThan(carries[i - 1]! - 6);
    // A driver carries about 270 yards, a lob wedge about 85.
    expect(carries[0]! / 0.9144).toBeGreaterThan(262);
    expect(carries[0]! / 0.9144).toBeLessThan(282);
    expect(carries.at(-1)! / 0.9144).toBeGreaterThan(75);
    expect(carries.at(-1)! / 0.9144).toBeLessThan(95);
  });

  it('carry about half as far with half the power', () => {
    for (const club of ['D', '7i', 'SW'] as const) {
      const land = flatLand('fairway');
      const full = aimWith(land, CALM, { x: 0, z: 0 }, { x: 0, z: -fullCarry(club, 'full', pro) }, club, 'full', 0, pro, 1);
      const half = aimWith(land, CALM, { x: 0, z: 0 }, { x: 0, z: -fullCarry(club, 'full', pro) / 2 }, club, 'full', 0, pro, 1);
      expect(full.plan.power).toBeGreaterThan(0.97);
      expect(half.plan.power).toBeGreaterThan(0.42);
      expect(half.plan.power).toBeLessThan(0.6);
    }
  });

  it('offer the shots that suit them', () => {
    expect(typesFor('P', 'green')).toEqual(['putt']);
    expect(typesFor('D', 'tee')).toEqual(['full', 'punch']);
    expect(typesFor('8i', 'fairway')).toContain('chip');
    expect(typesFor('LW', 'rough')).toContain('flop');
    expect(typesFor('SW', 'sand')).toContain('splash');
    expect(typesFor('SW', 'fairway')).not.toContain('splash');
  });

  it('fly lower with a punch and higher and shorter with a flop', () => {
    const full = launchFor(plan('7i'), null, fairway, pro, CALM, 1);
    const punch = launchFor(plan('7i', 'punch'), null, fairway, pro, CALM, 1);
    expect(punch.loft).toBeLessThan(full.loft * 0.7);
    const lob = launchFor(plan('LW'), null, fairway, pro, CALM, 1);
    const flop = launchFor(plan('LW', 'flop'), null, fairway, pro, CALM, 1);
    expect(flop.loft).toBeGreaterThan(lob.loft * 1.5);
    expect(flop.speed).toBeLessThan(lob.speed * 0.7);
  });
});

describe('a swing', () => {
  it('struck on the moment flies as planned', () => {
    const struck = launchFor(plan('7i'), { power: 1, timing: 0 }, fairway, pro, CALM, 1);
    expect(struck.contact).toBe('perfect');
    expect(struck.face).toBe(0);
    expect(struck.heading).toBe(0);
    expect(struck.lean).toBe(0);
  });

  it('struck early goes left with a hook, struck late goes right with a slice', () => {
    const early = launchFor(plan('D'), { power: 1, timing: -0.05 }, { ...fairway, surface: 'tee' }, pro, CALM, 1);
    const late = launchFor(plan('D'), { power: 1, timing: 0.05 }, { ...fairway, surface: 'tee' }, pro, CALM, 1);
    expect(early.heading).toBeLessThan(0);
    expect(early.lean).toBeLessThan(0);
    expect(late.heading).toBeGreaterThan(0);
    expect(late.lean).toBeGreaterThan(0);
    expect(late.speed).toBeLessThan(launchFor(plan('D'), null, { ...fairway, surface: 'tee' }, pro, CALM, 1).speed);
  });

  it('gets worse the further the timing is off, without a step anywhere', () => {
    let before = 0;
    for (let ms = 0; ms <= 90; ms += 5) {
      const struck = launchFor(plan('7i'), { power: 1, timing: ms / 1000 }, fairway, pro, CALM, 1);
      expect(struck.face).toBeGreaterThanOrEqual(before);
      expect(struck.face - before).toBeLessThan(0.6);
      before = struck.face;
    }
    expect(before).toBeGreaterThan(3);
  });

  it('far outside the window is hit fat or thin, and goes nowhere', () => {
    const clean = launchFor(plan('7i'), null, fairway, pro, CALM, 1);
    const fat = launchFor(plan('7i'), { power: 1, timing: -0.15 }, fairway, pro, CALM, 1);
    const thin = launchFor(plan('7i'), { power: 1, timing: 0.15 }, fairway, pro, CALM, 1);
    expect(fat.contact).toBe('fat');
    expect(fat.speed).toBeLessThan(clean.speed * 0.6);
    expect(thin.contact).toBe('thin');
    expect(thin.loft).toBeLessThan(clean.loft * 0.5);
  });

  it('has more room for error with a wedge than with a driver, on the easy level than on the hard one, and less when overswung', () => {
    expect(windowFor(plan('PW'), fairway, pro, 1)).toBeGreaterThan(windowFor(plan('D'), fairway, pro, 1));
    expect(windowFor(plan('7i'), fairway, levelOf('casual'), 1)).toBeGreaterThan(windowFor(plan('7i'), fairway, pro, 1));
    expect(windowFor(plan('7i'), fairway, levelOf('tour'), 1)).toBeLessThan(windowFor(plan('7i'), fairway, pro, 1));
    expect(windowFor(plan('7i'), fairway, pro, 1.1)).toBeLessThan(windowFor(plan('7i'), fairway, pro, 1) * 0.7);
    expect(windowFor(plan('7i'), { ...fairway, surface: 'rough' }, pro, 1)).toBeLessThan(windowFor(plan('7i'), fairway, pro, 1));
  });

  it('with more than full power sends the ball faster', () => {
    const full = launchFor(plan('D'), { power: 1, timing: 0 }, { ...fairway, surface: 'tee' }, pro, CALM, 1);
    const over = launchFor(plan('D'), { power: 1.1, timing: 0 }, { ...fairway, surface: 'tee' }, pro, CALM, 1);
    expect(over.speed).toBeGreaterThan(full.speed * 1.03);
    expect(over.speed).toBeLessThan(full.speed * 1.05);
  });
});

describe('the lie', () => {
  it('takes speed and spin away in the rough, and more of both in the tall grass', () => {
    const clean = launchFor(plan('5i'), null, fairway, pro, CALM, 1);
    const rough = launchFor(plan('5i'), null, { ...fairway, surface: 'rough' }, pro, CALM, 1);
    const fescue = launchFor(plan('5i'), null, { ...fairway, surface: 'fescue' }, pro, CALM, 1);
    expect(rough.speed).toBeLessThan(clean.speed * 0.95);
    expect(rough.spin).toBeLessThan(clean.spin * 0.7);
    expect(fescue.speed).toBeLessThan(rough.speed * 0.85);
  });

  it('punishes a wood in the rough more than a wedge', () => {
    const lost = (club: Plan['club']) => 1 - launchFor(plan(club), null, { ...fairway, surface: 'rough' }, pro, CALM, 5).speed / launchFor(plan(club), null, fairway, pro, CALM, 5).speed;
    expect(lost('3W')).toBeGreaterThan(lost('PW') + 0.08);
  });

  it('is never quite the same twice in the rough, and always the same on the fairway', () => {
    const speeds = (surface: Lie['surface']) => new Set([1, 2, 3, 4, 5].map((seed) => launchFor(plan('7i'), null, { ...fairway, surface }, pro, CALM, seed).speed.toFixed(3)));
    expect(speeds('rough').size).toBeGreaterThan(3);
    expect(speeds('fairway').size).toBe(1);
  });

  it('launches higher uphill and lower downhill', () => {
    const level = launchFor(plan('7i'), null, fairway, pro, CALM, 1);
    expect(launchFor(plan('7i'), null, { ...fairway, rise: 0.1 }, pro, CALM, 1).loft).toBeGreaterThan(level.loft);
    expect(launchFor(plan('7i'), null, { ...fairway, rise: -0.1 }, pro, CALM, 1).loft).toBeLessThan(level.loft);
  });

  it('draws the ball when it lies above the feet and fades it when it lies below', () => {
    expect(launchFor(plan('7i'), null, { ...fairway, tilt: 0.08 }, pro, CALM, 1).lean).toBeLessThan(0);
    expect(launchFor(plan('7i'), null, { ...fairway, tilt: -0.08 }, pro, CALM, 1).lean).toBeGreaterThan(0);
  });

  it('lets a splash get out of the sand and takes a driver off the tee only', () => {
    const sand: Lie = { surface: 'sand', rise: 0, tilt: 0 };
    expect(launchFor(plan('SW', 'splash'), null, sand, pro, CALM, 1).loft).toBeGreaterThan(0.65);
    const teed = launchFor(plan('D'), null, { ...fairway, surface: 'tee' }, pro, CALM, 1);
    const deck = launchFor(plan('D'), null, fairway, pro, CALM, 1);
    expect(deck.speed).toBeLessThan(teed.speed);
    expect(deck.loft).toBeLessThan(teed.loft);
  });
});

describe('a putt', () => {
  it('rolls as far as the meter says on a flat green', () => {
    for (const far of [1, 4, 12]) {
      const land = flatLand('green');
      const ball = newBall(0, BALL_RADIUS, 0);
      strike(ball, launchFor({ ...plan('P', 'putt', far / 20), reach: 20 }, null, { surface: 'green', rise: 0, tilt: 0 }, pro, CALM, 1));
      playOut(ball, land, CALM, null);
      expect(-ball.z).toBeCloseTo(far, 1);
      expect(puttSpeed(far, CALM)).toBeGreaterThan(0);
    }
  });

  it('starts off line when the strike is mistimed, and never curves', () => {
    const late = launchFor(plan('P', 'putt', 0.5), { power: 0.5, timing: 0.06 }, { surface: 'green', rise: 0, tilt: 0 }, pro, CALM, 1);
    expect(late.heading).toBeGreaterThan(0.004);
    expect(late.heading).toBeLessThan(0.05);
    expect(late.lean).toBe(0);
    expect(late.loft).toBe(0);
  });
});
