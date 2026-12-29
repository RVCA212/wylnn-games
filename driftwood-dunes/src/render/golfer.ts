/**
 * The golfer and the club on the screen.
 *
 * The golfer is one mesh, clothes and all. The graphics chip moves every corner with the bones that hold it;
 * `golfer/rig.ts` works out where these are for each moment of the swing.
 */
import { readAsset } from '@wylnn/sdk';
import * as THREE from 'three/webgpu';
import { abs, attribute, buffer, dot, float, floor, mix, normalWorld, normalize, positionGeometry, pow, smoothstep, step, texture, uint, uv, varying, vec3, vec4 } from 'three/tsl';
import personFile from '../../assets/person/person.glb';
import { readModel, type Model, type Part } from '../golfer/model';
import { BONES, HOLDS, ROWS, ballSpot, newPosed, poseGolfer, skeletonOf, type HoldName, type Moment } from '../golfer/rig';
import { lit, paint, tone, type Formula } from './look';

/** What a piece of the golfer is made of: it says how it shines. */
const [CLOTH, SKIN, HAIR, SHOE, EYE] = [0, 1, 2, 3, 4];

export interface Outfit {
  skin: string;
  hair: string;
  shirt: string;
  pants: string;
  shoes: string;
  cap: string;
}

export const OUTFIT: Outfit = { skin: '#d7a27c', hair: '#4a3424', shirt: '#f2f1ec', pants: '#2b3a52', shoes: '#f4f3ee', cap: '#c9352f' };

const rgb = (hex: string): [number, number, number] => {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};

