/**
 * The snow that the skis throw up: clouds of powder and single grains. How much there is follows from how the
 * skis stand on the snow, so the same ride always has the same spray.
 */
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, clamp, cross, dot, float, max, mix, normalize, positionGeometry, smoothstep, step, texture, uniform, varying, vec2, vec3 } from 'three/tsl';
import { cross as across, scale, type Vec3 } from '../math/vec';
import { clamp as limit } from '../math/numbers';
import type { Pose } from '../sim/pose';
import { lightMap, lightUv, paint, skylight, sunWay, sunlight, type Formula } from './look';

export interface Spray {
  mesh: THREE.Mesh;
  /** `deep` is how much loose snow there is, 0 to 1, and `eye` how fast the one who looks moves. */
  move(pose: Pose, deep: number, eye: Readonly<Vec3>, dt: number): void;
  /** The cloud under a landing, or round a fall. */
  burst(place: Readonly<Vec3>, way: Readonly<Vec3>, strength: number): void;
  /** A tree lets go of its snow: it comes down on this place. */
  shed(place: Readonly<Vec3>, way: Readonly<Vec3>): void;
  /** Smoke that shoots up from this place for the winner, for the next `dt` seconds. */
  jet(place: Readonly<Vec3>, dt: number): void;
  clear(): void;
}

const MOST = 420;
const GRAVITY = 9.8;

