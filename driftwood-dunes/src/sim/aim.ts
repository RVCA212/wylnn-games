/**
 * From "I want the ball there" to a club, a direction and a power, by trying the shot out.
 *
 * Nothing here is a formula for distance. A plan is found by flying the planned ball over the real land and
 * correcting the plan until it comes down on the mark. Uphill, downhill, a bad lie, a shaped shot and, if asked
 * for, the wind are all allowed for the same way: by what happens to the ball.
 */
import type { Land } from '../course/land';
import { BALL_RADIUS, QUICK_AIR, QUICK_GROUND, advance, newBall, strike, type Ball } from './ball';
import { CLUBS, launchFor, speedShare, typesFor, type ClubId, type Level, type Lie, type Plan, type ShotType } from './clubs';
import { CALM, type Conditions } from './turf';

export interface Spot {
  x: number;
  z: number;
}

/** The direction on the map from one place to another: 0 is north, a quarter turn clockwise is east. */
export function headingTo(from: Spot, to: Spot): number {
  return Math.atan2(to.x - from.x, -(to.z - from.z));
}

export function distance(a: Spot, b: Spot): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** How the ball lies at a place for a shot in a direction. Only a ball on the tee of the hole in play is teed up. */
export function lieAt(land: Land, at: Spot, heading: number, onTee = false): Lie {
  const slope = land.slopeAt(at.x, at.z, { x: 0, z: 0 });
  const dx = Math.sin(heading);
  const dz = -Math.cos(heading);
  const surface = land.surfaceAt(at.x, at.z);
  return { surface: surface === 'tee' ? (onTee ? 'tee' : 'fairway') : surface, rise: slope.x * dx + slope.z * dz, tilt: -slope.x * dz + slope.z * dx };
}

const FLAT = {
  heightAt: () => 0,
  slopeAt: (_x: number, _z: number, out: { x: number; z: number }) => {
    out.x = 0;
    out.z = 0;
    return out;
  },
  waterAt: () => -1000,
  surfaceAt: () => 'fairway',
  treesNear: () => [],
  trees: [],
} as unknown as Land;

const LEVEL_LIE: Lie = { surface: 'tee', rise: 0, tilt: 0 };
const carries = new Map<string, number>();
const probe = newBall(0, 0, 0);

/** How far a kind of shot carries with full power on flat ground in still air, from a perfect lie. */
export function fullCarry(club: ClubId, type: ShotType, level: Level): number {
  if (type === 'putt') return 0;
  const key = club + type;
  let carry = carries.get(key);
  if (carry === undefined) {
    const plan: Plan = { club, type, heading: Math.PI / 2, power: 1, curve: 0, reach: 0 };
    probe.x = probe.z = 0;
    probe.y = BALL_RADIUS;
    strike(probe, launchFor(plan, null, LEVEL_LIE, level, CALM, 1));
    while (probe.state === 'air' && !probe.landed) advance(probe, FLAT, CALM, null, undefined, QUICK_AIR);
    carry = probe.carryX;
    carries.set(key, carry);
  }
  return carry;
}

/** Works out the full carries of all clubs, so that the first shot does not have to. */
export function warmUp(level: Level): void {
  for (const one of CLUBS) if (one.id !== 'P') fullCarry(one.id, 'full', level);
}

/** Where a planned shot first comes down. The answer is one shared ball: read it before the next call. */
export function landing(land: Land, conditions: Conditions, from: Spot, plan: Plan, lie: Lie, level: Level, seed: number): Ball {
  probe.x = from.x;
  probe.z = from.z;
  probe.y = land.heightAt(from.x, from.z) + BALL_RADIUS;
  probe.seed = seed >>> 0 || 1;
  strike(probe, launchFor(plan, null, lie, level, conditions, seed));
  while (probe.state === 'air' && !probe.landed) advance(probe, land, conditions, null, undefined, QUICK_AIR);
  return probe;
}

