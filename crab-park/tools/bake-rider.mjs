/**
 * Shapes the skier: a body, a hoodie, trousers, boots, mittens, a head with a hat and goggles, and two skis that bend.
 * The shapes are described as distances (`rider/sdf.js`) and become one mesh that hangs on the 24 parts of the
 * simulated skier. Head, hat, goggles, boots and skis follow `render/riderview.js` of Crab Park.
 * Usage: node tools/bake-rider.mjs
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Quaternion, Vector3 } from 'three';
import { BODY, SKIS } from '../src/core/config.js';
import { PART, makeSkeleton } from '../src/core/pose.js';
import { packNumbers } from '../src/world/pack.ts';
import { STUFF } from '../src/world/stuff.ts';
import { box, cone, ellipsoid, len, smaxf, smin, solid } from './rider/sdf.js';

const S = makeSkeleton(BODY), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ how the body stands while it is dressed
const OUT = 0.62; // the arms are held away from the body by this angle
const ankle = 0.125, knee = ankle + S.shin, hip = knee + S.thigh, pelvis = hip + S.hipDrop, abdomen = pelvis + S.toSpine1 + S.abd / 2, chest = abdomen + S.abd / 2 + S.chest / 2, shoulder = chest - S.chest / 2 + S.shoulderUp, neck = chest - S.chest / 2 + S.neckUp, head = neck + S.headUp;
const bind = Array.from({ length: 24 }, () => ({ p: new Vector3(), q: new Quaternion() }));
const put = (name, x, y, z = 0) => bind[PART[name]].p.set(x, y, z);
put('pelvis', 0, pelvis); put('abdomen', 0, abdomen); put('chest', 0, chest); put('head', 0, head);
const arms = [], LEG = 0.012;
for (const [k, side] of [['L', -1], ['R', 1]]) {
  const way = [side * Math.sin(OUT), -Math.cos(OUT)], at = (d) => [side * S.shoulderW + way[0] * d, shoulder + way[1] * d, 0], q = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), side * OUT);
  arms.push({ side, at, shoulder: at(0), elbow: at(S.upper), wrist: at(S.upper + S.fore), hand: at(S.upper + S.grip) });
  bind[PART[`armU${k}`]].p.set(...at(S.upper / 2)); bind[PART[`armU${k}`]].q.copy(q);
  bind[PART[`armL${k}`]].p.set(...at(S.upper + S.fore / 2)); bind[PART[`armL${k}`]].q.copy(q);
  put(`thigh${k}`, side * S.hipW, knee + S.thigh / 2); put(`shin${k}`, side * S.hipW, ankle + S.shin / 2); put(`boot${k}`, side * S.hipW, 0.105, -0.045);
}

// ------------------------------------------------------------------ shapes, all in metres where the body stands
const { sin, cos, abs, max, min } = Math;
/** Cloth hangs in soft folds. */
const fold = (x, y, z, a) => a * (sin(y * 38 + x * 21 + sin(z * 19) * 1.7) * 0.5 + sin(y * 61 - z * 34 + sin(x * 27) * 2) * 0.32);

