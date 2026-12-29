/** The snow that flies up. A flake is written down once, when it starts; the graphics chip works out where it is. */
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, clamp, cross, exp, float, max, mix, normalize, positionGeometry, smoothstep, step, texture, uniform, varying, vec2, vec3 } from 'three/tsl';
import { lampLight, lightAt, paint, skylight, sunlight, type Formula } from './look';

export interface Spray {
  mesh: THREE.Mesh;
  /** Starts a flake: place, speed, size in metres, and seconds that it lasts. A `grain` is small and hard. */
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, grain: boolean): void;
  /** Lets `dt` seconds go by. */
  pass(dt: number): void;
  clear(): void;
}

const MOST = 420;

export function createSpray(snow: THREE.Texture): Spray {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 1, 3, 2]);
  const start = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  const speed = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  for (const list of [start, speed]) list.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('start', start);
  geometry.setAttribute('speed', speed);
  const now = uniform(0);
  // x, y, z and when it started; then its speed, and its size (below zero: a grain) with how long it lasts
  const from: Formula = attribute('start', 'vec4');
  const way: Formula = attribute('speed', 'vec4');
  const grain = step(way.w, 0);
  const packed = way.w.abs();
  const life = packed.floor().div(100);
  const size = packed.fract();
  const age = max(now.sub(from.w), 0);
  const share = clamp(age.div(max(life, 0.01)), 0, 1);
  // The air stops a cloud soon, and a grain hardly.
  const drag = mix(float(3.4), float(0.7), grain);
  const gone = float(1).sub(exp(drag.mul(age).negate())).div(drag);
  const fall = mix(float(1.1), float(9.8), grain).mul(age.mul(age)).mul(0.5);
  const middle: Formula = from.xyz.add(way.xyz.mul(gone)).sub(vec3(0, fall, 0));
  const eye: Formula = normalize(cameraPosition.sub(middle));
  const right: Formula = normalize(cross(vec3(0, 1, 0), eye));
  const up: Formula = cross(eye, right);
  const corner: Formula = positionGeometry;
  const alive = step(share, 0.999);
  const large = size.mul(mix(share.mul(2.6).add(0.6), float(1), grain)).mul(alive);
  const spot: Formula = varying(corner.xy);
  const own: Formula = varying(from.w.mul(7.3).fract());
  const fade: Formula = varying(float(1).sub(share).mul(smoothstep(0, 0.04, share)));
  const hard: Formula = varying(grain);
  const puff: Formula = texture(snow, spot.mul(0.12).add(vec2(own, own.mul(3.1)))).b;
  const round = smoothstep(1, 0.1, spot.length());
  const cloud = round.mul(smoothstep(0.25, 0.75, puff.add(round.mul(0.25)))).mul(0.42);
  const map: Formula = varying(lightAt(middle));
  const light = skylight.mul(0.95).add(sunlight.mul(map.x).mul(0.52)).add(lampLight(map.y, vec3(0, 1, 0)));
  const material = paint(light.mul(vec3(0.95, 0.97, 1)), { alpha: mix(cloud, smoothstep(1, 0.5, spot.length()).mul(0.9), hard).mul(fade), double: true });
  material.positionNode = middle.add(right.mul(corner.x.mul(large))).add(up.mul(corner.y.mul(large)));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 9;
  mesh.visible = false;
  geometry.instanceCount = MOST;
  let next = 0;
  let quiet = 0;
  return {
    mesh,
    add(x, y, z, vx, vy, vz, large, lasts, isGrain) {
      const i = next;
      next = (next + 1) % MOST;
      start.setXYZW(i, x, y, z, now.value);
      const code = Math.floor(lasts * 100) + Math.min(0.99, Math.max(0.002, large));
      speed.setXYZW(i, vx, vy, vz, isGrain ? -code : code);
      for (const list of [start, speed]) {
        list.addUpdateRange(i * 4, 4);
        list.needsUpdate = true;
      }
      quiet = 0;
      mesh.visible = true;
    },
    pass(dt) {
      now.value += dt;
      quiet += dt;
      if (quiet > 3) mesh.visible = false;
    },
    clear() {
      (speed.array as Float32Array).fill(0);
      speed.clearUpdateRanges();
      speed.needsUpdate = true;
      quiet = 9;
      mesh.visible = false;
      // the clock starts again, so that its numbers stay exact
      now.value = 0;
    },
  };
}
