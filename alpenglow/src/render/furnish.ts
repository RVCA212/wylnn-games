/**
 * What people have put along a run: the gates to ride through, poles and nets at the edge of the piste, the
 * start and the finish, and huts. Everything stands still, so it is built once for each run, in a few long
 * pieces that are only drawn when they are in the picture.
 */
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, clamp, dot, float, fract, fwidth, max, min, mix, normalize, positionGeometry, positionLocal, positionWorld, pow, sin, smoothstep, step, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { add, addScaled, normalize as unit, scale, vec, type Vec3 } from '../math/vec';
import { mix as blend } from '../math/numbers';
import { groundAt, heightAt, type Ground, type Spot } from '../world/ground';
import { BEFORE, RUN_OUT, gateHalfOf, type Grade } from '../world/runs';
import { SNOW, bounce, clock, develop, inAir, lightAt, lightMap, lightUv, lit, openSky, ownShadow, paint, skylight, sunWay, sunlight, type Formula } from './look';
import { Shapes, type Patch } from './shapes';
import type { Rest } from './rest';

const START: Patch = [0, 2, 1024, 126];
const FINISH: Patch = [0, 129, 1024, 255];
const BLUE_FLAG: Patch = [2, 258, 126, 638];
const ORANGE_FLAG: Patch = [258, 258, 382, 638];
const WHITE_FLAG: Patch = [386, 258, 510, 638];
const YELLOW_FLAG: Patch = [130, 258, 254, 638];
const SIGNS: Record<Grade, Patch> = { blue: [514, 258, 638, 382], red: [642, 258, 766, 382], black: [770, 258, 894, 382] };
const BOARDS: readonly Patch[] = [[512, 386, 1024, 446], [512, 450, 1024, 510], [512, 514, 1024, 574], [512, 578, 1024, 638]];
/** A net has its own pattern: this place of the picture stands for it. */
const NET_AT = 760;

/** Metres down the valley that go into one mesh. All of it together is not much: what costs time is every single mesh. */
const LENGTH = 420;

export interface Furniture {
  object: THREE.Group;
  /** Which gate comes next, from 0. */
  gate(next: number): void;
  dispose(): void;
}

export interface FurnitureLook {
  things: THREE.Material;
  shade: THREE.Material;
  next: { value: number };
}

