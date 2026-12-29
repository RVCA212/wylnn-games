/**
 * The trees: pines, and cypresses that the wind off the sea has bent. Each kind is one shape, drawn once for
 * every tree with its own place, size and turn.
 */
import * as THREE from 'three/webgpu';
import { attribute, cos, float, mix, normalize, positionWorld, sin, texture, varying, vec2, vec3 } from 'three/tsl';
import type { Land, Tree } from '../course/land';
import { air, clock, lit, paint, tone, type Formula } from './look';
import type { Textures } from './textures';

interface Shape {
  position: number[];
  normal: number[];
  /** For each corner: 1 for bark and 0 for leaves, and how much light gets to it inside the tree. */
  kind: number[];
  index: number[];
}

const newShape = (): Shape => ({ position: [], normal: [], kind: [], index: [] });

function corner(shape: Shape, p: readonly number[], n: readonly number[], bark: number, open: number): number {
  const size = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
  shape.position.push(p[0]!, p[1]!, p[2]!);
  shape.normal.push(n[0]! / size, n[1]! / size, n[2]! / size);
  shape.kind.push(bark, open);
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

/** A pine one unit high and one unit wide from the trunk: skirts of branches, each smaller than the one below. */
function pineShape(): Shape {
  const shape = newShape();
  const roll = dice(5);
  tube(shape, [[0, 0, 0, 0.075], [0, 0.3, 0, 0.055], [0, 0.72, 0, 0.03]], 6);
  const tiers = 6;
  const points = 11;
  for (let t = 0; t < tiers; t += 1) {
    const share = t / (tiers - 1);
    const low = 0.2 + share * 0.56;
    const top = low + 0.3 - share * 0.07;
    const wide = 1 - share * 0.8;
    const turn = roll() * 6;
    const tip = corner(shape, [0, Math.min(top, 1), 0], [0, 1, 0], 0, 0.95);
    const under = corner(shape, [0, low + 0.06, 0], [0, -1, 0], 0, 0.3);
    const ring: number[] = [];
    const below: number[] = [];
    for (let k = 0; k < points; k += 1) {
      const angle = turn + (k / points) * Math.PI * 2;
      // Every other point is a branch that reaches out and hangs down a little.
      const out = wide * (k % 2 === 0 ? 0.86 + roll() * 0.14 : 0.56 + roll() * 0.12);
      const drop = k % 2 === 0 ? -0.035 - roll() * 0.02 : 0.012;
      const p = [Math.cos(angle) * out, low + drop, Math.sin(angle) * out];
      ring.push(corner(shape, p, [Math.cos(angle), 0.75, Math.sin(angle)], 0, 0.62 + 0.38 * (out / wide)));
      below.push(corner(shape, p, [Math.cos(angle) * 0.5, -0.85, Math.sin(angle) * 0.5], 0, 0.42));
    }
    for (let k = 0; k < points; k += 1) {
      const next = (k + 1) % points;
      shape.index.push(tip, ring[next]!, ring[k]!, under, below[k]!, below[next]!);
    }
  }
  return shape;
}

/** A round lump of leaves: a ball with dents, pressed flat. */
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

/** A cypress one unit high: a trunk that leans with the wind, toward +x, and a flat crown that streams the same way. */
function cypressShape(): Shape {
  const shape = newShape();
  tube(shape, [[-0.12, 0, 0, 0.085], [-0.02, 0.28, 0, 0.06], [0.14, 0.52, 0, 0.045], [0.3, 0.7, 0, 0.03]], 6);
  tube(shape, [[0.03, 0.4, 0, 0.03], [-0.22, 0.62, 0.12, 0.016]], 4);
  tube(shape, [[0.1, 0.48, 0, 0.028], [0.2, 0.66, -0.3, 0.014]], 4);
  lump(shape, 0.3, 0.8, 0, 0.72, 0.2, 0.62, 3, 0.78);
  lump(shape, -0.28, 0.7, 0.16, 0.46, 0.15, 0.42, 4, 0.68);
  lump(shape, 0.16, 0.73, -0.42, 0.44, 0.14, 0.4, 6, 0.7);
  lump(shape, 0.7, 0.72, 0.2, 0.4, 0.13, 0.36, 8, 0.7);
  lump(shape, 0.12, 0.9, 0.1, 0.4, 0.11, 0.36, 9, 0.88);
  return shape;
}

function forest(shape: Shape, trees: readonly Tree[], tex: Textures, pine: boolean): THREE.Mesh {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(shape.position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(shape.normal, 3));
  geometry.setAttribute('kind', new THREE.Float32BufferAttribute(shape.kind, 2));
  geometry.setIndex(shape.index);
  /** Where a tree stands and how it is turned. Then how high and how wide it is, and a number of its own. */
  const places = new Float32Array(Math.max(1, trees.length) * 4);
  const sizes = new Float32Array(Math.max(1, trees.length) * 4);
  trees.forEach((tree, i) => {
    const own = Math.abs(Math.sin(tree.x * 12.9898 + tree.z * 78.233) * 43758.5453) % 1;
    // The wind comes off the sea in the south-west: the cypresses lean to the north-east.
    places.set([tree.x, tree.y - 0.15, tree.z, pine ? own * 6.283 : -0.75 + (own - 0.5) * 0.7], i * 4);
    sizes.set([tree.height, tree.radius, own, 0], i * 4);
  });
  geometry.setAttribute('place', new THREE.InstancedBufferAttribute(places, 4));
  geometry.setAttribute('size', new THREE.InstancedBufferAttribute(sizes, 4));
  geometry.instanceCount = Math.max(1, trees.length);

  const place: Formula = attribute('place', 'vec4');
  const size: Formula = attribute('size', 'vec4');
  const local: Formula = attribute('position', 'vec3');
  const facing: Formula = attribute('normal', 'vec3');
  const kind: Formula = varying(attribute('kind', 'vec2'));
  const own: Formula = varying(size.z);
  const c = cos(place.w);
  const s = sin(place.w);
  const turn = (v: Formula): Formula => vec3(v.x.mul(c).sub(v.z.mul(s)), v.y, v.x.mul(s).add(v.z.mul(c)));
  // The top sways in the wind.
  const sway = sin(clock.mul(1.3).add(place.x.mul(0.37)).add(place.z.mul(0.21))).mul(local.y.mul(local.y)).mul(air.wind.z.mul(0.006).add(0.004)).mul(size.x);
  const stood = turn(local.mul(vec3(size.y, size.x, size.y)));
  const normal: Formula = normalize(varying(turn(facing.div(vec3(size.y, size.x, size.y)))));

  const leaf = pine ? mix(vec3(...tone('#274a26')), vec3(...tone('#3f6a2e')), own) : mix(vec3(...tone('#2c4d2b')), vec3(...tone('#4b6f34')), own);
  const bark = vec3(...tone(pine ? '#5a4634' : '#6b5a48'));
  // Leaves are not one colour: lighter tips, darker hollows.
  const mottle: Formula = texture(tex.detail, vec2(positionWorld.x.add(positionWorld.y), positionWorld.z.sub(positionWorld.y.mul(0.5))).mul(0.21)).g;
  const color = mix(leaf.mul(mottle.mul(0.9).add(0.55)), bark, kind.x);
  const light = lit({ color, normal, sun: mix(float(0.35), float(1), kind.y), sky: kind.y, through: vec3(0.1, 0.16, 0.04).mul(float(1).sub(kind.x)) });
  const material = paint(light, { double: true });
  material.positionNode = place.xyz.add(stood).add(vec3(air.wind.x, 0, air.wind.y).mul(sway));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = trees.length > 0;
  return mesh;
}

export function createTrees(land: Land, tex: Textures): THREE.Mesh[] {
  return [forest(pineShape(), land.trees.filter((tree) => tree.kind < 0.5), tex, true), forest(cypressShape(), land.trees.filter((tree) => tree.kind >= 0.5), tex, false)];
}
