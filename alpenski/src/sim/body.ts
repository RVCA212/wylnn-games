/**
 * From a pose to the 24 parts of the skier that are drawn: 14 of the body and five of each ski. The legs, the back and
 * the arms are found by the pose solver of the simulation (`src/core/pose.js`), and the poses in which a hand reaches a
 * ski come from `assets/poses.glb`. Here is only what the body wants to do in each moment.
 */
import { Matrix4, Quaternion, Vector3 } from 'three';
import { PoseSolver, type Stand } from '../core/pose';
import { grabPoint, grabPose } from '../core/reach';
import { clamp, clamp01, mix, step } from '../math/numbers';
import type { Pose } from './pose';
import { MOST_LEAN } from './rider';
import type { Tumble } from './tumble';

export const PARTS = 24;
/** The parts of a ski from the tail to the tip: where the middle of each is, as a share of the ski's length. */
const SKI = [0.42, 0.24, 0, -0.24, -0.42] as const;
const SKI_LONG = 1.78;
/** The boots stand this far apart, from the middle of the skier. */
const APART = 0.16;
/** Boot soles are this far under the middle of a boot. */
const SOLE = 0.105;

export interface Body {
  /** Place and turn of each part, seven numbers, as the picture wants them: x to the right, y up, and the park goes down along -z. */
  S: Float32Array;
  /** Where the feet are, for the one who falls. */
  at: Vector3;
  turned: Quaternion;
  solver: PoseSolver;
  now: Stand;
  tumble: Tumble;
  /** The legs are a spring: how much the snow has pushed them together, in metres, and how fast. */
  sink: { at: number; speed: number };
  was: Pose['mode'];
  /** How high the middle of the weight was over the skis when they left the snow. */
  high: number;
  /** How much the skis are bent, tips and tails up, as one over the radius in metres. */
  flex: number;
  time: number;
  /** After a fall: how the parts lay in the snow, seen from the skier, and how much of that is left. */
  last: Float32Array | null;
  blend: number;
}

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

export function createBody(tumble: Tumble): Body {
  const foot = (x: number) => ({ p: new Vector3(x, 0, 0), q: new Quaternion() });
  return {
    S: new Float32Array(PARTS * 7),
    at: new Vector3(),
    turned: new Quaternion(),
    solver: new PoseSolver(tumble.sim.rider.sk),
    now: {
      ext: 0.8, comX: 0, comZ: 0, pelvis: new Quaternion(), spine: new Quaternion(), head: new Quaternion(),
      hand: [new Vector3(-0.36, -0.3, -0.2), new Vector3(0.36, -0.3, -0.2)],
      pole: [new Vector3(-0.5, -0.3, 0.8), new Vector3(0.5, -0.3, 0.8)],
      foot: [foot(-APART), foot(APART)],
    },
    tumble,
    sink: { at: 0, speed: 0 },
    was: 'ride',
    high: 0,
    flex: 0,
    time: 0,
    last: null,
    blend: 0,
  };
}

const q = new Quaternion();
const goalPelvis = new Quaternion();
const goalSpine = new Quaternion();
const goalHead = new Quaternion();
const hands = [new Vector3(), new Vector3()] as const;
const arm = new Vector3();
const reach = new Vector3();
const place = new Vector3();
const matrix = new Matrix4();
const [right, up, back] = [new Vector3(), new Vector3(), new Vector3()];

/** Bends forward, leans to the right and turns to the right, in radians. */
function bend(out: Quaternion, forward: number, side: number, round: number): Quaternion {
  return out.setFromAxisAngle(X, -forward).premultiply(q.setFromAxisAngle(Z, -side)).premultiply(q.setFromAxisAngle(Y, -round));
}

/** Where a hand is, seen from its shoulder, in metres: out to its side, up, and ahead. With 0.6 the arm is straight. */
const there = (out: number, up: number, ahead: number): Vector3 => reach.set(out, up, ahead);

/** Which hand goes to which ski for a grab, by its name. */
function gripOf({ sim: { rider } }: Tumble, name: string) {
  const grab = Object.values(rider.cfg.grabs.ski).find(({ navn }) => navn === name);
  if (!grab) return null;
  const ski = grab.ski === 'same' ? 1 : 0;
  const side = grab.side * (ski ? 1 : -1);
  return { grab, ski, side, pose: grabPose(rider, 1, grab, ski, side) } as const;
}

