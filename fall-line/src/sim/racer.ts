/**
 * The ride: where the racer is, and how fast, in small steps of time that are the same on every phone.
 *
 * Down the hill gravity pulls, and air, snow and turns hold back. Who goes straight sits low and has little air
 * against them. A turn costs a bit, a turn that is too hard for the edges costs a lot, and deep snow beside the
 * piste costs most. In the air nothing but the air holds back, and the legs decide what the landing costs.
 */
import { clamp, clamp01, mix, step } from '../math/numbers';
import { groundAt, wallAt, type Ground, type PlacedKicker, type Spot } from '../world/ground';
import { ROCK, TREE, type Place } from '../world/place';
import { HALF, RUN_OUT } from '../world/runs';

/** Seconds that one step takes. */
export const STEP = 1 / 120;
export const GRAVITY = 9.81;

/** What the thumbs do. */
export interface Input {
  /** From -1, all the way to the left, to 1. */
  steer: number;
  /** 0 to 1. */
  brake: number;
  /** The button has gone down since the last step. */
  tap: boolean;
}

export type Mode = 'gate' | 'ride' | 'air' | 'fall' | 'stop';

export interface Flight {
  time: number;
  /** Seconds until the snow, and where it will be. */
  left: number;
  spot: Spot & { x: number; y: number };
  /** The racer has pushed off. */
  popped: boolean;
  /** It is long enough for a ring on the snow. */
  counts: boolean;
  /** So many seconds were left when the button went down for the landing, or -1. */
  pressed: number;
}

/** How a landing was. `small` ones have no ring, and cost nothing. */
export type Quality = 'perfect' | 'good' | 'early' | 'missed' | 'small';

export interface Landing {
  quality: Quality;
  /** Metres a second that it took. Less than nothing: that it gave. */
  cost: number;
  /** How hard the snow came, in metres a second. */
  hit: number;
  /** Seconds in the air. */
  air: number;
}

export interface Racer {
  mode: Mode;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  speed: number;
  /** Where the ride goes, in radians to the right of straight down the valley. */
  heading: number;
  /** How far the skis are on their edges: -1 to the left, 1 to the right. */
  edge: number;
  edgeSpeed: number;
  /** How fast the way bends to the right, in radians a second. */
  turn: number;
  /** How far the skis stand across the way, 0 to 1. */
  skid: number;
  /** How low the racer sits, 0 to 1. */
  tuck: number;
  /** The legs are bent for a jump, 0 to 1. */
  crouch: number;
  brake: number;
  /** After a bad landing: from 1 down to 0. */
  wobble: number;
  /** Seconds in which another touch belongs to the last one. */
  touch: number;
  /** How the snow leans here. */
  gx: number;
  gy: number;
  /** How deep the loose snow is, 0 to 1. */
  deep: number;
  /** Seconds since the last take-off, landing or fall. */
  since: number;
  /** Seconds that the push from the start goes on. */
  kick: number;
  /** The button is down for a jump: seconds before the lip at which it went down, or -1. */
  ready: number;
  flight: Flight | null;
  /** A landing without the button waits a moment for it. */
  late: { time: number; landing: Landing } | null;
  /** Speed that a landing still takes or gives, in metres a second. */
  owed: number;
  fallTime: number;
  /** The side to which the skis turn for a stop. */
  side: 1 | -1;
  /** Where to look for the next tree and rock in their lists. */
  tree: number;
  rock: number;
}

export interface Events {
  onGo(): void;
  onPop(power: number): void;
  onLand(landing: Landing): void;
  onFall(why: 'tree' | 'rock' | 'landing'): void;
  /** Past something hard, but not without a touch. `lost`: metres a second. */
  onGraze(why: 'tree' | 'rock', lost: number): void;
  /** A trunk has gone by within an arm's length. */
  onClose(): void;
  onUp(): void;
  /** Against something that gives way: a net, or the side of a ramp. */
  onNet(): void;
  /** `ago`: so many seconds before the end of this step. */
  onFinish(ago: number): void;
}

/** The start wand is this far down from where the racer stands. */
export const START_AT = -1.1;

