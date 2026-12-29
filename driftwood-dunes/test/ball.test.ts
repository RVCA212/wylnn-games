import { describe, expect, it } from 'vitest';
import { BALL_RADIUS, CUP_RADIUS, STEP, advance, newBall, playOut, strike, type Ball } from '../src/sim/ball';
import { CALM } from '../src/sim/turf';
import { flatLand } from './support/flat';

const MPH = 0.44704;
const YARD = 0.9144;
const RPM = Math.PI / 30;
const DEG = Math.PI / 180;

/** What launch monitors measure for tour players, on average: ball speed, launch, spin, then carry, height and landing angle. */
const TOUR = [
  ['driver', 167, 10.9, 2686, 275, 32, 38],
  ['3 wood', 158, 9.2, 3655, 243, 30, 43],
  ['5 wood', 152, 9.4, 4350, 230, 31, 47],
  ['4 iron', 137, 11.0, 4836, 203, 28, 48],
  ['5 iron', 132, 12.1, 5361, 194, 31, 49],
  ['6 iron', 127, 14.1, 6231, 183, 30, 50],
  ['7 iron', 120, 16.3, 7097, 172, 32, 50],
  ['8 iron', 115, 18.1, 7998, 160, 31, 50],
  ['9 iron', 109, 20.4, 8647, 148, 30, 51],
  ['wedge', 102, 24.2, 9304, 136, 29, 52],
] as const;

function hit(surface: Parameters<typeof flatLand>[0], mph: number, loft: number, rpm: number, lean = 0, wind = 0) {
  const land = flatLand(surface);
  const ball = newBall(0, BALL_RADIUS, 0);
  strike(ball, { speed: mph * MPH, loft: loft * DEG, heading: 90 * DEG, spin: rpm * RPM, lean: lean * DEG });
  let landing = 0;
  let landAngle = 0;
  const conditions = { ...CALM, windX: wind };
  while (ball.state === 'air' || ball.state === 'roll') {
    const vx = ball.vx;
    const vy = ball.vy;
    advance(ball, land, conditions, null);
    if (ball.landed && landing === 0) {
      landing = ball.carryX;
      landAngle = Math.atan2(-vy, vx) / DEG;
    }
  }
  return { ball, carry: landing / YARD, total: ball.x / YARD, apex: ball.apex / YARD, landAngle, side: ball.z / YARD };
}

describe('the flight of the ball', () => {
  it.each(TOUR)('a tour %s carries as far, as high and lands as steeply as on a launch monitor', (_club, mph, loft, rpm, carry, apex, angle) => {
    const shot = hit('fairway', mph, loft, rpm);
    expect(Math.abs(shot.carry - carry)).toBeLessThan(6);
    expect(Math.abs(shot.apex - apex)).toBeLessThan(4);
    expect(Math.abs(shot.landAngle - angle)).toBeLessThan(5);
  });

  it('flies straight without side spin and curves to the side the spin leans to', () => {
    expect(Math.abs(hit('fairway', 167, 10.9, 2686).side)).toBeLessThan(0.01);
    const fade = hit('fairway', 167, 10.9, 2686, 10);
    const draw = hit('fairway', 167, 10.9, 2686, -10);
    // Flying east, the right is the south.
    expect(fade.side).toBeGreaterThan(12);
    expect(fade.side).toBeLessThan(45);
    expect(draw.side).toBeCloseTo(-fade.side, 5);
  });

  it('loses distance into the wind and gains less with it', () => {
    const still = hit('fairway', 120, 16.3, 7097).carry;
    const into = hit('fairway', 120, 16.3, 7097, 0, -6.7).carry;
    const down = hit('fairway', 120, 16.3, 7097, 0, 6.7).carry;
    expect(still - into).toBeGreaterThan(14);
    expect(still - into).toBeLessThan(34);
    expect(down - still).toBeGreaterThan(6);
    expect(down - still).toBeLessThan(still - into);
  });
});

