/**
 * Bodies that fall. A man who gets hit becomes thirteen small weights, tied together by lines that keep their length:
 * that is all it takes for arms and legs that swing, and for bodies that roll over the ground and come to rest.
 *
 * When a body lies still it costs nothing any more, until something wakes it.
 */
import { clamp } from '../math/numbers';

export const WEIGHTS = 13;
const [HEAD, SHOULDER_L, ELBOW_L, HAND_L, SHOULDER_R, ELBOW_R, HAND_R, HIP_L, KNEE_L, ANKLE_L, HIP_R, KNEE_R, ANKLE_R] = Array.from({ length: WEIGHTS }, (_, i) => i) as [number, number, number, number, number, number, number, number, number, number, number, number, number];
const SPAN = WEIGHTS * 3;
export const GRAVITY = 15;
/** How thick he is at each of them. */
const THICK = [0.12, 0.13, 0.06, 0.06, 0.13, 0.06, 0.06, 0.13, 0.08, 0.07, 0.13, 0.08, 0.07];
/** How easily each of them moves when a line pulls. The trunk is heavy. */
const LIGHT = [0.7, 0.45, 1, 1.3, 0.45, 1, 1.3, 0.35, 0.8, 1.1, 0.35, 0.8, 1.1];
/** Not more than this many bodies fall at once. Who has done it longest has to lie still then. */
const MOST = 34;
/** Behind the first bushes nobody flies on. */
const EDGE = 27;
/** Nobody goes up faster than this, however many blows he gets: that is good for about five metres. */
const RISE = 11.5;

export interface ManBoneEnds {
  name: string;
  parent: number;
  from: [number, number, number];
  to: [number, number, number];
}

export interface Tumble {
  /** Where the weights of each man are, three numbers for each. */
  at: Float32Array;
  awake: Uint8Array;
  /** How many seconds he has been falling. */
  since: Float32Array;
  /** How many bodies are awake. */
  count(): number;
  /** Starts to fall, with `at` filled in, at a speed, and with a turn around an axis. */
  start(man: number, size: number, vx: number, vy: number, vz: number, wx: number, wy: number, wz: number): void;
  /** One more push while he falls, or for one who lies. `high`: how much more the chest gets than the feet. */
  push(man: number, vx: number, vy: number, vz: number, high?: number): void;
  sleep(man: number): void;
  /** Keeps the trunk in a place, while arms and legs swing. */
  grip(man: number, place: Float32Array | null): void;
  /** `hulls`: balls that nobody falls through, x, y, z and size of each. Calls `landed` when someone hits the ground hard. */
  step(dt: number, hulls: Float32Array, landed: (man: number, speed: number) => void): void;
  /** How fast his trunk moves. */
  speed(man: number): number;
  /** The middle of his hips. */
  middle(man: number, out: Float32Array): void;
  /** Does he lie on his back? And the way from his hips to his head, on the ground. */
  lies(man: number, out: { back: boolean; x: number; z: number }): void;
  /** Three rows of four numbers for each bone, as seen from a place on the ground and a turn there. */
  rows(man: number, size: number, out: Float32Array, o: number, x: number, y: number, z: number, yaw: number): void;
}

/** a, b, length, and 1 when it is only the least distance. */
type Line = [number, number, number, number];

