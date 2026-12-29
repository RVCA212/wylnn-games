/**
 * The caddie: for any ball, anywhere on the course, a club, a kind of shot and a place to land it.
 *
 * The caddie does not know rules of thumb about distances. It tries shots out on the real land, the way the
 * aiming does, and picks the one that ends best. With `knows` it allows for the wind and reads the break of a
 * putt. Without it gives the shot that would be right on a still day on a flat green, and leaves the rest to
 * the golfer: that is the difference between the easy level and the others.
 */
import type { Land } from '../course/land';
import { project, spotOn, type Hole } from '../course/shapes';
import type { Surface } from '../course/types';
import { LEAST_POWER, aimAt, aimWith, distance, fullCarry, headingTo, lieAt, newTrace, puttAt, shortGame, trace, type Spot } from './aim';
import { CLUBS, type ClubId, type Level, type Plan, type ShotType } from './clubs';
import { CALM, type Conditions } from './turf';

export interface Advice {
  club: ClubId;
  type: ShotType;
  /** Where to land the ball. For a putt: where it would stop on a flat green. */
  target: Spot;
  /** What the caddie has to say about the shot, if anything. */
  note: string;
}

/** A putt is hit to stop this far past the hole, so that it has the pace to hold its line. */
const PAST_THE_HOLE = 0.3;
/** Inside this distance the caddie thinks about chips and pitches. */
const SHORT_GAME = 42;

const path = newTrace(8);

/** How bad it is for a ball to end up on a surface, in metres of extra shot. */
const COST: Record<Surface, number> = { tee: 0, fairway: 0, green: 0, fringe: 0, semi: 7, rough: 22, fescue: 55, sand: 40, water: 110, out: 130 };

function putt(land: Land, conditions: Conditions, level: Level, pin: Spot, ball: Spot, knows: boolean, seed: number): Advice {
  const far = Math.max(distance(ball, pin), 0.01);
  const ux = (pin.x - ball.x) / far;
  const uz = (pin.z - ball.z) / far;
  const want = { x: pin.x + ux * PAST_THE_HOLE, z: pin.z + uz * PAST_THE_HOLE };
  const target = { x: want.x, z: want.z };
  if (knows) {
    // Read the green: putt, look where the ball stops without a hole, and move the mark by the miss.
    for (let round = 0; round < 6; round += 1) {
      const plan = puttAt(ball, target);
      trace(land, conditions, ball, plan, lieAt(land, ball, plan.heading), level, seed, null, path);
      const missX = want.x - path.rest.x;
      const missZ = want.z - path.rest.z;
      if (Math.hypot(missX, missZ) < 0.04) break;
      target.x += missX * 0.85;
      target.z += missZ * 0.85;
    }
  }
  return { club: 'P', type: 'putt', target, note: '' };
}

/** A chip, a pitch or a bunker shot: the one that stops nearest the hole. */
function short(land: Land, conditions: Conditions, level: Level, pin: Spot, ball: Spot, surface: Surface, seed: number): Advice | null {
  const far = distance(ball, pin);
  const heading = headingTo(ball, pin);
  const lie = lieAt(land, ball, heading);
  const ux = (pin.x - ball.x) / far;
  const uz = (pin.z - ball.z) / far;
  let best: Advice | null = null;
  let bestScore = Infinity;
  for (const pick of shortGame(surface, far)) {
    const plan: Plan = { club: pick.club, type: pick.type, heading, power: 1, curve: 0, reach: 0 };
    // How far past the hole the ball stops, for a power.
    const past = (power: number): number => {
      plan.power = power;
      trace(land, conditions, ball, plan, lie, level, seed, null, path);
      return (path.rest.x - ball.x) * ux + (path.rest.z - ball.z) * uz - far;
    };
    let low = LEAST_POWER;
    let high = 1;
    if (past(high) < 0) {
      // Full power is not enough with this one. It may still be the best there is.
    } else if (past(low) > 0) {
      high = low;
    } else {
      for (let round = 0; round < 5; round += 1) {
        const mid = (low + high) / 2;
        if (past(mid) > 0) high = mid;
        else low = mid;
      }
    }
    past(high);
    const landed = land.surfaceAt(path.landing.x, path.landing.z);
    // A ball that lands on short grass does what it was asked to. One that lands in the rough may do anything.
    const score = distance(path.rest, pin) + COST[path.state === 'water' ? 'water' : land.surfaceAt(path.rest.x, path.rest.z)] + COST[landed] * 0.35 - (pick.type === 'chip' ? 0.4 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = { club: pick.club, type: pick.type, target: { x: path.landing.x, z: path.landing.z }, note: '' };
    }
  }
  return best;
}

/** The longest clubs worth a full swing from a lie, longest first. */
function longClubs(surface: Surface, teedUp: boolean): ClubId[] {
  if (teedUp) return ['D', '3W', '5W', '4i'];
  if (surface === 'fescue') return ['7i', '9i', 'PW', 'SW'];
  if (surface === 'rough' || surface === 'sand') return ['4i', '5i', '7i', '9i'];
  return ['3W', '5W', '4i', '6i'];
}

/** How dangerous the ground around a place is, in metres of extra shot: bunkers, water and long grass a miss away. */
function danger(land: Land, at: Spot, heading: number): number {
  const dx = Math.sin(heading);
  const dz = -Math.cos(heading);
  let sum = 0;
  for (const [along, aside] of [
    [0, 11],
    [0, -11],
    [13, 0],
    [-13, 0],
    [10, 8],
    [10, -8],
  ] as const) {
    sum += COST[land.surfaceAt(at.x + dx * along - dz * aside, at.z + dz * along + dx * aside)] * 0.16;
  }
  return sum;
}

