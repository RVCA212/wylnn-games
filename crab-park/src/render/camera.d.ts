import type * as THREE from 'three/webgpu';
import type { XYZ } from '../core/sim';

export type ViewName = 'follow' | 'film' | 'close' | 'side' | 'low' | 'head';
/** The height of the snow that is seen. `base` is the hill without its jumps. */
export type Snow = ((x: number, z: number) => number) & { base(x: number, z: number): number };

export class FollowCam {
  constructor(eye: THREE.PerspectiveCamera);
  view: ViewName;
  reset(): void;
  update(dt: number, middle: THREE.Vector3, speed: THREE.Vector3, S: Float32Array, snow: Snow, air: number, zoom?: number, grab?: number): void;
  bump(strength: number): void;
}
export class OrbitCam {
  constructor(eye: THREE.PerspectiveCamera);
  yaw: number;
  pitch: number;
  dist: number;
  shift: number;
  drag(dx: number, dy: number): void;
  zoom(by: number): void;
  update(middle: XYZ, snow: (x: number, z: number) => number, base?: number): void;
}