/** Puts the dressed golfer into one mesh. */
function dress(model: Model, outfit: Outfit): THREE.BufferGeometry {
  const pieces: Array<[part: string, color: string, stuff: number]> = [
    ['head', outfit.skin, SKIN!],
    ['eyes', '#ffffff', EYE!],
    ['arms', outfit.skin, SKIN!],
    ['tee', outfit.shirt, CLOTH!],
    ['pants', outfit.pants, CLOTH!],
    ['shoes', outfit.shoes, SHOE!],
    ['soles', '#d8d2c4', SHOE!],
    ['cap', outfit.cap, CLOTH!],
    ['hairCap', outfit.hair, HAIR!],
  ];
  const chosen = pieces.map(([name, color, stuff]) => ({ part: model.parts[name] as Part, color: rgb(color), stuff }));
  const corners = chosen.reduce((total, { part }) => total + part.position.length / 3, 0);
  const position = new Float32Array(corners * 3);
  const normal = new Int8Array(corners * 4);
  const place = new Float32Array(corners * 2);
  const tint = new Uint8Array(corners * 4);
  const joints = new Uint16Array(corners * 4);
  const weights = new Uint8Array(corners * 4);
  const index = new Uint32Array(chosen.reduce((total, { part }) => total + part.index.length, 0));
  let first = 0;
  let used = 0;
  for (const { part, color, stuff } of chosen) {
    const count = part.position.length / 3;
    position.set(part.position, first * 3);
    place.set(part.uv, first * 2);
    weights.set(part.weights, first * 4);
    for (let i = 0; i < count; i += 1) {
      for (let k = 0; k < 3; k += 1) {
        normal[(first + i) * 4 + k] = part.normal[i * 3 + k]! * 127;
        tint[(first + i) * 4 + k] = color[k]!;
      }
      tint[(first + i) * 4 + 3] = stuff * 40;
      for (let k = 0; k < 4; k += 1) joints[(first + i) * 4 + k] = part.joints[i * 4 + k]! * 3;
    }
    for (let i = 0; i < part.index.length; i += 1) index[used + i] = part.index[i]! + first;
    first += count;
    used += part.index.length;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
  geometry.setAttribute('uv', new THREE.BufferAttribute(place, 2));
  geometry.setAttribute('tint', new THREE.BufferAttribute(tint, 4, true));
  geometry.setAttribute('joints', new THREE.BufferAttribute(joints, 4));
  geometry.setAttribute('weights', new THREE.BufferAttribute(weights, 4, true));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}

function golferMaterial(rows: Formula, map: THREE.Texture): THREE.Material {
  const joints: Formula = attribute('joints', 'uvec4');
  const weights: Formula = attribute('weights', 'vec4');
  const row = (k: number): Formula => {
    const of = (axis: 'x' | 'y' | 'z' | 'w'): Formula => rows.element(joints[axis].add(uint(k))).mul(weights[axis]);
    return of('x').add(of('y')).add(of('z')).add(of('w'));
  };
  const [r0, r1, r2] = [row(0).toVar(), row(1).toVar(), row(2).toVar()];
  const at = vec4(positionGeometry, 1);
  const facing: Formula = (attribute('normal', 'vec4') as Formula).xyz;
  const normal: Formula = normalize(varying(vec3(dot(r0.xyz, facing), dot(r1.xyz, facing), dot(r2.xyz, facing))));
  const tint: Formula = attribute('tint', 'vec4');
  const stuff = floor(tint.a.mul(255 / 40).add(0.5));
  const is = (kind: number): Formula => step(abs(stuff.sub(kind)), 0.25);
  const look: Formula = texture(map, uv());
  const hair = is(HAIR!);
  const skin = is(SKIN!);
  // Cloth and skin are never as strong in colour as the same colour on a screen.
  const shown = tint.rgb.mul(mix(look.rgb, vec3(look.r), hair)).mul(2).min(1);
  const deep = pow(shown, vec3(2.1));
  const grey = dot(deep, vec3(0.3, 0.55, 0.15));
  const color = mix(deep, vec3(grey), 0.15).mul(0.88);
  const light = lit({
    color,
    normal,
    gloss: skin.mul(0.2).add(hair.mul(0.1)).add(is(SHOE!).mul(0.16)).add(is(EYE!).mul(0.8)).add(is(CLOTH!).mul(0.03)),
    polish: float(14).add(is(EYE!).mul(110)).add(hair.mul(10)),
    through: skin.mul(vec3(0.14, 0.03, 0.01)),
  });
  const cover = mix(float(1), smoothstep(0.32, 0.62, look.b), hair);
  const material = paint(light, { alpha: cover, cutout: true, double: true });
  material.positionNode = vec3(dot(r0, at), dot(r1, at), dot(r2, at));
  return material;
}

/** A club with its grip at the origin, the shaft along y and the toe of the head toward x. */
function clubShape(kind: 'wood' | 'iron' | 'putter', length: number, lie: number): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  /** 0 grip, 1 shaft, 2 head, 3 face. */
  const part: number[] = [];
  const index: number[] = [];
  const tube = (y0: number, y1: number, r0: number, r1: number, what: number): void => {
    const first = position.length / 3;
    const sides = 7;
    for (const [y, r] of [[y0, r0], [y1, r1]] as const) {
      for (let k = 0; k <= sides; k += 1) {
        const angle = (k / sides) * Math.PI * 2;
        position.push(Math.cos(angle) * r, y, Math.sin(angle) * r);
        normal.push(Math.cos(angle), 0, Math.sin(angle));
        part.push(what);
      }
    }
    for (let k = 0; k < sides; k += 1) index.push(first + k, first + k + sides + 1, first + k + 1, first + k + 1, first + k + sides + 1, first + k + sides + 2);
  };
  tube(-0.03, 0.25, 0.0125, 0.0105, 0);
  tube(0.25, length - 0.03, 0.0062, 0.0048, 1);
  // The head lies level at address: along the ground away from the golfer, and up.
  const long = [Math.sin(lie), Math.cos(lie), 0];
  const up = [Math.cos(lie), -Math.sin(lie), 0];
  const ball = new THREE.IcosahedronGeometry(1, 2);
  const from = ball.getAttribute('position');
  const [wide, tall, deep, back] = kind === 'wood' ? [0.058, 0.03, 0.05, 0.032] : kind === 'iron' ? [0.04, 0.026, 0.008, 0.004] : [0.052, 0.013, 0.014, 0.004];
  const first = position.length / 3;
  for (let i = 0; i < from.count; i += 1) {
    let [x, y, z] = [from.getX(i), from.getY(i), from.getZ(i)];
    // An iron is a blade, a putter a bar: flat faces, not a ball.
    if (kind !== 'wood') {
      const box = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
      [x, y, z] = [x / box, y / box, z / box];
    }
    // A wood is flat on its face, and an iron is thicker at the sole.
    const along = x * wide + wide * 0.82;
    const high = y * tall * (kind === 'iron' ? 1 - 0.25 * x : 1) + tall;
    const front = (kind === 'wood' ? Math.min(z, 0.55) : z) * deep * (kind === 'iron' ? 1 - 0.45 * y : 1) - back;
    position.push(long[0]! * along + up[0]! * high, length - HEAD_DOWN + long[1]! * along + up[1]! * high, front);
    const n = [x / wide, y / tall, z / deep];
    const s = Math.hypot(n[0]!, n[1]!, n[2]!);
    normal.push((long[0]! * n[0]! + up[0]! * n[1]!) / s, (long[1]! * n[0]! + up[1]! * n[1]!) / s, n[2]! / s);
    part.push(z > 0.5 ? 3 : 2);
  }
  const ids = ball.getIndex();
  for (let i = 0; i < from.count; i += 1) index.push(first + (ids ? ids.getX(i) : i));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
  geometry.setIndex(index);
  return geometry;
}

/** The sole of a club head is this far past the end of the shaft. */
const HEAD_DOWN = 0.02;

function clubMaterial(kind: 'wood' | 'iron' | 'putter'): THREE.Material {
  const what: Formula = varying(attribute('part', 'float'));
  const is = (value: number): Formula => step(abs(what.sub(value)), 0.4);
  const head = kind === 'wood' ? vec3(...tone('#1d2430')) : vec3(...tone('#b9bcc2'));
  const color = vec3(...tone('#1a1a1c')).mul(is(0)).add(vec3(...tone(kind === 'wood' ? '#2a2c30' : '#c4c6ca')).mul(is(1))).add(head.mul(is(2))).add(vec3(...tone('#cfd2d6')).mul(is(3)));
  const material = paint(lit({ color, normal: normalize(normalWorld), gloss: float(0.75).sub(is(0).mul(0.7)), polish: float(48) }), { double: true });
  return material;
}

