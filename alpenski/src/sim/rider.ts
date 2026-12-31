/**
 * The ride itself: the skis on the snow, the flight, the rail and the landing. All of it goes by small steps of time
 * that are the same on every phone. The rules are those of Alpenglow, with rails and two skis.
 *
 * On the snow the thumb says where to go, as an angle from straight down the park, and the ride bends towards it as
 * fast as an edge can hold. In the air the skier flies like a stone, and the thumbs turn them. A fall is different:
 * there the simulated body of `src/core` takes over, see `tumble.ts`.
 */
import { clamp, clamp01, mix, wrapAngle } from '../math/numbers';
import { FINISH, START, groundAt, heightAt, railAt, type Ground, type Jump, type Rail, type Spot } from './ground';

/** What the thumbs do. */
export interface Input {
  /** The dial: -1 is full left, 1 full right, 0 when nobody holds it. */
  steer: number;
  /** The button is down, and how far the thumb has slid from where it came down: 1 is a thumb's width, to the right and up. */
  hold: boolean;
  slideX: number;
  slideY: number;
}

/** `gate`: waits for the start. `stop`: beyond the finish. */
export type RideMode = 'gate' | 'ride' | 'air' | 'rail' | 'fall' | 'stop';
export type Landing = 'perfect' | 'clean' | 'shaky' | 'crash';

/** How hard the rules are: 0 in the morning, 1 at sunset, 2 at night. */
export type Hard = 0 | 1 | 2;

export interface Flight {
  time: number;
  /** Seconds until the snow or a rail, as far as one can tell now. */
  left: number;
  asked: number;
  /** The jump it began on, or `null`. */
  jump: Jump | null;
  /** The part of the park it began in. */
  stage: number;
  /** It began on a rail. */
  offRail: boolean;
  /** Round the upright body in radians, to the right. */
  spin: number;
  spinRate: number;
  /**
   * A throw turns the whole body round one axis, as real skiers do: how far, in radians, and how fast. After every whole
   * turn the skier is upright again. `axis` is the way that it points: 0 is a spin to the right, a quarter turn a backflip,
   * minus a quarter turn a front flip, half a turn a spin to the left, and between them are the corks.
   */
  over: number;
  rate: number;
  axis: number;
  /** The skier is upright, and only spins. */
  flat: boolean;
  /** The part of the throws that went head over heels, in radians: above 0 is a backflip. */
  flip: number;
  flipRate: number;
  /** -1 for a front flip, 1 for a backflip, 0 before one has begun. */
  way: number;
  /** The throw at the start of a flip, 1 to 0. */
  arch: number;
  /** The thumb has slid up or down for a flip, and holds the button since then. */
  thrown: boolean;
  grab: string;
  held: number;
  grabTime: number;
  /** False once the thumb has let go too early or too late, so that the skier had to help themself. */
  neat: boolean;
  /** The thumbs were at it in the last step. */
  flipping: boolean;
  twisting: boolean;
  /** True when the tails went first at the start. */
  backwards: boolean;
}

/** The way along a rail. */
export interface Slide {
  rail: Rail;
  time: number;
  from: number;
  /** How far the skis point off the rail, in radians to the right, and how fast they turn. */
  yaw: number;
  rate: number;
  /** All the turning on the rail, in radians. */
  turned: number;
  /** Metres on it, and those of them with the skis across. */
  metres: number;
  across: number;
}

export interface Rider {
  mode: RideMode;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** The way over the snow, in radians to the right of straight down the park, and how fast it bends. */
  heading: number;
  turn: number;
  speed: number;
  /** How far the body leans into the turn, to the right, in radians, and how fast it tips over from one edge to the other. */
  lean: number;
  roll: number;
  /** How far the skis point off their way: into the turn, and all the way across to stop. */
  skid: number;
  backwards: boolean;
  /** Seconds that the button has been down on the snow or on a rail. */
  press: number;
  tuck: number;
  push: number;
  /** Seconds that the legs have been stretching for a jump, 0 when they do not, and how fast it will go up. */
  spring: number;
  pop: number;
  /** How hard the snow presses back, as a share of the weight: more in a hollow and in a turn, less over a hump. */
  load: number;
  wobble: number;
  /** What is left of a flip that ended a little short or too far: the body still leans, in radians. */
  tip: number;
  /** Which way the snow leans under the skis. */
  gx: number;
  gy: number;
  flight: Flight | null;
  slide: Slide | null;
  /** Seconds since the last landing. */
  since: number;
  landing: Landing;
  /** How hard the last landing was, in metres a second. */
  hit: number;
  /** Beside the park, in the deep snow: 0 to 1. */
  deep: number;
}

