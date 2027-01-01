/**
 * The gorilla's bones. A pose says where his hands and feet are, and how his back is bent. From that this works out the
 * place and the turn of every bone, in the clearing and not only in his own space.
 *
 * x is to his left, y up, z forward.
 */
import { axisQuat, eulerQuat, mulQuat, rowsOf, setQuat, turnArrow } from '../math/quat';

export interface ApeBone {
  name: string;
  parent: number;
  from: [number, number, number];
  to: [number, number, number];
}
/** A place where a man can hold on: near the skin, which way is out, and where the head of the man points. */
export interface Hold {
  bone: number;
  at: [number, number, number];
  out: [number, number, number];
  up: [number, number, number];
}
export interface ApeNotes {
  bones: ApeBone[];
  /** Where the palm of his left hand looks while he stands the way he was made. */
  palm: [number, number, number];
  holds: Hold[];
}

/** Where things are in a pose, which is a list of numbers. Angles are in radians. */
export const POSE = {
  hips: 0,
  lean: 3,
  spine: 6,
  chest: 9,
  neck: 12,
  head: 15,
  jaw: 18,
  shrug: 19,
  /** A hand: the wrist, the way from there to the knuckles, the way the palm looks, where the elbow points, and how much of a fist it is. */
  hands: [21, 34],
  /** A foot: the ankle, how far it is tipped and turned, how the toes bend, and where the knee points. */
  feet: [47, 56],
  size: 65,
} as const;
export const HAND = { way: 3, palm: 6, elbow: 9, fist: 12, size: 13 } as const;
export const FOOT = { tip: 3, turn: 4, toes: 5, knee: 6, size: 9 } as const;
export type Pose = Float32Array;

/** The bones in the file, by number. */
export const BONE = { hips: 0, spine: 1, chest: 2, neck: 3, head: 4, arms: [6, 13], legs: [19, 23] } as const;
export const APE_BONES = 27;

export interface Ape {
  /** For each bone: its turn, where it starts, and three rows of four numbers that take any point of the mesh with it. */
  turns: Float32Array;
  joints: Float32Array;
  rows: Float32Array;
  /** Works out all bones for a pose of a gorilla who stands at x, y, z and looks along `yaw`. */
  solve(pose: Pose, x: number, y: number, z: number, yaw: number): void;
  /** Where a point of the mesh went with its bone. */
  place(out: Float32Array, o: number, bone: number, x: number, y: number, z: number): void;
  /** How many places for men there are, and where the feet of a man are who holds on there. */
  holds: number;
  holdAt(hold: number, place: Float32Array, p: number, turn: Float32Array, t: number): void;
}

/** A man holds on with his chest. His feet are this far below. */
const CHEST = 1.27;

/** A turn whose first axis is the way (wx, wy, wz) and whose second axis is as near to (sx, sy, sz) as it can be. */
function frameQuat(out: Float32Array, o: number, wx: number, wy: number, wz: number, sx: number, sy: number, sz: number): void {
  let n = 1 / (Math.sqrt(wx * wx + wy * wy + wz * wz) || 1);
  const a = wx * n;
  const b = wy * n;
  const c = wz * n;
  const d = sx * a + sy * b + sz * c;
  let p = sx - d * a;
  let q = sy - d * b;
  let r = sz - d * c;
  n = p * p + q * q + r * r;
  if (n < 1e-9) {
    // Both look the same way: any other way will do.
    p = Math.abs(a) < 0.8 ? 1 - a * a : -b * a;
    q = Math.abs(a) < 0.8 ? -a * b : 1 - b * b;
    r = Math.abs(a) < 0.8 ? -a * c : -b * c;
    n = p * p + q * q + r * r;
  }
  n = 1 / Math.sqrt(n);
  p *= n;
  q *= n;
  r *= n;
  const u = b * r - c * q;
  const v = c * p - a * r;
  const w = a * q - b * p;
  // The columns are (a, b, c), (p, q, r) and (u, v, w).
  const t = a + q + w;
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    setQuat(out, o, (r - v) / s, (u - c) / s, (b - p) / s, s / 4);
  } else if (a > q && a > w) {
    const s = Math.sqrt(1 + a - q - w) * 2;
    setQuat(out, o, s / 4, (p + b) / s, (u + c) / s, (r - v) / s);
  } else if (q > w) {
    const s = Math.sqrt(1 + q - a - w) * 2;
    setQuat(out, o, (p + b) / s, s / 4, (v + r) / s, (u - c) / s);
  } else {
    const s = Math.sqrt(1 + w - a - q) * 2;
    setQuat(out, o, (u + c) / s, (v + r) / s, s / 4, (b - p) / s);
  }
}

