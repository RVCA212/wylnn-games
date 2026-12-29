/** The part of the rider's state that shows on the screen. The picture is drawn from a pose. */
import { addScaled, cross, lerp, normalize, reject, rotateAround, scale, type Vec3 } from '../math/vec';
import { clamp, mix, step } from '../math/numbers';
import type { Rider } from './rider';

export type Mode = 'ride' | 'air' | 'fall';

export interface Pose {
  mode: Mode;
  /** 1: the left foot in front. -1: the right one. */
  stance: number;
  /** The middle of the board, on its underside. */
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  speed: number;
  /** Which way the board points and where its top looks. */
  nose: Vec3;
  up: Vec3;
  /** How far the board is on its edge, and how far the rider leans, both to the right, in radians. */
  edge: number;
  lean: number;
  /** How fast the way bends to the right, in radians a second. */
  turn: number;
  /** True while the tail goes first. */
  backwards: boolean;
  /** How far down the rider is to go faster, 0 to 1, and how much they stretch for a jump. */
  tuck: number;
  push: number;
  /** After a bad landing: from 1 down to 0. */
  wobble: number;
  /** How far the body leans back over the tail, in radians. */
  tip: number;
  flipRate: number;
  spinRate: number;
  /** The body is thrown back for a backflip (1) or forward for a front flip (-1), at its start. */
  arch: number;
  airTime: number;
  airLeft: number;
  grab: string;
  /** How far the hand has got to the board, 0 to 1. */
  held: number;
  /** The eyes go a little to where the thumb steers, and after the finish back up the mountain. */
  lookX: number;
  lookY: number;
  /** How far the arms hang down, as they do when nothing is to be balanced, 0 to 1. */
  calm: number;
  /** How far both arms are up, 0 to 1. */
  cheer: number;
}

export function createPose(): Pose {
  return {
    mode: 'ride',
    stance: 1,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    speed: 0,
    nose: { x: 0, y: 1, z: 0 },
    up: { x: 0, y: 0, z: 1 },
    edge: 0,
    lean: 0,
    turn: 0,
    backwards: false,
    tuck: 0,
    push: 0,
    wobble: 0,
    tip: 0,
    flipRate: 0,
    spinRate: 0,
    arch: 0,
    airTime: 0,
    airLeft: 9,
    grab: '',
    held: 0,
    lookX: 0,
    lookY: 0,
    calm: 0,
    cheer: 0,
  };
}

/** The middle of the rider is this far over the board: a flip turns round it. */
const MIDDLE = 0.74;
const TOP: Vec3 = { x: 0, y: 0, z: 1 };

/** The way that the snow looked when the rider left it, so that the board can turn from there to the way that it looks where they come down. */
export interface Leaving {
  up: Vec3;
}

/** Copies what shows of the ride into a pose. `landing` is how the snow leans where the flight will end. */
export function poseOf(rider: Rider, leaving: Leaving, landing: { gx: number; gy: number }, out: Pose): Pose {
  const { flight } = rider;
  out.mode = flight ? 'air' : rider.mode === 'fall' ? 'fall' : 'ride';
  out.stance = rider.stance;
  out.x = rider.x;
  out.y = rider.y;
  out.z = rider.z;
  out.vx = rider.vx;
  out.vy = rider.vy;
  out.vz = rider.vz;
  out.speed = rider.speed;
  out.wobble = rider.wobble;
  out.tuck = rider.tuck;
  out.push = rider.push;
  // The nose looks the other way when the tail goes first, and with it right and left change sides.
  const back = rider.backwards ? -1 : 1;
  out.backwards = rider.backwards;
  out.turn = rider.turn * back;
  out.tip = rider.tip * back;
  if (!flight) {
    const up = normalize({ x: -rider.gx, y: -rider.gy, z: 1 });
    leaving.up = up;
    const way = normalize(reject({ x: Math.sin(rider.heading), y: Math.cos(rider.heading), z: 0 }, up));
    // Across the way the edge that is uphill holds the board.
    const stopping = rider.mode === 'stop' ? clamp(Math.abs(Math.sin(rider.skid)) * rider.speed * 0.11, 0, 0.55) * -Math.sign(rider.skid) : 0;
    const edge = rider.lean * 1.04 + rider.skid * 0.18 + stopping;
    out.edge = edge * back;
    out.lean = (rider.lean + stopping * 0.85) * back;
    const tilted = rotateAround(up, way, edge);
    // Seen from above, to the right is against the way that angles are counted.
    const nose = rotateAround(way, tilted, -rider.skid);
    out.nose = scale(nose, back);
    out.up = tilted;
    out.flipRate = 0;
    out.spinRate = 0;
    out.arch = 0;
    out.airTime = 0;
    out.airLeft = 9;
    out.grab = '';
    out.held = 0;
    return out;
  }
  const done = clamp(flight.time / Math.max(0.2, flight.time + flight.left), 0, 1);
  const down = normalize({ x: -landing.gx, y: -landing.gy, z: 1 });
  const up = normalize(lerp(lerp(leaving.up, TOP, Math.min(1, done * 2)), down, clamp(done * 1.6 - 0.6, 0, 1)));
  const way = normalize(reject({ x: rider.vx, y: rider.vy, z: 0 }, up));
  const side = cross(way, up);
  // First round the upright body, then the whole of it round the axis of the throw.
  const nose = rotateAround(scale(way, flight.backwards ? -1 : 1), up, -flight.spin);
  const axis = addScaled(scale(side, Math.sin(flight.axis)), up, -Math.cos(flight.axis));
  const over = (v: Vec3): Vec3 => rotateAround(v, axis, flight.over);
  const top = over(up);
  out.nose = over(nose);
  out.up = top;
  const middle = addScaled({ x: rider.x, y: rider.y, z: rider.z }, up, MIDDLE);
  const board = addScaled(middle, top, -MIDDLE);
  out.x = board.x;
  out.y = board.y;
  out.z = board.z;
  out.edge = 0;
  out.lean = 0;
  out.turn = 0;
  out.tip = 0;
  out.flipRate = flight.flipRate;
  out.spinRate = flight.spinRate;
  out.arch = flight.arch;
  out.airTime = flight.time;
  out.airLeft = flight.left;
  out.grab = flight.grab;
  out.held = flight.held;
  return out;
}

/**
 * What a rider does who has come to a stop beyond the finish: they breathe, and look back up the mountain and round.
 * `time` is in seconds since the finish, `cheering` in seconds since they began to cheer, and less than 0 when they do not.
 */
export function calmDown(pose: Pose, time: number, cheering: number): void {
  const still = step(3, 0.3, pose.speed);
  const cheer = cheering < 0 ? 0 : step(0, 0.3, cheering) * (1 - step(2.3, 3.1, cheering));
  pose.turn *= 1 - still;
  pose.lean = mix(pose.lean, 0.025 * Math.sin(time * 0.7), still);
  pose.tuck = Math.max(pose.tuck, still * (1 - cheer) * (0.1 + 0.09 * Math.sin(time * 1.7)));
  pose.lookX = still * 0.9 * Math.sin(time * 0.5);
  pose.lookY = -still * 1.6 * step(-0.2, 0.5, Math.sin(time * 0.37));
  // The arms go up and down twice, and the knees with them.
  const beat = Math.sin(cheering * 7.5);
  pose.calm = still;
  pose.cheer = still * cheer * (0.85 + 0.15 * beat);
  pose.push = Math.max(pose.push, still * mix(0.5, 0.45 + 0.35 * beat, cheer));
}
