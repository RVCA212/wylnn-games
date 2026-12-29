/**
 * The ride itself: the board on the snow, the flight, the landing and the fall. All of it goes by small
 * steps of time that are the same on every phone.
 *
 * On the snow the thumb says where to go, as an angle from the way of the piste, and the ride bends towards
 * it as fast as an edge can hold. In the air the board flies like a stone, and the thumbs turn the rider.
 */
import { clamp, wrapAngle, clamp01, mix } from '../math/numbers';
import { groundAt, type Ground, type PlacedKicker, type Spot } from '../world/ground';
import { ROCK, TREE, type Place } from '../world/place';

/** What the thumbs do. */
export interface Input {
  /** The dial: -1 is full left, 1 full right, 0 when nobody holds it. */
  steer: number;
  /** The button is down, and how far the thumb has slid from where it came down: 1 is a thumb's width, to the right and up. */
  flip: boolean;
  slideX: number;
  slideY: number;
}

/** `gate`: waits for the start. `stop`: beyond the finish. */
export type RideMode = 'gate' | 'ride' | 'air' | 'fall' | 'stop';
export type Landing = 'perfect' | 'clean' | 'shaky' | 'crash';

export interface Flight {
  time: number;
  /** Seconds until the snow, as far as one can tell now. */
  left: number;
  asked: number;
  /** How high over the snow it went, and where it began. */
  top: number;
  x: number;
  y: number;
  /** The jump it began on: its place in the list of the run, or -1. */
  kicker: number;
  /** Head over heels in radians: above 0 the nose goes up, a backflip. */
  flip: number;
  flipRate: number;
  /** Round the upright body in radians, to the right. */
  spin: number;
  spinRate: number;
  /** -1 for a front flip, 1 for a backflip, 0 before one has begun. */
  way: number;
  /** The throw at the start of a flip, 1 to 0. */
  arch: number;
  grab: string;
  held: number;
  grabTime: number;
  /** False once the thumb has let go too early or too late, so that the rider had to help themself. Only a neat flight can end in a perfect landing. */
  neat: boolean;
  /** The thumbs were at it in the last step. */
  flipping: boolean;
  twisting: boolean;
  /** True when the tail went first at the start. */
  backwards: boolean;
}

export interface Rider {
  mode: RideMode;
  stance: 1 | -1;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** The way over the snow, in radians to the right of straight down the valley, and how fast it bends. */
  heading: number;
  turn: number;
  speed: number;
  /** How far the body leans into the turn, to the right, in radians. From one edge to the other it takes a moment. */
  lean: number;
  /** How far the board points off its way: into the turn, and all the way across to stop. */
  skid: number;
  backwards: boolean;
  /** Seconds that the button has been down on the snow. */
  press: number;
  tuck: number;
  push: number;
  wobble: number;
  /** What is left of a flip that ended a little short or too far: the body still leans, in radians. */
  tip: number;
  /** Which way the snow leans under the board. */
  gx: number;
  gy: number;
  flight: Flight | null;
  /** Seconds since the last landing and since the fall. */
  since: number;
  fallTime: number;
  landing: Landing;
  /** How hard the last landing was, in metres a second. */
  hit: number;
  /** Beside the piste, in the deep snow: 0 to 1. */
  deep: number;
  /** The trees and the rocks that are looked at next. */
  tree: number;
  rock: number;
}

export const GRAVITY = 9.8;
/** A flight is a little lighter than on earth, and the legs keep the board on the snow over small bumps. */
export const LIFT = 9.3;
const STICK = 7.5;
const FRICTION = 0.032;
const DRAG = 0.0037;
const DRAG_TUCKED = 0.0024;
/** The thumb can turn the ride this far from the way of the piste. */
const STEER = 1.13;
const FASTEST = 40;
/** So far from the way of a jump one can ride over it, in radians, for each second that its flights last at most. */
const ASKEW = 0.55;
/** A flight that would end beside the piste is carried back over it, at most by this many metres a second for each second. */
const CARRY = 3.4;
/** How fast a flip turns while the button is down, and at most once it is let go. */
export const FLIP_RATE = 6.2;
const OPEN_RATE = 4.0;
export const SPIN_RATE = 5.7;
const FULL = Math.PI * 2;
/** A flip is let go in time when no more than this is still to go, in radians. */
const SIGHT = 2.3;

