/**
 * How the gorilla stands, runs, hits and roars. A pose is a list of numbers (see ape.ts), so poses can be mixed.
 * A motion is a row of poses with the moments when he gets there.
 */
import { clamp, mix, smoothstep, TAU } from '../math/numbers';
import { FOOT, HAND, POSE, type Pose } from './ape';

type V = [number, number, number];
interface Hand {
  /** The wrist, and the ways of the hand, the palm and the elbow. */
  at?: V;
  way?: V;
  palm?: V;
  elbow?: V;
  fist?: number;
}
interface Foot {
  at?: V;
  /** In degrees. */
  tip?: number;
  turn?: number;
  toes?: number;
  knee?: V;
}
/** Everything in a pose that is not as in the pose that it is made from. Turns are in degrees: nod, turn, tilt. */
interface Shape {
  hips?: V;
  lean?: V;
  spine?: V;
  chest?: V;
  neck?: V;
  head?: V;
  jaw?: number;
  shrug?: [number, number];
  left?: Hand;
  right?: Hand;
  /** Both hands, given for the left one. */
  hands?: Hand;
  footL?: Foot;
  footR?: Foot;
}

const RAD = Math.PI / 180;
const flipped = (v: V): V => [-v[0], v[1], v[2]];

function setHand(out: Pose, side: number, hand: Hand, flip = false): void {
  const at = POSE.hands[side]!;
  const v = (value: V): V => (flip ? flipped(value) : value);
  if (hand.at) out.set(v(hand.at), at);
  if (hand.way) out.set(v(hand.way), at + HAND.way);
  if (hand.palm) out.set(v(hand.palm), at + HAND.palm);
  if (hand.elbow) out.set(v(hand.elbow), at + HAND.elbow);
  if (hand.fist !== undefined) out[at + HAND.fist] = hand.fist;
}

function setFoot(out: Pose, side: number, foot: Foot): void {
  const at = POSE.feet[side]!;
  if (foot.at) out.set(foot.at, at);
  if (foot.tip !== undefined) out[at + FOOT.tip] = foot.tip * RAD;
  if (foot.turn !== undefined) out[at + FOOT.turn] = foot.turn * RAD;
  if (foot.toes !== undefined) out[at + FOOT.toes] = foot.toes * RAD;
  if (foot.knee) out.set(foot.knee, at + FOOT.knee);
}

function shaped(base: Pose | null, shape: Shape): Pose {
  const out = new Float32Array(POSE.size);
  if (base) out.set(base);
  if (shape.hips) out.set(shape.hips, POSE.hips);
  for (const key of ['lean', 'spine', 'chest', 'neck', 'head'] as const) {
    const turn = shape[key];
    if (turn) out.set(turn.map((value) => value * RAD), POSE[key]);
  }
  if (shape.jaw !== undefined) out[POSE.jaw] = shape.jaw;
  if (shape.shrug) out.set(shape.shrug.map((value) => value * RAD), POSE.shrug);
  if (shape.hands) {
    setHand(out, 0, shape.hands);
    setHand(out, 1, shape.hands, true);
  }
  if (shape.left) setHand(out, 0, shape.left);
  if (shape.right) setHand(out, 1, shape.right);
  if (shape.footL) setFoot(out, 0, shape.footL);
  if (shape.footR) setFoot(out, 1, shape.footR);
  return out;
}

/** The same pose in a mirror. */
export function mirrored(pose: Pose): Pose {
  const out = new Float32Array(pose);
  out[POSE.hips] = -pose[POSE.hips]!;
  for (const key of ['lean', 'spine', 'chest', 'neck', 'head'] as const) {
    out[POSE[key] + 1] = -pose[POSE[key] + 1]!;
    out[POSE[key] + 2] = -pose[POSE[key] + 2]!;
  }
  out[POSE.shrug] = pose[POSE.shrug + 1]!;
  out[POSE.shrug + 1] = pose[POSE.shrug]!;
  for (let side = 0; side < 2; side += 1) {
    const hand = POSE.hands[side]!;
    const other = POSE.hands[1 - side]!;
    for (let k = 0; k < HAND.size; k += 1) out[hand + k] = pose[other + k]! * (k < 12 && k % 3 === 0 ? -1 : 1);
    const foot = POSE.feet[side]!;
    const next = POSE.feet[1 - side]!;
    for (let k = 0; k < FOOT.size; k += 1) out[foot + k] = pose[next + k]! * (k === 0 || k === FOOT.turn || k === FOOT.knee ? -1 : 1);
  }
  return out;
}

