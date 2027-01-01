/** Small things on the ground: lumps of mud, and leaves that fell from the trees. And the soft shade under everybody's feet. */
import * as THREE from 'three/webgpu';
import { attribute, cos, float, fract, max, mix, normalize, positionWorld, sin, smoothstep, texture, varying, vec2, vec3 } from 'three/tsl';
import { createRoll } from '../math/numbers';
import { CANOPY, canopy, chance, lit, paint, sunHere, type Formula } from './look';
import { mudColor } from './ground';

const LUMPS = 620;
const LEAVES = 900;

/** A stone of 20 faces with dents. Every lump is another view of it. */
export function lumpShape(): THREE.BufferGeometry {
  const roll = createRoll(4);
  const shape = new THREE.IcosahedronGeometry(1, 1);
  const at = shape.getAttribute('position') as THREE.BufferAttribute;
  const known = new Map<string, number>();
  for (let i = 0; i < at.count; i += 1) {
    const key = [at.getX(i), at.getY(i), at.getZ(i)].map((v) => v.toFixed(3)).join();
    const s = known.get(key) ?? 0.66 + roll() * 0.5;
    known.set(key, s);
    at.setXYZ(i, at.getX(i) * s, at.getY(i) * s * 0.72, at.getZ(i) * s);
  }
  shape.computeVertexNormals();
  return shape;
}

export const spin = (v: Formula, angle: Formula): Formula => vec3(v.x.mul(cos(angle)).add(v.z.mul(sin(angle))), v.y, v.z.mul(cos(angle)).sub(v.x.mul(sin(angle))));

/** Things lie where the map of the clearing says that there is mud. */
const mapAt = (at: Formula): Formula => (canopy.sample(at.div(CANOPY).add(0.5)) as Formula).level(0);

