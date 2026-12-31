/** The part of the skier's state that shows on the screen. The picture is drawn from a pose. */
import { clamp, mix, step } from '../math/numbers';
import { addScaled, cross, lerp, normalize, reject, rotateAround, scale, type Vec3 } from '../math/vec';
import type { Rider } from './rider';

export interface Pose {
  mode: 'ride' | 'air' | 'rail';
  /** The middle between the skis, on their underside. */
  x: number;
  y: number;
  z: number;
  speed: number;
  /** Which way the skis point and where their top looks. */
  nose: Vec3;
  up: Vec3;
  /** How far the skier leans to the right, in radians, how fast they tip over, and how fast the way bends. */
  lean: number;
  roll: number;
  turn: number;
  skid: number;
  /** How far the way is from straight down the park, to the right in radians. */
  heading: number;
  /** How hard the snow presses back, as a share of the weight. */
  load: number;
  /** True while the tails go first. */
  backwards: boolean;
  /** How far down the skier is to go faster, 0 to 1, and how much they stretch for a jump. */
  tuck: number;
  push: number;
  /** After a bad landing: from 1 down to 0. */
  wobble: number;
  /** How far the body leans back over the tails, in radians. */
  tip: number;
  /** On a rail: how far the skis point off it. */
  across: number;
  flipRate: number;
  spinRate: number;
  /** The body is thrown back for a backflip (1) or forward for a front flip (-1), at its start. */
  arch: number;
  airTime: number;
  airLeft: number;
  grab: string;
  /** How far the hand has got to the ski, 0 to 1. */
  held: number;
  hit: number;
  /** The eyes go a little to where the thumb steers, and after the finish back up the hill. */
  look: number;
  /** How far the arms hang down, as they do when nothing is to be balanced, and how far both are up, 0 to 1. */
  calm: number;
  cheer: number;
}

export function createPose(): Pose {
  return {
    mode: 'ride', x: 0, y: 0, z: 0, speed: 0, nose: { x: 0, y: 1, z: 0 }, up: { x: 0, y: 0, z: 1 }, lean: 0, roll: 0, turn: 0, skid: 0, heading: 0, load: 1, backwards: false, tuck: 0, push: 0, wobble: 0, tip: 0, across: 0,
    flipRate: 0, spinRate: 0, arch: 0, airTime: 0, airLeft: 9, grab: '', held: 0, hit: 0, look: 0, calm: 0, cheer: 0,
  };
}

/** The middle of the skier is this far over the skis: a flip turns round it. */
export const MIDDLE = 0.85;
const TOP: Vec3 = { x: 0, y: 0, z: 1 };

/** How the skier stood when they left the snow, so that the skis can turn from there to the way that the snow looks where they come down. */
export interface Leaving {
  up: Vec3;
  /** How much the snow rises to the right as far as the body is used to it, in radians. `null` in the air. */
  bank: number | null;
}

/** How the snow leans at a place. */
interface Slope {
  gx: number;
  gy: number;
}

/** How much the snow rises to the right of a way, in radians. */
const bankOf = ({ gx, gy }: Slope, heading: number): number => Math.atan(gx * Math.cos(heading) - gy * Math.sin(heading));

