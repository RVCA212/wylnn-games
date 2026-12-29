/**
 * The golf ball: how it flies, bounces, rolls and drops into the hole.
 *
 * The flight uses drag and lift that depend on how fast the ball spins for its speed. The numbers were fitted to
 * what launch monitors measure for tour players, from a driver to a pitching wedge (see `test/ball.test.ts`).
 * The bounce follows A. R. Penner, "The run of a golf ball" (2002): turf gives way under a steep, fast ball, as
 * if the ground leaned toward it. Grip between ball and turf turns backspin into a ball that checks or comes back.
 *
 * Everything is in metres, seconds and radians. x is east, y is up, z is south.
 */
import type { Land, Tree } from '../course/land';
import type { Surface } from '../course/types';
import { groundOf, type Conditions } from './turf';

export const BALL_RADIUS = 0.02135;
export const BALL_MASS = 0.04593;
export const CUP_RADIUS = 0.054;
export const GRAVITY = 9.81;
/** The ball moves in steps of this long, whatever the frame rate. */
export const STEP = 1 / 240;

const AREA = Math.PI * BALL_RADIUS * BALL_RADIUS;
const AIR = 1.225;
const AIR_PULL = (0.5 * AIR * AREA) / BALL_MASS;
/** Spin dies away at about three percent a second. */
const SPIN_LOSS = 0.03;

export type BallState = 'air' | 'roll' | 'rest' | 'holed' | 'water';

export interface Ball {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Spin as a turning speed around each axis. */
  wx: number;
  wy: number;
  wz: number;
  state: BallState;
  /** Seconds since it was struck. */
  time: number;
  /** What it rolls or rests on. */
  surface: Surface;
  /** Where it first touched the ground, once it has. */
  landed: boolean;
  carryX: number;
  carryZ: number;
  /** The highest it has been. */
  apex: number;
  /** The last place where it was over dry land. A ball in the water is dropped near here. */
  dryX: number;
  dryZ: number;
  bounces: number;
  hitTree: boolean;
  /** Keeps the luck of a shot the same every time it is played again. */
  seed: number;
  /** How fast the ground under a rolling ball rose in the last step. */
  climb: number;
  /** Where a rolling ball last looked at what it rolls on. It looks again every hand's width. */
  lookedX: number;
  lookedZ: number;
  /** It has just caught the lip of the hole and is still beside it. */
  lipped: boolean;
}

/** Things that happen to a ball, for sounds, marks and the camera. */
export interface BallListener {
  bounce?(ball: Ball, speed: number, surface: Surface): void;
  splash?(ball: Ball): void;
  tree?(ball: Ball, trunk: boolean): void;
  cup?(ball: Ball, dropped: boolean): void;
}

export function newBall(x: number, y: number, z: number, seed = 1): Ball {
  return {
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    state: 'rest',
    time: 0,
    surface: 'fairway',
    landed: false,
    carryX: x,
    carryZ: z,
    apex: y,
    dryX: x,
    dryZ: z,
    bounces: 0,
    hitTree: false,
    seed: seed >>> 0 || 1,
    climb: 0,
    lookedX: Infinity,
    lookedZ: Infinity,
    lipped: false,
  };
}

export function copyBall(from: Ball, to: Ball): Ball {
  return Object.assign(to, from);
}

/** What the club gives the ball. */
export interface Launch {
  /** Metres a second. */
  speed: number;
  /** How steeply it leaves the ground. */
  loft: number;
  /** The direction on the map: 0 is north, a quarter turn clockwise is east. */
  heading: number;
  /** Backspin, as a turning speed. */
  spin: number;
  /** How far the spin leans over: above 0 the ball curves to the right. */
  lean: number;
}

