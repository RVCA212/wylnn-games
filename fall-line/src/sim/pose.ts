/**
 * The part of a ride that shows on the racer. The body is built from a pose, and a pose is made from the ride itself
 * or from a tape of it, so the ghost and the replay move like the racer.
 */
import { clamp, mix, step } from '../math/numbers';
import { lerp, normalize, reject, rotateAround, type Vec3 } from '../math/vec';
import { groundAt, type Ground, type Spot } from '../world/ground';
import { GRAVITY, type Mode } from './racer';

/** What a pose is made from. */
export interface Riding {
  mode: Mode;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  speed: number;
  heading: number;
  edge: number;
  turn: number;
  tuck: number;
  /** How far the skis are turned out of the way that they go, in radians. */
  across: number;
  crouch: number;
  wobble: number;
  /** Seconds until the snow, in the air. */
  left: number;
}

export interface Pose {
  mode: Mode;
  /** On the snow, in the middle between the skis. */
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  speed: number;
  /** Where the ride goes, where the skis point, and where the snow looks. */
  way: Vec3;
  nose: Vec3;
  up: Vec3;
  /** How far the racer leans, in radians to the right. */
  lean: number;
  /** -1 to 1: how hard the turn is, and how fast the way bends to the right, in radians a second. */
  edge: number;
  turn: number;
  tuck: number;
  crouch: number;
  /** The legs stretch for a jump: from 1 down to 0. */
  stretch: number;
  wobble: number;
  across: number;
  airTime: number;
  airLeft: number;
  /** Seconds since the start, or less than nothing while the racer waits for it. */
  since: number;
  /** How relaxed they stand, how far both arms are up, 0 to 1, and where they look to besides the way. */
  calm: number;
  cheer: number;
  lookX: number;
  lookY: number;
}

export function createPose(): Pose {
  return {
    mode: 'gate', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, speed: 0, way: { x: 0, y: 1, z: 0 }, nose: { x: 0, y: 1, z: 0 }, up: { x: 0, y: 0, z: 1 }, lean: 0, edge: 0, turn: 0, tuck: 0, crouch: 0,
    stretch: 0, wobble: 0, across: 0, airTime: 0, airLeft: 9, since: -1, calm: 0, cheer: 0, lookX: 0, lookY: 0,
  };
}

const spot: Spot = { z: 0, gx: 0, gy: 0 };
/** Nobody leans farther than this. */
const DEEPEST = 1.02;

/** Moves a pose on to this moment of a ride. `since`: seconds since the start. */
export function poseOf(pose: Pose, riding: Riding, ground: Ground, since: number, dt: number): Pose {
  const { mode, heading, speed } = riding;
  const flying = mode === 'air';
  if (flying && pose.mode !== 'air') pose.stretch = 1;
  pose.airTime = flying ? pose.airTime + dt : 0;
  pose.airLeft = flying ? riding.left : 9;
  const fresh = pose.since < 0 || Math.hypot(riding.x - pose.x, riding.y - pose.y) > 12;
  for (const key of ['mode', 'x', 'y', 'z', 'vx', 'vy', 'vz', 'speed', 'edge', 'turn', 'tuck', 'crouch', 'wobble', 'across'] as const) (pose as unknown as Record<string, unknown>)[key] = riding[key];
  pose.stretch *= Math.exp(-dt * 6);
  pose.since = since;

  // On the snow the skis lie on it. In the air they turn slowly from the lip to the place where they will come down.
  groundAt(ground, riding.x, riding.y, spot);
  const under = normalize({ x: -spot.gx, y: -spot.gy, z: 1 });
  const soon = flying ? mix(3, 13, step(0.5, 0.1, riding.left)) : 60;
  pose.up = fresh || !flying ? under : normalize(lerp(pose.up, under, 1 - Math.exp(-dt * soon)));
  const flat: Vec3 = { x: Math.sin(heading), y: Math.cos(heading), z: 0 };
  pose.way = normalize(reject(flat, pose.up));
  // The tips are a little higher than the tails in the air.
  const tips = flying ? 0.13 * step(0, 0.2, pose.airTime) * step(0.06, 0.4, riding.left) : 0;
  const side = { x: pose.way.y * pose.up.z - pose.way.z * pose.up.y, y: pose.way.z * pose.up.x - pose.way.x * pose.up.z, z: pose.way.x * pose.up.y - pose.way.y * pose.up.x };
  pose.nose = rotateAround(rotateAround(pose.way, pose.up, -riding.across), side, tips);

  // Into the turn, as far as its push asks for. Skis across the way brake: there the racer leans back against it.
  const turning = flying ? 0 : Math.atan((speed * riding.turn * 0.94) / GRAVITY);
  const braking = Math.sin(riding.across) * clamp(speed * 0.09, 0, 0.62);
  pose.lean = flying ? riding.edge * 0.18 : clamp(turning * (1 - 0.6 * Math.abs(Math.sin(riding.across))) + braking, -DEEPEST, DEEPEST);
  pose.calm = 0;
  pose.cheer = 0;
  pose.lookX = 0;
  pose.lookY = 0;
  return pose;
}

/**
 * What a racer does beyond the finish: they stand up, throw their arms into the air when there is a reason for it, and look
 * back up the mountain. `time` is in seconds since the finish.
 */
export function calmDown(pose: Pose, time: number, happy: boolean): void {
  if (pose.mode !== 'stop') return;
  const cheer = happy ? Math.max(step(0.25, 0.6, time) * step(1.5, 1.1, time), step(2.7, 3.1, time) * step(5.6, 5, time)) : 0;
  const still = step(3, 0.4, pose.speed);
  pose.cheer = cheer * (0.9 + 0.1 * Math.sin(time * 8));
  pose.calm = Math.max(step(0.1, 0.7, time) * 0.5, still);
  pose.lookX = still * 0.8 * Math.sin(time * 0.6);
  pose.lookY = -still * 1.5 * step(-0.1, 0.6, Math.sin(time * 0.45 - 0.4));
}