export function createRider(ground: Ground, stance: 1 | -1): Rider {
  const spot: Spot = { z: 0, gx: 0, gy: 0 };
  const y = -1.2;
  const x = ground.course.way(y);
  groundAt(ground, x, y, spot);
  return {
    mode: 'gate', stance, x, y, z: spot.z, vx: 0, vy: 0, vz: 0, heading: 0, turn: 0, speed: 0, lean: 0, skid: 0, backwards: false, press: 0, tuck: 0, push: 0, wobble: 0, tip: 0,
    gx: spot.gx, gy: spot.gy, flight: null, since: 9, fallTime: 0, landing: 'clean', hit: 0, deep: 0, tree: 0, rock: 0,
  };
}

/** What has happened in a step, for the one who counts points and plays sounds. */
export interface Events {
  onLeave(flight: Flight, popped: boolean): void;
  onLand(flight: Flight, landing: Landing, hit: number): void;
  onFall(why: 'landing' | 'tree'): void;
  onNet(): void;
  onUp(): void;
  onFinish(): void;
}

const spot: Spot = { z: 0, gx: 0, gy: 0 };
const next: Spot = { z: 0, gx: 0, gy: 0 };

/** Lets the rider go. */
export function dropIn(rider: Rider): void {
  if (rider.mode !== 'gate') return;
  rider.mode = 'ride';
  rider.speed = 5.5;
  rider.push = 1;
}

/** The jump whose snow is under a place, or -1. */
export function kickerUnder(kickers: readonly PlacedKicker[], x: number, y: number): number {
  for (let i = 0; i < kickers.length; i += 1) {
    const k = kickers[i]!;
    const along = (x - k.x) * k.dx + (y - k.y) * k.dy;
    if (along > 0.6 || along < -k.long) continue;
    if (Math.abs((x - k.x) * k.dy - (y - k.y) * k.dx) < k.half + 0.5) return i;
  }
  return -1;
}

function leave(rider: Rider, ground: Ground, pop: number, events: Events, popped: boolean): void {
  const l = 1 / Math.hypot(rider.gx, rider.gy, 1);
  const kicker = kickerUnder(ground.kickers, rider.x, rider.y);
  // Up from the snow, but more up than along it.
  rider.vx += -rider.gx * l * pop * 0.5;
  rider.vy += -rider.gy * l * pop * 0.5;
  rider.vz += pop;
  rider.mode = 'air';
  rider.push = popped ? 1 : 0.4;
  rider.flight = {
    time: 0, left: 1, asked: 0, top: 0, x: rider.x, y: rider.y, kicker, flip: 0, flipRate: 0, spin: 0, spinRate: 0, way: 0, arch: 0, grab: '', held: 0, grabTime: 0, neat: true, flipping: false, twisting: false, backwards: rider.backwards,
  };
  rider.flight.left = timeLeft(rider, ground);
  if (kicker >= 0) {
    const { most } = ground.kickers[kicker]!;
    for (let k = 0; k < 5 && rider.flight.left > most; k += 1) {
      rider.vz -= (rider.flight.left - most) * LIFT * 0.45;
      rider.flight.left = timeLeft(rider, ground);
    }
  }
  events.onLeave(rider.flight, popped);
}

/** Looks ahead along the flight for the snow. */
export function timeLeft(rider: Rider, ground: Ground): number {
  let before = 0;
  let above = Math.max(0.01, rider.z - groundAt(ground, rider.x, rider.y, next).z);
  for (let t = 0.09; t < 7; t += 0.09) {
    const z = rider.z + rider.vz * t - 0.5 * LIFT * t * t;
    const gap = z - groundAt(ground, rider.x + rider.vx * t, rider.y + rider.vy * t, next).z;
    if (gap <= 0) return before + ((t - before) * above) / (above - gap);
    before = t;
    above = gap;
  }
  return 7;
}

/** The rider never leans farther than this, in radians. The harder the turn, the slower they get closer to it. */
const MOST_LEAN = 0.84;

/** The body goes to where the turn holds it. */
function leanIn(rider: Rider, dt: number): void {
  const goal = MOST_LEAN * Math.tanh(Math.atan((rider.speed * rider.turn) / GRAVITY) / MOST_LEAN);
  rider.lean += (goal - rider.lean) * (1 - Math.exp(-dt * 10));
}

