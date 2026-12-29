/**
 * Blades of grass near the camera, on everything that is not mown short: a finger high beside the fairway, a hand
 * high in the rough, knee-high where the straw grows.
 *
 * It is one tuft, drawn some thousand times in two squares that go along with the camera: a small one where the
 * grass is thick, and a wide one where it is thin. A tuft that leaves its square on one side comes in on the other,
 * so each one stays where it stands. How high it grows, and in which colour, the graphics chip reads from the same
 * pictures as the ground.
 */
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, clamp, cos, dot, float, floor, length, max, min, mix, normalize, sin, smoothstep, step, texture, uniform, varying, vec2, vec3 } from 'three/tsl';
import { BEACH_TOP, type Land } from '../course/land';
import { EDGE_REACH } from '../course/pictures';
import { FIRST_CUT, FRINGE } from '../course/shapes';
import { SEMI, slopeAt, wildGrass, type Heights } from './ground';
import { air, clock, golferShade, lit, paint, type Formula } from './look';
import type { Textures } from './textures';

/** The squares are this long, in metres, have this many tufts along each side, and blades this many times as wide. */
const FIELDS = [[13, 76, 1], [32, 76, 1.5]] as const;
const BLADES = 7;
/** While the camera rises from the first height to the second, the blades sink into the ground. */
const [LOW, HIGH] = [6, 13];

/** The parts of a blade from its root to its tip: how far up, and how wide there. */
const STEPS = [[0, 1], [0.55, 0.72], [1, 0]] as const;

function tuftShape(size: number, rows: number, roll: () => number): THREE.InstancedBufferGeometry {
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
  const spots = new Float32Array(rows * rows * 3);
  // In any order: when fewer are drawn, the field gets thinner and not smaller.
  const order = Array.from({ length: rows * rows }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const k = Math.floor(roll() * (i + 1));
    [order[i], order[k]] = [order[k]!, order[i]!];
  }
  order.forEach((cell, i) => spots.set([((cell % rows) + roll()) * (size / rows), (Math.floor(cell / rows) + roll()) * (size / rows), roll()], i * 3));
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geometry.setAttribute('blade', new THREE.Float32BufferAttribute(blade, 3));
  geometry.setAttribute('spot', new THREE.InstancedBufferAttribute(spots, 3));
  geometry.setIndex(index);
  geometry.instanceCount = rows * rows;
  return geometry;
}

export interface Grass {
  meshes: THREE.Mesh[];
  /** Moves the grass in front of a camera. The grass is pressed down round the ball. `detail` is how thick it stands: 1 is the usual. */
  look(eye: THREE.PerspectiveCamera, ball: { x: number; z: number }, detail: number): void;
}

