/**
 * How the rider holds themself: the place and the turn of every bone, worked out from what they are doing.
 *
 * The feet are exact, they are strapped to the board. Everything above them follows on springs: the hips sink
 * when the board comes down, the shoulders open into the turn, the arms go out for balance and the head looks
 * where the ride goes. Knees and elbows are where the length of the limbs puts them. All of it is built on the
 * board, so when the board turns over in the air, the rider does too. In a fall they are a rag doll, see `fall.ts`.
 *
 * Names: `F` is the side of the body at the nose of the board, `B` the one at its tail. A regular rider has the
 * left foot in front.
 */
import { groundAt, type Ground, type Spot } from '../world/ground';
import { UP, add, addScaled, cross, dot, lerp, normalize, reject, rotateAround, scale, sub, type Vec3 } from '../math/vec';
import { clamp, mix } from '../math/numbers';
import { BONES, DUCK, HEEL, JOINTS, SOLE, STANCE, type Joint } from './bones';
import { ANKLE as FALL_ANKLE, ELBOW, HIP, HIPS, KNEE, NAPE, SHOULDER, SKULL, WRIST, boardOf, createFall, placesOf, stepFall, type Fall } from './fall';
import type { Pose } from './pose';

const [PELVIS, CHEST, NECK, HEAD, ARM_L, , , ARM_R, , , THIGH_L, , , THIGH_R] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] as const;
/** The board comes after the bones. */
export const BOARD = BONES.length;
/** Each bone takes three rows of four numbers: how it is turned, and in the fourth column where it is. */
export const ROWS = 12;

const joint = (name: Joint): Vec3 => ({ x: JOINTS[name][0], y: JOINTS[name][1], z: JOINTS[name][2] });
const AT: Vec3[] = BONES.map(joint);

/** Which way a bone points, and the axis it bends about. */
interface Frame {
  dir: Vec3;
  hinge: Vec3;
  third: Vec3;
}

/** Where the axes of the model point to now: its right, its front and its top. */
export interface Turn {
  x: Vec3;
  y: Vec3;
  z: Vec3;
}

function frameOf(dir: Vec3, hinge: Vec3): Frame {
  const along = normalize(dir);
  const across = normalize(reject(hinge, along));
  return { dir: along, hinge: across, third: cross(along, across) };
}

const FRAMES: (Frame | null)[] = BONES.map(() => null);
const FRONT: Vec3 = { x: 0, y: 1, z: 0 };
const LEFT: Vec3 = { x: -1, y: 0, z: 0 };
for (const [arm, thigh] of [[ARM_L, THIGH_L], [ARM_R, THIGH_R]] as const) {
  const upper = sub(AT[arm + 1]!, AT[arm]!);
  const lower = sub(AT[arm + 2]!, AT[arm + 1]!);
  FRAMES[arm] = frameOf(upper, cross(upper, FRONT));
  FRAMES[arm + 1] = frameOf(lower, cross(lower, FRONT));
  FRAMES[arm + 2] = FRAMES[arm + 1]!;
  FRAMES[thigh] = frameOf(sub(AT[thigh + 1]!, AT[thigh]!), LEFT);
  FRAMES[thigh + 1] = frameOf(sub(AT[thigh + 2]!, AT[thigh + 1]!), LEFT);
  FRAMES[thigh + 2] = frameOf(FRONT, UP);
}

const length = (from: Joint, to: Joint): number => Math.hypot(JOINTS[to][0] - JOINTS[from][0], JOINTS[to][1] - JOINTS[from][1], JOINTS[to][2] - JOINTS[from][2]);
const UPPER = length('armL', 'foreL');
const FORE = length('foreL', 'handL');
const THIGH = length('thighL', 'shinL');
const SHIN = length('shinL', 'footL');
const ANKLE = JOINTS.footL[2] - 0.014 + SOLE;

/** A number that follows its goal without passing it. */
interface Spring {
  at: number;
  speed: number;
}

const SPRINGS = [
  'height', 'dip', 'back', 'ahead', 'bow', 'bowSide', 'open', 'twist', 'lean', 'gaze', 'nod', 'edge',
  'reachF', 'sideF', 'raiseF', 'reachB', 'sideB', 'raiseB', 'swayF', 'swayB', 'grabF', 'grabB', 'grabX', 'grabY', 'knees', 'shake',
] as const;
type SpringName = (typeof SPRINGS)[number];

