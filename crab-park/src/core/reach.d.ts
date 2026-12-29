import type { Sim } from './sim';
export type PackedPose = [number[], number[], number[], number[], number, number, number, number, number];
export function pakUd(rider: Sim['rider'], pose: PackedPose): unknown;