export const GRAVITY = 9.8;
/** A flight is lighter than on earth: the jumps of the park are short, and a trick needs its time. */
export const LIFT = 8;
/** The legs keep the skis on the snow over small bumps, and reach down for it when it is back in this time, in seconds. */
const STICK = 7.5;
const AT_ONCE = 0.15;
const FRICTION = 0.03;
const DRAG = 0.0037;
const DRAG_TUCKED = 0.0022;
/** The thumb can turn the ride this far from the way down. */
const STEER = 0.95;
const FASTEST = 27;
/** Slow skiers are pushed on up to this speed: nobody has to walk up to a jump. */
const SLOWEST = 11;
/** So far from the way of a jump one can ride over it, in radians. */
const ASKEW = 0.16;
/** A flight that would end beside the park, or beside a rail that it is close to, is carried there, at most by this much. */
const CARRY = 4;
/** A flight that would go too far keeps this share of its speed down the park, and loses at most so much of its speed up. */
const SLOWED = 0.76;
const MOST_DOWN = 6;
/** How fast the skier turns while the thumbs hold: a flip, a spin with the dial at its end, and both at once. */
export const FLIP_RATE = 6.6;
export const SPIN_RATE = 6.4;
const CORK_RATE = 8.1;
const RAIL_RATE = 5.4;
/** How far the axis of a cork leans away from upright, in radians, with the dial at its end and with only a little of it. */
const CORK: readonly [number, number] = [0.84, 1.26];
const FULL = Math.PI * 2;
/** How far a landing may be off before it is a fall, over and aside in radians; how much the skier helps themself; and how much quiet help is left. */
const RULES: Record<Hard, { over: number; aside: number; help: number; quiet: number }> = {
  0: { over: 1.05, aside: 1.2, help: 0.45, quiet: 1 },
  1: { over: 0.9, aside: 1, help: 0.25, quiet: 0.85 },
  2: { over: 0.78, aside: 0.85, help: 0.1, quiet: 0.7 },
};

const spot: Spot = { z: 0, gx: 0, gy: 0 };
const next: Spot = { z: 0, gx: 0, gy: 0 };

export function createRider(ground: Ground): Rider {
  groundAt(ground, 0, START, spot);
  return {
    mode: 'gate', x: 0, y: START, z: spot.z, vx: 0, vy: 0, vz: 0, heading: 0, turn: 0, speed: 0, lean: 0, roll: 0, skid: 0, backwards: false, press: 0, tuck: 0, push: 0, spring: 0, pop: 0, load: 1, wobble: 0, tip: 0,
    gx: spot.gx, gy: spot.gy, flight: null, slide: null, since: 9, landing: 'clean', hit: 0, deep: 0,
  };
}

/** What has happened in a step, for the one who counts points and plays sounds. */
export interface Events {
  onLeave(flight: Flight, popped: boolean): void;
  onLand(flight: Flight, landing: Landing, hit: number, rail: Rail | null): void;
  onRail(rail: Rail): void;
  onSlid(slide: Slide): void;
  onFall(why: 'landing' | 'tree'): void;
  onFinish(): void;
}

/** What a step needs to know besides the skier. */
export interface World {
  ground: Ground;
  hard: Hard;
  events: Events;
}

/** Lets the skier go. */
export function dropIn(rider: Rider): void {
  if (rider.mode !== 'gate') return;
  rider.mode = 'ride';
  rider.speed = 6.5;
  rider.push = 1;
}

/** Back on the skis after a fall, wherever that has ended. */
export function standUp(rider: Rider, ground: Ground, x: number, y: number): void {
  groundAt(ground, x, y, spot);
  Object.assign(rider, { mode: 'ride', x, y, z: spot.z, gx: spot.gx, gy: spot.gy, heading: 0, turn: 0, lean: 0, roll: 0, skid: 0, backwards: false, press: 0, load: 1, wobble: 0.5, since: 0, push: 1, speed: Math.max(9, Math.min(13, rider.speed)), flight: null, slide: null });
}

/** The jump whose way up is under a place. */
export function jumpUnder(jumps: readonly Jump[], x: number, y: number): Jump | null {
  let best: Jump | null = null;
  for (const jump of jumps) {
    if (y > jump.y + 0.6 || y < jump.y - jump.long || Math.abs(x - jump.x) > jump.half + 0.4) continue;
    if (!best || Math.abs(x - jump.x) < Math.abs(x - best.x)) best = jump;
  }
  return best;
}

/** A skier this close to the middle of a rail gets onto it, in metres. */
const REACH = 1.05;

/** The rail that a flight comes down on at a place, or `null`. */
export function railUnder(rails: readonly Rail[], x: number, y: number): Rail | null {
  for (const rail of rails) if (y > rail.from && y < rail.to - 1.5 && Math.abs(x - rail.x) < REACH) return rail;
  return null;
}

/** Looks ahead along the flight for the snow or a rail. */
export function timeLeft(rider: Rider, ground: Ground): number {
  const floor = (x: number, y: number): number => {
    const { z } = groundAt(ground, x, y, next);
    const rail = railUnder(ground.rails, x, y);
    return rail ? Math.max(z, railAt(rail, y).z) : z;
  };
  let before = 0;
  let above = Math.max(0.01, rider.z - floor(rider.x, rider.y));
  for (let t = 0.08; t < 6; t += 0.08) {
    const gap = rider.z + rider.vz * t - 0.5 * LIFT * t * t - floor(rider.x + rider.vx * t, rider.y + rider.vy * t);
    if (gap <= 0) return before + ((t - before) * above) / (above - gap);
    before = t;
    above = gap;
  }
  return 6;
}

/** Shapes the flight off a jump so that it ends on the steep snow, as far as that is still believable: one that is too far goes up and not on. */
function aim(rider: Rider, ground: Ground, flight: Flight, { near, far }: Jump, quiet: number): void {
  const fast = rider.vy;
  let up = 0;
  for (let i = 0; i < 14; i += 1) {
    const end = rider.y + rider.vy * flight.left;
    const miss = end < near ? near - end : end > far ? far - end : 0;
    if (Math.abs(miss) < 0.3) return;
    if (miss < 0 && rider.vy > fast * SLOWED + 0.01) rider.vy = Math.max(fast * SLOWED, rider.vy + (miss / flight.left) * 0.8);
    else {
      const more = clamp((miss / Math.max(6, rider.vy)) * LIFT * 0.45, -MOST_DOWN - up, 3.2 * quiet - up);
      if (Math.abs(more) < 0.02) return;
      up += more;
      rider.vz += more;
    }
    flight.left = timeLeft(rider, ground);
  }
}

