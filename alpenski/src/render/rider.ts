/**
 * The skier and the skis, as one mesh. The graphics chip moves every corner with the parts of the simulated body
 * that hold it. The colors and the prints are painted from where a corner is while the body stands still, so they
 * stay sharp however close the eye comes. How the shape is made: `tools/bake-rider.mjs`.
 */
import * as THREE from 'three/webgpu';
import { abs, attribute, buffer, cameraPosition, clamp, dot, float, floor, fwidth, max, mix, normalize, positionGeometry, positionWorld, pow, smoothstep, step, texture, uint, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Unpacked } from '../world/pack';
import { BONES, STUFF } from '../world/stuff';
import { bounce, lightAt, lit, ownShadow, paint, skylight, sunWay, sunlight, under, type Formula } from './look';
import type { Outfit } from './outfits';
import { PRINTS, SHEET, type Print } from './prints';

export interface RiderNotes {
  /** How each part stands while the clothes are put on: place and turn. */
  bind: number[][];
  chest: number;
  neck: number;
  pelvis: number;
  head: number;
  knee: number;
}

export interface Rider {
  mesh: THREE.Mesh;
  /** `S` has a place and a turn for each part, seven numbers. */
  show(S: Float32Array): void;
  wear(outfit: Outfit): void;
}

const COLORS = ['hoodie', 'print', 'pants', 'hat', 'band', 'lens', 'boots', 'ski', 'fade', 'letters'] as const;

/** The share of the light that a thing of this color throws back. */
const share = (hex: string): THREE.Vector3 => {
  const { r, g, b } = new THREE.Color(hex);
  return new THREE.Vector3(r, g, b).multiplyScalar(0.92);
};

function shapeOf(model: Unpacked<RiderNotes>): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const from = model.whole('position');
  const normals = model.whole('normal');
  const count = from.length / 3;
  const normal = new Int8Array(count * 4);
  for (let i = 0; i < count; i += 1) for (let k = 0; k < 3; k += 1) normal[i * 4 + k] = normals[i * 3 + k]! / 258;
  const bones = model.whole('bones');
  const joint = new Uint16Array(bones.length);
  for (let i = 0; i < bones.length; i += 1) joint[i] = bones[i]! * 3;
  const about = model.whole('stuff');
  const stuff = new Uint8Array(count * 4);
  for (let i = 0; i < count; i += 1) {
    stuff[i * 4] = about[i * 2]! * 10;
    stuff[i * 4 + 1] = about[i * 2 + 1]!;
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(from, (value) => value / 10000), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
  geometry.setAttribute('joint', new THREE.BufferAttribute(joint, 4));
  geometry.setAttribute('weight', new THREE.BufferAttribute((model.whole('weights') as Uint8Array).slice(), 4, true));
  geometry.setAttribute('stuff', new THREE.BufferAttribute(stuff, 4, true));
  geometry.setAttribute('place', new THREE.BufferAttribute((model.whole('place') as Int16Array).slice(), 2, true));
  geometry.setIndex(new THREE.BufferAttribute((model.whole('index') as Uint16Array).slice(), 1));
  return geometry;
}