/** Copies what shows of the ride into a pose. `ahead` is how the snow leans where the flight will end, and on the snow where the skier will be in a moment. */
export function poseOf(rider: Rider, leaving: Leaving, ahead: Slope, out: Pose, dt: number): Pose {
  const { flight, slide } = rider;
  const back = rider.backwards ? -1 : 1;
  Object.assign(out, { x: rider.x, y: rider.y, z: rider.z, speed: rider.speed, wobble: rider.wobble, tuck: rider.tuck, push: rider.push, backwards: rider.backwards, heading: rider.heading, load: rider.load, hit: rider.hit, across: 0, look: 0, calm: 0, cheer: 0 });
  if (!flight) {
    const up = normalize({ x: -rider.gx, y: -rider.gy, z: 1 });
    const way = normalize(reject({ x: Math.sin(rider.heading), y: Math.cos(rider.heading), z: 0 }, up));
    // Seen from above, to the right is against the way that angles are counted.
    const skis = rotateAround(way, up, -(slide ? slide.yaw : rider.skid));
    // Across the way the skis brake on the edge that is behind, and the skier leans back over it, but not in the moment of a landing.
    const stopping = rider.mode === 'stop' ? clamp(Math.abs(Math.sin(rider.skid)) * rider.speed * 0.09, 0, 0.6) * Math.sign(rider.skid) * Math.min(1, rider.since * 3) : 0;
    // Who rides over the steep side of a ramp sees it come, and does not tip over as suddenly as the snow does.
    const bank = bankOf(rider, rider.heading);
    leaving.bank = slide ? bank : mix(leaving.bank ?? bank, bankOf(ahead, rider.heading + rider.turn * 0.07), 1 - Math.exp(-dt * 15));
    const edge = clamp(rider.lean + rider.skid * 0.15 + stopping + bank - leaving.bank, -1.2, 1.2);
    // The skis stay on the snow with all their length, and tip only over their edges.
    const tilted = rotateAround(up, skis, edge);
    leaving.up = tilted;
    out.nose = scale(skis, back);
    out.up = tilted;
    out.mode = slide ? 'rail' : 'ride';
    out.across = slide ? slide.yaw : 0;
    // When the tails go first, right and left change sides for the body.
    out.lean = edge * back;
    out.roll = rider.roll * back;
    out.turn = rider.turn * back;
    out.skid = rider.skid;
    out.tip = rider.tip * back;
    Object.assign(out, { flipRate: 0, spinRate: slide?.rate ?? 0, arch: 0, airTime: 0, airLeft: 9, grab: '', held: 0 });
    return out;
  }
  leaving.bank = null;
  const whole = flight.time + flight.left;
  const done = clamp(flight.time / Math.max(0.05, whole), 0, 1);
  const down = normalize({ x: -ahead.gx, y: -ahead.gy, z: 1 });
  // At the top of a long flight the skier is upright. In a short one the skis go straight from the one snow to the other.
  const up = normalize(lerp(lerp(leaving.up, TOP, Math.min(1, done * 2) * step(0.2, 0.8, whole)), down, clamp(done * 1.6 - 0.6, 0, 1)));
  const way = normalize(reject({ x: rider.vx, y: rider.vy, z: 0 }, up));
  const side = cross(way, up);
  // First round the upright body, then the whole of it round the axis of the throw.
  const nose = rotateAround(scale(way, flight.backwards ? -1 : 1), up, -flight.spin);
  const axis = addScaled(scale(side, Math.sin(flight.axis)), up, -Math.cos(flight.axis));
  const over = (v: Vec3): Vec3 => rotateAround(v, axis, flight.over);
  const top = over(up);
  out.mode = 'air';
  out.nose = over(nose);
  out.up = top;
  const skis = addScaled(addScaled({ x: rider.x, y: rider.y, z: rider.z }, up, MIDDLE), top, -MIDDLE);
  Object.assign(out, { x: skis.x, y: skis.y, z: skis.z, lean: 0, roll: 0, turn: 0, skid: 0, heading: 0, load: 0, tip: 0, flipRate: flight.flipRate * (flight.backwards ? -1 : 1), spinRate: flight.spinRate, arch: flight.arch, airTime: flight.time, airLeft: flight.left, grab: flight.grab, held: flight.held });
  return out;
}

/**
 * What a skier does who has come to a stop beyond the finish: they breathe and look round.
 * `time` is in seconds since the finish, `cheering` in seconds since they began to cheer, and less than 0 when they do not.
 */
export function calmDown(pose: Pose, time: number, cheering: number): void {
  const still = step(3, 0.3, pose.speed);
  const cheer = cheering < 0 ? 0 : step(0, 0.3, cheering) * (1 - step(2.3, 3.1, cheering));
  pose.turn *= 1 - still;
  pose.lean = mix(pose.lean, 0.025 * Math.sin(time * 0.7), still);
  pose.tuck = Math.max(pose.tuck, still * (1 - cheer) * (0.06 + 0.05 * Math.sin(time * 1.7)));
  pose.look = still * 0.8 * Math.sin(time * 0.5);
  // The arms go up and down twice, and the knees with them.
  const beat = Math.sin(cheering * 7.5);
  pose.calm = still;
  pose.cheer = still * cheer * (0.85 + 0.15 * beat);
  pose.push = Math.max(pose.push, still * mix(0.5, 0.45 + 0.35 * beat, cheer));
}