describe('the ball on the ground', () => {
  it('runs out 15 to 35 yards after a drive on a fairway', () => {
    const drive = hit('fairway', 167, 10.9, 2686);
    expect(drive.total - drive.carry).toBeGreaterThan(15);
    expect(drive.total - drive.carry).toBeLessThan(35);
  });

  it('stops a 7 iron within a few yards on a green, and a wedge quicker than that', () => {
    const seven = hit('green', 120, 16.3, 7097);
    expect(seven.total - seven.carry).toBeGreaterThan(-3);
    expect(seven.total - seven.carry).toBeLessThan(6);
    const wedge = hit('green', 102, 24.2, 9304);
    expect(wedge.total - wedge.carry).toBeLessThan(seven.total - seven.carry + 0.5);
    expect(wedge.total - wedge.carry).toBeLessThan(2);
  });

  it('dies in the rough and in the sand', () => {
    const fairway = hit('fairway', 132, 12.1, 5361);
    const rough = hit('rough', 132, 12.1, 5361);
    const sand = hit('sand', 132, 12.1, 5361);
    expect(rough.total - rough.carry).toBeLessThan((fairway.total - fairway.carry) * 0.6);
    expect(sand.total - sand.carry).toBeLessThan(2.5);
  });

  it('lets a chip with little spin run out and checks one with a lot', () => {
    const run = hit('green', 22, 22, 1800);
    const check = hit('green', 22, 22, 6500);
    expect(run.total - run.carry).toBeGreaterThan((check.total - check.carry) * 1.6);
  });

  it('rolls as far as the stimpmeter says', () => {
    for (const stimp of [8.5, 10.5, 12.5]) {
      const land = flatLand('green');
      const ball = newBall(0, BALL_RADIUS, 0);
      strike(ball, { speed: 1.83, loft: 0, heading: 90 * DEG, spin: 0, lean: 0 });
      playOut(ball, land, { ...CALM, stimp }, null);
      expect(ball.x / 0.3048).toBeCloseTo(stimp, 0);
    }
  });

  it('breaks down a slope and stays on a gentle one', () => {
    // The ground rises to the east: a putt to the north drifts west.
    const land = flatLand('green', 0.03);
    const ball = newBall(0, BALL_RADIUS, 0);
    strike(ball, { speed: 3, loft: 0, heading: 0, spin: 0, lean: 0 });
    playOut(ball, land, CALM, null);
    expect(ball.state).toBe('rest');
    expect(ball.z).toBeLessThan(-4);
    expect(ball.x).toBeLessThan(-0.4);
    // On the same slope a fairway holds the ball, and so does the green: three percent is not enough to move it.
    const still = newBall(0, BALL_RADIUS, 0);
    still.state = 'roll';
    playOut(still, land, CALM, null);
    expect(Math.hypot(still.x, still.z)).toBeLessThan(0.01);
  });
});

describe('the hole', () => {
  const land = flatLand('green');
  const putt = (speed: number, aside: number): Ball => {
    const ball = newBall(-1, BALL_RADIUS, aside);
    strike(ball, { speed, loft: 0, heading: 90 * DEG, spin: 0, lean: 0 });
    return playOut(ball, land, CALM, { x: 0, z: 0 });
  };
  /** The speed a putt needs at the start to reach the hole a metre away at `arrive` metres a second. */
  const toArrive = (arrive: number): number => Math.sqrt(arrive * arrive + 2 * (0.5594 / CALM.stimp) * 9.81);

  it('takes a ball that arrives in the middle at a fair pace', () => {
    expect(putt(toArrive(0.2), 0).state).toBe('holed');
    expect(putt(toArrive(1.2), 0).state).toBe('holed');
  });

  it('lets a ball that is far too fast run over it', () => {
    const ball = putt(toArrive(3), 0);
    expect(ball.state).toBe('rest');
    expect(ball.x).toBeGreaterThan(1);
  });

  it('is smaller for a fast ball: the same pace drops in the middle and lips out at the edge', () => {
    expect(putt(toArrive(1.2), 0).state).toBe('holed');
    const edge = putt(toArrive(1.2), CUP_RADIUS * 0.8);
    expect(edge.state).toBe('rest');
    // The lip threw it off its line.
    expect(Math.abs(edge.z - CUP_RADIUS * 0.8)).toBeGreaterThan(0.02);
    expect(putt(toArrive(0.3), CUP_RADIUS * 0.8).state).toBe('holed');
  });

  it('misses a ball that passes beside it', () => {
    expect(putt(toArrive(0.5), CUP_RADIUS * 1.3).state).toBe('rest');
  });

  it('moves the ball in small steps', () => {
    expect(STEP).toBeLessThan(1 / 200);
  });
});
