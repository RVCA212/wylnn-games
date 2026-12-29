/** The park: its snow and jumps, the paint on them, the rails, the lift, the trees, and the mountains round it. */
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, clamp, cross, dot, exp, float, floor, fract, fwidth, max, mix, normalize, positionGeometry, positionWorld, pow, sin, smoothstep, step, texture, uniformArray, uv, varying, vec2, vec3 } from 'three/tsl';
import type { Unpacked } from '../world/pack';
import { UNIT } from '../world/sizes';
import { bounce, clock, glint, lampLight, lamps, lightAt, lit, ownShadow, paint, skylight, sunWay, sunlight, type Formula } from './look';
import { breathe } from './rest';

type Kind = 'snow' | 'jump' | 'line' | 'print' | 'solid' | 'sign' | 'chair';

export interface ParkNotes {
  pieces: { kind: Kind; v0: number; vn: number; i0: number; n: number; e0: number; at: [number, number, number] }[];
  lift: [number, number, number][];
  trees: number;
}

export interface ParkPictures {
  snow: THREE.Texture;
  trees: THREE.Texture;
  prints: THREE.Texture;
}

/** The sun was in the way of nothing: 1. A place above the snow asks the light map where its light has gone by. */
const HALF_WIDE = 33;

function snowMaterial(pictures: ParkPictures): THREE.Material {
  const at: Formula = positionWorld;
  // three numbers from -127 to 127 in bytes, and the paint
  const packed: Formula = attribute('more', 'vec4');
  const raw = packed.xyz.mul(255);
  const flat: Formula = normalize(varying(raw.sub(step(128, raw).mul(256))));
  const dye: Formula = varying(packed.w.mul(2));
  const far = at.sub(cameraPosition).length();

  const wide: Formula = texture(pictures.snow, at.xz.div(47));
  const large: Formula = texture(pictures.snow, at.zx.div(9.5));
  const small: Formula = texture(pictures.snow, vec2(at.z, at.x.negate()).div(2.1));
  const wild = smoothstep(HALF_WIDE - 1, HALF_WIDE + 5, abs(at.x.add(wide.b.sub(0.5).mul(3))));

  // ---- Its shape: lumps, and the fine ribs of the machines, which melt away where they are thinner than a pixel.
  const lumps = large.gr.sub(0.5).mul(mix(float(0.12), float(0.5), wild)).add(small.gr.sub(0.5).mul(mix(float(0.16), float(0.34), wild)).mul(exp(far.mul(-0.03))));
  const ribs = at.x.div(0.085);
  const clear = smoothstep(0.55, 0.16, fwidth(ribs)).mul(float(1).sub(wild)).mul(smoothstep(0.9, 0.96, flat.y));
  const rib = sin(ribs.mul(Math.PI * 2)).mul(clear).mul(small.b.mul(0.09).add(0.08));
  const normal: Formula = normalize(flat.sub(vec3(lumps.x.add(rib), 0, lumps.y)));

  // ---- Its color, and the lines that are sprayed on it: blue on the edges, red where the ground falls away.
  const cloud = large.b.mul(0.35).add(small.b.mul(0.25)).add(wide.b.mul(0.4)).sub(0.5);
  const white = mix(vec3(0.905, 0.93, 0.965), vec3(0.945, 0.96, 0.985), wild).mul(cloud.mul(0.16).add(1));
  const red = step(1.5, dye);
  const much = clamp(mix(dye, dye.sub(1), red).add(small.b.sub(0.5).mul(0.24).mul(step(0.02, dye))), 0, 1).mul(0.78);
  const own = mix(white, mix(vec3(0.05, 0.33, 0.8), vec3(0.9, 0.16, 0.36), red), much);

  // ---- Its light. Snow is a little clear: the light goes round small bumps, and the shade is blue.
  const map: Formula = lightAt(at);
  const sunny = map.x.mul(ownShadow());
  const facing = dot(normal, sunWay);
  const soft = max(facing, 0).mul(0.85).add(clamp(facing.mul(0.5).add(0.25), 0, 1).mul(0.15));
  const inside = vec3(0.05, 0.065, 0.085).mul(smoothstep(-0.5, 0.35, facing)).mul(sunlight);
  const around = mix(bounce, skylight, normal.y.mul(0.5).add(0.5));
  let light: Formula = own.mul(sunlight.mul(soft).mul(sunny).add(around).add(inside).add(lampLight(map.y, normal)));

  // ---- Its glitter: single grains that throw the sun into the eye, one here, one there, as the eye moves.
  const eye = normalize(cameraPosition.sub(at));
  const grain = at.xz.mul(46);
  const luck = fract(sin(dot(floor(grain) as Formula, vec2(127.1, 311.7))).mul(43758.5453));
  const turn = fract(luck.mul(17.3).add(dot(eye, vec3(7.1, 9.7, 5.3)).mul(1.4)));
  const spark = smoothstep(0.985, 1, turn).mul(smoothstep(0.42, 0.1, fract(grain).sub(0.5).length())).mul(smoothstep(12, 3, far));
  const veil = pow(max(dot(eye.negate().reflect(normal), sunWay), 0), 14).mul(0.1);
  light = light.add(sunlight.mul(spark.mul(1.8).mul(glint).add(veil)).mul(sunny).mul(float(1).sub(much)));
  return paint(light);
}

