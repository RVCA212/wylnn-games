/**
 * The trees: pines, and cypresses that the wind off the sea has bent. A tree is a trunk, a dark heart, and many
 * small cards round it with a picture of a bough or a clump of leaves, see `tools/boughs.ts`.
 *
 * Each kind has two shapes, a full one for near trees and one with fewer cards for those that are small on the
 * screen. Only the trees in the picture are drawn.
 */
import * as THREE from 'three/webgpu';
import { attribute, cos, float, max, mix, normalize, sin, smoothstep, texture, uv, varying, vec3 } from 'three/tsl';
import type { Land, Tree } from '../course/land';
import { air, clock, lit, paint, tone, type Formula } from './look';
import type { Textures } from './textures';

interface Shape {
  position: number[];
  normal: number[];
  /** For each corner: 1 for bark and 0 for leaves, how much light gets to it inside the tree, and 1 where it has no holes. */
  kind: number[];
  /** Its place in the picture of the leaves. */
  uv: number[];
  index: number[];
}

const newShape = (): Shape => ({ position: [], normal: [], kind: [], uv: [], index: [] });

function corner(shape: Shape, p: readonly number[], n: readonly number[], bark: number, open: number, uv?: readonly [number, number]): number {
  const size = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
  shape.position.push(p[0]!, p[1]!, p[2]!);
  shape.normal.push(n[0]! / size, n[1]! / size, n[2]! / size);
  shape.kind.push(bark, open, uv ? 0 : 1);
  shape.uv.push(...(uv ?? [0.25, 0.5]));
  return shape.position.length / 3 - 1;
}

