/** Rain: streaks that fall round the camera and lean with the wind. */
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cross, float, fract, length, max, normalize, smoothstep, uniform, varying, vec3, vec4 } from 'three/tsl';
import { air, clock, develop, type Formula } from './look';

const DROPS = 1500;
/** The rain falls in a box of this size that is always round the camera. */
const BOX = [28, 18, 28] as const;
const FALL = 9.5;
const LENGTH = 0.6;

export interface Rain {
  mesh: THREE.Mesh;
  /** How hard it rains, from 0 to 1. */
  set(amount: number): void;
}

export function createRain(): Rain {
  const seeds: number[] = [];
  const corners: number[] = [];
  const index: number[] = [];
  let state = 12345;
  const random = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let i = 0; i < DROPS; i += 1) {
    const seed = [random(), random(), random()];
    for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]] as const) {
      seeds.push(...seed);
      corners.push(x, y);
    }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  const geometry = new THREE.BufferGeometry();
  // Three.js wants a `position`. The real places are worked out on the graphics chip.
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(seeds, 3));
  geometry.setAttribute('corner', new THREE.Float32BufferAttribute(corners, 2));
  geometry.setIndex(index);

  const amount = uniform(0);
  const seed: Formula = attribute('position', 'vec3');
  const corner: Formula = attribute('corner', 'vec2');
  const box = vec3(...BOX);
  const speed = vec3(air.wind.x.mul(air.wind.z).mul(0.6), -FALL, air.wind.y.mul(air.wind.z).mul(0.6));
  const world = seed.mul(box).add(speed.mul(clock));
  // The same drops again and again, wherever the camera goes.
  const near: Formula = fract(world.sub(cameraPosition).div(box).add(0.5)).sub(0.5).mul(box);
  const way = normalize(speed);
  const far = length(near);
  const side = normalize(cross(way, near));
  const wide = max(float(0.005), far.mul(0.0011));
  const material = new THREE.MeshBasicNodeMaterial();
  material.positionNode = cameraPosition.add(near).add(way.mul(corner.y.sub(0.5).mul(LENGTH))).add(side.mul(corner.x).mul(wide));
  const across: Formula = varying(corner.x);
  const seen: Formula = varying(smoothstep(0.6, 3, far).mul(float(1).sub(smoothstep(10, 14, far))));
  material.fragmentNode = vec4(develop(air.horizon.mul(1.25)), float(1).sub(across.abs()).mul(seen).mul(amount).mul(0.4));
  material.transparent = true;
  material.depthWrite = false;
  material.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.visible = false;
  return {
    mesh,
    set(now) {
      amount.value = now;
      mesh.visible = now > 0.02;
    },
  };
}