/** What is not snow has its color in its corners. The last number says how much it shines; below zero it is a lamp. */
function solidMaterial(moved?: Formula): THREE.Material {
  const extra: Formula = attribute('extra', 'vec4');
  const packed: Formula = attribute('more', 'vec4');
  const raw = packed.xyz.mul(255);
  const normal: Formula = normalize(varying(raw.sub(step(128, raw).mul(256))));
  const color: Formula = varying(extra.xyz);
  const gloss: Formula = varying(extra.w);
  const map: Formula = lightAt(positionWorld, float(1));
  const light = lit({ color, normal, light: vec2(map.x.mul(ownShadow()), map.y), gloss: max(gloss, 0).mul(0.8).add(0.06), polish: max(gloss, 0).mul(60).add(10) });
  const material = paint(light.add(vec3(1, 0.95, 0.85).mul(step(gloss, -0.5)).mul(lamps).mul(5)));
  if (moved) material.positionNode = moved;
  return material;
}

/** Prints: on the snow, where they are sprayed on, and on the gate. */
function printMaterial(pictures: ParkPictures, sprayed: boolean): THREE.Material {
  const extra: Formula = attribute('extra', 'vec4');
  const picture: Formula = texture(pictures.prints, varying(extra.xy));
  const map: Formula = lightAt(positionWorld);
  const light = vec2(map.x.mul(ownShadow()), map.y);
  if (!sprayed) {
    const color = pow(picture.rgb.div(max(picture.a, 0.02)), vec3(2.2));
    return paint(lit({ color, normal: vec3(0, 0.3, 0.95), light: vec2(0.5, map.y) }), { alpha: picture.a, cutout: true, double: true });
  }
  const worn: Formula = texture(pictures.snow, positionWorld.xz.div(1.3)).b.mul(0.5).add(texture(pictures.snow, positionWorld.zx.div(5)).b.mul(0.4));
  const color = mix(vec3(0.012, 0.016, 0.024), vec3(0.95, 0.07, 0.02), varying(extra.z.mul(32767)) as Formula);
  const material = paint(lit({ color, normal: vec3(0, 1, 0), light }), { alpha: picture.a.mul(clamp(worn.add(0.32), 0, 0.88)) });
  material.polygonOffset = true;
  material.polygonOffsetFactor = -3;
  material.polygonOffsetUnits = -12;
  return material;
}

// ---------------------------------------------------------------------------
// Trees

/** The sizes of the picture with the trees. It is that of Alpenglow. */
const CELL_WIDE = 340;
const CELL_HIGH = 1024;
const WIDE = 2048;
const FOOT = 0.012;
const TALL = 1.024;

