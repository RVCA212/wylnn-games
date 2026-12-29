/** The best jump of a run once more, slowly and from the side. */
import { lerp, normalize, reject } from '../math/vec';
import { mix, step } from '../math/numbers';
import type { Ground } from '../world/ground';
import { createBody, follow, moveBody, rest, type Body } from './body';
import { createPose, type Pose } from './pose';
import type { Tape } from './session';
import { farther, lookAt, lookLower, type View } from './views';

export interface Replay {
  tape: Tape;
  ground: Ground;
  pose: Pose;
  body: Body;
  camera: View & { rush: number };
  /** Seconds of the ride that have gone by, and how many of them went by with the last picture. */
  time: number;
  passed: number;
  /** How often it has been shown, and how long the last picture has stood still. */
  round: number;
  still: number;
  /** The side to film from: 1 is the right one. */
  side: number;
  /** The share of the picture that the panel of the results covers from below. */
  covered: number;
  springs: Record<'x' | 'y' | 'z' | 'angle', { at: number; speed: number }>;
}

export function createReplay(tape: Tape, ground: Ground, sunRight: boolean, covered = 0): Replay {
  const spring = (): { at: number; speed: number } => ({ at: 0, speed: 0 });
  const replay: Replay = {
    tape,
    ground,
    pose: createPose(),
    body: createBody(),
    camera: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 46, rush: 0 },
    time: 0,
    passed: 0,
    round: 0,
    still: 0,
    side: sunRight ? 1 : -1,
    covered,
    springs: { x: spring(), y: spring(), z: spring(), angle: spring() },
  };
  show(replay, 0);
  return replay;
}

/** The ride between two of the poses that were kept. */
export function poseAt({ poses, beat }: Tape, time: number, out: Pose): Pose {
  const at = Math.min(poses.length - 1.001, Math.max(0, time / beat));
  const i = Math.floor(at);
  const t = at - i;
  const a = poses[i]!;
  const b = poses[i + 1]!;
  Object.assign(out, t < 0.5 ? a : b);
  for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'speed', 'edge', 'lean', 'turn', 'tuck', 'push', 'wobble', 'tip', 'flipRate', 'spinRate', 'arch', 'airTime', 'airLeft', 'held'] as const) out[key] = mix(a[key], b[key], t);
  out.up = normalize(lerp(a.up, b.up, t));
  out.nose = normalize(reject(lerp(a.nose, b.nose, t), out.up));
  return out;
}

export const lengthOf = ({ poses, beat }: Tape): number => (poses.length - 1) * beat;

function show(replay: Replay, dt: number): void {
  const { tape, pose, springs, ground } = replay;
  poseAt(tape, replay.time, pose);
  const first = replay.time === 0 && dt === 0;
  if (first) replay.body.begun = false;
  moveBody(replay.body, pose, dt, ground);
  const go = (name: keyof typeof springs, goal: number, rate: number): number => (first ? rest(springs[name], goal) : follow(springs[name], goal, rate, dt));
  // From the middle of the body, which goes along an even arc while the board goes round it.
  const middle = { x: pose.x + pose.up.x * 0.74, y: pose.y + pose.up.y * 0.74, z: pose.z + pose.up.z * 0.74 };
  const lead = 2 / 9;
  const x = go('x', middle.x + pose.vx * lead, 9);
  const y = go('y', middle.y + pose.vy * lead, 9);
  // In the air the spring lags a hand's width behind the fall.
  const z = go('z', middle.z + pose.vz * lead - 0.12, 9);
  const share = replay.time / Math.max(0.1, lengthOf(tape));
  const angle = go('angle', replay.side * mix(1.05, 2.0, share), 3);
  const { covered } = replay;
  Object.assign(replay.camera, lookAt(ground, x, y, z, angle, 5.6 * farther(0.08, covered, 0.42), -0.35, 47, lookLower(47, 0.08, covered)));
}

/** Moves it on by `dt` seconds of the player's time. True when it begins again. */
export function stepReplay(replay: Replay, dt: number): boolean {
  const { tape, pose } = replay;
  const long = lengthOf(tape);
  if (replay.time >= long) {
    replay.still += dt;
    replay.passed = 0;
    if (replay.still < 0.7) return false;
    replay.still = 0;
    replay.time = 0;
    replay.round += 1;
    show(replay, 0);
    return true;
  }
  const slow = pose.mode === 'air' ? 1 - 0.55 * step(0, 0.35, pose.airTime) * step(0, 0.3, pose.airLeft) : 1;
  const passed = Math.min(dt * slow, long - replay.time);
  replay.time += passed;
  if (long - replay.time < 1e-4) replay.time = long;
  replay.passed = passed;
  show(replay, passed);
  return false;
}