export function moveBody(body: Body, pose: Pose, dt: number): void {
  const { now, solver, sink } = body;
  body.time += dt;
  const { time } = body;
  const air = pose.mode === 'air';
  const rail = pose.mode === 'rail';

  // ---- The legs: hollows, turns and landings press them together, and over a hump they reach down for the snow.
  if (body.was === 'air' && !air) sink.speed += Math.min(6.5, pose.hit) * 0.85;
  body.was = pose.mode;
  const press = air || rail ? 0 : (pose.load - 1) * 9.8 * (1 - 0.5 * pose.tuck);
  for (let left = dt; left > 0; left -= 1 / 120) {
    const h = Math.min(left, 1 / 120);
    // They give way quickly, and come up again slowly.
    sink.speed += (press - 82 * sink.at - (sink.speed > 0 ? 9 : 17) * sink.speed) * h;
    sink.at += sink.speed * h;
  }

  // ---- What the body wants.
  const { tuck, push, arch, held, calm, cheer, wobble } = pose;
  const near = air ? step(0.55, 0.12, pose.airLeft) : 0;
  // A very short flight is over before the legs could reach for the snow.
  const landing = near * step(0.1, 0.5, pose.airTime + pose.airLeft);
  const flips = air ? clamp01(Math.abs(pose.flipRate) / 5) * (1 - landing) : 0;
  const spins = air ? clamp(pose.spinRate / 5.5, -1, 1) * (1 - landing) : 0;
  const edge = Math.min(1, Math.abs(pose.lean) / MOST_LEAN);
  // From one turn into the next the skier comes up, and is light while the skis lie flat.
  const light = clamp01(Math.abs(pose.roll) / 3.5) * (1 - edge);
  // Who pushes off gets the legs long, however hard the snow presses.
  const sunk = sink.at * (1 - push);
  const deep = Math.max(0, sunk);
  // As a share of their length: 0.97 is a knee of 150 degrees, 0.86 one of 120, 0.7 one of 90.
  let ext = 0.86 - 0.33 * tuck + 0.11 * push - 0.08 * edge * edge + 0.07 * light - sunk * 1.19;
  // The body stays closer to upright than the skis, up a ramp and down a steep slope. Off the edge the weight goes ahead with it.
  const free = pose.up.z > 0 ? (air ? 1 - landing : push) * (1 - flips) * (1 - Math.abs(arch)) : 0;
  const climb = pose.nose.z * (0.5 + 0.4 * free);
  let bow = 0.34 + 0.42 * tuck - 0.22 * push + climb + pose.tip * 0.35 + 0.9 * deep;
  let curl = 0.3 + 0.3 * tuck - 0.12 * push;
  // The legs lean into the turn, and the upper body stays over the outer ski and looks down the park.
  let side = -pose.lean * 0.34;
  let level = -pose.lean * 0.2;
  let round = -clamp(pose.heading * 0.2 + pose.turn * 0.04, -0.3, 0.3);
  let look = clamp(pose.turn * 0.15, -0.3, 0.3) + pose.look;
  let nod = -0.45 * (bow + curl) - 0.05;
  if (rail) {
    // The skis go across, and the chest stays on the way down. The arms balance.
    const off = Math.asin(Math.sin(pose.across));
    ext = 0.66 - 0.12 * tuck;
    bow = 0.3;
    curl = 0.28;
    round = -off * 0.42;
    look = -off * 0.5;
    side = 0;
  }
  if (air) {
    // Long off the snow, then the knees come up, and the legs reach for the snow again.
    ext = mix(mix(mix(0.76, 0.66, step(0.6, 1.5, pose.airTime + pose.airLeft)) - 0.16 * flips, 0.97, push), 0.95, landing);
    bow = mix(0.42 - 0.2 * push + 0.35 * flips - 0.75 * Math.max(0, arch) + 0.3 * Math.max(0, -arch), 0.25, landing);
    curl = mix(0.34 + 0.3 * flips - 0.5 * Math.max(0, arch) + 0.25 * Math.max(0, -arch), 0.28, landing);
    if (pose.up.z > 0) bow += climb * (1 - flips) * (1 - Math.abs(arch));
    round = spins * 0.28;
    // The eyes go first in a spin, and in a flip back: that is how one finds the snow again.
    look = spins * 0.7;
    nod = mix(-0.35 * (bow + curl) - 0.4 * Math.max(0, arch), 0.15, landing);
  }
  // ---- The arms balance, whichever way the back is bent.
  const [upright, bent] = [Math.cos(bow + curl), Math.sin(bow + curl)];
  for (const [i, hand] of hands.entries()) {
    const s = i ? 1 : -1;
    if (air) {
      // Out to the sides, and never quite still. In a spin one arm goes ahead and the other behind, close to the body.
      arm.set(0.46, -0.17 + 0.07 * Math.sin(time * 3.7 + i * 2), 0.18 + 0.07 * Math.cos(time * 3.1 + i * 2));
      arm.lerp(spins * s > 0 ? there(0.2, -0.2, -0.16) : there(-0.08, -0.18, 0.42), Math.abs(spins));
      arm.lerp(there(0.08, -0.3, 0.34), flips * 0.8);
      arm.lerp(arch > 0 ? there(0.28, 0.42, 0.2) : there(0.12, -0.3, 0.44), Math.abs(arch) * 0.8);
      arm.lerp(there(0.38, -0.24, 0.34), landing);
    } else if (rail) arm.set(0.48, -0.08 - s * 0.05 * Math.sin(time * 5.3), 0.12);
    else {
      // The inner hand goes down to the snow, and the outer one up and out.
      const inner = clamp((s * pose.lean) / MOST_LEAN, -1, 1);
      arm.set(0.32, -0.34 + 0.08 * light, 0.26).lerp(inner > 0 ? there(0.24, -0.46, 0.16) : there(0.46, -0.16, 0.26), Math.abs(inner));
      arm.lerp(there(0.02, -0.3, 0.38), tuck);
      // On the way up a ramp they wait behind the back, for the swing.
      arm.lerp(there(0.2, -0.42, -0.14), tuck * clamp01((pose.load - 1.4) / 0.8));
    }
    // They swing up with a jump, and drop when the snow comes.
    arm.lerp(there(0.4, 0.1, 0.26), push * (1 - tuck));
    arm.y -= 0.4 * deep;
    hand.set(s * (0.18 + arm.x), 0.09 + arm.y * upright + arm.z * bent, arm.y * bent - arm.z * upright);
  }
  if (calm > 0) {
    for (const [i, hand] of hands.entries()) {
      const s = i ? 1 : -1;
      hand.lerp(reach.set(s * 0.26, -0.45, -0.05), calm);
      hand.lerp(reach.set(s * 0.3, 0.6, -0.05), cheer);
    }
    bow *= 1 - 0.7 * calm;
    curl *= 1 - 0.7 * calm;
    ext = mix(ext, 0.93, calm * 0.8);
    nod = -0.25 * cheer;
  }
  if (wobble > 0) {
    side += Math.sin(time * 17) * 0.24 * wobble;
    level -= Math.sin(time * 17) * 0.4 * wobble;
    bow += 0.25 * wobble;
    hands[0].set(-0.5, 0.15 + 0.25 * Math.sin(time * 19) * wobble, -0.2);
    hands[1].set(0.5, 0.15 - 0.25 * Math.sin(time * 19) * wobble, -0.2);
  }

  if (pose.backwards && !air && !rail && calm < 0.5) {
    // Backwards one looks over the shoulder.
    round -= 0.3;
    look -= 1.05;
  }

  // ---- The body goes there, quickly but not at once.
  const soft = dt > 0 ? 1 - Math.exp(-dt * 13) : 1;
  bend(goalPelvis, bow, side, round);
  bend(goalSpine, curl, side * 1.2, round * 0.9);
  bend(goalHead, nod, level, look);
  let comX = -pose.lean * 0.07;
  let comZ = 0.15 * deep - 0.42 * free * (air ? pose.nose.z : Math.max(0, pose.nose.z));
  const grip = air && held > 0 && pose.grab ? gripOf(body.tumble, pose.grab) : null;
  const h = grip ? held * held * (3 - 2 * held) : 0;
  if (grip) {
    ext = mix(ext, grip.pose.ext, h);
    comX = grip.pose.comX * h;
    comZ = grip.pose.comZ * h;
    goalPelvis.slerp(grip.pose.pelvis, h);
    goalSpine.slerp(grip.pose.spine, h);
    hands[0].lerp(grip.pose.free, h);
  }
  const quick = Math.max(soft, h * 0.6);
  now.ext = clamp(mix(now.ext, ext, Math.max(soft, deep > 0.01 || push > 0.05 ? 0.6 : 0)), 0.3, 0.97);
  now.comX = mix(now.comX, comX, quick);
  now.comZ = mix(now.comZ, comZ, quick);
  now.pelvis.slerp(goalPelvis, quick);
  now.spine.slerp(goalSpine, quick);
  now.head.slerp(goalHead, soft);
  now.maxFlex = air ? 9 : 0.47 + 0.3 * edge;
  for (const i of [0, 1] as const) {
    const s = i ? 1 : -1;
    const foot = now.foot[i];
    // In a turn the inner ski is a little ahead; in the air the skis are never quite level.
    const ahead = air ? 0.05 * s : -s * clamp(pose.lean * 0.12, -0.08, 0.08);
    // Both stay on the snow, however far the skier leans: that makes the outer leg long and the inner one short.
    place.set(s * APART, s * APART * Math.tan(clamp(pose.lean, -0.95, 0.95)), ahead);
    q.identity();
    if (grip) {
      place.lerp(grip.pose.foot[i].p, h);
      q.slerp(grip.pose.foot[i].q, h);
    }
    foot.p.lerp(place, quick);
    if (!air) foot.p.y = place.y;
    foot.q.slerp(q, quick);
    now.pole[i].lerp(reach.set(s * 0.6, -0.35, 0.6), soft);
    if (i === 0 || !grip) now.hand[i].lerp(hands[i], soft);
  }
  solver.solve(now, 4);
  if (grip) {
    // Where the hand has to go is known only once the chest is where it will be.
    now.pole[1].lerp(grip.pose.pole[1], h);
    for (let i = 0; i < 2; i += 1) {
      grabPoint(body.tumble.sim.rider, now, grip.ski, grip.grab.along, grip.side, reach).sub(solver.pos[2]!).applyQuaternion(q.copy(solver.rot[2]!).conjugate());
      now.hand[1].copy(hands[1]).lerp(reach, h);
      solver.solve(now, 2);
    }
  }

  // ---- Out into the park.
  up.set(pose.up.x, pose.up.z, -pose.up.y);
  back.set(-pose.nose.x, -pose.nose.z, pose.nose.y);
  right.crossVectors(up, back).normalize();
  back.crossVectors(right, up);
  body.turned.setFromRotationMatrix(matrix.makeBasis(right, up, back));
  body.at.set(pose.x, pose.z, -pose.y);
  // In the air it is the weight that flies on its way, so the skis come up to the body when the knees bend.
  body.high = air ? Math.max(body.high, solver.com.y) : solver.com.y;
  body.at.addScaledVector(up, (body.high - solver.com.y) * (1 - near));
  // On the snow the skis bend as their way does: up in a hollow, and round in a turn.
  const curve = (pose.load * Math.cos(pose.lean) - 1) * 9.8 * Math.cos(pose.lean) + Math.abs(pose.turn * Math.sin(pose.lean)) * pose.speed;
  body.flex += ((air || rail ? 0 : clamp(curve / Math.max(40, pose.speed * pose.speed), 0, 0.14)) - body.flex) * soft;
  write(body, dt);
}