export function createLitter(mud: THREE.Texture): THREE.Group {
  const roll = createRoll(33);
  const group = new THREE.Group();

  // ---- Lumps of mud
  const lumps = new THREE.InstancedBufferGeometry();
  const shape = lumpShape();
  for (const name of ['position', 'normal']) lumps.setAttribute(name, shape.getAttribute(name));
  const spots = new Float32Array(LUMPS * 4);
  for (let i = 0; i < LUMPS; i += 1) {
    // They lie in heaps: most of them close to another one.
    const near = i > 40 && roll() < 0.72 ? Math.floor(roll() * i) * 4 : -1;
    const [angle, far] = [roll() * 7, 21 * Math.sqrt(roll())];
    const x = near >= 0 ? spots[near]! + (roll() - 0.5) * 1.1 : Math.sin(angle) * far;
    const z = near >= 0 ? spots[near + 1]! + (roll() - 0.5) * 1.1 : Math.cos(angle) * far;
    spots.set([x, z, 0.025 + 0.075 * roll() ** 2.4, roll() * 6.283], i * 4);
  }
  lumps.setAttribute('spot', new THREE.InstancedBufferAttribute(spots, 4));
  lumps.instanceCount = LUMPS;
  const spot: Formula = attribute('spot', 'vec4');
  const tipped = spin((attribute('position', 'vec3') as Formula).xzy.mul(vec3(1, 1, -1)), spot.w.mul(3.7)).xzy.mul(vec3(1, -1, 1));
  const tippedNormal = spin((attribute('normal', 'vec3') as Formula).xzy.mul(vec3(1, 1, -1)), spot.w.mul(3.7)).xzy.mul(vec3(1, -1, 1));
  const ground: Formula = mapAt(spot.xy).toVar();
  const size = spot.z.mul(smoothstep(0.35, 0.7, ground.g));
  const own: Formula = varying(spot.w);
  const rise: Formula = varying(tipped.y);
  const dirt = mudColor((texture(mud, positionWorld.xz.mul(1.3).add(vec2(positionWorld.y.mul(2.1), own))) as Formula).rgb);
  const lump = paint(lit({ color: dirt.mul(fract(own.mul(7.7)).mul(0.5).add(0.62)), normal: normalize(varying(spin(tippedNormal, spot.w))), sun: sunHere(), open: smoothstep(-0.7, 0.9, rise).mul(0.8).add(0.2) }));
  lump.positionNode = spin(tipped, spot.w).mul(size).add(vec3(spot.x, size.mul(0.3), spot.y));
  const lumpMesh = new THREE.Mesh(lumps, lump);
  lumpMesh.castShadow = true;
  lumpMesh.layers.enable(1);

  // ---- Leaves: two triangles that are folded in the middle
  const leaves = new THREE.InstancedBufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -1, 0.42, 0.22, -0.1, 0, 0, 1, -0.42, 0.22, -0.1, 0.3, 0.14, 0.55, -0.3, 0.14, 0.55], 3));
  leaves.setIndex([0, 2, 1, 0, 3, 2, 1, 2, 4, 3, 5, 2]);
  const where = new Float32Array(LEAVES * 4);
  for (let i = 0; i < LEAVES; i += 1) {
    const [angle, far] = [roll() * 7, 26 * Math.sqrt(roll())];
    where.set([Math.sin(angle) * far, Math.cos(angle) * far, 0.035 + roll() * 0.055, roll() * 6.283], i * 4);
  }
  leaves.setAttribute('spot', new THREE.InstancedBufferAttribute(where, 4));
  leaves.instanceCount = LEAVES;
  const leafAt: Formula = attribute('spot', 'vec4');
  const number: Formula = varying(chance(leafAt.xy));
  const yellow = vec3(0.34, 0.26, 0.028);
  const fresh = vec3(0.13, 0.22, 0.02);
  const brown = vec3(0.16, 0.085, 0.032);
  const color = mix(mix(brown, yellow, smoothstep(0.25, 0.4, number)), fresh, smoothstep(0.62, 0.74, number));
  const leafWay = spin(vec3((attribute('position', 'vec3') as Formula).x.mul(-0.9), 1, 0), leafAt.w);
  const leaf = paint(lit({ color, normal: normalize(varying(leafWay)), sun: sunHere(), gloss: float(0.22), polish: float(18), through: vec3(0.3) }), { double: true });
  const leafCorner: Formula = attribute('position', 'vec3');
  const tip = sin(leafAt.w.mul(5.3)).mul(0.35);
  leaf.positionNode = spin(vec3(leafCorner.x, leafCorner.y.add(leafCorner.z.mul(tip)).add(tip.abs()), leafCorner.z), leafAt.w).mul(leafAt.z).add(vec3(leafAt.x, 0.012, leafAt.y));
  const leafMesh = new THREE.Mesh(leaves, leaf);

  for (const mesh of [lumpMesh, leafMesh]) {
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return group;
}

export interface Blobs {
  mesh: THREE.Mesh;
  /** x, z, size to the side and how dark, for each. */
  data: Float32Array;
  /** How many there are in this picture. */
  show(count: number): void;
}

/** Where a body is close to the ground, less light from the sky gets there. */
export function createBlobs(most: number): Blobs {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
  geometry.setIndex([0, 2, 1, 0, 3, 2]);
  const data = new Float32Array(most * 4);
  const list = new THREE.InstancedBufferAttribute(data, 4);
  list.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('blob', list);
  const blob: Formula = attribute('blob', 'vec4');
  const corner: Formula = attribute('position', 'vec3');
  const at: Formula = varying(corner.xz);
  const much: Formula = varying(blob.w);
  const soft = max(float(1).sub(at.length()), 0);
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  material.colorNode = vec3(0.012, 0.012, 0.008);
  material.opacityNode = soft.mul(soft).mul(float(3).sub(soft.mul(2))).mul(much);
  material.positionNode = vec3(corner.x.mul(blob.z).add(blob.x), 0.015, corner.z.mul(blob.z).add(blob.y));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return {
    mesh,
    data,
    show(count) {
      geometry.instanceCount = count;
      mesh.visible = count > 0;
      list.needsUpdate = true;
    },
  };
}