export function createRacer(ground: Ground): Racer {
  const spot = groundAt(ground, 0, START_AT, { z: 0, gx: 0, gy: 0 });
  return {
    mode: 'gate', x: 0, y: START_AT, z: spot.z, vx: 0, vy: 0, vz: 0, speed: 0, heading: 0, edge: 0, edgeSpeed: 0, turn: 0, skid: 0, tuck: 0, crouch: 0, brake: 0, wobble: 0, touch: 0,
    gx: spot.gx, gy: spot.gy, deep: 0, since: 9, kick: 0, ready: -1, flight: null, late: null, owed: 0, fallTime: 0, side: 1, tree: 0, rock: 0,
  };
}

/** Pushes out of the start. */
export function go(racer: Racer, events: Events): void {
  if (racer.mode !== 'gate') return;
  racer.mode = 'ride';
  racer.kick = KICK_TIME;
  racer.since = 0;
  events.onGo();
}

// ---- The numbers of the ride, in metres and seconds.
const KICK_TIME = 0.27;
const KICK = 33;
/** Air: against one who sits low, who stands, and who flies. */
const AIR_LOW = 0.00232;
const AIR_TALL = 0.0041;
const AIR_FLIGHT = 0.00235;
/** Snow under the skis, and deep snow. */
const GLIDE = 0.026;
const DEEP = 0.42;
/** Up to this much of the thumb the edges hold. Beyond it the skis slide as well: the turn is tighter, and it costs. */
export const HOLDS = 0.72;
/** What the edges hold, in metres a second for each second, and what the slide adds. */
const GRIP = 14.5;
const SLIDE = 8.5;
/** No turn is faster than at this speed. */
const SLOWEST = 9.5;
const CARVE_COST = 0.075;
const SKID_COST = 7.5;
const BRAKE = 9.5;
/** One who hardly moves pushes with the poles, up to this speed. */
const STROLL = 5;
const PUSH = 6;
/** Legs can follow the snow down as fast as this. Where it falls away faster, one flies, and at an edge like that of a cliff at once: in metres a second. */
const FOLLOWS = 17;
const EDGE = 3;
/** Metres a second away from the snow: a push at the best moment, at the earliest one, and what the knees take away without one. */
const POP = 2.4;
const POP_EARLY = 1.3;
/** The same without a jump: a hop. */
const HOP = 2.4;
const SWALLOW = 1.1;
/** So many seconds before the lip the button counts for the jump, and so many after it. */
export const EARLIEST = 0.7;
const AFTER_LIP = 0.12;
const AIR_STEER = 4.2;
/** A flight that is longer than this has a ring. */
export const RING_FROM = 0.62;
/** The button counts for the landing so many seconds before the snow, and a moment after it. */
export const GOOD = 0.25;
export const PERFECT = 0.11;
const LATE = 0.09;
/** The most that a landing gives or takes, in metres a second: 18 miles an hour. */
export const MOST = 8.05;
/** What a perfect landing gives after a flight that is long enough to be a jump, for each second in the air. A good one gives only this share of it. */
const GIFT = 3.1;
const GOOD_SHARE = 0.35;
const GIFT_FROM = 0.75;
/** What stiff legs lose, for each metre a second with which the snow comes. */
const STIFF = 0.55;
/** Harder than this nobody stands. */
const TOO_HARD = 17.5;
const TOO_HARD_MISSED = 15;
/** The button too early costs so much more than no button at all, in metres a second. */
const EARLY = 3.5;
/** A fall takes this long, until the racer is on the skis again. */
export const FALL_TIME = 1.7;
/** The share of the speed that is gone after a touch with a tree or a rock. */
const GRAZE = 0.28;
/** After so many seconds without a touch the next one is a new one. */
const TOUCH = 0.25;
/** A trunk is close when it goes by within so many metres, and faster than this. */
const CLOSE = 2.2;
const CLOSE_FROM = 15;

const spot: Spot = { z: 0, gx: 0, gy: 0 };
const next: Spot = { z: 0, gx: 0, gy: 0 };

/** How far the skis are turned out of the way that they go, in radians to the right. */
export const acrossOf = ({ mode, skid, brake, side }: Racer): number => side * skid * (mode === 'stop' ? 1.35 : 0.5 + 0.65 * brake);