function leave(rider: Rider, { ground, hard, events }: World, pop: number, popped: boolean, slide: Slide | null = null): void {
  const l = 1 / Math.hypot(rider.gx, rider.gy, 1);
  const jump = slide ? null : jumpUnder(ground.jumps, rider.x, rider.y);
  // Up from the snow, but more up than along it.
  rider.vx += -rider.gx * l * pop * 0.5;
  rider.vy += -rider.gy * l * pop * 0.5;
  rider.vz += pop;
  rider.mode = 'air';
  rider.press = 0;
  rider.spring = 0;
  const flight: Flight = {
    time: 0, left: 1, asked: 0, jump, stage: -1, offRail: slide !== null, spin: slide?.yaw ?? rider.skid, spinRate: slide?.rate ?? 0, over: 0, rate: 0, axis: 0, flat: true, flip: 0, flipRate: 0, way: 0, arch: 0, thrown: false, grab: '', held: 0, grabTime: 0, neat: true, flipping: false, twisting: false, backwards: rider.backwards,
  };
  rider.flight = flight;
  flight.stage = jump ? jump.stage : (ground.jumps.find(({ y, long }) => rider.y > y - long && rider.y < y + 9)?.stage ?? -1);
  flight.left = timeLeft(rider, ground);
  if (jump) aim(rider, ground, flight, jump, RULES[hard].quiet);
  events.onLeave(flight, popped);
}

/** So far the skier leans in the tightest turn, in radians, and so fast they tip over from edge to edge at most, in radians a second. */
export const MOST_LEAN = 0.74;
const MOST_ROLL = 5;
/** Half the lean gives less than half the turn: an edge bites more, the farther it is tipped. */
const BITE = 1.35;

/** The tightest turn that an edge can hold, in radians a second. */
const tightest = (speed: number): number => clamp(30 / Math.max(speed, 7), 1.2, 3);

/**
 * Skis go where their edges take them: the body tips over first, and the way bends as far as it leans. From one turn
 * into the next it has to come up and over the skis. Only while they lie flat can the feet swing them round as well.
 * `want` is the turn that the thumb asks for, and `feet` how much of it needs no edge.
 */
function carve(rider: Rider, want: number, feet: number, dt: number): void {
  const most = tightest(rider.speed);
  // Across the hill one stands on the upper edges, and leans less where the turn begins than where it ends.
  const level = clamp(rider.gx * Math.cos(rider.heading) - rider.gy * Math.sin(rider.heading), -0.3, 0.3) * 0.6;
  const goal = level + MOST_LEAN * Math.sign(want) * Math.min(1, Math.abs(want) / most) ** (1 / BITE);
  rider.roll = clamp(rider.roll + ((goal - rider.lean) * 150 - rider.roll * 21) * dt, -MOST_ROLL, MOST_ROLL);
  rider.lean += rider.roll * dt;
  const tipped = clamp((rider.lean - level) / MOST_LEAN, -1, 1);
  const held = most * Math.sign(tipped) * Math.abs(tipped) ** BITE;
  // On the wrong edge that works only when it has nearly let go of the snow.
  const flat = Math.max(0, 1 - Math.abs(tipped) * (tipped * want < 0 ? 3 : 1));
  rider.turn += (mix(held, want, Math.max(feet, 0.45 * flat)) - rider.turn) * (1 - Math.exp(-dt * 14));
}

/** The legs push for so long before the skis leave the snow, in seconds. In time for an edge they begin a little earlier. */
const SPRING = 0.13;
const RISE = 0.2;

/** The button on the snow and on a rail: down bends the knees, up stretches them for a jump. */
function bendKnees(rider: Rider, input: Input, ready: boolean, pop: number, dt: number): void {
  if (rider.spring > 0) rider.spring += dt;
  else if (input.hold) rider.press += dt;
  else {
    if (rider.press > 0.03 && ready) {
      rider.spring = dt;
      rider.pop = pop;
    }
    rider.press = 0;
  }
}

/** The legs get longer, slowly at first: `far` goes from 0 to 1. */
function stretch(rider: Rider, far: number): void {
  if (far <= 0) return;
  rider.push = Math.max(rider.push, Math.min(1, far) ** 2);
  rider.tuck = Math.min(rider.tuck, 1 - Math.min(1, far));
}

/** Turns the way a little towards the jump or the rail that the skier is riding at anyway. */
function towards(rider: Rider, { jumps, rails }: Ground, steer: number): number {
  if (Math.abs(steer) > 0.75) return 0;
  let best = 0;
  let least = 99;
  const look = (x: number, y: number, half: number): void => {
    const ahead = y - rider.y;
    if (ahead < 1 || ahead > 34) return;
    const near = Math.abs(rider.x - x);
    const miss = rider.x + Math.tan(rider.heading) * ahead - x;
    if (near > half + 1.6 || Math.abs(miss) > half + 1.6 || near >= least) return;
    least = near;
    best = clamp((-miss / Math.max(5, ahead)) * 1.5, -0.26, 0.26);
  };
  for (const rail of rails) if (rail.heights.length < 100) look(rail.x, rail.from, 2.2);
  for (const jump of jumps) if (!jump.edge) look(jump.x, jump.y - jump.long * 0.5, jump.half);
  return best * (1 - Math.abs(steer) / 0.75);
}

