/**
 * The rider's joints while they stand upright with the arms half raised, looking along y: x is to their
 * right, z up, in metres. The model in `assets/rider.glb` is made round them.
 */
export type Triple = readonly [number, number, number];

export const JOINTS = {
  pelvis: [0, 0, 0.93],
  chest: [0, -0.005, 1.14],
  neck: [0, -0.012, 1.46],
  head: [0, 0, 1.56],
  armL: [-0.2, -0.012, 1.392],
  foreL: [-0.405, -0.022, 1.19],
  handL: [-0.588, 0.018, 1.008],
  armR: [0.2, -0.012, 1.392],
  foreR: [0.405, -0.022, 1.19],
  handR: [0.588, 0.018, 1.008],
  thighL: [-0.1, 0, 0.9],
  shinL: [-0.168, 0.03, 0.492],
  footL: [-0.21, -0.005, 0.1],
  thighR: [0.1, 0, 0.9],
  shinR: [0.168, 0.03, 0.492],
  footR: [0.21, -0.005, 0.1],
} as const satisfies Record<string, Triple>;

export type Joint = keyof typeof JOINTS;
export const BONES = Object.keys(JOINTS) as Joint[];

/**
 * How the feet stand on the board: this far from its middle, and turned this much towards its ends, the
 * front foot more than the back one. The straps are built round the same numbers.
 */
export const STANCE = 0.262;
export const DUCK = [0.3, 0.16] as const;
/** The sole is this far over the board, and the ankle this far behind the board's middle line. */
export const SOLE = 0.012;
export const HEEL = 0.066;