export function createFurnitureLook(signs: THREE.Texture): FurnitureLook {
  const next = uniform(1);
  const more: Formula = attribute('more', 'vec4');
  const tint: Formula = attribute('color', 'vec4');
  const at: Formula = positionWorld;
  const gate = tint.w.mul(255).add(0.5).floor();
  // The gate that comes next has yellow flags: its part of the picture lies beside the blue one.
  const now = step(gate.sub(next).abs(), 0.3).mul(step(0.5, gate));
  const picture = pow(texture(signs, more.xy.add(vec2(now.mul(128 / 1024), 0))).rgb, vec3(2.2));
  const own = tint.rgb.mul(picture).mul(255 / 235);
  const flat: Formula = normalize((attribute('normal', 'vec4') as Formula).xyz);
  // A flag has folds that run through it, and what one sees is always the side that looks to the eye.
  const fold = sin(clock.mul(5.2).add(at.x.mul(1.9)).add(at.y.mul(2.3)).sub(more.z.mul(4.2)).add(at.z.mul(0.9)));
  const eye = normalize(cameraPosition.sub(at));
  const loose = flat.add(vec3(fold.mul(0.32), fold.mul(0.2), 0).mul(min(more.z, 1)));
  const normal = normalize(loose.mul(step(0, dot(flat, eye)).mul(2).sub(1)));
  const sunny = lightAt(at, more.w).r.mul(ownShadow());
  const cloth = step(0.001, more.z).max(step(more.z, -0.001));
  let light: Formula = lit({ color: own, normal, sun: sunny, sky: openSky(normal), through: cloth.mul(0.55) });
  light = light.add(own.mul(bounce).mul(0.12));

  // Nets are only threads: near the eye one sees them, far away they are a veil.
  const net = step(NET_AT / 768, more.y);
  const mesh = vec2(more.x.mul(1024).add(more.y.mul(768)), more.x.mul(1024).sub(more.y.mul(768))).mul(1);
  const soft = max(fwidth(mesh.x), fwidth(mesh.y));
  const thread = (value: Formula): Formula => smoothstep(float(0.09).add(soft), 0.02, fract(value).sub(0.5).abs());
  const veil = mix(max(thread(mesh.x), thread(mesh.y)), float(0.3), smoothstep(0.25, 0.7, soft));
  const things = paint(light, { alpha: mix(float(1), clamp(veil, 0, 1), net), cutout: true, double: true });
  const push = sin(clock.mul(5.2).add(positionGeometry.x.mul(1.9)).add(positionGeometry.y.mul(2.3)).sub(more.z.mul(4.2)).add(positionGeometry.z.mul(0.9)));
  things.positionNode = positionLocal.add(flat.mul(push).mul(max(more.z, 0)).mul(0.09));

  // The shade on the snow: where it falls, there is only the light of the sky, and where it is weak, some of the sun as well. The
  // darker of the two colors stays, so shade on shade is no darker.
  const strength: Formula = attribute('strength', 'float');
  const fromSun = sunlight.mul(max(sunWay.z.mul(0.95).add(sunWay.y.mul(0.31)), 0.05)).mul(1.1);
  const onSnow = skylight.mul((lightMap as Formula).sample(lightUv(at)).g).mul(0.93).add(fromSun.mul(float(1).sub(strength)));
  const shade = new THREE.MeshBasicNodeMaterial();
  shade.fragmentNode = vec4(develop(inAir(SNOW.mul(onSnow), at)), 1);
  shade.transparent = true;
  shade.depthWrite = false;
  shade.side = THREE.DoubleSide;
  shade.blending = THREE.CustomBlending;
  shade.blendEquation = THREE.MinEquation;
  shade.blendSrc = THREE.OneFactor;
  shade.blendDst = THREE.OneFactor;
  shade.polygonOffset = true;
  shade.polygonOffsetFactor = -3;
  shade.polygonOffsetUnits = -12;
  return { things, shade, next: next as unknown as { value: number } };
}

/** A shadow that is longer than this many metres is so faint that it can be left out. */
const LONGEST_SHADE = 44;
const spot: Spot = { z: 0, gx: 0, gy: 0 };

/** How far along the light a place is from the snow, in metres, or -1 when the light goes past the mountain. */
function toSnow(ground: Ground, at: Vec3, sun: Vec3): number {
  let far = 0;
  for (let k = 0; k < 4; k += 1) {
    groundAt(ground, at.x - sun.x * far, at.y - sun.y * far, spot);
    const over = at.z - sun.z * far - spot.z;
    if (over < 0.02 && k === 0) return 0;
    // How fast the light comes nearer to the snow here. Where the land falls away as steeply as the light, it never does.
    const nearer = sun.z - spot.gx * sun.x - spot.gy * sun.y;
    if (nearer < 0.05) return -1;
    far = Math.max(0, far + over / nearer);
    if (far > LONGEST_SHADE) return -1;
    if (Math.abs(over) < 0.03) break;
  }
  return far;
}