function createField(size: number, rows: number, broad: number, land: Land, tex: Textures, heights: Heights): Grass {
  const { frame } = land;
  let seed = 9;
  const geometry = tuftShape(size, rows, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return ((seed >>> 8) & 0xffffff) / 0x1000000;
  });
  const middle = uniform(new THREE.Vector2());
  const lie = uniform(new THREE.Vector2());
  const shown = uniform(1);

  const corner: Formula = attribute('position', 'vec3');
  const blade: Formula = attribute('blade', 'vec3');
  const spot: Formula = attribute('spot', 'vec3');
  const up = corner.y;
  const own = blade.z.add(spot.z).fract();
  const root: Formula = spot.xy.add(floor(middle.sub(spot.xy).div(size).add(0.5)).mul(size));
  const at: Formula = root.add(corner.xz.mul((size / rows) * 1.3)).toVar();

  // ---- What grows here: the same pictures as for the ground.
  const place = at.sub(vec2(frame.x0, frame.z0)).div(vec2(frame.width, frame.depth));
  const read = (map: THREE.Texture, where: Formula): Formula => (texture(map, where) as Formula).level(0);
  const turf = read(tex.turf, place).toVar();
  const relief = read(tex.relief, place).toVar();
  const shade = read(tex.shade, place).toVar();
  const clumps = read(tex.detail, at.mul(0.029).add(vec2(0.37, 0.11))).g.sub(0.5).toVar();
  const far: Formula = (float(0.5) as Formula).sub(turf).mul(2 * EDGE_REACH).toVar();
  const high = heights.at(at).toVar();
  const slope = slopeAt(relief).toVar();
  const { rough, straw, tall } = wildGrass({ patchy: shade.b.sub(0.5), clumps, blades: own.sub(0.5).mul(0.5), tufts: float(0), streaks: own.sub(0.5).mul(0.4), relief });
  const wild = smoothstep(FIRST_CUT - 0.4, FIRST_CUT + 0.3, far.r).toVar();
  const inside = float(1).sub(smoothstep(size * 0.3, size * 0.5, length(root.sub(middle))));
  const grows = smoothstep(0, 0.25, far.r)
    .mul(smoothstep(FRINGE, FRINGE + 0.3, far.g))
    .mul(smoothstep(0.05, 0.4, far.b))
    .mul(smoothstep(BEACH_TOP + 0.05, BEACH_TOP + 0.3, high))
    .mul(float(1).sub(smoothstep(0.5, 0.7, length(slope))))
    .mul(smoothstep(0, 1, place.x.oneMinus().min(place.y).mul(400)));
  // Round the ball it is pressed down, and between the ball and the eye it stays below the line of sight, so that the
  // player always sees how the ball lies.
  const off: Formula = at.sub(lie).toVar();
  const toEye = cameraPosition.xz.sub(lie).toVar();
  const nearer = dot(off, normalize(toEye)).toVar();
  const beside = length(off.sub(normalize(toEye).mul(nearer)));
  const sight = max(nearer, 0).mul(max(cameraPosition.y.sub(high), 0).div(max(length(toEye), 0.5))).mul(0.7).add(0.012);
  const pressed = mix(float(0.1), float(1), smoothstep(0.15, 0.6, length(off)));
  const free: Formula = mix(float(broad > 1 ? 0 : 0.036), mix(float(0.11), float(0.36), tall.mul(tall)), wild).mul(own.mul(0.75).add(0.6)).mul(grows).mul(inside).mul(pressed).mul(shown);
  // The lane is wide, because the tips of long blades bend in from the side.
  const height = mix(min(free, sight), free, max(smoothstep(0.25, 0.65, beside), step(nearer, -0.15))).toVar();

  // ---- The blade. It turns its flat side to the eye, bends to its side, and bows in the wind.
  const away: Formula = cameraPosition.xz.sub(at).toVar();
  const distance = max(length(away), 0.5);
  const side = vec2(away.y, away.x.negate()).div(distance);
  // Never much thinner than a pixel, or it would flicker.
  const wide = mix(float(0.0042), float(0.003), tall).mul(broad).mul(max(distance.div(3.2), 1)).mul(smoothstep(0, 0.02, height));
  const gust = sin(clock.mul(2.3).add(at.x.mul(0.55)).add(at.y.mul(0.4))).mul(0.6).add(sin(clock.mul(5.1).add(own.mul(6))).mul(0.4));
  const bow = vec2(cos(blade.y), sin(blade.y)).mul(own.mul(0.45).add(0.2)).add(air.wind.xy.mul(air.wind.z.mul(0.03).min(0.35)).mul(gust.mul(0.5).add(0.7)));
  const flat = at.add(bow.mul(height).mul(up.mul(up))).add(side.mul(wide).mul(blade.x));

  // ---- Its colour: that of the ground, darker at the root and lighter at the tip.
  const color: Formula = varying(mix(SEMI.mul(own.mul(0.3).add(0.85)), mix(rough, straw, tall), wild));
  const rise: Formula = varying(up);
  const normal: Formula = normalize(varying(vec3(slope.x.negate().add(cos(blade.y).mul(0.3)), 1, slope.y.negate().add(sin(blade.y).mul(0.3)))));
  const lights: Formula = varying(shade.rg);
  const sunny = mix(float(1), lights.x, air.state.x).mul(golferShade());
  const light = lit({
    color: color.mul(rise.mul(0.55).add(0.95)).mul(float(1).sub(air.state.y.mul(0.22))),
    normal,
    sun: sunny.mul(clamp(rise.mul(0.5).add(0.75), 0, 1)),
    sky: lights.y.mul(rise.mul(0.25).add(0.75)),
    through: vec3(0.35),
  });
  const material = paint(light, { double: true });
  material.positionNode = vec3(flat.x, high.add(height.mul(up)).sub(0.008), flat.y);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;

  const ahead = new THREE.Vector3();
  return {
    meshes: [mesh],
    look(eye, ball, detail) {
      const above = eye.position.y - land.heightAt(eye.position.x, eye.position.z);
      shown.value = Math.min(1, (HIGH - above) / (HIGH - LOW));
      mesh.visible = shown.value > 0;
      eye.getWorldDirection(ahead);
      const flatly = Math.hypot(ahead.x, ahead.z) || 1;
      // Most of the square lies in front of the camera.
      middle.value.set(eye.position.x + (ahead.x / flatly) * size * 0.42, eye.position.z + (ahead.z / flatly) * size * 0.42);
      lie.value.set(ball.x, ball.z);
      geometry.instanceCount = Math.round(rows * rows * Math.min(1, detail));
    },
  };
}

export function createGrass(land: Land, tex: Textures, heights: Heights): Grass {
  const both = FIELDS.map(([size, rows, broad]) => createField(size, rows, broad, land, tex, heights));
  return {
    meshes: both.flatMap(({ meshes }) => meshes),
    look(eye, ball, detail) {
      for (const part of both) part.look(eye, ball, detail);
    },
  };
}