export function mixPose(out: Pose, a: Pose, b: Pose, t: number): void {
  for (let i = 0; i < POSE.size; i += 1) out[i] = a[i]! + (b[i]! - a[i]!) * t;
}

// ---- Poses

/** On his knuckles, the head up: the way he waits and walks. */
export const ALERT = shaped(null, {
  hips: [0, 0.96, -0.5],
  lean: [56, 0, 0],
  spine: [-4, 0, 0],
  chest: [-6, 0, 0],
  neck: [-26, 0, 0],
  head: [-16, 0, 0],
  jaw: 0,
  shrug: [0, 0],
  hands: { at: [0.56, 0.45, 0.52], way: [0.04, -1, 0.1], palm: [-0.35, 0, -1], elbow: [0.75, 0, -0.8], fist: 1 },
  footL: { at: [0.36, 0.12, -0.56], tip: 0, turn: 14, toes: 0, knee: [0.45, 0, 1] },
  footR: { at: [-0.36, 0.12, -0.56], tip: 0, turn: -14, toes: 0, knee: [-0.45, 0, 1] },
});

/** On two legs, the arms at his sides. */
const UPRIGHT = shaped(ALERT, {
  hips: [0, 1.0, -0.22],
  lean: [12, 0, 0],
  spine: [-2, 0, 0],
  chest: [4, 0, 0],
  neck: [-6, 0, 0],
  head: [-6, 0, 0],
  hands: { at: [0.95, 1.05, 0.15], way: [0.1, -1, 0.35], palm: [-1, 0, -0.1], elbow: [0.8, 0, -0.8], fist: 0.55 },
  footL: { at: [0.42, 0.12, -0.12], turn: 20, knee: [0.6, 0, 1] },
  footR: { at: [-0.42, 0.12, -0.34], turn: -22, knee: [-0.6, 0, 1] },
});

// ---- Motions

type Ease = 'soft' | 'push' | 'snap' | 'line';
export interface Motion {
  /** The moments of the poses in seconds, and how he gets to each of them. */
  times: number[];
  poses: Pose[];
  eases: Ease[];
  seconds: number;
}

const motion = (keys: [number, Pose, Ease?][]): Motion => ({ times: keys.map((key) => key[0]), poses: keys.map((key) => key[1]), eases: keys.map((key) => key[2] ?? 'soft'), seconds: keys[keys.length - 1]![0] });
const mirroredMotion = (own: Motion): Motion => ({ ...own, poses: own.poses.map(mirrored) });

export function sample(out: Pose, { times, poses, eases }: Motion, time: number): void {
  const last = times.length - 1;
  let k = 0;
  while (k < last - 1 && time >= times[k + 1]!) k += 1;
  let t = clamp((time - times[k]!) / (times[k + 1]! - times[k]!));
  const ease = eases[k + 1]!;
  if (ease === 'soft') t = t * t * (3 - 2 * t);
  else if (ease === 'push') t *= t;
  else if (ease === 'snap') t = 1 - (1 - t) * (1 - t) * (1 - t);
  mixPose(out, poses[k]!, poses[k + 1]!, t);
}

// A swipe of the right arm, from behind his right shoulder to the far left.
const wound = shaped(ALERT, {
  hips: [0.06, 1.0, -0.42],
  lean: [42, -20, 6],
  spine: [-4, -16, 0],
  chest: [-4, -22, 0],
  neck: [-16, 20, 0],
  head: [-14, 26, 0],
  jaw: 0.25,
  shrug: [0, 14],
  right: { at: [-1.35, 1.5, -0.25], way: [-0.75, 0.25, -0.5], palm: [0.2, -0.3, 1], elbow: [-0.3, 0.2, -1], fist: 0.25 },
  left: { at: [0.5, 0.45, 0.7] },
});
const through = shaped(wound, {
  hips: [0.0, 0.96, -0.26],
  lean: [50, 6, -2],
  spine: [-2, 8, 0],
  chest: [-2, 12, 0],
  neck: [-22, -8, 0],
  head: [-16, -10, 0],
  jaw: 0.6,
  shrug: [0, 4],
  right: { at: [-0.72, 1.02, 1.22], way: [-0.25, -0.12, 1], palm: [1, 0, 0.3], elbow: [-1, 0.25, -0.2], fist: 0.3 },
});
const past = shaped(through, {
  hips: [-0.04, 0.96, -0.24],
  lean: [52, 24, -6],
  spine: [-2, 16, 0],
  chest: [-2, 24, 0],
  neck: [-22, -24, 0],
  head: [-14, -26, 0],
  right: { at: [0.52, 0.94, 1.22], way: [0.85, -0.1, 0.55], palm: [0.5, 0, -0.85], elbow: [-0.7, 0.4, 0.6], fist: 0.35 },
});
const over = shaped(past, {
  lean: [52, 26, -7],
  jaw: 0.3,
  right: { at: [0.78, 1.12, 0.82], way: [0.85, 0.35, -0.05], palm: [-0.05, 0.1, -1], elbow: [-0.4, 0.5, 0.9] },
});
const SWIPE_R = motion([[0, ALERT], [0.14, wound, 'snap'], [0.235, through, 'push'], [0.3, past, 'line'], [0.4, over, 'snap'], [0.62, ALERT]]);