/** Sends a resting ball on its way. A launch with no loft rolls from the start, as a putt does. */
export function strike(ball: Ball, launch: Launch): void {
  const dx = Math.sin(launch.heading);
  const dz = -Math.cos(launch.heading);
  const flat = Math.cos(launch.loft) * launch.speed;
  ball.vx = dx * flat;
  ball.vy = Math.sin(launch.loft) * launch.speed;
  ball.vz = dz * flat;
  // Backspin turns around the level line across the shot. Leaning that line over makes the ball curve.
  const cos = Math.cos(launch.lean) * launch.spin;
  ball.wx = -dz * cos;
  ball.wy = -Math.sin(launch.lean) * launch.spin;
  ball.wz = dx * cos;
  ball.time = 0;
  ball.landed = false;
  ball.bounces = 0;
  ball.hitTree = false;
  ball.apex = ball.y;
  ball.climb = 0;
  ball.lookedX = Infinity;
  ball.lipped = false;
  if (launch.loft <= 0.001) {
    ball.vy = 0;
    ball.wx = ball.wy = ball.wz = 0;
    ball.state = 'roll';
    ball.landed = true;
    ball.carryX = ball.x;
    ball.carryZ = ball.z;
  } else {
    ball.state = 'air';
  }
}

/** A number from 0 to 1 that follows from the ball's seed. */
function luck(ball: Ball): number {
  ball.seed = (Math.imul(ball.seed, 1664525) + 1013904223) >>> 0;
  return ball.seed / 4294967296;
}

/** Drag and lift on a ball for its speed through the air and its spin. The answer is one shared object. */
const force = { drag: 0, lift: 0 };
export function airForces(speed: number, spin: number): typeof force {
  const ratio = Math.min((BALL_RADIUS * spin) / Math.max(speed, 0.5), 0.6);
  // A slow ball loses the help of its dimples: more drag, less lift.
  const slow = speed < 30.886 ? 1 - speed / 30.886 : 0;
  force.drag = 0.1786 + 0.4954 * ratio - 0.4971 * ratio * ratio + 0.8557 * slow;
  force.lift = ((2.6794 * ratio) / (1 + 6.5425 * ratio)) * (1 - 0.3361 * slow);
  return force;
}

/** How much of the day's wind blows at a height above the ground. The wind of the day is the one up where a full shot flies. */
export function windShare(height: number): number {
  return height >= 20 ? 1 : Math.pow((height < 0.4 ? 0.4 : height) / 20, 0.16);
}

const slope = { x: 0, z: 0 };
const pull = { x: 0, y: 0, z: 0 };

/** The change of speed of a flying ball, into `pull`. */
function inAir(ball: Ball, vx: number, vy: number, vz: number, windX: number, windZ: number): void {
  const rx = vx - windX;
  const rz = vz - windZ;
  const speed = Math.sqrt(rx * rx + vy * vy + rz * rz);
  const spin = Math.sqrt(ball.wx * ball.wx + ball.wy * ball.wy + ball.wz * ball.wz);
  const { drag, lift } = airForces(speed, spin);
  const k = AIR_PULL * speed;
  let lx = 0;
  let ly = 0;
  let lz = 0;
  if (spin > 1) {
    // Lift pushes across the spin and across the way the ball moves.
    const s = (k * lift) / spin;
    lx = (ball.wy * rz - ball.wz * vy) * s;
    ly = (ball.wz * rx - ball.wx * rz) * s;
    lz = (ball.wx * vy - ball.wy * rx) * s;
  }
  pull.x = -k * drag * rx + lx;
  pull.y = -GRAVITY - k * drag * vy + ly;
  pull.z = -k * drag * rz + lz;
}