/** A full shot down the hole when the green is out of reach: the club that leaves the best next shot. */
function position(land: Land, conditions: Conditions, level: Level, hole: Hole, pin: Spot, ball: Spot, surface: Surface, teedUp: boolean, seed: number): Advice {
  const at = project(hole, ball.x, ball.z).along;
  let best: Advice | null = null;
  let bestScore = Infinity;
  const spot = { x: 0, z: 0, dx: 0, dz: 0 };
  for (const club of longClubs(surface, teedUp)) {
    for (const aside of [0, -9, 9]) {
      const carry = fullCarry(club, 'full', level);
      spotOn(hole, Math.min(at + carry, hole.length), spot);
      const mark = { x: spot.x - spot.dz * aside, z: spot.z + spot.dx * aside };
      const plan: Plan = { club, type: 'full', heading: headingTo(ball, mark), power: 1, curve: 0, reach: 0 };
      let lie = lieAt(land, ball, plan.heading, teedUp);
      trace(land, conditions, ball, plan, lie, level, seed, null, path);
      // The wind took it off the line: lean against it and look again.
      const drift = headingTo(ball, path.landing) - plan.heading;
      if (Math.abs(drift) > 0.004) {
        plan.heading -= drift;
        lie = lieAt(land, ball, plan.heading, teedUp);
        trace(land, conditions, ball, plan, lie, level, seed, null, path);
      }
      const ended = path.state === 'water' ? 'water' : land.surfaceAt(path.rest.x, path.rest.z);
      const left = distance(path.rest, pin);
      let score = left + COST[ended] + danger(land, path.rest, plan.heading) + (path.hitTree ? 60 : 0);
      // Half a wedge is the hardest shot in the bag: better a full one, or a chip.
      if (left > 28 && left < 72) score += 9;
      if (score < bestScore) {
        bestScore = score;
        best = { club, type: 'full', target: { x: path.landing.x, z: path.landing.z }, note: '' };
      }
      // Only look to the sides when the middle is not safe.
      if (aside === 0 && COST[ended] === 0 && danger(land, path.rest, plan.heading) < 4 && !path.hitTree) break;
    }
  }
  return best!;
}

/**
 * What the caddie would do with a ball.
 * `teedUp` says whether it is the tee shot. `knows` lets the caddie allow for the wind and read the green.
 */
export function advise(land: Land, conditions: Conditions, level: Level, hole: Hole, pin: Spot, ball: Spot, teedUp: boolean, seed: number, knows: boolean): Advice {
  const air = knows ? conditions : { ...conditions, windX: 0, windZ: 0 };
  const surface = lieAt(land, ball, 0, teedUp).surface;
  const far = distance(ball, pin);
  if (surface === 'green' || (surface === 'fringe' && far < 16)) return putt(land, air, level, pin, ball, knows, seed);
  if (far < SHORT_GAME) {
    const pick = short(land, air, level, pin, ball, surface, seed);
    if (pick) return pick;
  }

  // Can the green be reached? Land the ball where a perfect shot would finish by the hole.
  const target = { x: pin.x, z: pin.z };
  let aim = aimAt(land, air, ball, target, 0, level, seed, teedUp);
  const longest = longClubs(surface, teedUp)[0]!;
  const tooLong = CLUBS.findIndex((one) => one.id === aim.plan.club) < CLUBS.findIndex((one) => one.id === longest);
  if (aim.reachable && !tooLong) {
    const ux = (pin.x - ball.x) / far;
    const uz = (pin.z - ball.z) / far;
    for (let round = 0; round < 2; round += 1) {
      trace(land, air, ball, aim.plan, lieAt(land, ball, aim.plan.heading, teedUp), level, seed, null, path);
      const past = (path.rest.x - pin.x) * ux + (path.rest.z - pin.z) * uz;
      const aside = -(path.rest.x - pin.x) * uz + (path.rest.z - pin.z) * ux;
      if (Math.abs(past) < 1.5 && Math.abs(aside) < 1.5) break;
      target.x -= (ux * past - uz * aside) * 0.85;
      target.z -= (uz * past + ux * aside) * 0.85;
      aim = aimWith(land, air, ball, target, aim.plan.club, 'full', 0, level, seed, teedUp);
      if (!aim.reachable) aim = aimAt(land, air, ball, target, 0, level, seed, teedUp);
    }
    trace(land, air, ball, aim.plan, lieAt(land, ball, aim.plan.heading, teedUp), level, seed, null, path);
    const ended = path.state === 'water' ? 'water' : land.surfaceAt(path.rest.x, path.rest.z);
    // A long club at a green with trouble around it is a gamble. The caddie would rather lay up.
    const wood = aim.plan.club === 'D' || aim.plan.club === '3W' || aim.plan.club === '5W';
    const risk = COST[ended] + (path.hitTree ? 60 : 0) + (wood ? danger(land, path.rest, aim.plan.heading) * 2.2 : 0);
    if (aim.reachable && risk < 26) return { club: aim.plan.club, type: 'full', target: { x: aim.landing.x, z: aim.landing.z }, note: '' };
  }
  return position(land, air, level, hole, pin, ball, surface, teedUp, seed);
}

export { CALM };