// Both fists: up in the air with a leap, and down on the ground.
const crouched = shaped(ALERT, {
  hips: [0, 0.74, -0.42],
  lean: [58, 0, 0],
  spine: [6, 0, 0],
  chest: [4, 0, 0],
  neck: [-30, 0, 0],
  head: [-20, 0, 0],
  jaw: 0.1,
  hands: { at: [0.52, 0.5, 0.42], way: [0, -1, 0.05] },
});
const risen = shaped(ALERT, {
  hips: [0, 1.12, -0.12],
  lean: [-6, 0, 0],
  spine: [-8, 0, 0],
  chest: [-10, 0, 0],
  neck: [6, 0, 0],
  head: [0, 0, 0],
  jaw: 1,
  shrug: [26, 26],
  hands: { at: [0.34, 3.22, -0.18], way: [-0.25, 0.9, -0.35], palm: [-0.5, 0, 1], elbow: [1, 0.1, 0.35], fist: 1 },
  footL: { at: [0.34, 0.36, -0.3], tip: 32, turn: 10 },
  footR: { at: [-0.36, 0.3, -0.52], tip: 46, turn: -10 },
});
const smashed = shaped(ALERT, {
  hips: [0, 0.84, -0.46],
  lean: [74, 0, 0],
  spine: [8, 0, 0],
  chest: [8, 0, 0],
  neck: [-44, 0, 0],
  head: [-22, 0, 0],
  jaw: 0.9,
  shrug: [-6, -6],
  hands: { at: [0.34, 0.34, 1.22], way: [-0.1, -0.9, 0.42], palm: [-0.7, -0.35, -0.6], elbow: [1, 0.35, 0.1], fist: 1 },
  footL: { at: [0.42, 0.12, -0.42] },
  footR: { at: [-0.42, 0.12, -0.5] },
});
const pressed = shaped(smashed, { hips: [0, 0.78, -0.46], lean: [78, 0, 0], jaw: 0.7 });
const SLAM = motion([[0, ALERT], [0.16, crouched, 'snap'], [0.46, risen, 'snap'], [0.54, risen], [0.65, smashed, 'push'], [0.78, pressed, 'snap'], [0.94, pressed], [1.22, ALERT]]);

