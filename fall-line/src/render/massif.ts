/** The mountain round the slope: rock and snow with their light painted on, in pieces that are only drawn when they are in the picture. */
import * as THREE from 'three/webgpu';
import { max, mix, positionWorld, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { COLUMNS, MASSIF, ROWS, underSlope, type Massif } from '../world/massif';
import { SNOW, bounce, paint, skylight, sunlight, type Formula } from './look';

export interface Mountain {
  object: THREE.Group;
  dispose(): void;
}

/** So many columns and rows make a piece. */
const PIECE = 34;

export function createMountain({ heights }: Massif, light: THREE.Texture): Mountain {
  const [wide, long] = [COLUMNS.length, ROWS.length];
  const position = new Float32Array(wide * long * 3);
  ROWS.forEach((y, j) => COLUMNS.forEach((x, i) => position.set([x, y, heights[j * wide + i]!], (j * wide + i) * 3)));
  const corners = new THREE.BufferAttribute(position, 3);

  const at: Formula = positionWorld;
  const baked: Formula = texture(light, vec2(at.x.add(MASSIF.side).div(2 * MASSIF.side), at.y.sub(MASSIF.top).div(MASSIF.low - MASSIF.top)));
  const rock = smoothstep(0.12, 0.3, baked.b);
  const grey = mix(0.1, 0.42, smoothstep(0.35, 1, baked.b));
  const own = mix(SNOW.mul(0.97), vec3(0.82, 0.88, 1.2).mul(grey), rock);
  const seen = sunlight.mul(baked.r).add(skylight.mul(baked.g)).add(bounce.mul(max(baked.g.oneMinus(), 0)).mul(0.35));
  const material = paint(own.mul(seen));

  const object = new THREE.Group();
  for (let top = 0; top + 1 < long; top += PIECE) {
    for (let left = 0; left + 1 < wide; left += PIECE) {
      const index: number[] = [];
      const box = new THREE.Box3();
      for (let j = top; j < Math.min(long - 1, top + PIECE); j += 1) {
        for (let i = left; i < Math.min(wide - 1, left + PIECE); i += 1) {
          if ([0, 1].every((b) => [0, 1].every((a) => underSlope(COLUMNS[i + a]!, ROWS[j + b]!)))) continue;
          const a = j * wide + i;
          index.push(a, a + 1, a + wide, a + 1, a + wide + 1, a + wide);
          for (const corner of [a, a + 1, a + wide, a + wide + 1]) box.expandByPoint(new THREE.Vector3().fromArray(position, corner * 3));
        }
      }
      if (!index.length) continue;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', corners);
      geometry.setIndex(index);
      geometry.boundingBox = box;
      geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(geometry, material);
      mesh.matrixAutoUpdate = false;
      object.add(mesh);
    }
  }
  return {
    object,
    dispose() {
      for (const mesh of object.children) (mesh as THREE.Mesh).geometry.dispose();
      material.dispose();
    },
  };
}