/** Turns the way a little towards a jump that the rider is riding at anyway. */
function towardsJump(rider: Rider, kickers: readonly PlacedKicker[], steer: number): number {
  if (Math.abs(steer) > 0.75) return 0;
  for (const k of kickers) {
    const ahead = k.y - k.long * 0.6 - rider.y;
    if (ahead < 2 || ahead > 52) continue;
    const goal = k.x - k.dx * k.long * 0.6;
    const miss = rider.x + Math.tan(rider.heading) * ahead - goal;
    const near = Math.abs(rider.x - goal);
    if (near > k.half + 7 || Math.abs(miss) > k.half + 6) continue;
    return clamp((-miss / ahead) * 1.1, -0.2, 0.2) * (1 - Math.abs(steer) / 0.75);
  }
  return 0;
}

function ride(rider: Rider, { ground }: Place, input: Input, dt: number, events: Events): void {
  const { course } = ground;
  groundAt(ground, rider.x, rider.y, spot);
  const side = rider.x - course.way(rider.y);
  const wide = course.wide(rider.y);
  const out = Math.abs(side) - wide;
  rider.deep += (clamp01((out + 0.5) / 3) - rider.deep) * Math.min(1, dt * 8);

  // ---- Where to go.
  const steer = Math.sign(input.steer) * Math.abs(input.steer) ** 1.25;
  const way = Math.atan(course.lean(rider.y + 5 + rider.speed * 0.35));
  let goal = way + steer * STEER + towardsJump(rider, ground.kickers, steer);
  if (out > 0) {
    // The bank carries the ride back to the piste, the farther out the more.
    const back = clamp01(out / 13);
    const outwards = Math.sign(side) * (goal - way);
    if (outwards > -0.5 * back) goal = way - Math.sign(side) * mix(outwards > 0 ? -outwards : 0, 0.62, back ** 0.7);
  }
  let most = clamp(27 / Math.max(rider.speed, 7), 0.95, 2.6);
  // On a jump one rides straight over the lip, whatever the thumb does already for the flight.
  const under = kickerUnder(ground.kickers, rider.x, rider.y);
  if (under >= 0) {
    const { dx, dy, most: long } = ground.kickers[under]!;
    const straight = Math.atan2(dx, dy);
    goal = clamp(goal, straight - ASKEW / long, straight + ASKEW / long);
    most = 2.6;
  }
  const want = clamp((goal - rider.heading) * 3.6, -most, most);
  rider.turn += (want - rider.turn) * (1 - Math.exp(-dt * 9.5));
  rider.heading = clamp(rider.heading + rider.turn * dt, -1.5, 1.5);
  const skid = clamp(rider.turn * 0.2 + (want - rider.turn) * 0.13, -0.62, 0.62);
  rider.skid += (skid - rider.skid) * (1 - Math.exp(-dt * 10));
  leanIn(rider, dt);

  // ---- The button on the snow: down to go faster, up to jump.
  const wasDown = rider.press > 0;
  if (input.flip) rider.press += dt;
  rider.tuck += ((input.flip ? 1 : 0) - rider.tuck) * (1 - Math.exp(-dt * (input.flip ? 11 : 7)));

  // ---- How fast.
  const fx = Math.sin(rider.heading);
  const fy = Math.cos(rider.heading);
  const up = clamp(spot.gx * fx + spot.gy * fy, -1.6, 0.85);
  const l = Math.hypot(1, up);
  const v = rider.speed;
  let push = (-GRAVITY * up) / l - (FRICTION + 0.055 * rider.deep) * GRAVITY - mix(DRAG, DRAG_TUCKED, rider.tuck) * v * v - Math.abs(rider.turn) * v * 0.042 - (rider.wobble > 0 ? 2.2 * rider.wobble : 0);
  // Nobody has to walk: slow riders are pushed on.
  if (v < 9) push += (9 - v) * 0.75;
  rider.speed = clamp(v + push * dt, 1.5, FASTEST);
  const flat = rider.speed / l;
  rider.vx = fx * flat;
  rider.vy = fy * flat;
  rider.vz = flat * up;
  rider.gx = spot.gx;
  rider.gy = spot.gy;

  // ---- And there it goes.
  if (!input.flip && wasDown) {
    const charge = clamp01(rider.press / 0.55);
    const tap = rider.press > 0.03;
    rider.press = 0;
    if (tap && rider.since > 0.1) {
      leave(rider, ground, 2.5 + 1.9 * charge, events, true);
      return;
    }
  }
  const x = rider.x + rider.vx * dt;
  const y = rider.y + rider.vy * dt;
  groundAt(ground, x, y, next);
  const free = rider.z + rider.vz * dt - 0.5 * (GRAVITY + STICK) * dt * dt;
  if (next.z < free - 0.002) {
    const onJump = under >= 0;
    // A held button lets go by itself on the lip: the jump and the first turn of the flip are one move.
    const charge = clamp01(rider.press / 0.55);
    const pop = onJump ? (input.flip ? 0.7 + 1.0 * charge : 0.35) : input.flip ? 0.9 : 0;
    rider.x = x;
    rider.y = y;
    rider.z += rider.vz * dt;
    leave(rider, ground, pop, events, onJump);
    return;
  }
  rider.x = x;
  rider.y = y;
  rider.z = next.z;
}

