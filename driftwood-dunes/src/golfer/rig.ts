/**
 * How the golfer stands and swings: the place and the turn of every bone for a moment of the swing.
 *
 * The swing is written down as a handful of moments: where the hands are and where the club points at
 * address, halfway back, at the top, at the ball and at the finish. In between, the hands and the club follow
 * a smooth line through those moments. The body turns and shifts its weight as a golfer's does, the feet stay
 * on the ground, and the arms and legs are bent wherever the lengths of their bones put the elbows and knees.
 *
 * Everything here is in the golfer's own space, in metres: x to the golfer's right, y to the front (where
 * the ball is), z up. The target is to the left, at -x. The middle between the feet is the origin.
 */

import { GRIP } from './grip';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** A turn: three rows of three numbers. */
export type Turn = [number, number, number, number, number, number, number, number, number];

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const add = (a: Vec3, b: Vec3): Vec3 => v(a.x + b.x, a.y + b.y, a.z + b.z);
const sub = (a: Vec3, b: Vec3): Vec3 => v(a.x - b.x, a.y - b.y, a.z - b.z);
const scale = (a: Vec3, s: number): Vec3 => v(a.x * s, a.y * s, a.z * s);
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const size = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);
const unit = (a: Vec3): Vec3 => {
  const s = size(a) || 1;
  return v(a.x / s, a.y / s, a.z / s);
};
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => v(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
const DEG = Math.PI / 180;
const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
const smooth = (t: number): number => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

const IDENTITY: Turn = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const turnX = (angle: number): Turn => [1, 0, 0, 0, Math.cos(angle), -Math.sin(angle), 0, Math.sin(angle), Math.cos(angle)];
const turnY = (angle: number): Turn => [Math.cos(angle), 0, Math.sin(angle), 0, 1, 0, -Math.sin(angle), 0, Math.cos(angle)];
const turnZ = (angle: number): Turn => [Math.cos(angle), -Math.sin(angle), 0, Math.sin(angle), Math.cos(angle), 0, 0, 0, 1];
const times = (a: Turn, b: Turn): Turn => [
  a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
  a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
  a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
  a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
  a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
  a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
  a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
  a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
  a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
];
const apply = (m: Turn, a: Vec3): Vec3 => v(m[0] * a.x + m[1] * a.y + m[2] * a.z, m[3] * a.x + m[4] * a.y + m[5] * a.z, m[6] * a.x + m[7] * a.y + m[8] * a.z);

/** The turn that takes one set of three directions at right angles to another. */
function between(from: Frame, to: Frame): Turn {
  const a = [to.dir, to.hinge, to.third];
  const b = [from.dir, from.hinge, from.third];
  const out: number[] = [];
  for (const row of ['x', 'y', 'z'] as const) for (const column of ['x', 'y', 'z'] as const) out.push(a[0]![row] * b[0]![column] + a[1]![row] * b[1]![column] + a[2]![row] * b[2]![column]);
  return out as Turn;
}

/** Which way a bone points, and the axis it bends about. */
interface Frame {
  dir: Vec3;
  hinge: Vec3;
  third: Vec3;
}

function frameOf(dir: Vec3, hinge: Vec3): Frame {
  const along = unit(dir);
  const across = unit(sub(hinge, scale(along, dot(hinge, along))));
  return { dir: along, hinge: across, third: cross(along, across) };
}

/** The bones in the order that the model counts them. From `claviL` on there is one for each side: the left one first. */
export const BONES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'claviL', 'claviR', 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR', 'toesL', 'toesR'] as const;
const [PELVIS, SPINE, CHEST, NECK, HEAD, CLAVICLE, ARM, FOREARM, HAND, THIGH, SHIN, FOOT, TOES] = [0, 1, 2, 3, 4, 5, 7, 9, 11, 13, 15, 17, 19];
/** Each bone takes three rows of four numbers: how it is turned, and in the fourth column where it is. */
export const ROWS = 12;

export interface Skeleton {
  /** Where each bone begins while the model stands at rest. */
  at: Vec3[];
  frames: Array<Frame | null>;
  upperArm: number;
  forearm: number;
  thigh: number;
  shin: number;
  /** How high the ankle is above the sole. */
  ankle: number;
}

/** Takes the measures of a model from its joints. */
export function skeletonOf(joints: Record<string, Vec3>): Skeleton {
  const at = BONES.map((name) => joints[name]!);
  const frames: Array<Frame | null> = BONES.map(() => null);
  for (const [side, letter] of ['L', 'R'].entries()) {
    const upper = sub(at[FOREARM! + side]!, at[ARM! + side]!);
    const lower = sub(at[HAND! + side]!, at[FOREARM! + side]!);
    const hinge = cross(upper, lower);
    frames[ARM! + side] = frameOf(upper, hinge);
    frames[FOREARM! + side] = frameOf(lower, hinge);
    frames[HAND! + side] = frameOf(sub(joints[`knuckle${letter}`]!, at[HAND! + side]!), sub(joints[`thumb${letter}`]!, at[HAND! + side]!));
    const left = v(-1, 0, 0);
    frames[THIGH! + side] = frameOf(sub(at[SHIN! + side]!, at[THIGH! + side]!), left);
    frames[SHIN! + side] = frameOf(sub(at[FOOT! + side]!, at[SHIN! + side]!), left);
  }
  return {
    at,
    frames,
    upperArm: size(sub(at[FOREARM!]!, at[ARM!]!)),
    forearm: size(sub(at[HAND!]!, at[FOREARM!]!)),
    thigh: size(sub(at[SHIN!]!, at[THIGH!]!)),
    shin: size(sub(at[FOOT!]!, at[SHIN!]!)),
    ankle: at[FOOT!]!.z,
  };
}

/** How a kind of club is held and stood to. */
export interface Hold {
  /** From the top of the grip to the sole of the head. */
  length: number;
  /** How steeply the shaft stands at address, from the ground. */
  lie: number;
  /** How far apart the feet are, from the middle to each. */
  stance: number;
  /** How far toward the target the ball lies from the middle of the stance. */
  forward: number;
  /** How far the hands are in front of the toes at address. */
  reach: number;
  /** How much of a full swing this club makes at most. A putter only rocks. */
  most: number;
  putter: boolean;
}

export type HoldName = 'wood' | 'long' | 'iron' | 'wedge' | 'chip' | 'putter';

export const HOLDS: Record<HoldName, Hold> = {
  wood: { length: 1.13, lie: 46 * DEG, stance: 0.27, forward: 0.17, reach: 0.27, most: 1, putter: false },
  long: { length: 1.0, lie: 53 * DEG, stance: 0.24, forward: 0.09, reach: 0.27, most: 1, putter: false },
  iron: { length: 0.94, lie: 56 * DEG, stance: 0.21, forward: 0.04, reach: 0.27, most: 1, putter: false },
  wedge: { length: 0.9, lie: 59 * DEG, stance: 0.18, forward: 0, reach: 0.26, most: 0.92, putter: false },
  chip: { length: 0.9, lie: 61 * DEG, stance: 0.13, forward: -0.03, reach: 0.24, most: 0.42, putter: false },
  putter: { length: 0.87, lie: 71 * DEG, stance: 0.15, forward: 0.03, reach: 0.13, most: 0.3, putter: true },
};

/** Where the ball lies for a hold, in the golfer's space. */
export function ballSpot(hold: Hold): Vec3 {
  const hands = handsAtAddress(hold);
  const flat = Math.sqrt(Math.max(0, (hold.length * Math.cos(hold.lie)) ** 2 - (-hold.forward - hands.x) ** 2));
  return v(-hold.forward, hands.y + flat, 0);
}

const HEAD_LOW = 0.018;
/** A collarbone turns this far toward the club at most. */
const MOST_COLLAR = 20 * DEG;

function handsAtAddress(hold: Hold): Vec3 {
  return v(-hold.forward * 0.45 - 0.02, hold.reach, hold.length * Math.sin(hold.lie) + HEAD_LOW);
}

type Key = readonly [at: number, x: number, y: number, z: number];

/** A smooth line through moments: `at` is between the first and the last moment's time. */
function through(keys: readonly Key[], at: number): Vec3 {
  const last = keys.length - 1;
  let i = 0;
  while (i < last - 1 && at > keys[i + 1]![0]) i += 1;
  const a = keys[Math.max(0, i - 1)]!;
  const b = keys[i]!;
  const c = keys[i + 1]!;
  const d = keys[Math.min(last, i + 2)]!;
  const t = clamp((at - b[0]) / (c[0] - b[0] || 1), 0, 1);
  const part = (k: 1 | 2 | 3): number => {
    // The slope at a moment looks at its neighbours, so that the line has no corner there.
    const before = (c[k] - a[k]) / (c[0] - a[0] || 1);
    const after = (d[k] - b[k]) / (d[0] - b[0] || 1);
    const span = c[0] - b[0];
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * span * before + (-2 * t3 + 3 * t2) * c[k] + (t3 - t2) * span * after;
  };
  return v(part(1), part(2), part(3));
}

/** Where the hands go from address, by how far back the swing is (0 to 1.1) or how far through (0 to 1). */
const HANDS_BACK: readonly Key[] = [
  [0, 0, 0, 0],
  [0.25, 0.36, -0.05, 0.05],
  [0.5, 0.55, -0.25, 0.35],
  [0.75, 0.47, -0.4, 0.66],
  [1, 0.27, -0.4, 0.86],
  [1.1, 0.19, -0.37, 0.9],
];
const HANDS_THROUGH: readonly Key[] = [
  [0, 0, 0, 0],
  [0.25, -0.4, -0.03, 0.07],
  [0.5, -0.58, -0.24, 0.4],
  [0.75, -0.45, -0.42, 0.74],
  [1, -0.24, -0.45, 0.84],
];
/** Where the club points from the hands. The first of each is filled in with the way to the ball. */
const SHAFT_BACK: readonly Key[] = [
  [0, 0, 0, 0],
  [0.25, 0.85, 0.3, -0.42],
  [0.5, 0.3, -0.15, 0.94],
  [0.75, -0.25, -0.45, 0.85],
  [1, -0.93, -0.3, 0.2],
  [1.1, -0.9, -0.2, -0.38],
];
/** On the way down the club comes late: the wrists stay cocked until the hands are low. */
const SHAFT_DOWN: readonly Key[] = [
  [0, 0, 0, 0],
  [0.1, 0.6, 0.2, -0.77],
  [0.25, 0.92, -0.2, 0.1],
  [0.5, 0.12, -0.6, 0.79],
  [0.75, -0.55, -0.55, 0.62],
  [1, -0.93, -0.3, 0.2],
  [1.1, -0.9, -0.2, -0.38],
];
const SHAFT_THROUGH: readonly Key[] = [
  [0, 0, 0, 0],
  [0.12, -0.55, 0.3, -0.78],
  [0.25, -0.92, 0.2, -0.33],
  [0.5, -0.4, -0.2, 0.9],
  [0.75, 0.45, -0.5, 0.74],
  [1, 0.8, -0.45, -0.4],
];
/** Which way the toe of the club head points, roughly: the head keeps away from the shaft on this side. */
const TOE_BACK: readonly Key[] = [
  [0, 0, 1, 0.2],
  [0.25, 0, 0.1, 1],
  [0.5, 0.6, -0.8, 0],
  [1.1, 0.2, -1, 0.2],
];
const TOE_THROUGH: readonly Key[] = [
  [0, 0, 1, 0.2],
  [0.25, 0, 0.1, 1],
  [0.5, -0.6, -0.8, 0],
  [1, -0.2, -1, 0],
];

export type SwingPart = 'back' | 'down' | 'through';

/** A moment of a swing. */
export interface Moment {
  part: SwingPart;
  /** Back and down: how high the club is, from 0 at the ball to 1 at the top of a full swing. Through: from 0 at the ball to 1 at the finish. */
  at: number;
}

export interface ClubPlace {
  /** The top of the grip, and the way the shaft and the toe of the head point. */
  grip: Vec3;
  shaft: Vec3;
  toe: Vec3;
  head: Vec3;
}

export interface Posed {
  /** `ROWS` numbers for each bone. */
  bones: Float32Array;
  club: ClubPlace;
  /** Where the wrists are, and where they should be to hold the club. */
  wrists: [Vec3, Vec3];
  grips: [Vec3, Vec3];
}

export function newPosed(): Posed {
  return { bones: new Float32Array(BONES.length * ROWS), club: { grip: v(0, 0, 0), shaft: v(0, 0, -1), toe: v(0, 1, 0), head: v(0, 0, 0) }, wrists: [v(0, 0, 0), v(0, 0, 0)], grips: [v(0, 0, 0), v(0, 0, 0)] };
}

/** What the golfer does besides the swing, see `manner.ts`. All of it is 0 for a golfer who only swings. */
export interface Manner {
  /** Moves the golfer a little while it waits, from -1 to 1. */
  breath: number;
  /** How far the club head has gone back from the ball in a waggle, from 0 to 1. */
  waggle: number;
  /** How much the eyes go their own way, from 0 to 1, and where to: how far round toward the target, and how far up. */
  look: number;
  turn: number;
  up: number;
  /** After the swing: how far the club has come down from the finish, from 0 to 1. */
  rest: number;
  /** How much the shoulders hang, from 0 to 1. */
  slump: number;
  /** For joy the left hand takes the club up over the head, and the right one lets go: how high it is, from 0 to 1. */
  cheer: number;
}

export const newManner = (): Manner => ({ breath: 0, waggle: 0, look: 0, turn: 0, up: 0, rest: 0, slump: 0, cheer: 0 });
const STILL: Readonly<Manner> = newManner();

/** The way of the club from the finish down to rest: it goes back over the shoulder as it came, and then down in front. */
const RESTING = {
  hands: v(-0.46, -0.02, 1.0),
  shaft: [v(-0.95, 0.1, 0.2), v(-0.6, 0.15, -0.72)],
  toe: [v(-0.2, -0.4, 1), v(-0.8, 0.1, 0.6)],
} as const;
/** The way of the club up over the head: with its head out in front halfway. */
const CHEERING = {
  hands: [v(-0.26, 0.5, 1.26), v(-0.36, 0.3, 1.8)],
  shaft: [v(-0.25, 0.85, 0.2), v(-0.3, 0.12, 0.94)],
  toe: [v(0, -0.2, 1), v(0, -1, 0)],
} as const;

/** Bends a limb of two bones from `root` to `goal`. The middle joint goes to the side that `pole` points to. */
function bend(root: Vec3, goal: Vec3, first: number, second: number, pole: Vec3): { middle: Vec3; end: Vec3 } {
  const way = sub(goal, root);
  const far = clamp(size(way), Math.abs(first - second) + 0.01, (first + second) * 0.985);
  const dir = unit(way);
  const along = (first * first - second * second + far * far) / (2 * far);
  const off = Math.sqrt(Math.max(0, first * first - along * along));
  const side = unit(sub(pole, scale(dir, dot(pole, dir))));
  return { middle: add(add(root, scale(dir, along)), scale(side, off)), end: add(root, scale(dir, far)) };
}

function write(out: Float32Array, bone: number, turn: Turn, from: Vec3, to: Vec3): void {
  const moved = apply(turn, from);
  const at = bone * ROWS;
  out[at] = turn[0];
  out[at + 1] = turn[1];
  out[at + 2] = turn[2];
  out[at + 3] = to.x - moved.x;
  out[at + 4] = turn[3];
  out[at + 5] = turn[4];
  out[at + 6] = turn[5];
  out[at + 7] = to.y - moved.y;
  out[at + 8] = turn[6];
  out[at + 9] = turn[7];
  out[at + 10] = turn[8];
  out[at + 11] = to.z - moved.z;
}

/** Works out the golfer and the club for a moment of the swing. */
export function poseGolfer(skeleton: Skeleton, hold: Hold, moment: Moment, out: Posed, manner: Readonly<Manner> = STILL): Posed {
  const { at: rest } = skeleton;
  const back = moment.part === 'through' ? 0 : clamp(moment.at, 0, 1.1) * hold.most;
  const on = moment.part === 'through' ? clamp(moment.at, 0, 1) * (hold.putter ? 0.3 : 0.25 + 0.75 * hold.most) : 0;
  const down = moment.part === 'down';
  const sine = (t: number): number => Math.sin((clamp(t, 0, 1) * Math.PI) / 2);
  const hands0 = handsAtAddress(hold);
  const ball = ballSpot(hold);
  /** Where the club head is before the swing: at the ball, or back from it in a waggle, up and in, so that it is seen from behind. */
  const headAtBall = v(ball.x + manner.waggle * 0.42, ball.y - manner.waggle * 0.16, HEAD_LOW + manner.waggle * 0.6);
  const shaft0 = unit(sub(headAtBall, hands0));
  const rest01 = moment.part === 'through' ? smooth(manner.rest) : 0;

  // ---- The body: how far it is turned, bent and shifted.
  let shoulders: number;
  let hips: number;
  let lean = (hold.putter ? 40 : 35) * DEG;
  let shift: number;
  let high = hold.putter ? 0.925 : 0.868;
  let heel = 0;
  let headTurn = 0;
  let headDown = (hold.putter ? 50 : 40) * DEG;
  if (hold.putter) {
    // A putt is a rocking of the shoulders, and nothing else moves.
    shoulders = 0;
    hips = 0;
    shift = -0.01;
    headTurn = smooth((on - 0.2) / 0.1) * 50 * DEG;
  } else if (moment.part === 'through') {
    shoulders = (10 + 105 * sine(on)) * DEG;
    hips = (35 + 55 * sine(on)) * DEG;
    lean = (35 - 28 * smooth(on)) * DEG;
    shift = -0.06 - 0.1 * smooth(on);
    high = 0.868 + 0.05 * smooth(on);
    heel = smooth(on * 1.3) * 70 * DEG;
    headTurn = smooth((on - 0.25) / 0.5) * 82 * DEG;
    headDown = (40 - 34 * smooth((on - 0.25) / 0.5)) * DEG;
  } else {
    // On the way down the hips are ahead of the shoulders, and open at the ball.
    const open = down ? 1 - clamp(back, 0, 1) : 0;
    shoulders = (-95 * sine(back) + 10 * open) * DEG;
    hips = (-40 * sine(back) + 35 * open) * DEG;
    shift = 0.035 * sine(back) - (down ? 0.06 * open : 0) - (down ? 0.035 * sine(back) * open : 0);
    heel = down ? smooth(open * 1.4 - 0.6) * 16 * DEG : 0;
  }
  // At rest after the shot the golfer stands up straight, and turned to the target after a full swing.
  const ease = (value: number, goal: number): number => value + (goal - value) * rest01;
  lean = ease(lean, 7 * DEG) + manner.slump * 13 * DEG;
  high = ease(high, 0.935);
  heel = ease(heel, Math.min(heel, 14 * DEG));
  if (!hold.putter) {
    shift = ease(shift, -0.05);
    shoulders = ease(shoulders, 72 * DEG);
    hips = ease(hips, 56 * DEG);
  }
  headTurn += (manner.turn - headTurn) * manner.look;
  headDown += (-manner.up - headDown) * manner.look;
  const swayed = hold.putter ? 0 : 1;
  const pelvisAt = v(shift + manner.waggle * 0.012, -0.1 + manner.breath * 0.004, high + manner.breath * 0.003);
  const pelvisTurn = times(turnZ(hips), turnX(-lean * 0.3));
  const spineTurn = times(turnX(-lean * 0.62), turnZ((hips + shoulders) / 2));
  // The shoulders turn about the spine, which leans: so the left shoulder comes down as it comes round.
  const rock = hold.putter ? (moment.part === 'through' ? -on : back) * 0.55 : 0;
  const chestTurn = times(times(turnX(-lean), turnY(-rock)), turnZ(shoulders * swayed));
  const spineAt = add(pelvisAt, apply(pelvisTurn, sub(rest[SPINE!]!, rest[PELVIS!]!)));
  const chestAt = add(spineAt, apply(spineTurn, sub(rest[CHEST!]!, rest[SPINE!]!)));
  const neckAt = add(chestAt, apply(chestTurn, sub(rest[NECK!]!, rest[CHEST!]!)));
  // The head keeps looking at the ball until it is gone, then up and after it.
  const headTurned = times(turnZ(headTurn), turnX(-headDown));
  const neckTurn = times(turnZ(headTurn * 0.5 + (hold.putter ? 0 : shoulders * 0.25)), turnX(-(headDown + lean) * 0.5));
  const headAt = add(neckAt, apply(neckTurn, sub(rest[HEAD!]!, rest[NECK!]!)));
  write(out.bones, PELVIS!, pelvisTurn, rest[PELVIS!]!, pelvisAt);
  write(out.bones, SPINE!, spineTurn, rest[SPINE!]!, spineAt);
  write(out.bones, CHEST!, chestTurn, rest[CHEST!]!, chestAt);
  write(out.bones, NECK!, neckTurn, rest[NECK!]!, neckAt);
  write(out.bones, HEAD!, headTurned, rest[HEAD!]!, headAt);

  // ---- The hands and the club.
  let hands: Vec3;
  let shaft: Vec3;
  let toe: Vec3;
  if (hold.putter) {
    // The hands and the putter swing as one piece below the chest.
    const angle = (moment.part === 'through' ? -on : back) * 0.95;
    const pivot = v(hands0.x, hands0.y, hands0.z + 0.52);
    const swing = turnY(-angle);
    hands = add(pivot, apply(swing, sub(hands0, pivot)));
    shaft = apply(swing, shaft0);
    toe = v(0, 1, 0);
    // Afterwards the putter hangs in front of the golfer.
    hands = lerp(hands, v(-0.04, 0.22, 0.93), rest01);
    shaft = unit(lerp(shaft, v(-0.05, 0.16, -0.98), rest01));
  } else if (moment.part === 'through') {
    const shafts: readonly Key[] = [[0, shaft0.x, shaft0.y, shaft0.z], ...SHAFT_THROUGH.slice(1)];
    const over = Math.min(on, 0.6);
    const down = (from: Vec3, high: Vec3, front: Vec3, low: Vec3): Vec3 => through([[0, from.x, from.y, from.z], [0.4, high.x, high.y, high.z], [0.7, front.x, front.y, front.z], [1, low.x, low.y, low.z]], rest01);
    const [handsHigh, handsNow] = [add(hands0, through(HANDS_THROUGH, over)), add(hands0, through(HANDS_THROUGH, on))];
    hands = down(handsNow, handsHigh, lerp(handsHigh, RESTING.hands, 0.6), RESTING.hands);
    shaft = unit(down(unit(through(shafts, on)), unit(through(shafts, over)), ...RESTING.shaft));
    toe = down(through(TOE_THROUGH, on), through(TOE_THROUGH, over), ...RESTING.toe);
  } else {
    hands = add(hands0, through(HANDS_BACK, back));
    const keys = down ? SHAFT_DOWN : SHAFT_BACK;
    shaft = unit(through([[0, shaft0.x, shaft0.y, shaft0.z], ...keys.slice(1)], back));
    toe = through(TOE_BACK, back);
  }
  hands = add(hands, v(shift * 0.5, 0, 0));
  const cheer = smooth(manner.cheer);
  if (cheer > 0) {
    const up = (from: Vec3, front: Vec3, high: Vec3): Vec3 => through([[0, from.x, from.y, from.z], [0.5, front.x, front.y, front.z], [1, high.x, high.y, high.z]], cheer);
    hands = up(hands, ...CHEERING.hands);
    shaft = unit(up(shaft, ...CHEERING.shaft));
    toe = up(toe, ...CHEERING.toe);
  }

  // ---- The arms.
  const sides = [0, 1] as const;
  const collars = sides.map((side) => add(chestAt, apply(chestTurn, sub(rest[CLAVICLE! + side]!, rest[CHEST!]!))));
  const shouldersAt = sides.map((side) => add(collars[side]!, apply(chestTurn, sub(rest[ARM! + side]!, rest[CLAVICLE! + side]!))));
  const armLength = (skeleton.upperArm + skeleton.forearm) * 0.985;
  const gripOf = (side: number, top: Vec3): Vec3 => add(top, scale(shaft, side === 0 ? 0.045 : 0.125));
  const neckline = scale(add(shouldersAt[0]!, shouldersAt[1]!), 0.5);
  /** Which way the hands lie on the club, for a place of its top: both the same, palm to palm. */
  const handsOn = (top: Vec3): { dir: Vec3; thumb: Vec3; palm: Vec3 } => {
    const flat = (a: Vec3): Vec3 => sub(a, scale(shaft, dot(a, shaft)));
    // The hands come to the shaft from the side of the arms. Near the ball the arms and the shaft are almost
    // one line, which has no side: there the club face says it.
    const arms = flat(unit(sub(gripOf(1, top), neckline)));
    const line = 1 - smooth((size(arms) - 0.35) / 0.45);
    const out = unit(sub(arms, scale(unit(flat(toe)), 0.6 * line)));
    return { dir: add(scale(shaft, GRIP.cos), scale(out, GRIP.sin)), thumb: sub(scale(shaft, GRIP.sin), scale(out, GRIP.cos)), palm: cross(out, shaft) };
  };
  let held = handsOn(hands);
  // From the grip back to the wrist: the shaft lies in front of the palm. The left palm looks away from the target, the right one toward it.
  const wristFor = (side: number, grip: Vec3): Vec3 => sub(grip, add(scale(held.dir, GRIP.along), scale(held.palm, side === 0 ? GRIP.above : -GRIP.above)));
  // A shoulder comes forward for an arm that is too short, as far as a collarbone turns.
  for (const side of sides) {
    const collar = collars[side]!;
    const wrist = wristFor(side, gripOf(side, hands));
    const from = sub(shouldersAt[side]!, collar);
    const hinge = cross(from, sub(wrist, collar));
    const short = size(sub(wrist, shouldersAt[side]!)) - armLength;
    const angle = MOST_COLLAR * smooth((short + 0.03) / 0.09);
    const goal = add(scale(from, Math.cos(angle)), scale(cross(unit(hinge), from), Math.sin(angle)));
    const turned = between(frameOf(from, hinge), frameOf(goal, hinge));
    write(out.bones, CLAVICLE! + side, times(turned, chestTurn), rest[CLAVICLE! + side]!, collar);
    shouldersAt[side] = add(collar, goal);
  }
  /** The club head slides along the ground where the swing would take it below: the shaft lies flatter there. */
  const overGround = (): void => {
    const low = (HEAD_LOW - hands.z) / hold.length;
    if (shaft.z >= low) return;
    const flat = Math.sqrt((1 - low * low) / (shaft.x * shaft.x + shaft.y * shaft.y));
    shaft = v(shaft.x * flat, shaft.y * flat, low);
    held = handsOn(hands);
  };
  // Where an arm cannot reach the club, the club comes to it. The left arm has the last word: that hand never lets go.
  const holding = [1, 1 - smooth(cheer * 4)] as const;
  for (let i = 0; i < 6; i += 1) {
    overGround();
    for (const side of [1, 0] as const) {
      const wrist = wristFor(side, gripOf(side, hands));
      const short = size(sub(wrist, shouldersAt[side]!)) - armLength;
      if (short <= 0) continue;
      hands = add(hands, scale(unit(sub(shouldersAt[side]!, wrist)), (short + 0.0005) * holding[side]));
      held = handsOn(hands);
    }
  }
  if (moment.part !== 'through' && !hold.putter && back < 0.02) {
    // At the ball the club head must be where the ball is, whatever the body has done.
    shaft = unit(sub(headAtBall, hands));
    held = handsOn(hands);
  }
  for (const side of sides) {
    const grip = gripOf(side, hands);
    const loose = side === 1 ? cheer : 0;
    // A hand that has let go hangs beside the leg.
    const wrist = lerp(wristFor(side, grip), add(shouldersAt[side]!, v(0.1, 0.1, -0.5)), loose);
    // The left elbow points down and at the target, the right one down and behind.
    const pole = apply(chestTurn, side === 0 ? v(-0.5, -0.25, -0.8) : v(0.45, -0.5, -0.75));
    const arm = bend(shouldersAt[side]!, wrist, skeleton.upperArm, skeleton.forearm, pole);
    const upper = sub(arm.middle, shouldersAt[side]!);
    const lower = sub(arm.end, arm.middle);
    const hinge = cross(upper, lower);
    const upperTurn = between(skeleton.frames[ARM! + side]!, frameOf(upper, hinge));
    const lowerTurn = between(skeleton.frames[FOREARM! + side]!, frameOf(lower, hinge));
    write(out.bones, ARM! + side, upperTurn, rest[ARM! + side]!, shouldersAt[side]!);
    write(out.bones, FOREARM! + side, lowerTurn, rest[FOREARM! + side]!, arm.middle);
    // It goes on straight from the arm, with the thumb to the front.
    const handTurn = between(skeleton.frames[HAND! + side]!, frameOf(lerp(held.dir, unit(lower), loose), lerp(held.thumb, v(-0.4, 1, 0), loose)));
    write(out.bones, HAND! + side, handTurn, rest[HAND! + side]!, arm.end);
    out.wrists[side] = arm.end;
    out.grips[side] = wrist;
  }
  out.club.grip = hands;
  out.club.shaft = shaft;
  out.club.toe = unit(sub(toe, scale(shaft, dot(toe, shaft))));
  out.club.head = add(hands, scale(shaft, hold.length));

  // ---- The legs: the feet stay where they are, the right heel comes up at the finish.
  for (const side of sides) {
    const sign = side === 0 ? -1 : 1;
    const flare = sign * (hold.putter ? 6 : 16) * DEG;
    const hip = add(pelvisAt, apply(pelvisTurn, sub(rest[THIGH! + side]!, rest[PELVIS!]!)));
    const lift = side === 1 ? heel : 0;
    // The foot turns out, and the right one goes up on its toes and round toward the target.
    const footTurn = times(turnZ(-flare + (side === 1 ? lift * 0.85 : 0)), turnX(-lift));
    const toesRest = rest[TOES! + side]!;
    const fromToes = sub(rest[FOOT! + side]!, toesRest);
    const toesAt = add(v(sign * hold.stance, 0, toesRest.z), apply(turnZ(-flare), v(0, toesRest.y - rest[FOOT! + side]!.y, 0)));
    const ankle = add(toesAt, apply(footTurn, fromToes));
    const pole = apply(turnZ(hips * 0.6), v(sign * 0.22, 1, 0.1));
    const leg = bend(hip, ankle, skeleton.thigh, skeleton.shin, pole);
    const upper = sub(leg.middle, hip);
    const lower = sub(leg.end, leg.middle);
    // The knee bends about the line across both bones: it points to the model's left for a knee that is bent forward.
    const hinge = cross(upper, lower);
    write(out.bones, THIGH! + side, between(skeleton.frames[THIGH! + side]!, frameOf(upper, hinge)), rest[THIGH! + side]!, hip);
    write(out.bones, SHIN! + side, between(skeleton.frames[SHIN! + side]!, frameOf(lower, hinge)), rest[SHIN! + side]!, leg.middle);
    // The foot is where it stands, even when the leg is a little too short to reach it.
    write(out.bones, FOOT! + side, footTurn, rest[FOOT! + side]!, ankle);
    write(out.bones, TOES! + side, times(turnZ(-flare + (side === 1 ? lift * 0.85 : 0)), IDENTITY), toesRest, toesAt);
  }
  return out;
}

export { lerp as mixVec };
