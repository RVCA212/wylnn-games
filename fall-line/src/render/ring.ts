/** The ring on the snow where a flight will end. It closes round its target while the snow comes nearer: when both meet, it is time for the button. */
import * as THREE from 'three/webgpu';
import { Fn, abs, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, float, max, mix, modelWorldMatrix, normalize, positionGeometry, smoothstep, uniform, vec3, vec4 } from 'three/tsl';
import type { Vec3 } from '../math/vec';
import type { Spot } from '../world/ground';
import { bothSides, type Formula } from './look';

/** What the ring shows. `open` is 1 while it is still wide, and 0 when it has closed; `now`: the button would count. */
export interface Target {
  spot: Spot & { x: number; y: number };
  open: number;
  now: boolean;
}

export interface Ring {
  mesh: THREE.Mesh;
  /** `eye` is where one looks from: far away the lines are thicker. */
  move(target: Target | null, eye: Readonly<Vec3>, dt: number): void;
}

/** The target is this big, and the ring this much bigger while it is open, in metres. */
const TARGET = 2.1;
const WIDER = 5.4;
const REACH = TARGET + WIDER + 1;

export function createRing(): Ring {
  const open = uniform(1);
  const good = uniform(0);
  const shown = uniform(0);
  const thick = uniform(0.12);
  const nearer = uniform(1);
  const at: Formula = positionGeometry;
  const far = at.xy.length();
  /** A line along a circle, with soft edges. */
  const line = (radius: Formula | number, half: Formula): Formula => smoothstep(half.add(0.05), half.sub(0.03), abs(far.sub(radius as Formula)));
  const ORANGE = vec3(1, 0.36, 0.1);
  const GREEN = vec3(0.24, 0.9, 0.4);
  const closing = line((open as Formula).mul(WIDER).add(TARGET), (thick as Formula).mul(1.35));
  const target = line(TARGET, thick as Formula);
  const middle = smoothstep(TARGET, TARGET * 0.9, far).mul(mix(float(0.4), float(0.75), good));
  const color = mix(ORANGE, GREEN, good);
  const alpha = max(max(closing, target.mul(0.85)), middle).mul(shown);
  const material = new THREE.MeshBasicNodeMaterial();
  // The snow is not as flat as the ring. So the depth is that of a place a little nearer to the eye: the snow does not cut into it, and the racer still hides it.
  material.vertexNode = Fn(() => {
    const world: Formula = (modelWorldMatrix as Formula).mul(vec4(at, 1)).xyz.toVar();
    const seen: Formula = (cameraProjectionMatrix as Formula).mul(cameraViewMatrix).mul(vec4(world, 1)).toVar();
    const before: Formula = (cameraProjectionMatrix as Formula).mul(cameraViewMatrix).mul(vec4(world.add(normalize((cameraPosition as Formula).sub(world)).mul(nearer)), 1)).toVar();
    return vec4(seen.xy, before.z.div(before.w).mul(seen.w), seen.w);
  })();
  material.fragmentNode = vec4(color, alpha);
  material.transparent = true;
  material.depthWrite = false;
  bothSides(material);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(REACH * 2, REACH * 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  mesh.visible = false;
  const up = new THREE.Vector3();
  const front = new THREE.Vector3(0, 0, 1);
  return {
    mesh,
    move(target, eye, dt) {
      const step = 1 - Math.exp(-dt * (target ? 9 : 14));
      shown.value += ((target ? 1 : 0) - shown.value) * step;
      mesh.visible = shown.value > 0.02;
      if (!target) return;
      const { x, y, z, gx, gy } = target.spot;
      mesh.position.set(x, y, z + 0.08);
      mesh.quaternion.setFromUnitVectors(front, up.set(-gx, -gy, 1).normalize());
      open.value = target.open;
      nearer.value = 0.15 + (TARGET + target.open * WIDER) ** 2 / 25;
      good.value += ((target.now ? 1 : 0) - good.value) * (1 - Math.exp(-dt * 30));
      thick.value = Math.min(0.3, 0.05 + Math.hypot(x - eye.x, y - eye.y, z - eye.z) * 0.0042);
    },
  };
}
