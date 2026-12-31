/**
 * The walls of the cliffs: blocks of all sizes, row over row, that stand out of the land where it is too steep for snow,
 * and a pillow of snow on each of them. The towers beside a cliff are piles of the same blocks. They are few and large, so
 * they are built once.
 */
import * as THREE from 'three/webgpu';
import { abs, attribute, max, positionWorld, smoothstep, step, varying } from 'three/tsl';
import { UP, add, addScaled, cross, dot, lerp, normalize, scale, sub, vec, type Vec3 } from '../math/vec';
import { groundAt, heightAt, type Ground } from '../world/ground';
import { ROCK, onTower, type Place } from '../world/place';
import { HALF, type Cliff } from '../world/runs';
import { paint, type Formula } from './look';
import { dice, stony } from './rocks';

/** Where the land falls this many metres for each metre down the valley, there is rock. */
const STEEP = 0.9;
/** The height of a row, in metres. */
const ROW = 1.5;
/** The sides of a block, by the numbers of its corners: bit 0 is right, bit 1 is front, bit 2 is top. Nobody sees its foot, and only those of a tower have a back. */
const SIDES = [[4, 5, 7, 6], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4]] as const;

export interface Cliffs {
  object: THREE.Group;
  dispose(): void;
}

export function createCliffLook(tex: { snow: THREE.Texture }): THREE.Material {
  // The fourth number is how open to the sky a corner is. It is less than nothing on snow.
  const side: Formula = attribute('normal', 'vec4');
  const flat: Formula = varying(side.xyz);
  const open: Formula = varying(side.w);
  const cap = max(step(open, 0), smoothstep(0.62, 1, flat.z).mul(0.6));
  return paint(stony(tex.snow, { at: positionWorld, flat, cap, open: abs(open), high: varying(attribute('high', 'float')) }));
}

interface Blocks {
  /** `over`: how high it lies over the snow beside it, for the light. */
  block(middle: Vec3, half: Vec3, over: number, back: boolean): void;
  done(): THREE.BufferGeometry;
}

function createBlocks(random: () => number): Blocks {
  const position: number[] = [];
  const normal: number[] = [];
  const high: number[] = [];
  /** Three corners in the order in which one sees them from outside. */
  const facing = (a: Vec3, b: Vec3, c: Vec3, middle: Vec3): { out: Vec3; order: readonly number[] } => {
    const out = normalize(cross(sub(b, a), sub(c, a)));
    return dot(out, sub(a, middle)) < 0 ? { out: scale(out, -1), order: [2, 1, 0] } : { out, order: [0, 1, 2] };
  };
  return {
    block(middle, half, over, back) {
      const put = (corner: Vec3, out: Vec3, open: number): void => {
        position.push(corner.x, corner.y, corner.z);
        normal.push(out.x * 127, out.y * 127, out.z * 127, open * 127);
        high.push(over);
      };
      const turn = (random() - 0.5) * 1.1;
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const tone = 0.55 + 0.45 * random();
      const corners = Array.from({ length: 8 }, (_, i) => {
        // Narrower at the top, and no corner is where it should be.
        const [x, y, z] = [half.x * (i & 1 ? 1 : -1) * (i & 4 ? 0.8 : 1), half.y * (i & 2 ? 1 : -1) * (i & 4 ? 0.8 : 1), half.z * (i & 4 ? 1 : -1)].map((value) => value * (0.72 + 0.5 * random())) as [number, number, number];
        return add(middle, vec(x * c - y * s, x * s + y * c, z));
      });
      for (const [a, b, d, e] of back ? SIDES : SIDES.slice(0, 4)) {
        for (const three of [[corners[a]!, corners[b]!, corners[d]!], [corners[a]!, corners[d]!, corners[e]!]] as const) {
          const { out, order } = facing(...three, middle);
          // Little of the sky gets down to the foot of a block: the next one stands before it.
          for (const i of order) put(three[i]!, out, tone * (three[i]!.z > middle.z ? 1 : 0.5));
        }
      }
      // The snow on it is round at its edges, so its corners have the light of both sides.
      const lid = [4, 5, 7, 6].map((i) => corners[i]!);
      const heart = scale(lid.reduce(add), 0.25);
      const thick = 0.14 + 0.2 * random();
      const [low, top] = [lid.map((corner) => addScaled(lerp(heart, corner, 1.04), UP, -0.06)), lid.map((corner) => addScaled(lerp(heart, corner, 0.8), UP, thick))];
      const soft = (corner: Vec3, up: number): Vec3 => normalize(add(normalize(vec(corner.x - heart.x, corner.y - heart.y)), vec(0, 0, up)));
      const under = addScaled(heart, UP, -1);
      for (let i = 0; i < 4; i += 1) {
        const k = (i + 1) % 4;
        for (const [three, ups] of [[[low[i]!, low[k]!, top[k]!], [0.5, 0.5, 2.6]], [[low[i]!, top[k]!, top[i]!], [0.5, 2.6, 2.6]]] as const) {
          const { order } = facing(...three, under);
          for (const n of order) put(three[n]!, soft(three[n]!, ups[n]!), -1);
        }
      }
      for (const three of [[top[0]!, top[1]!, top[2]!], [top[0]!, top[2]!, top[3]!]] as const) for (const n of facing(...three, under).order) put(three[n]!, soft(three[n]!, 2.6), -1);
    },
    done() {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(normal), 4, true));
      geometry.setAttribute('high', new THREE.Float32BufferAttribute(high, 1));
      geometry.computeBoundingSphere();
      return geometry;
    },
  };
}