const GRABS: readonly (readonly [string, string])[] = [
  // Which grab a slide to the side or down gives, and which one while the thumb is on the other side.
  ['Indy', 'Melon'],
  ['Stalefish', 'Method'],
];

/** The hand that the thumb asks for, as the name of a grab. */
export function grabFor({ slideX, slideY }: Input, stance: number): string {
  const x = slideX * stance;
  if (Math.abs(slideX) < 0.55 && slideY > -0.55) return '';
  if (slideY < -0.55) return Math.abs(slideX) < 0.4 ? 'Tail' : x > 0 ? GRABS[1]![0] : GRABS[1]![1];
  if (slideY > 0.75) return x > 0 ? 'Nose' : 'Mute';
  return x > 0 ? GRABS[0]![0] : GRABS[0]![1];
}

function fly(rider: Rider, place: Place, input: Input, dt: number, events: Events): void {
  const { ground } = place;
  const flight = rider.flight!;
  flight.time += dt;
  flight.asked += dt;
  flight.left = Math.max(0, flight.left - dt);
  if (flight.asked > 0.1) {
    flight.asked = 0;
    flight.left = timeLeft(rider, ground);
  }
  const { left } = flight;
  // On a small hop the thumb still steers a little. It is no spin yet.
  const across = (input.steer * 2.4 * rider.vy) / Math.max(1, Math.hypot(rider.vx, rider.vy));
  rider.vx += across * dt;
  if (left > 0.25) {
    const { course } = ground;
    const end = rider.y + rider.vy * left;
    const side = rider.x + rider.vx * left - course.way(end);
    const room = course.wide(end) - 2.5;
    rider.vx -= clamp(((side - clamp(side, -room, room)) * 2) / (left * left), -CARRY, CARRY) * dt;
  }
  rider.vz -= LIFT * dt;
  rider.x += rider.vx * dt;
  rider.y += rider.vy * dt;
  rider.z += rider.vz * dt;
  rider.press = 0;
  rider.tuck *= Math.exp(-dt * 6);

  // ---- Head over heels.
  const down = input.flip && flight.time > 0.03;
  if (down && flight.way === 0 && left > 0.32) {
    flight.way = input.slideY > 0.5 ? -1 : 1;
    flight.arch = flight.way;
  }
  // The thumb can still change its mind right after the start.
  if (down && flight.way === 1 && flight.flip < 0.7 && input.slideY > 0.5) flight.way = -1;
  flight.arch *= Math.exp(-dt * 3.4);
  const turns = flight.flip * flight.way;
  let rate = 0;
  let quick = 9;
  if (down && flight.way !== 0) {
    rate = FLIP_RATE;
    quick = 11;
  } else if (flight.way !== 0) {
    // Let go: the body opens, and turns on only as far as it needs to land on the board.
    const done = Math.floor((turns + 0.4) / FULL) * FULL;
    const ahead = done + FULL - turns;
    const behind = turns - done;
    // The right moment to let go is when the snow comes into sight again.
    if (flight.flipping && ahead > SIGHT && behind > 0.45) flight.neat = false;
    const time = Math.max(0.05, left - 0.1);
    if (behind > 0.55 && ahead / OPEN_RATE < time + 0.12) rate = clamp(Math.max(ahead * 2.9, ahead / time), 0, OPEN_RATE);
    else if (behind < 1.6) rate = clamp(-behind * 5, -OPEN_RATE, OPEN_RATE);
    else rate = OPEN_RATE;
    if (Math.abs(rate) < 0.05 && Math.abs(behind) < 0.03) {
      flight.flip = done * flight.way;
      if (done === 0) flight.way = 0;
    }
  }
  flight.flipping = down && flight.way !== 0;
  flight.flipRate += (rate * flight.way - flight.flipRate) * (1 - Math.exp(-dt * quick));
  flight.flip += flight.flipRate * dt;

  // ---- Round and round.
  const twist = Math.abs(input.steer) > 0.42 && flight.time > 0.12 && (left > 0.3 || Math.abs(flight.spinRate) > 1) ? input.steer : 0;
  let spin = 0;
  if (twist !== 0) spin = Math.sign(twist) * mix(3.1, SPIN_RATE, clamp01((Math.abs(twist) - 0.42) / 0.45));
  else {
    // To the next half turn, on in the same way if it has got far enough, else back.
    const half = Math.PI;
    const way = Math.abs(flight.spinRate) > 0.4 ? Math.sign(flight.spinRate) : 0;
    const at = flight.spin / half;
    const time = Math.max(0.05, left - 0.08);
    let goal = Math.round(at) * half;
    if (way !== 0) {
      const on = (way > 0 ? Math.ceil(at - 0.2) : Math.floor(at + 0.2)) * half;
      if (Math.abs(on - flight.spin) / 4.6 < time) goal = on;
    }
    const off = goal - flight.spin;
    if (flight.twisting && Math.abs(off) > 1.25) flight.neat = false;
    spin = clamp(Math.abs(off) / time > 4.6 ? off / time : off * 5.5, -4.8, 4.8);
  }
  flight.twisting = twist !== 0;
  flight.spinRate += (spin - flight.spinRate) * (1 - Math.exp(-dt * 8.5));
  flight.spin += flight.spinRate * dt;

  // ---- A hand on the board.
  const grab = down && left > 0.22 ? grabFor(input, rider.stance) : '';
  if (grab && !flight.grab) {
    flight.grab = grab;
    flight.held = 0;
  }
  const holding = grab !== '' || (flight.grab !== '' && down && left > 0.22);
  flight.held = clamp01(flight.held + (holding ? dt / 0.16 : -dt / 0.2));
  if (flight.grab && flight.held >= 0.9 && holding) flight.grabTime += dt;
  if (!holding && flight.held === 0 && flight.grabTime < 0.08) flight.grab = '';

  // ---- The snow.
  groundAt(ground, rider.x, rider.y, next);
  flight.top = Math.max(flight.top, rider.z - next.z);
  if (rider.z > next.z || (flight.time < 0.05 && rider.vz > 0)) return;
  land(rider, flight, input, events);
}