export function createSpray(tex: { snow: THREE.Texture }): Spray {
  const card = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = card.index;
  geometry.setAttribute('position', card.getAttribute('position'));
  /** Where it is and how big. Then its speed, for the grains; and the share of its life that is over, what it is (0 cloud, 1 grain), and a number of its own. */
  const place = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  const speed = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  const state = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  for (const attributes of [place, speed, state]) attributes.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('place', place);
  geometry.setAttribute('speed', speed);
  geometry.setAttribute('state', state);
  geometry.instanceCount = 0;

  const eyeWay = uniform(new THREE.Vector3());
  const at: Formula = attribute('place', 'vec4');
  const way: Formula = attribute('speed', 'vec3');
  const now: Formula = attribute('state', 'vec4');
  const corner: Formula = positionGeometry;
  // Asked once for each corner of a card: the edge of a shade is soft anyway.
  const sunny: Formula = varying(lightMap.sample(lightUv(at.xy)).level(float(0)).r);
  const toEye: Formula = normalize(cameraPosition.sub(at.xyz));
  const side: Formula = normalize(cross(vec3(0, 0, 1), toEye));
  const up: Formula = cross(toEye, side);
  const cloud = side.mul(corner.x).add(up.mul(corner.y)).mul(at.w);
  // A grain is a short line along its way, as a camera would see it.
  const streak = way.sub(eyeWay).mul(corner.y.mul(0.012)).add(up.mul(corner.y.mul(at.w))).add(normalize(cross(way.sub(eyeWay).add(vec3(0.001, 0, 0)), toEye)).mul(corner.x.mul(at.w)));
  const grain: Formula = varying(now.y);
  const age: Formula = varying(now.x);
  const own: Formula = varying(now.z);
  const strong: Formula = varying(now.w);
  const spot: Formula = varying(corner.xy);
  const far = spot.length().mul(2);
  const round = smoothstep(1, 0.25, far);
  const wide = texture(tex.snow, spot.mul(0.34).add(vec2(own.mul(7.3), own.mul(3.1)))).b;
  const fine = texture(tex.snow, spot.mul(1.5).add(vec2(own.mul(5.1), own.mul(9.7)))).b;
  // It tears apart as it gets older.
  const torn = smoothstep(age.mul(0.42).add(0.12), age.mul(0.3).add(0.74), wide.mul(0.62).add(fine.mul(0.5)).add(round.mul(0.24)).sub(0.12));
  const fade = float(1).sub(age).mul(smoothstep(0, 0.06, age));
  const cloudy = round.mul(torn).mul(fade).mul(strong);
  const single = smoothstep(1, 0.4, far).mul(smoothstep(1, 0.6, age)).mul(0.95);
  // A cloud is a ball: brighter on the side of the sun.
  const [ballSide, ballUp, ballOut]: Formula[] = [varying(side), varying(up), varying(toEye)];
  const ball: Formula = ballSide.mul(spot.x.mul(1.6)).add(ballUp.mul(spot.y.mul(1.6))).add(ballOut.mul(0.55));
  const facing = clamp(dot(normalize(ball), sunWay).mul(0.5).add(0.5), 0, 1);
  const through = max(dot(ballOut.negate(), sunWay), 0);
  const light = sunlight.mul(facing.mul(0.62).add(0.12).add(through.mul(0.4))).mul(sunny).add(skylight.mul(1.05));
  const material = paint(mix(light, sunlight.mul(1.1).mul(sunny).add(skylight), grain), { alpha: clamp(mix(cloudy, single, step(0.5, grain)), 0, 1), double: true });
  material.positionNode = at.xyz.add(mix(cloud, streak, step(0.5, now.y)));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 9;

  // ---- The particles, in plain lists of numbers. A new one takes the place of the oldest when there are too many.
  const [x, y, z, vx, vy, vz, size, grow, life, span, kind, luck, alpha] = Array.from({ length: 13 }, () => new Float32Array(MOST)) as [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array];
  const lists = [x, y, z, vx, vy, vz, size, grow, life, span, kind, luck, alpha];
  let count = 0;
  let next = 0;
  let seed = 1;
  const random = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return ((seed >>> 8) & 0xffffff) / 0xffffff;
  };
  const add = (px: number, py: number, pz: number, sx: number, sy: number, sz: number, from: number, to: number, time: number, isGrain: boolean, strength: number): void => {
    let i = count;
    if (count < MOST) count += 1;
    else {
      i = next;
      next = (next + 1) % MOST;
    }
    x[i] = px;
    y[i] = py;
    z[i] = pz;
    vx[i] = sx;
    vy[i] = sy;
    vz[i] = sz;
    size[i] = from;
    grow[i] = (to - from) / time;
    life[i] = 0;
    span[i] = time;
    kind[i] = isGrain ? 1 : 0;
    luck[i] = random();
    alpha[i] = strength;
  };
  let owed = 0;
  let owedGrains = 0;
  let owedSmoke = 0;

  /** From the edge that is in the snow, over the ski, to the outside of the turn. */
  const throwUp = (pose: Pose, deep: number, dt: number): void => {
    const { nose, up: top, edge, across: turned } = pose;
    const right = across(nose, top);
    const hand = (Math.abs(turned) > 0.12 ? turned : edge) >= 0 ? 1 : -1;
    const v = pose.speed;
    const push = Math.abs(edge);
    // Skis that go a little sideways over the snow: that is what throws it up.
    const slip = Math.abs(Math.sin(turned));
    // At full speed there is dust behind them on the straight as well.
    const much = limit(Math.max((push * 0.75 + slip * 1.7 + deep * 0.75) * (v / 17) - 0.12, limit((v - 22) / 20, 0, 1) * 0.42), 0, 2.4);
    owed += dt * (14 * Math.min(1, v / 14) + 150 * much);
    owedGrains += dt * 190 * Math.max(0, much - 0.05);
    const out = scale(right, -hand);
    const lift = 0.5 + 2.4 * Math.min(1.5, much);
    const spreadOut = 0.6 + 3.8 * Math.min(1.4, push + slip) * (v / 20);
    while (owed >= 1) {
      owed -= 1;
      const along = 0.5 - random() * 1.3;
      const beside = hand * 0.1 + (random() < 0.5 ? -0.17 : 0.17);
      const r = random();
      const back = 0.42 + 0.3 * random();
      add(
        pose.x + nose.x * along + right.x * beside - pose.vx * dt * r,
        pose.y + nose.y * along + right.y * beside - pose.vy * dt * r,
        pose.z + nose.z * along + right.z * beside + 0.03 - pose.vz * dt * r,
        pose.vx * back + out.x * spreadOut * random() + (random() - 0.5) * 1.2,
        pose.vy * back + out.y * spreadOut * random() + (random() - 0.5) * 1.2,
        pose.vz * back + lift * (0.35 + random()),
        0.1 + 0.16 * Math.min(1, much),
        0.42 + 0.95 * Math.min(1.3, much) * (0.6 + 0.7 * random()),
        0.34 + 0.42 * random() + 0.2 * Math.min(1, much),
        false,
        0.3 + 0.55 * Math.min(1, much),
      );
    }
    while (owedGrains >= 1) {
      owedGrains -= 1;
      const along = 0.5 - random() * 1.25;
      const beside = hand * 0.12 + (random() < 0.5 ? -0.17 : 0.17);
      const back = 0.5 + 0.35 * random();
      add(
        pose.x + nose.x * along + right.x * beside,
        pose.y + nose.y * along + right.y * beside,
        pose.z + nose.z * along + right.z * beside + 0.04,
        pose.vx * back + out.x * spreadOut * 1.5 * random() + (random() - 0.5) * 2,
        pose.vy * back + out.y * spreadOut * 1.5 * random() + (random() - 0.5) * 2,
        pose.vz * back + lift * (0.6 + 1.3 * random()),
        0.014 + 0.016 * random(),
        0.012,
        0.4 + 0.45 * random(),
        true,
        1,
      );
    }
  };

  return {
    mesh,
    move(pose, deep, eye, dt) {
      eyeWay.value.set(eye.x, eye.y, eye.z);
      if ((pose.mode === 'ride' || pose.mode === 'stop') && pose.speed > 1.5) throwUp(pose, deep, dt);
      if (pose.mode === 'fall' && pose.speed > 2) {
        owed += dt * 75 * Math.min(1, pose.speed / 12);
        while (owed >= 1) {
          owed -= 1;
          add(pose.x + (random() - 0.5) * 1.3, pose.y + (random() - 0.5) * 1.3, pose.z + 0.1, pose.vx * 0.5 + (random() - 0.5) * 3, pose.vy * 0.5 + (random() - 0.5) * 3, 1 + random() * 3, 0.3, 1.3 + random() * 0.8, 0.5 + random() * 0.5, false, 0.75);
        }
      }
      let kept = 0;
      for (let i = 0; i < count; i += 1) {
        life[i] = life[i]! + dt;
        if (life[i]! >= span[i]!) continue;
        const isGrain = kind[i]! > 0.5;
        // Powder is soon slowed down by the air, grains fly on.
        const slow = Math.exp(-dt * (isGrain ? 0.7 : 3.4));
        vx[i] = vx[i]! * slow;
        vy[i] = vy[i]! * slow;
        vz[i] = vz[i]! * slow - GRAVITY * dt * (isGrain ? 1 : 0.16);
        x[i] = x[i]! + vx[i]! * dt;
        y[i] = y[i]! + vy[i]! * dt;
        z[i] = z[i]! + vz[i]! * dt;
        size[i] = size[i]! + grow[i]! * dt;
        if (kept !== i) for (let l = 0; l < lists.length; l += 1) lists[l]![kept] = lists[l]![i]!;
        place.setXYZW(kept, x[kept]!, y[kept]!, z[kept]!, size[kept]!);
        speed.setXYZ(kept, vx[kept]!, vy[kept]!, vz[kept]!);
        state.setXYZW(kept, life[kept]! / span[kept]!, kind[kept]!, luck[kept]!, alpha[kept]!);
        kept += 1;
      }
      count = kept;
      if (next >= count) next = 0;
      geometry.instanceCount = count;
      mesh.visible = count > 0;
      for (const attributes of [place, speed, state]) attributes.needsUpdate = true;
    },
    burst(spot, going, strength) {
      const clouds = Math.round(16 + 30 * strength);
      for (let i = 0; i < clouds; i += 1) {
        const angle = random() * Math.PI * 2;
        const out = (1.2 + 3.6 * strength) * (0.4 + 0.8 * random());
        const back = 0.35 + 0.35 * random();
        add(spot.x + Math.cos(angle) * 0.35, spot.y + Math.sin(angle) * 0.5, spot.z + 0.05, going.x * back + Math.cos(angle) * out, going.y * back + Math.sin(angle) * out, going.z * back + (0.7 + 2.6 * strength) * random(), 0.26, 0.9 + 1.3 * strength * random(), 0.45 + 0.6 * random(), false, 0.5 + 0.4 * strength);
      }
      for (let i = 0; i < 60 * strength; i += 1) {
        const angle = random() * Math.PI * 2;
        const out = 5 * strength * random();
        add(spot.x + Math.cos(angle) * 0.3, spot.y + Math.sin(angle) * 0.5, spot.z + 0.05, going.x * 0.6 + Math.cos(angle) * out, going.y * 0.6 + Math.sin(angle) * out, going.z * 0.6 + 4.5 * strength * random(), 0.016 + 0.018 * random(), 0.014, 0.5 + 0.5 * random(), true, 1);
      }
    },
    shed(spot, going) {
      for (let i = 0; i < 46; i += 1) {
        const [angle, out, high] = [random() * Math.PI * 2, 2.2 * Math.sqrt(random()), 0.6 + 6.5 * random()];
        add(spot.x + Math.cos(angle) * out, spot.y + 0.8 + Math.sin(angle) * out, spot.z + high, going.x * 0.12 * random() + (random() - 0.5) * 1.4, going.y * 0.3 * random() + (random() - 0.5) * 1.4, -0.4 - 1.6 * random(), 0.7 + 0.8 * random(), 2 + 2 * random(), 0.8 + 1.2 * random(), false, 0.62);
      }
    },
    jet(spot, dt) {
      owedSmoke += dt * 70;
      while (owedSmoke >= 1) {
        owedSmoke -= 1;
        add(spot.x + (random() - 0.5) * 0.3, spot.y + (random() - 0.5) * 0.3, spot.z, (random() - 0.5) * 2.4, (random() - 0.5) * 2.4, 13 + 6 * random(), 0.35, 1.8 + 1.2 * random(), 0.7 + 0.5 * random(), false, 0.8);
      }
    },
    clear() {
      count = 0;
      next = 0;
      geometry.instanceCount = 0;
      mesh.visible = false;
    },
  };
}