export interface GolferLook {
  objects: THREE.Object3D[];
  /**
   * Stands the golfer to a ball for a shot in a direction and shows a moment of the swing.
   * `ground` gives the height of the ground at a place.
   */
  pose(ballX: number, ballZ: number, heading: number, hold: HoldName, moment: Moment, breath: number, ground: (x: number, z: number) => number): void;
  hide(): void;
  /** Where the golfer's feet are, after `pose`. */
  feet: { x: number; y: number; z: number };
}

export async function createGolfer(map: THREE.Texture, outfit: Outfit = OUTFIT): Promise<GolferLook> {
  const model = readModel(await readAsset(personFile));
  const skeleton = skeletonOf(model.joints);
  const numbers = new Float32Array(BONES.length * ROWS);
  const mesh = new THREE.Mesh(dress(model, outfit), golferMaterial(buffer(numbers as unknown as number[], 'vec4', BONES.length * 3), map));
  mesh.frustumCulled = false;
  const clubs = {
    wood: new THREE.Mesh(clubShape('wood', HOLDS.wood.length, HOLDS.wood.lie), clubMaterial('wood')),
    long: new THREE.Mesh(clubShape('iron', HOLDS.long.length, HOLDS.long.lie), clubMaterial('iron')),
    iron: new THREE.Mesh(clubShape('iron', HOLDS.iron.length, HOLDS.iron.lie), clubMaterial('iron')),
    wedge: new THREE.Mesh(clubShape('iron', HOLDS.wedge.length, HOLDS.wedge.lie), clubMaterial('iron')),
    chip: new THREE.Mesh(clubShape('iron', HOLDS.chip.length, HOLDS.chip.lie), clubMaterial('iron')),
    putter: new THREE.Mesh(clubShape('putter', HOLDS.putter.length, HOLDS.putter.lie), clubMaterial('putter')),
  } satisfies Record<HoldName, THREE.Mesh>;
  for (const club of Object.values(clubs)) {
    club.frustumCulled = false;
    club.matrixAutoUpdate = false;
    club.visible = false;
  }
  const posed = newPosed();
  const feet = { x: 0, y: 0, z: 0 };
  const basis = new THREE.Matrix4();
  return {
    objects: [mesh, ...Object.values(clubs)],
    feet,
    pose(ballX, ballZ, heading, holdName, moment, breath, ground) {
      const hold = HOLDS[holdName];
      poseGolfer(skeleton, hold, moment, posed, breath);
      // The golfer's right is away from the target, its front is to the right of the shot.
      const dx = Math.sin(heading);
      const dz = -Math.cos(heading);
      const [rightX, rightZ] = [-dx, -dz];
      const [frontX, frontZ] = [-dz, dx];
      const ball = ballSpot(hold);
      feet.x = ballX - rightX * ball.x - frontX * ball.y;
      feet.z = ballZ - rightZ * ball.x - frontZ * ball.y;
      feet.y = ground(feet.x, feet.z);
      for (let bone = 0; bone < BONES.length; bone += 1) {
        const at = bone * ROWS;
        const m = posed.bones;
        for (let k = 0; k < 4; k += 1) {
          const [x, y, z] = [m[at + k]!, m[at + 4 + k]!, m[at + 8 + k]!];
          numbers[at + k] = rightX * x + frontX * y + (k === 3 ? feet.x : 0);
          numbers[at + 4 + k] = z + (k === 3 ? feet.y : 0);
          numbers[at + 8 + k] = rightZ * x + frontZ * y + (k === 3 ? feet.z : 0);
        }
      }
      mesh.visible = true;
      const world = (p: { x: number; y: number; z: number }, move: boolean): [number, number, number] => [
        rightX * p.x + frontX * p.y + (move ? feet.x : 0),
        p.z + (move ? feet.y : 0),
        rightZ * p.x + frontZ * p.y + (move ? feet.z : 0),
      ];
      const { grip, shaft, toe } = posed.club;
      const [ox, oy, oz] = world(grip, true);
      const [sx, sy, sz] = world(shaft, false);
      const [tx, ty, tz] = world(toe, false);
      // The third way of the club: out of its face.
      const [fx, fy, fz] = [ty * sz - tz * sy, tz * sx - tx * sz, tx * sy - ty * sx];
      basis.set(tx, sx, fx, ox, ty, sy, fy, oy, tz, sz, fz, oz, 0, 0, 0, 1);
      for (const [name, club] of Object.entries(clubs)) {
        club.visible = name === holdName;
        if (club.visible) {
          club.matrix.copy(basis);
          club.matrixWorld.copy(basis);
          club.matrixWorldNeedsUpdate = false;
        }
      }
    },
    hide() {
      mesh.visible = false;
      for (const club of Object.values(clubs)) club.visible = false;
    },
  };
}
