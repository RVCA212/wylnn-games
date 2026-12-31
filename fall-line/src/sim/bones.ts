/**
 * The racer's joints while they stand upright with the arms half raised, looking along y: x is to their
 * right, z up, in metres. The model in `assets/racer.glb` is made round them.
 */
export type Triple = readonly [number, number, number];

export const JOINTS = {
  pelvis: [0, 0, 0.93],
  chest: [0, -0.005, 1.14],
  neck: [0, -0.012, 1.46],
  head: [0, 0, 1.56],
  armL: [-0.19, -0.012, 1.392],
  foreL: [-0.395, -0.022, 1.19],
  handL: [-0.578, 0.018, 1.008],
  armR: [0.19, -0.012, 1.392],
  foreR: [0.395, -0.022, 1.19],
  handR: [0.578, 0.018, 1.008],
  thighL: [-0.096, 0, 0.9],
  shinL: [-0.146, 0.026, 0.492],
  footL: [-0.17, -0.02, 0.1],
  thighR: [0.096, 0, 0.9],
  shinR: [0.146, 0.026, 0.492],
  footR: [0.17, -0.02, 0.1],
} as const satisfies Record<string, Triple>;

export type Joint = keyof typeof JOINTS;
export const BONES = Object.keys(JOINTS) as Joint[];

/** After the bones come the skis and the poles: left, right, left, right. */
export const SKI = BONES.length;
export const POLE = BONES.length + 2;
export const ALL = BONES.length + 4;

/** The ankle is this far over the snow when the racer stands on the ski: sole, binding and all. */
export const ANKLE = 0.142;
/** The boot stands so that the ankle is this far behind the middle of the ski. */
export const HEEL = 0.055;
/** A ski from its tail to its tip, in metres from the place under the boot. */
export const TAIL = -0.84;
export const TIP = 1.02;
/** A pole from the hand down to its point. */
export const POLE_LONG = 1.12;