/** The ball meets the ground at speed. */
function bounce(ball: Ball, land: Land, conditions: Conditions, pin: { x: number; z: number } | null, listener?: BallListener): void {
  const surface = land.surfaceAt(ball.x, ball.z);
  if (!ball.landed) {
    ball.landed = true;
    ball.carryX = ball.x;
    ball.carryZ = ball.z;
  }
  if (surface === 'water') {
    ball.state = 'water';
    ball.surface = surface;
    ball.vx = ball.vy = ball.vz = 0;
    listener?.splash?.(ball);
    return;
  }
  const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz);
  if (pin && speed < 14 && Math.hypot(ball.x - pin.x, ball.z - pin.z) < CUP_RADIUS - 0.012) {
    // Straight into the hole, on the fly.
    holeOut(ball, pin, land);
    listener?.cup?.(ball, true);
    return;
  }
  land.slopeAt(ball.x, ball.z, slope);
  const size = Math.sqrt(1 + slope.x * slope.x + slope.z * slope.z);
  let nx = -slope.x / size;
  let ny = 1 / size;
  let nz = -slope.z / size;
  let into = ball.vx * nx + ball.vy * ny + ball.vz * nz;
  if (into >= 0) return;
  const ground = groundOf(surface, conditions);
  // The part of the speed along the ground, and its direction.
  let tx = ball.vx - into * nx;
  let ty = ball.vy - into * ny;
  let tz = ball.vz - into * nz;
  const along = Math.sqrt(tx * tx + ty * ty + tz * tz);
  if (along > 1e-4) {
    tx /= along;
    ty /= along;
    tz /= along;
    // Turf gives way under a steep, fast ball: the ground leans toward where the ball came from.
    const steep = (Math.asin(Math.min(1, -into / speed)) * 180) / Math.PI;
    const lean = Math.min(0.62, ((15.4 * Math.PI) / 180) * (speed / 18.6) * (steep / 44.4) * ground.give);
    const cos = Math.cos(lean);
    const sin = Math.sin(lean);
    nx = nx * cos - tx * sin;
    ny = ny * cos - ty * sin;
    nz = nz * cos - tz * sin;
    into = ball.vx * nx + ball.vy * ny + ball.vz * nz;
  }
  const hit = -into;
  const keep = Math.min(0.9, (hit > 20 ? 0.12 : 0.51 - 0.0375 * hit + 0.000903 * hit * hit) * ground.bounce);
  // How fast the bottom of the ball slides over the ground: its own speed along the ground, plus its spin.
  const sx = ball.vx - into * nx - BALL_RADIUS * (ball.wy * nz - ball.wz * ny);
  const sy = ball.vy - into * ny - BALL_RADIUS * (ball.wz * nx - ball.wx * nz);
  const sz = ball.vz - into * nz - BALL_RADIUS * (ball.wx * ny - ball.wy * nx);
  const slide = Math.sqrt(sx * sx + sy * sy + sz * sz);
  const push = (1 + keep) * hit;
  ball.vx += push * nx;
  ball.vy += push * ny;
  ball.vz += push * nz;
  if (slide > 1e-5) {
    // Grip slows the slide. Enough grip stops it, and the ball leaves rolling.
    const rub = Math.min(ground.grip * push, (2 / 7) * slide) / slide;
    const jx = -sx * rub;
    const jy = -sy * rub;
    const jz = -sz * rub;
    ball.vx += jx;
    ball.vy += jy;
    ball.vz += jz;
    const turn = 2.5 / BALL_RADIUS;
    ball.wx -= (ny * jz - nz * jy) * turn;
    ball.wy -= (nz * jx - nx * jz) * turn;
    ball.wz -= (nx * jy - ny * jx) * turn;
  }
  if (along > 1e-4) {
    // A ball that spins back has to climb out of its own pitch mark first, and that costs most of the way back.
    const forward = ball.vx * tx + ball.vy * ty + ball.vz * tz;
    if (forward < 0) {
      ball.vx -= 0.55 * forward * tx;
      ball.vy -= 0.55 * forward * ty;
      ball.vz -= 0.55 * forward * tz;
    }
  }
  ball.bounces += 1;
  ball.surface = surface;
  ball.lookedX = ball.x;
  ball.lookedZ = ball.z;
  listener?.bounce?.(ball, speed, surface);
  // Too little bounce left to leave the ground: it rolls from here.
  land.slopeAt(ball.x, ball.z, slope);
  const up = (ball.vy - ball.vx * slope.x - ball.vz * slope.z) / Math.sqrt(1 + slope.x * slope.x + slope.z * slope.z);
  if (up < 0.55 || surface === 'sand') {
    ball.state = 'roll';
    ball.vy = 0;
    ball.climb = ball.vx * slope.x + ball.vz * slope.z;
    if (surface === 'sand') {
      ball.vx *= 0.45;
      ball.vz *= 0.45;
    }
  }
}

function holeOut(ball: Ball, pin: { x: number; z: number }, land: Land): void {
  ball.state = 'holed';
  ball.x = pin.x;
  ball.z = pin.z;
  ball.y = land.heightAt(pin.x, pin.z) - 0.06;
  ball.vx = ball.vy = ball.vz = 0;
  ball.wx = ball.wy = ball.wz = 0;
  ball.surface = 'green';
}