/** The lip that the racer is heading for, and the seconds until it: only close to it, and only on its line. */
export function lipAhead(racer: Racer, kickers: readonly PlacedKicker[], within: number): { kicker: PlacedKicker; time: number } | null {
  const v = Math.max(6, racer.speed);
  let best: { kicker: PlacedKicker; time: number } | null = null;
  for (const kicker of kickers) {
    const along = (kicker.x - racer.x) * kicker.dx + (kicker.y - racer.y) * kicker.dy;
    if (along < -0.2 || along > v * within) continue;
    // Where the ride crosses the lip.
    const x = racer.x + Math.tan(racer.heading) * (kicker.y - racer.y);
    const off = Math.abs((x - kicker.x) * kicker.dy);
    const now = Math.abs((racer.x - kicker.x) * kicker.dy - (racer.y - kicker.y) * kicker.dx);
    if (Math.min(off, now) > kicker.half + 0.5) continue;
    const time = Math.max(0, along) / v;
    if (!best || time < best.time) best = { kicker, time };
  }
  return best;
}

/** Follows the flight down to the snow. */
function foresee(racer: Racer, ground: Ground, flight: Flight): void {
  let { x, y, z, vx, vy, vz } = racer;
  const dt = 1 / 30;
  let left = 0;
  let over = 9;
  for (let k = 0; k < 150; k += 1) {
    const slow = 1 - AIR_FLIGHT * Math.sqrt(vx * vx + vy * vy + vz * vz) * dt;
    vx *= slow;
    vy *= slow;
    vz = vz * slow - GRAVITY * dt;
    const [nx, ny, nz] = [x + vx * dt, y + vy * dt, z + vz * dt];
    groundAt(ground, nx, ny, next);
    const above = nz - next.z;
    if (above <= 0) {
      const share = over > 0 ? over / (over - above) : 1;
      left += dt * share;
      x += (nx - x) * share;
      y += (ny - y) * share;
      break;
    }
    over = above;
    left += dt;
    [x, y, z] = [nx, ny, nz];
  }
  groundAt(ground, x, y, next);
  flight.left = left;
  Object.assign(flight.spot, { x, y, z: next.z, gx: next.gx, gy: next.gy });
}

function leave(racer: Racer, ground: Ground, lift: number, popped: boolean, events: Events): void {
  racer.vz += lift;
  racer.mode = 'air';
  racer.since = 0;
  racer.ready = -1;
  racer.crouch = 0;
  racer.late = null;
  racer.flight = { time: 0, left: 1, spot: { x: 0, y: 0, z: 0, gx: 0, gy: 0 }, popped, counts: false, pressed: -1 };
  foresee(racer, ground, racer.flight);
  racer.flight.counts = racer.flight.left > RING_FROM;
  if (popped) events.onPop(lift / POP);
}

/** The better the moment, the higher. `early`: seconds before the lip. */
const popOf = (early: number): number => mix(POP, POP_EARLY, step(0.12, EARLIEST, early));

