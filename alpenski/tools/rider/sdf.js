import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

/**
 * Lille værksted til bløde former: beskriv en form som en afstandsfunktion, og få et jævnt net ud ("surface nets").
 * Bruges til tøj, hjelm, handsker og støvler, så alt kan laves om med tal i stedet for færdige modeller.
 */
export const len = Math.hypot;
export const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const smaxf = (a, b, k) => -smin(-a, -b, k);
export const sphere = (x, y, z, cx, cy, cz, r) => len(x - cx, y - cy, z - cz) - r;
export const ellipsoid = (x, y, z, cx, cy, cz, a, b, c) => {
  const px = (x - cx) / a,
    py = (y - cy) / b,
    pz = (z - cz) / c,
    k0 = len(px, py, pz),
    k1 = len(px / a, py / b, pz / c);
  return k1 < 1e-9 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1;
};
/** Kapsel fra a til b med radius ra til rb. sx/sz trykker den flad i bestemte retninger. */
export const cone = (x, y, z, a, b, ra, rb) => {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    dz = b[2] - a[2],
    px = x - a[0],
    py = y - a[1],
    pz = z - a[2],
    t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)));
  return len(px - dx * t, py - dy * t, pz - dz * t) - (ra + (rb - ra) * t);
};
export const box = (x, y, z, cx, cy, cz, hx, hy, hz, r = 0) => {
  const qx = Math.abs(x - cx) - hx + r,
    qy = Math.abs(y - cy) - hy + r,
    qz = Math.abs(z - cz) - hz + r;
  return len(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
};

/** Surface nets. fn(x,y,z) < 0 er indeni. Returnerer {pos, tri, quad}. */
export function surfaceNets(fn, min, max, h) {
  const nx = Math.ceil((max[0] - min[0]) / h) + 1,
    ny = Math.ceil((max[1] - min[1]) / h) + 1,
    nz = Math.ceil((max[2] - min[2]) / h) + 1,
    F = new Float32Array(nx * ny * nz),
    at = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) F[at(i, j, k)] = fn(min[0] + i * h, min[1] + j * h, min[2] + k * h);
  const vid = new Int32Array(F.length).fill(-1),
    pos = [],
    corner = [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
      [0, 0, 1],
      [1, 0, 1],
      [0, 1, 1],
      [1, 1, 1],
    ],
    edges = [
      [0, 1],
      [2, 3],
      [4, 5],
      [6, 7],
      [0, 2],
      [1, 3],
      [4, 6],
      [5, 7],
      [0, 4],
      [1, 5],
      [2, 6],
      [3, 7],
    ],
    f = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let m = 0;
        for (let c = 0; c < 8; c++) {
          f[c] = F[at(i + corner[c][0], j + corner[c][1], k + corner[c][2])];
          if (f[c] < 0) m |= 1 << c;
        }
        if (m === 0 || m === 255) continue;
        let x = 0,
          y = 0,
          z = 0,
          n = 0;
        for (const [a, b] of edges) {
          if (f[a] < 0 === f[b] < 0) continue;
          const t = f[a] / (f[a] - f[b]);
          x += corner[a][0] + (corner[b][0] - corner[a][0]) * t;
          y += corner[a][1] + (corner[b][1] - corner[a][1]) * t;
          z += corner[a][2] + (corner[b][2] - corner[a][2]) * t;
          n++;
        }
        vid[at(i, j, k)] = pos.length / 3;
        pos.push(min[0] + (i + x / n) * h, min[1] + (j + y / n) * h, min[2] + (k + z / n) * h);
      }
  const quad = [],
    q = (a, b, c, d, flip) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      if (flip) quad.push(a, d, c, b);
      else quad.push(a, b, c, d);
    };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const s = F[at(i, j, k)] < 0;
        if (s !== F[at(i + 1, j, k)] < 0)
          q(vid[at(i, j - 1, k - 1)], vid[at(i, j, k - 1)], vid[at(i, j, k)], vid[at(i, j - 1, k)], !s);
        if (s !== F[at(i, j + 1, k)] < 0)
          q(vid[at(i - 1, j, k - 1)], vid[at(i - 1, j, k)], vid[at(i, j, k)], vid[at(i, j, k - 1)], !s);
        if (s !== F[at(i, j, k + 1)] < 0)
          q(vid[at(i - 1, j - 1, k)], vid[at(i, j - 1, k)], vid[at(i, j, k)], vid[at(i - 1, j, k)], !s);
      }
  return { pos: Float32Array.from(pos), quad: Uint32Array.from(quad) };
}

/** Skubber punkterne helt ind på overfladen langs gradienten og returnerer normaler. */
export function project(fn, pos, steps = 3, e = 0.0015) {
  const nrm = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    let x = pos[i],
      y = pos[i + 1],
      z = pos[i + 2],
      gx = 0,
      gy = 1,
      gz = 0;
    for (let s = 0; s <= steps; s++) {
      gx = fn(x + e, y, z) - fn(x - e, y, z);
      gy = fn(x, y + e, z) - fn(x, y - e, z);
      gz = fn(x, y, z + e) - fn(x, y, z - e);
      const l = len(gx, gy, gz) || 1,
        d = fn(x, y, z),
        g = Math.max(0.35, l / (2 * e));
      gx /= l;
      gy /= l;
      gz /= l;
      if (s === steps) break;
      x -= (gx * d) / g;
      y -= (gy * d) / g;
      z -= (gz * d) / g;
    }
    pos[i] = x;
    pos[i + 1] = y;
    pos[i + 2] = z;
    nrm[i] = gx;
    nrm[i + 1] = gy;
    nrm[i + 2] = gz;
  }
  return nrm;
}

/** Færdig fast form med normaler og farvezone pr. punkt (zone(x,y,z) -> [r,g,b] eller tal). */
export function solid(fn, min, max, h, zone) {
  const { pos, quad } = surfaceNets(fn, min, max, h),
    nrm = project(fn, pos, 3, h * 0.12),
    idx = new Uint32Array((quad.length / 4) * 6);
  for (let i = 0, k = 0; i < quad.length; i += 4) {
    idx[k++] = quad[i];
    idx[k++] = quad[i + 1];
    idx[k++] = quad[i + 2];
    idx[k++] = quad[i];
    idx[k++] = quad[i + 2];
    idx[k++] = quad[i + 3];
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nrm, 3));
  if (zone) {
    const z = new Float32Array(pos.length / 3);
    for (let i = 0; i < z.length; i++) z[i] = zone(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    g.setAttribute('zone', new BufferAttribute(z, 1));
  }
  g.setIndex(new BufferAttribute(idx, 1));
  return g;
}
export const v3 = (x, y, z) => new Vector3(x, y, z);
