/**
 * The rider and the board on the screen, as one mesh. The graphics chip moves every corner with the bones
 * that hold it; `sim/body.ts` works out where these are. Stripes, seams and zippers are not pictures: the
 * material paints them from where a corner is on the body, so they stay sharp however close the eye comes.
 */
import * as THREE from 'three/webgpu';
import { abs, attribute, buffer, cameraPosition, clamp, dot, float, floor, fwidth, max, min, mix, normalize, positionGeometry, positionWorld, pow, smoothstep, step, texture, uint, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { JOINTS } from '../sim/bones';
import { BOARD, type Body } from '../sim/body';
import type { Unpacked } from '../world/pack';
import { fromHex } from '../ui/theme';
import { BASE, BINDING, HALF_LONG, RIM, STRAP, TOP, boardShape } from './board';
import { bounce, lightAt, lit, openSky, ownShadow, paint, skylight, sunWay, sunlight, under, type Formula } from './look';

const [JACKET, PANTS, HELMET, LENS, FRAME, GLOVE, BOOT, SCARF] = [0, 1, 2, 3, 4, 5, 6, 7] as const;

/** The colors of the clothes. */
export interface Outfit {
  jacket: string;
  /** The shoulders, the light band and the dark band below it, and the thin line beside them. */
  yoke: string;
  light: string;
  dark: string;
  line: string;
  pants: string;
  helmet: string;
  stripe: string;
  /** The lens of the goggles, from the upper to the lower edge. */
  lensHigh: string;
  lensLow: string;
  gloves: string;
  /** The row of the board's graphics. */
  board: number;
}

const COLORS = ['jacket', 'yoke', 'light', 'dark', 'line', 'pants', 'helmet', 'stripe', 'lensHigh', 'lensLow', 'gloves'] as const;

export interface Rider {
  mesh: THREE.Mesh;
  show(body: Body): void;
  wear(outfit: Outfit): void;
}

/** The share of the light that a thing of this color throws back. */
function share(hex: string): THREE.Vector3 {
  const [r, g, b] = fromHex(hex);
  const back = (value: number): number => (value / 255) ** 2.2 * 0.92;
  return new THREE.Vector3(back(r), back(g), back(b));
}

function shapeOf(model: Unpacked<unknown>): THREE.BufferGeometry {
  const from = model.whole('position');
  const normals = model.whole('normal');
  const bones = model.whole('bones');
  const weights = model.whole('weights');
  const stuffs = model.whole('stuff');
  const tris = model.whole('index');
  const board = boardShape();
  const body = from.length / 3;
  const count = body + board.stuff.length;
  const position = new Float32Array(count * 3);
  const normal = new Int8Array(count * 4);
  const joint = new Uint16Array(count * 4);
  const weight = new Uint8Array(count * 4);
  const stuff = new Uint8Array(count * 4);
  for (let i = 0; i < from.length; i += 1) position[i] = from[i]! / 10000;
  position.set(board.position, body * 3);
  for (let i = 0; i < count; i += 1) {
    const own = i < body;
    for (let k = 0; k < 3; k += 1) normal[i * 4 + k] = own ? normals[i * 3 + k]! / 258 : board.normal[(i - body) * 3 + k]! * 127;
    for (let k = 0; k < 4; k += 1) {
      joint[i * 4 + k] = own ? bones[i * 4 + k]! * 3 : BOARD * 3;
      weight[i * 4 + k] = own ? weights[i * 4 + k]! : k === 0 ? 255 : 0;
    }
    stuff[i * 4] = own ? stuffs[i * 2]! * 10 : board.stuff[i - body]! * 10;
    stuff[i * 4 + 1] = own ? stuffs[i * 2 + 1]! : 255;
  }
  const index = new Uint32Array(tris.length + board.index.length);
  index.set(tris);
  for (let i = 0; i < board.index.length; i += 1) index[tris.length + i] = board.index[i]! + body;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
  geometry.setAttribute('joint', new THREE.BufferAttribute(joint, 4));
  geometry.setAttribute('weight', new THREE.BufferAttribute(weight, 4, true));
  geometry.setAttribute('stuff', new THREE.BufferAttribute(stuff, 4, true));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}

export function createRider(model: Unpacked<unknown>, tex: { boards: THREE.Texture; snow: THREE.Texture }): Rider {
  const count = (BOARD + 1) * 3;
  const numbers = new Float32Array(count * 4);
  const rows: Formula = buffer(numbers as unknown as number[], 'vec4', count);
  const colors = Object.fromEntries(COLORS.map((name) => [name, uniform(new THREE.Vector3())])) as Record<(typeof COLORS)[number], { value: THREE.Vector3 } & Formula>;
  const graphic = uniform(0);

  const joint: Formula = attribute('joint', 'uvec4');
  const weight: Formula = attribute('weight', 'vec4');
  const row = (k: number): Formula => {
    const of = (axis: 'x' | 'y' | 'z' | 'w'): Formula => rows.element(joint[axis].add(uint(k))).mul(weight[axis]);
    return of('x').add(of('y')).add(of('z')).add(of('w'));
  };
  const [r0, r1, r2] = [row(0).toVar(), row(1).toVar(), row(2).toVar()];
  const at = vec4(positionGeometry, 1);
  const facing: Formula = (attribute('normal', 'vec4') as Formula).xyz;
  const smooth: Formula = normalize(varying(vec3(dot(r0.xyz, facing), dot(r1.xyz, facing), dot(r2.xyz, facing))));
  const about: Formula = attribute('stuff', 'vec4');
  const stuff = floor(about.x.mul(25.5).add(0.5));
  const is = (kind: number): Formula => step(abs(stuff.sub(kind)), 0.25);
  const open = about.y;

  // Where a place is on the body while it stands in the origin: everything is painted from this.
  const p: Formula = positionGeometry;
  const across = abs(p.x);
  const soft = (value: Formula): Formula => max(fwidth(value), 0.0008);
  /** 1 between two values, with edges as wide as a pixel. */
  const band = (value: Formula, from: number, to: number): Formula => {
    const w = soft(value);
    return smoothstep(float(from).sub(w), float(from).add(w), value).mul(smoothstep(float(to).add(w), float(to).sub(w), value));
  };
  /** The mark of the game, two peaks, `s` metres high round a place. */
  const peaks = (x: Formula, z: Formula, s: number): Formula => {
    const u = x.div(s);
    const v = z.div(s);
    const w = soft(v).mul(1.4);
    const peak = (middle: number, high: number, wide: number): Formula => {
      const inside = min(v, float(high).sub(v).sub(abs(u.sub(middle).sub(v.mul(0.18))).mul(high / wide)));
      return smoothstep(w.negate(), w, inside);
    };
    const cut = smoothstep(w.negate(), w, abs(u.sub(0.12).sub(v.mul(0.5))).sub(0.07));
    return max(peak(-0.32, 1, 0.62), peak(0.42, 0.78, 0.5)).mul(cut);
  };

  // ---- The jacket. On the sleeves `t` runs down the upper arm.
  const [sx, , sz] = JOINTS.armR;
  const [ex, , ez] = JOINTS.foreR;
  const [hx, , hz] = JOINTS.handR;
  const upperLong = Math.hypot(ex - sx, ez - sz);
  const lowerLong = Math.hypot(hx - ex, hz - ez);
  const t = across.sub(sx).mul((ex - sx) / upperLong).add(p.z.sub(sz).mul((ez - sz) / upperLong));
  const s = across.sub(ex).mul((hx - ex) / lowerLong).add(p.z.sub(ez).mul((hz - ez) / lowerLong));
  const sleeve = smoothstep(0.205, 0.215, across.add(smoothstep(1.3, 1.34, p.z).mul(0.0)));
  const trunkBand = p.z.add(p.x.mul(p.x).mul(0.35));
  const chestLight = band(trunkBand, 1.222, 1.27);
  const chestDark = band(trunkBand, 1.176, 1.222);
  const chestLine = band(trunkBand, 1.166, 1.176);
  const armLight = band(t, 0.115, 0.168);
  const armDark = band(t, 0.168, 0.212);
  const armLine = band(t, 0.212, 0.222);
  const upperPart = mix(smoothstep(1.266, 1.274, trunkBand), smoothstep(0.12, 0.112, t), sleeve);
  let jacket: Formula = mix(colors.jacket, colors.yoke, upperPart);
  jacket = mix(jacket, colors.light, mix(chestLight, armLight, sleeve));
  jacket = mix(jacket, colors.dark, mix(chestDark, armDark, sleeve));
  jacket = mix(jacket, colors.line, mix(chestLine, armLine, sleeve));
  const cuff = smoothstep(0.196, 0.2, s).mul(sleeve);
  jacket = mix(jacket, colors.gloves, cuff);
  const front = step(0, p.y);
  const zip = band(across, -0.01, 0.0055).mul(front).mul(smoothstep(0.75, 0.76, p.z));
  const flap = band(across, 0.0055, 0.011).mul(front).mul(0.35);
  // Pockets: two slanted seams with zippers.
  const pocket = band(abs(across.sub(0.118).add(p.z.sub(0.93).mul(0.35))), -0.01, 0.0035).mul(band(p.z, 0.86, 1.0)).mul(front);
  const hood = smoothstep(-0.03, -0.05, p.y).mul(smoothstep(1.4, 1.41, p.z));
  jacket = mix(jacket, colors.dark, max(zip, max(pocket, flap)).mul(float(1).sub(sleeve)));
  jacket = mix(jacket, colors.light, peaks(p.x.sub(0.088), p.z.sub(1.075), 0.034).mul(front));
  jacket = mix(jacket, colors.light, peaks(p.x.negate(), p.z.sub(0.985), 0.092).mul(float(1).sub(front)).mul(0.95));
  jacket = jacket.mul(mix(float(1), float(0.9), hood));

  // ---- Pants, helmet, goggles, and the rest.
  const legSeam = band(p.y.add(p.z.mul(0.02)), -0.004, 0.0015).mul(step(0.05, across)).mul(0.4);
  const kneePatch = band(p.z, 0.42, 0.6).mul(step(0.045, p.y)).mul(0.1);
  let pants: Formula = colors.pants.mul(float(1).sub(legSeam)).mul(kneePatch.add(1));
  pants = mix(pants, colors.light, peaks(p.x.sub(0.13), p.z.sub(0.72), 0.026).mul(step(0.03, p.y)).mul(0.9));
  let helmet: Formula = colors.helmet;
  const back = step(p.y, 0.125);
  helmet = mix(helmet, colors.light, band(p.x, -0.03, -0.008).mul(step(1.62, p.z)));
  helmet = mix(helmet, colors.stripe, band(p.x, 0.0, 0.02).mul(step(1.62, p.z)));
  const strapBand = band(p.z.add(p.y.mul(0.06)), 1.632, 1.672).mul(back);
  helmet = mix(helmet, colors.dark, strapBand);
  helmet = mix(helmet, colors.light, band(p.z.add(p.y.mul(0.06)), 1.638, 1.666).mul(band(p.y, 0.012, 0.07)).mul(step(0.1, across)));
  const glass = clamp(p.z.sub(1.6).div(0.095).add(p.x.mul(0.9)), 0, 1);
  const lens = mix(colors.lensLow, colors.lensHigh, smoothstep(0.1, 0.85, glass));
  const boot = mix(mix(colors.dark, vec3(0.03, 0.035, 0.045), 0.6), colors.light, band(p.z, 0.026, 0.036));

  // ---- The board.
  const over = is(TOP).add(is(BASE));
  const place = vec2(p.y.div(HALF_LONG * 2).add(0.5), graphic.add(is(BASE).mul(1)).add(clamp(p.x.mul(is(BASE).mul(-2).add(1)).div(0.302).add(0.5), 0.03, 0.97)).mul(102 / 1024));
  const printed = pow(texture(tex.boards, place).rgb, vec3(2.2)).mul(0.9);
  const binding = vec3(0.022, 0.025, 0.032);

  const color = jacket
    .mul(is(JACKET))
    .add(pants.mul(is(PANTS)))
    .add(helmet.mul(is(HELMET)))
    .add(lens.mul(is(LENS)).mul(0.75))
    .add(colors.dark.mul(is(FRAME)))
    .add(colors.gloves.mul(is(GLOVE)))
    .add(boot.mul(is(BOOT)))
    .add(colors.pants.mul(is(SCARF)).mul(0.8))
    .add(printed.mul(over))
    .add(vec3(0.05, 0.055, 0.065).mul(is(RIM)))
    .add(binding.mul(is(BINDING)))
    .add(colors.light.mul(is(STRAP)).mul(0.85));

  // Cloth is never quite even.
  const cloth = is(JACKET).add(is(PANTS)).add(is(SCARF)).add(is(GLOVE));
  const weave: Formula = texture(tex.snow, vec2(p.x.add(p.y), p.z).mul(vec2(2.1, 2.9))).rgb.sub(0.5);
  const normal: Formula = normalize(smooth.add(vec3(weave.x, weave.y, weave.x.negate()).mul(cloth.mul(0.34))));

  const spot: Formula = positionWorld;
  const sunny = lightAt(spot, max(spot.z.sub(under), 0)).r.mul(ownShadow());
  const gloss = is(HELMET).mul(0.42).add(is(LENS).mul(1.5)).add(is(FRAME).mul(0.25)).add(is(TOP).mul(0.35)).add(is(BASE).mul(0.3)).add(is(BOOT).mul(0.12)).add(is(RIM).mul(0.5)).add(is(PANTS).mul(0.05)).add(is(JACKET).mul(0.045)).add(is(STRAP).mul(0.15));
  const polish = float(9).add(is(HELMET).mul(46)).add(is(LENS).mul(90)).add(is(TOP).add(is(BASE)).mul(24)).add(is(RIM).mul(40));
  let light: Formula = lit({ color, normal, sun: sunny, sky: openSky(normal).mul(open).mul(1.08), gloss, polish });
  // Light that gets round the edges of the cloth, and what the snow below sends up.
  const eye = normalize(cameraPosition.sub(spot));
  const edge = pow(float(1).sub(max(dot(normal, eye), 0)), 3);
  light = light.add(color.add(0.02).mul(skylight.mul(0.5).add(sunlight.mul(max(dot(normal, sunWay).add(0.35), 0)).mul(sunny).mul(0.16))).mul(edge).mul(cloth));
  light = light.add(color.mul(bounce).mul(max(normal.z.negate(), 0)).mul(open).mul(0.5));

  const material = paint(light, {});
  material.positionNode = vec3(dot(r0, at), dot(r1, at), dot(r2, at));
  material.shadowSide = THREE.DoubleSide;
  material.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(shapeOf(model), material);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  return {
    mesh,
    show(body) {
      numbers.set(body.rows);
    },
    wear(outfit) {
      for (const name of COLORS) colors[name].value.copy(share(outfit[name]));
      graphic.value = outfit.board * 2;
    },
  };
}