export interface Body {
  /** `ROWS` numbers for each bone, and the board's after them. */
  rows: Float32Array;
  places: Vec3[];
  turns: Turn[];
  board: { place: Vec3; turn: Turn };
  springs: Record<SpringName, Spring>;
  begun: boolean;
  time: number;
  velocity: Vec3;
  /** Where everything was one picture ago, and how long ago that is: a fall goes on with this speed. */
  last: { places: Vec3[]; board: { place: Vec3; turn: Turn }; ago: number };
  fall: Fall | null;
  stance: number;
  /** Where the rider was in the last picture of a fall. */
  rest: Vec3;
  /** How the rider lay when they began to get up, and the seconds since then. */
  rise: { time: number; places: Vec3[]; turns: Turn[]; board: { place: Vec3; turn: Turn }; from: Vec3 } | null;
}

const ORIGIN: Vec3 = { x: 0, y: 0, z: 0 };
const STRAIGHT: Turn = { x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 }, z: { x: 0, y: 0, z: 1 } };

export function createBody(): Body {
  return {
    rows: new Float32Array((BONES.length + 1) * ROWS),
    places: BONES.map(() => ORIGIN),
    turns: BONES.map(() => STRAIGHT),
    board: { place: ORIGIN, turn: STRAIGHT },
    springs: Object.fromEntries(SPRINGS.map((name) => [name, { at: 0, speed: 0 }])) as Record<SpringName, Spring>,
    begun: false,
    time: 0,
    velocity: ORIGIN,
    last: { places: BONES.map(() => ORIGIN), board: { place: ORIGIN, turn: STRAIGHT }, ago: 0 },
    fall: null,
    stance: 1,
    rest: ORIGIN,
    rise: null,
  };
}

/** Moves a spring on. This is the exact way of a spring that just does not swing, so that a slow phone does the same as a fast one. */
export function follow(spring: Spring, goal: number, rate: number, dt: number): number {
  const off = spring.at - goal;
  const push = (spring.speed + rate * off) * dt;
  const fade = Math.exp(-rate * dt);
  spring.at = goal + (off + push) * fade;
  spring.speed = (spring.speed - rate * push) * fade;
  return spring.at;
}

/** Puts a spring where it wants to be. */
export function rest(spring: Spring, goal: number): number {
  spring.at = goal;
  spring.speed = 0;
  return goal;
}

/** `a + b * kb + c * kc + d * kd`. */
function sum(a: Vec3, b: Vec3, kb: number, c: Vec3 = UP, kc = 0, d: Vec3 = UP, kd = 0): Vec3 {
  return { x: a.x + b.x * kb + c.x * kc + d.x * kd, y: a.y + b.y * kb + c.y * kc + d.y * kd, z: a.z + b.z * kb + c.z * kc + d.z * kd };
}

export function turnOf(front: Vec3, top: Vec3): Turn {
  const z = normalize(top);
  const y = normalize(reject(front, z));
  return { x: cross(y, z), y, z };
}

function halfway(a: Turn, b: Turn, share: number): Turn {
  return turnOf(lerp(a.y, b.y, share), lerp(a.z, b.z, share));
}

function turned(turn: Turn, v: Vec3): Vec3 {
  return { x: turn.x.x * v.x + turn.y.x * v.y + turn.z.x * v.z, y: turn.x.y * v.x + turn.y.y * v.y + turn.z.y * v.z, z: turn.x.z * v.x + turn.y.z * v.y + turn.z.z * v.z };
}

function write(out: Float32Array, at: number, { x, y, z }: Turn, place: Vec3, rest: Vec3): void {
  out[at] = x.x;
  out[at + 1] = y.x;
  out[at + 2] = z.x;
  out[at + 3] = place.x - (x.x * rest.x + y.x * rest.y + z.x * rest.z);
  out[at + 4] = x.y;
  out[at + 5] = y.y;
  out[at + 6] = z.y;
  out[at + 7] = place.y - (x.y * rest.x + y.y * rest.y + z.y * rest.z);
  out[at + 8] = x.z;
  out[at + 9] = y.z;
  out[at + 10] = z.z;
  out[at + 11] = place.z - (x.z * rest.x + y.z * rest.y + z.z * rest.z);
}

export function setBone(body: Body, bone: number, turn: Turn, place: Vec3): void {
  body.places[bone] = place;
  body.turns[bone] = turn;
  write(body.rows, bone * ROWS, turn, place, AT[bone]!);
}