export function createApe({ bones, palm, holds }: ApeNotes): Ape {
  const from = new Float32Array(APE_BONES * 3);
  const offset = new Float32Array(APE_BONES * 3);
  const way = new Float32Array(APE_BONES * 3);
  const long = new Float32Array(APE_BONES);
  bones.forEach((bone, i) => {
    from.set(bone.from, i * 3);
    const parent = bones[bone.parent];
    for (let k = 0; k < 3; k += 1) {
      offset[i * 3 + k] = bone.from[k]! - (parent ? parent.from[k]! : 0);
      way[i * 3 + k] = bone.to[k]! - bone.from[k]!;
    }
  });
  const turns = new Float32Array(APE_BONES * 4);
  const joints = new Float32Array(APE_BONES * 3);
  const rows = new Float32Array(APE_BONES * 12);
  const t = new Float32Array(16);
  const v = new Float32Array(12);

  // How the limbs stand in the mesh. Their turns are counted from there.
  const rest = new Float32Array(APE_BONES * 4);
  const restFrame = (bone: number, w: ArrayLike<number>, s: ArrayLike<number>) => {
    frameQuat(rest, bone * 4, w[0]!, w[1]!, w[2]!, s[0]!, s[1]!, s[2]!);
    for (let k = 0; k < 3; k += 1) rest[bone * 4 + k] = -rest[bone * 4 + k]!;
  };
  const between = (a: number, b: number): number[] => [0, 1, 2].map((k) => from[b * 3 + k]! - from[a * 3 + k]!);
  const cross = (a: ArrayLike<number>, b: ArrayLike<number>): number[] => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  const length = (a: number[]): number => Math.hypot(a[0]!, a[1]!, a[2]!);
  for (const first of [...BONE.arms, ...BONE.legs]) {
    const upper = between(first, first + 1);
    const lower = between(first + 1, first + 2);
    const side = cross(upper, lower);
    restFrame(first, upper, side);
    restFrame(first + 1, lower, side);
    long[first] = length(upper);
    long[first + 1] = length(lower);
  }
  const palms = new Float32Array([...palm, -palm[0], palm[1], palm[2]]);
  /** The axis that the fingers bend around. */
  const bends = new Float32Array(6);
  BONE.arms.forEach((arm, side) => {
    const hand = arm + 2;
    const knuckles = between(hand, hand + 1);
    const own = [palms[side * 3]!, palms[side * 3 + 1]!, palms[side * 3 + 2]!];
    restFrame(hand, knuckles, own);
    const axis = cross(knuckles, own);
    bends.set(axis.map((value) => value / length(axis)), side * 3);
  });

  const holdTurns = new Float32Array(holds.length * 4);
  const holdPlaces = new Float32Array(holds.length * 3);
  holds.forEach(({ at, out, up }, i) => {
    // The man looks at the gorilla: his z is the way in, his y the way up.
    frameQuat(t, 0, -out[0], -out[1], -out[2], up[0], up[1], up[2]);
    // frameQuat gives x and y the two ways. Another turn puts them on z and y.
    setQuat(t, 4, 0, -Math.SQRT1_2, 0, Math.SQRT1_2);
    mulQuat(holdTurns, i * 4, t, 0, t, 4);
    for (let k = 0; k < 3; k += 1) holdPlaces[i * 3 + k] = at[k]! - up[k]! * CHEST;
  });

  /** Puts a bone where its parent takes it. */
  const hang = (bone: number) => {
    const parent = bones[bone]!.parent;
    turnArrow(v, 0, turns, parent * 4, offset, bone * 3);
    for (let k = 0; k < 3; k += 1) joints[bone * 3 + k] = joints[parent * 3 + k]! + v[k]!;
  };
  /** A bone of the back, bent from the one below. */
  const bend = (bone: number, pose: Pose, at: number) => {
    hang(bone);
    eulerQuat(t, 0, pose[at]!, pose[at + 1]!, pose[at + 2]!);
    mulQuat(turns, bone * 4, turns, bones[bone]!.parent * 4, t, 0);
  };
  /** Two bones that reach for a place, with the joint between them out towards (px, py, pz). */
  const reach = (first: number, x: number, y: number, z: number, px: number, py: number, pz: number) => {
    const at = first * 3;
    const a = long[first]!;
    const b = long[first + 1]!;
    let wx = x - joints[at]!;
    let wy = y - joints[at + 1]!;
    let wz = z - joints[at + 2]!;
    const way = Math.sqrt(wx * wx + wy * wy + wz * wz) || 1e-6;
    const far = Math.max(Math.min(way, (a + b) * 0.997), Math.abs(a - b) * 1.05);
    wx /= way;
    wy /= way;
    wz /= way;
    const d = px * wx + py * wy + pz * wz;
    let ox = px - d * wx;
    let oy = py - d * wy;
    let oz = pz - d * wz;
    const n = 1 / (Math.sqrt(ox * ox + oy * oy + oz * oz) || 1e-6);
    ox *= n;
    oy *= n;
    oz *= n;
    const cos = (a * a + far * far - b * b) / (2 * a * far);
    const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
    const ux = (wx * cos + ox * sin) * a;
    const uy = (wy * cos + oy * sin) * a;
    const uz = (wz * cos + oz * sin) * a;
    const lx = wx * far - ux;
    const ly = wy * far - uy;
    const lz = wz * far - uz;
    // The axis of the joint is the same for both bones.
    const sx = oy * wz - oz * wy;
    const sy = oz * wx - ox * wz;
    const sz = ox * wy - oy * wx;
    frameQuat(t, 0, ux, uy, uz, sx, sy, sz);
    mulQuat(turns, first * 4, t, 0, rest, first * 4);
    frameQuat(t, 0, lx, ly, lz, sx, sy, sz);
    mulQuat(turns, first * 4 + 4, t, 0, rest, first * 4 + 4);
    joints[at + 3] = joints[at]! + ux;
    joints[at + 4] = joints[at + 1]! + uy;
    joints[at + 5] = joints[at + 2]! + uz;
    joints[at + 6] = joints[at]! + ux + lx;
    joints[at + 7] = joints[at + 1]! + uy + ly;
    joints[at + 8] = joints[at + 2]! + uz + lz;
    v[9] = lx / b;
    v[10] = ly / b;
    v[11] = lz / b;
  };

  return {
    turns,
    joints,
    rows,
    holds: holds.length,
    solve(pose, x, y, z, yaw) {
      const sin = Math.sin(yaw);
      const cos = Math.cos(yaw);
      // From his own space to the clearing.
      const outX = (px: number, pz: number): number => px * cos + pz * sin;
      const outZ = (px: number, pz: number): number => pz * cos - px * sin;
      const { hips, lean } = POSE;
      joints[0] = x + outX(pose[hips]!, pose[hips + 2]!);
      joints[1] = y + pose[hips + 1]!;
      joints[2] = z + outZ(pose[hips]!, pose[hips + 2]!);
      eulerQuat(turns, 0, pose[lean]!, pose[lean + 1]! + yaw, pose[lean + 2]!);
      bend(BONE.spine, pose, POSE.spine);
      bend(BONE.chest, pose, POSE.chest);
      bend(BONE.neck, pose, POSE.neck);
      bend(BONE.head, pose, POSE.head);
      for (let side = 0; side < 2; side += 1) {
        const flip = side === 0 ? 1 : -1;
        const arm = BONE.arms[side]!;
        const shoulder = arm - 1;
        hang(shoulder);
        axisQuat(t, 0, 0, 0, 1, pose[POSE.shrug + side]! * flip);
        mulQuat(turns, shoulder * 4, turns, BONE.chest * 4, t, 0);
        hang(arm);
        const at = POSE.hands[side]!;
        const px = pose[at + HAND.elbow]!;
        const pz = pose[at + HAND.elbow + 2]!;
        reach(arm, x + outX(pose[at]!, pose[at + 2]!), y + pose[at + 1]!, z + outZ(pose[at]!, pose[at + 2]!), outX(px, pz), pose[at + HAND.elbow + 1]!, outZ(px, pz));
        const hand = arm + 2;
        const wx = pose[at + HAND.way]!;
        const wz = pose[at + HAND.way + 2]!;
        const qx = pose[at + HAND.palm]!;
        const qz = pose[at + HAND.palm + 2]!;
        frameQuat(t, 0, outX(wx, wz), pose[at + HAND.way + 1]!, outZ(wx, wz), outX(qx, qz), pose[at + HAND.palm + 1]!, outZ(qx, qz));
        mulQuat(turns, hand * 4, t, 0, rest, hand * 4);
        // The forearm takes half of the twist between the elbow and the hand, or the skin of the wrist would wring.
        const fore = arm + 1;
        turnArrow(v, 0, turns, fore * 4, palms, side * 3);
        turnArrow(v, 3, turns, hand * 4, palms, side * 3);
        const [ax, ay, az] = [v[9]!, v[10]!, v[11]!];
        const d1 = v[0]! * ax + v[1]! * ay + v[2]! * az;
        const d2 = v[3]! * ax + v[4]! * ay + v[5]! * az;
        const [x1, y1, z1, x2, y2, z2] = [v[0]! - d1 * ax, v[1]! - d1 * ay, v[2]! - d1 * az, v[3]! - d2 * ax, v[4]! - d2 * ay, v[5]! - d2 * az];
        const sine = (y1 * z2 - z1 * y2) * ax + (z1 * x2 - x1 * z2) * ay + (x1 * y2 - y1 * x2) * az;
        const sure = Math.min(1, 2.5 * Math.min(x1 * x1 + y1 * y1 + z1 * z1, x2 * x2 + y2 * y2 + z2 * z2));
        axisQuat(t, 0, ax, ay, az, Math.atan2(sine, x1 * x2 + y1 * y2 + z1 * z2) * 0.5 * sure);
        mulQuat(turns, fore * 4, t, 0, turns, fore * 4);
        const fist = pose[at + HAND.fist]!;
        const [bx, by, bz] = [bends[side * 3]!, bends[side * 3 + 1]!, bends[side * 3 + 2]!];
        for (let k = 1; k <= 3; k += 1) {
          hang(hand + k);
          axisQuat(t, 0, bx, by, bz, fist * (k === 1 ? 1.45 : k === 2 ? 2.9 : 0.55));
          mulQuat(turns, (hand + k) * 4, turns, hand * 4, t, 0);
        }
      }
      for (let side = 0; side < 2; side += 1) {
        const thigh = BONE.legs[side]!;
        hang(thigh);
        const at = POSE.feet[side]!;
        const px = pose[at + FOOT.knee]!;
        const pz = pose[at + FOOT.knee + 2]!;
        reach(thigh, x + outX(pose[at]!, pose[at + 2]!), y + pose[at + 1]!, z + outZ(pose[at]!, pose[at + 2]!), outX(px, pz), pose[at + FOOT.knee + 1]!, outZ(px, pz));
        const foot = thigh + 2;
        eulerQuat(turns, foot * 4, pose[at + FOOT.tip]!, yaw + pose[at + FOOT.turn]!, 0);
        hang(foot + 1);
        axisQuat(t, 0, 1, 0, 0, -pose[at + FOOT.toes]!);
        mulQuat(turns, foot * 4 + 4, turns, foot * 4, t, 0);
      }
      for (let i = 0; i < APE_BONES; i += 1) rowsOf(rows, i * 12, turns, i * 4, from, i * 3, joints, i * 3);
    },
    place(out, o, bone, px, py, pz) {
      const r = bone * 12;
      for (let k = 0; k < 3; k += 1) out[o + k] = rows[r + k * 4]! * px + rows[r + k * 4 + 1]! * py + rows[r + k * 4 + 2]! * pz + rows[r + k * 4 + 3]!;
    },
    holdAt(hold, place, p, turn, q) {
      const { bone } = holds[hold]!;
      const r = bone * 12;
      const h = hold * 3;
      for (let k = 0; k < 3; k += 1) place[p + k] = rows[r + k * 4]! * holdPlaces[h]! + rows[r + k * 4 + 1]! * holdPlaces[h + 1]! + rows[r + k * 4 + 2]! * holdPlaces[h + 2]! + rows[r + k * 4 + 3]!;
      mulQuat(turn, q, turns, bone * 4, holdTurns, hold * 4);
    },
  };
}