function treeMaterial(picture: THREE.Texture): THREE.Material {
  const corner: Formula = positionGeometry;
  const place: Formula = attribute('tree', 'vec4');
  const more: Formula = attribute('kind', 'vec2');
  const high = place.w;
  const own = more.y;
  const hand = step(0.5, fract(own.mul(7.7))).mul(2).sub(1);
  const away = place.xz.sub(cameraPosition.xz);
  const ahead: Formula = normalize(vec3(away.x, 0.0001, away.y));
  const right: Formula = cross(ahead, vec3(0, 1, 0));
  const wide = high.mul((TALL * CELL_WIDE) / CELL_HIGH).mul(own.mul(0.22).add(0.98));
  const share = corner.y;
  const sway = sin(clock.mul(1.1).add(own.mul(40)).add(place.x.mul(0.13))).mul(share.mul(share)).mul(0.01).mul(high);
  const at: Formula = place.xyz.add(right.mul(corner.x.mul(wide).add(sway))).add(vec3(0, share.mul(TALL).sub(FOOT).mul(high), 0));
  const spot: Formula = varying(vec2(more.x.add(0.5).add(corner.x.mul(hand)).mul(CELL_WIDE / WIDE), float(1).sub(share)));
  const light: Formula = texture(picture, spot);
  const mask: Formula = texture(picture, spot.add(vec2(0.5, 0)));
  // The picture knows the light from the right, from the left and from the eye. Against the sun only the rims are bright.
  const side = varying(dot(sunWay, right).mul(hand));
  const back = varying(dot(sunWay, ahead).negate());
  const direct = light.r.mul(max(side, 0)).add(light.g.mul(max(side.negate(), 0))).add(light.b.mul(max(back, 0))).add(light.r.add(light.g).mul(0.32).mul(max(back.negate(), 0)));
  const grown: Formula = varying(share);
  // far away the snow on the branches and the needles are one color
  const blur = varying(smoothstep(60, 260, away.length()));
  const snowy = mix(smoothstep(0.22, 0.6, mask.g), mask.g.mul(1.1).add(0.12), blur);
  const tone = varying(fract(own.mul(13.3)));
  const needles = mix(vec3(0.03, 0.068, 0.052), vec3(0.048, 0.085, 0.06), tone).mul(mask.r.mul(0.7).add(0.65));
  const color = mix(mix(needles, vec3(0.05, 0.036, 0.028), smoothstep(0.08, 0.13, mask.g).mul(float(1).sub(snowy))), vec3(0.88, 0.91, 0.95), snowy);
  const on = sunlight.mul(direct).mul(1.2).add(skylight.mul(mask.r.mul(1.05).add(0.05))).add(bounce.mul(0.3).mul(mask.r.add(0.25)).mul(float(1).sub(grown.mul(0.7))));
  const near = varying(smoothstep(1.6, 4.5, away.length()));
  const cover = mask.b.mul(near);
  const material = paint(color.mul(on), { alpha: clamp(cover.sub(0.42).div(max(fwidth(cover), 0.02)).add(0.5), 0, 1), cutout: true, double: true });
  material.positionNode = at;
  return material;
}

function treesOf(numbers: Float32Array, look: THREE.Material): THREE.Mesh {
  const count = numbers.length / 6;
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 1, 3, 2]);
  const place = new Float32Array(count * 4);
  const kind = new Float32Array(count * 2);
  for (let i = 0; i < count; i += 1) {
    for (let k = 0; k < 4; k += 1) place[i * 4 + k] = numbers[i * 6 + k]!;
    kind[i * 2] = numbers[i * 6 + 4]!;
    kind[i * 2 + 1] = numbers[i * 6 + 5]!;
  }
  geometry.setAttribute('tree', new THREE.InstancedBufferAttribute(place, 4));
  geometry.setAttribute('kind', new THREE.InstancedBufferAttribute(kind, 2));
  geometry.instanceCount = count;
  const mesh = new THREE.Mesh(geometry, look);
  mesh.frustumCulled = false;
  // After the sky: a cutout keeps the coverage of what is behind it, and nothing behind it would be a hole in the picture.
  mesh.renderOrder = 6.5;
  return mesh;
}

// ---------------------------------------------------------------------------

const CHAIRS = 30;