/** Puts a bone of a limb somewhere: it points along `dir` and bends about `hinge`. */
function setLimb(body: Body, bone: number, dir: Vec3, hinge: Vec3, place: Vec3): void {
  const rest = FRAMES[bone]!;
  const now = frameOf(dir, hinge);
  const axis = (k: 'x' | 'y' | 'z'): Vec3 => sum(scale(now.dir, rest.dir[k]), now.hinge, rest.hinge[k], now.third, rest.third[k]);
  setBone(body, bone, { x: axis('x'), y: axis('y'), z: axis('z') }, place);
}

export function setBoard(body: Body, turn: Turn, place: Vec3): void {
  body.board = { place, turn };
  write(body.rows, BOARD * ROWS, turn, place, ORIGIN);
}

/** From the beginning of one bone to that of another, in a body that is turned like `turn`. */
const rise = (bone: number, from: number, turn: Turn): Vec3 => turned(turn, sub(AT[bone]!, AT[from]!));

/** The knee between hip and ankle, or the elbow between shoulder and wrist. `toward` is where it points. */
function middleJoint(from: Vec3, to: Vec3, upper: number, lower: number, toward: Vec3): Vec3 {
  const way = sub(to, from);
  const far = clamp(Math.hypot(way.x, way.y, way.z), Math.abs(upper - lower) + 0.01, upper + lower - 0.0008);
  const dir = normalize(way);
  const along = (upper * upper - lower * lower + far * far) / (2 * far);
  const out = Math.sqrt(Math.max(0, upper * upper - along * along));
  return sum(from, dir, along, normalize(reject(toward, dir)), out);
}

function setLeg(body: Body, thigh: number, hip: Vec3, ankle: Vec3, toes: Vec3, top: Vec3, toward: Vec3): void {
  const knee = middleJoint(hip, ankle, THIGH, SHIN, toward);
  const upper = normalize(sub(knee, hip));
  const lower = normalize(sub(ankle, knee));
  const hinge = normalize(sum(cross(upper, lower), cross(toward, add(upper, lower)), 0.12));
  setLimb(body, thigh, upper, hinge, hip);
  setLimb(body, thigh + 1, lower, hinge, knee);
  setLimb(body, thigh + 2, toes, top, ankle);
}

function setArm(body: Body, arm: number, shoulder: Vec3, wrist: Vec3, elbowOut: Vec3, front: Vec3): void {
  const elbow = middleJoint(shoulder, wrist, UPPER, FORE, elbowOut);
  const upper = normalize(sub(elbow, shoulder));
  const lower = normalize(sub(wrist, elbow));
  const hinge = normalize(sum(cross(upper, lower), cross(add(upper, lower), front), 0.06));
  setLimb(body, arm, upper, hinge, shoulder);
  setLimb(body, arm + 1, lower, hinge, elbow);
  setLimb(body, arm + 2, lower, hinge, addScaled(elbow, lower, FORE));
}

/** Where a hand holds the board for each grab: along it (1 is the nose), across it (1 is the toe edge), and which hand. */
const HOLDS: Record<string, { along: number; across: number; front: boolean; back: number; bow: number }> = {
  Indy: { along: -0.02, across: 0.15, front: false, back: -0.02, bow: 0.95 },
  Melon: { along: 0.06, across: -0.15, front: true, back: -0.05, bow: 0.55 },
  Method: { along: 0.16, across: -0.16, front: true, back: 0.12, bow: -0.15 },
  Mute: { along: 0.03, across: 0.15, front: true, back: -0.02, bow: 0.95 },
  Stalefish: { along: -0.12, across: -0.16, front: false, back: -0.06, bow: 0.5 },
  Nose: { along: 0.68, across: 0.02, front: true, back: -0.02, bow: 0.85 },
  Tail: { along: -0.68, across: 0.0, front: false, back: -0.02, bow: 0.6 },
};

// ---------------------------------------------------------------------------
// A fall, and up again