/** A rolling ball passes the hole: it drops, catches the lip, or runs over. True when it dropped. */
function atCup(ball: Ball, pin: { x: number; z: number }, land: Land, fromX: number, fromZ: number, listener?: BallListener): boolean {
  const mx = ball.x - fromX;
  const mz = ball.z - fromZ;
  const moved = Math.sqrt(mx * mx + mz * mz);
  if (moved < 1e-7) return false;
  const px = pin.x - fromX;
  const pz = pin.z - fromZ;
  const t = (px * mx + pz * mz) / (moved * moved);
  if (t < 0 || t > 1) return false;
  // How far beside the middle of the hole the ball passes: above 0 the hole is on its right.
  const beside = (mx * pz - mz * px) / moved;
  const off = Math.abs(beside) / CUP_RADIUS;
  if (off >= 1) return false;
  const speed = Math.sqrt(ball.vx * ball.vx + ball.vz * ball.vz);
  // A ball crossing the middle drops below about 1.6 metres a second. Toward the edge it has to be slower.
  const most = 1.63 * (1 - off * off);
  if (speed <= most) {
    holeOut(ball, pin, land);
    listener?.cup?.(ball, true);
    return true;
  }
  if (off > 0.35 && speed < most * 1.9 + 0.35) {
    // It catches the lip: the hole pulls it round and takes some speed.
    ball.lipped = true;
    const swing = (beside > 0 ? 1 : -1) * (0.35 + 0.75 * off) * Math.min(1, (most * 1.9 + 0.35 - speed) / (most * 0.9 + 0.35) + 0.25);
    const cos = Math.cos(swing);
    const sin = Math.sin(swing);
    const vx = (ball.vx * cos - ball.vz * sin) * 0.62;
    ball.vz = (ball.vx * sin + ball.vz * cos) * 0.62;
    ball.vx = vx;
    listener?.cup?.(ball, false);
  }
  return false;
}

function inTrees(ball: Ball, land: Land, moved: number, listener?: BallListener): void {
  const trees = land.treesNear(ball.x, ball.z);
  for (let i = 0; i < trees.length; i += 1) {
    const tree: Tree = trees[i]!;
    const dx = ball.x - tree.x;
    const dz = ball.z - tree.z;
    const height = ball.y - tree.y;
    if (height > tree.height || height < 0) continue;
    const far = Math.sqrt(dx * dx + dz * dz);
    const trunk = 0.16 + tree.height * 0.012;
    if (far < trunk + BALL_RADIUS && height < tree.height * 0.8) {
      // Off the trunk.
      const nx = far > 1e-6 ? dx / far : 1;
      const nz = far > 1e-6 ? dz / far : 0;
      const into = ball.vx * nx + ball.vz * nz;
      if (into < 0) {
        ball.vx = (ball.vx - 1.45 * into * nx) * 0.55;
        ball.vz = (ball.vz - 1.45 * into * nz) * 0.55;
        ball.vy *= 0.6;
        ball.wx *= 0.2;
        ball.wy *= 0.2;
        ball.wz *= 0.2;
        ball.x = tree.x + nx * (trunk + BALL_RADIUS);
        ball.z = tree.z + nz * (trunk + BALL_RADIUS);
        ball.hitTree = true;
        listener?.tree?.(ball, true);
      }
      continue;
    }
    if (far > tree.radius) continue;
    // The crown: a pine carries it high and narrow, a cypress low and wide.
    const middle = tree.height * (tree.kind === 1 ? 0.72 : 0.62);
    const tall = tree.height * (tree.kind === 1 ? 0.27 : 0.38);
    const q = (far * far) / (tree.radius * tree.radius) + ((height - middle) * (height - middle)) / (tall * tall);
    if (q > 1) continue;
    // Every metre through the leaves is another chance to hit a branch.
    if (luck(ball) < 1 - Math.exp(-(tree.kind === 1 ? 0.2 : 0.13) * moved)) {
      const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz);
      const left = speed * (0.15 + 0.3 * luck(ball));
      const turn = (luck(ball) - 0.5) * 1.9;
      const flat = Math.sqrt(ball.vx * ball.vx + ball.vz * ball.vz) || 1;
      const cos = Math.cos(turn);
      const sin = Math.sin(turn);
      const hx = (ball.vx * cos - ball.vz * sin) / flat;
      const hz = (ball.vx * sin + ball.vz * cos) / flat;
      const down = 0.25 + 0.5 * luck(ball);
      ball.vx = hx * left * Math.sqrt(1 - down * down);
      ball.vz = hz * left * Math.sqrt(1 - down * down);
      ball.vy = -left * down;
      ball.wx *= 0.1;
      ball.wy *= 0.1;
      ball.wz *= 0.1;
      ball.hitTree = true;
      listener?.tree?.(ball, false);
      return;
    }
  }
}