function land(rider: Rider, flight: Flight, input: Input, events: Events): void {
  const { gx, gy, z } = next;
  const l = 1 / Math.hypot(gx, gy, 1);
  const into = (-rider.vx * gx - rider.vy * gy + rider.vz) * l;
  rider.hit = Math.max(0, -into);
  // What goes along the snow stays.
  const vx = rider.vx + gx * l * into;
  const vy = rider.vy + gy * l * into;
  const vz = rider.vz - l * into;
  rider.speed = Math.min(FASTEST, Math.hypot(vx, vy, vz));
  rider.heading = clamp(Math.atan2(vx, Math.max(vy, 0.5)), -1.5, 1.5);
  rider.z = z;
  rider.gx = gx;
  rider.gy = gy;
  const over = Math.abs(wrapAngle(flight.flip));
  const halves = Math.round(flight.spin / Math.PI);
  const askew = Math.abs(flight.spin - halves * Math.PI);
  const big = flight.time > 0.55;
  let landing: Landing = 'perfect';
  if (!flight.neat || over > 0.16 || askew > 0.2) landing = 'clean';
  if (over > 0.55 || askew > 0.62) landing = 'shaky';
  if (over > 1.02 || askew > 1.15) landing = 'crash';
  rider.landing = landing;
  rider.since = 0;
  rider.turn = 0;
  rider.lean = 0;
  rider.skid = clamp(wrapAngle(flight.spin - halves * Math.PI), -0.7, 0.7);
  rider.flight = null;
  if (Math.abs(halves) % 2 === 1) rider.backwards = !rider.backwards;
  if (landing === 'crash') {
    events.onLand(flight, landing, rider.hit);
    fall(rider, events, 'landing');
    return;
  }
  rider.mode = 'ride';
  rider.tip = wrapAngle(flight.flip);
  rider.press = input.flip ? 0.001 : 0;
  if (landing === 'shaky') {
    rider.speed *= 0.8;
    rider.wobble = 1;
  } else if (landing === 'perfect' && big) rider.speed = Math.min(FASTEST, rider.speed + 1.6);
  events.onLand(flight, landing, rider.hit);
}