export function createTumble(men: number, bones: ManBoneEnds[], rest: Float32Array): Tumble {
  const at = new Float32Array(men * SPAN);
  const was = new Float32Array(men * SPAN);
  const awake = new Uint8Array(men);
  const since = new Float32Array(men);
  const calm = new Float32Array(men);
  const sizes = new Float32Array(men).fill(1);
  const down = new Uint8Array(men);
  const grips: (Float32Array | null)[] = Array.from({ length: men }, () => null);
  const list: number[] = [];
  /** How long the last step was. A body keeps its speed in how far it came in that step. */
  let beat = 1 / 60;

  const apart = (a: number, b: number): number => Math.hypot(rest[a * 3]! - rest[b * 3]!, rest[a * 3 + 1]! - rest[b * 3 + 1]!, rest[a * 3 + 2]! - rest[b * 3 + 2]!);
  const tied = (a: number, b: number): Line => [a, b, apart(a, b), 0];
  const least = (a: number, b: number, length: number): Line => [a, b, length, 1];
  const arm = apart(SHOULDER_L, ELBOW_L) + apart(ELBOW_L, HAND_L);
  const leg = apart(HIP_L, KNEE_L) + apart(KNEE_L, ANKLE_L);
  const lines: Line[] = [
    tied(SHOULDER_L, SHOULDER_R),
    tied(HIP_L, HIP_R),
    tied(SHOULDER_L, HIP_L),
    tied(SHOULDER_R, HIP_R),
    tied(SHOULDER_L, HIP_R),
    tied(SHOULDER_R, HIP_L),
    tied(HEAD, SHOULDER_L),
    tied(HEAD, SHOULDER_R),
    least(HEAD, HIP_L, apart(HEAD, HIP_L) * 0.88),
    least(HEAD, HIP_R, apart(HEAD, HIP_R) * 0.88),
    tied(SHOULDER_L, ELBOW_L),
    tied(SHOULDER_R, ELBOW_R),
    tied(ELBOW_L, HAND_L),
    tied(ELBOW_R, HAND_R),
    least(SHOULDER_L, HAND_L, arm * 0.42),
    least(SHOULDER_R, HAND_R, arm * 0.42),
    tied(HIP_L, KNEE_L),
    tied(HIP_R, KNEE_R),
    tied(KNEE_L, ANKLE_L),
    tied(KNEE_R, ANKLE_R),
    least(HIP_L, ANKLE_L, leg * 0.42),
    least(HIP_R, ANKLE_R, leg * 0.42),
    least(SHOULDER_L, KNEE_L, 0.42),
    least(SHOULDER_R, KNEE_R, 0.42),
    least(KNEE_L, KNEE_R, 0.17),
    least(ANKLE_L, ANKLE_R, 0.17),
  ];
  const COUNT = lines.length;
  const lineA = new Uint8Array(lines.map((line) => line[0] * 3));
  const lineB = new Uint8Array(lines.map((line) => line[1] * 3));
  const lengths = new Float32Array(lines.map((line) => line[2]));
  const only = new Uint8Array(lines.map((line) => line[3]));
  const shareA = new Float32Array(lines.map(([a, b]) => LIGHT[a]! / (LIGHT[a]! + LIGHT[b]!)));
  const shareB = new Float32Array(lines.map(([a, b]) => LIGHT[b]! / (LIGHT[a]! + LIGHT[b]!)));

  const wake = (man: number) => {
    if (awake[man]) return;
    if (list.length >= MOST) {
      // Not in the air, if it can be helped.
      let oldest = -1;
      let most = -1;
      for (const other of list) {
        const long = since[other]! - Math.max(0, at[other * SPAN + HIP_L * 3 + 1]! - 0.35) * 9;
        if (grips[other] || long <= most) continue;
        most = long;
        oldest = other;
      }
      if (oldest >= 0) sleep(oldest);
    }
    awake[man] = 1;
    list.push(man);
    since[man] = 0;
    calm[man] = 0;
  };
  const sleep = (man: number) => {
    if (!awake[man]) return;
    awake[man] = 0;
    list.splice(list.indexOf(man), 1);
  };

  // ---- From the weights to the bones

  const number = Object.fromEntries(bones.map((bone, i) => [bone.name, i])) as Record<string, number>;
  /** For each bone three ways that stand upright on each other, as they are in the mesh. */
  const stood = new Float32Array(bones.length * 9);
  const made = new Float32Array(bones.length * 9);
  const frame = (out: Float32Array, o: number, wx: number, wy: number, wz: number, sx: number, sy: number, sz: number) => {
    let n = 1 / (Math.sqrt(wx * wx + wy * wy + wz * wz) || 1);
    const a = wx * n;
    const b = wy * n;
    const c = wz * n;
    const d = sx * a + sy * b + sz * c;
    let p = sx - d * a;
    let q = sy - d * b;
    let r = sz - d * c;
    n = 1 / (Math.sqrt(p * p + q * q + r * r) || 1);
    p *= n;
    q *= n;
    r *= n;
    out[o] = a;
    out[o + 1] = b;
    out[o + 2] = c;
    out[o + 3] = p;
    out[o + 4] = q;
    out[o + 5] = r;
    out[o + 6] = b * r - c * q;
    out[o + 7] = c * p - a * r;
    out[o + 8] = a * q - b * p;
  };
  /** The turn of a bone from how it stands in the mesh to how it stands now. */
  const turned = (bone: number, wx: number, wy: number, wz: number, sx: number, sy: number, sz: number) => {
    const o = bone * 9;
    frame(f, 0, wx, wy, wz, sx, sy, sz);
    for (let i = 0; i < 3; i += 1) {
      const a = f[i]!;
      const b = f[3 + i]!;
      const c = f[6 + i]!;
      made[o + i * 3] = a * stood[o]! + b * stood[o + 3]! + c * stood[o + 6]!;
      made[o + i * 3 + 1] = a * stood[o + 1]! + b * stood[o + 4]! + c * stood[o + 7]!;
      made[o + i * 3 + 2] = a * stood[o + 2]! + b * stood[o + 5]! + c * stood[o + 8]!;
    }
  };
  const f = new Float32Array(9);
  const from = new Float32Array(bones.flatMap((bone) => bone.from));
  const joints = new Float32Array(bones.length * 3);
  const r = (k: number, axis: number): number => rest[k * 3 + axis]!;
  const mid = (a: number, b: number, axis: number): number => (r(a, axis) + r(b, axis)) / 2;
  const spineRest = [0, 1, 2].map((k) => mid(SHOULDER_L, SHOULDER_R, k) - mid(HIP_L, HIP_R, k)) as [number, number, number];
  const { hips, spine, chest, head } = number as { hips: number; spine: number; chest: number; head: number };
  for (const bone of [hips, spine, chest]) frame(stood, bone * 9, ...spineRest, 1, 0, 0);
  frame(stood, head * 9, r(HEAD, 0) - mid(SHOULDER_L, SHOULDER_R, 0), r(HEAD, 1) - mid(SHOULDER_L, SHOULDER_R, 1), r(HEAD, 2) - mid(SHOULDER_L, SHOULDER_R, 2), 1, 0, 0);
  const limbs = [
    { first: number.armL!, a: SHOULDER_L, hold: chest },
    { first: number.armR!, a: SHOULDER_R, hold: chest },
    { first: number.thighL!, a: HIP_L, hold: hips },
    { first: number.thighR!, a: HIP_R, hold: hips },
  ].map(({ first, a, hold }) => {
    const upper = [0, 1, 2].map((k) => r(a + 1, k) - r(a, k)) as [number, number, number];
    const lower = [0, 1, 2].map((k) => r(a + 2, k) - r(a + 1, k)) as [number, number, number];
    const side = [upper[1] * lower[2] - upper[2] * lower[1], upper[2] * lower[0] - upper[0] * lower[2], upper[0] * lower[1] - upper[1] * lower[0]] as [number, number, number];
    const n = Math.hypot(...side);
    side.forEach((value, k) => (side[k] = value / n));
    frame(stood, first * 9, ...upper, ...side);
    frame(stood, first * 9 + 9, ...lower, ...side);
    frame(stood, first * 9 + 18, ...lower, ...side);
    return { first, a: a * 3, hold: hold * 9, side };
  });
  const neckRest = [0, 1, 2].map((k) => from[head * 3 + k]! - mid(SHOULDER_L, SHOULDER_R, k));
  const hipsRest = [0, 1, 2].map((k) => from[hips * 3 + k]! - mid(HIP_L, HIP_R, k));
  const local = new Float32Array(SPAN);
  /** joint = place + turn * way */
  const hang = (bone: number, x: number, y: number, z: number, turn: number, wx: number, wy: number, wz: number) => {
    for (let k = 0; k < 3; k += 1) joints[bone * 3 + k] = (k === 0 ? x : k === 1 ? y : z) + made[turn * 9 + k * 3]! * wx + made[turn * 9 + k * 3 + 1]! * wy + made[turn * 9 + k * 3 + 2]! * wz;
  };

  return {
    at,
    awake,
    since,
    count: () => list.length,
    start(man, size, vx, vy, vz, wx, wy, wz) {
      wake(man);
      since[man] = 0;
      calm[man] = 0;
      down[man] = 0;
      sizes[man] = size;
      grips[man] = null;
      const o = man * SPAN;
      const cx = (at[o + HIP_L * 3]! + at[o + SHOULDER_R * 3]!) / 2;
      const cy = (at[o + HIP_L * 3 + 1]! + at[o + SHOULDER_R * 3 + 1]!) / 2;
      const cz = (at[o + HIP_L * 3 + 2]! + at[o + SHOULDER_R * 3 + 2]!) / 2;
      const dt = beat;
      for (let i = o; i < o + SPAN; i += 3) {
        const x = at[i]! - cx;
        const y = at[i + 1]! - cy;
        const z = at[i + 2]! - cz;
        was[i] = at[i]! - (vx + wy * z - wz * y) * dt;
        was[i + 1] = at[i + 1]! - (vy + wz * x - wx * z) * dt;
        was[i + 2] = at[i + 2]! - (vz + wx * y - wy * x) * dt;
      }
    },
    push(man, vx, vy, vz, high = 0) {
      const o = man * SPAN;
      if (!awake[man]) {
        wake(man);
        for (let i = o; i < o + SPAN; i += 1) was[i] = at[i]!;
      }
      calm[man] = 0;
      down[man] = 0;
      for (let k = 0; k < WEIGHTS; k += 1) {
        const much = (1 + (k <= HAND_R ? high : -high)) * beat;
        was[o + k * 3] = was[o + k * 3]! - vx * much;
        was[o + k * 3 + 1] = was[o + k * 3 + 1]! - vy * much;
        was[o + k * 3 + 2] = was[o + k * 3 + 2]! - vz * much;
      }
    },
    sleep,
    grip(man, place) {
      grips[man] = place;
      if (place) wake(man);
    },
    step(dt, hulls, landed) {
      const fall = GRAVITY * dt * dt;
      const same = dt / beat;
      const slide = same * (1 - 0.3 * dt);
      const drop = same * (1 - 0.12 * dt);
      const still = 0.66 * dt;
      const most = RISE * dt;
      beat = dt;
      for (let n = list.length - 1; n >= 0; n -= 1) {
        const man = list[n]!;
        const o = man * SPAN;
        const size = sizes[man]!;
        const held = grips[man]!;
        since[man] = since[man]! + dt;
        for (let i = o; i < o + SPAN; i += 3) {
          const x = at[i]!;
          const y = at[i + 1]!;
          const z = at[i + 2]!;
          at[i] = x + (x - was[i]!) * slide;
          at[i + 1] = y + Math.min(most, (y - was[i + 1]!) * drop) - fall;
          at[i + 2] = z + (z - was[i + 2]!) * slide;
          was[i] = x;
          was[i + 1] = y;
          was[i + 2] = z;
        }
        if (held) for (const k of TRUNK) for (let axis = 0; axis < 3; axis += 1) at[o + k * 3 + axis] = held[k * 3 + axis]!;
        for (let round = 0; round < 3; round += 1) {
          for (let c = 0; c < COUNT; c += 1) {
            const a = o + lineA[c]!;
            const b = o + lineB[c]!;
            const dx = at[b]! - at[a]!;
            const dy = at[b + 1]! - at[a + 1]!;
            const dz = at[b + 2]! - at[a + 2]!;
            const long = lengths[c]! * size;
            const d = dx * dx + dy * dy + dz * dz;
            if (only[c] && d >= long * long) continue;
            const now = Math.sqrt(d) || 1e-4;
            const much = (now - long) / now;
            const sa = much * shareA[c]!;
            const sb = much * shareB[c]!;
            at[a] = at[a]! + dx * sa;
            at[a + 1] = at[a + 1]! + dy * sa;
            at[a + 2] = at[a + 2]! + dz * sa;
            at[b] = at[b]! - dx * sb;
            at[b + 1] = at[b + 1]! - dy * sb;
            at[b + 2] = at[b + 2]! - dz * sb;
          }
          if (held) for (const k of TRUNK) for (let axis = 0; axis < 3; axis += 1) at[o + k * 3 + axis] = held[k * 3 + axis]!;
        }
        // Knees bend one way only: out to the front of him.
        knee(o, HIP_L);
        knee(o, HIP_R);
        if (held) continue;
        // The ground stops what falls, and slows down what slides.
        let hit = 0;
        for (let k = 0; k < WEIGHTS; k += 1) {
          const i = o + k * 3;
          const low = THICK[k]!;
          if (at[i + 1]! < low) {
            const speed = was[i + 1]! - at[i + 1]!;
            if (speed > hit && (k === SHOULDER_L || k === SHOULDER_R || k === HIP_L || k === HIP_R || k === HEAD)) hit = speed;
            at[i + 1] = low;
            was[i + 1] = low - speed * 0.18;
            const grab = Math.min(0.9, dt * 12 + Math.min(0.5, speed * 6));
            was[i] = was[i]! + (at[i]! - was[i]!) * grab;
            was[i + 2] = was[i + 2]! + (at[i + 2]! - was[i + 2]!) * grab;
          }
        }
        if (hit > 2.7 * dt && !down[man]) {
          down[man] = 1;
          landed(man, hit / dt);
        }
        const mx = at[o + HIP_L * 3]!;
        const mz = at[o + HIP_L * 3 + 2]!;
        const out = mx * mx + mz * mz;
        if (out > EDGE * EDGE) {
          const far = Math.sqrt(out);
          const back = (EDGE - far) / far;
          for (let i = o; i < o + SPAN; i += 3) {
            at[i] = at[i]! + mx * back;
            at[i + 2] = at[i + 2]! + mz * back;
            was[i] = was[i]! + (at[i]! - was[i]!) * 0.7;
            was[i + 2] = was[i + 2]! + (at[i + 2]! - was[i + 2]!) * 0.7;
          }
        }
        for (let h = 0; h < hulls.length; h += 4) {
          const hx = hulls[h]!;
          const hy = hulls[h + 1]!;
          const hz = hulls[h + 2]!;
          const wide = hulls[h + 3]!;
          if ((mx - hx) ** 2 + (mz - hz) ** 2 > (wide + 1.3) ** 2) continue;
          for (let k = 0; k < WEIGHTS; k += 1) {
            const i = o + k * 3;
            const dx = at[i]! - hx;
            const dy = at[i + 1]! - hy;
            const dz = at[i + 2]! - hz;
            const reach = wide + THICK[k]!;
            const d = dx * dx + dy * dy + dz * dz;
            if (d >= reach * reach || d < 1e-6) continue;
            const much = (reach / Math.sqrt(d) - 1) * 0.5;
            at[i] = at[i]! + dx * much;
            at[i + 1] = at[i + 1]! + Math.max(0, dy * much);
            at[i + 2] = at[i + 2]! + dz * much;
          }
        }
        // Who hardly moves for a moment lies still.
        let moved = 0;
        for (const k of [HEAD, SHOULDER_L, HIP_R, ANKLE_L, ANKLE_R, HAND_R]) {
          const i = o + k * 3;
          moved = Math.max(moved, Math.abs(at[i]! - was[i]!) + Math.abs(at[i + 1]! - was[i + 1]!) + Math.abs(at[i + 2]! - was[i + 2]!));
        }
        calm[man] = moved < still ? calm[man]! + dt : 0;
        if (calm[man]! > 0.25 || since[man]! > 6) sleep(man);
      }
    },
    speed(man) {
      if (!awake[man]) return 0;
      const i = man * SPAN + SHOULDER_L * 3;
      return Math.hypot(at[i]! - was[i]!, at[i + 1]! - was[i + 1]!, at[i + 2]! - was[i + 2]!) / beat;
    },
    middle(man, out) {
      const o = man * SPAN;
      for (let k = 0; k < 3; k += 1) out[k] = (at[o + HIP_L * 3 + k]! + at[o + HIP_R * 3 + k]!) / 2;
    },
    lies(man, out) {
      const o = man * SPAN;
      const p = (k: number, axis: number): number => at[o + k * 3 + axis]!;
      const ux = p(SHOULDER_L, 0) + p(SHOULDER_R, 0) - p(HIP_L, 0) - p(HIP_R, 0);
      const uz = p(SHOULDER_L, 2) + p(SHOULDER_R, 2) - p(HIP_L, 2) - p(HIP_R, 2);
      const sx = p(SHOULDER_L, 0) - p(SHOULDER_R, 0) + p(HIP_L, 0) - p(HIP_R, 0);
      const sz = p(SHOULDER_L, 2) - p(SHOULDER_R, 2) + p(HIP_L, 2) - p(HIP_R, 2);
      // His front looks along (to his left) x (up along his back).
      out.back = sz * ux - sx * uz > 0;
      out.x = ux;
      out.z = uz;
    },
    rows(man, size, out, o, x, y, z, yaw) {
      const s = man * SPAN;
      const sin = Math.sin(yaw) / size;
      const cos = Math.cos(yaw) / size;
      for (let i = 0; i < SPAN; i += 3) {
        const px = at[s + i]! - x;
        const pz = at[s + i + 2]! - z;
        local[i] = px * cos - pz * sin;
        local[i + 1] = (at[s + i + 1]! - y) / size;
        local[i + 2] = pz * cos + px * sin;
      }
      const l = local;
      const [sl, sr, hl, hr] = [SHOULDER_L * 3, SHOULDER_R * 3, HIP_L * 3, HIP_R * 3];
      const nx = (l[sl]! + l[sr]!) / 2;
      const ny = (l[sl + 1]! + l[sr + 1]!) / 2;
      const nz = (l[sl + 2]! + l[sr + 2]!) / 2;
      const mx = (l[hl]! + l[hr]!) / 2;
      const my = (l[hl + 1]! + l[hr + 1]!) / 2;
      const mz = (l[hl + 2]! + l[hr + 2]!) / 2;
      const hx = l[hl]! - l[hr]!;
      const hy = l[hl + 1]! - l[hr + 1]!;
      const hz = l[hl + 2]! - l[hr + 2]!;
      const cx = l[sl]! - l[sr]!;
      const cy = l[sl + 1]! - l[sr + 1]!;
      const cz = l[sl + 2]! - l[sr + 2]!;
      turned(hips, nx - mx, ny - my, nz - mz, hx, hy, hz);
      turned(chest, nx - mx, ny - my, nz - mz, cx, cy, cz);
      turned(spine, nx - mx, ny - my, nz - mz, hx * 1.6 + cx, hy * 1.6 + cy, hz * 1.6 + cz);
      turned(head, l[0]! - nx, l[1]! - ny, l[2]! - nz, cx, cy, cz);
      hang(hips, mx, my, mz, hips, hipsRest[0]!, hipsRest[1]!, hipsRest[2]!);
      hang(spine, joints[hips * 3]!, joints[hips * 3 + 1]!, joints[hips * 3 + 2]!, hips, from[spine * 3]! - from[hips * 3]!, from[spine * 3 + 1]! - from[hips * 3 + 1]!, from[spine * 3 + 2]! - from[hips * 3 + 2]!);
      hang(chest, joints[spine * 3]!, joints[spine * 3 + 1]!, joints[spine * 3 + 2]!, spine, from[chest * 3]! - from[spine * 3]!, from[chest * 3 + 1]! - from[spine * 3 + 1]!, from[chest * 3 + 2]! - from[spine * 3 + 2]!);
      hang(head, nx, ny, nz, chest, neckRest[0]!, neckRest[1]!, neckRest[2]!);
      for (const { first, a, hold, side } of limbs) {
        const ux = l[a + 3]! - l[a]!;
        const uy = l[a + 4]! - l[a + 1]!;
        const uz = l[a + 5]! - l[a + 2]!;
        const lx = l[a + 6]! - l[a + 3]!;
        const ly = l[a + 7]! - l[a + 4]!;
        const lz = l[a + 8]! - l[a + 5]!;
        // A straight limb has no side of its own. Then it is the one that the trunk gives it.
        const px = uy * lz - uz * ly + 0.02 * (made[hold]! * side[0] + made[hold + 1]! * side[1] + made[hold + 2]! * side[2]);
        const py = uz * lx - ux * lz + 0.02 * (made[hold + 3]! * side[0] + made[hold + 4]! * side[1] + made[hold + 5]! * side[2]);
        const pz = ux * ly - uy * lx + 0.02 * (made[hold + 6]! * side[0] + made[hold + 7]! * side[1] + made[hold + 8]! * side[2]);
        turned(first, ux, uy, uz, px, py, pz);
        turned(first + 1, lx, ly, lz, px, py, pz);
        for (let k = 0; k < 9; k += 1) made[first * 9 + 18 + k] = made[first * 9 + 9 + k]!;
        for (let k = 0; k < 6; k += 1) joints[first * 3 + k] = l[a + k]!;
        hang(first + 2, l[a + 3]!, l[a + 4]!, l[a + 5]!, first + 1, from[first * 3 + 6]! - from[first * 3 + 3]!, from[first * 3 + 7]! - from[first * 3 + 4]!, from[first * 3 + 8]! - from[first * 3 + 5]!);
      }
      for (let i = 0; i < bones.length; i += 1) {
        const bx = from[i * 3]!;
        const by = from[i * 3 + 1]!;
        const bz = from[i * 3 + 2]!;
        for (let k = 0; k < 3; k += 1) {
          const m = i * 9 + k * 3;
          const to = o + i * 12 + k * 4;
          out[to] = made[m]!;
          out[to + 1] = made[m + 1]!;
          out[to + 2] = made[m + 2]!;
          out[to + 3] = joints[i * 3 + k]! - made[m]! * bx - made[m + 1]! * by - made[m + 2]! * bz;
        }
      }
    },
  };

  function knee(o: number, hip: number): void {
    const a = o + hip * 3;
    const s = o + SHOULDER_L * 3;
    const t = o + SHOULDER_R * 3;
    const hl = o + HIP_L * 3;
    const hr = o + HIP_R * 3;
    const ux = at[s]! + at[t]! - at[hl]! - at[hr]!;
    const uy = at[s + 1]! + at[t + 1]! - at[hl + 1]! - at[hr + 1]!;
    const uz = at[s + 2]! + at[t + 2]! - at[hl + 2]! - at[hr + 2]!;
    const sx = at[hl]! - at[hr]!;
    const sy = at[hl + 1]! - at[hr + 1]!;
    const sz = at[hl + 2]! - at[hr + 2]!;
    let fx = sy * uz - sz * uy;
    let fy = sz * ux - sx * uz;
    let fz = sx * uy - sy * ux;
    const n = 1 / (Math.sqrt(fx * fx + fy * fy + fz * fz) || 1);
    fx *= n;
    fy *= n;
    fz *= n;
    const k = a + 3;
    const e = a + 6;
    const bent = (at[k]! - (at[a]! + at[e]!) / 2) * fx + (at[k + 1]! - (at[a + 1]! + at[e + 1]!) / 2) * fy + (at[k + 2]! - (at[a + 2]! + at[e + 2]!) / 2) * fz;
    if (bent < 0.01) {
      const much = clamp(0.01 - bent, 0, 0.12) * 0.6;
      at[k] = at[k]! + fx * much;
      at[k + 1] = at[k + 1]! + fy * much;
      at[k + 2] = at[k + 2]! + fz * much;
      at[e] = at[e]! - fx * much * 0.6;
      at[e + 1] = at[e + 1]! - fy * much * 0.6;
      at[e + 2] = at[e + 2]! - fz * much * 0.6;
    }
  }
}

const TRUNK = [SHOULDER_L, SHOULDER_R, HIP_L, HIP_R];
