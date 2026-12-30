/** The way that was ridden, drawn on the mountain: an orange line with a black edge. */
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, cross, mix, normalize, smoothstep, step, uniform, varying, vec3, vec4 } from 'three/tsl';
import { sub, type Vec3 } from '../math/vec';
import { bothSides, type Formula } from './look';

export interface Line {
  mesh: THREE.Mesh;
  /** Lays the line along these places. */
  lay(marks: readonly Vec3[]): void;
  /** `drawn`: how much of it is there, from the start on, 0 to 1. */
  show(drawn: number): void;
}

const MOST = 1400;
/** Half of its width, as a share of the distance: so it is as thick on the screen when it is far away as when it is near. */
const THICK = 0.0031;
const ORANGE = vec3(0.96, 0.34, 0.12);
const INK = vec3(0.06, 0.06, 0.1);

export function createLine(): Line {
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(MOST * 6), 3);
  /** The way that the line goes on here, and on which side of it this corner is. */
  const along = new THREE.BufferAttribute(new Float32Array(MOST * 8), 4);
  /** How far along it is, 0 to 1. */
  const share = new THREE.BufferAttribute(new Float32Array(MOST * 2), 1);
  geometry.setAttribute('position', position);
  geometry.setAttribute('along', along);
  geometry.setAttribute('share', share);
  const index: number[] = [];
  for (let i = 0; i + 1 < MOST; i += 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  geometry.setIndex(index);

  const drawn = uniform(0);
  const at: Formula = attribute('position', 'vec3');
  const way: Formula = attribute('along', 'vec4');
  const toEye = (cameraPosition as Formula).sub(at);
  const across: Formula = abs(varying(way.w));
  const edge = smoothstep(0.52, 0.62, across);
  const material = new THREE.MeshBasicNodeMaterial();
  material.positionNode = at.add(normalize(cross(way.xyz, toEye)).mul(way.w).mul(toEye.length()).mul(THICK));
  material.fragmentNode = vec4(mix(ORANGE, INK, edge), smoothstep(1, 0.88, across).mul(step(varying(attribute('share', 'float')) as Formula, drawn)));
  material.transparent = true;
  // It is drawn over the trees: they would hide most of it.
  material.depthTest = false;
  material.depthWrite = false;
  bothSides(material);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  mesh.visible = false;
  return {
    mesh,
    lay(marks) {
      const count = Math.min(MOST, marks.length);
      for (let i = 0; i < count; i += 1) {
        const here = marks[i]!;
        const next = sub(marks[Math.min(count - 1, i + 1)]!, marks[Math.max(0, i - 1)]!);
        for (const hand of [0, 1]) {
          const corner = i * 2 + hand;
          position.setXYZ(corner, here.x, here.y, here.z + 0.6);
          along.setXYZW(corner, next.x, next.y, next.z, hand ? 1 : -1);
          share.setX(corner, i / Math.max(1, count - 1));
        }
      }
      for (const attributes of [position, along, share]) attributes.needsUpdate = true;
      geometry.setDrawRange(0, Math.max(0, count - 1) * 6);
    },
    show(much) {
      drawn.value = much;
      mesh.visible = much > 0;
    },
  };
}