/** The middle of the head is this far over the joint that it nods on. */
const SKULL_RISE = 0.1;
/** The points of the board that a fall moves: this far along and across from its middle. */
const [LONG, WIDE] = [0.6, 0.12];
const CORNERS = [[-WIDE, -LONG], [WIDE, -LONG], [-WIDE, LONG], [WIDE, LONG]] as const;
/** Seconds from the snow back onto the feet. */
const RISE_TIME = 0.55;
/** The bones at the points of a fall, in its order. The first three are the trunk. */
const FALL_BONES = [PELVIS, NECK, HEAD, THIGH_L, THIGH_R, ARM_L, ARM_R, ARM_L + 1, ARM_R + 1, ARM_L + 2, ARM_R + 2, THIGH_L + 1, THIGH_R + 1, THIGH_L + 2, THIGH_R + 2];

const pointsOf = (places: readonly Vec3[], top: Vec3): Vec3[] => FALL_BONES.map((bone) => (bone === HEAD ? addScaled(places[bone]!, top, SKULL_RISE) : places[bone]!));
const cornersOf = ({ place, turn }: { place: Vec3; turn: Turn }): Vec3[] => CORNERS.map(([x, y]) => sum(place, turn.x, x, turn.y, y));

/** Everything goes on the way it was moving: the turn of a flip goes on in the fall. */
function beginFall(body: Body, pose: Pose): Fall {
  const { last } = body;
  const now = [...pointsOf(body.places, body.turns[HEAD]!.z), ...cornersOf(body.board)];
  const before = [...pointsOf(last.places, body.turns[HEAD]!.z), ...cornersOf(last.board)];
  const known = last.ago > 0.001;
  const low = Math.min(...now.map(({ z }) => z));
  const speeds = now.map((place, i) => {
    const own = known ? scale(sub(place, before[i]!), 1 / last.ago) : body.velocity;
    // The board is stopped by the snow, the head goes on.
    const over = clamp((place.z - low) / 1.4, 0, 1);
    const share = 0.5 + 0.62 * over;
    return { x: mix(pose.vx * share, own.x, 0.35), y: mix(pose.vy * share, own.y, 0.35), z: clamp(own.z, -4, 5) + 0.9 };
  });
  return createFall(now, [...pointsOf(AT, UP), ...CORNERS.map(([x, y]) => ({ x, y, z: 0 }))], speeds);
}

/** Puts the bones where the points of the fall are. */
function lie(body: Body, fall: Fall): void {
  const p = placesOf(fall);
  const top = normalize(sub(p[NAPE]!, p[HIPS]!));
  const turnTo = (pair: number): Turn => turnOf(cross(top, sub(p[pair + 1]!, p[pair]!)), top);
  const pelvisTurn = turnTo(HIP);
  const chestTurn = turnTo(SHOULDER);
  const headTurn = turnOf(chestTurn.y, sub(p[SKULL]!, p[NAPE]!));
  const pelvis = p[HIPS]!;
  const chest = add(pelvis, rise(CHEST, PELVIS, halfway(pelvisTurn, chestTurn, 0.35)));
  const neckTurn = halfway(chestTurn, headTurn, 0.4);
  const neck = add(chest, rise(NECK, CHEST, chestTurn));
  setBone(body, PELVIS, pelvisTurn, pelvis);
  setBone(body, CHEST, chestTurn, chest);
  setBone(body, NECK, neckTurn, neck);
  setBone(body, HEAD, headTurn, add(neck, rise(HEAD, NECK, neckTurn)));
  for (const [side, arm, leg] of [[0, ARM_L, THIGH_L], [1, ARM_R, THIGH_R]] as const) {
    // A limb that is nearly straight still has a way to bend: elbows back, knees to the front.
    const upperArm = normalize(sub(p[ELBOW + side]!, p[SHOULDER + side]!));
    const forearm = normalize(sub(p[WRIST + side]!, p[ELBOW + side]!));
    const armHinge = normalize(sum(cross(upperArm, forearm), cross(add(upperArm, forearm), chestTurn.y), 0.08));
    const shoulder = add(chest, rise(arm, CHEST, chestTurn));
    const elbow = addScaled(shoulder, upperArm, UPPER);
    setLimb(body, arm, upperArm, armHinge, shoulder);
    setLimb(body, arm + 1, forearm, armHinge, elbow);
    setLimb(body, arm + 2, forearm, armHinge, addScaled(elbow, forearm, FORE));
    const thigh = normalize(sub(p[KNEE + side]!, p[HIP + side]!));
    const shin = normalize(sub(p[FALL_ANKLE + side]!, p[KNEE + side]!));
    const legHinge = normalize(sum(cross(thigh, shin), cross(pelvisTurn.y, add(thigh, shin)), 0.12));
    const hip = add(pelvis, rise(leg, PELVIS, pelvisTurn));
    const knee = addScaled(hip, thigh, THIGH);
    setLimb(body, leg, thigh, legHinge, hip);
    setLimb(body, leg + 1, shin, legHinge, knee);
  }
  const [a, b, c, d] = boardOf(p) as [Vec3, Vec3, Vec3, Vec3];
  const nose = normalize(sub(add(c, d), add(a, b)));
  const across = sub(add(b, d), add(a, c));
  const boardTurn = turnOf(nose, cross(across, nose));
  const place = scale(add(add(a, b), add(c, d)), 0.25);
  setBoard(body, boardTurn, place);
  // The boots are strapped on.
  const front = body.stance > 0 ? 0 : 1;
  const toe = scale(cross(nose, boardTurn.z), body.stance);
  for (const side of [0, 1]) {
    const end = side === front ? 1 : -1;
    const duck = side === front ? DUCK[0] : DUCK[1];
    const pointed = normalize(sum(scale(toe, Math.cos(duck)), nose, Math.sin(duck) * end));
    setLimb(body, (side === 0 ? THIGH_L : THIGH_R) + 2, pointed, boardTurn.z, sum(sum(place, nose, STANCE * end), boardTurn.z, ANKLE, toe, -HEEL));
  }
}