const HEM = pelvis - 0.125;
const trunk = (x, y, z) => {
  const Z = (z - 0.004) / 0.74;
  let d = cone(x, y, Z, [0, HEM + 0.02, 0], [0, abdomen, 0], 0.196, 0.178);
  d = smin(d, cone(x, y, Z, [0, abdomen, 0], [0, chest + 0.05, 0], 0.178, 0.186), 0.05);
  d = smin(d, cone(x, y, z / 0.9, [-0.135, shoulder - 0.012, 0.008], [0.135, shoulder - 0.012, 0.008], 0.084, 0.084), 0.07);
  return d;
};
const hoodie = (x, y, z) => {
  let d = trunk(x, y, z);
  for (const { shoulder: a, elbow: e, wrist: w } of arms) {
    const up = cone(x, y, z, a, e, 0.086, 0.08), low = cone(x, y, z, e, w, 0.08, 0.071);
    d = smin(d, smin(up, low, 0.03), 0.055);
  }
  d += fold(x, y, z, 0.0052);
  // the belly pocket, the band at the hem, and the hood that lies on the back
  d = smin(d, max(box(x, y, z, 0, pelvis + 0.035, -0.1, 0.13 - max(0, y - pelvis) * 0.45, 0.085, 0.066, 0.03), trunk(x, y, z) - 0.012), 0.008);
  d = smaxf(d, HEM - y, 0.02);
  let h = ellipsoid(x, y, z, 0, neck - 0.012, 0.074, 0.122, 0.082, 0.098);
  h = smin(h, cone(x, y, z / 0.95, [-0.052, neck + 0.004, -0.02], [0.052, neck + 0.004, -0.02], 0.058, 0.058), 0.05);
  h = smaxf(h, -ellipsoid(x, y, z, 0, neck + 0.075, 0.028, 0.074, 0.088, 0.078), 0.02);
  return smin(d, h, 0.03);
};
const CUFF = 0.075;
const pants = (x, y, z) => {
  let d = cone(x, y, z / 0.8, [0, pelvis - 0.03, 0.004], [0, pelvis + 0.06, 0.004], 0.158, 0.15);
  let legs = 9;
  for (const s of [-1, 1]) {
    const a = [s * (S.hipW + 0.008), hip - 0.02, 0.006], k = [s * (S.hipW + LEG), knee, -0.004], f = [s * (S.hipW + LEG), CUFF + 0.06, -0.012];
    legs = min(legs, smin(cone(x, y, z, a, k, 0.108, 0.1), cone(x, y, z, k, f, 0.1, 0.116), 0.03));
  }
  d = smin(d, legs, 0.045);
  d += fold(x * 1.3, y * 0.9, z, 0.006) + 0.003 * sin(y * 92) * smooth(0.3, 0.14, y);
  // pockets on the sides
  for (const s of [-1, 1]) d = smin(d, box(x, y, z, s * (S.hipW + 0.112), knee + 0.14, 0.004, 0.014, 0.08, 0.062, 0.012), 0.008);
  d = smaxf(d, CUFF - y - smooth(-0.02, -0.12, z) * 0.02, 0.014);
  return smaxf(d, y - (pelvis + 0.075), 0.01);
};
const boot = (s) => (X, Y, Z) => {
  const x = X - s * S.hipW, y = Y - 0.105, z = Z + 0.045;
  let d = cone(x * 1.02, y, z, [0, -0.008, -0.1], [0, 0, 0.082], 0.047, 0.05);
  d = smin(d, cone(x, y, z, [0, 0, -0.045], [0, 0.075, 0.045], 0.05, 0.056), 0.03);
  d = smin(d, cone(x, y, z, [0, 0.05, 0.045], [0, 0.17, 0.045], 0.058, 0.06), 0.02);
  d = smaxf(d, -0.052 - y, 0.012);
  d = min(d, box(x, y, z, 0, -0.063, 0, 0.035, 0.014, 0.155, 0.006));
  for (const [zz, yy, a] of [[-0.075, 0.03, 0.35], [-0.03, 0.052, 0.7]]) {
    const c = cos(a), q = sin(a), Y2 = (y - yy) * c + (z - zz) * q, Z2 = -(y - yy) * q + (z - zz) * c;
    d = min(d, box(x, Y2, Z2, 0.012, 0.004, 0, 0.034, 0.005, 0.009, 0.003));
  }
  return d;
};
const mitten = ({ side, at }) => (x, y, z) => {
  const a = at(S.upper + S.fore - 0.012), b = at(S.upper + S.fore + 0.048), c = at(S.upper + S.fore + 0.1);
  let d = cone(x, y, z, a, b, 0.043, 0.04);
  d = smin(d, cone(x + side * 0.012, y, z / 1.25, b, c, 0.034, 0.031), 0.03);
  d = smin(d, cone(x, y, z, [b[0] - side * 0.006, b[1], -0.03], [c[0] - side * 0.02, c[1] + 0.03, -0.062], 0.018, 0.016), 0.014);
  return d;
};
const inHead = (f) => (x, y, z) => f(x, y - head, z);
const face = inHead((x, y, z) => {
  let d = ellipsoid(x, y, z, 0, 0.012, 0.004, 0.077, 0.108, 0.094);
  d = smin(d, ellipsoid(x, y, z, 0, -0.058, -0.03, 0.054, 0.05, 0.057), 0.035);
  d = smin(d, cone(x, y, z, [0, 0.022, -0.09], [0, -0.022, -0.106], 0.008, 0.0125), 0.014);
  d = smin(d, ellipsoid(x, y, z, 0, -0.053, -0.083, 0.02, 0.0065, 0.009), 0.007);
  d = smin(d, ellipsoid(x, y, z, 0, -0.085, -0.075, 0.02, 0.014, 0.014), 0.018);
  d = smin(d, cone(x, y, z, [0, -0.05, 0.012], [0, -0.2, 0.014], 0.05, 0.054), 0.025);
  for (const s of [-1, 1]) d = smin(d, ellipsoid(x, y, z, s * 0.079, -0.006, 0.012, 0.01, 0.028, 0.017), 0.008);
  return max(d, -0.2 - y);
});
const hat = inHead((x, y, z) => {
  let d = ellipsoid(x, y, z, 0, 0.048, 0.008, 0.099, 0.118, 0.12);
  d = max(d, 0.004 - y + max(0, -z) * 0.28 - max(0, z) * 0.14);
  const yb = 0.032 - z * 0.2, band = max(ellipsoid(x, y, z, 0, 0.03, 0.008, 0.108, 0.16, 0.128), abs(y - yb) - 0.026);
  d = smin(d, band, 0.006);
  return max(d, -ellipsoid(x, y, z, 0, 0, 0, 0.086, 0.118, 0.1));
});
const shell = (x, y, z, e) => ellipsoid(x, y, z, 0, 0.004, 0.002, 0.092 + e, 0.115 + e, 0.108 + e);
const frame = inHead((x, y, z) => {
  const nose = max(0, 0.026 - abs(x)) * 0.55;
  return smaxf(max(shell(x, y, z, 0.017), -shell(x, y, z, -0.012)), box(x, y, z, 0, 0.012 + nose * 0.5, -0.08, 0.083, 0.041 - nose * 0.5, 0.07, 0.024), 0.006);
});
const lens = inHead((x, y, z) => {
  const nose = max(0, 0.024 - abs(x)) * 0.55;
  return smaxf(max(shell(x, y, z, 0.0205), -shell(x, y, z, 0.012)), box(x, y, z, 0, 0.0125 + nose * 0.5, -0.09, 0.075, 0.0325 - nose * 0.5, 0.07, 0.02), 0.003);
});
const strap = inHead((x, y, z) => {
  const s = ellipsoid(x, y, z, 0, 0.03, 0.008, 0.1115, 0.163, 0.1315);
  return max(s, -s - 0.006, abs(y - 0.022 + z * 0.06) - 0.017, -0.062 - z);
});

