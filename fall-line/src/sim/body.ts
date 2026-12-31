/**
 * How the racer holds themself: the place and the turn of every bone, worked out from what they are doing.
 *
 * The skis are exact, they lie on the snow. Everything above them follows on springs: the hips go into the turn and
 * sink when the snow comes up, the shoulders stay calm and look out of the bend, the inner hand goes low, and on the
 * straight everything folds together behind the hands. Knees and elbows are where the length of the limbs puts them.
 * In a fall the racer is a rag doll, see `fall.ts`.
 */
import { groundAt, type Ground, type Spot } from '../world/ground';
import { UP, add, addScaled, cross, dot, lerp, normalize, reject, rotateAround, scale, sub, type Vec3 } from '../math/vec';
import { clamp, mix, step as ease } from '../math/numbers';
import { ALL, ANKLE, BONES, HEEL, JOINTS, POLE, POLE_LONG, SKI, TAIL, TIP, type Joint } from './bones';
import { ANKLE as FALL_ANKLE, ELBOW, HIP, HIPS, KNEE, NAPE, SHOULDER, SKULL, WRIST, createFall, placesOf, skiOf, stepFall, type Fall } from './fall';
import type { Pose } from './pose';

const [PELVIS, CHEST, NECK, HEAD, ARM_L, , , ARM_R, , , THIGH_L, , , THIGH_R] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] as const;
/** Each bone takes three rows of four numbers: how it is turned, and in the fourth column where it is. */
export const ROWS = 12;

const joint = (name: Joint): Vec3 => ({ x: JOINTS[name][0], y: JOINTS[name][1], z: JOINTS[name][2] });
const AT: Vec3[] = BONES.map(joint);
const ORIGIN: Vec3 = { x: 0, y: 0, z: 0 };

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

/** A number that follows its goal without passing it. */
interface Spring {
  at: number;
  speed: number;
}

/** `I` is the hand on the inside of the turn when it goes to the right: the right one. The numbers of both hands are in the frame of the chest. */
const SPRINGS = [
  'height', 'dip', 'back', 'bow', 'lean', 'counter', 'wide', 'lead', 'gaze', 'nod', 'shake', 'roll',
  'outL', 'frontL', 'upL', 'outR', 'frontR', 'upR', 'poleOutL', 'poleFrontL', 'poleUpL', 'poleOutR', 'poleFrontR', 'poleUpR', 'swing',
] as const;
type SpringName = (typeof SPRINGS)[number];

/** A thing with a place and a turn: a ski, or a pole. */
interface Held {
  place: Vec3;
  turn: Turn;
}

export interface Body {
  /** `ROWS` numbers for each bone, then for the skis and the poles. */
  rows: Float32Array;
  places: Vec3[];
  turns: Turn[];
  springs: Record<SpringName, Spring>;
  begun: boolean;
  time: number;
  velocity: Vec3;
  /** Where everything was one picture ago, and how long ago that is: a fall goes on with this speed. */
  last: { places: Vec3[]; ago: number };
  fall: Fall | null;
  /** Where the racer was in the last picture of a fall. */
  rest: Vec3;
  /** How the racer lay when they began to get up, and the seconds since then. */
  rise: { time: number; places: Vec3[]; turns: Turn[]; from: Vec3 } | null;
}

const STRAIGHT: Turn = { x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 }, z: { x: 0, y: 0, z: 1 } };