/** From how the rider lay to how they ride now. */
function getUp(body: Body, here: Vec3, dt: number): void {
  const was = body.rise!;
  was.time += dt;
  const t = was.time / RISE_TIME;
  if (t >= 1) {
    body.rise = null;
    return;
  }
  const share = t * t * (3 - 2 * t);
  const on = sub(here, was.from);
  for (let bone = 0; bone < BONES.length; bone += 1) setBone(body, bone, halfway(was.turns[bone]!, body.turns[bone]!, share), lerp(add(was.places[bone]!, on), body.places[bone]!, share));
  setBoard(body, halfway(was.board.turn, body.board.turn, share), lerp(add(was.board.place, on), body.board.place, share));
}

/** How far the hips are from where the ride goes on: in a fall the body tumbles beside it, and it comes back while the rider gets up. */
export function strayOf({ fall, rise: up, rest }: Body): Vec3 {
  if (fall) return sub(fall.at[HIPS]!, rest);
  if (!up) return ORIGIN;
  const t = Math.min(1, up.time / RISE_TIME);
  return scale(sub(up.places[PELVIS]!, up.from), 1 - t * t * (3 - 2 * t));
}

/** Works out the whole body for this moment. A fall needs the snow that it is on, and so do hands that come close to it. */
export function moveBody(body: Body, pose: Pose, dt: number, ground?: Ground): void {
  const here: Vec3 = { x: pose.x, y: pose.y, z: pose.z };
  body.stance = pose.stance;
  if (pose.mode === 'fall' && ground) {
    body.fall ??= beginFall(body, pose);
    body.rise = null;
    body.begun = false;
    stepFall(body.fall, ground, pose, Math.min(dt, 0.1));
    lie(body, body.fall);
    body.last.ago = 0;
    body.rest = here;
    return;
  }
  if (body.fall) {
    body.fall = null;
    body.begun = false;
    body.rise = { time: 0, places: [...body.places], turns: [...body.turns], board: body.board, from: body.rest };
  }
  body.last = { places: [...body.places], board: body.board, ago: body.begun ? dt : 0 };
  hold(body, pose, dt, ground);
  if (body.rise) getUp(body, here, dt);
}

/** A glove is this thick: closer to the snow the hand does not get. In a deep turn it glides over it. */
const GLOVE = 0.07;
const snow: Spot = { z: 0, gx: 0, gy: 0 };

/** Lifts a place out of the snow, softly from a little above it on. */
function overSnow(ground: Ground, place: Vec3): Vec3 {
  const { z, gx, gy } = groundAt(ground, place.x, place.y, snow);
  const flat = 1 / Math.hypot(gx, gy, 1);
  const gap = (place.z - z) * flat - GLOVE;
  if (gap > 0.4) return place;
  const lift = (0.5 * (Math.sqrt(gap * gap + 0.004) - gap)) * flat;
  return { x: place.x - gx * lift, y: place.y - gy * lift, z: place.z + lift };
}

