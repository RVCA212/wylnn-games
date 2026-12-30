/** The people behind the nets at the finish. They wait with their arms down, and throw them up when someone comes. */
import * as THREE from 'three/webgpu';
import { abs, attribute, clamp, cos, float, max, mix, normalize, positionGeometry, sin, smoothstep, step, uniform, varying, vec3 } from 'three/tsl';
import { fromHex } from '../ui/theme';
import type { Vec3 } from '../math/vec';
import { heightAt, type Ground } from '../world/ground';
import { ROUND, RUN_OUT } from '../world/runs';
import { bounce, clock, lightAt, lit, openSky, paint, type Formula } from './look';

export interface Person {
  at: Vec3;
  /** Where they look, in radians to the right of down the valley. */
  turn: number;
  size: number;
  coat: string;
  hat: string;
  luck: number;
}

export interface Crowd {
  mesh: THREE.Mesh;
  /** How loud it is there, 0 to 1. */
  cheer(loud: number): void;
  dispose(): void;
}

const COATS = ['#e2202f', '#2f6fe0', '#ffc23d', '#20264a', '#1fa67a', '#f07a2a', '#e9edf6', '#8a4fd0', '#39c0e8', '#c8466f'];
const HATS = ['#ffffff', '#e2202f', '#1a1f3d', '#ffc23d', '#39c0e8'];

function hash(k: number, n: number): number {
  let h = Math.imul(k + 11, 0x27d4eb2d) ^ Math.imul(n + 3, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** Who stands where. It is the same every time. */
export function crowdOf(ground: Ground): Person[] {
  const { course } = ground;
  const { long } = course.plan;
  const people: Person[] = [];
  const stand = (x: number, y: number, turn: number): void => {
    const k = people.length;
    people.push({ at: { x, y, z: heightAt(ground, x, y) }, turn: turn + (hash(k, 1) - 0.5) * 0.7, size: 0.9 + 0.2 * hash(k, 2), coat: COATS[Math.floor(hash(k, 3) * COATS.length)]!, hat: HATS[Math.floor(hash(k, 4) * HATS.length)]!, luck: hash(k, 5) });
  };
  for (const { hand, from, to, off } of course.nets) {
    let k = hand > 0 ? 500 : 0;
    for (let at = from + 8; at < to - 1; at += 0.92) {
      for (const row of [0, 1]) {
        k += 1;
        // Most of them want to see the finish line.
        if (hash(k, 9) > 0.78 - Math.abs(at - long - 6) * 0.012) continue;
        stand(course.way(at) + hand * (course.wide(at) + off + 0.9 + row * 1.05 + hash(k, 7) * 0.4), at + (hash(k, 8) - 0.5) * 0.4, (-hand * Math.PI) / 2 - hand * 0.35);
      }
    }
  }
  const end = long + RUN_OUT;
  const reach = course.wide(end) + 1.4;
  for (let side = -reach + 1; side <= reach - 1; side += 0.86) {
    for (const row of [0, 1, 2]) {
      if (hash(Math.round(side * 20) + row, 6) > 0.72 - row * 0.12) continue;
      stand(course.way(end) + side, end - ROUND * (side / reach) ** 2 + 1.1 + row * 1.1, Math.PI);
    }
  }
  return people;
}

/** One person, looking along y, with the arms down. `part`: 0 coat, 1 trousers, 2 skin, 3 hat; and for the arms the side they are on. */
function personShape(): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const part: number[] = [];
  const index: number[] = [];
  /** Rings round a line: each with its place, and how far it reaches to the side and to the front. */
  const tube = (rings: readonly (readonly [number, number, number, number, number])[], sides: number, kind: number, arm = 0): void => {
    const first = position.length / 3;
    rings.forEach(([x, y, z, rx, ry], i) => {
      const [below, above] = [rings[Math.max(0, i - 1)]!, rings[Math.min(rings.length - 1, i + 1)]!];
      const slope = (below[3] - above[3]) / Math.max(0.01, Math.abs(above[2] - below[2]));
      for (let k = 0; k <= sides; k += 1) {
        const angle = (k / sides) * Math.PI * 2;
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        position.push(x + c * rx, y + s * ry, z);
        const long = Math.hypot(1, slope);
        normal.push((c / long) * 127, (s / long) * 127, ((slope * Math.sign(above[2] - below[2] || 1)) / long) * 127, 0);
        part.push(kind, arm, 0, 0);
      }
    });
    for (let i = 0; i + 1 < rings.length; i += 1) {
      for (let k = 0; k < sides; k += 1) {
        const a = first + i * (sides + 1) + k;
        index.push(a, a + 1, a + sides + 1, a + 1, a + sides + 2, a + sides + 1);
      }
    }
  };
  const ball = (z: number, r: number, from: number, to: number, kind: number, steps: number, sides: number): void => {
    const rings = Array.from({ length: steps + 1 }, (_, i) => {
      const angle = from + ((to - from) * i) / steps;
      return [0, 0, z + Math.sin(angle) * r, Math.cos(angle) * r, Math.cos(angle) * r * 1.06] as const;
    });
    tube(rings, sides, kind);
  };
  for (const hand of [-1, 1]) {
    tube([[hand * 0.11, 0, 0, 0.075, 0.1], [hand * 0.09, 0, 0.86, 0.1, 0.11]], 5, 1);
    tube([[hand * 0.27, 0.03, 0.86, 0.045, 0.05], [hand * 0.25, 0.01, 1.12, 0.055, 0.06], [hand * 0.2, 0, 1.4, 0.07, 0.075]], 5, 0, hand);
  }
  tube([[0, 0, 0.76, 0.19, 0.145], [0, 0, 1.0, 0.185, 0.14], [0, 0, 1.36, 0.205, 0.135], [0, 0, 1.47, 0.09, 0.08]], 8, 0);
  ball(1.575, 0.115, -1.4, 0.3, 2, 2, 6);
  ball(1.6, 0.13, -0.05, 1.57, 3, 2, 7);
  ball(1.755, 0.045, -1.5, 1.57, 3, 2, 4);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(normal), 4, true));
  geometry.setAttribute('part', new THREE.Float32BufferAttribute(part, 4));
  geometry.setIndex(index);
  return geometry;
}

