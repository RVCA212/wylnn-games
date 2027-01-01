/**
 * The hundred men on the screen. There are ten kinds of men in the files, each with many, fewer and very few triangles. The
 * graphics chip draws all men of a kind at once, and works out their poses by itself: it reads the motions from a picture
 * whose rows are the moments and whose columns are the bones. Only men that tumble get their bones from outside.
 */
import * as THREE from 'three/webgpu';
import { Fn, If, attribute, clamp, dot, float, int, ivec2, mat4, mix, normalize, positionWorld, pow, round, sin, smoothstep, texture, textureLoad, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Unpacked } from '../world/pack';
import { bent, lit, paint, sunHere, type Formula } from './look';

export interface ManBone {
  name: string;
  parent: number;
  from: [number, number, number];
  to: [number, number, number];
}
export interface MenNotes {
  /** Places are whole numbers in the file: this many metres are 32767. */
  size: number;
  kinds: { name: string }[];
  bones: ManBone[];
}
export interface Move {
  /** Its first row, and how many it has. */
  start: number;
  frames: number;
  loop: boolean;
  /** Metres in a second that go well with these steps. */
  speed: number;
}
export interface MoveNotes {
  fps: number;
  rows: number;
  moves: Record<string, Move>;
}

export const MAN_BONES = 16;
const WIDE = MAN_BONES * 3;
/**
 * What the picture needs to know of each man, in this many numbers: place and size; turn; the rows of two motions, how far
 * it is from the first to the second, and how much he tumbles; how dirty he is, and how bright.
 */
export const MAN_STATE = 16;
/** Skin, hair, shirt, trousers, and things that keep the color that they have. */
export const PARTS = 5;
/** From these distances on men have fewer triangles. */
const NEAR = 8.5;
const FAR = 19;

export interface MenFigures {
  object: THREE.Group;
  /** `MAN_STATE` numbers for each man. A size of 0 hides him. */
  state: Float32Array;
  /** Three rows of four numbers for each bone of each man who tumbles. */
  loose: Float32Array;
  /** Picks who gets drawn and how well, and hands everything to the graphics chip. `near` and `far`: where triangles get fewer. */
  show(camera: THREE.PerspectiveCamera, tumbling: boolean, finer?: number): void;
  /** For a look at the work: how many triangles the last picture had. */
  triangles(): number;
}

const plain = (data: Float32Array, width: number, height: number): THREE.DataTexture => {
  const made = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  made.needsUpdate = true;
  return made;
};