/** A trunk or a branch: a tube through some points, with a radius at each. */
function tube(shape: Shape, points: ReadonlyArray<readonly [number, number, number, number]>, sides: number): void {
  const first = shape.position.length / 3;
  points.forEach(([x, y, z, radius]) => {
    for (let k = 0; k <= sides; k += 1) {
      const angle = (k / sides) * Math.PI * 2;
      corner(shape, [x + Math.cos(angle) * radius, y, z + Math.sin(angle) * radius], [Math.cos(angle), 0.15, Math.sin(angle)], 1, 0.75);
    }
  });
  for (let i = 0; i + 1 < points.length; i += 1) {
    for (let k = 0; k < sides; k += 1) {
      const a = first + i * (sides + 1) + k;
      const b = a + sides + 1;
      shape.index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
}

function dice(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The shapes are one unit high, and one unit wide from the trunk. For its cards a tree of this usual breadth is meant. */
const PINE_BREADTH = 0.235;
const CYPRESS_BREADTH = 0.48;

/** How far the boughs of a pine reach at a height. */
const PINE_FOOT = 0.21;
const reachAt = (y: number): number => {
  const share = (y - PINE_FOOT) / (1 - PINE_FOOT);
  return Math.max(0.03, (1 - share) ** 0.88 * Math.min(1, 0.78 + share * 2.4));
};

/** A bough: a card from the trunk outward that hangs down, and is folded along its middle like a roof. `lean` lowers one side of it. */
function bough(shape: Shape, y: number, angle: number, long: number, lift: number, hang: number, lean: number, pieces: number): void {
  const [cx, cz] = [Math.cos(angle), Math.sin(angle)];
  const first = shape.position.length / 3;
  for (let i = 0; i <= pieces; i += 1) {
    const t = i / pieces;
    const out = 0.02 + long * t;
    const high = y + PINE_BREADTH * long * (lift * t - hang * t * t);
    for (const side of [-1, 0, 1]) {
      const wide = side * long * 0.47;
      const p = [cx * out - cz * wide, high - (Math.abs(side) * 0.3 + side * lean) * long * PINE_BREADTH, cz * out + cx * wide];
      // The light falls on the tree as on one soft thing, not on every card for itself.
      corner(shape, p, [cx * 0.8 - cz * side * 0.35, 0.62, cz * 0.8 + cx * side * 0.35], 0, 0.34 + 0.66 * t ** 0.8, [t * 0.5, 0.5 + side * 0.48]);
    }
  }
  for (let i = 0; i < pieces; i += 1) {
    for (const k of [0, 1]) {
      const a = first + i * 3 + k;
      shape.index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
    }
  }
}

function pineShape(near: boolean): Shape {
  const shape = newShape();
  const roll = dice(5);
  tube(shape, [[0, 0, 0, 0.075], [0, 0.3, 0, 0.055], [0, 0.96, 0, 0.012]], near ? 6 : 4);
  // The dark heart, where one does not see through.
  const sides = near ? 7 : 5;
  const tip = corner(shape, [0, 0.9, 0], [0, 1, 0], 0, 0.45);
  const ring = Array.from({ length: sides }, (_, k) => {
    const angle = (k / sides) * Math.PI * 2;
    return corner(shape, [Math.cos(angle) * 0.3, PINE_FOOT + 0.02, Math.sin(angle) * 0.3], [Math.cos(angle), 0.4, Math.sin(angle)], 0, 0.3);
  });
  for (let k = 0; k < sides; k += 1) shape.index.push(tip, ring[(k + 1) % sides]!, ring[k]!);
  for (let y = PINE_FOOT; y < 0.95; ) {
    const share = (y - PINE_FOOT) / (1 - PINE_FOOT);
    const around = near ? Math.round(7.4 - share * 2.6) : 5;
    const start = roll() * 6;
    for (let k = 0; k < around; k += 1) {
      const angle = start + ((k + (roll() - 0.5) * 0.6) / around) * Math.PI * 2;
      // Upward near the top, hanging farther down.
      bough(shape, y + (roll() - 0.5) * 0.025, angle, reachAt(y) * (0.8 + roll() * 0.28), 0.95 * share - 0.1 - roll() * 0.25, 0.4 + roll() * 0.4, (roll() - 0.5) * 0.7, near ? 2 : 1);
    }
    y += (0.02 + 0.028 * (1 - share)) * (near ? 1 : 1.7);
  }
  // The top shoot.
  for (const angle of near ? [0, 1.1, 2.1] : [0, 1.6]) bough(shape, 0.915, angle, 0.08, 4.4, 0, 0, 1);
  return shape;
}

/** The dark heart of a clump of leaves: a ball with dents, pressed flat. */
function lump(shape: Shape, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, seed: number, middleY: number): void {
  const roll = dice(seed);
  const ball = new THREE.IcosahedronGeometry(1, 1);
  const from = ball.getAttribute('position');
  const first = shape.position.length / 3;
  const seen = new Map<string, number>();
  const ids: number[] = [];
  for (let i = 0; i < from.count; i += 1) {
    const [x, y, z] = [from.getX(i), from.getY(i), from.getZ(i)];
    const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
    let id = seen.get(key);
    if (id === undefined) {
      const bulge = 0.82 + roll() * 0.3;
      // Flatter below than above.
      const squash = y < 0 ? 0.55 : 1;
      const p = [cx + x * rx * bulge, cy + y * ry * bulge * squash, cz + z * rz * bulge];
      const open = 0.5 + 0.5 * Math.max(0, Math.min(1, (p[1]! - middleY) / ry + 0.45));
      id = corner(shape, p, [x / rx, (y / ry) * 1.2 + 0.25, z / rz], 0, y < -0.3 ? 0.4 : open);
      seen.set(key, id);
    }
    ids.push(id);
  }
  for (let i = 0; i < ids.length; i += 3) shape.index.push(ids[i]!, ids[i + 1]!, ids[i + 2]!);
  void first;
}

/** A clump of leaves: its heart, and cards all over it that stand out a little. */
function clump(shape: Shape, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, seed: number, middleY: number, cards: number): void {
  lump(shape, cx, cy, cz, rx * 0.8, ry * 0.72, rz * 0.8, seed, middleY);
  const roll = dice(seed + 50);
  for (let k = 0; k < cards; k += 1) {
    // Evenly over the ball, but not on its underside.
    const up = 1 - ((k + 0.5) / cards) * 1.35;
    const flat = Math.sqrt(1 - up * up);
    const angle = k * 2.39996 + roll() * 0.5;
    const out = new THREE.Vector3(Math.cos(angle) * flat, up, Math.sin(angle) * flat);
    const facing = new THREE.Vector3(out.x + (roll() - 0.5) * 1.1, out.y * 0.7 + 0.35, out.z + (roll() - 0.5) * 1.1).normalize();
    const a = new THREE.Vector3(roll() - 0.5, roll() - 0.5, roll() - 0.5).cross(facing).normalize();
    const b = new THREE.Vector3().crossVectors(facing, a);
    const size = 0.115 + roll() * 0.05;
    const squash = up < 0 ? 0.55 : 1;
    const middle = [cx + out.x * rx * 0.86, cy + out.y * ry * 0.86 * squash, cz + out.z * rz * 0.86];
    const open = Math.min(1, 0.55 + 0.5 * Math.max(0, up) + 0.6 * Math.max(0, middle[1]! - middleY));
    const ids = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => {
      const off = [a.x * i + b.x * j, a.y * i + b.y * j, a.z * i + b.z * j].map((v) => v * size);
      const p = [middle[0]! + off[0]! / CYPRESS_BREADTH, middle[1]! + off[1]!, middle[2]! + off[2]! / CYPRESS_BREADTH];
      return corner(shape, p, [out.x * 0.9 + off[0]! * 2, out.y * 0.9 + 0.45, out.z * 0.9 + off[2]! * 2], 0, open, [0.75 + i * 0.235, 0.5 + j * 0.47]);
    });
    shape.index.push(ids[0]!, ids[1]!, ids[2]!, ids[0]!, ids[2]!, ids[3]!);
  }
}

/** A cypress: a trunk that leans with the wind, toward +x, and a flat crown that streams the same way. */
function cypressShape(near: boolean): Shape {
  const shape = newShape();
  const share = near ? 1 : 0.4;
  tube(shape, [[-0.12, 0, 0, 0.085], [-0.02, 0.28, 0, 0.06], [0.14, 0.52, 0, 0.045], [0.3, 0.7, 0, 0.03]], 6);
  tube(shape, [[0.03, 0.4, 0, 0.03], [-0.22, 0.62, 0.12, 0.016]], 4);
  tube(shape, [[0.1, 0.48, 0, 0.028], [0.2, 0.66, -0.3, 0.014]], 4);
  clump(shape, 0.3, 0.8, 0, 0.72, 0.2, 0.62, 3, 0.78, 58 * share);
  clump(shape, -0.28, 0.7, 0.16, 0.46, 0.15, 0.42, 4, 0.68, 32 * share);
  clump(shape, 0.16, 0.73, -0.42, 0.44, 0.14, 0.4, 6, 0.7, 30 * share);
  clump(shape, 0.7, 0.72, 0.2, 0.4, 0.13, 0.36, 8, 0.7, 28 * share);
  clump(shape, 0.12, 0.9, 0.1, 0.4, 0.11, 0.36, 9, 0.88, 24 * share);
  return shape;
}

/** Trees smaller than this share of the picture's height get the simple shape. */
const SMALL = 0.11;

export interface Trees {
  meshes: THREE.Mesh[];
  /** Picks the trees that are in the picture. `detail` is how far the full shapes reach: 1 is the usual. */
  look(eye: THREE.PerspectiveCamera, detail: number): void;
}

function treeMaterial(tex: Textures, pine: boolean): THREE.Material {
  const place: Formula = attribute('place', 'vec4');
  const size: Formula = attribute('size', 'vec3');
  const local: Formula = attribute('position', 'vec3');
  const facing: Formula = attribute('normal', 'vec3');
  const kind: Formula = varying(attribute('kind', 'vec3'));
  const own: Formula = varying(size.z);
  const c = cos(place.w);
  const s = sin(place.w);
  const turn = (v: Formula): Formula => vec3(v.x.mul(c).sub(v.z.mul(s)), v.y, v.x.mul(s).add(v.z.mul(c)));
  // The top sways in the wind.
  const sway = sin(clock.mul(1.3).add(place.x.mul(0.37)).add(place.z.mul(0.21))).mul(local.y.mul(local.y)).mul(air.wind.z.mul(0.006).add(0.004)).mul(size.x);
  const stood = turn(local.mul(vec3(size.y, size.x, size.y)));
  const normal: Formula = normalize(varying(turn(facing)));

  const picture: Formula = texture(tex.boughs, uv());
  const leaf = pine ? mix(vec3(...tone('#33482d')), vec3(...tone('#4a6038')), own) : mix(vec3(...tone('#37502f')), vec3(...tone('#536a3a')), own);
  // The tips are young: lighter and yellower.
  const young = leaf.mul(vec3(1.75, 1.6, 1.1));
  const leaves = mix(leaf.mul(picture.r.mul(1.9).add(0.12)), young, picture.g.mul(0.6));
  const bark = vec3(...tone(pine ? '#5a4634' : '#6b5a48'));
  // The heart and the bark have no picture.
  const color = mix(mix(leaves, leaf.mul(0.7), kind.z), bark, kind.x);
  const light = lit({ color, normal, sun: mix(float(0.2), float(1), kind.y), sky: kind.y, through: vec3(0.16, 0.24, 0.06).mul(float(1).sub(kind.z)) });
  const material = paint(light, { alpha: max(smoothstep(0.3, 0.6, picture.b), kind.z), cutout: true, double: true });
  material.positionNode = place.xyz.add(stood).add(vec3(air.wind.x, 0, air.wind.y).mul(sway));
  return material;
}

function forest(trees: readonly Tree[], tex: Textures, pine: boolean): Trees {
  const material = treeMaterial(tex, pine);
  const makeShape = pine ? pineShape : cypressShape;
  const stands = [true, false].map((near) => {
    const shape = makeShape(near);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(shape.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(shape.normal, 3));
    geometry.setAttribute('kind', new THREE.Float32BufferAttribute(shape.kind, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(shape.uv, 2));
    geometry.setIndex(shape.index);
    /** Where a tree stands and how it is turned. Then how high and how wide it is, and a number of its own. */
    const place = new THREE.InstancedBufferAttribute(new Float32Array(trees.length * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const size = new THREE.InstancedBufferAttribute(new Float32Array(trees.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('place', place);
    geometry.setAttribute('size', size);
    geometry.instanceCount = 1;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    return { mesh, geometry, place, size };
  });
  const owns = trees.map((tree) => Math.abs(Math.sin(tree.x * 12.9898 + tree.z * 78.233) * 43758.5453) % 1);
  const frustum = new THREE.Frustum();
  const matrix = new THREE.Matrix4();
  const ball = new THREE.Sphere();
  return {
    meshes: stands.map(({ mesh }) => mesh),
    look(eye, detail) {
      matrix.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
      frustum.setFromProjectionMatrix(matrix, eye.coordinateSystem);
      const counts = [0, 0];
      const view = 2 * Math.tan((eye.fov * Math.PI) / 360);
      trees.forEach((tree, i) => {
        ball.center.set(tree.x, tree.y + tree.height / 2, tree.z);
        ball.radius = Math.hypot(tree.height / 2, tree.radius) + 1;
        if (!frustum.intersectsSphere(ball)) return;
        const share = tree.height / (ball.center.distanceTo(eye.position) * view);
        const which = share * detail > SMALL ? 0 : 1;
        const { place, size } = stands[which]!;
        const own = owns[i]!;
        // The wind comes off the sea in the south-west: the cypresses lean to the north-east.
        place.setXYZW(counts[which]!, tree.x, tree.y - 0.15, tree.z, pine ? own * 6.283 : -0.75 + (own - 0.5) * 0.7);
        size.setXYZ(counts[which]!, tree.height, tree.radius, own);
        counts[which]! += 1;
      });
      stands.forEach(({ mesh, geometry, place, size }, which) => {
        mesh.visible = counts[which]! > 0;
        if (!mesh.visible) return;
        geometry.instanceCount = counts[which]!;
        place.needsUpdate = true;
        size.needsUpdate = true;
      });
    },
  };
}

export function createTrees(land: Land, tex: Textures): Trees {
  const both = [forest(land.trees.filter((tree) => tree.kind < 0.5), tex, true), forest(land.trees.filter((tree) => tree.kind >= 0.5), tex, false)];
  return {
    meshes: both.flatMap(({ meshes }) => meshes),
    look(eye, detail) {
      for (const part of both) part.look(eye, detail);
    },
  };
}
