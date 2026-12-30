/** The mountains and the sky round a run: three painted pictures on the inside of a ball that goes with the eye. */
import * as THREE from 'three/webgpu';
import { Fn, mix, modelViewProjection, positionGeometry, smoothstep, texture, uv, vec4 } from 'three/tsl';
import { PICTURE } from '../world/light';
import { mist, type Formula } from './look';

const FAR = 900;
/** So many corners go all the way round. The pictures and the sky overhead share those where they meet, so there is no seam. */
const ROUND = 128;
/** The pictures end this far down, in degrees. The ball goes on below, with the color of their lowest row. */
const DOWN = -60;

/** A piece of the ball: half of the way round, from this angle on. */
function ring(left: number): THREE.BufferGeometry {
  const across = ROUND / 2;
  const position: number[] = [];
  const at: number[] = [];
  const index: number[] = [];
  const levels = [DOWN, -40, PICTURE.low, -10, 0, 10, 20, PICTURE.high];
  for (const level of levels) {
    for (let i = 0; i <= across; i += 1) {
      const angle = ((left + (360 * i) / ROUND) * Math.PI) / 180;
      const up = (level * Math.PI) / 180;
      position.push(Math.sin(angle) * Math.cos(up) * FAR, Math.cos(angle) * Math.cos(up) * FAR, Math.sin(up) * FAR);
      at.push(i / across, (PICTURE.high - level) / (PICTURE.high - PICTURE.low));
    }
  }
  for (let j = 0; j + 1 < levels.length; j += 1) {
    for (let i = 0; i < across; i += 1) {
      const a = j * (across + 1) + i;
      index.push(a, a + 1, a + across + 1, a + 1, a + across + 2, a + across + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(at, 2));
  geometry.setIndex(index);
  return geometry;
}

/** The sky overhead. */
function lid(): THREE.BufferGeometry {
  const position: number[] = [];
  const at: number[] = [];
  const index: number[] = [];
  const across = ROUND;
  const rings = 6;
  for (let j = 0; j <= rings; j += 1) {
    const away = 1 - j / rings;
    const up = ((90 - away * (90 - PICTURE.high)) * Math.PI) / 180;
    for (let i = 0; i <= across; i += 1) {
      const angle = ((-90 + (360 * i) / ROUND) * Math.PI) / 180;
      position.push(Math.sin(angle) * Math.cos(up) * FAR, Math.cos(angle) * Math.cos(up) * FAR, Math.sin(up) * FAR);
      at.push(0.5 + Math.sin(angle) * away * 0.5, 0.5 - Math.cos(angle) * away * 0.5);
    }
  }
  for (let j = 0; j < rings; j += 1) {
    for (let i = 0; i < across; i += 1) {
      const a = j * (across + 1) + i;
      index.push(a, a + 1, a + across + 1, a + 1, a + across + 2, a + across + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(at, 2));
  geometry.setIndex(index);
  return geometry;
}

export interface Vista {
  object: THREE.Group;
  /** Shows other pictures: ahead, behind and overhead. */
  show(front: THREE.Texture, back: THREE.Texture, top: THREE.Texture): void;
}

export function createVista(): Vista {
  const object = new THREE.Group();
  const blank = new THREE.DataTexture(new Uint8Array([120, 160, 200, 255]), 1, 1);
  const parts = [ring(-90), ring(90), lid()].map((geometry) => {
    const picture: Formula = texture(blank, uv());
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, depthWrite: false });
    // The valley lies in the mist: below the pictures there is nothing but that.
    const up: Formula = (positionGeometry as Formula).normalize().z;
    material.fragmentNode = vec4(mix(mist, picture.rgb, smoothstep(-0.372, -0.29, up)) as Formula, 1);
    // Behind everything, however far away that is.
    material.vertexNode = Fn(() => {
      const seen: Formula = (modelViewProjection as Formula).toVar();
      return vec4(seen.xy, seen.w.mul(0.999999), seen.w);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    // Last of the solid things: where the snow is, nothing has to be painted.
    mesh.renderOrder = 5;
    object.add(mesh);
    return picture;
  });
  return {
    object,
    show(front, back, top) {
      parts[0]!.value = front;
      parts[1]!.value = back;
      parts[2]!.value = top;
    },
  };
}