const turn = new Quaternion();

function write(body: Body, dt: number): void {
  const { S, solver, at, turned, flex } = body;
  const put = (part: number, where: Vector3, how: Quaternion): void => {
    place.copy(where).applyQuaternion(turned).add(at);
    turn.copy(turned).multiply(how);
    const e = part * 7;
    S[e] = place.x;
    S[e + 1] = place.y;
    S[e + 2] = place.z;
    S[e + 3] = turn.x;
    S[e + 4] = turn.y;
    S[e + 5] = turn.z;
    S[e + 6] = turn.w;
  };
  for (let i = 0; i < 14; i += 1) put(i, solver.pos[i]!, solver.rot[i]!);
  for (const ski of [0, 1]) {
    const boot = 10 + ski * 3;
    for (const [i, along] of SKI.entries()) {
      const far = along * SKI_LONG;
      put(14 + ski * 5 + i, reach.set(0, 0.012 - SOLE + (flex * far * far) / 2, far).applyQuaternion(solver.rot[boot]!).add(solver.pos[boot]!), q.setFromAxisAngle(X, -flex * far).premultiply(solver.rot[boot]!));
    }
  }
  const { last } = body;
  if (!last) return;
  // Up from the snow: each part finds its way from where it lay.
  body.blend = Math.max(0, body.blend - dt / 0.5);
  const b = body.blend * body.blend * (3 - 2 * body.blend);
  if (b === 0) body.last = null;
  for (let e = 0; e < S.length; e += 7) {
    S[e] = mix(S[e]!, last[e]! + at.x, b);
    S[e + 1] = mix(S[e + 1]!, last[e + 1]! + at.y, b);
    S[e + 2] = mix(S[e + 2]!, last[e + 2]! + at.z, b);
    turn.set(S[e + 3]!, S[e + 4]!, S[e + 5]!, S[e + 6]!).slerp(q.set(last[e + 3]!, last[e + 4]!, last[e + 5]!, last[e + 6]!), b);
    S[e + 3] = turn.x;
    S[e + 4] = turn.y;
    S[e + 5] = turn.z;
    S[e + 6] = turn.w;
  }
}