function ride(racer: Racer, { ground }: Place, input: Input, dt: number, events: Events): void {
  const { course } = ground;
  groundAt(ground, racer.x, racer.y, spot);
  racer.deep = step(0.3, 4.5, course.out(racer.x, racer.y));

  // ---- The button: at once, or at the lip when one is near.
  if (input.tap && !racer.late) {
    const lip = lipAhead(racer, ground.kickers, EARLIEST);
    if (lip) racer.ready = lip.time;
    else if (racer.kick <= 0 && racer.speed > 3) {
      leave(racer, ground, HOP, true, events);
      return;
    }
  }
  if (racer.ready >= 0 && !lipAhead(racer, ground.kickers, EARLIEST + 0.1)) racer.ready = -1;
  racer.crouch += ((racer.ready >= 0 ? 1 : 0) - racer.crouch) * (1 - Math.exp(-dt * 12));

  // ---- A landing without the button: a moment is left for it.
  if (racer.late) {
    racer.late.time -= dt;
    if (input.tap) settle(racer, { ...racer.late.landing, quality: 'good', cost: 0 }, events);
    else if (racer.late.time <= 0) settle(racer, racer.late.landing, events);
  }

  // ---- The edges follow the thumb.
  const steer = clamp(input.steer, -1, 1) * (1 - 0.35 * racer.wobble);
  const rate = 15;
  racer.edgeSpeed += ((steer - racer.edge) * rate * rate - 2 * rate * racer.edgeSpeed) * dt;
  racer.edge = clamp(racer.edge + racer.edgeSpeed * dt, -1, 1);
  racer.brake += (input.brake - racer.brake) * (1 - Math.exp(-dt * 9));
  const v = racer.speed;
  const hard = Math.abs(racer.edge);
  const held = Math.min(hard / HOLDS, 1);
  const over = clamp01((hard - HOLDS) / (1 - HOLDS));
  const bite = (GRIP * held + SLIDE * over) * (1 - 0.3 * racer.deep) * (1 - 0.35 * racer.brake);
  const fx = Math.sin(racer.heading);
  const fy = Math.cos(racer.heading);
  // Without an edge the tips look for the steepest way down.
  const across = spot.gx * fy - spot.gy * fx;
  const slow = clamp01(1 - v / STROLL);
  const seek = ((-GRAVITY * across) / (v + 5)) * 0.62 * (1 - 0.75 * held) * (1 + 2 * slow);
  racer.turn = (Math.sign(racer.edge) * bite) / Math.max(v, SLOWEST) + seek;
  racer.heading = clamp(racer.heading + racer.turn * dt, -1.35, 1.35);
  if (hard > 0.3) racer.side = racer.edge > 0 ? 1 : -1;
  racer.skid += (Math.max(over * 0.62, racer.brake) - racer.skid) * (1 - Math.exp(-dt * 9));
  const low = v > 10 && (racer.since > 0.3 || racer.tuck > 0.5) && racer.wobble < 0.35 && racer.brake < 0.1 ? 1 - step(0.14, 0.62, hard) : 0;
  racer.tuck += (low - racer.tuck) * (1 - Math.exp(-dt * (low > racer.tuck ? 4.2 : 8)));

  // ---- What pulls, and what holds back.
  const up = spot.gx * fx + spot.gy * fy;
  const flat = 1 / Math.hypot(1, up);
  const weight = GRAVITY / Math.hypot(spot.gx, spot.gy, 1);
  let push = -GRAVITY * up * flat;
  push -= (GLIDE + DEEP * racer.deep * clamp01(v / 12)) * weight;
  push -= mix(AIR_TALL, AIR_LOW, racer.tuck) * course.windOf(course.lane(racer.x, racer.y), racer.y) * v * v;
  push -= CARVE_COST * GRIP * held * held * Math.min(1, v / 16);
  push -= (SKID_COST * over + BRAKE * racer.brake) * Math.min(1, v / 7);
  push += PUSH * slow * (1 - racer.brake);
  if (racer.kick > 0) {
    racer.kick -= dt;
    push += KICK;
  }
  if (racer.owed !== 0) {
    const part = racer.owed * (1 - Math.exp(-dt * 9));
    racer.owed = Math.abs(racer.owed) < 0.02 ? 0 : racer.owed - part;
    racer.speed -= part;
  }
  racer.speed = Math.max(0.6, racer.speed + push * dt);

  // ---- On along the snow, or off it.
  const fast = racer.speed * flat;
  racer.vx = fx * fast;
  racer.vy = fy * fast;
  racer.x += racer.vx * dt;
  racer.y += racer.vy * dt;
  groundAt(ground, racer.x, racer.y, next);
  const sinks = (next.z - racer.z) / dt;
  const drops = racer.vz - sinks;
  if (racer.speed > 7 && (drops > EDGE || (racer.since > 0.05 && drops / dt > FOLLOWS))) {
    const lip = ground.kickers.some((kicker) => Math.abs(kicker.y - racer.y) < 2.5 && Math.abs(kicker.x - racer.x) < kicker.half + 2);
    const popped = racer.ready >= 0;
    racer.z += racer.vz * dt;
    leave(racer, ground, popped ? popOf(racer.ready) : lip ? -SWALLOW : 0, popped, events);
    return;
  }
  // A step in the snow lifts the skis, but it does not throw them.
  const lean = racer.vx * next.gx + racer.vy * next.gy;
  racer.vz = clamp(sinks > lean + EDGE ? lean : sinks, -60, 30);
  racer.z = next.z;
  racer.gx = next.gx;
  racer.gy = next.gy;
}

