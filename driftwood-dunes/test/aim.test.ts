import { describe, expect, it } from 'vitest';
import { aimAt, aimWith, distance, fullCarry, headingTo, lieAt, puttAt, trace } from '../src/sim/aim';
import { levelOf } from '../src/sim/clubs';
import { CALM } from '../src/sim/turf';
import { flatLand } from './support/flat';
import { theLand } from './support/land';

const pro = levelOf('pro');

describe('aiming', () => {
  const land = theLand();
  const holes = land.course.holes;

  it('knows directions on the map', () => {
    expect(headingTo({ x: 0, z: 0 }, { x: 0, z: -10 })).toBeCloseTo(0);
    expect(headingTo({ x: 0, z: 0 }, { x: 10, z: 0 })).toBeCloseTo(Math.PI / 2);
    expect(headingTo({ x: 0, z: 0 }, { x: 0, z: 10 })).toBeCloseTo(Math.PI);
  });

  it('lands the ball on the mark, uphill and downhill', () => {
    // The fourteenth climbs to its green, the fifteenth falls away from its tee.
    for (const index of [13, 14, 0, 2]) {
      const hole = holes[index]!;
      const from = hole.tee;
      const far = Math.min(hole.length, 150);
      const mark = { x: hole.line[0]! + ((hole.green.x - from.x) / hole.length) * far, z: hole.line[1]! + ((hole.green.z - from.z) / hole.length) * far };
      const aim = aimAt(land, CALM, from, hole.par === 3 ? hole.green : mark, 0, pro, 3, true);
      expect(aim.reachable).toBe(true);
      expect(distance(aim.landing, hole.par === 3 ? hole.green : mark)).toBeLessThan(1);
    }
  });

  it('takes more club uphill than the distance alone asks for, and less downhill', () => {
    const up = holes[13]!;
    const down = holes[14]!;
    const uphill = aimAt(land, CALM, up.tee, up.green, 0, pro, 3, true);
    expect(uphill.plays).toBeGreaterThan(distance(up.tee, up.green) + 4);
    const mark = { x: down.tee.x - 200, z: down.tee.z };
    const downhill = aimAt(land, CALM, down.tee, mark, 0, pro, 3, true);
    expect(downhill.plays).toBeLessThan(200 - 4);
  });

  it('picks the shortest club that gets there', () => {
    const flat = flatLand('fairway');
    const from = { x: 0, z: 0 };
    for (const [far, club] of [
      [fullCarry('7i', 'full', pro) - 3, '7i'],
      [fullCarry('7i', 'full', pro) + 3, '6i'],
      [60, 'LW'],
    ] as const) {
      const aim = aimAt(flat, CALM, from, { x: 0, z: -far }, 0, pro, 1);
      expect(aim.plan.club).toBe(club);
      expect(aim.plan.power).toBeLessThanOrEqual(1);
    }
    // No driver off the fairway, and the mark is then out of reach.
    const long = aimAt(flat, CALM, from, { x: 0, z: -400 }, 0, pro, 1);
    expect(long.plan.club).toBe('3W');
    expect(long.reachable).toBe(false);
    expect(long.plan.power).toBe(1);
  });

  it('aims into a cross wind when it is told about the wind', () => {
    const flat = flatLand('fairway');
    const wind = { ...CALM, windX: 6 };
    const mark = { x: 0, z: -150 };
    const blind = aimWith(flat, CALM, { x: 0, z: 0 }, mark, '7i', 'full', 0, pro, 1);
    const knowing = aimWith(flat, wind, { x: 0, z: 0 }, mark, '7i', 'full', 0, pro, 1);
    expect(blind.plan.heading).toBeCloseTo(0, 3);
    // The wind blows to the east: aim to the west of the mark.
    expect(knowing.plan.heading).toBeLessThan(-0.03);
    expect(distance(knowing.landing, mark)).toBeLessThan(1);
    // The plan that did not know lands far to the east in that wind.
    const drifted = trace(flat, wind, { x: 0, z: 0 }, blind.plan, lieAt(flat, { x: 0, z: 0 }, 0), pro, 1, null);
    expect(drifted.landing.x).toBeGreaterThan(8);
  });

  it('bends a shot on request and still lands it on the mark', () => {
    const flat = flatLand('fairway');
    const mark = { x: 0, z: -160 };
    const fade = aimWith(flat, CALM, { x: 0, z: 0 }, mark, '5i', 'full', 1, pro, 1);
    // A fade starts left of the mark and comes back to it.
    expect(fade.plan.heading).toBeLessThan(-0.02);
    expect(fade.reachable).toBe(true);
    expect(distance(fade.landing, mark)).toBeLessThan(1);
    const draw = aimWith(flat, CALM, { x: 0, z: 0 }, mark, '5i', 'full', -1, pro, 1);
    expect(draw.plan.heading).toBeGreaterThan(0.02);
    expect(distance(draw.landing, mark)).toBeLessThan(1);
    // A mark too far for the club: full power, and it says so.
    const short = aimWith(flat, CALM, { x: 0, z: 0 }, { x: 0, z: -230 }, '5i', 'full', 0, pro, 1);
    expect(short.reachable).toBe(false);
    expect(short.plan.power).toBe(1);
  });

  it('plans a putt with the mark at two thirds of the meter', () => {
    const putt = puttAt({ x: 0, z: 0 }, { x: 0, z: -6 });
    expect(putt.club).toBe('P');
    expect(putt.power).toBeCloseTo(2 / 3);
    expect(putt.reach).toBeCloseTo(9);
    expect(puttAt({ x: 0, z: 0 }, { x: 0, z: -0.5 }).power).toBeLessThan(0.3);
  });

  it('follows a shot to its end and remembers the way', () => {
    const hole = holes[0]!;
    const aim = aimAt(land, CALM, hole.tee, { x: hole.tee.x - 20, z: hole.tee.z + 240 }, 0, pro, 3, true);
    const path = trace(land, CALM, hole.tee, aim.plan, lieAt(land, hole.tee, aim.plan.heading, true), pro, 3, null);
    expect(path.count).toBeGreaterThan(30);
    expect(path.state).toBe('rest');
    expect(distance(path.landing, aim.landing)).toBeLessThan(0.5);
    // A drive runs on after it lands.
    expect(distance(hole.tee, path.rest)).toBeGreaterThan(distance(hole.tee, path.landing) + 5);
  });

  it('teed up only on the tee of the hole in play', () => {
    const tee = holes[4]!.tee;
    expect(lieAt(land, tee, 0, true).surface).toBe('tee');
    expect(lieAt(land, tee, 0, false).surface).toBe('fairway');
  });
});
