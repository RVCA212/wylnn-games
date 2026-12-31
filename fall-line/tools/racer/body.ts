/** The racer, made of simple shapes: a loose jacket, trousers that fall over the boots, helmet with goggles, gloves and ski boots. */
import { JOINTS, type Joint, type Triple } from '../../src/sim/bones';
import { noise } from '../mountains/noise';
import { block, both, carve, egg, join, limb, melt, trunk, type P, type Shape } from './shapes';

/** What a corner is made of. The game's material knows the same numbers. */
export const STUFF = { jacket: 0, trousers: 1, helmet: 2, goggles: 3, glove: 5, boot: 6, buff: 7, buckle: 8 } as const;

const J: Record<Joint, Triple> = JOINTS;
const step = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const towards = (a: Triple, b: Triple, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** How far along the bone from `a` to `b` a place is: 0 at `a`, 1 at `b`. */
const share = (a: Triple, b: Triple): ((x: number, y: number, z: number) => number) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  return (x, y, z) => ((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / l2;
};

/** Cloth that has room: soft folds, `deep` metres. They run more across than down. */
const folds = (x: number, y: number, z: number, deep: number, seed: number): number => deep * (noise((x + y) / 0.11, z / 0.052 + x * 4, seed) + 0.55 * noise((x - y) / 0.07, z / 0.09 - x * 9, seed + 1));

// ---- The sleeves.
const upperArm = limb(J.armL, towards(J.armL, J.foreL, 0.98), 0.079, 0.066);
const foreArm = limb(J.foreL, towards(J.foreL, J.handL, 0.92), 0.066, 0.054);
const onArm = share(J.armL, J.foreL);
const onFore = share(J.foreL, J.handL);
export const sleeves: Shape = both((x, y, z) => {
  const d = melt(0.04, upperArm(x, y, z), foreArm(x, y, z));
  if (d > 0.04) return d;
  const [t, s] = [onArm(x, y, z), onFore(x, y, z)];
  // Creases, most of them where the elbow and the shoulder bend.
  const bend = Math.exp(-(((t - 1) / 0.26) ** 2)) + 0.5 * Math.exp(-(((t - 0.05) / 0.2) ** 2));
  return d - (0.0055 * bend * Math.sin((t > 1 ? s * 30 : t * 36) + 3 * noise(x * 14, y * 14 + z * 9, 5)) + folds(x, y, z, 0.004, 31)) * step(-0.2, 0.05, t);
});

// ---- The jacket: it hangs over the hips, and a band holds it together there.
const coat = trunk([
  [0.84, 0.176, 0.134, -0.014],
  [0.885, 0.186, 0.142, -0.014],
  [0.93, 0.2, 0.156, -0.014],
  [1.05, 0.186, 0.142, -0.006],
  [1.18, 0.194, 0.142, -0.002],
  [1.3, 0.205, 0.146, -0.004],
  [1.385, 0.186, 0.13, -0.01],
  [1.44, 0.122, 0.102, -0.014],
  [1.49, 0.088, 0.09, -0.01],
  [1.545, 0.084, 0.088, 0],
]);
const shoulders = both(limb([-0.09, -0.012, 1.388], [-0.186, -0.012, 1.392], 0.076, 0.081));
const collar = egg([0, 0.004, 1.585], [0.07, 0.074, 0.075]);
export const jacket: Shape = (x, y, z) => {
  let d = melt(0.06, coat(x, y, z), shoulders(x, y, z));
  d = melt(0.05, d, sleeves(x, y, z));
  if (d < 0.04 && Math.abs(x) < 0.24) d -= folds(x, y, z, 0.0075, 21) * step(0.9, 0.95, z) * step(1.46, 1.36, z);
  // Longer at the back, and open at the neck.
  return Math.max(d, 0.866 + 0.16 * y - z, -collar(x, y, z));
};

// ---- The trousers: wide, with a patch on each knee, and open over the boots.
const hips = trunk([
  [0.8, 0.17, 0.124, -0.006],
  [0.88, 0.176, 0.13, -0.01],
  [0.97, 0.156, 0.116, -0.006],
  [1.06, 0.142, 0.104, 0],
]);
const seat = both(egg([-0.08, -0.064, 0.89], [0.1, 0.088, 0.106]));
const kneeL = J.shinL;
const thigh = join(0.06, limb(J.thighL, towards(J.thighL, J.shinL, 0.98), 0.111, 0.088), egg(towards(J.thighL, J.shinL, 0.35), [0.106, 0.112, 0.17]));
const shin = limb(kneeL, towards(J.shinL, J.footL, 0.98), 0.088, 0.094);
const pad = egg([kneeL[0], kneeL[1] + 0.052, 0.492], [0.066, 0.046, 0.092]);
const onThigh = share(J.thighL, J.shinL);
const legs: Shape = both((x, y, z) => {
  let d = melt(0.05, thigh(x, y, z), shin(x, y, z));
  d = melt(0.02, d, pad(x, y, z));
  if (d > 0.04) return d;
  const t = onThigh(x, y, z);
  // Creases at the hip and behind the knee, and folds where the cloth lies on the boot.
  const fold = Math.exp(-(((t - 0.05) / 0.14) ** 2)) * step(-0.05, 0.04, y) + Math.exp(-(((t - 1) / 0.16) ** 2)) * step(0.02, -0.05, y);
  return d - 0.005 * fold * Math.sin(z * 120 + 3 * noise(x * 10, z * 12, 8)) - folds(x, y, z, 0.006 + 0.005 * step(0.4, 0.22, z), 41);
});
export const trousers: Shape = (x, y, z) => {
  let d = melt(0.05, hips(x, y, z), seat(x, y, z));
  d = melt(0.045, d, legs(x, y, z));
  return Math.max(d, 0.118 + 0.3 * y - z);
};

// ---- Boots of hard plastic: they reach half way up to the knee and lean forward.
const foot = J.footL;
const sole = block([foot[0], 0.04, 0.034], [0.046, 0.158, 0.028], 0.012);
const lower = join(0.05, block([foot[0], 0.05, 0.078], [0.05, 0.142, 0.05], 0.045), limb([foot[0], 0.0, 0.1], [foot[0] + 0.004, -0.018, 0.17], 0.066, 0.063));
const cuffTo = towards(J.footL, J.shinL, 0.72);
const cuff = limb([foot[0] + 0.002, -0.014, 0.17], [cuffTo[0], cuffTo[1] + 0.012, cuffTo[2] - 0.02], 0.066, 0.071);
export const boots: Shape = both((x, y, z) => {
  let d = melt(0.012, sole(x, y, z), lower(x, y, z));
  // The upper half is a shell of its own that sits over the lower one: one sees its rim.
  const shell = cuff(x, y, z) - 0.004 * step(0.165, 0.185, z + 0.15 * y);
  d = melt(0.006, d, Math.max(shell, 0.165 - 0.15 * y - z));
  // The leg fills it, so its top is closed.
  d = carve(0.012, d, 0.37 + 0.16 * (y - 0.02) - z);
  return Math.max(d, 0.006 - z);
});
const buckle = (z: number, y: number, out: number, wide: number): Shape => block([foot[0] - out, y, z], [0.01, wide, 0.011], 0.005);
export const buckles: Shape = both(join(0.002, buckle(0.092, 0.098, 0.049, 0.026), buckle(0.128, 0.036, 0.062, 0.028), buckle(0.222, 0.026, 0.066, 0.03), buckle(0.292, 0.032, 0.067, 0.03)));

// ---- Gloves: the hands are closed round the grips of the poles.
const palm = towards(J.foreL, J.handL, 1.2);
const fist = join(0.02, block([palm[0], palm[1] + 0.008, palm[2]], [0.036, 0.047, 0.044], 0.028), limb([palm[0] + 0.012, palm[1] + 0.05, palm[2] - 0.022], [palm[0] + 0.02, palm[1] + 0.036, palm[2] + 0.03], 0.019, 0.017));
const knuckles = block([palm[0] - 0.034, palm[1] + 0.014, palm[2] - 0.004], [0.014, 0.036, 0.03], 0.011);
const gauntlet = limb(towards(J.foreL, J.handL, 0.76), towards(J.foreL, J.handL, 1.06), 0.053, 0.045);
export const gloves: Shape = both(join(0.012, fist, knuckles, gauntlet));

// ---- The helmet: smooth all round, with hard ears.
const dome = egg([0, -0.01, 1.668], [0.139, 0.168, 0.15]);
const tail = egg([0, -0.09, 1.645], [0.11, 0.1, 0.105]);
const ears = both(block([-0.112, -0.004, 1.594], [0.024, 0.062, 0.058], 0.022));
/** The opening for the face, with the goggles in it. */
const face = block([0, 0.17, 1.605], [0.108, 0.13, 0.082], 0.05);
export const helmet: Shape = (x, y, z) => {
  let d = melt(0.05, dome(x, y, z), tail(x, y, z));
  // The lower rim: high over the neck, lower at the ears.
  const rim = 1.553 + 0.42 * Math.max(0, -y - 0.03) ** 1.4 + 0.3 * Math.max(0, y - 0.03) ** 1.2;
  d = Math.max(d, (rim - z) * 0.93);
  d = melt(0.018, d, ears(x, y, z));
  return carve(0.012, d, face(x, y, z));
};

const visor = egg([0, 0.0, 1.645], [0.137, 0.187, 0.153]);
/** The goggles, seen from the front: a wide oval with a notch for the nose. The material paints the glass inside of the frame. */
export const goggles: Shape = (x, y, z) => {
  const px = Math.abs(x) / 0.1135;
  const pz = (z - 1.646 - 0.004 * Math.cos(x * 24)) / 0.0595;
  const oval = ((px ** 3.2 + Math.abs(pz) ** 2.8) ** (1 / 3) - 1) * 0.05;
  const nose = 0.017 - Math.hypot(x, (z - 1.592) * 0.9);
  return Math.max(carve(0.014, visor(x, y, z), -Math.max(oval, nose)), 0.05 - y);
};

/** A thin tube of cloth over the neck, up to the nose. */
export const buff: Shape = (x, y, z) => {
  const d = join(0.03, limb([0, -0.012, 1.43], [0, 0.004, 1.56], 0.07, 0.07), egg([0, 0.046, 1.584], [0.076, 0.092, 0.07]))(x, y, z);
  return d - 0.003 * (Math.min(1, Math.abs(noise(z / 0.026 + x * 3, Math.atan2(y, x) * 0.8, 71)) * 3) - 0.5);
};

/** The whole racer, for the shade between the parts. */
export const everything: Shape = (x, y, z) => Math.min(jacket(x, y, z), trousers(x, y, z), boots(x, y, z), gloves(x, y, z), Math.max(dome(x, y, z), 1.55 - z), buff(x, y, z));

export const PARTS: readonly { stuff: number; shape: Shape; low: P; high: P; size: number }[] = [
  { stuff: STUFF.jacket, shape: jacket, low: [-0.64, -0.24, 0.8], high: [0.64, 0.22, 1.6], size: 0.0185 },
  { stuff: STUFF.trousers, shape: trousers, low: [-0.32, -0.24, 0.06], high: [0.32, 0.2, 1.1], size: 0.0185 },
  { stuff: STUFF.boot, shape: boots, low: [-0.27, -0.16, -0.01], high: [0.27, 0.23, 0.42], size: 0.0165 },
  { stuff: STUFF.buckle, shape: buckles, low: [-0.26, -0.04, 0.06], high: [0.26, 0.15, 0.33], size: 0.0115 },
  { stuff: STUFF.glove, shape: gloves, low: [-0.72, -0.1, 0.86], high: [0.72, 0.14, 1.14], size: 0.0145 },
  { stuff: STUFF.helmet, shape: helmet, low: [-0.18, -0.23, 1.5], high: [0.18, 0.2, 1.85], size: 0.0155 },
  { stuff: STUFF.goggles, shape: goggles, low: [-0.15, 0.03, 1.55], high: [0.15, 0.22, 1.73], size: 0.0088 },
  { stuff: STUFF.buff, shape: buff, low: [-0.12, -0.12, 1.4], high: [0.12, 0.17, 1.68], size: 0.0155 },
];