function fly(racer: Racer, { ground }: Place, input: Input, dt: number, events: Events): void {
  const flight = racer.flight!;
  flight.time += dt;
  if (input.tap) {
    if (!flight.popped && flight.time < AFTER_LIP) {
      flight.popped = true;
      racer.vz += POP + SWALLOW;
      flight.left = 0;
      events.onPop(1);
      foresee(racer, ground, flight);
      flight.counts = flight.time + flight.left > RING_FROM;
    } else if (flight.counts && flight.pressed < 0 && flight.time > 0.14) flight.pressed = flight.left;
  }
  const steer = clamp(input.steer, -1, 1);
  racer.edgeSpeed += ((steer * 0.5 - racer.edge) * 81 - 18 * racer.edgeSpeed) * dt;
  racer.edge = clamp(racer.edge + racer.edgeSpeed * dt, -1, 1);
  racer.brake *= Math.exp(-dt * 6);
  racer.skid *= Math.exp(-dt * 6);
  racer.tuck += (0 - racer.tuck) * (1 - Math.exp(-dt * 5));
  const v = Math.hypot(racer.vx, racer.vy, racer.vz);
  const slow = 1 - AIR_FLIGHT * v * dt;
  const level = Math.hypot(racer.vx, racer.vy) || 1;
  const [fx, fy] = [racer.vx / level, racer.vy / level];
  racer.vx = racer.vx * slow + fy * steer * AIR_STEER * dt;
  racer.vy = racer.vy * slow - fx * steer * AIR_STEER * dt;
  racer.vz = racer.vz * slow - GRAVITY * dt;
  racer.x += racer.vx * dt;
  racer.y += racer.vy * dt;
  racer.z += racer.vz * dt;
  racer.speed = Math.hypot(racer.vx, racer.vy, racer.vz);
  racer.heading = Math.atan2(racer.vx, racer.vy);
  racer.turn = 0;
  // Looking ahead takes time, so it is not done in every step.
  if (Math.round(flight.time / STEP) % 6 === 0) foresee(racer, ground, flight);
  else flight.left = Math.max(0, flight.left - dt);
  groundAt(ground, racer.x, racer.y, next);
  if (racer.z > next.z) return;
  racer.z = next.z;
  land(racer, flight, events);
}

function land(racer: Racer, flight: Flight, events: Events): void {
  const size = Math.hypot(next.gx, next.gy, 1);
  const hit = Math.max(0, (racer.vx * next.gx + racer.vy * next.gy - racer.vz) / size);
  racer.mode = 'ride';
  racer.flight = null;
  racer.since = 0;
  racer.gx = next.gx;
  racer.gy = next.gy;
  const { pressed, counts } = flight;
  const quality: Quality = !counts ? 'small' : pressed < 0 ? 'missed' : pressed <= PERFECT ? 'perfect' : pressed <= GOOD ? 'good' : 'early';
  const gift = flight.time > GIFT_FROM ? Math.min(MOST, GIFT * flight.time) : 0;
  const missed = quality === 'missed' || quality === 'early';
  const cost = missed ? clamp(STIFF * hit + (quality === 'early' ? EARLY : 0), 0.5, MOST) : quality === 'perfect' ? -gift : quality === 'good' ? -gift * GOOD_SHARE : 0;
  const landing: Landing = { quality, cost, hit, air: flight.time };
  racer.vz = racer.vx * next.gx + racer.vy * next.gy;
  if (hit > TOO_HARD || (cost > 0 && hit > TOO_HARD_MISSED)) {
    fall(racer, events, 'landing');
    return;
  }
  // Legs that give way at the right moment turn the landing into speed, and the racer is low again at once.
  if (cost <= 0 && counts) racer.tuck = 0.75;
  if (quality === 'missed') racer.late = { time: LATE, landing };
  else settle(racer, landing, events);
}