// ------------------------------------------------------------------ the mesh
const pos = [], nor = [], stuff = [], shade = [], bones = [], weights = [], index = [];
const all = [hoodie, pants, boot(-1), boot(1), ...arms.map(mitten), face, hat, frame];
const near = (x, y, z) => { let d = 9; for (const f of all) d = min(d, f(x, y, z)); return d; };
const seg = (p, a, b) => { const d = [0, 1, 2].map((k) => b[k] - a[k]), t = clamp(d.reduce((s, v, k) => s + (p[k] - a[k]) * v, 0) / d.reduce((s, v) => s + v * v, 0), 0, 1); return len(...d.map((v, k) => p[k] - a[k] - v * t)); };
const P = PART;
const lines = {
  [P.pelvis]: [[0, pelvis - 0.09, 0], [0, pelvis + 0.05, 0], 0.09], [P.abdomen]: [[0, abdomen - 0.06, 0], [0, abdomen + 0.06, 0], 0.09], [P.chest]: [[0, chest - 0.08, 0], [0, neck, 0], 0.1],
  [P.armUL]: [arms[0].shoulder, arms[0].elbow, 0], [P.armUR]: [arms[1].shoulder, arms[1].elbow, 0], [P.armLL]: [arms[0].elbow, arms[0].hand, 0], [P.armLR]: [arms[1].elbow, arms[1].hand, 0],
  [P.thighL]: [[-S.hipW, hip, 0], [-S.hipW, knee, 0], 0], [P.thighR]: [[S.hipW, hip, 0], [S.hipW, knee, 0], 0], [P.shinL]: [[-S.hipW, knee, 0], [-S.hipW, 0.05, 0], 0], [P.shinR]: [[S.hipW, knee, 0], [S.hipW, 0.05, 0], 0],
};
/** Which parts hold a corner of the cloth, and how much each of them. */
function hold(list, soft) {
  return (p) => {
    const d = list.map((i) => [i, seg(p, lines[i][0], lines[i][1]) - lines[i][2]]).sort((a, b) => a[1] - b[1]).slice(0, 4), least = d[0][1];
    const w = d.map(([i, v]) => [i, max(0, 1 - (v - least) / soft) ** 2]), sum = w.reduce((s, q) => s + q[1], 0);
    return w.map(([i, v]) => [i, v / sum]);
  };
}
const one = (i) => () => [[i, 1]];
function add(f, lo, hi, h, kind, held) {
  const g = solid(f, lo, hi, h), p = g.attributes.position.array, n = g.attributes.normal.array, base = pos.length / 3;
  for (let i = 0; i < p.length; i += 3) {
    const at = [p[i], p[i + 1], p[i + 2]], w = held(at);
    pos.push(...at); nor.push(n[i], n[i + 1], n[i + 2]);
    stuff.push(typeof kind === 'function' ? kind(...at) : kind);
    // how open a place is: in folds, under the arms and between the legs it is darker
    let open = 0;
    for (const [d, k] of [[0.03, 0.45], [0.09, 0.55]]) open += k * clamp(near(p[i] + n[i] * d, p[i + 1] + n[i + 1] * d, p[i + 2] + n[i + 2] * d) / d, 0, 1);
    shade.push(open);
    for (let k = 0; k < 4; k++) { bones.push(w[k]?.[0] ?? 0); weights.push(w[k]?.[1] ?? 0); }
  }
  for (const i of g.index.array) index.push(base + i);
  return p.length / 3;
}
const hands = arms[1].hand[0] + 0.1;
const counts = {
  hoodie: add(hoodie, [-hands, HEM - 0.03, -0.24], [hands, neck + 0.12, 0.26], 0.0155, STUFF.hoodie, hold([P.pelvis, P.abdomen, P.chest, P.armUL, P.armUR, P.armLL, P.armLR], 0.085)),
  pants: add(pants, [-0.28, 0.02, -0.2], [0.28, pelvis + 0.1, 0.2], 0.0195, STUFF.pants, hold([P.pelvis, P.thighL, P.thighR, P.shinL, P.shinR], 0.08)),
  boots: [-1, 1].reduce((n, s) => n + add(boot(s), [s * S.hipW - 0.08, 0.01, -0.22], [s * S.hipW + 0.08, 0.34, 0.13], 0.014, (x, y, z) => ((abs(z + 0.127) < 0.013 || abs(z + 0.091) < 0.015) && y > 0.127 && y < 0.18 ? STUFF.buckle : y < 0.058 ? STUFF.edge : STUFF.boot), (p) => { const t = smooth(0.16, 0.22, p[1]); return [[s < 0 ? P.bootL : P.bootR, 1 - t], [s < 0 ? P.shinL : P.shinR, t]]; }), 0),
  hands: arms.reduce((n, a) => n + add(mitten(a), [min(a.wrist[0], a.hand[0]) - 0.09, a.hand[1] - 0.09, -0.1], [max(a.wrist[0], a.hand[0]) + 0.09, a.wrist[1] + 0.08, 0.08], 0.013, STUFF.glove, one(a.side < 0 ? P.armLL : P.armLR)), 0),
  face: add(face, [-0.1, head - 0.2, -0.13], [0.1, head + 0.04, 0.12], 0.013, STUFF.skin, one(P.head)),
  hat: add(hat, [-0.13, head - 0.07, -0.14], [0.13, head + 0.19, 0.16], 0.0105, (x, y, z) => (abs(y - head - (0.032 - z * 0.2)) < 0.027 ? STUFF.band : STUFF.hat), one(P.head)),
  frame: add(frame, [-0.115, head - 0.06, -0.15], [0.115, head + 0.085, 0.02], 0.0082, STUFF.frame, one(P.head)),
  lens: add(lens, [-0.105, head - 0.05, -0.15], [0.105, head + 0.075, 0], 0.0075, STUFF.lens, one(P.head)),
  strap: add(strap, [-0.14, head - 0.03, -0.08], [0.14, head + 0.07, 0.16], 0.0085, STUFF.strap, one(P.head)),
};

