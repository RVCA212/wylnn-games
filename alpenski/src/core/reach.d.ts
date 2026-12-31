import type { Quaternion, Vector3 } from 'three';
import type { Stand } from './pose';
import type { Grab, Sim } from './sim';

export type PackedPose = [number[], number[], number[], number[], number, number, number, number, number];
/** A pose in which a hand reaches a ski. `free` is where the other hand is. */
export interface GrabPose {
  ext: number;
  comX: number;
  comZ: number;
  pelvis: Quaternion;
  spine: Quaternion;
  pole: [Vector3, Vector3];
  foot: [{ p: Vector3; q: Quaternion }, { p: Vector3; q: Quaternion }];
  free: Vector3;
}
export function pakUd(rider: Sim['rider'], pose: PackedPose): GrabPose;
/** `hand` and `ski`: 0 left, 1 right. `side`: the edge of the ski. */
export function grabPose(rider: Sim['rider'], hand: 0 | 1, grab: Grab, ski: 0 | 1, side: number): GrabPose;
/** The place on the ski, in the frame of the feet. */
export function grabPoint(rider: Sim['rider'], stand: Pick<Stand, 'foot'>, ski: 0 | 1, along: number, side: number, out: Vector3): Vector3;