/** What the landing was worth. */
function settle(racer: Racer, landing: Landing, events: Events): void {
  racer.late = null;
  racer.owed += landing.cost;
  if (landing.cost > 0) racer.wobble = Math.min(1, 0.45 + landing.cost * 0.22);
  events.onLand(landing);
}

function fall(racer: Racer, events: Events, why: 'tree' | 'rock' | 'landing'): void {
  Object.assign(racer, { mode: 'fall', fallTime: 0, flight: null, late: null, owed: 0, wobble: 0, tuck: 0, crouch: 0, ready: -1, kick: 0, edge: 0, edgeSpeed: 0, turn: 0, skid: 0, brake: 0 });
  events.onFall(why);
}

/** The slide after a fall goes down the way, and comes back to its middle. */
function tumble(racer: Racer, { ground }: Place, dt: number, events: Events): void {
  racer.fallTime += dt;
  const { course } = ground;
  const lane = nearestWay(racer, ground);
  const side = racer.x - course.safe(lane, racer.x, racer.y);
  const goal = Math.atan(course.bend(lane, racer.y + 6)) - clamp(side / 14, -1, 1) * 0.75;
  racer.heading += (goal - racer.heading) * Math.min(1, dt * 3);
  racer.speed = Math.max(6, racer.speed - (racer.speed > 14 ? 15 : 8) * dt);
  groundAt(ground, racer.x, racer.y, spot);
  const [fx, fy] = [Math.sin(racer.heading), Math.cos(racer.heading)];
  const up = clamp(spot.gx * fx + spot.gy * fy, -1.6, 0.6);
  const flat = racer.speed / Math.hypot(1, up);
  racer.vx = fx * flat;
  racer.vy = fy * flat;
  racer.vz = flat * up;
  racer.x += racer.vx * dt;
  racer.y += racer.vy * dt;
  groundAt(ground, racer.x, racer.y, next);
  // Over an edge the slide drops, but it does not fly.
  racer.z = Math.max(next.z, racer.z + (Math.min(racer.vz, -2) - 4) * dt);
  racer.gx = next.gx;
  racer.gy = next.gy;
  // Nobody stands up inside of a tree.
  const free = lane < 0 && course.threads(racer.y).length ? Math.abs(side) < 1.4 : Math.abs(side) < 13 || course.out(racer.x, racer.y) < 1;
  if ((racer.fallTime >= FALL_TIME && free && racer.z <= next.z + 0.01) || racer.fallTime > FALL_TIME * 2) {
    racer.mode = 'ride';
    racer.wobble = 0.3;
    racer.since = 0;
    racer.kick = KICK_TIME * 0.4;
    events.onUp();
  }
}

/** The piste (-1) or the cut whose edge is the nearest. */
function nearestWay(racer: Racer, { course }: Ground): number {
  let best = -1;
  let near = Math.abs(racer.x - course.way(racer.y)) - course.wide(racer.y);
  course.lanes.forEach((lane, i) => {
    if (racer.y < lane.from || racer.y > lane.to - 12) return;
    const off = Math.abs(racer.x - lane.way(racer.y)) - lane.wide(racer.y);
    if (off < near) [best, near] = [i, off];
  });
  return best;
}

/** Beyond the finish the skis go across and stop. */
function stop(racer: Racer, { ground }: Place, dt: number): void {
  const { course } = ground;
  const side = racer.x - course.way(racer.y);
  const goal = clamp(-side * 0.02, -0.3, 0.3);
  racer.turn = clamp((goal - racer.heading) * 2.5, -1, 1);
  racer.heading += racer.turn * dt;
  racer.edge += (0 - racer.edge) * (1 - Math.exp(-dt * 6));
  racer.tuck *= Math.exp(-dt * 4);
  racer.wobble *= Math.exp(-dt * 4);
  // First they stand up and look round, then they throw the skis across.
  const gone = racer.y - course.plan.long;
  const across = racer.speed > 1 && gone > 14 ? 1 : gone > 14 ? racer.skid : 0;
  racer.skid += (across - racer.skid) * (1 - Math.exp(-dt * 5));
  const room = Math.max(3, RUN_OUT - 12 - gone);
  const needed = (racer.speed * racer.speed) / (2 * room);
  racer.speed = Math.max(0, racer.speed - (2.5 + Math.max(needed, 7) * racer.skid) * dt);
  groundAt(ground, racer.x, racer.y, spot);
  const [fx, fy] = [Math.sin(racer.heading), Math.cos(racer.heading)];
  const up = spot.gx * fx + spot.gy * fy;
  const flat = racer.speed / Math.hypot(1, up);
  racer.vx = fx * flat;
  racer.vy = fy * flat;
  racer.vz = flat * up;
  racer.x += racer.vx * dt;
  racer.y += racer.vy * dt;
  groundAt(ground, racer.x, racer.y, next);
  Object.assign(racer, { z: next.z, gx: next.gx, gy: next.gy });
}

