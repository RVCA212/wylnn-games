/**
 * Everything that flies: dust, fountains of dirt, lumps of mud, leaves, and the birds that fly up. And the craters in the
 * ground. Each part is written down once, when it starts: where, how fast, and when. Where it is now the graphics chip works
 * out from that, so they cost the phone nothing while they fly.
 */
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, clamp, cos, dot, exp, float, floor, fract, max, min, mix, normalize, positionWorld, pow, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3 } from 'three/tsl';
import { createRoll } from '../math/numbers';
import { EVENT } from '../sim/events';
import { lumpShape, spin } from './litter';
import { lit, paint, seenRight, seenUp, sunHere, sunWay, sunlight, throughLeaves, type Formula } from './look';
import { mudColor } from './ground';

const PUFFS = 120;
const LUMPS = 190;
const LEAVES = 70;
const CRATERS = 12;
const BIRDS = 16;
const GRAVITY = 11;
/** How fast the air stops dust, per second. */
const DRAG = 2.3;
/** The birds fly up at most once in so many seconds. */
const BIRDS_REST = 9;

/** A list of things that are written down once. The oldest makes room for the newest. */
interface Trail {
  geometry: THREE.InstancedBufferGeometry;
  /** `from`: place and when. `way`: speed and how long. `more`: four numbers that are different for each kind. */
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, long: number, a: number, b: number, c: number, d: number): void;
  clear(): void;
  /** When the last of them is over. */
  until: number;
}

const from: Formula = attribute('start', 'vec4');
const way: Formula = attribute('course', 'vec4');
const more: Formula = attribute('extra', 'vec4');

export interface Effects {
  object: THREE.Group;
  /** Something happened in the fight, see sim/events.ts. */
  happen(kind: number, x: number, y: number, z: number, much: number): void;
  /** Time goes on. */
  step(dt: number): void;
  clear(): void;
}