/** Onto a rail. */
function mount(rider: Rider, rail: Rail, yaw: number, rate: number, events: Events): void {
  rider.mode = 'rail';
  rider.flight = null;
  rider.lean = 0;
  rider.turn = 0;
  rider.skid = 0;
  rider.heading = 0;
  rider.deep = 0;
  rider.roll = 0;
  rider.load = 1;
  rider.slide = { rail, time: 0, from: rider.y, yaw, rate, turned: 0, metres: 0, across: 0 };
  events.onRail(rail);
}

function ride(rider: Rider, world: World, input: Input, dt: number): void {
  const { ground, hard, events } = world;
  groundAt(ground, rider.x, rider.y, spot);
  const out = Math.abs(rider.x) - ground.half;
  rider.deep += (clamp01((out + 0.5) / 3) - rider.deep) * Math.min(1, dt * 8);

  // ---- Where to go.
  const steer = Math.sign(input.steer) * Math.abs(input.steer) ** 1.25;
  let goal = steer * STEER + towards(rider, ground, steer) * RULES[hard].quiet;
  if (out > 0) {
    // The bank carries the ride back to the park, the farther out the more.
    const back = clamp01(out / 9);
    const outwards = Math.sign(rider.x) * goal;
    if (outwards > -0.5 * back) goal = -Math.sign(rider.x) * mix(outwards > 0 ? -outwards : 0, 0.75, back ** 0.6);
  }
  let most = tightest(rider.speed);
  let feet = 0;
  // On a jump one rides straight over the edge, whatever the thumb does already for the flight. So it is on the snow that leads to a rail.
  const under = jumpUnder(ground.jumps, rider.x, rider.y);
  const lane = ground.rails.find(({ x, from, heights }) => heights.length < 100 && rider.y > from - 11 && rider.y < from && Math.abs(rider.x - x) < 1.5);
  if (lane) {
    goal = clamp((lane.x - rider.x) * 0.5, -0.4, 0.4);
    [most, feet] = [3, 1];
  } else if (under && !under.edge && rider.y > under.y - 13) {
    goal = clamp(goal, -ASKEW, ASKEW);
    [most, feet] = [3, 1];
  }
  // The turn ends in time: the skier comes up before the ride points where it should.
  const want = clamp((goal - rider.heading - rider.turn * 0.07) * 4.6, -most, most);
  carve(rider, want, feet, dt);
  rider.heading = clamp(rider.heading + rider.turn * dt, -1.4, 1.4);
  // Flat skis swing into the turn ahead of the way, and on their edges they nearly follow it.
  const skid = clamp(rider.turn * 0.07 + (want - rider.turn) * 0.13 * (1 - Math.min(1, Math.abs(rider.lean) / MOST_LEAN)), -0.5, 0.5);
  rider.skid += (skid - rider.skid) * (1 - Math.exp(-dt * 12));

  // ---- The button on the snow: down to go faster, up to jump.
  const charge = clamp01(rider.press / 0.55);
  bendKnees(rider, input, rider.since > 0.1, 2.4 + 1.9 * charge, dt);
  rider.tuck += ((input.hold ? 1 : 0) - rider.tuck) * (1 - Math.exp(-dt * (input.hold ? 11 : 7)));
  // Before an edge the legs stretch by themselves, so that they are long when the snow ends.
  const soon = under && (input.hold || !under.edge) ? 1 - (under.y - rider.y) / Math.max(1, rider.vy * RISE) : 0;
  stretch(rider, rider.spring > 0 ? rider.spring / SPRING : input.hold ? soon : soon * 0.7);

  // ---- How fast.
  const fx = Math.sin(rider.heading);
  const fy = Math.cos(rider.heading);
  const up = clamp(spot.gx * fx + spot.gy * fy, -1.6, 0.85);
  const l = Math.hypot(1, up);
  const v = rider.speed;
  // The way up to an edge costs less than it would, so that every jump is reached with enough speed.
  let push = (-GRAVITY * (up > 0 ? up * 0.8 : up)) / l - (FRICTION + 0.06 * rider.deep) * GRAVITY - mix(DRAG, DRAG_TUCKED, rider.tuck) * v * v - (Math.abs(rider.turn) * 0.02 + Math.abs(Math.sin(rider.skid)) * 0.2) * v - (rider.wobble > 0 ? 2.2 * rider.wobble : 0);
  if (v < SLOWEST) push += (SLOWEST - v) * 1.4;
  rider.speed = clamp(v + push * dt, 1.5, FASTEST);
  const flat = rider.speed / l;
  rider.vx = fx * flat;
  rider.vy = fy * flat;
  rider.vz = flat * up;
  // Where the snow curves up it presses, and where it falls away it does not.
  const bend = (Math.atan(spot.gx * fx + spot.gy * fy) - Math.atan(rider.gx * fx + rider.gy * fy)) / dt;
  rider.load += (clamp(1 / l + (v * bend) / GRAVITY, -1.5, 4) / Math.cos(rider.lean) - rider.load) * (1 - Math.exp(-dt * 14));
  rider.gx = spot.gx;
  rider.gy = spot.gy;

  // ---- And there it goes.
  if (rider.spring > SPRING) {
    leave(rider, world, rider.pop, true);
    return;
  }
  const x = rider.x + rider.vx * dt;
  const y = rider.y + rider.vy * dt;
  groundAt(ground, x, y, next);
  const free = rider.z + rider.vz * dt - 0.5 * (GRAVITY + STICK) * dt * dt;
  // A held button lets go by itself on an edge: the jump and the first turn of the flip are one move.
  const over = under && rider.y <= under.y && y > under.y - (under.edge ? 0.2 : 0);
  const pushed = input.hold || rider.spring > 0;
  const gone = next.z < free - 0.002 && heightAt(ground, x + rider.vx * AT_ONCE, y + rider.vy * AT_ONCE) < rider.z + rider.vz * AT_ONCE - 0.5 * LIFT * AT_ONCE * AT_ONCE;
  if (gone || (over && under.edge && pushed)) {
    let pop = input.hold ? 0.9 : 0;
    if (under) pop = input.hold ? (under.edge ? 2.6 : 0.7) + charge : under.edge ? 0 : 0.35;
    // Let go just before the edge, the whole push of the legs goes into the jump.
    if (rider.spring > 0) pop = rider.pop;
    rider.x = x;
    rider.y = y;
    rider.z = Math.max(next.z, rider.z + rider.vz * dt);
    // Without a jump, a soft edge is only ridden over: it is no flight worth telling about.
    leave(rider, world, pop, rider.spring > 0 || (under !== null && (!under.edge || pushed)));
    return;
  }
  rider.x = x;
  rider.y = y;
  rider.z = next.z;
  for (const rail of ground.rails) {
    if (y < rail.from || y > rail.to - 2) continue;
    const off = rider.x - rail.x;
    if (Math.abs(off) > REACH) continue;
    const { z } = railAt(rail, y);
    if (z < next.z - 0.1) continue;
    if (z - next.z < 0.5 && Math.abs(rider.heading) < 0.6) mount(rider, rail, 0, 0, events);
    else if (Math.abs(off) < rail.half + 0.45) {
      // It is too high to get onto from here: past it.
      rider.x = rail.x + Math.sign(off || 1) * (rail.half + 0.45);
      rider.heading *= Math.sign(rider.heading) === Math.sign(off) ? 1 : 0.2;
    }
    return;
  }
}

