/** The small things on the course: the ball, the flag in the hole, and the markers on the tees. */
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, fract, length, max, mix, normalize, select, sin, step, uniform, varying, vec3, vec4 } from 'three/tsl';
import type { Land } from '../course/land';
import { BALL_RADIUS } from '../sim/ball';
import { air, clock, develop, lit, paint, tone, type Formula } from './look';

export interface BallLook {
  mesh: THREE.Mesh;
  /** Where the ball is. The mesh itself never moves: the graphics chip puts it there. */
  at: THREE.Vector3;
  move(x: number, y: number, z: number, shown: boolean): void;
}

/** A thing never looks smaller than this, as a share of its distance: a ball far down the fairway can still be seen. */
const LEAST = 0.0021;

export function createBall(): BallLook {
  const at = uniform(new THREE.Vector3());
  const local: Formula = attribute('position', 'vec3');
  const far = length(cameraPosition.sub(at));
  const radius = max(float(BALL_RADIUS), far.mul(LEAST));
  const normal: Formula = normalize(varying(local));
  const light = lit({ color: vec3(0.86, 0.86, 0.84), normal, gloss: float(0.35), polish: float(60) });
  const material = paint(light);
  // A ball that is drawn larger still sits on the ground.
  material.positionNode = at.add(local.mul(radius)).add(vec3(0, radius.sub(BALL_RADIUS), 0));
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), material);
  mesh.frustumCulled = false;
  return {
    mesh,
    at: at.value,
    move(x, y, z, shown) {
      at.value.set(x, y, z);
      mesh.visible = shown;
    },
  };
}

export interface FlagLook {
  mesh: THREE.Mesh;
  /** Puts the flag into a hole. `shown` goes from 0, taken out, to 1. */
  move(x: number, y: number, z: number, shown: number): void;
}

const POLE = 2.25;