export function createMen(
  model: Unpacked<MenNotes>,
  moves: Unpacked<MoveNotes>,
  pictures: { color: THREE.Texture; bumps: THREE.Texture },
  /** The kind of each man, and his colors: `PARTS` times four numbers. */
  men: { kinds: ArrayLike<number>; tints: Float32Array },
): MenFigures {
  const count = men.kinds.length;
  const { kinds, size } = model.notes;
  const rows = moves.notes.rows;
  const poses = new THREE.DataTexture(moves.whole<Uint16Array>('rows'), WIDE, rows, THREE.RGBAFormat, THREE.HalfFloatType);
  // Between two rows the chip mixes them, and so the motions are smooth.
  poses.minFilter = poses.magFilter = THREE.LinearFilter;
  poses.needsUpdate = true;
  const state = new Float32Array(count * MAN_STATE);
  const loose = new Float32Array(count * WIDE * 4);
  const states = plain(state, MAN_STATE / 4, count);
  const looses = plain(loose, WIDE, count);
  const tints = plain(men.tints, PARTS, count);

  /** What a point needs for its place on the screen. `bones`: how many bones may pull at it. */
  const shaped = (bones: number) => {
    const man: Formula = int(attribute('man', 'uint'));
    const load = (from: THREE.DataTexture, x: Formula): Formula => textureLoad(from, ivec2(x, man));
    const place: Formula = load(states, int(0)).toVar();
    const turned: Formula = load(states, int(1)).toVar();
    const doing: Formula = load(states, int(2)).toVar();
    const at: Formula = attribute('at', 'vec4');
    const bone: Formula = attribute('bones', 'uvec4');
    const share: Formula = attribute('weights', 'vec4');
    const posed: Formula = Fn(() => {
      const sum = [vec4(0).toVar(), vec4(0).toVar(), vec4(0).toVar()] as Formula[];
      const first = doing.x.add(0.5).div(rows);
      const second = doing.y.add(0.5).div(rows);
      for (const key of ['x', 'y', 'z', 'w'].slice(0, bones)) {
        const weight = share[key];
        If(weight.greaterThan(0.001), () => {
          const column = int(bone[key]).mul(3);
          If(doing.w.lessThan(0.999), () => {
            const much = weight.mul(float(1).sub(doing.w));
            sum.forEach((row, k) => {
              const x = float(column).add(k + 0.5).div(WIDE);
              row.addAssign(mix(texture(poses, vec2(x, first), 0), texture(poses, vec2(x, second), 0), doing.z).mul(much));
            });
          });
          If(doing.w.greaterThan(0.001), () => {
            sum.forEach((row, k) => row.addAssign(load(looses, column.add(k)).mul(weight.mul(doing.w))));
          });
        });
      }
      return mat4(sum[0], sum[1], sum[2], vec4(0, 0, 0, 1));
    })().toVar();
    const row = (k: number): Formula => posed.element(int(k));
    const whirl = (v: Formula): Formula => {
      const t = turned.xyz.cross(v).mul(2);
      return v.add(t.mul(turned.w)).add(turned.xyz.cross(t));
    };
    const local = vec4(at.xyz.mul(size), 1);
    const normal: Formula = (attribute('normal', 'vec4') as Formula).xyz;
    return {
      position: whirl(vec3(dot(row(0), local), dot(row(1), local), dot(row(2), local)).mul(place.w)).add(place.xyz),
      normal: whirl(vec3(dot(row(0).xyz, normal), dot(row(1).xyz, normal), dot(row(2).xyz, normal))),
      tint: load(tints, int(round(at.w.mul(32767)))),
      more: load(states, int(3)),
    };
  };

  const atlas: Formula = attribute('place', 'vec2');
  const look = (bones: number, fine: boolean): THREE.MeshBasicNodeMaterial => {
    const shape = shaped(bones);
    const uv: Formula = varying(atlas);
    const tint: Formula = varying(shape.tint);
    const more: Formula = varying(shape.more);
    let normal: Formula = normalize(varying(shape.normal));
    if (fine) normal = bent(normal, uv, (texture(pictures.bumps, uv) as Formula).xyz.mul(2).sub(1).mul(vec3(1.3, 1.3, 1)));
    const own = pow((texture(pictures.color, uv) as Formula).rgb, vec3(2.2)).mul(tint.rgb);
    // Who has been down in the mud looks like it, from the feet up.
    const stain = (size: number): Formula => sin(uv.x.mul(61 * size).add(sin(uv.y.mul(47 * size)).mul(1.7))).mul(sin(uv.y.mul(53 * size).add(sin(uv.x.mul(37 * size)).mul(1.9))));
    const spots = fine ? clamp(stain(1).mul(0.3).add(stain(2.7).mul(0.2)).add(0.5), 0, 1) : float(0.5);
    const muddy = smoothstep(0.42, 0.72, more.x.add(spots.mul(0.7)).sub(0.27));
    const color = mix(own, vec3(0.12, 0.072, 0.038).mul(spots.mul(0.5).add(0.75)), muddy.mul(0.85));
    // Close to the ground there is less light from around.
    const open = smoothstep(-0.5, 1.15, positionWorld.y);
    const light = lit({ color, normal, sun: sunHere(), open, ...(fine ? { gloss: tint.w, polish: float(16) } : {}) });
    const made = paint(light.mul(more.y), { double: !fine, thins: fine });
    made.positionNode = shape.position;
    return made;
  };
  const looks = [look(4, true), look(3, false), look(2, false)];
  const shade = looks[2]!;

  const geometries = kinds.map((_, kind) =>
    [0, 1, 2].map((level) => {
      const geometry = new THREE.InstancedBufferGeometry();
      const name = `${kind}.${level}`;
      const at = new THREE.BufferAttribute(model.whole<Int16Array>(`${name}.at`), 4, true);
      geometry.setAttribute('at', at);
      // three.js wants to know where things are, even when a formula says it.
      geometry.setAttribute('position', at);
      geometry.setAttribute('normal', new THREE.BufferAttribute(model.whole<Int8Array>(`${name}.normal`), 4, true));
      geometry.setAttribute('place', new THREE.BufferAttribute(model.whole<Uint16Array>(`${name}.uv`), 2, true));
      geometry.setAttribute('bones', new THREE.BufferAttribute(model.whole<Uint8Array>(`${name}.bones`), 4));
      geometry.setAttribute('weights', new THREE.BufferAttribute(model.whole<Uint8Array>(`${name}.weights`), 4, true));
      geometry.setIndex(new THREE.BufferAttribute(model.whole<Uint16Array>(`${name}.faces`), 1));
      return geometry;
    }),
  );
  const most = kinds.map((_, kind) => Array.from(men.kinds).filter((own) => own === kind).length);
  const object = new THREE.Group();
  interface Crowd {
    mesh: THREE.Mesh;
    geometry: THREE.InstancedBufferGeometry;
    who: THREE.InstancedBufferAttribute;
    list: Uint32Array;
    found: number;
    each: number;
  }
  const crowd = (geometry: THREE.InstancedBufferGeometry, material: THREE.Material, size: number, caster: boolean): Crowd => {
    const own = new THREE.InstancedBufferGeometry();
    own.setIndex(geometry.index);
    for (const [key, value] of Object.entries(geometry.attributes)) own.setAttribute(key, value as THREE.BufferAttribute);
    const list = new Uint32Array(Math.max(1, size));
    const who = new THREE.InstancedBufferAttribute(list, 1);
    who.setUsage(THREE.DynamicDrawUsage);
    own.setAttribute('man', who);
    own.instanceCount = 0;
    const mesh = new THREE.Mesh(own, material);
    mesh.frustumCulled = false;
    mesh.castShadow = caster;
    // Things on layer 1 are only there for the sun.
    if (caster) mesh.layers.set(1);
    object.add(mesh);
    return { mesh, geometry: own, who, list, found: 0, each: geometry.index!.count / 3 };
  };
  const crowds = geometries.map((levels, kind) => levels.map((geometry, level) => crowd(geometry, looks[level]!, most[kind]!, false)));
  const casters = geometries.map((levels, kind) => crowd(levels[2]!, shade, most[kind]!, true));
  const all = [...crowds.flat(), ...casters];

  const seen = new THREE.Matrix4();
  let drawn = 0;
  return {
    object,
    state,
    loose,
    triangles: () => drawn,
    show(camera, tumbling, finer = 1) {
      for (const one of all) one.found = 0;
      const e = seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
      const eye = camera.matrixWorld.elements;
      const near = (NEAR * finer) ** 2;
      const far = (FAR * finer) ** 2;
      for (let i = 0, at = 0; i < count; i += 1, at += MAN_STATE) {
        if (state[at + 3] === 0) continue;
        const kind = men.kinds[i]!;
        const caster = casters[kind]!;
        caster.list[caster.found++] = i;
        // The middle of him, on the screen: with a metre of room on all sides.
        const x = state[at]!;
        const y = state[at + 1]! + 0.9;
        const z = state[at + 2]!;
        const w = e[3]! * x + e[7]! * y + e[11]! * z + e[15]!;
        if (w < -1.2) continue;
        const room = w + 1.5 * Math.max(Math.abs(e[0]! + e[4]! + e[8]!), e[5]!, 1.4) + 0.4;
        if (Math.abs(e[0]! * x + e[4]! * y + e[8]! * z + e[12]!) > room || Math.abs(e[1]! * x + e[5]! * y + e[9]! * z + e[13]!) > room) continue;
        const away = (x - eye[12]!) ** 2 + (y - eye[13]!) ** 2 + (z - eye[14]!) ** 2;
        const one = crowds[kind]![away < near ? 0 : away < far ? 1 : 2]!;
        one.list[one.found++] = i;
      }
      drawn = 0;
      for (const one of all) {
        one.mesh.visible = one.found > 0;
        one.geometry.instanceCount = one.found;
        if (one.found) one.who.needsUpdate = true;
        drawn += one.found * one.each;
      }
      states.needsUpdate = true;
      if (tumbling) looses.needsUpdate = true;
    },
  };
}