function fall(rider: Rider, events: Events, why: 'landing' | 'tree'): void {
  rider.mode = 'fall';
  rider.fallTime = 0;
  rider.flight = null;
  rider.wobble = 0;
  rider.press = 0;
  rider.tuck = 0;
  events.onFall(why);
}

/** A fall takes this long, until the rider is back on the board. */
export const FALL_TIME = 1.75;

function tumble(rider: Rider, { ground }: Place, dt: number, events: Events): void {
  rider.fallTime += dt;
  const { course } = ground;
  const side = rider.x - course.way(rider.y);
  // The slide goes down the piste and comes to its middle again.
  const goal = Math.atan(course.lean(rider.y + 6)) - clamp(side / (course.wide(rider.y) + 4), -1, 1) * 0.35;
  rider.heading += (goal - rider.heading) * Math.min(1, dt * 2.5);
  rider.turn = 0;
  rider.lean = 0;
  const slowest = 5.5;
  rider.speed = Math.max(slowest, rider.speed - (rider.speed > 13 ? 12.5 : 7.5) * dt);
  groundAt(ground, rider.x, rider.y, spot);
  const fx = Math.sin(rider.heading);
  const fy = Math.cos(rider.heading);
  const up = clamp(spot.gx * fx + spot.gy * fy, -1.6, 0.6);
  const flat = rider.speed / Math.hypot(1, up);
  rider.vx = fx * flat;
  rider.vy = fy * flat;
  rider.vz = flat * up;
  rider.x += rider.vx * dt;
  rider.y += rider.vy * dt;
  groundAt(ground, rider.x, rider.y, next);
  // Over an edge the slide drops, but it does not fly.
  rider.z = Math.max(next.z, rider.z + Math.min(rider.vz, -2) * dt - 4 * dt);
  rider.gx = next.gx;
  rider.gy = next.gy;
  if (rider.fallTime >= FALL_TIME && rider.z <= next.z + 0.01) {
    rider.mode = 'ride';
    rider.wobble = 0.5;
    rider.since = 0;
    rider.skid = 0;
    rider.backwards = false;
    rider.push = 1;
    rider.speed = Math.max(rider.speed, 7);
    events.onUp();
  }
}

/** Beyond the finish the board goes across and stops. */
function brake(rider: Rider, { ground }: Place, dt: number): void {
  const { course } = ground;
  const side = rider.x - course.way(rider.y);
  const goal = clamp(-side * 0.03, -0.35, 0.35);
  rider.turn += (clamp((goal - rider.heading) * 3, -1.2, 1.2) - rider.turn) * (1 - Math.exp(-dt * 6));
  rider.heading += rider.turn * dt;
  leanIn(rider, dt);
  const across = rider.speed > 1.2 ? 1.32 * rider.stance : rider.skid;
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
  rider.z = next.z;
  rider.gx = next.gx;
  rider.gy = next.gy;
}

/** Pushed out of something round and hard, `reach` metres wide: slowly past it, or a fall. */
function bump(rider: Rider, x: number, y: number, reach: number, events: Events): void {
  const dx = x - rider.x;
  const dy = y - rider.y;
  const far = Math.max(0.05, Math.hypot(dx, dy));
  const closing = (dx * rider.vx + dy * rider.vy) / far;
  // Out to the side, and round it.
  const away = dx * rider.vy - dy * rider.vx > 0 ? -1 : 1;
  rider.x = x - (dx / far) * reach;
  rider.heading = clamp(rider.heading + away * 0.35, -1.4, 1.4);
  if (closing > 7 && closing > 0.62 * Math.hypot(rider.vx, rider.vy)) {
    rider.speed = Math.min(rider.speed, 9);
    rider.vx *= 0.3;
    rider.vy *= 0.3;
    fall(rider, events, 'tree');
  } else {
    rider.speed *= 0.86;
    rider.wobble = Math.max(rider.wobble, 0.7);
  }
}