export function createEffects(pictures: { flying: THREE.Texture; mud: THREE.Texture }): Effects {
  const roll = createRoll(77);
  const now = uniform(0);
  let time = 0;
  let birdsAt = -99;

  const trail = (shape: THREE.BufferGeometry, most: number): Trail => {
    const geometry = new THREE.InstancedBufferGeometry();
    for (const name of Object.keys(shape.attributes)) geometry.setAttribute(name, shape.getAttribute(name));
    geometry.setIndex(shape.index);
    const lists = (['start', 'course', 'extra'] as const).map((name) => {
      const list = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
      list.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, list);
      return list;
    });
    const [a, b, c] = lists.map((list) => list.array as Float32Array) as [Float32Array, Float32Array, Float32Array];
    for (let i = 0; i < most; i += 1) a[i * 4 + 3] = -999;
    geometry.instanceCount = most;
    let next = 0;
    const made: Trail = {
      geometry,
      until: -1,
      add(x, y, z, vx, vy, vz, long, p, q, r, s) {
        const at = next * 4;
        next = (next + 1) % most;
        a[at] = x;
        a[at + 1] = y;
        a[at + 2] = z;
        a[at + 3] = time;
        b[at] = vx;
        b[at + 1] = vy;
        b[at + 2] = vz;
        b[at + 3] = long;
        c[at] = p;
        c[at + 1] = q;
        c[at + 2] = r;
        c[at + 3] = s;
        made.until = Math.max(made.until, time + long);
        for (const list of lists) list.needsUpdate = true;
      },
      clear() {
        for (let i = 0; i < most; i += 1) a[i * 4 + 3] = -999;
        made.until = -1;
        lists[0]!.needsUpdate = true;
      },
    };
    return made;
  };
  const age: Formula = now.sub(from.w);
  const part: Formula = clamp(age.div(max(way.w, 0.01)), 0, 1);
  const there: Formula = part.lessThan(1).select(float(1), float(0));

  // ---- Dust and fountains. more: size at the start, size at the end, which picture and how it is turned, how thick.
  // A fountain stands on the ground. A cloud turns and grows.
  const puffs = trail(new THREE.PlaneGeometry(1, 1), PUFFS);
  const corner: Formula = attribute('position', 'vec3');
  const kind: Formula = floor(more.z);
  const own: Formula = fract(more.z);
  const isJet: Formula = kind.greaterThanEqual(3).select(float(1), float(0));
  const grown: Formula = float(1).sub(pow(float(1).sub(part), 2.6));
  const wide: Formula = mix(more.x, more.y, grown);
  const turnBy: Formula = own.mul(6.283).add(age.mul(own.sub(0.5)).mul(0.7)).mul(float(1).sub(isJet));
  const drift = float(1).sub(exp(age.mul(-DRAG))).div(DRAG);
  const cloudAt = from.xyz.add(way.xyz.mul(drift)).add(vec3(0.16, 0.2, 0.05).mul(age));
  const turned = vec2(corner.x.mul(cos(turnBy)).sub(corner.y.mul(sin(turnBy))), corner.x.mul(sin(turnBy)).add(corner.y.mul(cos(turnBy))));
  const cloud = cloudAt.add(seenRight.mul(turned.x.mul(wide))).add(seenUp.mul(turned.y.mul(wide)));
  // Up fast and down again. It leans to where it flies.
  const up = corner.y.add(0.5);
  const jetHigh = more.y.mul(sin(pow(part, 0.62).mul(3.1416))).mul(1.02);
  const jetWide = more.x.mul(part.mul(1.1).add(0.6));
  const jetAt = from.xyz.add(vec3(way.x, 0, way.z).mul(age.add(up.mul(up).mul(0.16))));
  const jet = jetAt.add(seenRight.mul(corner.x.mul(jetWide).mul(own.sub(0.5).sign()))).add(vec3(0, up.mul(jetHigh), 0));
  const puffAt: Formula = mix(cloud, jet, isJet).mul(there).sub(vec3(0, float(1).sub(there).mul(50), 0));
  const cell = vec2(min(kind, 3).mod(2).mul(0.25), floor(min(kind, 3).mul(0.5)).mul(0.5));
  const look: Formula = varying(cell.add(vec2((uv() as Formula).x.mul(0.242).add(0.004), (uv() as Formula).y.oneMinus().mul(0.484).add(0.008))));
  const sunX = dot(sunWay, seenRight);
  const sunY = dot(sunWay, seenUp);
  const sunOn: Formula = varying(vec2(sunX.mul(cos(turnBy)).add(sunY.mul(sin(turnBy))), sunY.mul(cos(turnBy)).sub(sunX.mul(sin(turnBy)))));
  const facts: Formula = varying(vec3(part, more.w, isJet));
  const sunny: Formula = varying(throughLeaves(puffAt));
  const size: Formula = varying(wide);
  const seen: Formula = texture(pictures.flying, look);
  // It gets thin from its edges, and it does not end in a hard line on the ground.
  const worn = facts.x.mul(0.34).mul(float(1).sub(facts.z));
  const near = smoothstep(mix(float(0.7), float(2.6), facts.z), mix(float(2.6), float(6), facts.z), positionWorld.sub(cameraPosition).length());
  const thick = clamp(seen.r.sub(worn).div(max(float(1).sub(worn), 0.1)), 0, 1).mul(facts.y).mul(smoothstep(1, mix(float(0.35), float(0.7), facts.z), facts.x)).mul(mix(smoothstep(0, 0.35, positionWorld.y.div(max(size, 0.1))), smoothstep(0, 0.22, positionWorld.y), facts.z)).mul(near);
  const bend = seen.yz.mul(2).sub(1);
  const sideways = dot(bend, sunOn);
  const towards = pow(max(dot(normalize(positionWorld.sub(cameraPosition)), sunWay), 0), 3);
  const dust: Formula = vec3(0.60, 0.44, 0.275);
  // Fine earth is light and lets light through, and a crumb is dark.
  const dirt: Formula = mix(vec3(0.34, 0.245, 0.15), vec3(0.10, 0.068, 0.042), smoothstep(0.55, 0.95, seen.r));
  const puffLight = mix(dust, dirt, facts.z).mul(
    sunlight.mul(sunny.mul(0.9).add(0.1)).mul(clamp(sideways.mul(0.85).add(0.34), 0.03, 1.2)).mul(mix(float(0.5), float(1.15), facts.z)).add(sunlight.mul(towards).mul(sunny).mul(0.35)).add(vec3(0.44, 0.47, 0.43)),
  );
  const puffPaint = paint(puffLight, { alpha: thick });
  puffPaint.positionNode = puffAt;
  const puffMesh = new THREE.Mesh(puffs.geometry, puffPaint);
  puffMesh.renderOrder = 8;

  // ---- Lumps of mud. more: size, how fast it turns, when it comes down, a number of its own.
  const lumps = trail(lumpShape(), LUMPS);
  const flown = min(age, more.z);
  const rolled = max(age.sub(more.z), 0);
  const slide = float(1).sub(exp(rolled.mul(-5))).div(5).mul(0.55);
  const lumpAt = vec3(
    from.x.add(way.x.mul(flown.add(slide))),
    max(from.y.add(way.y.mul(flown)).sub(flown.mul(flown).mul(GRAVITY / 2)), more.x.mul(0.3)).add(max(sin(min(rolled.mul(9), 3.1416)), 0).mul(0.09)),
    from.z.add(way.z.mul(flown.add(slide))),
  );
  const lumpTurn = more.y.mul(flown.add(slide.mul(2))).add(more.w.mul(6));
  const tip = (v: Formula): Formula => spin(spin(v, more.w.mul(17)).xzy, lumpTurn).xzy;
  // Right before the eye a lump would be a rock.
  const lumpSize = more.x.mul(smoothstep(1, 0.86, part)).mul(there).mul(smoothstep(0.8, 3.6, lumpAt.sub(cameraPosition).length()));
  const lumpOwn: Formula = varying(more.w);
  const lumpSide: Formula = varying(corner);
  const lumpColor = mudColor((texture(pictures.mud, lumpSide.xz.mul(0.18).add(vec2(lumpSide.y.mul(0.11), lumpOwn))) as Formula).rgb);
  const lumpNormal: Formula = normalize(varying(tip(attribute('normal', 'vec3'))));
  const lumpPaint = paint(lit({ color: lumpColor.mul(0.72), normal: lumpNormal, sun: sunHere(), open: lumpNormal.y.mul(0.3).add(0.7) }));
  lumpPaint.positionNode = tip(corner).mul(lumpSize).add(lumpAt);
  const lumpMesh = new THREE.Mesh(lumps.geometry, lumpPaint);
  lumpMesh.castShadow = true;
  lumpMesh.layers.enable(1);

  // ---- Leaves. more: size, a number of its own, when it comes down.
  const blade = new THREE.BufferGeometry();
  blade.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -1, 0.42, 0.2, -0.1, 0, 0, 1, -0.42, 0.2, -0.1], 3));
  blade.setIndex([0, 2, 1, 0, 3, 2]);
  const leaves = trail(blade, LEAVES);
  const falling = min(age, more.z);
  const swing = vec2(sin(falling.mul(2.9).add(more.y.mul(40))), cos(falling.mul(2.3).add(more.y.mul(70)))).mul(0.34).mul(smoothstep(0, 0.8, falling));
  const stop = float(1).sub(exp(falling.mul(-1.9))).div(1.9);
  const leafPlace = vec3(from.x.add(way.x.mul(stop)).add(swing.x).add(falling.mul(0.25)), max(from.y.add(way.y.mul(stop)).sub(falling.mul(falling).div(falling.add(0.8)).mul(1.25)), 0.03), from.z.add(way.z.mul(stop)).add(swing.y));
  const leafTurn = falling.mul(more.y.mul(5).sub(2.5)).add(more.y.mul(90));
  const leafTip = sin(falling.mul(4.1).add(more.y.mul(60))).mul(smoothstep(0, 0.25, more.z.sub(age))).mul(1.2);
  const flutter = (v: Formula): Formula => spin(vec3(v.x, v.y.mul(cos(leafTip)).sub(v.z.mul(sin(leafTip))), v.y.mul(sin(leafTip)).add(v.z.mul(cos(leafTip)))), leafTurn);
  const leafOwn: Formula = varying(more.y);
  const leafColor = mix(vec3(0.12, 0.24, 0.02), vec3(0.4, 0.33, 0.035), smoothstep(0.45, 0.6, leafOwn));
  const leafPaint = paint(lit({ color: leafColor, normal: normalize(varying(flutter(vec3(0, 1, 0)))), sun: sunHere(), through: vec3(0.5), gloss: float(0.25), polish: float(16) }), { double: true });
  leafPaint.positionNode = flutter(corner.mul(more.x).mul(there).mul(smoothstep(1, 0.9, part)).mul(smoothstep(1, 3.5, leafPlace.sub(cameraPosition).length()))).add(leafPlace);
  const leafMesh = new THREE.Mesh(leaves.geometry, leafPaint);

  // ---- Craters. more: size, how they are turned.
  const plate = new THREE.BufferGeometry();
  plate.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
  plate.setIndex([0, 2, 1, 0, 3, 2]);
  const craters = trail(plate, CRATERS);
  const opened = smoothstep(0, 0.12, age).mul(0.35).add(0.65);
  const craterTurn: Formula = varying(more.y);
  const craterLook: Formula = varying(vec2(corner.x.mul(0.2475).add(0.75), corner.z.mul(0.495).add(0.5)));
  const craterSeen: Formula = texture(pictures.flying, craterLook);
  const pit: Formula = varying(corner.xz);
  const craterBend = craterSeen.yz.mul(2).sub(1);
  const craterNormal = normalize(spin(vec3(craterBend.x.mul(1.25), 1, craterBend.y.mul(-1.25)), craterTurn));
  const craterColor = mudColor((texture(pictures.mud, positionWorld.xz.mul(0.37)) as Formula).rgb).mul(smoothstep(0, 0.5, pit.length()).mul(0.42).add(0.46));
  const craterAlpha = smoothstep(0.2, 0.7, craterSeen.r).mul(smoothstep(1, 0.8, varying(part) as Formula)).mul(varying(more.z) as Formula);
  const craterPaint = paint(lit({ color: craterColor, normal: craterNormal, sun: sunHere(), open: smoothstep(-0.1, 0.5, pit.length()).mul(0.5).add(0.5) }), { alpha: craterAlpha });
  craterPaint.positionNode = spin(corner.mul(more.x).mul(opened).mul(there), more.y).add(vec3(from.x, 0.008, from.z));
  const craterMesh = new THREE.Mesh(craters.geometry, craterPaint);
  craterMesh.renderOrder = 4;

  // ---- Birds: a body of two triangles and two wings. more: size, a number of its own.
  const bird = new THREE.BufferGeometry();
  // x is how far out on the wing, z forward.
  bird.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.55, 0.09, 0, 0.1, 0, 0, -0.75, -0.09, 0, 0.1, 0, 0, 0.25, 0, 0, -0.15, 0.55, 0, 0.12, 0.5, 0, -0.2, 1.15, 0, -0.18, -0.55, 0, 0.12, -0.5, 0, -0.2, -1.15, 0, -0.18], 3));
  bird.setIndex([0, 1, 2, 0, 2, 3, 4, 6, 5, 6, 7, 5, 6, 8, 7, 4, 5, 9, 9, 5, 10, 9, 10, 11]);
  const birds = trail(bird, BIRDS);
  const beat = sin(age.mul(more.y.mul(5).add(17)).add(more.y.mul(50)));
  const out = abs(corner.x);
  const winged = vec3(corner.x.mul(float(1).sub(abs(beat).mul(0.22))), out.mul(beat).mul(0.75).sub(max(out.sub(0.5), 0).mul(beat).mul(0.5)), corner.z);
  const flat = normalize(way.xz);
  const birdPoint = vec3(winged.x.mul(flat.y).add(winged.z.mul(flat.x)), winged.y.add(winged.z.mul(0.25)), winged.z.mul(flat.y).sub(winged.x.mul(flat.x)));
  const birdAt = from.xyz.add(way.xyz.mul(age)).add(vec3(sin(age.mul(1.7).add(more.y.mul(30))).mul(0.5), sin(age.mul(2.3).add(more.y.mul(20))).mul(0.3).add(beat.mul(0.05)), 0));
  const birdPaint = paint(lit({ color: vec3(0.8, 0.8, 0.76), normal: vec3(0, 1, 0), sun: float(0.85) }), { double: true });
  birdPaint.positionNode = birdPoint.mul(more.x).mul(there).mul(smoothstep(0, 0.1, part)).add(birdAt);
  const birdMesh = new THREE.Mesh(birds.geometry, birdPaint);

  const object = new THREE.Group();
  const parts: [Trail, THREE.Mesh][] = [
    [craters, craterMesh],
    [puffs, puffMesh],
    [lumps, lumpMesh],
    [leaves, leafMesh],
    [birds, birdMesh],
  ];
  for (const [, mesh] of parts) {
    mesh.frustumCulled = false;
    object.add(mesh);
  }

  // ---- What starts when. Ways are in metres, times in seconds.
  const puff = (x: number, y: number, z: number, vx: number, vy: number, vz: number, small: number, large: number, long: number, thickness: number) => puffs.add(x, y, z, vx, vy, vz, long, small, large, Math.floor(roll() * 3) + roll() * 0.999, thickness);
  const fountain = (x: number, z: number, vx: number, vz: number, wideness: number, high: number, long: number) => puffs.add(x, 0, z, vx, 0, vz, long, wideness, high, 3 + roll() * 0.999, 1);
  const lump = (x: number, y: number, z: number, vx: number, vy: number, vz: number, s: number) => {
    const down = (vy + Math.sqrt(vy * vy + 2 * GRAVITY * y)) / GRAVITY;
    lumps.add(x, y, z, vx, vy, vz, down + 2.5 + roll() * 2, s, 4 + roll() * 12, down, roll());
  };
  const leaf = (x: number, y: number, z: number, vx: number, vy: number, vz: number) => {
    // About as long as it takes to sink to the ground.
    const down = 0.8 + Math.max(0, y + vy / 1.9) / 1.15;
    leaves.add(x, y, z, vx, vy, vz, down + 4, 0.055 + roll() * 0.06, roll(), down, 0);
  };
  const flock = (x: number, z: number) => {
    if (time - birdsAt < BIRDS_REST) return;
    birdsAt = time;
    // Out of the trees behind this place, seen from the middle, and away over the clearing.
    for (let side = 0; side < 2; side += 1) {
      const angle = Math.atan2(x, z) + roll() * 6.283;
      const [tx, tz] = [Math.sin(angle) * 27, Math.cos(angle) * 27];
      const course = angle + Math.PI + (roll() - 0.5) * 1.6;
      for (let i = 0; i < 7; i += 1) {
        const go = course + (roll() - 0.5) * 0.6;
        const speed = 5.5 + roll() * 2.5;
        birds.add(tx + (roll() - 0.5) * 7, 3 + roll() * 4, tz + (roll() - 0.5) * 7, Math.sin(go) * speed, 1.5 + roll() * 1.3, Math.cos(go) * speed, 7, 0.34 + roll() * 0.1, roll(), 0, 0);
      }
    }
  };

  /** The ground bursts open: fountains, a ring of dust that runs outwards, and lumps in all directions. */
  const erupt = (x: number, z: number, much: number) => {
    const start = roll() * 7;
    const jets = Math.round(5 + 4 * much);
    for (let i = 0; i < jets; i += 1) {
      const angle = start + (i / jets) * 6.283 + roll() * 0.5;
      const far = (0.35 + roll() * 0.8) * much;
      fountain(x + Math.sin(angle) * far, z + Math.cos(angle) * far, Math.sin(angle) * 1.6, Math.cos(angle) * 1.6, (1.5 + roll() * 0.9) * much, (2.0 + roll() * 1.7) * much, 0.75 + roll() * 0.35);
    }
    for (let i = 0; i < 17; i += 1) {
      const angle = start + (i / 17) * 6.283 + roll() * 0.3;
      const speed = (4.2 + roll() * 3.6) * much;
      puff(x + Math.sin(angle) * 0.9, 0.35, z + Math.cos(angle) * 0.9, Math.sin(angle) * speed, 0.5 + roll() * 0.7, Math.cos(angle) * speed, 0.9 * much, (2.7 + roll() * 1.5) * much, 2.1 + roll() * 1.9, 0.62);
    }
    for (let i = 0; i < 7; i += 1) {
      const angle = roll() * 7;
      puff(x + Math.sin(angle) * 0.5, 0.5, z + Math.cos(angle) * 0.5, Math.sin(angle) * 2.2, 2.2 + roll() * 3.6 * much, Math.cos(angle) * 2.2, 1.0 * much, (2.6 + roll() * 1.5) * much, 2.6 + roll() * 1.9, 0.5);
    }
    for (let i = 0; i < 58 * much; i += 1) {
      const angle = roll() * 7;
      const speed = 1.2 + roll() * 6.5;
      lump(x + Math.sin(angle) * 0.7, 0.15, z + Math.cos(angle) * 0.7, Math.sin(angle) * speed, 2.5 + roll() * 7.5 * much, Math.cos(angle) * speed, 0.03 + 0.15 * roll() ** 3.2);
    }
    for (let i = 0; i < 9; i += 1) {
      const angle = roll() * 7;
      leaf(x + Math.sin(angle) * 1.6, 0.3, z + Math.cos(angle) * 1.6, Math.sin(angle) * 3, 3 + roll() * 5, Math.cos(angle) * 3);
    }
  };

  return {
    object,
    step(dt) {
      time += dt;
      now.value = time;
      for (const [list, mesh] of parts) mesh.visible = list.until > time;
    },
    clear() {
      for (const [list] of parts) list.clear();
      birdsAt = -99;
    },
    happen(what, x, y, z, much) {
      if (what === EVENT.slam) {
        erupt(x, z, 0.72 + 0.32 * much);
        if (much > 0.5) {
          craters.add(x, 0, z, 0, 0, 0, 26, 2.3 + 0.5 * much, roll() * 7, 1, 0);
          flock(x, z);
        }
      } else if (what === EVENT.burst) {
        erupt(x, z, 1.25);
        craters.add(x, 0, z, 0, 0, 0, 30, 3.3, roll() * 7, 1, 0);
        flock(x, z);
      } else if (what === EVENT.land) {
        if (much < 2.5) return;
        const hard = Math.min(1, (much - 2.5) / 9);
        for (let i = 0; i < 1 + hard * 3; i += 1) {
          const angle = roll() * 7;
          const speed = 0.6 + hard * 2.4;
          puff(x, 0.2, z, Math.sin(angle) * speed, 0.4 + roll() * hard, Math.cos(angle) * speed, 0.45, 1.1 + hard * 1.1, 0.9 + roll() * 0.9, 0.3 + 0.3 * hard);
        }
        for (let i = 0; i < hard * 6; i += 1) {
          const angle = roll() * 7;
          lump(x, 0.1, z, Math.sin(angle) * 2.4, 1.5 + roll() * 3, Math.cos(angle) * 2.4, 0.02 + roll() * 0.045);
        }
      } else if (what === EVENT.hit) {
        for (let i = 0; i < 2; i += 1) puff(x, y, z, (roll() - 0.5) * 3, 0.6 + roll(), (roll() - 0.5) * 3, 0.3, 0.9 + 0.5 * much, 0.55 + roll() * 0.4, 0.42);
        for (let i = 0; i < 2 + much * 3; i += 1) lump(x, y, z, (roll() - 0.5) * 6, 1.5 + roll() * 3.5, (roll() - 0.5) * 6, 0.014 + roll() * 0.026);
      } else if (what === EVENT.step) {
        if (much < 0.35) return;
        puff(x, 0.15, z, (roll() - 0.5) * 1.4, 0.3, (roll() - 0.5) * 1.4, 0.35, 0.8 + much * 0.6, 0.8 + roll() * 0.5, 0.2 + 0.2 * much);
        for (let i = 0; i < much * 2.5; i += 1) lump(x, 0.05, z, (roll() - 0.5) * 3, 1 + roll() * 2, (roll() - 0.5) * 3, 0.015 + roll() * 0.03);
      } else if (what === EVENT.roar) {
        for (let i = 0; i < 12; i += 1) {
          const angle = (i / 12) * 6.283 + roll() * 0.4;
          puff(x + Math.sin(angle) * 1.3, 0.2, z + Math.cos(angle) * 1.3, Math.sin(angle) * 5.5, 0.3, Math.cos(angle) * 5.5, 0.6, 1.9, 1.1 + roll() * 0.7, 0.26);
        }
        // The trees shake.
        for (let i = 0; i < 26; i += 1) leaf(x + (roll() - 0.5) * 17, 4.5 + roll() * 3.5, z + (roll() - 0.5) * 17, 0, 0, 0);
        flock(x, z);
      } else if (what === EVENT.beat || what === EVENT.tug) {
        for (let i = 0; i < 2; i += 1) puff(x, y, z, (roll() - 0.5) * 2, 0.3, (roll() - 0.5) * 2, 0.2, 0.7, 0.5 + roll() * 0.3, 0.3);
      }
    },
  };
}