export function createFlag(): FlagLook {
  const position: number[] = [];
  const normal: number[] = [];
  /** 0 on the pole, and on the cloth how far from the pole, from 0 to 1. Then how high on the pole or the cloth. */
  const part: number[] = [];
  const index: number[] = [];
  const sides = 6;
  for (let j = 0; j <= 1; j += 1) {
    for (let k = 0; k <= sides; k += 1) {
      const angle = (k / sides) * Math.PI * 2;
      position.push(Math.cos(angle), j * POLE, Math.sin(angle));
      normal.push(Math.cos(angle), 0, Math.sin(angle));
      part.push(0, j);
    }
  }
  for (let k = 0; k < sides; k += 1) index.push(k, k + 1, k + sides + 1, k + 1, k + sides + 2, k + sides + 1);
  const first = position.length / 3;
  const [across, down] = [10, 4];
  for (let j = 0; j <= down; j += 1) {
    for (let i = 0; i <= across; i += 1) {
      position.push(0, POLE - 0.02 - (j / down) * 0.36, 0);
      normal.push(0, 0, 1);
      part.push(0.001 + (i / across) * 0.999, j / down);
    }
  }
  for (let j = 0; j < down; j += 1) {
    for (let i = 0; i < across; i += 1) {
      const a = first + j * (across + 1) + i;
      index.push(a, a + 1, a + across + 1, a + 1, a + across + 2, a + across + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('part', new THREE.Float32BufferAttribute(part, 2));
  geometry.setIndex(index);

  const at = uniform(new THREE.Vector4());
  const local: Formula = attribute('position', 'vec3');
  const facing: Formula = attribute('normal', 'vec3');
  const where: Formula = attribute('part', 'vec2');
  const far = length(cameraPosition.sub(at.xyz));
  // Far away the pole is drawn thicker and the cloth larger.
  const grow = max(float(1), far.mul(1 / 90));
  const thick = max(float(0.011), far.mul(0.0011));
  const blow = vec3(air.wind.x, 0, air.wind.y);
  const side = vec3(air.wind.y.negate(), 0, air.wind.x);
  const strength = air.wind.z;
  // The cloth streams with the wind, hangs when there is none, and flutters.
  const out = where.x.mul(0.56).mul(grow);
  const lift = strength.mul(0.22).clamp(0.12, 1);
  const wave = sin(where.x.mul(7).sub(clock.mul(strength.mul(0.9).add(2.4))).add(where.y.mul(1.7))).mul(where.x).mul(0.05).mul(grow);
  const cloth = blow.mul(out.mul(lift)).add(side.mul(wave)).add(vec3(0, out.mul(lift.sub(1)).mul(0.75).sub(where.y.mul(0.36).mul(grow.sub(1))), 0));
  const isCloth = where.x.greaterThan(0.0005);
  const pole = vec3(local.x.mul(thick), local.y.mul(at.w), local.z.mul(thick));
  const moved: Formula = select(isCloth, vec3(0, local.y.mul(at.w), 0).add(cloth.mul(at.w)), pole);
  const onCloth: Formula = step(0.0005, varying(where.x));
  const highOn: Formula = varying(where.y);
  const turned: Formula = normalize(varying(select(isCloth, side.add(blow.mul(wave.mul(4))), facing)));
  // The pole is white, with black bands near the ground.
  const bands = step(0.5, fract(highOn.mul(POLE * 4))).mul(step(highOn, 0.28));
  const color = mix(mix(vec3(0.82, 0.8, 0.72), vec3(0.05), bands), vec3(...tone('#d8262b')), onCloth);
  const light = lit({ color, normal: turned, through: vec3(0.5, 0.1, 0.08).mul(onCloth) });
  const material = paint(light, { double: true });
  material.positionNode = at.xyz.add(moved);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return {
    mesh,
    move(x, y, z, shown) {
      at.value.set(x, y, z, shown);
      mesh.visible = shown > 0.02;
    },
  };
}

/** Two markers on every tee, one on each side of where the ball is teed up. */
export function createTeeMarkers(land: Land): THREE.Mesh {
  const ball = new THREE.IcosahedronGeometry(0.085, 1);
  const from = ball.getAttribute('position');
  const position: number[] = [];
  const normal: number[] = [];
  for (const hole of land.course.holes) {
    const dx = hole.line[2]! - hole.line[0]!;
    const dz = hole.line[3]! - hole.line[1]!;
    const size = Math.hypot(dx, dz);
    for (const side of [-1, 1]) {
      // To the left and the right of the ball, across the line of play.
      const x = hole.tee.x + (-dz / size) * 2.6 * side;
      const z = hole.tee.z + (dx / size) * 2.6 * side;
      const y = land.heightAt(x, z) + 0.06;
      for (let i = 0; i < from.count; i += 1) {
        position.push(x + from.getX(i), y + from.getY(i), z + from.getZ(i));
        normal.push(from.getX(i) / 0.085, from.getY(i) / 0.085, from.getZ(i) / 0.085);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  const facing: Formula = normalize(varying(attribute('normal', 'vec3')));
  const material = paint(lit({ color: vec3(...tone('#f3f1ea')), normal: facing, gloss: float(0.3), polish: float(40) }));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

export interface BeaconLook {
  mesh: THREE.Mesh;
  /** Stands the light on a place. `shown` goes from 0 to 1. */
  move(x: number, y: number, z: number, shown: number): void;
}

/** A thin light that stands on the mark, so that it can be seen from far away and low down. */
export function createBeacon(): BeaconLook {
  const geometry = new THREE.BufferGeometry();
  // Across from -1 to 1, and up from 0 to 1.
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const at = uniform(new THREE.Vector4());
  const corner: Formula = attribute('position', 'vec3');
  const far = length(cameraPosition.sub(at.xyz));
  const wide = max(float(0.07), far.mul(0.0042));
  const tall = max(float(1), far.mul(0.075));
  const toEye = normalize(vec3(cameraPosition.x.sub(at.x), 0, cameraPosition.z.sub(at.z)));
  const side = vec3(toEye.z, 0, toEye.x.negate());
  const material = new THREE.MeshBasicNodeMaterial();
  material.positionNode = at.xyz.add(side.mul(corner.x).mul(wide)).add(vec3(0, corner.y.mul(tall), 0));
  const where: Formula = varying(corner.xy);
  const beat = sin(clock.mul(3.2)).mul(0.12).add(0.88);
  const glow = float(1).sub(where.x.abs()).pow(1.6).mul(float(1).sub(where.y).pow(1.4)).mul(beat);
  material.fragmentNode = vec4(develop(vec3(3, 2.85, 2.2)), glow.mul(at.w).mul(0.9));
  material.transparent = true;
  material.depthWrite = false;
  material.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.visible = false;
  return {
    mesh,
    move(x, y, z, shown) {
      at.value.set(x, y, z, shown);
      mesh.visible = shown > 0.02;
    },
  };
}
