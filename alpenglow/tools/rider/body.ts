/** The rider, made of simple shapes: puffy jacket, wide pants, helmet with goggles, mittens and boots. */
import { JOINTS, type Joint, type Triple } from '../../src/sim/bones';
import { noise } from '../mountains/noise';
import { block, both, carve, egg, join, limb, melt, trunk, type P, type Shape } from './shapes';

/** What a corner is made of. The game's material knows the same numbers. */
export const STUFF = { jacket: 0, pants: 1, helmet: 2, lens: 3, frame: 4, glove: 5, boot: 6, scarf: 7 } as const;

const J: Record<Joint, Triple> = JOINTS;
const step = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const towards = (a: Triple, b: Triple, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Cloth between two joints: soft bulges with creases between them that run round the limb. */
function folds(a: Triple, b: Triple, wave: number, seed: number): (x: number, y: number, z: number) => [value: number, along: number] {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const l = Math.hypot(...d);
  const [ux, uy, uz] = [d[0] / l, d[1] / l, d[2] / l];
  // Two directions across the limb.
  const across = Math.hypot(uz, ux);
  const [sx, sy, sz] = [uz / across, 0, -ux / across];
  const [tx, ty, tz] = [uy * sz - uz * sy, uz * sx - ux * sz, ux * sy - uy * sx];
  return (x, y, z) => {
    const [px, py, pz] = [x - a[0], y - a[1], z - a[2]];
    const t = px * ux + py * uy + pz * uz;
    const angle = Math.atan2(px * tx + py * ty + pz * tz, px * sx + py * sy + pz * sz);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const lean = 0.35 * c + 0.2 * Math.sin(angle * 2 + seed);
    const n = noise(t / wave + lean + 0.25 * noise(t / wave, c * 1.3, seed + 3), c * 0.55 + s * 0.2 + seed, seed);
    return [Math.min(1, Math.abs(n) * 3.1) - 0.55, t / l];
  };
}

const armFold = folds(J.armL, J.foreL, 0.085, 5);
const foreFold = folds(J.foreL, J.handL, 0.075, 8);
const thighFold = folds(J.thighL, J.shinL, 0.13, 12);
const shinFold = folds(J.shinL, J.footL, 0.092, 15);

const wristL = towards(J.foreL, J.handL, 0.9);
const sleeve: Shape = join(0.045, limb(J.armL, towards(J.armL, J.foreL, 0.97), 0.094, 0.083), limb(J.foreL, wristL, 0.083, 0.068));
const cuff: Shape = limb(towards(J.foreL, J.handL, 0.84), towards(J.foreL, J.handL, 0.96), 0.071, 0.07);

export const sleeves: Shape = both((x, y, z) => {
  const d = Math.min(sleeve(x, y, z), cuff(x, y, z));
  if (d > 0.05) return d;
  const [upper, t] = armFold(x, y, z);
  const [lower, s] = foreFold(x, y, z);
  // Most creases are at the elbow.
  const bend = Math.exp(-(((t - 1) / 0.42) ** 2)) + 0.45;
  return d - upper * 0.0105 * bend * step(1.12, 0.95, t) - lower * 0.0105 * step(-0.05, 0.1, s) * step(0.92, 0.78, s) * (0.55 + 0.7 * Math.exp(-((s / 0.45) ** 2)));
});

const torso = trunk([
  [0.77, 0.226, 0.172, 0.002],
  [0.82, 0.23, 0.176, 0.002],
  [0.93, 0.214, 0.166, -0.002],
  [1.04, 0.203, 0.155, -0.002],
  [1.18, 0.21, 0.158, 0],
  [1.3, 0.214, 0.153, -0.004],
  [1.39, 0.185, 0.132, -0.012],
  [1.45, 0.112, 0.105, -0.014],
  [1.5, 0.094, 0.094, -0.008],
  [1.535, 0.094, 0.096, 0.002],
]);
const shoulders = both(limb([-0.07, -0.012, 1.392], [-0.2, -0.012, 1.392], 0.088, 0.093));
const hood = join(0.03, egg([0, -0.135, 1.452], [0.135, 0.062, 0.07]), egg([0, -0.105, 1.5], [0.112, 0.05, 0.045]));

export const jacket: Shape = (x, y, z) => {
  let d = melt(0.06, torso(x, y, z), shoulders(x, y, z));
  if (d < 0.06) {
    const angle = Math.atan2(y, x);
    const c = Math.cos(angle);
    const n = noise(z / 0.105 + 0.5 * c + 0.3 * noise(c * 2, z * 9, 24), c * 0.9 + Math.sin(angle) * 0.5, 21);
    const wave = Math.min(1, Math.abs(n) * 2.8) - 0.55;
    d -= wave * 0.0135 * step(1.38, 1.22, z) * step(0.775, 0.83, z) * (0.75 + 0.5 * step(1.15, 0.95, z));
    // The hem is pulled in a little by its band.
    d += 0.007 * Math.exp(-(((z - 0.818) / 0.012) ** 2));
  }
  d = melt(0.055, d, sleeves(x, y, z));
  d = melt(0.018, d, hood(x, y, z));
  // Open at the neck.
  const hole = egg([0, 0.004, 1.56], [0.077, 0.08, 0.075])(x, y, z);
  return Math.max(d, -hole);
};

const hips = trunk([
  [0.76, 0.186, 0.142, -0.006],
  [0.86, 0.194, 0.142, -0.008],
  [0.98, 0.18, 0.13, -0.006],
  [1.04, 0.17, 0.122, -0.006],
]);
const hemL: P = [J.footL[0], J.footL[1], 0.115];
const leg = join(0.05, limb([-0.108, 0, 0.86], J.shinL, 0.121, 0.1), limb(J.shinL, hemL, 0.1, 0.098));
const legs: Shape = both((x, y, z) => {
  const d = leg(x, y, z);
  if (d > 0.05) return d;
  const [upper, t] = thighFold(x, y, z);
  const [lower, s] = shinFold(x, y, z);
  return d - upper * 0.0105 * step(1.1, 0.95, t) * (0.45 + 0.8 * Math.exp(-(((t - 1) / 0.4) ** 2))) - lower * 0.0125 * step(-0.02, 0.12, s) * (0.6 + 0.6 * s);
});
export const pants: Shape = (x, y, z) => {
  const d = join(0.05, hips, legs)(x, y, z);
  // The legs end over the boots.
  return Math.max(d, 0.062 - z);
};

const sole = both(block([J.footL[0], 0.062, 0.062], [0.055, 0.158, 0.05], 0.045));
const shaft = both(limb([J.footL[0], 0.0, 0.09], [J.footL[0], -0.008, 0.2], 0.074, 0.07));
export const boots: Shape = (x, y, z) => Math.max(join(0.045, sole, shaft)(x, y, z), 0.014 - z);

const palmFrom = towards(J.foreL, J.handL, 1.08);
const palmTo = towards(J.foreL, J.handL, 1.44);
const thumbTo: P = [palmFrom[0] - 0.012, palmFrom[1] + 0.082, palmFrom[2] - 0.03];
const mitten = join(0.022, limb(palmFrom, palmTo, 0.041, 0.043), limb(towards(palmFrom, palmTo, 0.15), thumbTo, 0.024, 0.02));
const gauntlet = limb(towards(J.foreL, J.handL, 0.9), towards(J.foreL, J.handL, 1.1), 0.054, 0.05);
export const gloves: Shape = both(join(0.014, mitten, gauntlet));

const dome = egg([0, -0.006, 1.665], [0.146, 0.168, 0.153]);
const ears = both(egg([-0.128, 0.004, 1.605], [0.03, 0.062, 0.062]));
const brim = egg([0, 0.13, 1.708], [0.098, 0.055, 0.012]);
/** The opening for the face, with the goggles in it. */
const face = block([0, 0.16, 1.615], [0.11, 0.13, 0.082], 0.045);
export const helmet: Shape = (x, y, z) => {
  let d = dome(x, y, z);
  // The lower rim: high over the neck, lower at the ears.
  const rim = 1.555 + 0.5 * Math.max(0, -y - 0.02) ** 1.4 + 0.35 * Math.max(0, y - 0.03) ** 1.2;
  d = Math.max(d, (rim - z) * 0.93);
  d = melt(0.02, d, ears(x, y, z));
  // Grooves for the air.
  const groove = Math.max(Math.abs(Math.abs(x) - 0.062) - 0.011, Math.abs(y + 0.02) - 0.062, 1.7 - z, -(dome(x, y, z) + 0.006));
  d = Math.max(d, -groove);
  d = melt(0.02, d, brim(x, y, z));
  return carve(0.012, d, face(x, y, z));
};

const visor = egg([0, 0.0, 1.645], [0.137, 0.186, 0.15]);
/** Seen from the front: a wide oval with a notch for the nose. Less than nothing inside. */
const glass = (x: number, z: number, wide: number): number => {
  const px = Math.abs(x) / (0.103 + wide);
  const pz = (z - 1.648 - 0.004 * Math.cos(x * 24)) / (0.047 + wide);
  const oval = ((px ** 3.2 + Math.abs(pz) ** 2.8) ** (1 / 3) - 1) * 0.05;
  const nose = 0.021 + wide * -0.3 - Math.hypot(x * 1.0, (z - 1.594) * 0.9);
  return Math.max(oval, nose);
};
export const lens: Shape = (x, y, z) => Math.max(visor(x, y, z), glass(x, z, 0), 0.07 - y, -(visor(x, y, z) + 0.022));
export const frame: Shape = (x, y, z) => {
  const out = visor(x, y, z);
  const ring = Math.max(out - 0.0045, glass(x, z, 0.0125), 0.05 - y, -(out + 0.05));
  return carve(0.003, ring, Math.max(glass(x, z, -0.002), 0.09 - y, -(out + 0.002)));
};

export const scarf: Shape = (x, y, z) => {
  const d = join(0.03, limb([0, -0.012, 1.44], [0, 0.004, 1.56], 0.083, 0.08), egg([0, 0.052, 1.582], [0.082, 0.094, 0.072]))(x, y, z);
  return d - 0.004 * (Math.min(1, Math.abs(noise(z / 0.03 + x * 3, Math.atan2(y, x) * 0.8, 71)) * 3) - 0.5);
};

/** The whole rider, for the shade between the parts. */
export const everything: Shape = (x, y, z) => Math.min(jacket(x, y, z), pants(x, y, z), boots(x, y, z), gloves(x, y, z), Math.max(dome(x, y, z), 1.55 - z), scarf(x, y, z));

export const PARTS: readonly { stuff: number; shape: Shape; low: P; high: P; size: number }[] = [
  { stuff: STUFF.jacket, shape: jacket, low: [-0.7, -0.26, 0.73], high: [0.7, 0.24, 1.6], size: 0.0205 },
  { stuff: STUFF.pants, shape: pants, low: [-0.36, -0.2, 0.03], high: [0.36, 0.2, 1.08], size: 0.0225 },
  { stuff: STUFF.boot, shape: boots, low: [-0.32, -0.14, -0.01], high: [0.32, 0.26, 0.3], size: 0.0195 },
  { stuff: STUFF.glove, shape: gloves, low: [-0.8, -0.1, 0.78], high: [0.8, 0.16, 1.12], size: 0.0155 },
  { stuff: STUFF.helmet, shape: helmet, low: [-0.19, -0.21, 1.5], high: [0.19, 0.22, 1.85], size: 0.0155 },
  { stuff: STUFF.frame, shape: frame, low: [-0.15, 0.03, 1.55], high: [0.15, 0.22, 1.73], size: 0.0098 },
  { stuff: STUFF.lens, shape: lens, low: [-0.13, 0.05, 1.57], high: [0.13, 0.21, 1.72], size: 0.0125 },
  { stuff: STUFF.scarf, shape: scarf, low: [-0.13, -0.13, 1.4], high: [0.13, 0.18, 1.68], size: 0.0165 },
];