export interface Aim {
  plan: Plan;
  /** Where the ball first comes down with this plan. */
  landing: Spot;
  /** False when even full power does not get the ball to the mark. */
  reachable: boolean;
  /** How far the shot would carry on flat ground in still air from a perfect lie: what the shot "plays as". */
  plays: number;
}

export const LEAST_POWER = 0.12;

/**
 * The direction and power that land a shot with one club on a mark.
 * `onTee` says whether the ball is teed up. `seed` is the luck of the lie, which the real shot will have too.
 */
export function aimWith(
  land: Land,
  conditions: Conditions,
  from: Spot,
  target: Spot,
  club: ClubId,
  type: ShotType,
  curve: number,
  level: Level,
  seed: number,
  onTee = false,
): Aim {
  const far = distance(from, target);
  const straight = headingTo(from, target);
  const most = fullCarry(club, type, level);
  const plan: Plan = { club, type, heading: straight, power: Math.min(1, Math.max(LEAST_POWER, far / most)), curve, reach: 0 };
  const spot = { x: from.x, z: from.z };
  let reachable = true;
  for (let round = 0; round < 6; round += 1) {
    const lie = lieAt(land, from, plan.heading, onTee);
    const ball = landing(land, conditions, from, plan, lie, level, seed);
    spot.x = ball.carryX;
    spot.z = ball.carryZ;
    const flown = distance(from, spot);
    if (flown < 0.5) break;
    // Along the line to the mark, and to the side of it.
    const off = headingTo(from, spot) - straight;
    const along = flown * Math.cos(off);
    const aside = flown * Math.sin(off);
    if (Math.abs(far - along) < 0.4 && Math.abs(aside) < 0.4) break;
    plan.heading -= Math.atan2(aside, Math.max(along, 1)) * 0.9;
    const wanted = plan.power * Math.pow(far / Math.max(along, 1), round < 3 ? 1 : 0.7);
    reachable = wanted <= 1.004;
    plan.power = Math.min(1, Math.max(LEAST_POWER, wanted));
  }
  return { plan, landing: spot, reachable, plays: most * Math.pow(speedShare(plan.power), 1.75) };
}

/** The clubs worth trying for a full shot from a lie, shortest first. */
export function clubsFor(surface: Lie['surface']): ClubId[] {
  const ids = CLUBS.filter((one) => one.id !== 'P' && (one.id !== 'D' || surface === 'tee')).map((one) => one.id);
  return ids.reverse();
}

/** The shortest club that reaches a mark with a full swing or less, and how to swing it. */
export function aimAt(land: Land, conditions: Conditions, from: Spot, target: Spot, curve: number, level: Level, seed: number, onTee = false): Aim {
  const far = distance(from, target);
  const surface = lieAt(land, from, 0, onTee).surface;
  const ids = clubsFor(surface);
  // Start with the first club that could make it downhill with the wind, and go up from there.
  let first = ids.findIndex((id) => fullCarry(id, 'full', level) >= far * 0.8);
  if (first < 0) first = ids.length - 1;
  let aim: Aim | undefined;
  for (let i = first; i < ids.length; i += 1) {
    aim = aimWith(land, conditions, from, target, ids[i]!, 'full', curve, level, seed, onTee);
    if (aim.reachable) break;
  }
  return aim!;
}

/** A putt at a mark: the mark is where the ball would stop if the green were flat. */
export function puttAt(from: Spot, target: Spot): Plan {
  const far = distance(from, target);
  // The meter always covers half as much again as the putt, so the mark sits at two thirds.
  const reach = Math.max(far * 1.5, 1.8);
  return { club: 'P', type: 'putt', heading: headingTo(from, target), power: Math.min(1, far / reach), curve: 0, reach };
}