// ------------------------------------------------------------------ the skis. A corner is described from the middle of its ski.
const sh = SKIS.park, L = sh.length, zt = 0.42 * L;
const { PARK } = await import('../src/core/baner.js'), { Sim } = await import('../src/core/sim.js');
const sim = new Sim({ map: PARK }), segs = sim.rider.skis[0].segs;
const half = (z) => { const a = abs(z), end = z < 0 ? sh.tip : sh.tail, t = min(1, a / zt), w = (sh.waist + (end - sh.waist) * t * t) / 2; return a <= zt * 0.985 ? w : w * max(0, 1 - clamp((a - zt * 0.985) / (L / 2 - zt * 0.985), 0, 1) ** 2.1) ** 0.5; };
const rise = (z) => { const s0 = zt * 0.93, q = clamp((abs(z) - s0) / (L / 2 - s0), 0, 1); return q * q * (z < 0 ? 0.085 : 0.06); };
const thick = (z) => 0.02 * lerp(1, 0.5, clamp((abs(z) - 0.12 * L) / (0.38 * L), 0, 1));
const segWeights = (z, first) => {
  // the parts go from the tail (+z) to the tip (-z)
  for (let i = 0; i < 4; i++) {
    const a = segs[i].zc, b = segs[i + 1].zc;
    if (z >= a && i === 0) return [[first, 1]];
    if (z <= a && z >= b) { const wide = i === 1 || i === 2 ? 0.55 : 1, t = clamp(((a - z) / (a - b) - 0.5) / wide + 0.5, 0, 1), s = t * t * (3 - 2 * t); return [[first + i, 1 - s], [first + i + 1, s]]; }
  }
  return [[first + 4, 1]];
};
const uvs = new Map();
for (let k = 0; k < 2; k++) {
  const first = 14 + k * 5, n = 44;
  const strip = (pts, kind, normal) => {
    const base = pos.length / 3, M = pts.length;
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = t < 0.16 ? (1 - cos((t / 0.16) * 1.5708)) * 0.08 : t > 0.84 ? 1 - (1 - cos(((1 - t) / 0.16) * 1.5708)) * 0.08 : 0.08 + ((t - 0.16) / 0.68) * 0.84, z = clamp(L / 2 - u * L, -L / 2 + 8e-4, L / 2 - 8e-4);
      const w = half(z), h = thick(z), y0 = -0.012 + rise(z), slope = (rise(z + 0.01) - rise(z - 0.01)) / 0.02;
      for (const [fx, fy] of pts) {
        pos.push(fx * w, y0 + fy * h, z);
        const nn = normal(fx, slope), l = len(...nn);
        nor.push(nn[0] / l, nn[1] / l, nn[2] / l);
        stuff.push(kind); shade.push(1);
        uvs.set(pos.length / 3 - 1, [0.5 + z / L, 0.5 + (fx * w) / sh.tip]);
        const q = segWeights(z, first);
        for (let j = 0; j < 4; j++) { bones.push(q[j]?.[0] ?? 0); weights.push(q[j]?.[1] ?? 0); }
      }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < M - 1; j++) { const a = base + i * M + j; index.push(a, a + 1, a + M, a + 1, a + M + 1, a + M); }
  };
  strip([[-0.96, 1], [0, 1.04], [0.96, 1]], STUFF.top, (x, s) => [0, 1, -s]);
  strip([[-1, 0], [-1, 0.7], [-0.96, 1]], STUFF.edge, () => [-1, 0.3, 0]);
  strip([[0.96, 1], [1, 0.7], [1, 0]], STUFF.edge, () => [1, 0.3, 0]);
  strip([[1, 0], [0, 0], [-1, 0]], STUFF.base, (x, s) => [0, -1, s]);
  // toe piece and heel piece of the binding
  const bindings = (x, y, z) => min(box(x, y, z, 0, 0.022, -0.185, 0.03, 0.02, 0.045, 0.008), box(x, y, z, 0, 0.032, -0.168, 0.034, 0.012, 0.014, 0.005), box(x, y, z, 0, 0.026, 0.148, 0.028, 0.024, 0.05, 0.008), box(x, y, z, 0, 0.055, 0.126, 0.02, 0.018, 0.02, 0.007));
  add(bindings, [-0.05, -0.01, -0.25], [0.05, 0.09, 0.22], 0.011, STUFF.binding, one(first + 2));
  segs.forEach((g, i) => bind[first + i].p.set(0, 0, g.zc));
}