/** Against something round and hard, `reach` metres wide: past it with a scratch, or a fall. */
function bump(racer: Racer, x: number, y: number, reach: number, events: Events, why: 'tree' | 'rock'): void {
  const [dx, dy] = [x - racer.x, y - racer.y];
  const far = Math.max(0.05, Math.hypot(dx, dy));
  const closing = (dx * racer.vx + dy * racer.vy) / far;
  const away = dx * racer.vy - dy * racer.vx > 0 ? -1 : 1;
  racer.x = x - (dx / far) * reach;
  if (closing > 6 && closing > 0.6 * Math.hypot(racer.vx, racer.vy)) {
    racer.speed = Math.min(racer.speed, 9);
    racer.vx *= 0.3;
    racer.vy *= 0.3;
    racer.heading = clamp(racer.heading + away * 0.35, -1.3, 1.3);
    fall(racer, events, why);
  } else {
    racer.heading = clamp(racer.heading + away * 0.12, -1.3, 1.3);
    // One long touch costs once, and who hardly moves is only pushed aside: nobody gets stuck between rocks.
    if (racer.touch <= 0 && racer.speed > STROLL) {
      const lost = racer.speed * GRAZE;
      racer.speed -= lost;
      racer.wobble = Math.max(racer.wobble, 0.7);
      events.onGraze(why, lost);
    }
    racer.touch = TOUCH;
  }
}

/** `was`: how far down the racer was before this step. */
function meetTrees(racer: Racer, { trees, treeCount }: Place, was: number, events: Events): void {
  while (racer.tree < treeCount && trees[racer.tree * TREE + 1]! < racer.y - 2) racer.tree += 1;
  while (racer.tree > 0 && trees[(racer.tree - 1) * TREE + 1]! > racer.y - 2) racer.tree -= 1;
  for (let i = racer.tree; i < treeCount; i += 1) {
    const at = i * TREE;
    const dy = trees[at + 1]! - racer.y;
    if (dy > 1.4) return;
    if (racer.z > trees[at + 2]! + trees[at + 3]! * 0.8) continue;
    const off = Math.abs(trees[at]! - racer.x);
    if (Math.hypot(off, dy) > 0.75) {
      if (off < CLOSE && dy <= 0 && trees[at + 1]! > was && racer.speed > CLOSE_FROM) events.onClose();
      continue;
    }
    bump(racer, trees[at]!, trees[at + 1]!, 0.78, events, 'tree');
    return;
  }
}

function meetRocks(racer: Racer, { rocks, rockCount }: Place, events: Events): void {
  while (racer.rock < rockCount && rocks[racer.rock * ROCK + 1]! < racer.y - 5) racer.rock += 1;
  while (racer.rock > 0 && rocks[(racer.rock - 1) * ROCK + 1]! > racer.y - 5) racer.rock -= 1;
  for (let i = racer.rock; i < rockCount; i += 1) {
    const at = i * ROCK;
    const dy = rocks[at + 1]! - racer.y;
    if (dy > 5) return;
    const reach = rocks[at + 3]! * 0.92;
    if (Math.hypot(rocks[at]! - racer.x, dy) > reach || racer.z > rocks[at + 2]! + rocks[at + 3]! * 0.9) continue;
    bump(racer, rocks[at]!, rocks[at + 1]!, reach + 0.05, events, 'rock');
    return;
  }
}

