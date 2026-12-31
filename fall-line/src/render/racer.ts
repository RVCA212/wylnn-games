/**
 * The racer with their skis and poles on the screen, as one mesh, and the ghost of the best run: the same mesh once more, of
 * light. The graphics chip moves every corner with the bones that hold it; `sim/body.ts` works out where these are. Stripes and
 * seams are not pictures: the material paints them from where a corner is on the body, so they stay sharp however close the eye comes.
 */
import * as THREE from 'three/webgpu';
import { abs, attribute, buffer, cameraPosition, clamp, cos, dot, float, floor, fwidth, max, mix, normalize, positionGeometry, positionWorld, pow, smoothstep, step, texture, uint, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { ALL, JOINTS, POLE, SKI, TAIL, TIP } from '../sim/bones';
import type { Body } from '../sim/body';
import type { Unpacked } from '../world/pack';
import { COLORS, fromHex } from '../ui/theme';
import { BASE, BINDING, GRIP, RIM, SHAFT, TOP, poleShape, skiShape, type Solid } from './gear';
import { bothSides, bounce, develop, inAir, lightAt, lit, openSky, ownShadow, paint, skylight, sunWay, sunlight, under, type Formula } from './look';

const [JACKET, TROUSERS, HELMET, GOGGLES, GLOVE, BOOT, BUFF, BUCKLE] = [0, 1, 2, 3, 5, 6, 7, 8] as const;

export interface Figure {
  object: THREE.Object3D;
  show(body: Body): void;
}

export interface Ghost extends Figure {
  /** How much of it there is to see, 0 to 1. */
  fade(share: number): void;
}

/** The share of the light that a thing of this color throws back. */
function share(hex: string): Formula {
  const [r, g, b] = fromHex(hex);
  const back = (value: number): number => (value / 255) ** 2.2 * 0.92;
  return vec3(back(r), back(g), back(b));
}

const ORANGE = share('#f2481a');
const DEEP = share('#c02f10');
const COAL = share('#373641');
const GREY = share('#5b5862');
const INK = share('#1b1c28');
const WHITE = share('#f6f5f6');
const DARK = share('#15171f');

function shapeOf(model: Unpacked<unknown>): THREE.BufferGeometry {
  const from = model.whole('position');
  const normals = model.whole('normal');
  const bones = model.whole('bones');
  const weights = model.whole('weights');
  const stuffs = model.whole('stuff');
  const tris = model.whole('index');
  const [ski, pole] = [skiShape(), poleShape()];
  const gear: readonly (readonly [Solid, number])[] = [[ski, SKI], [ski, SKI + 1], [pole, POLE], [pole, POLE + 1]];
  const body = from.length / 3;
  const count = body + gear.reduce((sum, [{ stuff }]) => sum + stuff.length, 0);
  const position = new Float32Array(count * 3);
  const normal = new Int8Array(count * 4);
  const joint = new Uint16Array(count * 4);
  const weight = new Uint8Array(count * 4);
  const stuff = new Uint8Array(count * 4);
  const index = new Uint32Array(tris.length + gear.reduce((sum, [solid]) => sum + solid.index.length, 0));
  for (let i = 0; i < from.length; i += 1) position[i] = from[i]! / 10000;
  for (let i = 0; i < body; i += 1) {
    for (let k = 0; k < 3; k += 1) normal[i * 4 + k] = normals[i * 3 + k]! / 258;
    for (let k = 0; k < 4; k += 1) {
      joint[i * 4 + k] = bones[i * 4 + k]! * 3;
      weight[i * 4 + k] = weights[i * 4 + k]!;
    }
    stuff[i * 4] = stuffs[i * 2]! * 10;
    stuff[i * 4 + 1] = stuffs[i * 2 + 1]!;
  }
  index.set(tris);
  let [corner, place] = [body, tris.length];
  for (const [solid, bone] of gear) {
    position.set(solid.position, corner * 3);
    for (let i = 0; i < solid.stuff.length; i += 1) {
      const at = (corner + i) * 4;
      for (let k = 0; k < 3; k += 1) normal[at + k] = solid.normal[i * 3 + k]! * 127;
      joint[at] = bone * 3;
      weight[at] = 255;
      stuff[at] = solid.stuff[i]! * 10;
      stuff[at + 1] = 255;
    }
    for (let i = 0; i < solid.index.length; i += 1) index[place + i] = solid.index[i]! + corner;
    corner += solid.stuff.length;
    place += solid.index.length;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
  geometry.setAttribute('joint', new THREE.BufferAttribute(joint, 4));
  geometry.setAttribute('weight', new THREE.BufferAttribute(weight, 4, true));
  geometry.setAttribute('stuff', new THREE.BufferAttribute(stuff, 4, true));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}

/** The numbers of a figure's bones, and what a corner makes of them: its place, and where it faces. */
function moved(): { numbers: Float32Array; place: Formula; facing: Formula } {
  const count = ALL * 3;
  const numbers = new Float32Array(count * 4);
  const rows: Formula = buffer(numbers as unknown as number[], 'vec4', count);
  const joint: Formula = attribute('joint', 'uvec4');
  const weight: Formula = attribute('weight', 'vec4');
  const row = (k: number): Formula => {
    const of = (axis: 'x' | 'y' | 'z' | 'w'): Formula => rows.element(joint[axis].add(uint(k))).mul(weight[axis]);
    return of('x').add(of('y')).add(of('z')).add(of('w'));
  };
  const [r0, r1, r2] = [row(0).toVar(), row(1).toVar(), row(2).toVar()];
  const at = vec4(positionGeometry, 1);
  const own: Formula = (attribute('normal', 'vec4') as Formula).xyz;
  return {
    numbers,
    place: vec3(dot(r0, at), dot(r1, at), dot(r2, at)),
    facing: normalize(varying(vec3(dot(r0.xyz, own), dot(r1.xyz, own), dot(r2.xyz, own)))),
  };
}

/** 1 on the glass of the goggles, 0 on their frame. The outline is that of `goggles` in `tools/racer/body.ts`, a little smaller. */
const glassAt = (p: Formula): Formula => {
  const px = abs(p.x).div(0.101);
  const pz = abs(p.z.sub(1.646).sub(cos(p.x.mul(24)).mul(0.004))).div(0.047);
  const oval = pow(pow(px, 3.2).add(pow(pz, 2.8)), 1 / 3).sub(1).mul(0.05);
  const nose = float(0.022).sub(vec2(p.x, p.z.sub(1.592).mul(0.9)).length());
  const out = max(oval, nose);
  return float(1).sub(smoothstep(fwidth(out).negate(), fwidth(out), out));
};

/** What the racer is painted with, worked out from where a place is on them while they stand in the origin. */
function colorsOf(is: (kind: number) => Formula, pane: Formula, weave: Formula): Formula {
  const p: Formula = positionGeometry;
  const across = abs(p.x);
  const back = step(p.y, 0);
  const soft = (value: Formula): Formula => max(fwidth(value), 0.0008);
  /** 1 beyond a value, and 1 between two of them, with edges as wide as a pixel. */
  const past = (value: Formula, from: number): Formula => smoothstep(float(from).sub(soft(value)), float(from).add(soft(value)), value);
  const band = (value: Formula, from: number, to: number): Formula => past(value, from).mul(float(1).sub(past(value, to)));

  // ---- The jacket. On the arms `t` runs from the shoulder down, in metres.
  const along = (from: readonly number[], to: readonly number[]): Formula => {
    const [dx, dz] = [to[0]! - from[0]!, to[2]! - from[2]!];
    const long = Math.hypot(dx, dz);
    return across.sub(from[0]!).mul(dx / long).add(p.z.sub(from[2]!).mul(dz / long));
  };
  const upper = along(JOINTS.armR, JOINTS.foreR);
  const upperLong = Math.hypot(JOINTS.foreR[0] - JOINTS.armR[0], JOINTS.foreR[2] - JOINTS.armR[2]);
  const lower = along(JOINTS.foreR, JOINTS.handR).add(upperLong);
  const t = mix(upper, lower, step(JOINTS.foreR[0], across.add(p.z.sub(JOINTS.foreR[2]).mul(-0.35))));
  const sleeve = past(across.add(p.z.sub(1.36).mul(0.5)), 0.215).mul(step(1.0, p.z)).max(step(0.3, across).mul(step(0.86, p.z)));
  // Orange, darker over the shoulders, with coal at the flanks, in the band at its end and at the cuffs.
  let trunk: Formula = mix(ORANGE, DEEP, past(p.z.sub(across.mul(0.35)), 1.345));
  trunk = mix(trunk, COAL, past(across.sub(p.z.sub(1.0).mul(0.16)).sub(abs(p.y).mul(0.4)), 0.128));
  trunk = mix(trunk, COAL, float(1).sub(past(p.z.sub(p.y.mul(0.16)), 0.925)));
  trunk = mix(trunk, WHITE, band(p.z.sub(p.y.mul(0.16)), 0.925, 0.934));
  trunk = mix(trunk, COAL, float(1).sub(past(across, 0.007)).mul(float(1).sub(back)));
  let arm: Formula = mix(ORANGE, DEEP, float(1).sub(past(t, 0.06)));
  arm = mix(arm, COAL, past(t, 0.4));
  arm = mix(arm, WHITE, band(t, 0.386, 0.4));
  let jacket: Formula = mix(trunk, arm, sleeve);
  const neck = past(p.z.add(p.y.mul(0.12)), 1.468);
  jacket = mix(jacket, COAL, neck);

  // ---- On its back a white field with the mark of the game: two summits over a slope.
  const [u, v] = [p.x, p.z];
  const corner = vec2(max(across.sub(0.105), 0), max(abs(v.sub(1.235)).sub(0.145), 0)).length();
  const field = float(1).sub(past(corner, 0.02)).mul(back).mul(float(1).sub(sleeve));
  const summit = (at: number, top: number, steep: number): Formula => float(top).sub(abs(u.sub(at)).mul(steep)).sub(v);
  const [first, second] = [summit(-0.024, 1.352, 1.5), summit(0.05, 1.278, 1.35)];
  const ridge = v.sub(1.136).sub(u.mul(0.16));
  const land = max(past(first, 0), past(second, 0)).mul(past(ridge, 0)).mul(float(1).sub(past(across, 0.104)));
  const teeth = abs(u.mul(52).fract().sub(0.5)).mul(0.034);
  const cap = past(first, 0.022).mul(past(v.sub(teeth), 1.262)).max(past(second, 0.02).mul(past(v.sub(teeth), 1.212)));
  const slope = band(ridge, -0.036, -0.016).mul(float(1).sub(past(across, 0.104)));
  const mark = mix(mix(WHITE, INK, land.mul(float(1).sub(cap))), ORANGE, slope);
  jacket = mix(jacket, mark, field);

  // ---- The trousers: grey, with an orange patch on the knee, and snow that clings to them low down.
  const kneeX = mix(float(JOINTS.thighR[0]), float(JOINTS.shinR[0]), clamp(float(JOINTS.thighR[2]).sub(p.z).div(JOINTS.thighR[2] - JOINTS.shinR[2]), 0, 1.6));
  const outside = across.sub(kneeX);
  const knee = band(p.z.add(outside.mul(0.6)).add(p.y.mul(0.5)), 0.47, 0.59).mul(past(p.y.add(outside.mul(0.9)), 0.02));
  let trousers: Formula = mix(GREY, ORANGE, knee);
  trousers = mix(trousers, COAL, past(p.z, 0.8));
  trousers = mix(trousers, vec3(0.8, 0.84, 0.9), smoothstep(0.12, 0.2, weave.z.sub(p.z.sub(0.2).max(0).mul(0.3))).mul(0.8));

  // ---- Helmet and goggles.
  let helmet: Formula = WHITE;
  const stripe = across.sub(p.y.mul(0.05));
  helmet = mix(helmet, ORANGE, band(stripe, 0.014, 0.05));
  helmet = mix(helmet, COAL, float(1).sub(past(p.z.add(p.y.mul(0.1)), 1.592)));
  const strap = band(p.z.add(p.y.mul(0.06)), 1.628, 1.664).mul(step(p.y, 0.125));
  helmet = mix(helmet, INK, strap);
  helmet = mix(helmet, ORANGE, band(p.z.add(p.y.mul(0.06)), 1.641, 1.651).mul(step(p.y, 0.125)));
  const glass = clamp(p.z.sub(1.6).div(0.095).add(p.x.mul(0.9)), 0, 1);
  const lens = mix(share('#ff5a1f'), share('#7a2cf0'), smoothstep(0.1, 0.9, glass)).mul(0.8);

  const boot = mix(COAL, ORANGE, band(p.z, 0.024, 0.036).add(band(p.z.add(p.y.mul(0.2)), 0.15, 0.172)));

  // ---- Skis: orange with white shovels and tails. The poles are orange as well.
  const s = p.y.sub(TAIL).div(TIP - TAIL);
  let ski: Formula = mix(ORANGE, WHITE, past(s.add(p.x.mul(1.2)), 0.8));
  ski = mix(ski, INK, band(s.add(p.x.mul(1.2)), 0.775, 0.8));
  ski = mix(ski, WHITE, float(1).sub(past(s.sub(p.x.mul(1.2)), 0.1)));
  ski = mix(ski, ORANGE, band(s.add(p.x.mul(1.2)), 0.87, 0.89));
  const base = mix(INK, ORANGE, band(abs(p.x), -0.01, 0.016)).mul(0.9);
  const shaft = mix(ORANGE, INK, band(p.z, -0.42, -0.3));

  return jacket
    .mul(is(JACKET))
    .add(trousers.mul(is(TROUSERS)))
    .add(helmet.mul(is(HELMET)))
    .add(mix(INK, lens, pane).mul(is(GOGGLES)))
    .add(INK.mul(is(GLOVE)))
    .add(boot.mul(is(BOOT)))
    .add(COAL.mul(is(BUFF)))
    .add(vec3(0.5, 0.52, 0.56).mul(is(BUCKLE)))
    .add(ski.mul(is(TOP)))
    .add(base.mul(is(BASE)))
    .add(vec3(0.05, 0.055, 0.065).mul(is(RIM)))
    .add(mix(DARK, ORANGE, step(0.075, p.z)).mul(is(BINDING)))
    .add(shaft.mul(is(SHAFT)))
    .add(DARK.mul(is(GRIP)));
}

export function createRacer(model: Unpacked<unknown>, snow: THREE.Texture): { racer: Figure; ghost: Ghost } {
  const geometry = shapeOf(model);
  const about: Formula = attribute('stuff', 'vec4');
  const stuff = floor(about.x.mul(25.5).add(0.5));
  const is = (kind: number): Formula => step(abs(stuff.sub(kind)), 0.25);
  const open = about.y;
  const spot: Formula = positionWorld;
  const eye = normalize(cameraPosition.sub(spot));

  // ---- The racer.
  const own = moved();
  const p: Formula = positionGeometry;
  const pane = glassAt(p).mul(is(GOGGLES)).toVar();
  // Cloth is never quite even.
  const cloth = is(JACKET).add(is(TROUSERS)).add(is(BUFF)).add(is(GLOVE));
  const weave: Formula = texture(snow, vec2(p.x.add(p.y), p.z).mul(vec2(2.1, 2.9))).rgb.sub(0.5).toVar();
  const color = colorsOf(is, pane, weave).toVar();
  const normal: Formula = normalize(own.facing.add(vec3(weave.x, weave.y, weave.x.negate()).mul(cloth.mul(0.24))));
  const sunny = lightAt(spot, max(spot.z.sub(under), 0)).r.mul(ownShadow());
  const gloss = is(HELMET).mul(0.45).add(is(GOGGLES).mul(0.25)).add(pane.mul(1.25)).add(is(TOP).add(is(BASE)).mul(0.4)).add(is(BOOT).mul(0.32)).add(is(RIM).mul(0.5)).add(is(BUCKLE).mul(0.7)).add(is(SHAFT).mul(0.4)).add(is(JACKET).mul(0.1));
  const polish = float(11).add(is(HELMET).mul(46)).add(pane.mul(90)).add(is(TOP).add(is(BASE)).add(is(BOOT)).mul(26)).add(is(RIM).add(is(BUCKLE)).mul(40));
  let light: Formula = lit({ color, normal, sun: sunny, sky: openSky(normal).mul(open).mul(1.08), gloss, polish });
  // Light that gets round the edges of the cloth, and what the snow below sends up.
  const edge = pow(float(1).sub(max(dot(normal, eye), 0)), 3);
  light = light.add(color.add(0.02).mul(skylight.mul(0.5).add(sunlight.mul(max(dot(normal, sunWay).add(0.35), 0)).mul(sunny).mul(0.16))).mul(edge).mul(cloth));
  light = light.add(color.mul(bounce).mul(max(normal.z.negate(), 0)).mul(open).mul(0.5));
  const material = paint(light, {});
  material.positionNode = own.place;
  material.side = THREE.DoubleSide;
  material.shadowSide = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.frustumCulled = false;

  // ---- The ghost. First only how far away it is, then its light: so what is behind an arm does not shine through it.
  const other = moved();
  const strong = uniform(1);
  const depth = new THREE.MeshBasicNodeMaterial();
  depth.positionNode = other.place;
  depth.colorWrite = false;
  depth.side = THREE.DoubleSide;
  const rim = pow(float(1).sub(abs(dot(other.facing, eye))), 1.6);
  const [r, g, b] = fromHex(COLORS.ice).map((value) => value / 255) as [number, number, number];
  const glow = new THREE.MeshBasicNodeMaterial();
  glow.positionNode = other.place;
  // It has its own light, and is seen as well in the shade as in the sun.
  const shine = develop(inAir(vec3(r ** 2.2, g ** 2.2, b ** 2.2).mul(rim.mul(1.9).add(max(other.facing.z, 0).mul(0.45)).add(0.7)), spot));
  glow.fragmentNode = vec4(shine, rim.mul(0.5).add(0.42).mul(strong));
  glow.transparent = true;
  glow.depthWrite = false;
  bothSides(glow);
  const ghost = new THREE.Group();
  for (const [i, part] of [depth, glow].entries()) {
    const layer = new THREE.Mesh(geometry, part);
    layer.frustumCulled = false;
    layer.renderOrder = 8 + i;
    ghost.add(layer);
  }
  ghost.visible = false;

  return {
    racer: {
      object: mesh,
      show(body) {
        own.numbers.set(body.rows);
      },
    },
    ghost: {
      object: ghost,
      show(body) {
        other.numbers.set(body.rows);
      },
      fade(amount) {
        strong.value = amount;
        ghost.visible = amount > 0.01;
      },
    },
  };
}