/** Half turns to where the skier can land. From straight across they turn back to the way that they came from. */
const halfTurns = (angle: number): number => Math.round((angle / Math.PI) * 0.96);

/** Along a rail: the dial turns the skis across, and the button jumps off. */
function grind(rider: Rider, world: World, input: Input, dt: number): void {
  const { events } = world;
  const slide = rider.slide!;
  const { rail } = slide;
  slide.time += dt;
  const quarter = Math.PI / 2;
  let rate = 0;
  if (Math.abs(input.steer) > 0.4) rate = Math.sign(input.steer) * mix(3.4, RAIL_RATE, clamp01((Math.abs(input.steer) - 0.4) / 0.4));
  else {
    // Let go, the skis go on to the next quarter turn, or back to the last one: along the rail, or across it.
    const at = slide.yaw / quarter;
    const goal = (slide.rate > 1.5 ? Math.ceil(at - 0.25) : slide.rate < -1.5 ? Math.floor(at + 0.25) : Math.round(at)) * quarter;
    rate = clamp((goal - slide.yaw) * 9, -RAIL_RATE, RAIL_RATE);
  }
  slide.rate += (rate - slide.rate) * (1 - Math.exp(-dt * 14));
  slide.yaw += slide.rate * dt;
  slide.turned += slide.rate * dt;

  bendKnees(rider, input, slide.time > 0.12, 2.6 + 1.6 * clamp01(rider.press / 0.5), dt);
  rider.tuck += ((input.hold ? 0.8 : 0) - rider.tuck) * (1 - Math.exp(-dt * 9));
  const { slope } = railAt(rail, rider.y);
  const l = Math.hypot(1, slope);
  const push = (-GRAVITY * slope) / l - 0.35 - DRAG * rider.speed * rider.speed;
  rider.speed = clamp(rider.speed + push * dt, 7, FASTEST);
  const flat = rider.speed / l;
  const on = flat * dt;
  slide.metres += on;
  slide.across += on * Math.abs(Math.sin(slide.yaw));
  rider.x += (rail.x - rider.x) * (1 - Math.exp(-dt * 16));
  rider.y += on;
  const { z } = railAt(rail, Math.min(rail.to, rider.y));
  // Down onto it softly, up along it at once.
  rider.z = z;
  rider.vx = 0;
  rider.vy = flat;
  rider.vz = flat * slope;
  rider.gx = 0;
  rider.gy = slope;
  stretch(rider, rider.spring > 0 ? rider.spring / SPRING : 1 - (rail.to - rider.y) / (flat * RISE));
  if (rider.spring <= SPRING && rider.y < rail.to - 0.1) return;
  const jumps = rider.spring > 0;
  const pop = jumps ? rider.pop : input.hold ? 3.2 : 1.9;
  // Off to the side where the thumb points, or the next rail would be the same one.
  if (jumps) rider.vx = Math.abs(input.steer) > 0.2 ? Math.sign(input.steer) * 2.6 : 0;
  // The skis count from the way that goes first: after half a turn on the rail that is the tails.
  const halves = halfTurns(slide.yaw);
  if (Math.abs(halves) % 2 === 1) rider.backwards = !rider.backwards;
  slide.yaw -= halves * Math.PI;
  rider.slide = null;
  rider.z += 0.05;
  events.onSlid(slide);
  leave(rider, world, pop, true, slide);
}