/**
 * Moves the ball on by one step. `pin` is where the hole is cut, or null to play without a hole.
 * Call it until `ball.state` is no longer 'air' or 'roll'. The game moves the ball in steps of `STEP`.
 * Longer steps are for trying a shot out quickly: the ball then lands within a hand's width of the same place.
 */
export function advance(ball: Ball, land: Land, conditions: Conditions, pin: { x: number; z: number } | null, listener?: BallListener, dt = STEP): void {
  if (ball.state === 'air') {
    const floor = land.heightAt(ball.x, ball.z);
    const share = windShare(ball.y - floor);
    const windX = conditions.windX * share;
    const windZ = conditions.windZ * share;
    // Half a step ahead first, then the whole step with what the air does there.
    inAir(ball, ball.vx, ball.vy, ball.vz, windX, windZ);
    const hx = ball.vx + pull.x * dt * 0.5;
    const hy = ball.vy + pull.y * dt * 0.5;
    const hz = ball.vz + pull.z * dt * 0.5;
    inAir(ball, hx, hy, hz, windX, windZ);
    const fromX = ball.x;
    const fromY = ball.y;
    const fromZ = ball.z;
    ball.x += hx * dt;
    ball.y += hy * dt;
    ball.z += hz * dt;
    ball.vx += pull.x * dt;
    ball.vy += pull.y * dt;
    ball.vz += pull.z * dt;
    const fade = 1 - SPIN_LOSS * dt;
    ball.wx *= fade;
    ball.wy *= fade;
    ball.wz *= fade;
    ball.time += dt;
    if (ball.y > ball.apex) ball.apex = ball.y;
    const ground = land.heightAt(ball.x, ball.z);
    if (ground >= land.waterAt(ball.x, ball.z)) {
      ball.dryX = ball.x;
      ball.dryZ = ball.z;
    }
    if (ball.y - ground < 24 && land.trees.length > 0) inTrees(ball, land, Math.sqrt(hx * hx + hy * hy + hz * hz) * dt, listener);
    const water = land.waterAt(ball.x, ball.z);
    const lowest = (ground > water ? ground : water) + BALL_RADIUS;
    if (ball.y <= lowest && (ball.vy < 0 || fromY > ball.y)) {
      // It went into the ground somewhere in this step: put it back to where it touched.
      const above = fromY - (floor > land.waterAt(fromX, fromZ) ? floor : land.waterAt(fromX, fromZ)) - BALL_RADIUS;
      const below = lowest - ball.y;
      if (above > 0 && below > 0) {
        const part = above / (above + below);
        ball.x = fromX + (ball.x - fromX) * part;
        ball.z = fromZ + (ball.z - fromZ) * part;
        const touched = land.heightAt(ball.x, ball.z);
        const sea = land.waterAt(ball.x, ball.z);
        ball.y = (touched > sea ? touched : sea) + BALL_RADIUS;
      } else {
        ball.y = lowest;
      }
      bounce(ball, land, conditions, pin, listener);
    }
    if (ball.time > 60) ball.state = 'rest';
    return;
  }
  if (ball.state !== 'roll') return;

  if (Math.abs(ball.x - ball.lookedX) > 0.15 || Math.abs(ball.z - ball.lookedZ) > 0.15) {
    ball.surface = land.surfaceAt(ball.x, ball.z);
    ball.lookedX = ball.x;
    ball.lookedZ = ball.z;
  }
  const surface = ball.surface;
  if (surface === 'water') {
    ball.state = 'water';
    ball.vx = ball.vz = 0;
    listener?.splash?.(ball);
    return;
  }
  ball.dryX = ball.x;
  ball.dryZ = ball.z;
  const ground = groundOf(surface, conditions);
  land.slopeAt(ball.x, ball.z, slope);
  const tilt = 1 + slope.x * slope.x + slope.z * slope.z;
  // A rolling ball takes five sevenths of the pull down a slope: the rest goes into turning it.
  const downX = (-(5 / 7) * GRAVITY * slope.x) / tilt;
  const downZ = (-(5 / 7) * GRAVITY * slope.z) / tilt;
  const speed = Math.sqrt(ball.vx * ball.vx + ball.vz * ball.vz);
  // Longer grass than a green's also takes more from a ball the faster it tears through it.
  const brake = ground.drag * GRAVITY * (surface === 'green' || surface === 'fringe' ? 1 : 1 + (speed * speed) / 64);
  if (speed < brake * dt * 1.5 && Math.sqrt(downX * downX + downZ * downZ) <= brake) {
    ball.vx = ball.vz = ball.vy = 0;
    ball.wx = ball.wy = ball.wz = 0;
    ball.state = 'rest';
    ball.y = land.heightAt(ball.x, ball.z) + BALL_RADIUS;
    return;
  }
  let ax = downX;
  let az = downZ;
  if (speed > 1e-6) {
    ax -= (ball.vx / speed) * brake;
    az -= (ball.vz / speed) * brake;
  } else {
    // From rest it only goes if the slope beats the grass, and then against the grass.
    const down = Math.sqrt(downX * downX + downZ * downZ);
    ax -= (downX / down) * brake;
    az -= (downZ / down) * brake;
  }
  const fromX = ball.x;
  const fromZ = ball.z;
  const wasX = ball.vx;
  const wasZ = ball.vz;
  ball.vx += ax * dt;
  ball.vz += az * dt;
  if (speed > 1e-6 && ball.vx * wasX + ball.vz * wasZ < 0 && Math.sqrt(downX * downX + downZ * downZ) <= brake) {
    // The grass alone would have turned it round: it has stopped.
    ball.vx = ball.vz = 0;
  }
  ball.x += ball.vx * dt;
  ball.z += ball.vz * dt;
  ball.time += dt;
  const height = land.heightAt(ball.x, ball.z);
  const climb = (height + BALL_RADIUS - ball.y) / dt;
  // The ground falls away faster than a ball can fall: off a lip or a cliff it flies.
  if (climb < ball.climb - GRAVITY * dt - 1.2 && speed > 1.5) {
    ball.state = 'air';
    ball.vy = ball.climb;
    ball.y += ball.vy * dt;
    return;
  }
  ball.climb = climb;
  ball.y = height + BALL_RADIUS;
  if (pin && surface === 'green') {
    if (ball.lipped) {
      // A ball that lipped out is not asked again until it has left the hole behind.
      if (Math.abs(ball.x - pin.x) > 0.16 || Math.abs(ball.z - pin.z) > 0.16) ball.lipped = false;
    } else if (atCup(ball, pin, land, fromX, fromZ, listener)) return;
  }
  if (ball.time > 90) ball.state = 'rest';
}

/** Plays a struck ball to the end at once. */
export function playOut(ball: Ball, land: Land, conditions: Conditions, pin: { x: number; z: number } | null, listener?: BallListener): Ball {
  while (ball.state === 'air' || ball.state === 'roll') advance(ball, land, conditions, pin, listener);
  return ball;
}

/** The steps for trying a shot out: four times as long in the air, twice as long on the ground. */
export const QUICK_AIR = 1 / 60;
export const QUICK_GROUND = 1 / 120;

/** Plays a struck ball to the end in long steps, for the caddie and the marks on the ground. */
export function tryOut(ball: Ball, land: Land, conditions: Conditions, pin: { x: number; z: number } | null): Ball {
  while (ball.state === 'air' || ball.state === 'roll') advance(ball, land, conditions, pin, undefined, ball.state === 'air' ? QUICK_AIR : QUICK_GROUND);
  return ball;
}
