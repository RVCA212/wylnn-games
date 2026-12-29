/**
 * A line in the air that is always as wide on the screen, however far away it is: the path a shot will take,
 * and the trail behind a ball in flight.
 */
import * as THREE from 'three/webgpu';
import { attribute, float, fract, mix, smoothstep, varying, vec3, vec4 } from 'three/tsl';
import { clock, develop, type Formula } from './look';

export interface Ribbon {
  mesh: THREE.Mesh;
  /**
   * Lays the line through `count` points, each an x, y and z, for a camera at `eye`. `wide` is half its width
   * as a share of the distance, `show` how visible it is, and `from` the point where its second colour begins.
   */
  set(points: Float32Array, count: number, eye: { x: number; y: number; z: number }, wide: number, show: number, from?: number): void;
  hide(): void;
}

/** `dashed` lines move toward their end. `tail` lines fade toward their start. */
export function createRibbon(most: number, style: 'dashed' | 'tail'): Ribbon {
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(most * 2 * 3), 3);
  /** How far along the line in metres, which side of it, how far along from 0 to 1, and 1 past the place where the colour changes. */
  const state = new THREE.BufferAttribute(new Float32Array(most * 2 * 4), 4);
  for (const one of [position, state]) one.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('state', state);
  const index: number[] = [];
  for (let i = 0; i + 1 < most; i += 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  geometry.setIndex(index);
  geometry.setDrawRange(0, 0);

  const now: Formula = varying(attribute('state', 'vec4'));
  const shown = new THREE.Vector2(1, 0);
  const across = float(1).sub(smoothstep(0.55, 1, now.y.abs()));
  let alpha: Formula;
  let color: Formula;
  if (style === 'dashed') {
    const dash = smoothstep(0.0, 0.08, fract(now.x.mul(0.5).sub(clock.mul(0.9))).sub(0.42).abs().sub(0.2).negate());
    alpha = across.mul(mix(float(0.35), float(1), dash)).mul(0.8);
    color = mix(vec3(2.6, 2.6, 2.5), vec3(2.9, 2.2, 0.6), now.w);
  } else {
    alpha = across.mul(now.z.mul(now.z)).mul(0.9);
    color = vec3(2.8, 2.8, 2.7);
  }
  const material = new THREE.MeshBasicNodeMaterial();
  material.fragmentNode = vec4(develop(color), alpha);
  material.transparent = true;
  material.depthWrite = false;
  material.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.visible = false;
  void shown;

  return {
    mesh,
    set(points, count, eye, wide, show, from = count) {
      const used = Math.min(count, most);
      mesh.visible = used > 1 && show > 0.01;
      if (!mesh.visible) return;
      let along = 0;
      for (let i = 0; i < used; i += 1) {
        const x = points[i * 3]!;
        const y = points[i * 3 + 1]!;
        const z = points[i * 3 + 2]!;
        const a = Math.max(0, i - 1) * 3;
        const b = Math.min(used - 1, i + 1) * 3;
        const tx = points[b]! - points[a]!;
        const ty = points[b + 1]! - points[a + 1]!;
        const tz = points[b + 2]! - points[a + 2]!;
        if (i > 0) along += Math.hypot(x - points[i * 3 - 3]!, y - points[i * 3 - 2]!, z - points[i * 3 - 1]!);
        // Across the line, as the eye sees it.
        const ex = eye.x - x;
        const ey = eye.y - y;
        const ez = eye.z - z;
        let sx = ty * ez - tz * ey;
        let sy = tz * ex - tx * ez;
        let sz = tx * ey - ty * ex;
        const far = Math.hypot(ex, ey, ez);
        const size = Math.hypot(sx, sy, sz) || 1;
        const half = (Math.max(0.012, far * wide) / size) * (style === 'tail' ? 0.4 + 0.6 * (i / (used - 1)) : 1);
        sx *= half;
        sy *= half;
        sz *= half;
        position.setXYZ(i * 2, x - sx, y - sy, z - sz);
        position.setXYZ(i * 2 + 1, x + sx, y + sy, z + sz);
        const share = (i / (used - 1)) * show;
        state.setXYZW(i * 2, along, -1, share, i >= from ? 1 : 0);
        state.setXYZW(i * 2 + 1, along, 1, share, i >= from ? 1 : 0);
      }
      geometry.setDrawRange(0, (used - 1) * 6);
      position.needsUpdate = true;
      state.needsUpdate = true;
    },
    hide() {
      mesh.visible = false;
    },
  };
}