// Up on two legs for a roar, and fists on the chest.
const inhaled = shaped(UPRIGHT, { lean: [20, 0, 0], spine: [8, 0, 0], chest: [10, 0, 0], neck: [8, 0, 0], head: [8, 0, 0], jaw: 0.1, hands: { at: [0.72, 1.12, 0.52], way: [-0.1, -1, 0.3] } });
const roared = shaped(UPRIGHT, {
  hips: [0, 1.05, -0.16],
  lean: [2, 0, 0],
  spine: [-8, 0, 0],
  chest: [-12, 0, 0],
  neck: [2, 0, 0],
  head: [-16, 0, 0],
  jaw: 1,
  shrug: [10, 10],
  hands: { at: [1.34, 1.42, 0.38], way: [0.55, -0.45, 0.7], palm: [-0.2, -0.3, 1], elbow: [0.6, -0.4, -1], fist: 0.25 },
});
const beaten = (side: number): Pose => {
  const near: Hand = { at: [0.34, 1.62, 0.66], way: [-0.85, -0.2, -0.3], palm: [-0.3, -0.1, -1], elbow: [1, 0.15, 0.3], fist: 0.8 };
  const away: Hand = { at: [0.78, 1.56, 0.86], way: [-0.6, 0.35, 0.1], palm: [-0.5, -0.2, -1], elbow: [1, 0, 0.1], fist: 0.8 };
  const out = shaped(roared, { lean: [4, side ? 4 : -4, 0], chest: [-8, side ? 7 : -7, 0], head: [-10, side ? -6 : 6, 0], jaw: 0.75 });
  setHand(out, 0, side ? away : near);
  setHand(out, 1, side ? near : away, true);
  return out;
};
const BEAT = [beaten(0), beaten(1)];
const beats = (from: number, count: number, each: number): [number, Pose, Ease][] => Array.from({ length: count }, (_, i) => [from + i * each, BEAT[i % 2]!, 'snap']);
const ROAR = motion([[0, ALERT], [0.2, inhaled], [0.42, roared, 'snap'], [1.05, roared, 'line'], ...beats(1.2, 6, 0.1), [1.98, ALERT]]);
/** For the start and the end: a long one that ends upright, with many beats. */
const TRIUMPH = motion([[0, ALERT], [0.3, inhaled], [0.55, roared, 'snap'], [1.55, roared, 'line'], ...beats(1.72, 12, 0.105), [3.15, roared], [4.1, roared, 'line'], ...beats(4.25, 10, 0.105), [5.6, UPRIGHT]]);

// Grab with the right hand, and throw.
const lunged = shaped(ALERT, {
  hips: [0, 0.94, -0.3],
  lean: [58, 12, 0],
  chest: [-2, 16, 0],
  neck: [-26, -12, 0],
  head: [-18, -14, 0],
  jaw: 0.4,
  right: { at: [-0.34, 1.02, 1.5], way: [0.1, 0.0, 1], palm: [0.9, -0.35, 0.1], elbow: [-1, 0.1, -0.2], fist: 0.0 },
  left: { at: [0.5, 0.45, 0.72] },
});
export const CARRY = shaped(ALERT, {
  hips: [0, 1.0, -0.42],
  lean: [38, -8, 0],
  chest: [-8, -8, 0],
  neck: [-16, 8, 0],
  head: [-10, 6, 0],
  jaw: 0.3,
  shrug: [0, 16],
  right: { at: [-1.06, 1.78, 0.62], way: [-0.15, 0.85, 0.5], palm: [0.8, 0.1, 0.55], elbow: [-0.9, -0.7, -0.3], fist: 0.5 },
});
const GRAB = motion([[0, ALERT], [0.17, lunged, 'push'], [0.24, lunged, 'line'], [0.5, CARRY]]);
const cocked = shaped(UPRIGHT, {
  hips: [0, 1.04, -0.3],
  lean: [4, -26, 0],
  spine: [-8, -12, 0],
  chest: [-10, -16, 0],
  neck: [4, 24, 0],
  head: [-4, 24, 0],
  jaw: 0.5,
  shrug: [0, 26],
  right: { at: [-0.95, 2.6, -0.62], way: [-0.1, 0.75, -0.7], palm: [0.3, 0.4, 1], elbow: [-1, 0, 0.3], fist: 0.5 },
  left: { at: [0.75, 1.5, 0.75], way: [0.1, 0.1, 1], palm: [-0.5, -1, 0], fist: 0.3 },
});
const hurled = shaped(ALERT, {
  hips: [0, 0.98, -0.12],
  lean: [48, 24, 0],
  spine: [4, 10, 0],
  chest: [4, 12, 0],
  neck: [-26, -14, 0],
  head: [-20, -16, 0],
  jaw: 1,
  right: { at: [-0.28, 1.62, 1.34], way: [0.15, -0.1, 1], palm: [0.25, -1, 0.1], elbow: [-1, 0.4, 0], fist: 0.1 },
  left: { at: [0.72, 0.62, 0.5] },
});
const followed = shaped(hurled, { lean: [62, 30, 0], jaw: 0.6, right: { at: [0.26, 0.78, 1.16], way: [0.4, -0.7, 0.6], palm: [0.1, -0.6, -0.8] }, left: { at: [0.6, 0.47, 0.56] } });
const THROW = motion([[0, CARRY], [0.2, cocked, 'snap'], [0.27, cocked], [0.37, hurled, 'push'], [0.5, followed, 'snap'], [0.74, ALERT]]);

