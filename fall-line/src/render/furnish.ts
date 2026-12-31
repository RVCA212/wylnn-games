/**
 * The little that people have put on the mountain: two posts at the start, flags at the ramps and at the finish, and the nets there.
 * Everything stands still, so it is built once for each slope, in a few long pieces that are only drawn when they are
 * in the picture. Only the wand at the start is a thing of its own.
 */
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, clamp, dot, float, fract, fwidth, max, min, mix, normalize, positionGeometry, positionLocal, positionWorld, pow, sin, smoothstep, step, texture, vec2, vec3, vec4 } from 'three/tsl';
import { UP, add, addScaled, scale, vec, type Vec3 } from '../math/vec';
import { mix as blend } from '../math/numbers';
import { groundAt, heightAt, type Ground, type Spot } from '../world/ground';
import { BEFORE, ROUND, RUN_OUT } from '../world/runs';
import { SNOW, bothSides, bounce, clock, develop, inAir, lightAt, lightMap, lightUv, lit, openSky, ownShadow, paint, skylight, sunWay, sunlight, type Formula } from './look';
import { CLOTHS_HIGH, CLOTHS_WIDE, Shapes, type Patch } from './shapes';
import type { Rest } from './rest';

const SMALL_FLAG: Patch = [2, 2, 158, 90];
const RED_FLAG: Patch = [2, 98, 126, 478];
const WHITE_FLAG: Patch = [130, 98, 254, 478];
const CHECKS: Patch = [257, 97, 383, 479];
/** A net has its own pattern: this place of the picture stands for it. */
const NET_AT = 528;

const INK = '#1b1e30';
const RED = '#f0441c';
const PALE = '#eef2fa';
const WOOD = '#8a5a3a';

/** Metres down the valley that go into one mesh. All of it together is not much: what costs time is every single mesh. */
const LENGTH = 420;

export interface Furniture {
  object: THREE.Group;
  /** How far the wand at the start is open, 0 to 1. */
  wand(open: number): void;
  dispose(): void;
}

export interface FurnitureLook {
  things: THREE.Material;
  shade: THREE.Material;
}

export function createFurnitureLook(cloths: THREE.Texture): FurnitureLook {
  const more: Formula = attribute('more', 'vec4');
  const tint: Formula = attribute('color', 'vec4');
  const at: Formula = positionWorld;
  const picture = pow(texture(cloths, more.xy).rgb, vec3(2.2));
  const own = tint.rgb.mul(picture).mul(255 / 235);
  const flat: Formula = normalize((attribute('normal', 'vec4') as Formula).xyz);
  // A flag has folds that run through it, and what one sees is always the side that looks to the eye.
  const fold = sin(clock.mul(5.2).add(at.x.mul(1.9)).add(at.y.mul(2.3)).sub(more.z.mul(4.2)).add(at.z.mul(0.9)));
  const eye = normalize(cameraPosition.sub(at));
  const loose = flat.add(vec3(fold.mul(0.32), fold.mul(0.2), 0).mul(min(more.z, 1)));
  const normal = normalize(loose.mul(step(0, dot(flat, eye)).mul(2).sub(1)));
  const sunny = lightAt(at, more.w).r.mul(ownShadow());
  const cloth = step(0.001, more.z);
  let light: Formula = lit({ color: own, normal, sun: sunny, sky: openSky(normal), through: cloth.mul(0.55) });
  light = light.add(own.mul(bounce).mul(0.12));

  // Nets are only threads: near the eye one sees them, far away they are a veil.
  const net = step(NET_AT / CLOTHS_HIGH, more.y);
  const mesh = vec2(more.x.mul(CLOTHS_WIDE).add(more.y.mul(CLOTHS_HIGH)), more.x.mul(CLOTHS_WIDE).sub(more.y.mul(CLOTHS_HIGH)));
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
  bothSides(shade);
  shade.blending = THREE.CustomBlending;
  shade.blendEquation = THREE.MinEquation;
  shade.blendSrc = THREE.OneFactor;
  shade.blendDst = THREE.OneFactor;
  shade.polygonOffset = true;
  shade.polygonOffsetFactor = -3;
  shade.polygonOffsetUnits = -12;
  return { things, shade };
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
    strength[i] = (more.getY(i) * CLOTHS_HIGH >= NET_AT ? 0.36 : Math.min(1, Math.max(0.55, 1.05 - far * 0.022))) * near;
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

/** Someone who puts things on the snow of a slope. */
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
    return this.place(this.ground.course.way(at) + side, at, up);
  }

  place(x: number, y: number, up = 0): Vec3 {
    return vec(x, y, heightAt(this.ground, x, y) + up);
  }

  all(): Shapes[] {
    return [...this.lengths.values()].filter((shapes) => !shapes.empty);
  }
}