function meetRocks(rider: Rider, { rocks, rockCount }: Place, events: Events): void {
  while (rider.rock < rockCount && rocks[rider.rock * ROCK + 1]! < rider.y - 5) rider.rock += 1;
  while (rider.rock > 0 && rocks[(rider.rock - 1) * ROCK + 1]! > rider.y - 5) rider.rock -= 1;
  for (let i = rider.rock; i < rockCount; i += 1) {
    const at = i * ROCK;
    const dy = rocks[at + 1]! - rider.y;
    if (dy > 5) return;
    const reach = rocks[at + 3]! * 0.92;
    if (Math.hypot(rocks[at]! - rider.x, dy) > reach || rider.z > rocks[at + 2]! + rocks[at + 3]! * 0.9) continue;
    bump(rider, rocks[at]!, rocks[at + 1]!, reach + 0.05, events);
    return;
  }
}

/** Trunks are hard. */
function meetTrees(rider: Rider, { trees, treeCount }: Place, events: Events): void {
  while (rider.tree < treeCount && trees[rider.tree * TREE + 1]! < rider.y - 2) rider.tree += 1;
  while (rider.tree > 0 && trees[(rider.tree - 1) * TREE + 1]! > rider.y - 2) rider.tree -= 1;
  for (let i = rider.tree; i < treeCount; i += 1) {
    const at = i * TREE;
    const dy = trees[at + 1]! - rider.y;
    if (dy > 1.4) return;
    const dx = trees[at]! - rider.x;
    const far = Math.hypot(dx, dy);
    if (far > 0.75 || rider.z > trees[at + 2]! + trees[at + 3]! * 0.8) continue;
    bump(rider, trees[at]!, trees[at + 1]!, 0.78, events);
    return;
  }
}

/** A net gives way a little, and leads the ride along it. `was` is how far beside the middle of the piste the rider was before. */
function meetNets(rider: Rider, { ground }: Place, was: number, events: Events): void {
  const { course } = ground;
  for (const { hand, from, to, off } of course.nets) {
    if (rider.y < from || rider.y > to) continue;
    const middle = course.way(rider.y);
    const limit = course.wide(rider.y) + off - 0.4;
    if (hand * (rider.x - middle) <= limit || hand * was > limit + 0.5) continue;
    if (rider.flight && rider.z > groundAt(ground, rider.x, rider.y, next).z + 1.5) continue;
    rider.x = middle + hand * limit;
    const along = Math.atan(course.lean(rider.y) + (hand * (course.wide(rider.y + 2) - course.wide(rider.y - 2))) / 4);
    const into = hand * (rider.heading - along);
    if (into <= 0) return;
    rider.heading = along - hand * Math.min(0.12, into * 0.4);
    rider.turn = 0;
    if (rider.flight) rider.vx = Math.tan(rider.heading) * rider.vy;
    if (into * rider.speed > 1.5) {
      rider.speed *= 1 - 0.3 * Math.min(1, into);
      if (rider.mode === 'ride') rider.wobble = Math.max(rider.wobble, 0.5);
      events.onNet();
    }
    return;
  }
}

/** Moves the ride on by a small step of time. */
export function stepRider(rider: Rider, place: Place, input: Input, dt: number, events: Events): void {
  rider.since += dt;
  rider.wobble = Math.max(0, rider.wobble - dt / 0.85);
  rider.push *= Math.exp(-dt * 5.5);
  rider.tip *= Math.exp(-dt * 7);
  const { course } = place.ground;
  const { long } = course.plan;
  const was = rider.x - course.way(rider.y);
  switch (rider.mode) {
    case 'gate':
      return;
    case 'air':
      fly(rider, place, input, dt, events);
      break;
    case 'fall':
      tumble(rider, place, dt, events);
      break;
    case 'stop':
      brake(rider, place, dt);
      meetNets(rider, place, was, events);
      return;
    default:
      ride(rider, place, input, dt, events);
  }
  if (rider.mode !== 'fall') {
    meetTrees(rider, place, events);
    if ((rider.mode as RideMode) !== 'fall') meetRocks(rider, place, events);
  }
  meetNets(rider, place, was, events);
  if (rider.y >= long && (rider.mode as RideMode) !== 'air') {
    rider.mode = 'stop';
    rider.press = 0;
    events.onFinish();
  }
}
