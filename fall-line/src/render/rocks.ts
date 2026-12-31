/**
 * The rocks beside a run, with thick caps of snow. There is one shape, and every rock is another side and another size of
 * it. The shape comes in four grades, and a rock that is far away is drawn in the coarsest.
 */
import * as THREE from 'three/webgpu';
import { abs, attribute, cos, float, fract, max, mix, normalize, positionGeometry, positionWorld, sin, smoothstep, texture, varying, vec2, vec3 } from 'three/tsl';
import { ROCK, onTower, type Place } from '../world/place';
import { SNOW, bounce, lightAt, lit, ownShadow, paint, type Formula } from './look';

type Face = [number, number, number];

/** A ball of triangles, each cut into four, `times` over. `grades` has the faces before every cut, and after the last one. */
function ball(times: number): { corners: THREE.Vector3[]; grades: Face[][] } {
  const g = (1 + Math.sqrt(5)) / 2;
  const corners = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map(([x, y, z]) => new THREE.Vector3(x, y, z).normalize());
  let faces: Face[] = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const grades = [faces];
  for (let n = 0; n < times; n += 1) {
    const between = new Map<number, number>();
    const middle = (a: number, b: number): number => {
      const key = Math.min(a, b) * 65536 + Math.max(a, b);
      let found = between.get(key);
      if (found === undefined) {
        found = corners.length;
        corners.push(corners[a]!.clone().add(corners[b]!).normalize());
        between.set(key, found);
      }
      return found;
    };
    faces = faces.flatMap(([a, b, c]) => {
      const [p, q, r] = [middle(a, b), middle(b, c), middle(c, a)];
      return [[a, p, r], [b, q, p], [c, r, q], [p, q, r]] as Face[];
    });
    grades.push(faces);
  }
  return { corners, grades };
}

/** The grades of the shape, and up to how many metres from the eye each one is good enough. */
const FINEST = 4;
const GRADES = [
  { cuts: 4, until: 9 },
  { cuts: 3, until: 32 },
  { cuts: 2, until: 120 },
  { cuts: 1, until: Infinity },
] as const;

/** Numbers from 0 to 1 that are the same in every game. */
export function dice(seed: number): () => number {
  let last = seed;
  return () => {
    last = (Math.imul(last, 1664525) + 1013904223) | 0;
    return ((last >>> 8) & 0xffffff) / 0xffffff;
  };
}

/** A block that was cut by many planes, and the snow that lies on it: one geometry for each of `GRADES`. */
export function rockShape(): THREE.BufferGeometry[] {
  const { corners, grades } = ball(FINEST);
  const faces = grades[FINEST]!;
  const cuts: { way: THREE.Vector3; at: number }[] = [];
  const random = dice(7);
  for (let i = 0; i < 15; i += 1) cuts.push({ way: new THREE.Vector3(random() - 0.5, random() - 0.5, (random() - 0.5) * 0.9).normalize(), at: 0.5 + random() * 0.38 });
  const bare = corners.map((way) => {
    let far = 1.1;
    for (const cut of cuts) {
      const toward = way.dot(cut.way);
      if (toward > 0.02) far = Math.min(far, cut.at / toward);
    }
    return way.clone().multiplyScalar(far);
  });
  const normalsOf = (places: THREE.Vector3[]): THREE.Vector3[] => {
    const sums = places.map(() => new THREE.Vector3());
    const [u, v] = [new THREE.Vector3(), new THREE.Vector3()];
    for (const [a, b, c] of faces) {
      u.subVectors(places[b]!, places[a]!);
      v.subVectors(places[c]!, places[a]!);
      const n = u.cross(v);
      for (const i of [a, b, c]) sums[i]!.add(n);
    }
    return sums.map((sum) => sum.normalize());
  };
  const flat = normalsOf(bare);
  // Snow lies where the rock looks up, thick in the middle and hanging over a little at the edges.
  const snow = bare.map((at, i) => smooth(0.36, 0.72, flat[i]!.z) * smooth(0.02, 0.3, at.z));
  const near = corners.map(() => [] as number[]);
  for (const [a, b, c] of faces) {
    near[a]!.push(b, c);
    near[b]!.push(a, c);
    near[c]!.push(a, b);
  }
  let thick = snow;
  for (let n = 0; n < 3; n += 1) thick = thick.map((value, i) => (value * 2 + near[i]!.reduce((sum, k) => sum + thick[k]!, 0)) / (near[i]!.length + 2));
  let places = bare.map((at, i) => at.clone().add(new THREE.Vector3(at.x * 0.07, at.y * 0.07, 0.3).multiplyScalar(thick[i]!)));
  // The snow is round, the rock is not.
  for (let n = 0; n < 3; n += 1) {
    places = places.map((at, i) => {
      const middle = near[i]!.reduce((sum, k) => sum.add(places[k]!), new THREE.Vector3()).divideScalar(near[i]!.length);
      return at.clone().lerp(middle, 0.75 * smooth(0.15, 0.6, thick[i]!));
    });
  }
  const normals = normalsOf(places);
  return GRADES.map(({ cuts }) => {
    // The corners of a coarser ball are the first ones of the finer ball.
    const list = grades[cuts]!.flat();
    const count = list.reduce((most, i) => Math.max(most, i), 0) + 1;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(places.slice(0, count).flatMap(({ x, y, z }) => [x, y, z]), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(normals.slice(0, count).flatMap(({ x, y, z }, i) => [x * 127, y * 127, z * 127, thick[i]! * 127])), 4, true));
    geometry.setIndex(list);
    return geometry;
  });
}

const smooth = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

