import type { Quaternion, Vector3 } from 'three';

export interface Skeleton {
  upper: number;
  grip: number;
  off: { shoulder: [Vector3, Vector3] };
}

/** What a pose is made from, in the frame of the feet: y is up from the skis, and the nose of the skier looks along -z. */
export interface Stand {
  /** How long the legs are, 0 to 1, and where the weight is. */
  ext: number;
  comX: number;
  comZ: number;
  pelvis: Quaternion;
  spine: Quaternion;
  head: Quaternion;
  /** Where the hands are, seen from the chest, and which way the elbows point. */
  hand: [Vector3, Vector3];
  pole: [Vector3, Vector3];
  foot: [{ p: Vector3; q: Quaternion }, { p: Vector3; q: Quaternion }];
  maxFlex?: number;
}

export class PoseSolver {
  constructor(skeleton: Skeleton);
  /** The place and the turn of the 14 parts of the body. */
  pos: Vector3[];
  rot: Quaternion[];
  P: Vector3;
  /** The middle of its weight. */
  com: Vector3;
  rise: number;
  solve(stand: Stand, times?: number): this;
}