// Under a heap of men, and out of it.
const buried = (side: number): Pose =>
  shaped(crouched, {
    hips: [side * 0.1, 0.72, -0.44],
    lean: [60, side * 9, side * 11],
    spine: [6, 0, side * 8],
    chest: [4, side * -6, side * 6],
    neck: [-34, side * 14, side * -10],
    head: [-20, side * 18, 0],
    jaw: side > 0 ? 0.75 : 0.35,
    hands: { at: [0.7, 0.5, 0.56], way: [0.1, -1, 0.1] },
    footL: { at: [0.48, 0.12, -0.5] },
    footR: { at: [-0.48, 0.12, -0.56] },
  });
const HEAP = [buried(1), buried(-1)];
const BURIED = motion([[0, HEAP[0]!], [0.38, HEAP[1]!], [0.76, HEAP[0]!]]);
const coiled = shaped(crouched, { hips: [0, 0.62, -0.38], lean: [66, 0, 0], spine: [12, 0, 0], chest: [12, 0, 0], neck: [-14, 0, 0], head: [-6, 0, 0], jaw: 0.1, hands: { at: [0.34, 0.66, 0.6], way: [-0.4, -0.8, 0.3], fist: 1 } });
const burst = shaped(roared, {
  hips: [0, 1.14, -0.14],
  lean: [-8, 0, 0],
  spine: [-10, 0, 0],
  chest: [-14, 0, 0],
  head: [-20, 0, 0],
  shrug: [22, 22],
  hands: { at: [1.38, 2.35, 0.12], way: [0.7, 0.6, 0.1], palm: [0, 0, 1], elbow: [0.5, -0.6, -1], fist: 0.1 },
});
const BURST = motion([[0, HEAP[0]!], [0.16, coiled, 'snap'], [0.24, coiled], [0.36, burst, 'push'], [1.05, burst, 'line'], [1.4, ALERT]]);

// Beaten: he stumbles, goes down on his elbows, and falls on his chest.
const weak = shaped(ALERT, { hips: [0.08, 0.86, -0.46], lean: [62, 8, 8], neck: [-4, 0, 6], head: [4, 0, 10], jaw: 0.4, right: { at: [-0.7, 0.45, 0.3] } });
const elbows = shaped(weak, {
  hips: [0.1, 0.74, -0.52],
  lean: [82, 6, 6],
  spine: [4, 0, 0],
  chest: [4, 0, 0],
  neck: [-22, 0, 10],
  head: [0, 0, 14],
  hands: { at: [0.66, 0.16, 0.98], way: [-0.3, -0.25, 0.9], palm: [-0.2, -1, 0], elbow: [0.9, 0.5, -0.5], fist: 0.7 },
});
const flat = shaped(elbows, {
  hips: [0.06, 0.44, -0.5],
  lean: [94, 4, 4],
  spine: [-4, 0, 0],
  chest: [-4, 0, 0],
  neck: [-14, 26, 20],
  head: [4, 24, 24],
  jaw: 0.25,
  hands: { at: [0.92, 0.13, 1.0], way: [-0.2, -0.12, 1], palm: [0, -1, 0], elbow: [1, 0.3, 0.2], fist: 0.4 },
  footL: { at: [0.46, 0.14, -1.2], tip: 62, turn: 24, knee: [0.9, -0.3, 0.6] },
  footR: { at: [-0.5, 0.14, -1.12], tip: 58, turn: -26, knee: [-0.9, -0.3, 0.6] },
});
const FALL = motion([[0, ALERT], [0.45, weak], [0.95, weak, 'line'], [1.35, elbows, 'push'], [1.75, elbows], [2.3, flat, 'push'], [2.5, flat]]);

export const MOTIONS = { swipeR: SWIPE_R, swipeL: mirroredMotion(SWIPE_R), slam: SLAM, roar: ROAR, triumph: TRIUMPH, grab: GRAB, throw: THROW, buried: BURIED, burst: BURST, fall: FALL } as const;
export type MotionName = keyof typeof MOTIONS;

// ---- Running

/** How many strides he makes in a second. */
export const strides = (speed: number): number => 1.15 + 0.16 * speed;