export interface Trace {
  /** x, y and z in turn. */
  points: Float32Array;
  count: number;
  /** Where the ball first comes down and where it stops. */
  landing: Spot;
  rest: Spot;
  /** How the shot ends. */
  state: Ball['state'];
  hitTree: boolean;
  time: number;
  /** Seconds until the ball first comes down, and how high it gets above where it started. */
  airTime: number;
  apex: number;
  /** The first point of the path that is on the ground. */
  landedAt: number;
}

export function newTrace(most = 256): Trace {
  return { points: new Float32Array(3 * most), count: 0, landing: { x: 0, z: 0 }, rest: { x: 0, z: 0 }, state: 'rest', hitTree: false, time: 0, airTime: 0, apex: 0, landedAt: 0 };
}

const tracer = newBall(0, 0, 0);

/** Plays a planned shot to the end and keeps the path, for the line on the ground and for the caddie. */
export function trace(land: Land, conditions: Conditions, from: Spot, plan: Plan, lie: Lie, level: Level, seed: number, pin: Spot | null, into: Trace = newTrace()): Trace {
  tracer.x = from.x;
  tracer.z = from.z;
  tracer.y = land.heightAt(from.x, from.z) + BALL_RADIUS;
  tracer.seed = seed >>> 0 || 1;
  strike(tracer, launchFor(plan, null, lie, level, conditions, seed));
  return follow(tracer, land, conditions, pin, into);
}

/** Plays a ball that has been struck to the end, with quick steps, and keeps its path. The ball is changed. */
export function follow(ball: Ball, land: Land, conditions: Conditions, pin: Spot | null, into: Trace = newTrace()): Trace {
  const most = into.points.length / 3;
  const start = ball.y;
  let count = 0;
  let steps = 0;
  const keep = () => {
    if (count >= most) return;
    into.points[count * 3] = ball.x;
    into.points[count * 3 + 1] = ball.y;
    into.points[count * 3 + 2] = ball.z;
    count += 1;
  };
  keep();
  into.airTime = 0;
  into.landedAt = 0;
  let down = false;
  while (ball.state === 'air' || ball.state === 'roll') {
    advance(ball, land, conditions, pin, undefined, ball.state === 'air' ? QUICK_AIR : QUICK_GROUND);
    steps += 1;
    if (!down && (ball.landed || ball.state !== 'air')) {
      down = true;
      into.airTime = ball.time;
      keep();
      into.landedAt = count - 1;
    } else if (steps % (ball.state === 'air' ? 3 : 6) === 0) keep();
  }
  keep();
  if (!down) into.landedAt = count - 1;
  into.count = count;
  into.landing.x = ball.carryX;
  into.landing.z = ball.carryZ;
  into.rest.x = ball.x;
  into.rest.z = ball.z;
  into.state = ball.state;
  into.hitTree = ball.hitTree;
  into.time = ball.time;
  into.apex = ball.apex - start;
  return into;
}

/** The kinds of shot the short game can choose from at a lie, for a hole so far away. The likeliest come first. */
export function shortGame(surface: Lie['surface'], far: number): Array<{ club: ClubId; type: ShotType }> {
  if (surface === 'sand') {
    return [
      { club: 'SW', type: 'splash' },
      { club: 'LW', type: 'splash' },
    ];
  }
  const picks: Array<{ club: ClubId; type: ShotType }> =
    far < 14
      ? [
          { club: 'SW', type: 'chip' },
          { club: 'PW', type: 'chip' },
          { club: 'LW', type: 'flop' },
        ]
      : far < 28
        ? [
            { club: 'PW', type: 'chip' },
            { club: '8i', type: 'chip' },
            { club: 'SW', type: 'full' },
            { club: 'LW', type: 'flop' },
          ]
        : [
            { club: 'SW', type: 'full' },
            { club: 'LW', type: 'full' },
            { club: '8i', type: 'chip' },
          ];
  return picks.filter((pick) => typesFor(pick.club, surface).includes(pick.type));
}