/** The body of a rider who is on the board, or flies with it. */
function hold(body: Body, pose: Pose, dt: number, ground?: Ground): void {
  const step = Math.min(dt, 0.1);
  body.time += step;
  const { springs } = body;
  const air = pose.mode === 'air';
  const nose = pose.nose;
  const up = pose.up;
  /** Where the toes point: to the right of the way for a regular rider. */
  const toe = scale(cross(nose, up), pose.stance);
  // `lean` is to the right, `into` is over the toes.
  const into = pose.lean * pose.stance;
  const go = (name: SpringName, goal: number, speed: number): number => (body.begun ? follow(springs[name], goal, speed, step) : rest(springs[name], goal));

  // ---- What the snow does to the board goes on in the body: it stays behind, and springs back.
  const velocity: Vec3 = { x: pose.vx, y: pose.vy, z: pose.vz };
  if (body.begun && step > 0) {
    const jolt = sub(velocity, body.velocity);
    const upward = clamp(dot(jolt, up), -9, 14);
    if (!air) springs.dip.speed -= upward * 0.52;
    springs.swayF.speed -= clamp(upward, -6, 12) * 0.5;
    springs.swayB.speed -= clamp(upward, -6, 12) * 0.62;
    springs.nod.speed += clamp(upward, -4, 10) * 0.22;
  }
  body.velocity = velocity;
  const dip = clamp(go('dip', 0, 11.5), -0.34, 0.14);
  const swayF = clamp(go('swayF', 0, 9), -0.5, 0.35);
  const swayB = clamp(go('swayB', 0, 8), -0.55, 0.35);

  // ---- Goals.
  const flat = clamp(pose.speed / 26, 0, 1.2);
  const tuck = pose.tuck;
  const flipping = air ? clamp(Math.abs(pose.flipRate) / 5.5, 0, 1) : 0;
  const spinning = air ? clamp(pose.spinRate / 5, -1, 1) * pose.stance : 0;
  const hold = pose.grab ? HOLDS[pose.grab] ?? null : null;
  const held = hold ? pose.held : 0;
  const carve = clamp(Math.abs(into) / 0.9, 0, 1);
  const heels = clamp(-into / 0.9, 0, 1);
  const toes = clamp(into / 0.9, 0, 1);
  // Shortly before the snow comes the legs reach for it.
  const reach = air ? clamp(1 - pose.airLeft / 0.34, 0, 1) * (1 - flipping) : 0;

  // Nobody can stay as low in a hard turn as straight ahead.
  let height = 0.71 - 0.1 * carve - 0.2 * tuck * (1 - 0.6 * carve) + pose.push * 0.13;
  if (air) height = mix(mix(0.66, 0.44, Math.max(flipping, held)), 0.79, reach);
  height = go('height', height - 0.05 * pose.wobble, air ? 9 : 10);
  const tall = clamp(height + dip, 0.36, 0.86);
  const low = clamp((0.76 - tall) / 0.36, 0, 1);

  let back = -0.035 - 0.12 * low - 0.1 * heels + 0.055 * toes;
  if (air) back = mix(-0.04 - 0.09 * low, hold ? hold.back : 0, held);
  back = go('back', back, 9);
  const ahead = go('ahead', air ? 0.0 : clamp(-0.02 + pose.push * 0.02 + tuck * 0.06, -0.1, 0.1), 8);

  let bow = 0.3 + 0.62 * low + 0.24 * heels - 0.16 * toes + 0.25 * tuck;
  if (air) bow = mix(0.24 + 0.45 * low + 0.35 * flipping * (pose.flipRate < 0 ? 1 : 0.4), hold ? hold.bow : 0, held) - pose.arch * 0.5;
  bow = go('bow', bow, 10);
  const bowSide = go('bowSide', air ? 0.05 : 0.07 + 0.05 * flat - 0.12 * carve * 0.2, 8);

  // The shoulders open towards the way ahead, and into the turn before the board does it.
  const turning = clamp(pose.turn / 1.4, -1, 1) * pose.stance;
  const open = go('open', air ? 0.3 - 0.4 * spinning : 0.42 + 0.1 * flat - 0.3 * turning + (pose.backwards ? -0.75 : 0), 8);
  const twist = go('twist', air ? 0.22 - 0.55 * spinning : 0.3 - 0.32 * turning + (pose.backwards ? -0.55 : 0), 7);
  const lean = go('lean', air ? 0 : pose.lean, 17);
  const shake = go('shake', pose.wobble, 9);
  const wave = Math.sin(body.time * 17) * shake;

  // ---- The trunk.
  /** From the board to the middle of the body: into the turn. The board is on its edge by `pose.edge` already. */
  const steady = rotateAround(rotateAround(up, nose, lean - pose.edge), normalize(cross(nose, up)), pose.tip);
  const side = normalize(cross(nose, steady));
  const chestward = scale(side, pose.stance);
  const base: Vec3 = { x: pose.x, y: pose.y, z: pose.z };
  const pelvis = sum(base, steady, tall, chestward, back - HEEL * 0.2, nose, ahead + wave * 0.03);
  const around = (angle: number): Vec3 => sum(scale(chestward, Math.cos(angle)), nose, Math.sin(angle));
  const pelvisFront = around(open * 0.75);
  const pelvisTop = normalize(sum(steady, pelvisFront, Math.sin(bow * 0.42), nose, bowSide * 0.5));
  const pelvisTurn = turnOf(pelvisFront, pelvisTop);
  const chestFront = around(open + twist);
  const upright = rotateAround(steady, nose, -lean * 0.42);
  const chestTop = normalize(sum(scale(upright, Math.cos(bow)), chestFront, Math.sin(bow), nose, bowSide + wave * 0.16));
  const chestTurn = turnOf(chestFront, chestTop);

  // The eyes go where the ride goes; in a flip they look for the snow as soon as the neck allows it.
  const way = normalize(velocity, nose);
  const target = air ? normalize({ x: way.x, y: way.y, z: way.z - 0.35 }, nose) : normalize({ x: way.x + pose.lookX, y: way.y + pose.lookY, z: way.z + 0.08 }, nose);
  const seen = { x: dot(target, chestTurn.x), y: dot(target, chestTurn.y), z: dot(target, chestTurn.z) };
  const gaze = go('gaze', clamp(Math.atan2(seen.x, Math.max(seen.y, -0.2)), -1.15, 1.15), 9);
  const nod = go('nod', clamp(Math.asin(clamp(seen.z, -1, 1)), -0.55, 0.75) + pose.arch * 0.35, 9);
  const headFront = sum(scale(sum(scale(chestTurn.y, Math.cos(gaze)), chestTurn.x, Math.sin(gaze)), Math.cos(nod)), chestTurn.z, Math.sin(nod));
  const headTop = sum(scale(chestTurn.z, Math.cos(nod)), sum(scale(chestTurn.y, Math.cos(gaze)), chestTurn.x, Math.sin(gaze)), -Math.sin(nod), steady, 0.35);
  const headTurn = turnOf(headFront, headTop);
  const chest = add(pelvis, rise(CHEST, PELVIS, halfway(pelvisTurn, chestTurn, 0.35)));
  const neckTurn = halfway(chestTurn, headTurn, 0.4);
  const neck = add(chest, rise(NECK, CHEST, chestTurn));
  const head = add(neck, rise(HEAD, NECK, neckTurn));
  setBone(body, PELVIS, pelvisTurn, pelvis);
  setBone(body, CHEST, chestTurn, chest);
  setBone(body, NECK, neckTurn, neck);
  setBone(body, HEAD, headTurn, head);

  // ---- The board and the legs.
  const boardTurn: Turn = { x: cross(nose, up), y: nose, z: up };
  setBoard(body, boardTurn, base);
  // `F` is the left side of the body for a regular rider.
  const [frontThigh, backThigh, frontArm, backArm] = pose.stance > 0 ? [THIGH_L, THIGH_R, ARM_L, ARM_R] : [THIGH_R, THIGH_L, ARM_R, ARM_L];
  const knees = go('knees', 0.16 + 0.2 * low, 8);
  for (const [thigh, end, duck] of [[frontThigh, 1, DUCK[0]], [backThigh, -1, DUCK[1]]] as const) {
    const pointed = normalize(sum(scale(toe, Math.cos(duck)), nose, Math.sin(duck) * end));
    const ankle = sum(sum(base, nose, STANCE * end), up, ANKLE, toe, -HEEL);
    const hip = add(pelvis, rise(thigh, PELVIS, pelvisTurn));
    setLeg(body, thigh, hip, ankle, pointed, up, normalize(sum(pointed, nose, knees * end, up, 0.12)));
  }

  // ---- The arms: out along the board, the front one a little ahead of the chest.
  const spread = clamp(0.5 + 0.35 * flat + 0.3 * pose.wobble + (air ? 0.25 : 0), 0, 1);
  const calm = Math.sin(body.time * 2.1) * 0.012;
  const goalF = { reach: 0.4 + 0.1 * spread, side: 0.1 - 0.06 * toes, raise: -0.2 + 0.13 * spread + 0.1 * heels - 0.06 * toes };
  const goalB = { reach: 0.42 + 0.08 * spread, side: -0.04 + 0.08 * heels, raise: -0.24 + 0.16 * spread - 0.1 * heels + 0.14 * toes };
  if (tuck > 0) {
    goalF.reach = mix(goalF.reach, 0.3, tuck);
    goalF.side = mix(goalF.side, 0.3, tuck);
    goalB.reach = mix(goalB.reach, 0.44, tuck);
    goalB.side = mix(goalB.side, 0.02, tuck);
    goalF.raise = mix(goalF.raise, -0.3, tuck);
    goalB.raise = mix(goalB.raise, -0.26, tuck);
  }
  if (pose.calm > 0) {
    for (const goal of [goalF, goalB]) {
      goal.reach = mix(goal.reach, 0.17, pose.calm);
      goal.side = mix(goal.side, 0.12, pose.calm);
      goal.raise = mix(goal.raise, -0.46, pose.calm);
    }
  }
  if (pose.cheer > 0) {
    for (const goal of [goalF, goalB]) {
      goal.reach = mix(goal.reach, 0.24, pose.cheer);
      goal.side = mix(goal.side, 0.1, pose.cheer);
      goal.raise = mix(goal.raise, 0.46, pose.cheer);
    }
  }
  if (air) {
    // Thrown up at the start of a flip, close to the knees while it turns, wide open before the landing.
    const wide = 1 - flipping * 0.75;
    goalF.reach = mix(0.2, 0.46, wide) - 0.1 * spinning;
    goalB.reach = mix(0.2, 0.46, wide) + 0.1 * spinning;
    goalF.side = mix(0.3, 0.1, wide);
    goalB.side = mix(0.3, 0.06, wide);
    goalF.raise = mix(-0.24, 0.02 + reach * 0.12, wide) + pose.arch * 0.4;
    goalB.raise = mix(-0.24, 0.05 + reach * 0.12, wide) + pose.arch * 0.4;
  }
  const armRate = air ? 8.5 : 7;
  const reachF = go('reachF', goalF.reach, armRate);
  const sideF = go('sideF', goalF.side, armRate);
  const raiseF = go('raiseF', goalF.raise, armRate) + swayF * 0.55 + calm + wave * 0.12;
  const reachB = go('reachB', goalB.reach, armRate * 0.9);
  const sideB = go('sideB', goalB.side, armRate * 0.9);
  const raiseB = go('raiseB', goalB.raise, armRate * 0.9) + swayB * 0.55 - calm - wave * 0.12;
  const grabF = go('grabF', hold?.front ? held : 0, 12);
  const grabB = go('grabB', hold && !hold.front ? held : 0, 12);
  if (hold) {
    go('grabX', hold.along, 14);
    go('grabY', hold.across, 14);
  }
  const grip = sum(base, nose, springs.grabX.at, toe, springs.grabY.at, up, 0.03);
  for (const [arm, end, out, aside, high, grab] of [[frontArm, 1, reachF, sideF, raiseF, grabF], [backArm, -1, reachB, sideB, raiseB, grabB]] as const) {
    const shoulder = add(chest, rise(arm, CHEST, chestTurn));
    const outward = scale(chestTurn.x, arm === ARM_L ? -1 : 1);
    // Half with the shoulders, half with the board: so the arms calm the turns of the trunk.
    const along = normalize(sum(scale(outward, 0.6), nose, 0.4 * end));
    const free = sum(sum(shoulder, along, out), chestTurn.y, aside, normalize(add(steady, chestTurn.z)), high);
    const wrist = grab > 0.001 ? lerp(free, grip, grab) : air || !ground ? free : overSnow(ground, free);
    const elbowOut = normalize(sum(scale(chestTurn.y, -0.55), steady, -0.75, outward, 0.35));
    setArm(body, arm, shoulder, wrist, elbowOut, chestTurn.y);
  }
  body.begun = true;
}