export interface CrowdLook {
  material: THREE.Material;
  loud: { value: number };
}

export function createCrowdLook(): CrowdLook {
  const loud = uniform(0);
  const place: Formula = attribute('place', 'vec4');
  const coat: Formula = attribute('coat', 'vec4');
  const hat: Formula = attribute('hat', 'vec4');
  const part: Formula = attribute('part', 'vec4');
  const facing: Formula = (attribute('normal', 'vec4') as Formula).xyz;
  const [luck, size] = [coat.w, hat.w.mul(0.5).add(0.75)];
  // Not all of them begin at once.
  const up = smoothstep(luck.mul(0.7), luck.mul(0.7).add(0.3), loud);
  const beat = clock.mul(luck.mul(2.2).add(7.4)).add(luck.mul(40));
  const angle = up.mul(2.5).add(sin(beat).mul(0.3).mul(up)).add(sin(clock.mul(1.3).add(luck.mul(30))).mul(0.05));
  const hand = part.y;
  /** The arms turn about the shoulders. */
  const swung = (v: Formula, about: Formula): Formula => {
    const from = v.sub(about);
    const [c, s] = [cos(angle.mul(hand)), sin(angle.mul(hand))];
    return vec3(from.x.mul(c).sub(from.z.mul(s)), from.y, from.x.mul(s).add(from.z.mul(c))).add(about);
  };
  const shoulder = vec3(hand.mul(0.2), 0, 1.38);
  const isArm = step(0.5, abs(hand));
  const own: Formula = mix(positionGeometry as Formula, swung(positionGeometry, shoulder), isArm);
  const looks: Formula = mix(facing, swung(facing, vec3(0, 0, 0)), isArm);
  const hop: Formula = max(sin(beat), 0).mul(up).mul(0.17);
  const [c, s] = [cos(place.w), sin(place.w)];
  const turned = (v: Formula): Formula => vec3(v.x.mul(c).add(v.y.mul(s)), v.y.mul(c).sub(v.x.mul(s)), v.z);
  const at = turned(own.mul(size)).add(vec3(0, 0, hop)).add(place.xyz);
  const normal: Formula = normalize(varying(turned(looks)));
  const kind: Formula = varying(part.x);
  const is = (k: number): Formula => step(abs(kind.sub(k)), 0.5);
  const [cloth, wool]: Formula[] = [varying(coat.xyz), varying(hat.xyz)];
  const color = cloth.mul(is(0)).add(vec3(0.02, 0.024, 0.045).mul(is(1))).add(vec3(0.62, 0.36, 0.25).mul(is(2))).add(wool.mul(is(3)));
  // Asked once for each corner: the shade of a hut or a tree on them is soft anyway.
  const sunny: Formula = varying(lightAt(place, own.z).level(float(0)).r);
  // Those in the second row stand in the shade of the first.
  const low = varying(clamp(own.z.mul(0.45).add(0.35), 0, 1));
  const light = lit({ color, normal, sun: sunny, sky: openSky(normal).mul(low) }).add(color.mul(bounce).mul(0.1));
  const material = paint(light, { double: true });
  material.positionNode = at;
  return { material, loud: loud as unknown as { value: number } };
}

export function createCrowd(people: readonly Person[], look: CrowdLook): Crowd {
  const shape = personShape();
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = shape.index;
  for (const name of ['position', 'normal', 'part']) geometry.setAttribute(name, shape.getAttribute(name));
  const place = new Float32Array(people.length * 4);
  const coat = new Uint8Array(people.length * 4);
  const hat = new Uint8Array(people.length * 4);
  const bytes = (hex: string): number[] => fromHex(hex).map((value) => Math.round((value / 255) ** 2.2 * 235));
  const middle = new THREE.Vector3();
  people.forEach(({ at, turn, size, coat: cloth, hat: wool, luck }, i) => {
    place.set([at.x, at.y, at.z, turn], i * 4);
    coat.set([...bytes(cloth), Math.round(luck * 255)], i * 4);
    hat.set([...bytes(wool), Math.round((size - 0.75) * 2 * 255)], i * 4);
    middle.add(new THREE.Vector3(at.x, at.y, at.z).divideScalar(people.length));
  });
  geometry.setAttribute('place', new THREE.InstancedBufferAttribute(place, 4));
  geometry.setAttribute('coat', new THREE.InstancedBufferAttribute(coat, 4, true));
  geometry.setAttribute('hat', new THREE.InstancedBufferAttribute(hat, 4, true));
  geometry.instanceCount = people.length;
  geometry.boundingSphere = new THREE.Sphere(middle, 75);
  const mesh = new THREE.Mesh(geometry, look.material);
  return {
    mesh,
    cheer(loud) {
      look.loud.value = loud;
    },
    dispose() {
      geometry.dispose();
      shape.dispose();
    },
  };
}