export function createRider(model: Unpacked<RiderNotes>, tex: { prints: THREE.Texture; snow: THREE.Texture }): Rider {
  const { bind, chest, neck, pelvis, head, knee } = model.notes;
  const numbers = new Float32Array(BONES * 3 * 4);
  const rows: Formula = buffer(numbers as unknown as number[], 'vec4', BONES * 3);
  const colors = Object.fromEntries(COLORS.map((name) => [name, uniform(new THREE.Vector3())])) as Record<(typeof COLORS)[number], { value: THREE.Vector3 } & Formula>;

  const joint: Formula = attribute('joint', 'uvec4');
  const weight: Formula = attribute('weight', 'vec4');
  const row = (k: number): Formula => {
    const of = (axis: 'x' | 'y' | 'z' | 'w'): Formula => rows.element(joint[axis].add(uint(k))).mul(weight[axis]);
    return of('x').add(of('y')).add(of('z')).add(of('w'));
  };
  const [r0, r1, r2] = [row(0).toVar(), row(1).toVar(), row(2).toVar()];
  const facing: Formula = (attribute('normal', 'vec4') as Formula).xyz;
  const cloth0: Formula = (attribute('stuff', 'vec4') as Formula).x.mul(25.5);
  // Trousers and head stay a little inside of what is worn over them, or they would poke through it when the body bends.
  const wears = (kind: number): Formula => step(abs(cloth0.sub(kind)), 0.4);
  const tight = wears(STUFF.pants).mul(smoothstep(pelvis - 0.17, pelvis - 0.1, positionGeometry.y)).mul(-0.035);
  const over = wears(STUFF.lens).mul(0.013).add(wears(STUFF.strap).mul(0.012));
  const at = vec4(positionGeometry.add(facing.mul(tight.add(over))), 1);
  const smooth: Formula = normalize(varying(vec3(dot(r0.xyz, facing), dot(r1.xyz, facing), dot(r2.xyz, facing))));
  const turned: Formula = varying(facing);
  const about: Formula = attribute('stuff', 'vec4');
  const stuff = floor((varying(about.x) as Formula).mul(25.5).add(0.5));
  const is = (kind: number): Formula => step(abs(stuff.sub(kind)), 0.4);
  const open: Formula = varying(about.y);

  // Where a place is on the body while it stands still. The skier looks along -z.
  const p: Formula = varying(positionGeometry);
  const soft = (value: Formula): Formula => max(fwidth(value), 0.0008);
  const band = (value: Formula, from: number, to: number): Formula => {
    const w = soft(value);
    return smoothstep(float(from).sub(w), float(from).add(w), value).mul(smoothstep(float(to).add(w), float(to).sub(w), value));
  };
  /** How much of a print is at (u, v), which go from 0 to 1 over it. */
  const printed = (name: Print, u: Formula, v: Formula): Formula => {
    const [x, y, w, h] = PRINTS[name];
    const inside = step(0, u).mul(step(u, 1)).mul(step(0, v)).mul(step(v, 1));
    return texture(tex.prints, vec2(clamp(u, 0, 1).mul(w).add(x).div(SHEET[0]), clamp(v, 0, 1).mul(h).add(y).div(SHEET[1]))).a.mul(inside);
  };

  // ---- The hoodie: the letters on the chest, the peaks on the back, the pocket, and darker seams.
  const front = step(turned.z, 0);
  const sleeve = smoothstep(0.205, 0.215, abs(p.x));
  const letters = printed('word', p.x.div(-0.27).add(0.5), float(chest + 0.05).sub(p.y).div(0.07)).mul(front);
  const peaks = printed('peaks', p.x.div(0.29).add(0.5), float(chest + 0.075).sub(p.y).div(0.26)).mul(float(1).sub(front));
  let hoodie: Formula = mix(colors.hoodie, colors.print, max(letters, peaks).mul(float(1).sub(sleeve)).mul(0.92));
  const hem = band(p.y, pelvis - 0.2, pelvis - 0.082).mul(float(1).sub(sleeve));
  hoodie = hoodie.mul(float(1).sub(hem.mul(0.1))).mul(float(1).sub(band(p.y, pelvis - 0.085, pelvis - 0.079).mul(float(1).sub(sleeve)).mul(0.35)));
  void neck;
  // ---- The trousers: a seam down the side, and pockets.
  const legs = abs(p.x);
  const seam = band(p.z, -0.002, 0.003).mul(step(0.12, legs)).mul(0.35);
  const flap = band(p.y, knee + 0.195, knee + 0.2).mul(step(0.19, legs)).mul(band(p.z, -0.05, 0.058)).mul(0.45);
  const pants = colors.pants.mul(float(1).sub(max(seam, flap)));
  // ---- The hat is knitted.
  const knit = pow(abs(p.x.mul(210).add(p.z.mul(130)).sin()), 0.7).mul(0.22).add(0.84);
  const lens = mix(colors.lens.mul(0.55), colors.lens.mul(1.15), smoothstep(-0.03, 0.045, p.y.sub(head).add(p.x.mul(0.35))));

  // ---- The skis: they fade to another color at both ends, and the base has the name in large letters.
  const place: Formula = varying(attribute('place', 'vec2'));
  const ends = smoothstep(0.16, 0.42, abs(place.x.sub(0.5)));
  const word = printed('top', place.x, place.y);
  const topSheet = mix(mix(colors.ski, colors.fade, ends), mix(colors.letters, colors.ski, ends), word);
  const baseSheet = mix(colors.ski.mul(0.8), colors.letters, printed('base', place.x, place.y));

  const color = hoodie
    .mul(is(STUFF.hoodie))
    .add(pants.mul(is(STUFF.pants)))
    .add(colors.boots.mul(is(STUFF.boot)))
    .add(vec3(0.42, 0.44, 0.47).mul(is(STUFF.buckle)))
    .add(vec3(0.014, 0.016, 0.02).mul(is(STUFF.glove)))
    .add(vec3(0.62, 0.36, 0.25).mul(is(STUFF.skin)))
    .add(colors.hat.mul(knit).mul(is(STUFF.hat)))
    .add(colors.band.mul(knit).mul(is(STUFF.band)))
    .add(vec3(0.03, 0.032, 0.036).mul(is(STUFF.frame).add(is(STUFF.edge)).add(is(STUFF.binding))))
    .add(lens.mul(is(STUFF.lens)))
    .add(mix(vec3(0.03, 0.032, 0.036), colors.letters, 0.05).mul(is(STUFF.strap)))
    .add(topSheet.mul(is(STUFF.top)))
    .add(baseSheet.mul(is(STUFF.base)));

  // Cloth is never quite even.
  const cloth = is(STUFF.hoodie).add(is(STUFF.pants)).add(is(STUFF.glove));
  const weave: Formula = texture(tex.snow, vec2(p.x.add(p.z), p.y).mul(vec2(2.3, 1.7))).rgb.sub(0.5);
  const normal: Formula = normalize(smooth.add(vec3(weave.x, weave.y, weave.x.negate()).mul(cloth.mul(0.42))));

  const spot: Formula = positionWorld;
  const map: Formula = lightAt(spot, max(spot.y.sub(under), 0));
  const light = vec2(map.x.mul(ownShadow()), map.y);
  const gloss = is(STUFF.lens).mul(1.5).add(is(STUFF.top).mul(0.12)).add(is(STUFF.base).mul(0.35)).add(is(STUFF.boot).mul(0.35)).add(is(STUFF.buckle).mul(0.8)).add(is(STUFF.edge).add(is(STUFF.binding)).add(is(STUFF.frame)).mul(0.4)).add(is(STUFF.skin).mul(0.1)).add(cloth.mul(0.03));
  const polish = float(9).add(is(STUFF.lens).mul(80)).add(is(STUFF.top).add(is(STUFF.base)).add(is(STUFF.boot)).mul(26));
  let seen: Formula = lit({ color, normal, light, open: open.mul(0.85).add(0.15), gloss, polish });
  // Light that gets round the edges of the cloth.
  const eye = normalize(cameraPosition.sub(spot));
  const rim = pow(float(1).sub(max(dot(normal, eye), 0)), 3);
  seen = seen.add(color.add(0.02).mul(skylight.mul(0.5).add(sunlight.mul(max(dot(normal, sunWay).add(0.35), 0)).mul(light.x).mul(0.2))).mul(rim).mul(cloth));
  seen = seen.add(color.mul(bounce).mul(max(normal.y.negate(), 0)).mul(open).mul(0.4));

  const material = paint(seen, { double: true });
  material.positionNode = vec3(dot(r0, at), dot(r1, at), dot(r2, at));
  material.shadowSide = THREE.DoubleSide;
  const mesh = new THREE.Mesh(shapeOf(model), material);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  // After the tracks and the prints. They are drawn a little nearer than the snow, and would cover the skis.
  material.transparent = true;
  mesh.renderOrder = 7.5;

  // From where the clothes were put on to the middle of each part.
  const home = bind.map(([x, y, z, a, b, c, d]) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(a, b, c, d), new THREE.Vector3(1, 1, 1)).invert().elements);
  return {
    mesh,
    show(S) {
      for (let i = 0; i < BONES; i += 1) {
        const s = i * 7;
        const x = S[s + 3]!;
        const y = S[s + 4]!;
        const z = S[s + 5]!;
        const w = S[s + 6]!;
        const e = home[i]!;
        const m = i * 12;
        for (let k = 0; k < 3; k += 1) {
          const a = k === 0 ? 1 - 2 * (y * y + z * z) : k === 1 ? 2 * (x * y + z * w) : 2 * (x * z - y * w);
          const b = k === 0 ? 2 * (x * y - z * w) : k === 1 ? 1 - 2 * (x * x + z * z) : 2 * (y * z + x * w);
          const c = k === 0 ? 2 * (x * z + y * w) : k === 1 ? 2 * (y * z - x * w) : 1 - 2 * (x * x + y * y);
          const o = m + k * 4;
          numbers[o] = a * e[0]! + b * e[1]! + c * e[2]!;
          numbers[o + 1] = a * e[4]! + b * e[5]! + c * e[6]!;
          numbers[o + 2] = a * e[8]! + b * e[9]! + c * e[10]!;
          numbers[o + 3] = a * e[12]! + b * e[13]! + c * e[14]! + S[s + k]!;
        }
      }
    },
    wear(outfit) {
      for (const name of COLORS) colors[name].value.copy(share(outfit[name]));
    },
  };
}