/** A tall flag on its pole. `hand` is the side to which the cloth hangs. */
function flag(work: Worker, foot: Vec3, hand: number, patch: Patch, high: number): void {
  const shapes = work.near(foot.y);
  const lean = vec(0.02 * hand, 0, 1);
  const on = (up: number): Vec3 => addScaled(foot, lean, up - 0.1);
  shapes.pole(on(0), on(0.62), 0.07, 0.055, { color: RED }, 8);
  shapes.pole(on(0.6), on(high + 0.12), 0.026, 0.015, { color: INK }, 6);
  const [low, top] = [0.72, high];
  shapes.cloth(
    // The upper edge is round, like a feather.
    (u, v) => add(on(blend(top - 0.02 - 0.34 * u * u, low + 0.05 * u, v)), vec(hand * (0.03 + u * high * 0.24), 0, 0)),
    vec(0, -1, 0),
    { patch: hand > 0 ? patch : [patch[2], patch[1], patch[0], patch[3]], wave: 1 },
  );
}

/** A small flag on a thin pole of wood, `high` metres up. */
function pennant(work: Worker, foot: Vec3, hand: number, high: number): void {
  const shapes = work.near(foot.y);
  const size = 0.24 + high * 0.14;
  shapes.pole(addScaled(foot, UP, -0.1), addScaled(foot, UP, high + 0.06), 0.022, 0.015, { color: WOOD }, 6);
  const [left, top, right, low] = SMALL_FLAG;
  shapes.cloth((u, v) => add(foot, vec(hand * (0.02 + u * size * 1.7), 0, high - v * size)), vec(0, -1, 0), { patch: hand > 0 ? SMALL_FLAG : [right, top, left, low], wave: 1 }, 6, 2);
}

/** Nets between slim poles. `foot` is the place on the snow after so many metres, and `inside` the way to the piste. */
function net(work: Worker, foot: (along: number) => Vec3, from: number, to: number, inside: Vec3): void {
  const step = 3.4;
  const count = Math.max(1, Math.round((to - from) / step));
  const places = Array.from({ length: count + 1 }, (_, i) => foot(from + ((to - from) * i) / count));
  const over = (at: Vec3, up: number): Vec3 => add(at, vec(0, 0, up));
  for (let i = 0; i <= count; i += 1) {
    const here = places[i]!;
    const shapes = work.near(here.y);
    shapes.pole(here, over(here, 1.78), 0.024, 0.02, { color: i % 2 ? PALE : INK }, 5);
    if (i === count) break;
    const other = places[i + 1]!;
    // The threads are 12 centimetres apart: the picture's place counts them.
    const wide = step / 0.17;
    shapes.quad(over(here, 1.64), over(other, 1.64), over(here, 0.2), over(other, 0.2), { color: RED, patch: [i * wide, NET_AT, (i + 1) * wide, NET_AT + 1.44 / 0.17] }, inside);
  }
}

/** A post with a soft square cushion round it, a white band at both ends, and snow on its head. */
function cushion(shapes: Shapes, foot: Vec3, high: number, half: number): void {
  const [x, y] = [vec(half, 0, 0), vec(0, half, 0)];
  for (const [from, to, color] of [[0, 0.07, PALE], [0.07, 0.86, RED], [0.86, 0.93, PALE], [0.93, 1, RED]] as const) shapes.box(add(foot, vec(0, 0, ((from + to) / 2) * high)), x, y, vec(0, 0, ((to - from) / 2) * high), { color });
  // The snow on it is round at its edges.
  const top = add(foot, vec(0, 0, high));
  shapes.box(add(top, vec(0, 0, 0.05)), scale(x, 1.12), scale(y, 1.12), vec(0, 0, 0.055), { color: '#fbfcff' });
  shapes.box(add(top, vec(0, 0, 0.13)), scale(x, 0.8), scale(y, 0.8), vec(0, 0, 0.04), { color: '#fbfcff' });
}

/** The posts of the start stand so far beside the racer, and so far down from the line. */
const POST_SIDE = 1.12;
const POST_AT = 0.32;
const WAND_HIGH = 0.56;