/** A foot or a hand in a stride. It stands on the ground for the first `rest` of `t`, and swings back to the front after that: [how far along, how high]. */
const swung: [number, number] = [0, 0];
function swing(t: number, rest: number): void {
  const k = t - Math.floor(t);
  if (k < rest) {
    swung[0] = 0.5 - k / rest;
    swung[1] = 0;
    return;
  }
  const s = (k - rest) / (1 - rest);
  // The hand keeps its speed for a moment when it leaves the ground, and has it again when it comes down.
  swung[0] = -0.5 + s * s * (3 - 2 * s) - 0.35 * Math.sin(s * TAU) * 0.5 * (rest / (1 - rest));
  swung[1] = Math.sin(s * Math.PI);
}

/** At a gallop: first both hands come down, then he swings his legs through to the front. `phase` counts strides. */
export function gallop(out: Pose, phase: number, speed: number, low = 0): void {
  out.set(ALERT);
  const stride = speed / strides(speed);
  const much = smoothstep(1.5, 6, speed);
  const wave = (shift: number): number => Math.sin((phase - shift) * TAU);
  out[POSE.hips + 1] = mix(0.93, 0.88, much) + (0.05 + 0.07 * much) * wave(-0.02) - low * 0.08;
  out[POSE.hips + 2] = -0.48 + 0.07 * much * wave(0.5);
  out[POSE.lean] = (60 + (7 + 8 * much) * wave(-0.03) + low * 8) * RAD;
  out[POSE.lean + 2] = 3 * RAD * wave(0.1);
  out[POSE.spine] = (-2 + 13 * much * wave(0.2)) * RAD;
  out[POSE.chest] = (-4 + 8 * much * wave(0.24)) * RAD;
  out[POSE.neck] = (-28 - 8 * much * wave(0.05) - low * 2) * RAD;
  out[POSE.head] = (-16 - 7 * much * wave(0.08) + low * 6) * RAD;
  out[POSE.jaw] = 0.12 * much + low * 0.6;
  for (let side = 0; side < 2; side += 1) {
    const flip = side ? -1 : 1;
    const hand = POSE.hands[side]!;
    const handRest = 0.36;
    swing(phase - side * 0.09 + 0.02, handRest);
    const up = swung[1];
    out[hand] = flip * (0.46 + 0.14 * up);
    out[hand + 1] = 0.44 + up * (0.16 + 0.2 * much);
    out[hand + 2] = 0.56 + swung[0] * stride * handRest;
    // The hand hangs down while it swings, and the knuckles come first when it lands.
    out[hand + HAND.way + 1] = -1;
    out[hand + HAND.way + 2] = 0.1 - 0.9 * up * Math.cos((phase - side * 0.09) * TAU) * 0.6 - swung[0] * 0.5;
    out[hand + HAND.fist] = 1;
    const foot = POSE.feet[side]!;
    const footRest = 0.34;
    swing(phase - 0.5 - side * 0.07, footRest);
    const high = swung[1];
    out[foot] = flip * (0.3 + 0.1 * high);
    out[foot + 1] = 0.12 + high * (0.14 + 0.16 * much) + 0.1 * Math.max(0, -swung[0] - 0.15) * much;
    out[foot + 2] = -0.52 + swung[0] * stride * footRest;
    out[foot + FOOT.tip] = Math.max(0, -swung[0] - 0.1) * 1.5 * much + high * 0.5 * (swung[0] < 0 ? 1 : -0.3);
    out[foot + FOOT.toes] = Math.max(0, -swung[0] - 0.1) * 1.1 * (1 - high);
  }
}

/** Small things that keep him alive while he waits: breath, a look around, weight from one side to the other. */
export function breathe(out: Pose, time: number, tired: number): void {
  const breath = Math.sin(time * (1.9 + tired * 2.6));
  out[POSE.chest] = out[POSE.chest]! + breath * (0.018 + 0.035 * tired);
  out[POSE.spine] = out[POSE.spine]! - breath * (0.012 + 0.02 * tired);
  out[POSE.hips] = out[POSE.hips]! + Math.sin(time * 0.7) * 0.025;
  out[POSE.hips + 1] = out[POSE.hips + 1]! + breath * (0.006 + 0.012 * tired);
  out[POSE.neck + 1] = out[POSE.neck + 1]! + Math.sin(time * 0.53) * 0.1 + Math.sin(time * 1.31) * 0.05;
  out[POSE.head + 1] = out[POSE.head + 1]! + Math.sin(time * 0.53 + 0.4) * 0.14;
  out[POSE.jaw] = Math.max(out[POSE.jaw]!, tired * (0.16 + 0.1 * breath));
}