/** A slide of the thumb up or down throws the body into a flip from here on, and one to a side takes another grab. */
export const THROW = 0.5;
const ASIDE = 0.55;
/** A shorter flight has no time for a hand on the ski, in seconds. */
const GRAB_TIME = 0.6;
/** The grab of a thumb that does not slide aside. */
export const PLAIN = 'Safety';
/** The grabs to the left and to the right: in a front flip, without a flip, and in a backflip. */
const GRABS: readonly (readonly [string, string])[] = [['Critical', 'Nose'], ['Mute', 'Tail'], ['Japan', 'Stale']];

/** The grab that the thumb asks for. */
function grabFor(slideX: number, way: number): string {
  if (Math.abs(slideX) < ASIDE) return PLAIN;
  return GRABS[way + 1]![slideX > 0 ? 1 : 0]!;
}

/** Turns the skier in the air. `throws`: the thumb holds a flip. `twist` is the dial. */
function turn(flight: Flight, throws: boolean, twist: number, front: boolean, help: number, dt: number): void {
  const { left } = flight;
  const hard = clamp01((Math.abs(twist) - 0.42) / 0.45);
  flight.arch *= Math.exp(-dt * 3.4);
  if (throws && flight.flat && left > 0.32) {
    if (flight.way === 0) {
      flight.way = front ? -1 : 1;
      flight.arch = flight.way;
    }
    // The spin goes over into the throw.
    flight.flat = false;
    flight.rate = Math.abs(flight.spinRate);
    flight.axis = flight.rate < 0.5 ? (flight.way * Math.PI) / 2 : flight.spinRate > 0 ? 0 : Math.PI;
  }
  if (flight.flat) {
    flight.flipping = false;
    flight.rate = 0;
    flight.flipRate *= Math.exp(-dt * 9);
    spinOn(flight, twist, hard, help, dt);
    return;
  }
  flight.twisting = false;
  const done = Math.floor((flight.over + 0.4) / FULL) * FULL;
  const behind = flight.over - done;
  const ahead = FULL - behind;
  const holds = throws || twist !== 0;
  let rate = 0;
  if (holds) {
    // Nobody can push off from the air: the axis is easy to change while the skier is upright, and hardly at all when they are not.
    const lean = !throws ? 0 : twist === 0 ? Math.PI / 2 : mix(CORK[1], CORK[0], hard);
    const goal = Math.atan2(flight.way * Math.sin(lean), (twist < 0 ? -1 : 1) * Math.cos(lean));
    const loose = (!throws && behind < 1.2 ? 4.5 : 1.6) / Math.max(0.18, 2 * Math.abs(Math.sin(behind / 2)));
    flight.axis = wrapAngle(flight.axis + clamp(wrapAngle(goal - flight.axis), -loose * dt, loose * dt));
    rate = !throws ? mix(3.1, SPIN_RATE, hard) : twist === 0 ? FLIP_RATE : mix(FLIP_RATE, CORK_RATE, hard);
  } else {
    // Let go: the body opens and turns on slowly. It finds the way onto the skis when the snow comes into sight, not from everywhere.
    if (flight.flipping && ahead > mix(1.3, 2.3, help) && behind > 0.45) flight.neat = false;
    const open = mix(3, 4.3, help);
    const time = Math.max(0.05, left - 0.1);
    if (behind < 0.55 || (behind < mix(0.6, 1.6, help) && ahead / open > time + 0.12)) rate = clamp(-behind * 5, -4, 4);
    else rate = Math.min(open, Math.max(ahead * 2.9, (help * ahead) / time));
  }
  flight.flipping = holds;
  flight.rate += (rate - flight.rate) * (1 - Math.exp(-dt * (holds ? 11 : 9)));
  const turns = Math.floor(flight.over / FULL);
  flight.over += flight.rate * dt;
  const [along, over] = [Math.cos(flight.axis), Math.sin(flight.axis)];
  flight.flip += flight.rate * dt * (Math.asin(over) / (Math.PI / 2));
  flight.flipRate = flight.rate * over;
  flight.spinRate = flight.rate * along;
  // Upright again: from here on it is a spin, or nothing.
  const still = !holds && Math.abs(rate) < 0.05 && Math.abs(behind) < 0.03;
  if (still) flight.over = done;
  else if (!throws && twist !== 0 && (Math.abs(over) < 1e-6 || Math.floor(flight.over / FULL) > turns)) {
    const whole = Math.max(0, Math.abs(over) < 1e-6 ? done : (turns + 1) * FULL);
    flight.spin += Math.sign(along) * (flight.over - whole);
    flight.over = whole;
  } else return;
  flight.flat = true;
  if (flight.over === 0) flight.way = 0;
}

/** Round and round, upright. */
function spinOn(flight: Flight, twist: number, hard: number, help: number, dt: number): void {
  let spin = 0;
  if (twist !== 0) spin = Math.sign(twist) * mix(3.1, SPIN_RATE, hard);
  else {
    // To the next half turn, on in the same way if it has got far enough, else back. From far away the skier only turns on slowly.
    const half = Math.PI;
    const way = Math.abs(flight.spinRate) > 0.4 ? Math.sign(flight.spinRate) : 0;
    const at = flight.spin / half;
    const time = Math.max(0.05, flight.left - 0.08);
    const on = (way > 0 ? Math.ceil(at - 0.2) : Math.floor(at + 0.2)) * half;
    const far = Math.abs(on - flight.spin);
    // Off a rail there is hardly any time, so the skis come round quickly.
    const quick = flight.offRail ? 9 : 4.8;
    if (way !== 0 && !flight.offRail && far > mix(0.8, 2.6, help)) {
      spin = way * 2.6;
      if (flight.twisting) flight.neat = false;
    } else {
      const off = (way !== 0 && (far < mix(0.8, 2.6, help) * 0.5 || far / 4.6 < time) ? on : halfTurns(flight.spin) * half) - flight.spin;
      if (flight.twisting && Math.abs(off) > mix(0.8, 1.25, help)) flight.neat = false;
      spin = clamp(off * (flight.offRail ? 9 : 5.5), -quick, quick);
    }
  }
  flight.twisting = twist !== 0;
  flight.spinRate += (spin - flight.spinRate) * (1 - Math.exp(-dt * (flight.offRail ? 16 : 8.5)));
  flight.spin += flight.spinRate * dt;
}