/** Two ropes full of chairs, up on one side and down on the other. The graphics chip moves them. */
function chairsOf(shape: THREE.BufferGeometry, line: ParkNotes['lift']): THREE.Mesh {
  const posts = uniformArray(line.map(([x, y, z]) => new THREE.Vector3(x, y + 10.35, z))) as Formula;
  const last = line.length - 1;
  const own: Formula = attribute('own', 'float');
  const up = own.mod(2);
  const along = own.div(CHAIRS).mul(last * 2).add(clock.mul(0.055)).mod(last);
  const way: Formula = mix(along, float(last).sub(along), up).toVar();
  const from: Formula = clamp(floor(way), 0, last - 1).toVar();
  const middle = mix(posts.element(from.toInt()), posts.element(from.add(1).toInt()), way.sub(from));
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = shape.index;
  for (const name of ['position', 'more', 'extra']) geometry.setAttribute(name, shape.getAttribute(name));
  geometry.setAttribute('own', new THREE.InstancedBufferAttribute(Float32Array.from({ length: CHAIRS }, (_, i) => i), 1));
  geometry.instanceCount = CHAIRS;
  const mesh = new THREE.Mesh(geometry, solidMaterial(positionGeometry.add(middle).add(vec3(up.mul(4.8).sub(2.4), 0, 0))));
  mesh.frustumCulled = false;
  return mesh;
}

export interface Park {
  objects: THREE.Object3D[];
  /** The mountains: their picture changes with the time of day. */
  far: THREE.TextureNode;
}

export async function createPark(file: Unpacked<ParkNotes>, pictures: ParkPictures): Promise<Park> {
  const { pieces, lift } = file.notes;
  const from = file.whole('position');
  const more = file.whole('more') as Uint8Array;
  const extra = file.whole('extra') as Int16Array;
  const index = file.whole('index') as Uint16Array;
  const snow = snowMaterial(pictures);
  const line = snow.clone();
  Object.assign(line, { fragmentNode: (snow as THREE.MeshBasicNodeMaterial).fragmentNode, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  const looks: Record<Kind, THREE.Material> = { snow, jump: snow, line, print: printMaterial(pictures, true), solid: solidMaterial(), sign: printMaterial(pictures, false), chair: snow };
  const objects: THREE.Object3D[] = [];
  let since = Date.now();
  for (const { kind, v0, vn, i0, n, e0, at } of pieces) {
    const geometry = new THREE.BufferGeometry();
    const position = new Float32Array(vn * 3);
    for (let i = 0, k = v0 * 3; i < position.length; i += 1, k += 1) position[i] = from[k]! * UNIT;
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('more', new THREE.BufferAttribute(more.slice(v0 * 4, (v0 + vn) * 4), 4, true));
    if (kind !== 'snow' && kind !== 'jump' && kind !== 'line') geometry.setAttribute('extra', new THREE.BufferAttribute(extra.slice(e0, e0 + vn * 4), 4, true));
    // the number of corners in a piece fits into 16 bits
    geometry.setIndex(new THREE.BufferAttribute(index.slice(i0, i0 + n), 1));
    if (kind === 'chair') {
      objects.push(chairsOf(geometry, lift));
      continue;
    }
    const mesh = new THREE.Mesh(geometry, looks[kind]);
    mesh.position.set(...at);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    geometry.computeBoundingSphere();
    mesh.renderOrder = kind === 'print' ? 4 : kind === 'line' ? 3 : kind === 'jump' ? 0 : 1;
    if (kind === 'sign') mesh.renderOrder = 6.5;
    objects.push(mesh);
    if (Date.now() - since > 12) {
      await breathe();
      since = Date.now();
    }
  }
  objects.push(treesOf(file.floats('trees'), treeMaterial(pictures.trees)));

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(file.floats('farPosition').slice(), 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(file.floats('farUv').slice(), 2));
  geometry.setIndex(new THREE.BufferAttribute((file.whole('farIndex') as Uint16Array).slice(), 1));
  const far = texture(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1), uv()) as unknown as THREE.TextureNode;
  const mountains = new THREE.Mesh(geometry, paint((far as Formula).rgb, { raw: true }));
  mountains.frustumCulled = false;
  mountains.renderOrder = 5;
  objects.push(mountains);
  return { objects, far };
}