/** The side of a ramp is a wall where it is higher than this, in metres. Farther up the hill one gets over it. */
const WALL = 0.7;

/** Who comes to the wall of a ramp slides along it. On top of the ramp there is none. */
function meetRamps(racer: Racer, { ground }: Place, events: Events): void {
  const wall = wallAt(ground.kickers, racer.x, racer.y);
  if (!wall || wall.high < WALL || racer.z > groundAt(ground, racer.x, racer.y, spot, false).z + wall.high / 2) return;
  const { kicker: { dx, dy }, hand, over } = wall;
  racer.x += hand * over * dy;
  racer.y -= hand * over * dx;
  const along = Math.atan2(dx, dy);
  const into = hand * (along - racer.heading);
  if (into > 0) {
    racer.heading = along + hand * 0.03;
    if (racer.flight) racer.vx = Math.tan(racer.heading) * racer.vy;
    if (into * racer.speed > 1.5) {
      racer.speed *= 1 - 0.3 * Math.min(1, into);
      events.onNet();
    }
  }
  if (racer.mode === 'ride') racer.z = groundAt(ground, racer.x, racer.y, spot).z;
}

/** Whoever comes down through the woods is led in to the nets: to the side by this much for each metre. */
const LED_IN = 0.5;

/** A net gives way a little, and leads the ride along it. */
function meetNets(racer: Racer, { ground }: Place, events: Events): void {
  const { course } = ground;
  for (const { hand, from, to, off } of course.nets) {
    const before = Math.max(0, from - racer.y);
    if (racer.y > to) continue;
    const limit = course.wide(racer.y) + off - 0.4 + before * LED_IN;
    const over = hand * (racer.x - course.way(racer.y)) - limit;
    if (over <= 0) continue;
    racer.x -= hand * Math.min(over, 0.4);
    const along = Math.atan(course.lean(racer.y) + hand * ((course.wide(racer.y + 2) - course.wide(racer.y - 2)) / 4 - (before > 0 ? LED_IN : 0)));
    const into = hand * (racer.heading - along);
    if (into <= 0) return;
    racer.heading = along - hand * Math.min(0.12, into * 0.4);
    if (racer.flight) racer.vx = Math.tan(racer.heading) * racer.vy;
    if (before === 0 && into * racer.speed > 1.5) {
      racer.speed *= 1 - 0.3 * Math.min(1, into);
      if (racer.mode === 'ride') racer.wobble = Math.max(racer.wobble, 0.5);
      events.onNet();
    }
    return;
  }
}

/** Moves the ride on by one step. */
export function stepRacer(racer: Racer, place: Place, input: Input, dt: number, events: Events): void {
  if (racer.mode === 'gate') return;
  racer.since += dt;
  racer.wobble = Math.max(0, racer.wobble - dt / 0.8);
  racer.touch -= dt;
  const { long } = place.ground.course.plan;
  const was = racer.y;
  const { mode } = racer;
  if (mode === 'air') fly(racer, place, input, dt, events);
  else if (mode === 'fall') tumble(racer, place, dt, events);
  else if (mode === 'stop') stop(racer, place, dt);
  else ride(racer, place, input, dt, events);
  // At the edge of the world the ride turns back.
  const edge = HALF - 14;
  if (Math.abs(racer.x) > edge) {
    racer.x = Math.sign(racer.x) * edge;
    racer.heading = -Math.sign(racer.x) * 0.2;
    if (racer.flight) racer.vx = Math.tan(racer.heading) * racer.vy;
  }
  if (racer.mode === 'ride' || racer.mode === 'air') {
    meetRamps(racer, place, events);
    meetTrees(racer, place, was, events);
    if ((racer.mode as Mode) !== 'fall') meetRocks(racer, place, events);
  }
  meetNets(racer, place, events);
  if (was < long && racer.y >= long) events.onFinish(((racer.y - long) / Math.max(1e-6, racer.y - was)) * dt);
  if (racer.y >= long && (racer.mode === 'ride' || racer.mode === 'fall')) {
    if (racer.mode === 'fall') return;
    racer.mode = 'stop';
    racer.skid = 0;
    racer.ready = -1;
    racer.late = null;
  }
}