export function createBody(): Body {
  return {
    rows: new Float32Array(ALL * ROWS),
    places: Array.from({ length: ALL }, () => ORIGIN),
    turns: Array.from({ length: ALL }, () => STRAIGHT),
    springs: Object.fromEntries(SPRINGS.map((name) => [name, { at: 0, speed: 0 }])) as Record<SpringName, Spring>,
    begun: false,
    time: 0,
    velocity: ORIGIN,
    last: { places: Array.from({ length: ALL }, () => ORIGIN), ago: 0 },
    fall: null,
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

function setBone(body: Body, bone: number, turn: Turn, place: Vec3, rest: Vec3 = AT[bone] ?? ORIGIN): void {
  body.places[bone] = place;
  body.turns[bone] = turn;
  const { x, y, z } = turn;
  body.rows.set(
    [
      x.x, y.x, z.x, place.x - (x.x * rest.x + y.x * rest.y + z.x * rest.z),
      x.y, y.y, z.y, place.y - (x.y * rest.x + y.y * rest.y + z.y * rest.z),
      x.z, y.z, z.z, place.z - (x.z * rest.x + y.z * rest.y + z.z * rest.z),
    ],
    bone * ROWS,
  );
}

/** Puts a bone of a limb somewhere: it points along `dir` and bends about `hinge`. */
function setLimb(body: Body, bone: number, dir: Vec3, hinge: Vec3, place: Vec3): void {
  const rest = FRAMES[bone]!;
  const now = frameOf(dir, hinge);
  const axis = (k: 'x' | 'y' | 'z'): Vec3 => sum(scale(now.dir, rest.dir[k]), now.hinge, rest.hinge[k], now.third, rest.third[k]);
  setBone(body, bone, { x: axis('x'), y: axis('y'), z: axis('z') }, place);
}

/** From the beginning of one bone to that of another, in a body that is turned like `turn`. */
const riseOf = (bone: number, from: number, turn: Turn): Vec3 => turned(turn, sub(AT[bone]!, AT[from]!));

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

/** Puts an arm where its hand is, and the pole into the hand. */
function setArm(body: Body, arm: number, shoulder: Vec3, wrist: Vec3, elbowOut: Vec3, front: Vec3, pole: Vec3): void {
  const elbow = middleJoint(shoulder, wrist, UPPER, FORE, elbowOut);
  const upper = normalize(sub(elbow, shoulder));
  const lower = normalize(sub(wrist, elbow));
  const hinge = normalize(sum(cross(upper, lower), cross(add(upper, lower), front), 0.06));
  setLimb(body, arm, upper, hinge, shoulder);
  setLimb(body, arm + 1, lower, hinge, elbow);
  const hand = addScaled(elbow, lower, FORE);
  setLimb(body, arm + 2, lower, hinge, hand);
  setPole(body, arm === ARM_L ? 0 : 1, addScaled(hand, lower, 0.055), pole, front);
}

/** A pole hangs from its grip: the model of it goes down from the origin. */
function setPole(body: Body, side: number, grip: Vec3, down: Vec3, front: Vec3): void {
  setBone(body, POLE + side, turnOf(sum(front, UP, 0.02), scale(down, -1)), grip, ORIGIN);
}

// ---------------------------------------------------------------------------
// A fall, and up again

/** The middle of the head is this far over the joint that it nods on. */
const SKULL_RISE = 0.1;
/** The third point of a ski is this far over it. */
const SKI_TOP = 0.16;
/** Seconds from the snow back onto the skis. */
const RISE_TIME = 0.6;
/** The bones at the points of a fall, in its order. The first three are the trunk. */
const FALL_BONES = [PELVIS, NECK, HEAD, THIGH_L, THIGH_R, ARM_L, ARM_R, ARM_L + 1, ARM_R + 1, ARM_L + 2, ARM_R + 2, THIGH_L + 1, THIGH_R + 1, THIGH_L + 2, THIGH_R + 2];

const pointsOf = (places: readonly Vec3[], top: Vec3): Vec3[] => FALL_BONES.map((bone) => (bone === HEAD ? addScaled(places[bone]!, top, SKULL_RISE) : places[bone]!));
const skiPoints = (places: readonly Vec3[], turns: readonly Turn[]): Vec3[] => [0, 1].flatMap((side) => {
  const [place, turn] = [places[SKI + side]!, turns[SKI + side]!];
  return [addScaled(place, turn.y, TAIL), addScaled(place, turn.y, TIP), addScaled(place, turn.z, SKI_TOP)];
});

/** Everything goes on the way it was moving, the skis a little to the sides. */
function beginFall(body: Body, pose: Pose): Fall {
  const { last } = body;
  const now = [...pointsOf(body.places, body.turns[HEAD]!.z), ...skiPoints(body.places, body.turns)];
  const before = [...pointsOf(last.places, body.turns[HEAD]!.z), ...skiPoints(last.places, body.turns)];
  const known = last.ago > 0.001;
  const low = Math.min(...now.map(({ z }) => z));
  const right = cross(pose.way, pose.up);
  const count = FALL_BONES.length;
  const speeds = now.map((place, i) => {
    const own = known ? scale(sub(place, before[i]!), 1 / last.ago) : body.velocity;
    if (i >= count) {
      // The bindings open: one ski goes left, one goes right, and both turn over.
      const hand = i < count + 3 ? -1 : 1;
      const end = (i - count) % 3 === 1 ? 1 : (i - count) % 3 === 0 ? -1 : 0;
      return { x: pose.vx * 0.8 + right.x * hand * (2.2 + end * 2.6), y: pose.vy * 0.8 + right.y * hand * (2.2 + end * 2.6), z: clamp(own.z, -4, 5) + 2.6 + end * 2.2 * hand };
    }
    // The legs are stopped by the snow, the head goes on.
    const over = clamp((place.z - low) / 1.4, 0, 1);
    const share = 0.5 + 0.62 * over;
    return { x: mix(pose.vx * share, own.x, 0.35), y: mix(pose.vy * share, own.y, 0.35), z: clamp(own.z, -4, 5) + 0.9 };
  });
  return createFall(now, [...pointsOf(AT, UP), ...now.slice(count)], speeds);
}

/** Puts the bones where the points of the fall are. */
function lie(body: Body, fall: Fall, ground: Ground): void {
  const p = placesOf(fall);
  const top = normalize(sub(p[NAPE]!, p[HIPS]!));
  const turnTo = (pair: number): Turn => turnOf(cross(top, sub(p[pair + 1]!, p[pair]!)), top);
  const pelvisTurn = turnTo(HIP);
  const chestTurn = turnTo(SHOULDER);
  const headTurn = turnOf(chestTurn.y, sub(p[SKULL]!, p[NAPE]!));
  const pelvis = p[HIPS]!;
  const chest = add(pelvis, riseOf(CHEST, PELVIS, halfway(pelvisTurn, chestTurn, 0.35)));
  const neckTurn = halfway(chestTurn, headTurn, 0.4);
  const neck = add(chest, riseOf(NECK, CHEST, chestTurn));
  setBone(body, PELVIS, pelvisTurn, pelvis);
  setBone(body, CHEST, chestTurn, chest);
  setBone(body, NECK, neckTurn, neck);
  setBone(body, HEAD, headTurn, add(neck, riseOf(HEAD, NECK, neckTurn)));
  for (const [side, arm, leg] of [[0, ARM_L, THIGH_L], [1, ARM_R, THIGH_R]] as const) {
    // A limb that is nearly straight still has a way to bend: elbows back, knees to the front.
    const upperArm = normalize(sub(p[ELBOW + side]!, p[SHOULDER + side]!));
    const forearm = normalize(sub(p[WRIST + side]!, p[ELBOW + side]!));
    const armHinge = normalize(sum(cross(upperArm, forearm), cross(add(upperArm, forearm), chestTurn.y), 0.08));
    const shoulder = add(chest, riseOf(arm, CHEST, chestTurn));
    const elbow = addScaled(shoulder, upperArm, UPPER);
    setLimb(body, arm, upperArm, armHinge, shoulder);
    setLimb(body, arm + 1, forearm, armHinge, elbow);
    const hand = addScaled(elbow, forearm, FORE);
    setLimb(body, arm + 2, forearm, armHinge, hand);
    // The pole hangs on its strap and is dragged along, on the snow and not in it.
    const grip = addScaled(hand, forearm, 0.055);
    const was = scale(body.turns[POLE + side]!.z, -1);
    let point = addScaled(grip, normalize(sum(was, UP, -0.12, forearm, 0.04)), POLE_LONG);
    const floor = groundAt(ground, point.x, point.y, snow).z + 0.03;
    if (point.z < floor) point = { ...point, z: floor };
    setPole(body, side, grip, normalize(sub(point, grip)), chestTurn.y);
    const thigh = normalize(sub(p[KNEE + side]!, p[HIP + side]!));
    const shin = normalize(sub(p[FALL_ANKLE + side]!, p[KNEE + side]!));
    const legHinge = normalize(sum(cross(thigh, shin), cross(pelvisTurn.y, add(thigh, shin)), 0.12));
    const hip = add(pelvis, riseOf(leg, PELVIS, pelvisTurn));
    const knee = addScaled(hip, thigh, THIGH);
    setLimb(body, leg, thigh, legHinge, hip);
    setLimb(body, leg + 1, shin, legHinge, knee);
    // The boot stands across the shin.
    const toes = normalize(reject(sum(cross(legHinge, shin), pelvisTurn.y, 0.05), shin));
    setLimb(body, leg + 2, toes, scale(shin, -1), addScaled(knee, shin, SHIN));
    const [tail, tip, over] = skiOf(p, side) as [Vec3, Vec3, Vec3];
    const place = addScaled(tail, normalize(sub(tip, tail)), -TAIL);
    setBone(body, SKI + side, turnOf(sub(tip, tail), sub(over, place)), place, ORIGIN);
  }
}

/** From how the racer lay to how they ride now. */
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
  for (let bone = 0; bone < ALL; bone += 1) setBone(body, bone, halfway(was.turns[bone]!, body.turns[bone]!, share), lerp(add(was.places[bone]!, on), body.places[bone]!, share), AT[bone] ?? ORIGIN);
}

/** How far the hips are from where the ride goes on: in a fall the body tumbles beside it, and it comes back while the racer gets up. */
export function strayOf({ fall, rise, rest }: Body): Vec3 {
  if (fall) return sub(fall.at[HIPS]!, rest);
  if (!rise) return ORIGIN;
  const t = Math.min(1, rise.time / RISE_TIME);
  return scale(sub(rise.places[PELVIS]!, rise.from), 1 - t * t * (3 - 2 * t));
}

/** Works out the whole body for this moment. A fall needs the snow that it is on, and so do hands that come close to it. */
export function moveBody(body: Body, pose: Pose, dt: number, ground: Ground): void {
  const here: Vec3 = { x: pose.x, y: pose.y, z: pose.z };
  if (pose.mode === 'fall') {
    body.fall ??= beginFall(body, pose);
    body.rise = null;
    body.begun = false;
    stepFall(body.fall, ground, pose, Math.min(dt, 0.1));
    lie(body, body.fall, ground);
    body.last.ago = 0;
    body.rest = here;
    return;
  }
  if (body.fall) {
    body.fall = null;
    body.begun = false;
    body.rise = { time: 0, places: [...body.places], turns: [...body.turns], from: body.rest };
  }
  body.last = { places: [...body.places], ago: body.begun ? dt : 0 };
  hold(body, pose, dt, ground);
  if (body.rise) getUp(body, here, dt);
}

/** A glove is this thick: closer to the snow the hand does not get. In a deep turn it glides over it. */
const GLOVE = 0.075;
const snow: Spot = { z: 0, gx: 0, gy: 0 };

/** Lifts a place out of the snow, softly from a little above it on. */
function overSnow(ground: Ground, place: Vec3, thick = GLOVE): Vec3 {
  const { z, gx, gy } = groundAt(ground, place.x, place.y, snow);
  const flat = 1 / Math.hypot(gx, gy, 1);
  const gap = (place.z - z) * flat - thick;
  if (gap > 0.4) return place;
  const lift = (0.5 * (Math.sqrt(gap * gap + 0.002) - gap)) * flat;
  return { x: place.x - gx * lift, y: place.y - gy * lift, z: place.z + lift };
}

/** Where a hand is, seen from its shoulder, and where its pole points: to the outside, to the front, and up. */
interface Reach {
  out: number;
  front: number;
  up: number;
  poleOut: number;
  poleFront: number;
  poleUp: number;
}

const reachOf = (out: number, front: number, up: number, poleOut: number, poleFront: number, poleUp: number): Reach => ({ out, front, up, poleOut, poleFront, poleUp });
const between = (a: Reach, b: Reach, t: number): Reach => reachOf(mix(a.out, b.out, t), mix(a.front, b.front, t), mix(a.up, b.up, t), mix(a.poleOut, b.poleOut, t), mix(a.poleFront, b.poleFront, t), mix(a.poleUp, b.poleUp, t));

/** The hands of one who glides along, who sits low behind them, who is on the inside and on the outside of a turn, who flies, who waits for the start, and so on. */
const READY = reachOf(0.17, 0.37, -0.24, 0.16, -0.82, -0.5);
const LOW = reachOf(-0.1, 0.36, -0.08, 0.17, -0.97, -0.1);
const INNER = reachOf(0.12, 0.38, -0.36, 0.3, -0.9, -0.1);
const OUTER = reachOf(0.33, 0.33, -0.1, 0.34, -0.72, -0.5);
const WINGS = reachOf(0.3, 0.26, -0.1, 0.42, -0.78, -0.4);
const WAIT = reachOf(0.12, 0.42, -0.22, 0.1, 0.12, -1);
const SHOVED = reachOf(0.16, -0.3, -0.36, 0.1, -0.86, -0.36);
const HANGING = reachOf(0.12, 0.2, -0.42, 0.24, -0.5, -0.8);
const RAISED = reachOf(0.2, 0.06, 0.5, 0.42, -0.3, 0.86);

/** The body of a racer who is on their skis. */
function hold(body: Body, pose: Pose, dt: number, ground: Ground): void {
  const step = Math.min(dt, 0.1);
  body.time += step;
  const { springs } = body;
  const air = pose.mode === 'air';
  const { nose, up, since } = pose;
  const right = normalize(cross(nose, up));
  const go = (name: SpringName, goal: number, speed: number): number => (body.begun ? follow(springs[name], goal, speed, step) : rest(springs[name], goal));

  // ---- What the snow does to the skis goes on in the body: it sinks, and springs back.
  const velocity: Vec3 = { x: pose.vx, y: pose.vy, z: pose.vz };
  if (body.begun && step > 0) {
    const jolt = clamp(dot(sub(velocity, body.velocity), up), -7, 9);
    if (!air) springs.dip.speed -= jolt * 0.55;
    springs.swing.speed -= jolt * 0.55;
    springs.nod.speed += jolt * 0.14;
  }
  body.velocity = velocity;
  const dip = clamp(go('dip', 0, 11), -0.33, 0.1);
  const swing = clamp(go('swing', 0, 8.5), -0.4, 0.3);

  // ---- Goals. Before the start the racer rocks to and fro, then they throw themselves out of the gate.
  const waiting = since < 0 ? 1 : ease(0.16, 0, since);
  const shove = since < 0 ? 0 : ease(0, 0.2, since) * ease(0.85, 0.42, since);
  const rock = Math.sin(body.time * 1.9);
  const fast = clamp(pose.speed / 24, 0, 1);
  const tuck = pose.tuck * (1 - shove);
  const hard = clamp(Math.abs(pose.lean) / 0.85, 0, 1);
  const sideways = Math.abs(Math.sin(pose.across));
  const reach = air ? ease(0.36, 0.04, pose.airLeft) : 0;
  const lifted = air ? ease(0.04, 0.3, pose.airTime) : 0;

  let height = 0.735 - 0.05 * fast - 0.055 * hard - 0.25 * tuck - 0.17 * pose.crouch + 0.13 * pose.stretch - 0.07 * sideways;
  if (air) height = mix(mix(0.8, 0.54, lifted), 0.77, reach);
  height = mix(height, 0.76 + 0.012 * rock, waiting) - 0.1 * shove + 0.05 * pose.calm;
  height = go('height', height - 0.05 * pose.wobble, 11);
  const tall = clamp(height + dip, 0.38, 0.86);
  const low = clamp((0.78 - tall) / 0.34, 0, 1);

  let bow = 0.5 + 0.18 * fast + 0.2 * low + 0.5 * tuck + 0.12 * pose.crouch - 0.3 * pose.stretch;
  if (air) bow = mix(0.62, 0.72, lifted) - 0.16 * reach;
  bow = mix(bow, 0.74 + 0.05 * rock, waiting) + 0.42 * shove;
  bow = go('bow', bow * (1 - 0.72 * pose.calm) - 0.1 * pose.cheer, 9.5);
  // The hips go back as the chest goes down.
  const back = go('back', -0.03 - 0.17 * low - 0.1 * Math.max(0, bow - 0.6) + 0.05 * waiting + 0.12 * shove, 9.5);
  const lean = go('lean', pose.lean, 16);
  const counter = go('counter', clamp(pose.lean, -0.9, 0.9) * 0.3 + pose.across * 0.62, 9);
  const wide = go('wide', air ? 0.17 : 0.17 + 0.02 * hard + 0.045 * tuck + 0.05 * sideways, 9);
  const lead = go('lead', clamp(pose.lean, -1, 1) * 0.12, 9);
  const shake = go('shake', pose.wobble, 9);
  const wave = Math.sin(body.time * 16) * shake;
  const roll = go('roll', air ? pose.edge * 0.24 : 0, 6) + wave * 0.12;

  // ---- The trunk. The hips lean into the turn with the legs, the shoulders stay more upright.
  const steady = rotateAround(up, nose, lean + wave * 0.05);
  const base: Vec3 = { x: pose.x, y: pose.y, z: pose.z };
  const ahead = normalize(rotateAround(nose, up, counter));
  const pelvisFront = normalize(reject(lerp(nose, ahead, 0.5), steady));
  const pelvis = sum(sum(base, steady, tall), pelvisFront, back, right, wave * 0.03);
  const pelvisTurn = turnOf(pelvisFront, sum(steady, pelvisFront, Math.sin(bow * 0.5)));
  const upright = rotateAround(steady, nose, -lean * 0.46 + roll);
  const chestFront = normalize(reject(ahead, upright));
  const chestTurn = turnOf(chestFront, sum(scale(upright, Math.cos(bow)), chestFront, Math.sin(bow)));
  const spine = halfway(pelvisTurn, chestTurn, 0.4);
  const chest = add(pelvis, riseOf(CHEST, PELVIS, spine));

  // The eyes stay on the way ahead, however deep the chest is.
  const way = normalize(velocity, nose);
  const target = normalize({ x: way.x + pose.lookX + right.x * lean * 0.3, y: way.y + pose.lookY + right.y * lean * 0.3, z: way.z * 0.8 + (air ? -0.16 : 0.05) }, nose);
  const seen = { x: dot(target, chestTurn.x), y: dot(target, chestTurn.y), z: dot(target, chestTurn.z) };
  const gaze = go('gaze', clamp(Math.atan2(seen.x, Math.hypot(Math.max(seen.y, 0), seen.z)), -1.1, 1.1), 9);
  const nod = go('nod', clamp(Math.atan2(seen.z, Math.max(0.05, seen.y)), -0.5, 1.12), 10);
  const headTop0 = sum(scale(chestTurn.z, Math.cos(nod)), chestTurn.y, -Math.sin(nod));
  const headFront0 = sum(scale(chestTurn.y, Math.cos(nod)), chestTurn.z, Math.sin(nod));
  const headTurn = turnOf(sum(scale(headFront0, Math.cos(gaze)), chestTurn.x, Math.sin(gaze)), sum(headTop0, up, 0.3));
  const neckTurn = halfway(chestTurn, headTurn, 0.45);
  const neck = add(chest, riseOf(NECK, CHEST, chestTurn));
  setBone(body, PELVIS, pelvisTurn, pelvis);
  setBone(body, CHEST, chestTurn, chest);
  setBone(body, NECK, neckTurn, neck);
  setBone(body, HEAD, headTurn, add(neck, riseOf(HEAD, NECK, neckTurn)));

  // ---- The skis lie on the snow, on their edges in a turn, and the inner one is a little ahead.
  const tilt = clamp(lean * 1.04, -1.15, 1.15);
  const skiTop = normalize(reject(rotateAround(up, nose, tilt), nose));
  for (const [side, thigh, hand] of [[0, THIGH_L, -1], [1, THIGH_R, 1]] as const) {
    let place = sum(base, right, hand * wide, nose, hand * lead, up, Math.abs(Math.sin(tilt)) * 0.03);
    if (!air) {
      // Each on its own bit of snow.
      const floor = groundAt(ground, place.x, place.y, snow).z;
      place = { ...place, z: Math.max(place.z, floor + 0.004) };
    }
    const skiTurn: Turn = turnOf(nose, skiTop);
    setBone(body, SKI + side, skiTurn, place, ORIGIN);
    const ankle = sum(place, skiTurn.z, ANKLE, skiTurn.y, -HEEL);
    const hip = add(pelvis, riseOf(thigh, PELVIS, pelvisTurn));
    // Knees over the toes, and both of them into the turn.
    setLeg(body, thigh, hip, ankle, skiTurn.y, skiTurn.z, normalize(sum(nose, right, clamp(lean, -0.8, 0.8) * 0.42 + hand * (0.12 + 0.38 * low), up, 0.1)));
  }

  // ---- The arms.
  for (const [arm, hand, names] of [
    [ARM_L, -1, ['outL', 'frontL', 'upL', 'poleOutL', 'poleFrontL', 'poleUpL']],
    [ARM_R, 1, ['outR', 'frontR', 'upR', 'poleOutR', 'poleFrontR', 'poleUpR']],
  ] as const) {
    const inside = clamp((pose.lean * hand) / 0.7, 0, 1);
    const outside = clamp((-pose.lean * hand) / 0.7, 0, 1);
    let goal = between(between(READY, INNER, inside), OUTER, outside);
    goal = between(goal, LOW, ease(0.15, 0.95, tuck));
    if (air) goal = between(goal, WINGS, ease(0, 0.24, pose.airTime) * (1 - 0.35 * reach));
    if (pose.wobble > 0) goal = between(goal, WINGS, pose.wobble * 0.8);
    goal = between(goal, WAIT, waiting);
    goal = between(goal, SHOVED, shove);
    goal = between(goal, HANGING, pose.calm);
    goal = between(goal, RAISED, pose.cheer);
    const rate = shove > 0.01 ? 19 : air ? 10 : 9;
    const [out, front, high, poleOut, poleFront, poleUp] = names.map((name, k) => go(name, [goal.out, goal.front, goal.up, goal.poleOut, goal.poleFront, goal.poleUp][k]!, rate)) as [number, number, number, number, number, number];
    const shoulder = add(chest, riseOf(arm, CHEST, chestTurn));
    // Half with the shoulders, half with the world: so the arms calm the turns of the trunk.
    const outward = normalize(sum(scale(chestTurn.x, hand), right, 0.8 * hand));
    const forward = normalize(sum(chestFront, chestTurn.y, 0.12));
    const over = normalize(add(upright, up));
    const flutter = wave * 0.14 * hand + swing * (1 - 0.6 * tuck) * 0.6 + Math.sin(body.time * 2.1 + hand) * 0.006;
    const free = sum(sum(shoulder, outward, out), forward, front, over, high + flutter);
    const wrist = air ? free : overSnow(ground, free);
    const elbowOut = normalize(sum(scale(forward, -0.35), over, -0.85, outward, 0.5 - 0.35 * tuck));
    const down = normalize(sum(sum(ORIGIN, outward, poleOut), forward, poleFront, over, poleUp));
    // The point of the pole stays over the snow.
    let point = addScaled(wrist, down, POLE_LONG);
    if (!air) point = overSnow(ground, point, 0.03);
    setArm(body, arm, shoulder, wrist, elbowOut, chestTurn.y, normalize(sub(point, wrist)));
  }
  body.begun = true;
}
