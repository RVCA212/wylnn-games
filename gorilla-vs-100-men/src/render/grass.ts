/**
 * Blades of grass around the camera. It is one tuft, drawn some thousand times in a square that goes along with the camera:
 * a tuft that leaves it on one side comes in on the other, so each one stays where it stands. How high it grows the graphics
 * chip reads from the map of the clearing. There is none in the mud.
 */
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cos, float, floor, length, max, mix, normalize, sin, smoothstep, uniform, varying, vec2, vec3 } from 'three/tsl';
import { createRoll } from '../math/numbers';
import { CANOPY, canopy, clock, lit, paint, sunHere, type Formula } from './look';

/** The square is this long, in metres, and has this many tufts along each side. */
const SIZE = 26;
const ROWS = 64;
const BLADES = 6;
/** The parts of a blade from its root to its tip: how far up, and how wide there. */
const STEPS = [
  [0, 1],
  [0.5, 0.78],
  [1, 0],
] as const;

export interface Grass {
  mesh: THREE.Mesh;
  /** Moves the grass to a place. */
  look(x: number, z: number): void;
  /** How thick it stands, from 0 to 1. */
  detail(much: number): void;
}

export function createGrass(): Grass {
  const roll = createRoll(9);
  /** Where the blade stands in its tuft, and how far up it a corner is. */
  const position: number[] = [];
  /** Which edge of the blade it is, where the blade leans to, and a number of its own. */
  const blade: number[] = [];
  const index: number[] = [];
  for (let b = 0; b < BLADES; b += 1) {
    const [x, z, lean, own] = [roll() - 0.5, roll() - 0.5, (b + roll()) * ((Math.PI * 2) / BLADES), roll()];
    const first = position.length / 3;
    for (const [up, wide] of STEPS) {
      for (const side of wide ? [-wide, wide] : [0]) {
        position.push(x, up, z);
        blade.push(side, lean, own);
      }
    }
    index.push(first, first + 1, first + 2, first + 2, first + 1, first + 3, first + 2, first + 3, first + 4);
  }
  // In any order: when fewer are drawn, the grass gets thinner and the field not smaller.
  const order = Array.from({ length: ROWS * ROWS }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const k = Math.floor(roll() * (i + 1));
    [order[i], order[k]] = [order[k]!, order[i]!];
  }
  const spots = new Float32Array(ROWS * ROWS * 3);
  order.forEach((cell, i) => spots.set([((cell % ROWS) + roll()) * (SIZE / ROWS), (Math.floor(cell / ROWS) + roll()) * (SIZE / ROWS), roll()], i * 3));
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('blade', new THREE.Float32BufferAttribute(blade, 3));
  geometry.setAttribute('spot', new THREE.InstancedBufferAttribute(spots, 3));
  geometry.setIndex(index);
  geometry.instanceCount = ROWS * ROWS;

  const middle = uniform(new THREE.Vector2());
  const corner: Formula = attribute('position', 'vec3');
  const edge: Formula = attribute('blade', 'vec3');
  const spot: Formula = attribute('spot', 'vec3');
  const up = corner.y;
  const own = edge.z.add(spot.z).fract();
  const root: Formula = spot.xy.add(floor(middle.sub(spot.xy).div(SIZE).add(0.5)).mul(SIZE));
  const at: Formula = root.add(corner.xz.mul((SIZE / ROWS) * 1.5)).toVar();
  const map: Formula = (canopy.sample(at.div(CANOPY).add(0.5)) as Formula).level(0).toVar();
  const inside = float(1).sub(smoothstep(SIZE * 0.32, SIZE * 0.5, length(root.sub(middle))));
  const grows = smoothstep(0.62, 0.1, map.g).mul(smoothstep(0.0, 0.4, spot.z.add(0.35).sub(map.g)));
  const height: Formula = own.mul(0.15).add(0.07).mul(map.b.mul(0.9).add(0.6)).mul(grows).mul(inside).toVar();

  // The blade turns its flat side to the eye, leans to its own side, and bows in the wind.
  const away: Formula = cameraPosition.xz.sub(at).toVar();
  const distance = max(length(away), 0.5);
  const side = vec2(away.y, away.x.negate()).div(distance);
  const wide = float(0.0065).mul(max(distance.div(5), 1)).mul(smoothstep(0, 0.03, height));
  const gust = sin(clock.mul(1.9).add(at.x.mul(0.55)).add(at.y.mul(0.4))).mul(0.6).add(sin(clock.mul(4.3).add(own.mul(6))).mul(0.4));
  const bow = vec2(cos(edge.y), sin(edge.y)).mul(own.mul(0.7).add(0.35)).add(vec2(0.24, 0.1).mul(gust.mul(0.5).add(0.5)));
  const flat = at.add(bow.mul(height).mul(up.mul(up))).add(side.mul(wide).mul(edge.x));

  const green = mix(vec3(0.075, 0.12, 0.03), vec3(0.25, 0.22, 0.095), smoothstep(0.5, 1, own.mul(0.55).add(map.b.mul(0.6))));
  const color: Formula = varying(green.mul(own.mul(0.5).add(0.9)));
  const rise: Formula = varying(up);
  const normal: Formula = normalize(varying(vec3(cos(edge.y).mul(0.4), 1, sin(edge.y).mul(0.4))));
  const light = lit({ color: color.mul(rise.mul(1.15).add(0.42)), normal, sun: sunHere(), open: rise.mul(0.6).add(0.4), through: vec3(0.5) });
  const material = paint(light, { double: true });
  material.positionNode = vec3(flat.x, up.mul(height).mul(0.94), flat.y);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return {
    mesh,
    look: (x, z) => void middle.value.set(x, z),
    detail: (much) => void (geometry.instanceCount = Math.round(ROWS * ROWS * much)),
  };
}
