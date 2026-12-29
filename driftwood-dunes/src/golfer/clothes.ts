/**
 * The golfer's clothes. The model's file has a loose shirt, wide trousers and a hood: here they are taken in, cut
 * and tucked. What it does not have is made here from nothing: the hats, a collar, a belt, and the legs below shorts.
 *
 * Everything is in the space of the model at rest, in metres: x to its right, y to the front, z up. The pieces made
 * here do not take their colour from the picture of the model. Their `uv` says where they are sewn instead: the first
 * number is how far the nearest seam is, and a row of stitches runs wherever the second one is a whole number.
 */
import type { Part } from './model';
import { BONES, type Vec3 } from './rig';

/** Which bones hold a corner, and how much each of them does. */
type Bind = ReadonlyArray<readonly [bone: number, share: number]>;

interface Corner {
  at: readonly [number, number, number];
  uv: readonly [number, number];
  bind: Bind;
}

/** Far from every seam, and between two rows. */
const NO_SEAM = 1;
const NO_ROW = 0.5;

const bone = (name: (typeof BONES)[number]): number => BONES.indexOf(name);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const smoothstep = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Reads a value off a list of [place, value, value...], with straight lines in between. The places go up. */
function along(list: ReadonlyArray<readonly number[]>, at: number): number[] {
  let i = 0;
  while (i < list.length - 2 && at > list[i + 1]![0]!) i += 1;
  const [a, b] = [list[i]!, list[i + 1]!];
  const t = Math.min(1, Math.max(0, (at - a[0]!) / (b[0]! - a[0]!)));
  return a.slice(1).map((value, k) => mix(value, b[k + 1]!, t));
}

// ---- Corners, and the bones that hold them.

function bindOf(part: Part, i: number): Bind {
  const held: Array<[number, number]> = [];
  for (let k = i * 4; k < i * 4 + 4; k += 1) if (part.weights[k]! > 0) held.push([part.joints[k]!, part.weights[k]! / 255]);
  return held;
}

/** The mean of some corners' bones: the four that count most. */
function blend(list: ReadonlyArray<readonly [Bind, number]>): Bind {
  const sum = new Map<number, number>();
  for (const [bind, share] of list) for (const [which, held] of bind) sum.set(which, (sum.get(which) ?? 0) + held * share);
  const most = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const all = most.reduce((total, [, share]) => total + share, 0);
  return most.map(([which, share]) => [which, share / all] as const);
}

function hold(part: Part, i: number, bind: Bind): void {
  const shares = bind.map(([, share]) => Math.round(share * 255));
  // The parts have to be 255 together: what rounding has lost goes to the strongest.
  shares[0] = shares[0]! + 255 - shares.reduce((sum, share) => sum + share, 0);
  for (let k = 0; k < 4; k += 1) {
    part.joints[i * 4 + k] = bind[k]?.[0] ?? 0;
    part.weights[i * 4 + k] = shares[k] ?? 0;
  }
}

function newPart(corners: readonly Corner[], index: readonly number[]): Part {
  const part: Part = {
    position: new Float32Array(corners.length * 3),
    normal: new Float32Array(corners.length * 3),
    uv: new Float32Array(corners.length * 2),
    joints: new Uint8Array(corners.length * 4),
    weights: new Uint8Array(corners.length * 4),
    index: Uint16Array.from(index),
  };
  corners.forEach(({ at, uv, bind }, i) => {
    part.position.set(at, i * 3);
    part.uv.set(uv, i * 2);
    hold(part, i, bind);
  });
  return part;
}

const copy = (part: Part): Part => ({ position: part.position.slice(), normal: part.normal.slice(), uv: part.uv.slice(), joints: part.joints.slice(), weights: part.weights.slice(), index: part.index });

/** Gives every corner the mean direction of the faces round it. */
function smooth(part: Part): Part {
  const { position: p, normal, index } = part;
  normal.fill(0);
  for (let k = 0; k < index.length; k += 3) {
    const [a, b, c] = [index[k]! * 3, index[k + 1]! * 3, index[k + 2]! * 3];
    const [ux, uy, uz] = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
    const [vx, vy, vz] = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
    const face = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const corner of [a, b, c]) for (let i = 0; i < 3; i += 1) normal[corner + i] = normal[corner + i]! + face[i]!;
  }
  for (let i = 0; i < normal.length; i += 3) {
    const size = Math.hypot(normal[i]!, normal[i + 1]!, normal[i + 2]!) || 1;
    for (let k = 0; k < 3; k += 1) normal[i + k] = normal[i + k]! / size;
  }
  return part;
}