function fly(rider: Rider, world: World, input: Input, dt: number): void {
  const { ground, hard } = world;
  const flight = rider.flight!;
  const rules = RULES[hard];
  flight.time += dt;
  flight.asked += dt;
  flight.left = Math.max(0, flight.left - dt);
  if (flight.asked > 0.1) {
    flight.asked = 0;
    flight.left = timeLeft(rider, ground);
  }
  const { left } = flight;
  // On a small hop the thumb still steers a little. It is no spin yet.
  if (!flight.jump) rider.vx += input.steer * 2.2 * dt;
  if (left > 0.2) {
    const end = rider.x + rider.vx * left;
    const room = ground.half - 2.5;
    let goal = clamp(end, -room, room);
    // A flight that ends close to a rail ends on it.
    const y = rider.y + rider.vy * left;
    for (const rail of ground.rails) if (y > rail.from + 1 && y < rail.to - 6 && Math.abs(end - rail.x) < 1.9 * rules.quiet) goal = rail.x;
    rider.vx -= clamp(((end - goal) * 2) / (left * left), -CARRY, CARRY) * dt;
  }
  rider.vz -= LIFT * dt;
  const was = rider.z;
  rider.x += rider.vx * dt;
  rider.y += rider.vy * dt;
  rider.z += rider.vz * dt;
  rider.press = 0;
  rider.tuck *= Math.exp(-dt * 6);

  // The thumb holds, and so does the hand. A slide up or down is a flip on top, until the thumb lets go.
  const down = input.hold && flight.time > 0.03;
  flight.thrown = down && (flight.thrown || Math.abs(input.slideY) > THROW);
  const twist = Math.abs(input.steer) > 0.42 && flight.time > (flight.offRail ? 0 : 0.1) && (left > 0.3 || Math.abs(flight.spinRate) > 1) ? input.steer : 0;
  turn(flight, flight.thrown, twist, input.slideY > 0, rules.help, dt);

  // ---- A hand on the ski.
  const holding = down && left > 0.22 && (flight.grab !== '' || flight.time + left > GRAB_TIME);
  if (holding) {
    // The thumb takes a moment to slide aside, and does not stay all the way out: then the grab stays what it is.
    const grab = grabFor(input.slideX, flight.way);
    if (flight.grab === '' || (flight.grab === PLAIN && grab !== PLAIN)) {
      flight.grab = grab;
      flight.held = 0;
    }
  }
  flight.held = clamp01(flight.held + (holding ? dt / 0.16 : -dt / 0.2));
  if (flight.grab && flight.held >= 0.9 && holding) flight.grabTime += dt;
  if (!holding && flight.held === 0 && flight.grabTime < 0.08) flight.grab = '';

  // ---- A rail, or the snow.
  if (rider.vz < 2) {
    const rail = railUnder(ground.rails, rider.x, rider.y);
    if (rail) {
      const { z, slope } = railAt(rail, rider.y);
      // From the ramp before it the skis go straight onto it. From the snow beside it a hop has to be high enough.
      if (rider.z <= z && was > z - (flight.time > 0.15 ? 0.7 : 0.2) && z > groundAt(ground, rider.x, rider.y, next).z) {
        Object.assign(next, { z, gx: 0, gy: slope });
        land(rider, world, flight, input, rail);
        return;
      }
    }
  }
  groundAt(ground, rider.x, rider.y, next);
  if (rider.z > next.z || (flight.time < 0.05 && rider.vz > 0)) return;
  land(rider, world, flight, input, null);
}