/** Two posts, and two flags in the snow at the right. */
function startPlace(work: Worker): void {
  for (const hand of [-1, 1]) cushion(work.near(0), work.spot(POST_AT, hand * (POST_SIDE + 0.12), -0.05), 1.2, 0.105);
  pennant(work, work.spot(POST_AT + 2.4, POST_SIDE + 0.9), 1, 1.35);
  pennant(work, work.spot(POST_AT + 1.2, POST_SIDE + 2), 1, 2.3);
}

/** The bar that the racer pushes open. It turns about the post at the left. */
function wandOf(ground: Ground, material: THREE.Material): THREE.Mesh {
  const shapes = new Shapes(() => 0.5);
  const foot = vec(ground.course.way(POST_AT) - POST_SIDE, POST_AT, heightAt(ground, ground.course.way(POST_AT) - POST_SIDE, POST_AT) + WAND_HIGH);
  shapes.pole(vec(0, 0, 0), vec(1.3, 0, 0), 0.02, 0.018, { color: RED }, 6);
  shapes.pole(vec(1.3, 0, 0), vec(2.2, 0, 0), 0.018, 0.014, { color: PALE }, 6);
  const mesh = new THREE.Mesh(shapes.build(), material);
  mesh.position.set(foot.x, foot.y, foot.z);
  return mesh;
}

/** Builds everything that stands along the slope. `sun` is the way to the sun, `folk` where people stand: they have a shadow too. It takes a while, see `Rest`. */
export async function createFurniture(ground: Ground, look: FurnitureLook, sun: Vec3, folk: readonly Vec3[], rest: Rest = () => {}): Promise<Furniture> {
  const work = new Worker(ground);
  const { course } = ground;
  const { long } = course.plan;
  startPlace(work);
  // Two tall flags at the lip of every ramp: one sees from far away where it goes up.
  for (const kicker of ground.kickers) {
    if (kicker.long < 15) continue;
    for (const hand of [-1, 1]) {
      const side = hand * (kicker.half + kicker.soft + 0.6);
      flag(work, work.place(kicker.x - kicker.dx * 0.4 + kicker.dy * side, kicker.y - kicker.dy * 0.4 - kicker.dx * side), hand, RED_FLAG, 5.4);
    }
    await rest();
  }
  const wide = (at: number): number => course.wide(at);
  for (const { hand, from, to, off } of course.nets) {
    net(work, (at) => work.spot(at, hand * (wide(at) + off), -0.15), from, to, vec(-hand, 0, 0));
    await rest();
  }
  // The finish: a line in the snow, see `snow.ts`, between tall flags.
  for (const hand of [-1, 1]) {
    for (const [at, patch, high] of [[-24, RED_FLAG, 3.6], [0, CHECKS, 6.2], [20, WHITE_FLAG, 3.6]] as const) flag(work, work.spot(long + at, hand * (wide(long + at) + 0.5)), hand, patch, high);
  }
  // Nobody rides on into the wood behind the finish.
  const end = long + RUN_OUT;
  const reach = wide(end) + 1.4;
  net(work, (side) => work.spot(end - ROUND * (side / reach) ** 2, side, -0.15), -reach, reach, vec(0, -1, 0));
  await rest();

  const object = new THREE.Group();
  const made: THREE.BufferGeometry[] = [];
  const put = (geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.matrixAutoUpdate = false;
    object.add(mesh);
    made.push(geometry);
    return mesh;
  };
  /** On the snow, before the trail of the skis and the spray. */
  const shaded = async (geometry: THREE.BufferGeometry): Promise<void> => {
    put(await shadeOf(geometry, ground, sun, rest), look.shade).renderOrder = 6;
  };
  for (const shapes of work.all()) {
    const geometry = shapes.build();
    put(geometry, look.things);
    await shaded(geometry);
  }
  if (folk.length) {
    // For its shadow a box is as good as a person.
    const boxes = new Shapes(() => 0);
    for (const at of folk) boxes.box(add(at, vec(0, 0, 0.82)), vec(0.2, 0, 0), vec(0, 0.13, 0), vec(0, 0, 0.86));
    const stand = boxes.build();
    await shaded(stand);
    stand.dispose();
  }
  const wand = wandOf(ground, look.things);
  object.add(wand);
  made.push(wand.geometry);
  return {
    object,
    wand(open) {
      // It swings out over the slope.
      wand.rotation.z = open * 1.45;
    },
    dispose() {
      for (const geometry of made) geometry.dispose();
    },
  };
}