export interface Rocks {
  object: THREE.Group;
  /** Chooses the grade of every rock, seen from here. */
  look(x: number, y: number): void;
  dispose(): void;
}

/** What one sees of rock with snow on it. `flat` is the way its side looks, `cap` how much snow lies there, `open` how much of the sky gets there, and `high` how many metres it is over the snow. */
export function stony(snow: THREE.Texture, { at, flat, cap, open, high }: { at: Formula; flat: Formula; cap: Formula; open: Formula; high: Formula }): Formula {
  // The picture lies on the side that looks to the right or left, or on the one that looks up or down the valley.
  const turned = smoothstep(0.35, 0.65, abs(flat.x).div(abs(flat.x).add(abs(flat.y)).add(1e-4)));
  const on = (across: number, up: number): Formula => mix(texture(snow, vec2(at.x.mul(across), at.z.mul(up))), texture(snow, vec2(at.y.mul(across), at.z.mul(up))), turned);
  const wall = on(0.3, 0.34);
  const fine = on(0.9, 0.7);
  const snowy = smoothstep(0.38, 0.48, cap.add(fine.b.sub(0.5).mul(0.16)));
  const normal: Formula = normalize(flat.add(vec3(wall.x.sub(0.5), fine.y.sub(0.5), wall.y.sub(0.5)).mul(snowy.oneMinus().mul(1.5))));
  // It lies in layers, with dark lines between them.
  const layer = abs(fract(at.z.mul(1.15).add(wall.x.mul(0.9)).add(fine.y.mul(0.25))).sub(0.5));
  const stone = mix(vec3(0.075, 0.08, 0.105), vec3(0.235, 0.235, 0.275), wall.b.mul(0.6).add(fine.b.mul(0.5)).sub(0.12).clamp(0, 1)).mul(smoothstep(0, 0.13, layer).mul(0.5).add(0.5)).mul(open.mul(0.5).add(0.6));
  const color = mix(stone, SNOW.mul(0.97), snowy);
  const sky = normal.z.mul(0.5).add(0.5).mul(open);
  return lit({ color, normal, sun: lightAt(at, high).r.mul(ownShadow()), sky }).add(color.mul(bounce).mul(0.1));
}

export function createRockLook(tex: { snow: THREE.Texture }): THREE.Material {
  const rock: Formula = attribute('rock', 'vec4');
  const own: Formula = attribute('own', 'float');
  const turn = own.mul(6.283);
  const [c, s] = [cos(turn), sin(turn)];
  const spin = (v: Formula): Formula => vec3(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)), v.z);
  // Wider or higher, each in its own way.
  const form: Formula = vec3(own.mul(7.7).fract().mul(0.3).add(0.85), float(1), own.mul(5.3).fract().mul(0.4).add(0.72));
  const shape: Formula = attribute('normal', 'vec4');
  // The light on it goes by over the snow beside it: that is where the picture of the light is asked.
  const up: Formula = varying(positionGeometry.z.mul(rock.w));
  const light = stony(tex.snow, {
    at: positionWorld,
    flat: normalize(varying(spin(shape.xyz.div(form)))),
    cap: varying(shape.w),
    open: smoothstep(-0.25, 0.5, varying(positionGeometry.z)).mul(0.5).add(0.5),
    high: max(up.add(rock.w.mul(0.6)), 1),
  });
  const material = paint(light);
  material.positionNode = rock.xyz.add(spin(positionGeometry.mul(form)).mul(rock.w));
  return material;
}

/** The grades are chosen anew when the eye has moved this many metres. */
const STRIDE = 6;

export function createRocks(place: Place, shapes: readonly THREE.BufferGeometry[], look: THREE.Material): Rocks {
  const { rocks } = place;
  const lying = Array.from({ length: place.rockCount }, (_, i) => i).filter((i) => !onTower(place, i));
  const object = new THREE.Group();
  const grades = shapes.map((shape) => {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', shape.getAttribute('position'));
    geometry.setAttribute('normal', shape.getAttribute('normal'));
    geometry.setIndex(shape.getIndex());
    const spot = new THREE.InstancedBufferAttribute(new Float32Array(lying.length * 4), 4);
    const own = new THREE.InstancedBufferAttribute(new Float32Array(lying.length), 1);
    geometry.setAttribute('rock', spot);
    geometry.setAttribute('own', own);
    const mesh = new THREE.Mesh(geometry, look);
    mesh.frustumCulled = false;
    object.add(mesh);
    return { geometry, spot, own, mesh };
  });
  let [atX, atY] = [Infinity, Infinity];
  const chosen: Rocks = {
    object,
    look(x, y) {
      if (Math.hypot(x - atX, y - atY) < STRIDE) return;
      [atX, atY] = [x, y];
      for (const { geometry } of grades) geometry.instanceCount = 0;
      for (const i of lying) {
        const at = i * ROCK;
        const far = Math.hypot(rocks[at]! - x, rocks[at + 1]! - y) - rocks[at + 3]!;
        const { geometry, spot, own } = grades[GRADES.findIndex(({ until }) => far < until)]!;
        const k = geometry.instanceCount;
        for (let c = 0; c < 4; c += 1) spot.array[k * 4 + c] = rocks[at + c]!;
        own.array[k] = rocks[at + 4]!;
        geometry.instanceCount = k + 1;
      }
      for (const { geometry, spot, own, mesh } of grades) {
        mesh.visible = geometry.instanceCount > 0;
        spot.needsUpdate = true;
        own.needsUpdate = true;
      }
    },
    dispose() {
      for (const { geometry } of grades) geometry.dispose();
    },
  };
  chosen.look(0, 0);
  return chosen;
}