const count = pos.length / 3;
if (count > 65535) throw new Error('too many corners');
const place = new Int16Array(count * 2);
for (const [i, [u, v]] of uvs) { place[i * 2] = Math.round(clamp(u, 0, 1) * 32767); place[i * 2 + 1] = Math.round(clamp(v, 0, 1) * 32767); }
// weights are bytes that add up to 255
const bytes = new Uint8Array(count * 4);
for (let i = 0; i < count; i++) { let left = 255; for (let k = 3; k > 0; k--) { bytes[i * 4 + k] = Math.round(weights[i * 4 + k] * 255); left -= bytes[i * 4 + k]; } bytes[i * 4] = left; }
const out = packNumbers({
  position: Int16Array.from(pos, (v) => Math.round(v * 10000)), normal: Int16Array.from(nor, (v) => Math.round(v * 32767)), stuff: Uint8Array.from(stuff.flatMap((s, i) => [s, Math.round(shade[i] * 255)])),
  bones: Uint8Array.from(bones), weights: bytes, place, index: Uint16Array.from(index),
}, { bind: bind.map(({ p, q }) => [p.x, p.y, p.z, q.x, q.y, q.z, q.w]), chest, neck, pelvis, head, knee });
writeFileSync(fileURLToPath(new URL('../assets/rider.glb', import.meta.url)), out);
console.log((out.length / 1e3).toFixed(0), 'kB', count, 'corners', index.length / 3, 'triangles', counts);