/** Down on the snow or on a rail: `next` says how high it is and how it leans. */
function land(rider: Rider, world: World, flight: Flight, input: Input, rail: Rail | null): void {
  const { hard, events } = world;
  const { gx, gy, z } = next;
  const l = 1 / Math.hypot(gx, gy, 1);
  const into = (-rider.vx * gx - rider.vy * gy + rider.vz) * l;
  rider.hit = Math.max(0, -into);
  // What goes along the snow stays.
  const vx = rider.vx + gx * l * into;
  const vy = rider.vy + gy * l * into;
  const vz = rider.vz - l * into;
  rider.speed = Math.min(FASTEST, Math.hypot(vx, vy, vz));
  rider.heading = clamp(Math.atan2(vx, Math.max(vy, 0.5)), -1.4, 1.4);
  rider.z = z;
  rider.gx = gx;
  rider.gy = gy;
  // What is left of a throw leans the body over and turns the skis aside, by where its axis points.
  const rest = wrapAngle(flight.over);
  const over = Math.acos(clamp(1 - Math.sin(flight.axis) ** 2 * (1 - Math.cos(rest)), -1, 1));
  const halves = Math.round(flight.spin / Math.PI);
  let aside = flight.spin - halves * Math.PI + rest * Math.cos(flight.axis);
  const across = aside;
  // On a rail the skis may also lie across.
  if (rail) aside -= Math.round(aside / (Math.PI / 2)) * (Math.PI / 2);
  const askew = Math.abs(aside);
  let landing: Landing = 'perfect';
  if (!flight.neat || over > 0.16 || askew > 0.2) landing = 'clean';
  if (over > 0.55 || askew > 0.62) landing = 'shaky';
  const rules = RULES[hard];
  if (over > rules.over || askew > rules.aside) landing = 'crash';
  rider.landing = landing;
  rider.since = 0;
  rider.turn = 0;
  rider.lean = 0;
  rider.roll = 0;
  rider.load = 1;
  if (landing === 'crash') {
    events.onLand(flight, landing, rider.hit, rail);
    // The body falls as it was in the air: whoever takes over still finds the flight here.
    fall(rider, events, 'landing');
    return;
  }
  rider.flight = null;
  if (Math.abs(halves) % 2 === 1) rider.backwards = !rider.backwards;
  rider.tip = rest * Math.sin(flight.axis);
  rider.press = input.hold ? 0.001 : 0;
  events.onLand(flight, landing, rider.hit, rail);
  if (rail) {
    mount(rider, rail, across, flight.spinRate, events);
    return;
  }
  rider.mode = 'ride';
  rider.skid = clamp(aside, -0.7, 0.7);
  if (landing === 'shaky') {
    rider.speed *= 0.8;
    rider.wobble = 1;
  } else if (landing === 'perfect' && flight.time > 0.55) rider.speed = Math.min(FASTEST, rider.speed + 1);
}

function fall(rider: Rider, events: Events, why: 'landing' | 'tree'): void {
  rider.mode = 'fall';
  rider.wobble = 0;
  rider.press = 0;
  rider.spring = 0;
  rider.tuck = 0;
  rider.slide = null;
  events.onFall(why);
}

/** Beyond the finish the skis go across and stop. */
function brake(rider: Rider, ground: Ground, dt: number): void {
  const goal = clamp(-rider.x * 0.03, -0.35, 0.35);
  carve(rider, clamp((goal - rider.heading) * 3, -1.2, 1.2), 0, dt);
  rider.heading += rider.turn * dt;
  const across = rider.speed > 1.2 ? 1.32 : rider.skid;
  rider.skid += (across - rider.skid) * (1 - Math.exp(-dt * 4.2));
  rider.speed = Math.max(0, rider.speed - (3 + (8.5 + 0.3 * rider.speed) * Math.abs(Math.sin(rider.skid))) * dt);
  rider.tuck *= Math.exp(-dt * 6);
  groundAt(ground, rider.x, rider.y, spot);
  const fx = Math.sin(rider.heading);
  const fy = Math.cos(rider.heading);
  const up = spot.gx * fx + spot.gy * fy;
  const flat = rider.speed / Math.hypot(1, up);
  rider.vx = fx * flat;
  rider.vy = fy * flat;
  rider.vz = flat * up;
  rider.x += rider.vx * dt;
  rider.y += rider.vy * dt;
  groundAt(ground, rider.x, rider.y, next);
  Object.assign(rider, { z: next.z, gx: next.gx, gy: next.gy });
}

/** Trunks and poles are hard: slowly past them, or a fall. */
function meetPosts(rider: Rider, { ground, events }: World): void {
  if (Math.abs(rider.x) < ground.half) return;
  for (const post of ground.posts) {
    const dy = post.y - rider.y;
    if (dy < -1.4) continue;
    if (dy > 1.4) return;
    const dx = post.x - rider.x;
    const far = Math.max(0.05, Math.hypot(dx, dy));
    const reach = post.r + 0.4;
    if (far > reach || rider.z > post.z + post.high) continue;
    const closing = (dx * rider.vx + dy * rider.vy) / far;
    const away = dx * rider.vy - dy * rider.vx > 0 ? -1 : 1;
    rider.x = post.x - (dx / far) * (reach + 0.03);
    rider.heading = clamp(rider.heading + away * 0.35, -1.3, 1.3);
    if (closing > 8 && closing > 0.7 * Math.hypot(rider.vx, rider.vy)) {
      rider.vx *= 0.3;
      rider.vy *= 0.3;
      fall(rider, events, 'tree');
    } else {
      rider.speed *= 0.86;
      rider.wobble = Math.max(rider.wobble, 0.7);
    }
    return;
  }
}

/** Moves the ride on by a small step of time. During a fall it does nothing: that is the work of the simulated body. */
export function stepRider(rider: Rider, world: World, input: Input, dt: number): void {
  rider.since += dt;
  rider.wobble = Math.max(0, rider.wobble - dt / 0.85);
  rider.push *= Math.exp(-dt * 4);
  rider.tip *= Math.exp(-dt * 7);
  switch (rider.mode) {
    case 'gate':
    case 'fall':
      return;
    case 'air':
      fly(rider, world, input, dt);
      break;
    case 'rail':
      grind(rider, world, input, dt);
      break;
    case 'stop':
      brake(rider, world.ground, dt);
      return;
    default:
      ride(rider, world, input, dt);
  }
  if ((rider.mode as RideMode) !== 'fall') meetPosts(rider, world);
  if (rider.y >= FINISH && rider.mode === 'ride') {
    rider.mode = 'stop';
    rider.press = 0;
    rider.spring = 0;
    rider.load = 1;
    world.events.onFinish();
  }
}