/** A piece of cloth in columns and rows. It faces outward when the columns go round to the right and the rows go down. */
function sheet(columns: number, rows: number, closed: boolean, corner: (column: number, row: number) => Corner): Part {
  const corners: Corner[] = [];
  const index: number[] = [];
  for (let c = 0; c < columns; c += 1) for (let r = 0; r < rows; r += 1) corners.push(corner(c, r));
  for (let c = 0; c < (closed ? columns : columns - 1); c += 1) {
    for (let r = 0; r < rows - 1; r += 1) {
      const [a, b] = [c * rows + r, ((c + 1) % columns) * rows + r];
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return smooth(newPart(corners, index));
}

export function join(...parts: Part[]): Part {
  const corners = parts.reduce((sum, part) => sum + part.position.length / 3, 0);
  const all: Part = {
    position: new Float32Array(corners * 3),
    normal: new Float32Array(corners * 3),
    uv: new Float32Array(corners * 2),
    joints: new Uint8Array(corners * 4),
    weights: new Uint8Array(corners * 4),
    index: Uint16Array.from([]),
  };
  const index: number[] = [];
  let first = 0;
  for (const part of parts) {
    all.position.set(part.position, first * 3);
    all.normal.set(part.normal, first * 3);
    all.uv.set(part.uv, first * 2);
    all.joints.set(part.joints, first * 4);
    all.weights.set(part.weights, first * 4);
    for (const i of part.index) index.push(i + first);
    first += part.position.length / 3;
  }
  return { ...all, index: Uint16Array.from(index) };
}

// ---- Hats. They are made on a plane through the brow, with the middle of the head at 0, and then put on.

const ON_HEAD: Bind = [[bone('head'), 1]];
/** Where the middle of that plane is, and how far it leans back. */
const BROW = { y: 0.0428, z: 1.69 } as const;
const LEAN = 0.177;

/** How far a hat is from the middle, all the way round: a head is longer than it is wide. 0 is the front. */
function round(angle: number): readonly [x: number, y: number] {
  return [Math.sin(angle) * 0.098, Math.cos(angle) * (Math.cos(angle) > 0 ? 0.122 : 0.102)];
}

/** From the plane of the hat to the head. */
function wear(x: number, y: number, up: number): readonly [number, number, number] {
  const flat = Math.sqrt(1 - LEAN * LEAN);
  return [x, BROW.y + y * flat - up * LEAN, BROW.z + up * flat + y * LEAN];
}

/** How high the lower edge of a hat is, all the way round: a cap goes down over the back of the head, a beanie over the ears. */
const RIMS = {
  bucket: () => 0,
  cap: (angle: number) => -0.026 * smoothstep(-0.1, 0.9, -Math.cos(angle)),
  visor: () => 0,
  beanie: (angle: number) => -0.018 - 0.016 * smoothstep(-0.7, 0.3, -Math.cos(angle)),
} as const;

export type HatName = keyof typeof RIMS;

/** A line of a hat from its top down: how much of the way round it is, how much farther out, how high, and its row of stitches. */
type Line = readonly [round: number, out: number, up: number, row: number];

/** Turns a line about the head. `bend` moves its corners up. */
function turned(lines: readonly Line[], seams: number, bend: (angle: number, line: Line) => number = () => 0): Part {
  const columns = 48;
  return sheet(columns, lines.length, true, (c, r) => {
    const angle = (c / columns) * Math.PI * 2;
    const [share, out, up, row] = lines[r]!;
    const [x, y] = round(angle);
    const size = Math.hypot(x, y);
    const far = share + out / size;
    const panel = columns / (seams || 1);
    // Seams go down the crown, not over the brim.
    const beside = Math.min(c % panel, panel - (c % panel)) * ((Math.PI * 2) / columns) * size * far;
    return { at: wear(x * far, y * far, up + bend(angle, lines[r]!)), uv: [seams && out === 0 ? beside : NO_SEAM, row], bind: ON_HEAD };
  });
}

const BRIM = 0.05;

/** A soft crown with a flat top, and a brim all the way round that slopes down. */
export function bucketHat(): Part {
  const crown: Line[] = [
    [0, 0, 0.109, NO_ROW],
    [0.4, 0, 0.1088, NO_ROW],
    [0.66, 0, 0.1065, NO_ROW],
    [0.775, 0, 0.102, 0.7],
    [0.83, 0, 0.0945, 1.15],
    [0.875, 0, 0.083, NO_ROW],
    [0.935, 0, 0.057, NO_ROW],
    [0.985, 0, 0.03, NO_ROW],
    [1.01, 0, 0.014, 0.6],
  ];
  // Steep at first, and flatter toward its edge.
  const slope = (t: number): number => 0.008 - 0.047 * t ** 0.9;
  const brim: Line[] = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => [1.01, t * BRIM + 0.0015, slope(t), 1 + t * 5.4]);
  // The brim is two layers of cloth: the lower one goes back in, and up into the crown.
  const below: Line[] = [1, 0.7, 0.35, 0.05].map((t) => [1.01, t * BRIM, slope(t) - 0.004, 1 + t * 5.4]);
  return turned([...crown, ...brim, ...below, [0.955, 0, 0.02, NO_ROW]], 2, (angle, [, out, up]) => {
    // Cloth hangs: up a little in front, down over the ears, and never quite even.
    const soft = 0.013 * Math.max(0, Math.cos(angle)) - 0.004 * Math.sin(angle) ** 2 + 0.0026 * Math.sin(angle * 5 + 1) + 0.002 * Math.sin(angle * 3 + 4);
    const dent = up > 0.09 ? 0.0022 * Math.sin(angle * 2 + 0.6) : 0;
    return (soft * out) / BRIM + dent;
  });
}

/** How far to each side of the front the peak of a cap is sewn on. */
const PEAK_HALF = 1.13;
const PEAK_LONG = 0.074;

/** The peak of a cap: flat where it is sewn on, and curved down to both sides in front. */
function peak(share: number): Part {
  const [columns, half] = [29, 8];
  const thick = 0.0032;
  return sheet(columns, half * 2, false, (c, r) => {
    const side = (c / (columns - 1)) * 2 - 1;
    // Out along the top, and back below.
    const t = (r < half ? r : half * 2 - 1 - r) / (half - 1);
    const [x, y] = round(side * PEAK_HALF);
    const long = PEAK_LONG * (1 - Math.abs(side) ** 3.4) ** 0.62;
    const [outX, outY] = [x * share + long * t * side * 0.34, y * share + long * t - 0.003];
    const arch = 0.027 * (outX / 0.09) ** 2 * smoothstep(0, 1, t) * Math.min(1, long / 0.03);
    return { at: wear(outX, outY, 0.005 - arch - 0.25 * long * t - (r < half ? 0 : thick)), uv: [NO_SEAM, r < half ? 1 + t * 5.35 : NO_ROW], bind: ON_HEAD };
  });
}

/** Six panels, a button where they meet, and a peak. */
export function cap(): Part {
  const crown = turned(
    [
      [0, 0, 0.114, NO_ROW],
      [0.2, 0, 0.1125, NO_ROW],
      [0.4, 0, 0.107, NO_ROW],
      [0.58, 0, 0.0975, NO_ROW],
      [0.74, 0, 0.083, NO_ROW],
      [0.86, 0, 0.065, NO_ROW],
      [0.945, 0, 0.043, NO_ROW],
      [0.985, 0, 0.022, 0.75],
      [1, 0, 0.012, 1.05],
      [1, 0, 0, NO_ROW],
      [0.965, 0, 0, NO_ROW],
      [0.95, 0, 0.02, NO_ROW],
    ],
    6,
    (angle, [, , up]) => RIMS.cap(angle) * (1 - smoothstep(0, 0.06, up)),
  );
  const button = turned([[0, 0, 0.119, NO_ROW], [0.055, 0, 0.118, NO_ROW], [0.085, 0, 0.1155, NO_ROW], [0.09, 0, 0.111, NO_ROW]], 0);
  return join(crown, button, peak(1));
}

/** A band and a peak, open at the top. */
export function sunVisor(): Part {
  const band = turned(
    [
      [0.99, 0, 0.03, NO_ROW],
      [1.035, 0, 0.037, 0.8],
      [1.05, 0, 0.034, 1.1],
      [1.055, 0, 0.018, 1.5],
      [1.05, 0, 0.004, 1.9],
      [1.035, 0, 0, 2.2],
      [0.99, 0, 0.006, NO_ROW],
    ],
    0,
  );
  return join(band, peak(1.045));
}

/** Draws a beanie tighter: the one in the model's file stands off the head, most of all at its edge. */
export function snug(beanie: Part): Part {
  const part = copy(beanie);
  for (let i = 0; i < part.position.length; i += 3) {
    const y = part.position[i + 1]! - BROW.y;
    const share = mix(0.89, 0.97, smoothstep(1.64, 1.75, part.position[i + 2]!));
    part.position[i] = part.position[i]! * share;
    // Looser over the forehead, which is not as round as the rest.
    part.position[i + 1] = BROW.y + y * (share + 0.03 + 0.04 * smoothstep(0.02, 0.08, y));
    // And back a little, so that the eyes are free.
    part.position[i + 2] = part.position[i + 2]! + 0.01 + y * 0.07;
  }
  return part;
}

/** How much of the room in a hat the hair takes. */
const FULL = { bucket: 0.94, cap: 0.94, beanie: 0.87 } as const;

/** Puts the hair under a hat. Below its edge the hair stays as it is. */
export function hairUnder(hair: Part, hat: HatName): Part {
  const part = copy(hair);
  const flat = Math.sqrt(1 - LEAN * LEAN);
  for (let i = 0; i < part.position.length; i += 3) {
    const [x, dy, dz] = [part.position[i]!, part.position[i + 1]! - BROW.y, part.position[i + 2]! - BROW.z];
    // The way back from the head to the plane of the hat: see `wear`.
    const [y, up] = [dy * flat + dz * LEAN, dz * flat - dy * LEAN];
    const angle = Math.atan2(x / 0.098, y / (y > 0 ? 0.122 : 0.102));
    const share = Math.hypot(x, y) / Math.hypot(...round(angle));
    const rim = RIMS[hat](angle);
    let [wide, high] = [1, 1];
    if (hat === 'visor') {
      // Only the band presses on it: above that it comes out again.
      const pressed = smoothstep(rim - 0.012, rim, up) * (1 - smoothstep(0.034, 0.05, up));
      wide = Math.min(1, 0.985 / share) * pressed + 1 - pressed;
    } else {
      const under = smoothstep(rim - 0.012, rim + 0.002, up);
      const size = Math.min(1, FULL[hat] / Math.hypot(share, Math.max(0, up) / 0.108));
      wide = mix(1, size, under);
      high = up > 0 ? wide : 1;
    }
    part.position.set(wear(x * wide, y * wide, up * high), i);
  }
  return part;
}

// ---- The waist: how wide the trousers are there, all the way round, and which bones hold them.

const WAIST_Y = 0.02;
const WAIST_COLUMNS = 40;
/** The upper edge of the belt. */
const WAIST = 1.03;

interface Waist {
  far(angle: number): number;
  bind(angle: number): Bind;
}

const angleOf = (x: number, y: number): number => (Math.atan2(x, y) + Math.PI * 2) % (Math.PI * 2);

export function waistOf(pants: Part): Waist {
  const top: Array<{ angle: number; far: number; bind: Bind }> = [];
  for (let i = 0; i < pants.position.length / 3; i += 1) {
    const [x, y, z] = [pants.position[i * 3]!, pants.position[i * 3 + 1]! - WAIST_Y, pants.position[i * 3 + 2]!];
    if (z > WAIST - 0.05) top.push({ angle: angleOf(x, y), far: Math.hypot(x, y), bind: bindOf(pants, i) });
  }
  const ring = Array.from({ length: WAIST_COLUMNS }, (_, c) => {
    const angle = (c / WAIST_COLUMNS) * Math.PI * 2;
    const near = top.map((one) => ({ one, share: Math.exp((Math.cos(one.angle - angle) - 1) / 0.02) })).filter(({ share }) => share > 0.01);
    const all = near.reduce((sum, { share }) => sum + share, 0);
    // The widest there counts more than the mean: the belt goes round all of it.
    const mean = near.reduce((sum, { one, share }) => sum + one.far * share, 0) / all;
    const most = near.reduce((far, { one, share }) => (share > 0.3 ? Math.max(far, one.far) : far), 0);
    return { far: Math.max(mean, mix(mean, most, 0.8)), bind: blend(near.map(({ one, share }) => [one.bind, share])) };
  });
  const place = (angle: number): [number, number, number] => {
    const at = ((angle / (Math.PI * 2)) * WAIST_COLUMNS + WAIST_COLUMNS) % WAIST_COLUMNS;
    const c = Math.floor(at) % WAIST_COLUMNS;
    return [c, (c + 1) % WAIST_COLUMNS, at - Math.floor(at)];
  };
  return {
    far(angle) {
      const [a, b, t] = place(angle);
      return mix(ring[a]!.far, ring[b]!.far, t);
    },
    bind(angle) {
      const [a, b, t] = place(angle);
      return blend([[ring[a]!.bind, 1 - t], [ring[b]!.bind, t]]);
    },
  };
}

/** Puts the lower end of the shirt into the trousers. Above the belt it hangs over a little, and what the belt hides is cut off. */
export function tuck(shirt: Part, waist: Waist): Part {
  const part = above(shirt, WAIST - 0.02);
  const loose = copy(part);
  const { position } = part;
  for (let i = 0; i < position.length / 3; i += 1) {
    const [x, y, z] = [position[i * 3]!, position[i * 3 + 1]! - WAIST_Y, position[i * 3 + 2]!];
    if (z > WAIST + 0.12) continue;
    const angle = angleOf(x, y);
    const far = Math.hypot(x, y);
    const [inside, over] = [waist.far(angle) - 0.006, waist.far(angle) + 0.014];
    const goal = mix(inside, Math.min(far, over), smoothstep(WAIST - 0.004, WAIST + 0.028, z));
    const own = smoothstep(WAIST + 0.02, WAIST + 0.12, z);
    const next = mix(goal, far, own);
    position[i * 3] = (x / far) * next;
    position[i * 3 + 1] = WAIST_Y + (y / far) * next;
    hold(part, i, blend([[waist.bind(angle), 1 - own], [bindOf(loose, i), own]]));
  }
  return part;
}

export function belt(waist: Waist): Part {
  const lines = [[-0.002, 0], [0.007, 0.001], [0.0085, 0.006], [0.0085, 0.03], [0.007, 0.035], [-0.004, 0.036]] as const;
  return sheet(WAIST_COLUMNS, lines.length, true, (c, r) => {
    const angle = (c / WAIST_COLUMNS) * Math.PI * 2;
    const far = waist.far(angle) + lines[r]![0];
    return { at: [Math.sin(angle) * far, WAIST_Y + Math.cos(angle) * far, WAIST + 0.002 - lines[r]![1]], uv: [NO_SEAM, NO_ROW], bind: waist.bind(angle) };
  });
}

export function buckle(waist: Waist): Part {
  const [wide, high] = [0.024, 0.021];
  const far = waist.far(0) + WAIST_Y + 0.009;
  // A frame, rounded off to the back.
  const rings = [[1, -0.004], [1, 0.003], [0.9, 0.005], [0.62, 0.005], [0.56, 0.001]] as const;
  return sheet(4, rings.length, true, (c, r) => {
    const [size, out] = rings[rings.length - 1 - r]!;
    const [x, z] = [[-1, 1], [1, 1], [1, -1], [-1, -1]][c]!;
    return { at: [x! * wide * size, far + out, WAIST - 0.016 + z! * (high - wide * (1 - size))], uv: [NO_SEAM, NO_ROW], bind: waist.bind(0) };
  });
}

// ---- The collar.

/** Folds a collar round the neck of the shirt. It is open in front, with a point to each side. */
export function collar(shirt: Part): Part {
  const { position, index } = shirt;
  const spot = (i: number): [number, number, number] => [position[i * 3]!, position[i * 3 + 1]!, position[i * 3 + 2]!];
  // Corners of two faces are stored twice: they are the same when they are at the same place.
  const same = new Map<string, number>();
  const id = Array.from({ length: position.length / 3 }, (_, i) => {
    const key = spot(i).map((value) => Math.round(value * 1e5)).join();
    if (!same.has(key)) same.set(key, i);
    return same.get(key)!;
  });
  // An edge with a face on one side only is an end of the cloth.
  const faces = new Map<string, number>();
  const edges: Array<[number, number, string]> = [];
  for (let k = 0; k < index.length; k += 3) {
    for (const [p, q] of [[0, 1], [1, 2], [2, 0]] as const) {
      const [a, b] = [id[index[k + p]!]!, id[index[k + q]!]!];
      const key = `${Math.min(a, b)} ${Math.max(a, b)}`;
      faces.set(key, (faces.get(key) ?? 0) + 1);
      edges.push([a, b, key]);
    }
  }
  const [midX, midY] = [0.005, 0.022];
  const ends = new Set(edges.filter(([, , key]) => faces.get(key) === 1).flatMap(([a, b]) => [a, b]));
  const rim = [...ends]
    .map((i) => ({ i, at: spot(i), angle: angleOf(spot(i)[0] - midX, spot(i)[1] - midY) }))
    .filter(({ at: [x, y, z] }) => z > 1.49 && Math.hypot(x - midX, y - midY) < 0.085)
    .sort((a, b) => a.angle - b.angle);

  // The collar lies on this much of the shirt.
  const round = Array.from({ length: position.length / 3 }, (_, i) => ({ i, at: spot(i) })).filter(({ at: [x, y, z] }) => z > 1.38 && Math.hypot(x - midX, y - midY) < 0.17);
  const [columns, gap] = [41, 0.16];
  const hem = Array.from({ length: columns }, (_, c) => {
    const angle = mix(gap, Math.PI * 2 - gap, c / (columns - 1));
    const next = Math.max(0, rim.findIndex((one) => one.angle > angle));
    const [a, b] = [rim[(next + rim.length - 1) % rim.length]!, rim[next]!];
    const span = (b.angle - a.angle + Math.PI * 2) % (Math.PI * 2);
    const t = ((angle - a.angle + Math.PI * 2) % (Math.PI * 2)) / span;
    const at = [0, 1, 2].map((k) => mix(a.at[k]!, b.at[k]!, t));
    const out = [Math.sin(angle), Math.cos(angle)] as const;
    // Which way the shirt goes from here: to the corners a few centimetres away.
    const way = [0, 0, 0];
    for (const one of round) {
      const off = one.at.map((value, k) => value - at[k]!);
      const far = Math.hypot(...off);
      if (far < 0.03 || far > 0.062 || (off[0]! * out[0] + off[1]! * out[1]) / far < 0.35) continue;
      for (let k = 0; k < 3; k += 1) way[k] = way[k]! + off[k]! / far;
    }
    return { angle, at, out, way, bind: blend([[bindOf(shirt, a.i), 1 - t], [bindOf(shirt, b.i), t]]) };
  });
  /** The bones of the shirt round a place: what is a centimetre away counts most. */
  const near = (at: readonly number[]): Bind =>
    blend(
      round
        .map((one) => [one.i, Math.exp(-(((one.at[0] - at[0]!) ** 2 + (one.at[1] - at[1]!) ** 2 + (one.at[2] - at[2]!) ** 2) / 0.00012))] as const)
        .filter(([, share]) => share > 0.001)
        .map(([i, share]) => [bindOf(shirt, i), share] as const),
    );
  const rows = 6;
  return sheet(columns, rows, false, (c, r) => {
    const { angle, out, bind } = hem[c]!;
    // The neck of the shirt is a little uneven. A collar is not.
    const soft = (list: (one: (typeof hem)[number]) => number[]): number[] => {
      const sum = [0, 0, 0];
      let all = 0;
      for (let k = -3; k <= 3; k += 1) {
        const one = hem[c + k];
        if (!one) continue;
        const share = 4 - Math.abs(k);
        all += share;
        list(one).forEach((value, axis) => (sum[axis] = sum[axis]! + value * share));
      }
      return sum.map((value) => value / all);
    };
    const at = soft((one) => one.at);
    const raw = soft((one) => one.way);
    const size = Math.hypot(...raw);
    const way = raw.map((value) => value / size);
    const front = Math.max(0, Math.cos(angle));
    const top = [at[0]! - out[0] * 0.003, at[1]! + front * 0.01, at[2]! + mix(0.021, 0.012, front)];
    const long = 0.034 + 0.024 * smoothstep(1.1, 0, Math.min(angle, Math.PI * 2 - angle));
    // Off the shirt: out and up, but not along it.
    const lift = [out[0], out[1], 1];
    const level = lift[0]! * way[0]! + lift[1]! * way[1]! + lift[2]! * way[2]!;
    const off = lift.map((value, k) => value - way[k]! * level);
    const high = Math.hypot(...off);
    const over = (share: number, above: number): number[] => at.map((value, k) => value + way[k]! * long * share + (off[k]! / high) * above);
    const place = [at.map((value, k) => value - (k < 2 ? out[k as 0 | 1] * 0.002 : 0.004)), top, top.map((value, k) => value + way[k]! * 0.006 + (off[k]! / high) * 0.002), over(0.42, 0.0135), over(0.86, 0.0105), over(1, 0.007)][r]!;
    return { at: place as [number, number, number], uv: [NO_SEAM, r < 3 ? NO_ROW : [0.5, 0.95, 1.4][r - 3]!], bind: r < 3 ? bind : near(place) };
  });
}

// ---- Legs.

/** The middle of a leg at a height, for the leg on that side. */
function legMiddle(joints: Record<string, Vec3>, side: number, z: number): [number, number] {
  const letter = side < 0 ? 'L' : 'R';
  const [hip, knee, ankle] = [joints[`thigh${letter}`]!, joints[`shin${letter}`]!, joints[`foot${letter}`]!];
  const [from, to] = z > knee.z ? [knee, hip] : [ankle, knee];
  const t = (z - from.z) / (to.z - from.z);
  return [mix(from.x, to.x, t), mix(from.y, to.y, t)];
}

/** Takes the trousers in: from a height down, to this share of their width. */
export function takeIn(pants: Part, joints: Record<string, Vec3>, widths: ReadonlyArray<readonly [z: number, share: number]>): Part {
  const part = copy(pants);
  const { position } = part;
  for (let i = 0; i < position.length; i += 3) {
    const [x, y, z] = [position[i]!, position[i + 1]!, position[i + 2]!];
    const [share] = along(widths, z);
    const [midX, midY] = legMiddle(joints, x, z);
    position[i] = midX + (x - midX) * share!;
    position[i + 1] = midY + (y - midY) * share!;
  }
  return part;
}

/** What is above a height. The cut is a straight edge. */
function above(part: Part, height: number): Part {
  const corners: Corner[] = [];
  const normals: number[] = [];
  const index: number[] = [];
  const made = new Map<string, number>();
  const corner = (a: number, b: number, t: number): number => {
    const key = t === 0 ? `${a}` : `${a} ${b}`;
    const known = made.get(key);
    if (known !== undefined) return known;
    const at = (list: Float32Array, size: number): number[] => Array.from({ length: size }, (_, k) => mix(list[a * size + k]!, list[b * size + k]!, t));
    corners.push({ at: at(part.position, 3) as [number, number, number], uv: at(part.uv, 2) as [number, number], bind: blend([[bindOf(part, a), 1 - t], [bindOf(part, b), t]]) });
    normals.push(...at(part.normal, 3));
    made.set(key, corners.length - 1);
    return corners.length - 1;
  };
  const z = (i: number): number => part.position[i * 3 + 2]!;
  for (let k = 0; k < part.index.length; k += 3) {
    const face = [part.index[k]!, part.index[k + 1]!, part.index[k + 2]!];
    const kept: number[] = [];
    face.forEach((a, i) => {
      const b = face[(i + 1) % 3]!;
      if (z(a) >= height) kept.push(corner(a, a, 0));
      if (z(a) >= height !== z(b) >= height) {
        // Always from the upper corner, so that the face next to this one gets the same.
        const [high, low] = z(a) >= height ? [a, b] : [b, a];
        kept.push(corner(high, low, (z(high) - height) / (z(high) - z(low))));
      }
    });
    for (let i = 2; i < kept.length; i += 1) index.push(kept[0]!, kept[i - 1]!, kept[i]!);
  }
  const cut = newPart(corners, index);
  cut.normal.set(normals);
  return cut;
}

/** Where shorts end: just above the knee. */
export const SHORTS = 0.575;

export function shorts(pants: Part, joints: Record<string, Vec3>): Part {
  const part = above(takeIn(pants, joints, [[SHORTS, 0.93], [0.86, 1]]), SHORTS);
  // They hang from the thigh: the shin does not take them along.
  for (const letter of ['L', 'R'] as const) {
    const [shin, thigh] = [bone(`shin${letter}`), bone(`thigh${letter}`)];
    for (let i = 0; i < part.position.length / 3; i += 1) hold(part, i, blend([[bindOf(part, i).map(([which, share]) => [which === shin ? thigh : which, share] as const), 1]]));
  }
  return part;
}

/** How far the skin is from the middle of the leg at a height: to each side, to the front and to the back. */
const LEG = [
  [0.07, 0.034, 0.04, 0.043],
  [0.11, 0.033, 0.036, 0.04],
  [0.17, 0.034, 0.035, 0.039],
  [0.25, 0.041, 0.039, 0.05],
  [0.33, 0.051, 0.042, 0.066],
  [0.4, 0.056, 0.044, 0.071],
  [0.46, 0.054, 0.046, 0.062],
  [0.5, 0.052, 0.051, 0.053],
  [0.54, 0.055, 0.058, 0.051],
  [0.58, 0.058, 0.059, 0.057],
  [0.66, 0.066, 0.064, 0.067],
] as const;

/** A tube round each leg from one height down to another, so much wider than the leg itself. */
function legTubes(joints: Record<string, Vec3>, heights: ReadonlyArray<readonly [z: number, wider: number]>, uv: (turn: number, z: number) => readonly [number, number]): Part {
  const columns = 18;
  return join(
    ...[-1, 1].map((side) => {
      const letter = side < 0 ? 'L' : 'R';
      const [thigh, shin, foot] = [bone(`thigh${letter}`), bone(`shin${letter}`), bone(`foot${letter}`)];
      return sheet(columns, heights.length, true, (c, r) => {
        const [z, wider] = heights[r]!;
        const angle = (c / columns) * Math.PI * 2;
        const [midX, midY] = legMiddle(joints, side, z);
        const [wide, front, back] = along(LEG, z) as [number, number, number];
        // The calf is fuller on the inside of the leg.
        const inner = 1 + 0.07 * Math.max(0, -side * Math.sin(angle)) * smoothstep(0.2, 0.38, z) * (1 - smoothstep(0.42, 0.5, z));
        const [knee, ankle] = [smoothstep(0.48, 0.6, z), 1 - smoothstep(0.07, 0.13, z)];
        const bind = ([[thigh, knee], [shin, 1 - knee - ankle], [foot, ankle]] as Array<[number, number]>).filter(([, share]) => share > 0).sort((a, b) => b[1] - a[1]);
        return {
          at: [midX + Math.sin(angle) * (wide * inner + wider), midY + Math.cos(angle) * ((Math.cos(angle) > 0 ? front : back) + wider), z],
          uv: uv(c / columns, z),
          bind,
        };
      });
    }),
  );
}

/** The legs below shorts. Their colour comes from the skin of the arms in the picture. */
export function bareLegs(joints: Record<string, Vec3>): Part {
  const heights = [0.66, 0.62, 0.585, 0.56, 0.535, 0.51, 0.485, 0.45, 0.41, 0.37, 0.33, 0.28, 0.23, 0.18, 0.13];
  return legTubes(joints, heights.map((z) => [z, 0] as const), (turn, z) => [0.64 + 0.045 * Math.sin(turn * Math.PI * 2), 0.43 + 0.025 * Math.sin(z * 16)]);
}

export function socks(joints: Record<string, Vec3>): Part {
  const heights = [[0.182, -0.001], [0.185, 0.004], [0.18, 0.0055], [0.165, 0.005], [0.155, 0.004], [0.13, 0.004], [0.1, 0.005], [0.07, 0.005]] as const;
  return legTubes(joints, heights, (_, z) => [NO_SEAM, z > 0.15 ? 1 + (0.185 - z) / 0.011 : NO_ROW]);
}
