/** The gondola beside a run: masts, two ropes, and red cabins that glide up on one side and down on the other. */
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cross, float, max, normalize, positionGeometry, vec3 } from 'three/tsl';
import { add, vec, type Vec3 } from '../math/vec';
import { heightAt, type Ground } from '../world/ground';
import { AFTER } from '../world/runs';
import { clock, paint, skylight, sunlight, type Formula } from './look';
import { Shapes } from './shapes';

/** Metres between two masts, how high they are, how far each rope is from the middle, and how much it hangs through. */
const SPAN = 138;
const HIGH = 15;
const ARM = 2.5;
const SAG = 2.6;
/** Metres between two cabins, and how fast they go, in metres a second. */
const APART = 62;
const SPEED = 5;
/** Only the nearest cabins are drawn. */
const MOST = 10;
const SEEN = 420;

export interface Lift {
  object: THREE.Group;
  /** Moves the cabins to where they are now, seen from this place down the valley. */
  move(y: number): void;
  dispose(): void;
}

/** How high the rope is, for any place down the valley. */
function ropeOf(ground: Ground, x: number, from: number): { masts: Vec3[]; rope: (y: number) => number } {
  const masts: Vec3[] = [];
  const to = ground.course.plan.long + AFTER - 12;
  for (let y = from; y <= to; y += SPAN) masts.push(vec(x, y, heightAt(ground, x, y)));
  const rope = (y: number): number => {
    const at = Math.min(masts.length - 1.001, Math.max(0, (y - from) / SPAN));
    const i = Math.floor(at);
    const t = at - i;
    const [a, b] = [masts[i]!.z + HIGH, masts[i + 1]!.z + HIGH];
    return a + (b - a) * t - SAG * 4 * t * (1 - t);
  };
  return { masts, rope };
}

function cabinShape(): THREE.BufferGeometry {
  // They hang so high that the shade of the trees does not reach them.
  const shapes = new Shapes(() => 14);
  const box = (z: number, x: number, y: number, high: number, color: string): void => shapes.box(vec(0, 0, z), vec(x, 0, 0), vec(0, y, 0), vec(0, 0, high), { color });
  box(-4.62, 0.86, 1.02, 0.12, '#1c2029');
  box(-4.2, 0.96, 1.12, 0.36, '#d4201c');
  box(-3.8, 0.975, 1.135, 0.06, '#f3f5f8');
  box(-3.28, 0.93, 1.08, 0.5, '#1a2738');
  // The corner posts between the windows.
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) shapes.box(vec(x * 0.9, y * 1.04, -3.28), vec(0.07, 0, 0), vec(0, 0.08, 0), vec(0, 0, 0.5), { color: '#d4201c' });
  shapes.box(vec(0, 0, -3.28), vec(0.945, 0, 0), vec(0, 0.05, 0), vec(0, 0, 0.5), { color: '#d4201c' });
  box(-2.68, 0.95, 1.1, 0.12, '#d4201c');
  box(-2.5, 0.8, 0.95, 0.09, '#f3f5f8');
  shapes.pole(vec(0, 0, -2.45), vec(0, 0.3, -1.1), 0.06, 0.05, { color: '#3a4150' }, 6);
  shapes.pole(vec(0, 0.3, -1.1), vec(0, 0, 0.05), 0.05, 0.06, { color: '#3a4150' }, 6);
  shapes.box(vec(0, 0, 0.02), vec(0.09, 0, 0), vec(0, 0.42, 0), vec(0, 0, 0.09), { color: '#aab2c0' });
  return shapes.build();
}

/** Half of the width of a rope never gets thinner than a part of a pixel, or it would flicker. */
export function createRopeLook(): THREE.Material {
  const at: Formula = positionGeometry;
  const side: Formula = attribute('side', 'float');
  const eye: Formula = cameraPosition.sub(at);
  const across = normalize(cross(vec3(0, 1, 0), eye));
  const material = paint(vec3(0.03, 0.035, 0.045).mul(skylight.add(sunlight.mul(0.5))));
  material.positionNode = at.add(across.mul(side).mul(max(float(0.03), eye.length().mul(0.00042))));
  material.side = THREE.DoubleSide;
  return material;
}