/** Who goes over the edge without a jump falls so many metres for each metre on. No block may stand in the way. */
const FALLS = 0.34;

/** Puts blocks on the wall of one cliff. */
function wallOf(ground: Ground, { at, cut }: Cliff, random: () => number): THREE.BufferGeometry {
  const { way, wide } = ground.course.lanes[cut]!;
  const { block, done } = createBlocks(random);
  const spot = { z: 0, gx: 0, gy: 0 };
  for (let x = -HALF + 12; x < HALF - 12; ) {
    const size = 0.9 + 2.3 * random() ** 1.5;
    x += size * 0.8;
    // Where the wall is steepest here.
    let [y, most] = [at, 0];
    for (let to = at - 4; to < at + 5; to += 0.5) if (groundAt(ground, x, to, spot).gy < most) [y, most] = [to, spot.gy];
    if (most > -STEEP) continue;
    const [edge, foot] = [heightAt(ground, x, y - 2.4), heightAt(ground, x, y + 2.6)];
    // A block is beside the way when no corner of it reaches in.
    const beside = Math.abs(x - way(at)) - wide(at) > Math.max(0.5, 1.06 * size - 0.3);
    const rows = Math.max(2, Math.round((edge - foot) / (ROW * (0.75 + 0.6 * random()))));
    const high = (edge - foot) / rows;
    // Some parts of the wall stand out, and others lie back.
    const out = 0.9 * random();
    for (let row = 0; row < rows; row += 1) {
      const z = edge - (row + 0.5) * high;
      let on = y - 2.6;
      while (on < y + 3.2 && heightAt(ground, x, on) > z) on += 0.2;
      const front = on - 1 + out + 0.7 * random();
      const half = vec(size * 0.62, 1.1, high * 0.56);
      const most = edge - FALLS * (front + half.y - y + 2.4) - half.z * 1.22 - 0.34;
      // Beside the way there are horns.
      const lift = 0.3 * high * (random() - 0.5) + (row || !beside ? 0 : high * (0.3 + random()));
      block(vec(x + (random() - 0.5) * size * 0.6, front, beside ? z + lift : Math.min(z + lift, most)), half, 1, false);
    }
  }
  return done();
}

/** The height of a row of a tower. */
const TALL = 2.2;

/** Piles of blocks, wider and wider from the top down to the foot. */
function towersOf(place: Place, random: () => number): THREE.BufferGeometry {
  const { ground, rocks, rockCount } = place;
  const { block, done } = createBlocks(random);
  for (let i = 0; i < rockCount; i += 1) {
    if (!onTower(place, i)) continue;
    const [x, y, z, size] = rocks.subarray(i * ROCK, i * ROCK + 4) as unknown as [number, number, number, number];
    const [top, foot] = [z + size, heightAt(ground, x, y)];
    for (let row = 0; top - row * TALL > foot - 1; row += 1) {
      const wide = size * (0.56 + 0.4 * Math.min(1, row / 3));
      const turn = random() * Math.PI * 2;
      for (const k of row ? [0, 1, 2] : [0]) {
        const angle = turn + (k * Math.PI * 2) / 3;
        const half = wide * (row ? 0.6 : 0.85);
        block(vec(x + Math.cos(angle) * wide * 0.42, y + Math.sin(angle) * wide * 0.42, top - (row + 0.4 + 0.15 * random()) * TALL), vec(half, half, TALL * 0.8), Math.max(1, top - foot - (row + 0.5) * TALL), true);
      }
    }
  }
  return done();
}

export function createCliffs(place: Place, look: THREE.Material): Cliffs {
  const object = new THREE.Group();
  const { cliffs, seed } = place.ground.course.plan;
  for (const cliff of cliffs) object.add(new THREE.Mesh(wallOf(place.ground, cliff, dice(seed + cliff.at)), look));
  object.add(new THREE.Mesh(towersOf(place, dice(seed)), look));
  return {
    object,
    dispose() {
      for (const mesh of object.children) (mesh as THREE.Mesh).geometry.dispose();
    },
  };
}
