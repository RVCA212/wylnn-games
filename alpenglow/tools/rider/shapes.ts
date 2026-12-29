/** Shapes as distances: how far a place is from the surface, less than nothing inside. */

export type P = readonly [number, number, number];
export type Shape = (x: number, y: number, z: number) => number;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** A limb: round at both ends, with another thickness at each. */
export function limb(a: P, b: P, ra: number, rb: number): Shape {
  const bax = b[0] - a[0];
  const bay = b[1] - a[1];
  const baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = ra - rb;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  return (x, y, z) => {
    const px = x - a[0];
    const py = y - a[1];
    const pz = z - a[2];
    const t = px * bax + py * bay + pz * baz;
    const s = t - l2;
    const qx = px * l2 - bax * t;
    const qy = py * l2 - bay * t;
    const qz = pz * l2 - baz * t;
    const x2 = qx * qx + qy * qy + qz * qz;
    const y2 = t * t * l2;
    const z2 = s * s * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(s) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb;
    if (Math.sign(t) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra;
    return (Math.sqrt(x2 * a2 * il2) + t * rr) * il2 - ra;
  };
}

/** An egg with three different radii. */
export function egg(c: P, r: P): Shape {
  return (x, y, z) => {
    const px = (x - c[0]) / r[0];
    const py = (y - c[1]) / r[1];
    const pz = (z - c[2]) / r[2];
    const k0 = Math.hypot(px, py, pz);
    const k1 = Math.hypot(px / r[0], py / r[1], pz / r[2]);
    return k1 < 1e-9 ? -Math.min(r[0], r[1], r[2]) : (k0 * (k0 - 1)) / k1;
  };
}

/** A box with round edges. */
export function block(c: P, half: P, round: number): Shape {
  return (x, y, z) => {
    const qx = Math.abs(x - c[0]) - half[0] + round;
    const qy = Math.abs(y - c[1]) - half[1] + round;
    const qz = Math.abs(z - c[2]) - half[2] + round;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - round;
  };
}

/** An upright tube whose cross-section is an ellipse that changes with the height: rows of z, half width, half depth, middle in y. */
export function trunk(rows: readonly (readonly [number, number, number, number])[]): Shape {
  const first = rows[0]!;
  const last = rows[rows.length - 1]!;
  return (x, y, z) => {
    let i = 0;
    while (i + 2 < rows.length && z > rows[i + 1]![0]) i += 1;
    const a = rows[i]!;
    const b = rows[i + 1]!;
    let t = clamp01((z - a[0]) / (b[0] - a[0]));
    t = t * t * (3 - 2 * t);
    const w = a[1] + (b[1] - a[1]) * t;
    const d = a[2] + (b[2] - a[2]) * t;
    const c = a[3] + (b[3] - a[3]) * t;
    const px = x / w;
    const py = (y - c) / d;
    // A little squarer than an ellipse.
    const k = (Math.abs(px) ** 2.35 + Math.abs(py) ** 2.35) ** (1 / 2.35);
    const side = (k - 1) * Math.min(w, d);
    const end = Math.max(first[0] - z, z - last[0]);
    return end > 0 && side > 0 ? Math.hypot(end, side) : Math.max(end, side);
  };
}

/** The nearer of two distances, with a soft seam `k` metres wide. */
export function melt(k: number, d: number, e: number): number {
  const h = Math.max(k - Math.abs(d - e), 0) / k;
  return Math.min(d, e) - (h * h * k) / 4;
}

/** What is left of the first when the second is taken away. */
export const carve = (k: number, d: number, e: number): number => -melt(k, -d, e);

/** Several shapes as one, with soft seams. */
export function join(k: number, ...shapes: Shape[]): Shape {
  return (x, y, z) => {
    let d = shapes[0]!(x, y, z);
    for (let i = 1; i < shapes.length; i += 1) d = melt(k, d, shapes[i]!(x, y, z));
    return d;
  };
}

/** The same on both sides of the body. */
export const both = (shape: Shape): Shape => (x, y, z) => Math.min(shape(x, y, z), shape(-x, y, z));

export interface Skin {
  position: number[];
  normal: number[];
  index: number[];
}

/** The surface of a shape as triangles with sides about `size` long. */
export function skin(shape: Shape, low: P, high: P, size: number, sharp = 0.0025): Skin {
  const nx = Math.ceil((high[0] - low[0]) / size) + 1;
  const ny = Math.ceil((high[1] - low[1]) / size) + 1;
  const nz = Math.ceil((high[2] - low[2]) / size) + 1;
  const field = new Float32Array(nx * ny * nz);
  const at = (i: number, j: number, k: number): number => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k += 1) for (let j = 0; j < ny; j += 1) for (let i = 0; i < nx; i += 1) field[at(i, j, k)] = shape(low[0] + i * size, low[1] + j * size, low[2] + k * size);
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  const corner = new Int32Array(nx * ny * nz).fill(-1);
  for (let k = 0; k + 1 < nz; k += 1) {
    for (let j = 0; j + 1 < ny; j += 1) {
      for (let i = 0; i + 1 < nx; i += 1) {
        // One corner in every cell that the surface goes through: the middle of its crossings with the edges.
        let x = 0;
        let y = 0;
        let z = 0;
        let count = 0;
        const v = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => field[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]!);
        if (v.every((d) => d > 0) || v.every((d) => d <= 0)) continue;
        for (const [a, b] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]] as const) {
          if (v[a]! > 0 === v[b]! > 0) continue;
          const t = v[a]! / (v[a]! - v[b]!);
          x += (a & 1) + ((b & 1) - (a & 1)) * t;
          y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          z += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
          count += 1;
        }
        let px = low[0] + (i + x / count) * size;
        let py = low[1] + (j + y / count) * size;
        let pz = low[2] + (k + z / count) * size;
        const slope = (e: number): [number, number, number] => [shape(px + e, py, pz) - shape(px - e, py, pz), shape(px, py + e, pz) - shape(px, py - e, pz), shape(px, py, pz + e) - shape(px, py, pz - e)];
        for (let step = 0; step < 3; step += 1) {
          const g = slope(0.001);
          const l = Math.hypot(...g) || 1;
          const d = Math.max(-size * 0.4, Math.min(size * 0.4, shape(px, py, pz)));
          px -= (g[0] / l) * d;
          py -= (g[1] / l) * d;
          pz -= (g[2] / l) * d;
        }
        const g = slope(sharp);
        const l = Math.hypot(...g) || 1;
        corner[at(i, j, k)] = position.length / 3;
        position.push(px, py, pz);
        normal.push(g[0] / l, g[1] / l, g[2] / l);
      }
    }
  }
  const quad = (a: number, b: number, c: number, d: number, turned: boolean): void => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    // Split along the shorter diagonal.
    const long = (p: number, q: number): number => Math.hypot(position[p * 3]! - position[q * 3]!, position[p * 3 + 1]! - position[q * 3 + 1]!, position[p * 3 + 2]! - position[q * 3 + 2]!);
    const tris = long(a, c) < long(b, d) ? [a, b, c, a, c, d] : [a, b, d, b, c, d];
    if (turned) index.push(...tris.reverse());
    else index.push(...tris);
  };
  for (let k = 1; k + 1 < nz; k += 1) {
    for (let j = 1; j + 1 < ny; j += 1) {
      for (let i = 1; i + 1 < nx; i += 1) {
        const inside = field[at(i, j, k)]! <= 0;
        if (inside !== field[at(i + 1, j, k)]! <= 0) quad(corner[at(i, j - 1, k - 1)]!, corner[at(i, j, k - 1)]!, corner[at(i, j, k)]!, corner[at(i, j - 1, k)]!, !inside);
        if (inside !== field[at(i, j + 1, k)]! <= 0) quad(corner[at(i - 1, j, k - 1)]!, corner[at(i - 1, j, k)]!, corner[at(i, j, k)]!, corner[at(i, j, k - 1)]!, !inside);
        if (inside !== field[at(i, j, k + 1)]! <= 0) quad(corner[at(i - 1, j - 1, k)]!, corner[at(i, j - 1, k)]!, corner[at(i, j, k)]!, corner[at(i - 1, j, k)]!, !inside);
      }
    }
  }
  return { position, normal, index };
}
