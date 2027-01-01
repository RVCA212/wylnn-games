/**
 * Turns in space as four numbers (x, y, z, w) in a long list, so that a
 * hundred skeletons need no objects. Every function takes the lists and where
 * in them to read and write. Writing over what it reads is fine.
 */
type List = Float32Array | Float64Array | number[];

export function setQuat(out: List, o: number, x: number, y: number, z: number, w: number): void {
  out[o] = x;
  out[o + 1] = y;
  out[o + 2] = z;
  out[o + 3] = w;
}

/** First b, then a. */
export function mulQuat(out: List, o: number, a: List, i: number, b: List, k: number): void {
  const ax = a[i]!;
  const ay = a[i + 1]!;
  const az = a[i + 2]!;
  const aw = a[i + 3]!;
  const bx = b[k]!;
  const by = b[k + 1]!;
  const bz = b[k + 2]!;
  const bw = b[k + 3]!;
  out[o] = aw * bx + ax * bw + ay * bz - az * by;
  out[o + 1] = aw * by - ax * bz + ay * bw + az * bx;
  out[o + 2] = aw * bz + ax * by - ay * bx + az * bw;
  out[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
}

/** Turned around the axis (x, y, z), which has length 1. */
export function axisQuat(out: List, o: number, x: number, y: number, z: number, angle: number): void {
  const s = Math.sin(angle / 2);
  setQuat(out, o, x * s, y * s, z * s, Math.cos(angle / 2));
}

/** Around z first, then x, then y: lean, nod and turn of a body that looks along z. */
export function eulerQuat(out: List, o: number, x: number, y: number, z: number): void {
  const cx = Math.cos(x / 2);
  const sx = Math.sin(x / 2);
  const cy = Math.cos(y / 2);
  const sy = Math.sin(y / 2);
  const cz = Math.cos(z / 2);
  const sz = Math.sin(z / 2);
  out[o] = sx * cy * cz + cx * sy * sz;
  out[o + 1] = cx * sy * cz - sx * cy * sz;
  out[o + 2] = cx * cy * sz - sx * sy * cz;
  out[o + 3] = cx * cy * cz + sx * sy * sz;
}

/** Turns the arrow v at k. */
export function turnArrow(out: List, o: number, q: List, i: number, v: List, k: number): void {
  const x = v[k]!;
  const y = v[k + 1]!;
  const z = v[k + 2]!;
  const qx = q[i]!;
  const qy = q[i + 1]!;
  const qz = q[i + 2]!;
  const qw = q[i + 3]!;
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  out[o] = x + qw * tx + qy * tz - qz * ty;
  out[o + 1] = y + qw * ty + qz * tx - qx * tz;
  out[o + 2] = z + qw * tz + qx * ty - qy * tx;
}

/** The shortest turn from the direction (ax, ay, az) to (bx, by, bz). They do not need to have length 1. */
export function arcQuat(out: List, o: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
  const long = Math.sqrt((ax * ax + ay * ay + az * az) * (bx * bx + by * by + bz * bz)) || 1;
  const d = ax * bx + ay * by + az * bz;
  let x = ay * bz - az * by;
  let y = az * bx - ax * bz;
  let z = ax * by - ay * bx;
  let w = long + d;
  if (w < long * 1e-5) {
    // Right the other way: around any axis across it.
    w = 0;
    if (Math.abs(ax) > Math.abs(az)) [x, y, z] = [-ay, ax, 0];
    else [x, y, z] = [0, -az, ay];
  }
  const n = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
  setQuat(out, o, x * n, y * n, z * n, w * n);
}

/** From a to b, the short way, in a straight line. Good enough for turns that are not far apart. */
export function mixQuat(out: List, o: number, a: List, i: number, b: List, k: number, t: number): void {
  const ax = a[i]!;
  const ay = a[i + 1]!;
  const az = a[i + 2]!;
  const aw = a[i + 3]!;
  const bx = b[k]!;
  const by = b[k + 1]!;
  const bz = b[k + 2]!;
  const bw = b[k + 3]!;
  const s = ax * bx + ay * by + az * bz + aw * bw < 0 ? -t : t;
  const r = 1 - t;
  const x = ax * r + bx * s;
  const y = ay * r + by * s;
  const z = az * r + bz * s;
  const w = aw * r + bw * s;
  const n = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
  setQuat(out, o, x * n, y * n, z * n, w * n);
}

/** Three rows of four numbers: turned by q, and moved so that `from` lands on `to`. */
export function rowsOf(out: List, o: number, q: List, i: number, from: List, f: number, to: List, t: number): void {
  const x = q[i]!;
  const y = q[i + 1]!;
  const z = q[i + 2]!;
  const w = q[i + 3]!;
  const a = 1 - 2 * (y * y + z * z);
  const b = 2 * (x * y - z * w);
  const c = 2 * (x * z + y * w);
  const d = 2 * (x * y + z * w);
  const e = 1 - 2 * (x * x + z * z);
  const g = 2 * (y * z - x * w);
  const h = 2 * (x * z - y * w);
  const j = 2 * (y * z + x * w);
  const k = 1 - 2 * (x * x + y * y);
  const fx = from[f]!;
  const fy = from[f + 1]!;
  const fz = from[f + 2]!;
  out[o] = a;
  out[o + 1] = b;
  out[o + 2] = c;
  out[o + 3] = to[t]! - (a * fx + b * fy + c * fz);
  out[o + 4] = d;
  out[o + 5] = e;
  out[o + 6] = g;
  out[o + 7] = to[t + 1]! - (d * fx + e * fy + g * fz);
  out[o + 8] = h;
  out[o + 9] = j;
  out[o + 10] = k;
  out[o + 11] = to[t + 2]! - (h * fx + j * fy + k * fz);
}