export function createLift(ground: Ground, look: { things: THREE.Material; rope: THREE.Material }): Lift | null {
  const x = ground.course.plan.lift;
  if (x === undefined) return null;
  const { masts, rope } = ropeOf(ground, x, -34);
  const object = new THREE.Group();
  const shapes = new Shapes((at) => at.z - heightAt(ground, at.x, at.y));
  for (const foot of masts) {
    const top = add(foot, vec(0, 0, HIGH));
    shapes.pole(add(foot, vec(0, 0, -1)), add(foot, vec(0, 0, 1)), 0.75, 0.7, { color: '#a7abb3' }, 12);
    shapes.pole(foot, add(top, vec(0, 0, 0.9)), 0.44, 0.28, { color: '#c3cad6' }, 12);
    shapes.box(add(top, vec(0, 0, 0.62)), vec(ARM + 0.6, 0, 0), vec(0, 0.17, 0), vec(0, 0, 0.17), { color: '#3a5a94' });
    for (const hand of [-1, 1]) {
      // The rollers that carry the rope.
      shapes.box(add(top, vec(hand * ARM, 0, 0.26)), vec(0.06, 0, 0), vec(0, 1.7, 0), vec(0, 0, 0.09), { color: '#2b3344' });
      for (let k = -3; k <= 3; k += 1) shapes.pole(add(top, vec(hand * ARM - 0.09, k * 0.5, 0.12)), add(top, vec(hand * ARM + 0.09, k * 0.5, 0.12)), 0.16, 0.16, { color: '#1d222d' }, 8);
      shapes.pole(add(top, vec(hand * ARM, 0, 0.3)), add(top, vec(hand * ARM, 0, 0.7)), 0.07, 0.07, { color: '#2b3344' }, 6);
    }
  }
  const mastShape = shapes.build();
  const mast = new THREE.Mesh(mastShape, look.things);
  mast.matrixAutoUpdate = false;

  const [position, side, index]: [number[], number[], number[]] = [[], [], []];
  const first = masts[0]!.y;
  const last = masts[masts.length - 1]!.y;
  for (const hand of [-1, 1]) {
    for (let y = first; y <= last; y += SPAN / 14) {
      const k = position.length / 3;
      for (const edge of [-1, 1]) {
        position.push(x + hand * ARM, y, rope(y));
        side.push(edge);
      }
      if (y > first) index.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
  }
  const lines = new THREE.BufferGeometry();
  lines.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  lines.setAttribute('side', new THREE.Float32BufferAttribute(side, 1));
  lines.setIndex(index);
  const ropes = new THREE.Mesh(lines, look.rope);
  ropes.matrixAutoUpdate = false;
  ropes.frustumCulled = false;

  const cabin = cabinShape();
  const cabins = new THREE.InstancedMesh(cabin, look.things, MOST);
  cabins.frustumCulled = false;
  object.add(mast, ropes, cabins);
  const place = new THREE.Matrix4();
  const long = last - first;
  return {
    object,
    move(y) {
      const gone = clock.value * SPEED;
      let count = 0;
      for (const hand of [-1, 1]) {
        const start = (((hand * gone) % APART) + APART) % APART;
        for (let at = first + start + Math.max(0, Math.floor((y - 20 - first - start) / APART)) * APART; at < first + long && at < y + SEEN && count < MOST; at += APART) {
          if (at < y - 30) continue;
          // They swing a little.
          place.makeRotationX(Math.sin(clock.value * 0.8 + at * 0.05) * 0.02);
          place.setPosition(x + hand * ARM, at, rope(at));
          cabins.setMatrixAt(count, place);
          count += 1;
        }
      }
      cabins.count = count;
      cabins.visible = count > 0;
      cabins.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const geometry of [mastShape, lines, cabin]) geometry.dispose();
      cabins.dispose();
    },
  };
}
