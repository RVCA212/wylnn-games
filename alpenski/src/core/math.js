import { Quaternion, Vector3 } from 'three';

export const DEG = Math.PI / 180;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt);
export const wrapPi = (a) => {
  a = (a + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
};
/** Glat maksimum med endelig støtte: præcis max(a,b) når |a-b| > k. */
export const smax = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
};

export const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
export const Q = (x = 0, y = 0, z = 0, w = 1) => new Quaternion(x, y, z, w);
export const AX = Object.freeze(V(1, 0, 0)),
  AY = Object.freeze(V(0, 1, 0)),
  AZ = Object.freeze(V(0, 0, 1));
export const qAxis = (axis, ang, out = Q()) => out.setFromAxisAngle(axis, ang);

/** Rotationsvektor (akse * vinkel, korteste vej) for q. */
export function rotVec(q, out) {
  let { x, y, z, w } = q;
  if (w < 0) {
    x = -x;
    y = -y;
    z = -z;
    w = -w;
  }
  const s = Math.hypot(x, y, z);
  if (s < 1e-9) return out.set(0, 0, 0);
  const a = (2 * Math.atan2(s, w)) / s;
  return out.set(x * a, y * a, z * a);
}

/** Rotationsvinklen om `axis` i q (swing/twist-opdeling). */
export function twistAngle(q, axis) {
  const d = q.x * axis.x + q.y * axis.y + q.z * axis.z;
  return wrapPi(2 * Math.atan2(d, q.w));
}

/** Deterministisk tilfældighed. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 2D gradientstøj i [-1, 1]. */
export function makeNoise(seed) {
  const r = rng(seed),
    p = new Uint8Array(512),
    gx = new Float32Array(256),
    gy = new Float32Array(256);
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  for (let i = 0; i < 256; i++) {
    const a = r() * Math.PI * 2;
    gx[i] = Math.cos(a);
    gy[i] = Math.sin(a);
  }
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y) => {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      xf = x - xi,
      yf = y - yi,
      X = xi & 255,
      Y = yi & 255;
    const a = p[p[X] + Y],
      b = p[p[(X + 1) & 255] + Y],
      c = p[p[X] + ((Y + 1) & 255)],
      d = p[p[(X + 1) & 255] + ((Y + 1) & 255)];
    const u = fade(xf),
      v = fade(yf);
    const n00 = gx[a] * xf + gy[a] * yf,
      n10 = gx[b] * (xf - 1) + gy[b] * yf;
    const n01 = gx[c] * xf + gy[c] * (yf - 1),
      n11 = gx[d] * (xf - 1) + gy[d] * (yf - 1);
    return 1.5 * (n00 + u * (n10 - n00) + v * (n01 - n00 + u * (n11 - n01 - n10 + n00)));
  };
}
export const fbm = (n, x, y, oct = 4, lac = 2.03, gain = 0.5) => {
  let a = 1,
    f = 1,
    s = 0;
  for (let i = 0; i < oct; i++) {
    s += a * n(x * f + i * 17.3, y * f - i * 9.1);
    a *= gain;
    f *= lac;
  }
  return s;
};