/** The same mesh, thrown down on the snow by the sun. */
async function shadeOf(geometry: THREE.BufferGeometry, ground: Ground, sun: Vec3, rest: Rest): Promise<THREE.BufferGeometry> {
  const from = geometry.getAttribute('position');
  const more = geometry.getAttribute('more');
  const position = new Float32Array(from.count * 3);
  const strength = new Float32Array(from.count);
  const lost = new Uint8Array(from.count);
  for (let i = 0; i < from.count; i += 1) {
    if (i % 256 === 255) await rest();
    const at = vec(from.getX(i), from.getY(i), from.getZ(i));
    const far = toSnow(ground, at, sun);
    if (far < 0) lost[i] = 1;
    const [x, y] = [at.x - sun.x * far, at.y - sun.y * far];
    position.set([x, y, heightAt(ground, x, y) + 0.035], i * 3);
    // It gets softer with the distance, and is gone before the longest one ends.
    const near = Math.min(1, Math.max(0, (LONGEST_SHADE - far) / 16));
    strength[i] = (more.getY(i) * 768 >= NET_AT ? 0.36 : Math.min(1, Math.max(0.55, 1.05 - far * 0.022))) * near;
  }
  const index: number[] = [];
  const all = geometry.getIndex()!;
  for (let i = 0; i < all.count; i += 3) {
    const [a, b, c] = [all.getX(i), all.getX(i + 1), all.getX(i + 2)];
    if (!lost[a] && !lost[b] && !lost[c]) index.push(a, b, c);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('strength', new THREE.BufferAttribute(strength, 1));
  out.setIndex(index);
  out.computeBoundingSphere();
  return out;
}

/** Someone who puts things on the snow of a run. */
class Worker {
  private readonly lengths = new Map<number, Shapes>();

  constructor(readonly ground: Ground) {}

  /** The mesh for the things round this place. */
  near(at: number): Shapes {
    const key = Math.floor((at + BEFORE) / LENGTH);
    let shapes = this.lengths.get(key);
    if (!shapes) {
      shapes = new Shapes((place) => place.z - heightAt(this.ground, place.x, place.y));
      this.lengths.set(key, shapes);
    }
    return shapes;
  }

  /** A place on the snow, `side` metres beside the middle of the piste. */
  spot(at: number, side: number, up = 0): Vec3 {
    const x = this.ground.course.way(at) + side;
    return vec(x, at, heightAt(this.ground, x, at) + up);
  }

  all(): Shapes[] {
    return [...this.lengths.values()].filter((shapes) => !shapes.empty);
  }
}

/** A tall flag on its pole, as beside the gates. `hand` is the side to which the cloth hangs. */
function flag(work: Worker, at: number, side: number, hand: number, patch: Patch, { gate = 0, high = 2.75, wide = 0.66 }: { gate?: number; high?: number; wide?: number } = {}): void {
  const shapes = work.near(at);
  const foot = work.spot(at, side, -0.1);
  const lean = vec(0.02 * hand, 0, 1);
  const on = (up: number): Vec3 => addScaled(foot, lean, up);
  shapes.pole(on(0), on(0.62), 0.07, 0.055, { color: '#ffc928' }, 8);
  shapes.pole(on(0.6), on(high + 0.12), 0.026, 0.015, { color: '#20242e' }, 6);
  const [low, top] = [0.72, high];
  shapes.cloth(
    // The upper edge is round, like a feather.
    (u, v) => add(on(blend(top - 0.02 - 0.34 * u * u, low + 0.05 * u, v)), vec(hand * (0.03 + u * wide), 0, 0)),
    vec(0, -1, 0),
    { patch: hand > 0 ? patch : [patch[2], patch[1], patch[0], patch[3]], gate, wave: 1 },
  );
}

/**
 * Nets between slim poles, along the piste. `foot` is the place on the snow after so many metres, `inside` the way to
 * the piste, and `hand` is 1 when one who reads the boards from there has the end of the net at their right.
 */
function net(work: Worker, foot: (along: number) => Vec3, from: number, to: number, inside: Vec3, hand: 1 | -1, boards = false): void {
  const step = 3.4;
  const count = Math.max(1, Math.round((to - from) / step));
  const color = '#e2451f';
  const places = Array.from({ length: count + 1 }, (_, i) => foot(from + ((to - from) * i) / count));
  const over = (at: Vec3, up: number): Vec3 => add(at, vec(0, 0, up));
  for (let i = 0; i <= count; i += 1) {
    const here = places[i]!;
    const shapes = work.near(here.y);
    shapes.pole(here, over(here, 1.78), 0.024, 0.02, { color: i % 2 ? '#e8ecf2' : '#c9321d' }, 5);
    if (i === count) break;
    const other = places[i + 1]!;
    // The threads are 12 centimetres apart: the picture's place counts them.
    const wide = step / 0.17;
    shapes.quad(over(here, 1.64), over(other, 1.64), over(here, 0.2), over(other, 0.2), { color, patch: [i * wide, NET_AT, (i + 1) * wide, NET_AT + 1.44 / 0.17] }, inside);
    if (!boards || i % 3 !== 1) continue;
    const patch = BOARDS[((i - 1) / 3) & 3]!;
    const near = scale(inside, 0.05);
    const [p, q] = hand > 0 ? [here, other] : [other, here];
    shapes.quad(add(over(p, 1), near), add(over(q, 1), near), add(over(p, 0.38), near), add(over(q, 0.38), near), { patch }, inside);
  }
}

/** The slim poles that show the edge of the piste, some of them with the sign of the run. */
function edges(work: Worker): void {
  const { course } = work.ground;
  const { plan } = course;
  let count = 0;
  for (let at = 48; at < plan.long - 26; at += 31) {
    count += 1;
    for (const hand of [-1, 1]) {
      const side = hand * (course.wide(at) + 1.1);
      const foot = work.spot(at, side, -0.1);
      const shapes = work.near(at);
      const on = (up: number): Vec3 => add(foot, vec(0, 0, up));
      const bands = ['#1b1e26', '#c8301c', '#1b1e26', '#c8301c', '#1b1e26'];
      bands.forEach((color, i) => shapes.pole(on((i * 1.9) / bands.length), on(((i + 1) * 1.9) / bands.length), 0.032, 0.03, { color }, 6, i === bands.length - 1));
      if (count % 4 !== (hand > 0 ? 1 : 3)) continue;
      const middle = add(on(1.62), vec(0, -0.05, 0));
      disc(shapes, middle, 0.27, SIGNS[plan.grade]);
    }
  }
}

/** A round sign that one sees on the way down. */
function disc(shapes: Shapes, middle: Vec3, radius: number, patch: Patch): void {
  const [left, top, right, low] = patch;
  const facing = vec(0, -1, 0);
  const center = shapes.corner(middle, facing, {}, (left + right) / 2, (top + low) / 2, 0);
  const first = center + 1;
  for (let i = 0; i <= 18; i += 1) {
    const angle = (i / 18) * Math.PI * 2;
    const [x, z] = [Math.cos(angle), Math.sin(angle)];
    shapes.corner(add(middle, vec(x * radius, 0, z * radius)), facing, {}, (left + right) / 2 + (x * (right - left)) / 2.05, (top + low) / 2 - (z * (low - top)) / 2.05, 0);
  }
  for (let i = 0; i < 18; i += 1) shapes.triangle(center, first + i, first + i + 1);
}

/** The band over the start, between two towers. It stands behind the one who films, so that nothing hides the valley. */
function startGate(work: Worker): void {
  const at = -9.5;
  const shapes = work.near(at);
  const half = 4.6;
  const high = 4.1;
  const [left, right] = [work.spot(at, -half, -0.2), work.spot(at, half, -0.2)];
  const top = Math.max(left.z, right.z) + high;
  for (const foot of [left, right]) {
    // A tower of four tubes with a cushion at its foot.
    for (const [x, y] of [[-0.16, -0.16], [0.16, -0.16], [0.16, 0.16], [-0.16, 0.16]] as const) shapes.pole(add(foot, vec(x, y, 0)), vec(foot.x + x, foot.y + y, top + 0.5), 0.034, 0.034, { color: '#c6ccd8' }, 6);
    for (let z = foot.z + 1.8; z < top + 0.4; z += 0.52) {
      shapes.pole(vec(foot.x - 0.16, foot.y - 0.16, z), vec(foot.x + 0.16, foot.y - 0.16, z + 0.4), 0.018, 0.018, { color: '#aab2c2' }, 4, false);
      shapes.pole(vec(foot.x + 0.16, foot.y + 0.16, z), vec(foot.x - 0.16, foot.y + 0.16, z + 0.4), 0.018, 0.018, { color: '#aab2c2' }, 4, false);
    }
    shapes.pole(foot, add(foot, vec(0, 0, 1.75)), 0.36, 0.33, { color: '#1236c0' }, 12);
    shapes.pole(add(foot, vec(0, 0, 1.2)), add(foot, vec(0, 0, 1.42)), 0.372, 0.365, { color: '#ffd92e' }, 12, false);
  }
  const [a, b] = [vec(left.x + 0.1, at - 0.24, top + 0.42), vec(right.x - 0.1, at - 0.24, top + 0.42)];
  const down = vec(0, 0, -1.16);
  shapes.quad(a, b, add(a, down), add(b, down), { patch: START }, vec(0, -1, 0));
  // From the front it can be read as well.
  const deep = vec(0, 0.48, 0);
  shapes.quad(add(b, deep), add(a, deep), add(add(b, deep), down), add(add(a, deep), down), { patch: START }, vec(0, 1, 0));
  shapes.quad(add(a, deep), add(b, deep), a, b, { color: '#eef3fb' }, vec(0, 0, 1));
}

/** The arch at the end: a hose full of air. */
function finishArch(work: Worker): void {
  const { course } = work.ground;
  const at = course.plan.long;
  const shapes = work.near(at);
  // Its feet stand where the nets come together: there is no way past it.
  const half = course.wide(at) + 0.7;
  const [left, right] = [work.spot(at, -half, -0.3), work.spot(at, half, -0.3)];
  const top = Math.max(left.z, right.z) + 6.6;
  const path: Vec3[] = [];
  const corner = 1.9;
  for (let i = 0; i <= 5; i += 1) path.push(vec(left.x, at, blend(left.z, top - corner, i / 5)));
  for (let i = 1; i <= 6; i += 1) {
    const angle = (i / 6) * (Math.PI / 2);
    path.push(vec(left.x + corner * (1 - Math.cos(angle)), at, top - corner + corner * Math.sin(angle)));
  }
  for (let i = 1; i <= 6; i += 1) path.push(vec(blend(left.x + corner, right.x - corner, i / 6), at, top));
  for (let i = 1; i <= 6; i += 1) {
    const angle = (i / 6) * (Math.PI / 2);
    path.push(vec(right.x - corner * (1 - Math.sin(angle)), at, top - corner + corner * Math.cos(angle)));
  }
  for (let i = 1; i <= 5; i += 1) path.push(vec(right.x, at, blend(top - corner, right.z, i / 5)));
  const pieces = path.length - 1;
  shapes.hose(path, 0.72, (piece) => (piece < 1 || piece >= pieces - 1 ? '#ffd92e' : piece < 3 || piece >= pieces - 3 || (piece + 1) % 4 ? '#1236c0' : '#eef3fb'), 14);
  const middle = (left.x + right.x) / 2;
  const [a, b] = [vec(middle - 6.9, at, top - 0.62), vec(middle + 6.9, at, top - 0.62)];
  const down = vec(0, 0, -1.7);
  for (const [y, p, q] of [[-0.1, a, b], [0.1, b, a]] as const) {
    const off = vec(0, y, 0);
    shapes.quad(add(p, off), add(q, off), add(add(p, off), down), add(add(q, off), down), { patch: FINISH }, vec(0, Math.sign(y), 0));
  }
}

/** A hut of dark wood under a thick roof of snow. `turn` is where its front looks, in degrees to the right of up the hill. */
function hut(work: Worker, at: number, side: number, turn: number, size = 1): void {
  const shapes = work.near(at);
  const foot = work.spot(at, side, -0.4);
  const angle = (turn * Math.PI) / 180;
  const front = vec(Math.sin(angle), -Math.cos(angle), 0);
  const right = vec(Math.cos(angle), Math.sin(angle), 0);
  const [wide, deep, wall, ridge] = [4.6 * size, 3.7 * size, 3.4 * size, 2.3 * size];
  const p = (r: number, f: number, z: number): Vec3 => add(add(foot, scale(right, r)), add(scale(front, f), vec(0, 0, z)));
  // Stone below, boards above.
  shapes.box(p(0, 0, 0.55 * size), scale(right, wide + 0.08), scale(front, deep + 0.08), vec(0, 0, 0.75 * size), { color: '#8d8a86' });
  shapes.box(p(0, 0, (1.2 * size + wall) / 2 + 0.3), scale(right, wide), scale(front, deep), vec(0, 0, (wall - 1.2 * size) / 2 + 0.35), { color: '#5d3a22' });
  // The gables look to the front and to the back.
  for (const way of [1, -1]) {
    const n = scale(front, way);
    const a = shapes.corner(p(-wide, deep * way, wall), n, { color: '#6a4428' }, 600, 700, 0);
    const b = shapes.corner(p(wide, deep * way, wall), n, { color: '#6a4428' }, 600, 700, 0);
    const c = shapes.corner(p(0, deep * way, wall + ridge), n, { color: '#7a5030' }, 600, 700, 0);
    shapes.triangle(a, b, c);
    // Windows with warm light, and a balcony.
    for (const x of [-0.56, 0, 0.56]) {
      const middle = p(wide * x, (deep + 0.03) * way, wall * 0.78);
      shapes.box(middle, scale(right, 0.5 * size), scale(n, 0.04), vec(0, 0, 0.62 * size), { color: '#f2ede2' });
      shapes.box(middle, scale(right, 0.4 * size), scale(n, 0.06), vec(0, 0, 0.52 * size), { color: '#ffb84d' });
    }
    shapes.box(p(0, (deep + 0.55) * way, wall * 0.52), scale(right, wide * 1.02), scale(front, 0.55), vec(0, 0, 0.07), { color: '#4a2d1a' });
    shapes.box(p(0, (deep + 1.06) * way, wall * 0.52 + 0.55 * size), scale(right, wide * 1.02), scale(front, 0.05), vec(0, 0, 0.42 * size), { color: '#6b4226' });
  }
  // The roof hangs over, and the snow on it is thick and round at the edges.
  const [over, long] = [1.05 * size, deep + 1.35 * size];
  for (const way of [1, -1]) {
    const down = unit(add(scale(right, way * wide), vec(0, 0, -ridge)));
    const up = unit(add(scale(right, way * ridge), vec(0, 0, wide)));
    const span = Math.hypot(wide, ridge) + over;
    const middle = addScaled(p(0, 0, wall + ridge + 0.05), down, span / 2);
    shapes.box(middle, scale(down, span / 2), scale(front, long), scale(up, 0.09), { color: '#3f2716' });
    const rows = 5;
    const thick = 0.5 * size;
    for (let i = 0; i < rows; i += 1) {
      const high = (s: number): number => 0.1 + thick * Math.min(1, (1 - s) * 7) ** 0.5;
      const [s, t] = [i / rows, (i + 1) / rows];
      const edge = (share: number, f: number, lift: number): Vec3 => add(addScaled(addScaled(p(0, 0, wall + ridge + 0.05), down, span * share * 1.015), up, lift), scale(front, f));
      const tilt = unit(add(up, scale(down, i === rows - 1 ? 0.9 : 0)));
      const snow = { color: '#fbfcff' };
      shapes.quad(edge(s, -long * 1.01, high(s)), edge(s, long * 1.01, high(s)), edge(t, -long * 1.01, high(t)), edge(t, long * 1.01, high(t)), snow, tilt);
      for (const end of [1, -1]) shapes.quad(edge(s, long * 1.01 * end, high(s)), edge(t, long * 1.01 * end, high(t)), edge(s, long * 1.01 * end, 0.02), edge(t, long * 1.01 * end, 0.02), snow, scale(front, end));
    }
  }
  const chimney = p(wide * 0.45, -deep * 0.35, wall + ridge * 0.9);
  shapes.box(chimney, scale(right, 0.34 * size), scale(front, 0.34 * size), vec(0, 0, 0.95 * size), { color: '#9a938b' });
  shapes.box(add(chimney, vec(0, 0, 1.08 * size)), scale(right, 0.42 * size), scale(front, 0.42 * size), vec(0, 0, 0.16 * size), { color: '#fbfcff' });
}

/** Builds everything that stands along a run. `sun` is the way to the sun. It takes a while, see `Rest`. */
export async function createFurniture(ground: Ground, look: FurnitureLook, sun: Vec3, rest: Rest = () => {}): Promise<Furniture> {
  const work = new Worker(ground);
  const { course } = ground;
  const { plan } = course;
  const { long } = plan;
  startGate(work);
  for (const [i, [at, side]] of plan.gates.entries()) {
    for (const hand of [-1, 1]) flag(work, at, side + hand * (gateHalfOf(plan) + 0.12), hand, BLUE_FLAG, { gate: i + 1 });
    await rest();
  }
  // Flags of all colors at the start, and beside the jumps that count.
  const wide = (at: number): number => course.wide(at);
  [[6, WHITE_FLAG], [15, ORANGE_FLAG], [24, WHITE_FLAG], [33, ORANGE_FLAG]].forEach(([at, patch]) => {
    for (const hand of [-1, 1]) flag(work, at as number, hand * (wide(at as number) + 0.9), hand, patch as Patch, { high: 3.5, wide: 0.78 });
  });
  for (const kicker of ground.kickers) {
    if (kicker.big < 0) continue;
    for (const hand of [-1, 1]) {
      flag(work, kicker.y - 0.4, kicker.x - course.way(kicker.y) + hand * (kicker.half + 1.5), hand, ORANGE_FLAG, { high: 3.1 });
      flag(work, kicker.y - kicker.long - 1, kicker.x - course.way(kicker.y) + hand * (kicker.half + 1.9), hand, WHITE_FLAG, { high: 2.6 });
    }
    await rest();
  }
  // On the left side the words go down the hill, on the right side up.
  for (const { hand, from, to, off, boards } of course.nets) {
    net(work, (at) => work.spot(at, hand * (wide(at) + off), -0.15), from, to, vec(-hand, 0, 0), hand > 0 ? -1 : 1, boards);
    await rest();
  }
  [-34, -20, -8, 10, 24].forEach((at, i) => {
    for (const hand of [-1, 1]) flag(work, long + at, hand * (wide(long + at) + 0.6), hand, [YELLOW_FLAG, WHITE_FLAG, ORANGE_FLAG][i % 3]!, { high: 3.5, wide: 0.78 });
  });
  // Nobody rides on into the wood behind the finish.
  const end = long + RUN_OUT;
  net(work, (side) => work.spot(end, side, -0.15), -wide(end) - 1.4, wide(end) + 1.4, vec(0, -1, 0), 1, true);
  await rest();
  edges(work);
  await rest();
  finishArch(work);
  for (const { at, side, turn, size } of plan.huts) {
    hut(work, at, side, turn, size);
    await rest();
  }

  const object = new THREE.Group();
  const made: THREE.BufferGeometry[] = [];
  for (const shapes of work.all()) {
    const geometry = shapes.build();
    const down = await shadeOf(geometry, ground, sun, rest);
    made.push(geometry, down);
    const things = new THREE.Mesh(geometry, look.things);
    const shade = new THREE.Mesh(down, look.shade);
    // Before the board's trail and the spray, after the snow.
    shade.renderOrder = 6;
    for (const mesh of [things, shade]) {
      mesh.matrixAutoUpdate = false;
      object.add(mesh);
    }
  }
  return {
    object,
    gate(next) {
      look.next.value = next + 1;
    },
    dispose() {
      for (const geometry of made) geometry.dispose();
    },
  };
}
