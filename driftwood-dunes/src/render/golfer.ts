/**
 * The golfer and the club on the screen.
 *
 * The golfer is one mesh, clothes and all. The graphics chip moves every corner with the bones that hold it;
 * `golfer/rig.ts` works out where these are for each moment of the swing. Collars, stripes, seams and the glove are
 * not pictures: the material paints them from where a corner is on the body at rest, so they stay sharp however close
 * the camera comes.
 */
import { readAsset } from '@wylnn/sdk';
import * as THREE from 'three/webgpu';
import { abs, atan, attribute, buffer, cameraPosition, dot, float, floor, fract, fwidth, max, mix, normalWorld, normalize, positionGeometry, positionWorld, pow, smoothstep, step, texture, uint, uniform, uv, varying, vec3, vec4 } from 'three/tsl';
import personFile from '../../assets/person/person.glb';
import { bareLegs, belt, bucketHat, buckle, cap, collar, hairUnder, shorts, snug, socks, sunVisor, takeIn, tuck, waistOf } from '../golfer/clothes';
import { closeHands } from '../golfer/grip';
import { mendSkin } from '../golfer/mend';
import { readModel, type Model, type Part } from '../golfer/model';
import { dyeOf, newOutfit, type Outfit } from '../golfer/outfit';
import { BONES, HOLDS, ROWS, ballSpot, newPosed, poseGolfer, skeletonOf, type HoldName, type Manner, type Moment, type Vec3 } from '../golfer/rig';
import { air, golferShade, lit, openSky, paint, sunWay, tone, type Formula } from './look';

/** What a piece of the golfer is made of: it says how it shines, and what is painted on it. */
const [KNIT, SKIN, HAIR, SHOE, EYE, SHIRT, TROUSERS, SEWN, LEATHER, HOODIE] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
/** The number of a stuff is stored in a byte, so many apart. */
const APART = 28;

const SKIN_COLOR = '#d7a27c';
const HAIR_COLOR = '#4a3424';
const WHITE = '#f2f1ec';
const BELT_COLOR = '#4a3022';
const STEEL = '#c3c4c6';

const rgb = (hex: string): [number, number, number] => {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};

type Piece = readonly [part: Part, color: string, stuff: number];

/** Everything the golfer can put on, made ready once. */
function wardrobe({ parts, joints }: Model): Record<string, Part> {
  const hands = [BONES.indexOf('handL'), BONES.indexOf('handR')] as const;
  const { tee, pants, hair } = parts as { tee: Part; pants: Part; hair: Part };
  const waist = waistOf(pants);
  return {
    ...parts,
    head: closeHands(parts.head!, joints, hands),
    arms: mendSkin(closeHands(parts.arms!, joints, hands)),
    hands: closeHands(parts.hands!, joints, hands),
    bucket: bucketHat(),
    cap: cap(),
    visor: sunVisor(),
    beanie: snug(parts.beanie!),
    hairInBucket: hairUnder(hair, 'bucket'),
    hairInCap: hairUnder(hair, 'cap'),
    hairInVisor: hairUnder(hair, 'visor'),
    hairInBeanie: hairUnder(hair, 'beanie'),
    polo: tuck(tee, waist),
    collar: collar(tee),
    belt: belt(waist),
    buckle: buckle(waist),
    trousers: takeIn(pants, joints, [[0.1, 0.78], [0.54, 0.86], [0.86, 1]]),
    shorts: shorts(pants, joints),
    legs: bareLegs(joints),
    socks: socks(joints),
  };
}

/** Under a vest the golfer wears a white polo, and with a white one the other way round. */
const underVest = (outfit: Outfit): string => (outfit.topDye === 'white' ? dyeOf('white').trim : WHITE);

function piecesOf(parts: Record<string, Part>, outfit: Outfit): Piece[] {
  const [hat, top, legs, shoes] = [dyeOf(outfit.hatDye), dyeOf(outfit.topDye), dyeOf(outfit.legsDye), dyeOf(outfit.shoesDye)];
  const pieces: Piece[] = [
    [parts.head!, SKIN_COLOR, SKIN],
    [parts.eyes!, '#ffffff', EYE],
    [parts.shoes!, shoes.color, SHOE],
    [parts.soles!, '#d8d2c4', SHOE],
  ];
  if (outfit.hat === 'none') {
    pieces.push([parts.hair!, HAIR_COLOR, HAIR]);
  } else {
    const hair = { bucket: 'hairInBucket', cap: 'hairInCap', visor: 'hairInVisor', beanie: 'hairInBeanie' }[outfit.hat];
    // The beanie is the only hat with a picture: it is knitted.
    pieces.push([parts[hair]!, HAIR_COLOR, HAIR], [parts[outfit.hat]!, hat.color, outfit.hat === 'beanie' ? KNIT : SEWN]);
  }

  if (outfit.top === 'hoodie') {
    pieces.push([parts.hands!, SKIN_COLOR, SKIN], [parts.hoodie!, top.color, HOODIE], [parts.hood!, top.color, HOODIE]);
  } else {
    pieces.push([parts.arms!, SKIN_COLOR, SKIN]);
    // A vest hangs over the trousers, a polo is tucked in.
    if (outfit.top === 'argyle') pieces.push([parts.tee!, top.color, SHIRT], [parts.collar!, underVest(outfit), SEWN]);
    else pieces.push([parts.polo!, top.color, SHIRT], [parts.collar!, outfit.top === 'stripes' ? top.trim : top.color, SEWN], [parts.belt!, BELT_COLOR, LEATHER], [parts.buckle!, STEEL, LEATHER]);
  }

  if (outfit.legs === 'shorts') pieces.push([parts.shorts!, legs.color, TROUSERS], [parts.legs!, SKIN_COLOR, SKIN], [parts.socks!, WHITE, SEWN]);
  else pieces.push([parts.trousers!, legs.color, TROUSERS]);
  return pieces;
}

/** Puts the dressed golfer into one mesh. */
function dress(pieces: readonly Piece[]): THREE.BufferGeometry {
  const corners = pieces.reduce((total, [part]) => total + part.position.length / 3, 0);
  const position = new Float32Array(corners * 3);
  const normal = new Int8Array(corners * 4);
  const place = new Float32Array(corners * 2);
  const tint = new Uint8Array(corners * 4);
  const joints = new Uint16Array(corners * 4);
  const weights = new Uint8Array(corners * 4);
  const index = new Uint32Array(pieces.reduce((total, [part]) => total + part.index.length, 0));
  let first = 0;
  let used = 0;
  for (const [part, hex, stuff] of pieces) {
    const count = part.position.length / 3;
    const color = rgb(hex);
    position.set(part.position, first * 3);
    place.set(part.uv, first * 2);
    weights.set(part.weights, first * 4);
    for (let i = 0; i < count; i += 1) {
      for (let k = 0; k < 3; k += 1) {
        normal[(first + i) * 4 + k] = part.normal[i * 3 + k]! * 127;
        tint[(first + i) * 4 + k] = color[k]!;
      }
      tint[(first + i) * 4 + 3] = stuff * APART;
      for (let k = 0; k < 4; k += 1) joints[(first + i) * 4 + k] = part.joints[i * 4 + k]! * 3;
    }
    for (let i = 0; i < part.index.length; i += 1) index[used + i] = part.index[i]! + first;
    first += count;
    used += part.index.length;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
  geometry.setAttribute('uv', new THREE.BufferAttribute(place, 2));
  geometry.setAttribute('tint', new THREE.BufferAttribute(tint, 4, true));
  geometry.setAttribute('joints', new THREE.BufferAttribute(joints, 4));
  geometry.setAttribute('weights', new THREE.BufferAttribute(weights, 4, true));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}

/** What the material has to know of an outfit. */
const cloth = {
  /** The second colour of the shirt, and the shirt under a vest. */
  trim: uniform(new THREE.Vector3(1, 1, 1)),
  under: uniform(new THREE.Vector3(1, 1, 1)),
  /** 1 for a shirt with that pattern. */
  stripes: uniform(0),
  argyle: uniform(0),
};

/** 1 within `half` of a line, for a place that is `off` it. The edge is as soft as a pixel is wide. */
const line = (off: Formula, half: number): Formula => float(1).sub(smoothstep(half, fwidth(off).mul(1.2).add(half), abs(off)));
/** 1 where a number is more than 0. */
const past = (value: Formula): Formula => smoothstep(fwidth(value).mul(-0.6), fwidth(value).mul(0.6), value);

/** The shirt: `color` is what it is dyed, and `rest` where the place is on the body. */
function shirtPaint(color: Formula, rest: Formula, joints: Record<string, Vec3>): { color: Formula; seam: Formula } {
  const [shoulder, elbow] = [joints.armR!, joints.foreR!];
  const arm = new THREE.Vector3(elbow.x - shoulder.x, elbow.y - shoulder.y, elbow.z - shoulder.z).normalize();
  // Both arms are one here. `down` is how far down the sleeve a place is, in metres.
  const down: Formula = dot(vec3(abs(rest.x), rest.y, rest.z).sub(vec3(shoulder.x, shoulder.y, shoulder.z)), vec3(arm.x, arm.y, arm.z));
  const { x, y, z } = rest;
  // The arms are held out: beside this line, and above the waist, is a sleeve.
  const [armhole, chest] = [abs(x).sub(0.186), step(1.25, z)];
  const onSleeve = past(armhole).mul(chest);
  const front = step(0.05, y);
  const middle = x.sub(0.004);

  // A polo has an edge on its sleeves, and three buttons on a strip of cloth in front.
  const cuff = onSleeve.mul(past(down.sub(0.143)));
  const strip = front.mul(past(z.sub(1.365))).mul(float(1).sub(past(z.sub(1.5))));
  const button: Formula = max(max(line(vec3(middle, z.sub(1.462), 0).length(), 0.0048), line(vec3(middle, z.sub(1.424), 0).length(), 0.0048)), line(vec3(middle, z.sub(1.386), 0).length(), 0.0048)).mul(front);
  const edges = max(line(abs(middle).sub(0.0165), 0.0008).mul(strip), line(z.sub(1.366), 0.0008).mul(step(abs(middle), 0.0165)).mul(front));

  const row = mix(z.div(0.058), down.div(0.046).add(0.12), onSleeve);
  const striped = past(float(0.17).sub(abs(fract(row).sub(0.5)))).mul(mix(step(z, 1.425), step(0.02, down), onSleeve));

  // The vest: diamonds with thin lines across them, and a deep neck. `round` is how far round the body a place is.
  const round = atan(x, y.sub(0.02)).mul(0.17);
  const diamond = (shift: number): Formula => abs(fract(round.div(0.076).add(shift)).sub(0.5)).add(abs(fract(z.div(0.104).add(shift)).sub(0.5))).sub(0.25);
  const check = past(diamond(0).negate());
  const thread = line(diamond(0.5), 0.016);
  const neck: Formula = mix(float(-1), z.sub(1.335).mul(0.5).sub(abs(middle)), front);
  const open = past(neck);
  const ribs = max(max(past(neck.add(0.011)).sub(open), past(armhole.add(0.011)).mul(chest)), past(float(0.945).sub(z)));
  const knitted = mix(mix(mix(color, cloth.trim, check.mul(0.62)), cloth.trim, thread.mul(0.85)), cloth.trim, ribs);
  const vest = mix(knitted, cloth.under, max(onSleeve, open));

  const plain = mix(color, cloth.trim, max(cuff.mul(0.94), striped.mul(cloth.stripes)));
  return {
    color: mix(mix(plain, cloth.trim, button), vest, cloth.argyle),
    seam: max(max(edges, line(down.sub(0.143), 0.0009).mul(onSleeve)).mul(float(1).sub(cloth.argyle)), line(neck, 0.0012).mul(cloth.argyle)),
  };
}

/** The seams of the hoodie: the pocket in front, and the ribbed ends of the sleeves and of the body. */
function hoodieSeams(rest: Formula, joints: Record<string, Vec3>): Formula {
  const [elbow, wrist] = [joints.foreR!, joints.handR!];
  const arm = new THREE.Vector3(wrist.x - elbow.x, wrist.y - elbow.y, wrist.z - elbow.z);
  const left = arm.length() - 0.055;
  arm.normalize();
  const side = abs(rest.x);
  /** How far below the elbow a place on a sleeve is. */
  const down: Formula = dot(vec3(side, rest.y, rest.z).sub(vec3(elbow.x, elbow.y, elbow.z)), vec3(arm.x, arm.y, arm.z));
  const onArm = step(0.3, side);
  const cuff = onArm.mul(step(left, down));
  const hem = float(1).sub(onArm).mul(step(rest.z, 0.965));
  const ribs = line(fract(atan(rest.x, rest.y.sub(0.02)).mul(24)).sub(0.5), 0.12).mul(hem).mul(0.6);
  const ends = max(line(down.sub(left), 0.0012).mul(onArm), line(rest.z.sub(0.965), 0.0012).mul(float(1).sub(onArm)));
  // The pocket gets narrower toward its top: that is where the hands go in.
  const wide = float(0.125).sub(max(rest.z.sub(1.01), 0).mul(0.5));
  const inside = step(0.05, rest.y).mul(step(rest.z, 1.13)).mul(step(0.965, rest.z));
  const pocket = max(line(side.sub(wide), 0.0011).mul(inside), line(rest.z.sub(1.129), 0.0011).mul(step(side, wide)).mul(step(0.05, rest.y)));
  const armhole = line(side.sub(0.186), 0.001).mul(step(1.37, rest.z));
  return max(max(max(ribs, ends), max(pocket, armhole)), cuff.mul(0.25));
}

function golferMaterial(rows: Formula, map: THREE.Texture, at0: Record<string, Vec3>): THREE.Material {
  const joints: Formula = attribute('joints', 'uvec4');
  const weights: Formula = attribute('weights', 'vec4');
  const row = (k: number): Formula => {
    const of = (axis: 'x' | 'y' | 'z' | 'w'): Formula => rows.element(joints[axis].add(uint(k))).mul(weights[axis]);
    return of('x').add(of('y')).add(of('z')).add(of('w'));
  };
  const [r0, r1, r2] = [row(0).toVar(), row(1).toVar(), row(2).toVar()];
  const at = vec4(positionGeometry, 1);
  const facing: Formula = (attribute('normal', 'vec4') as Formula).xyz;
  const normal: Formula = normalize(varying(vec3(dot(r0.xyz, facing), dot(r1.xyz, facing), dot(r2.xyz, facing))));
  const rest: Formula = varying(positionGeometry);
  const tint: Formula = attribute('tint', 'vec4');
  const stuff = floor(tint.a.mul(255 / APART).add(0.5));
  const is = (kind: number): Formula => step(abs(stuff.sub(kind)), 0.25);
  const [hair, shirt, trousers, sewn, hoodie] = [is(HAIR), is(SHIRT), is(TROUSERS), is(SEWN), is(HOODIE)];
  const place: Formula = uv();

  // The left hand has a glove on. It ends just above the wrist, with a band round it.
  const [wrist, knuckle] = [at0.handL!, at0.knuckleL!];
  const hand = new THREE.Vector3(knuckle.x - wrist.x, knuckle.y - wrist.y, knuckle.z - wrist.z).normalize();
  const along: Formula = dot(rest.sub(vec3(wrist.x, wrist.y, wrist.z)), vec3(hand.x, hand.y, hand.z));
  const glove = is(SKIN).mul(step(rest.x, -0.4)).mul(past(along.add(0.014)));
  const skin = is(SKIN).sub(glove);

  // The picture gives folds and skin. What was made without it is plain, and the trousers are not worn-out jeans.
  const picture: Formula = texture(map, place);
  const made = max(sewn, is(LEATHER));
  const faded = trousers.mul(smoothstep(0.88, 0.95, rest.z).mul(0.5).add(0.5));
  const look = mix(mix(picture.rgb, vec3(picture.r), hair), vec3(0.5), max(made, max(faded, glove.mul(0.6))));
  const dressed = shirtPaint(tint.rgb, rest, at0);
  const dyed = mix(mix(tint.rgb, dressed.color, shirt), vec3(0.93, 0.925, 0.9), glove);
  // Seams, and rows of stitches: too far away to be seen one by one, they are gone.
  const stitches = fract(place.y.add(0.5)).sub(0.5);
  const seams = max(line(place.x, 0.0009), line(stitches, 0.05).mul(float(1).sub(smoothstep(0.15, 0.5, fwidth(place.y)))).mul(0.8)).mul(sewn);
  const dark = max(max(seams, dressed.seam.mul(shirt)), max(hoodieSeams(rest, at0).mul(hoodie), line(along.sub(0.006), 0.0008).mul(glove)));

  // Cloth and skin are never as strong in colour as the same colour on a screen.
  const shown = dyed.mul(look).mul(2).min(1).mul(dark.mul(-0.2).add(1));
  const deep = pow(shown, vec3(2.1));
  const grey = dot(deep, vec3(0.3, 0.55, 0.15));
  const color = mix(deep, vec3(grey), 0.15).mul(0.88);
  const sunny = golferShade();
  const woven = max(max(max(is(KNIT), hoodie), max(shirt, trousers)), max(sewn, glove));
  let light = lit({
    color,
    normal,
    sun: sunny,
    gloss: skin.mul(0.13).add(hair.mul(0.1)).add(is(SHOE).mul(0.16)).add(is(EYE).mul(0.8)).add(is(LEATHER).mul(0.4)).add(woven.mul(0.03)),
    polish: float(14).add(is(EYE).mul(110)).add(hair.mul(10)).add(is(LEATHER).mul(26)),
    through: skin.mul(vec3(0.14, 0.03, 0.01)),
  });
  // The fibres on the edge of cloth catch the light, and the sun goes a little round it.
  const eye = normalize(cameraPosition.sub(positionWorld));
  const edge = pow(float(1).sub(max(dot(normal, eye), 0)), 3);
  const wrapped = max(dot(normal, sunWay).add(0.3), 0).mul(sunny).mul(0.16);
  light = light.add(color.mul(woven).mul(edge.mul(air.sky.mul(0.42).mul(openSky(normal)).add(air.sun.mul(wrapped)))));

  const cover = mix(float(1), smoothstep(0.32, 0.62, picture.b), hair);
  const material = paint(light, { alpha: cover, cutout: true, double: true });
  material.positionNode = vec3(dot(r0, at), dot(r1, at), dot(r2, at));
  // Cloth does not shade itself: only what is a few centimetres nearer to the sun does.
  material.receivedShadowPositionNode = positionWorld.add(sunWay.mul(0.03));
  return material;
}

/** A club with its grip at the origin, the shaft along y and the toe of the head toward x. */
function clubShape(kind: 'wood' | 'iron' | 'putter', length: number, lie: number): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  /** 0 grip, 1 shaft, 2 head, 3 face. */
  const part: number[] = [];
  const index: number[] = [];
  const tube = (y0: number, y1: number, r0: number, r1: number, what: number): void => {
    const first = position.length / 3;
    const sides = 7;
    for (const [y, r] of [[y0, r0], [y1, r1]] as const) {
      for (let k = 0; k <= sides; k += 1) {
        const angle = (k / sides) * Math.PI * 2;
        position.push(Math.cos(angle) * r, y, Math.sin(angle) * r);
        normal.push(Math.cos(angle), 0, Math.sin(angle));
        part.push(what);
      }
    }
    for (let k = 0; k < sides; k += 1) index.push(first + k, first + k + sides + 1, first + k + 1, first + k + 1, first + k + sides + 1, first + k + sides + 2);
  };
  tube(-0.03, 0.25, 0.0125, 0.0105, 0);
  tube(0.25, length - 0.03, 0.0062, 0.0048, 1);
  // The head lies level at address: along the ground away from the golfer, and up.
  const long = [Math.sin(lie), Math.cos(lie), 0];
  const up = [Math.cos(lie), -Math.sin(lie), 0];
  const ball = new THREE.IcosahedronGeometry(1, 2);
  const from = ball.getAttribute('position');
  const [wide, tall, deep, back] = kind === 'wood' ? [0.058, 0.03, 0.05, 0.032] : kind === 'iron' ? [0.04, 0.026, 0.008, 0.004] : [0.052, 0.013, 0.014, 0.004];
  const first = position.length / 3;
  for (let i = 0; i < from.count; i += 1) {
    let [x, y, z] = [from.getX(i), from.getY(i), from.getZ(i)];
    // An iron is a blade, a putter a bar: flat faces, not a ball.
    if (kind !== 'wood') {
      const box = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
      [x, y, z] = [x / box, y / box, z / box];
    }
    // A wood is flat on its face, and an iron is thicker at the sole.
    const along = x * wide + wide * 0.82;
    const high = y * tall * (kind === 'iron' ? 1 - 0.25 * x : 1) + tall;
    const front = (kind === 'wood' ? Math.min(z, 0.55) : z) * deep * (kind === 'iron' ? 1 - 0.45 * y : 1) - back;
    position.push(long[0]! * along + up[0]! * high, length - HEAD_DOWN + long[1]! * along + up[1]! * high, front);
    const n = [x / wide, y / tall, z / deep];
    const s = Math.hypot(n[0]!, n[1]!, n[2]!);
    normal.push((long[0]! * n[0]! + up[0]! * n[1]!) / s, (long[1]! * n[0]! + up[1]! * n[1]!) / s, n[2]! / s);
    part.push(z > 0.5 ? 3 : 2);
  }
  const ids = ball.getIndex();
  for (let i = 0; i < from.count; i += 1) index.push(first + (ids ? ids.getX(i) : i));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
  geometry.setIndex(index);
  return geometry;
}

/** The sole of a club head is this far past the end of the shaft. */
const HEAD_DOWN = 0.02;

function clubMaterial(kind: 'wood' | 'iron' | 'putter'): THREE.Material {
  const what: Formula = varying(attribute('part', 'float'));
  const is = (value: number): Formula => step(abs(what.sub(value)), 0.4);
  const head = kind === 'wood' ? vec3(...tone('#1d2430')) : vec3(...tone('#b9bcc2'));
  const color = vec3(...tone('#1a1a1c')).mul(is(0)).add(vec3(...tone(kind === 'wood' ? '#2a2c30' : '#c4c6ca')).mul(is(1))).add(head.mul(is(2))).add(vec3(...tone('#cfd2d6')).mul(is(3)));
  const material = paint(lit({ color, normal: normalize(normalWorld), gloss: float(0.75).sub(is(0).mul(0.7)), polish: float(48) }), { double: true });
  return material;
}

export interface GolferLook {
  objects: THREE.Object3D[];
  /**
   * Stands the golfer to a ball for a shot in a direction and shows a moment of the swing.
   * `ground` gives the height of the ground at a place.
   */
  pose(ballX: number, ballZ: number, heading: number, hold: HoldName, moment: Moment, manner: Manner, ground: (x: number, z: number) => number): void;
  hide(): void;
  wear(outfit: Outfit): void;
  /** Where the golfer's feet are, after `pose`. */
  feet: { x: number; y: number; z: number };
}

export async function createGolfer(map: THREE.Texture): Promise<GolferLook> {
  const model = readModel(await readAsset(personFile));
  const skeleton = skeletonOf(model.joints);
  const numbers = new Float32Array(BONES.length * ROWS);
  const parts = wardrobe(model);
  const mesh = new THREE.Mesh(dress(piecesOf(parts, newOutfit())), golferMaterial(buffer(numbers as unknown as number[], 'vec4', BONES.length * 3), map, model.joints));
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  const clubs = {
    wood: new THREE.Mesh(clubShape('wood', HOLDS.wood.length, HOLDS.wood.lie), clubMaterial('wood')),
    long: new THREE.Mesh(clubShape('iron', HOLDS.long.length, HOLDS.long.lie), clubMaterial('iron')),
    iron: new THREE.Mesh(clubShape('iron', HOLDS.iron.length, HOLDS.iron.lie), clubMaterial('iron')),
    wedge: new THREE.Mesh(clubShape('iron', HOLDS.wedge.length, HOLDS.wedge.lie), clubMaterial('iron')),
    chip: new THREE.Mesh(clubShape('iron', HOLDS.chip.length, HOLDS.chip.lie), clubMaterial('iron')),
    putter: new THREE.Mesh(clubShape('putter', HOLDS.putter.length, HOLDS.putter.lie), clubMaterial('putter')),
  } satisfies Record<HoldName, THREE.Mesh>;
  for (const club of Object.values(clubs)) {
    club.frustumCulled = false;
    club.castShadow = true;
    club.matrixAutoUpdate = false;
    club.visible = false;
  }
  const posed = newPosed();
  const feet = { x: 0, y: 0, z: 0 };
  const basis = new THREE.Matrix4();
  return {
    objects: [mesh, ...Object.values(clubs)],
    feet,
    pose(ballX, ballZ, heading, holdName, moment, manner, ground) {
      const hold = HOLDS[holdName];
      poseGolfer(skeleton, hold, moment, posed, manner);
      // The golfer's right is away from the target, its front is to the right of the shot.
      const dx = Math.sin(heading);
      const dz = -Math.cos(heading);
      const [rightX, rightZ] = [-dx, -dz];
      const [frontX, frontZ] = [-dz, dx];
      const ball = ballSpot(hold);
      feet.x = ballX - rightX * ball.x - frontX * ball.y;
      feet.z = ballZ - rightZ * ball.x - frontZ * ball.y;
      feet.y = ground(feet.x, feet.z);
      for (let bone = 0; bone < BONES.length; bone += 1) {
        const at = bone * ROWS;
        const m = posed.bones;
        for (let k = 0; k < 4; k += 1) {
          const [x, y, z] = [m[at + k]!, m[at + 4 + k]!, m[at + 8 + k]!];
          numbers[at + k] = rightX * x + frontX * y + (k === 3 ? feet.x : 0);
          numbers[at + 4 + k] = z + (k === 3 ? feet.y : 0);
          numbers[at + 8 + k] = rightZ * x + frontZ * y + (k === 3 ? feet.z : 0);
        }
      }
      mesh.visible = true;
      const world = (p: { x: number; y: number; z: number }, move: boolean): [number, number, number] => [
        rightX * p.x + frontX * p.y + (move ? feet.x : 0),
        p.z + (move ? feet.y : 0),
        rightZ * p.x + frontZ * p.y + (move ? feet.z : 0),
      ];
      const { grip, shaft, toe } = posed.club;
      const [ox, oy, oz] = world(grip, true);
      const [sx, sy, sz] = world(shaft, false);
      const [tx, ty, tz] = world(toe, false);
      // The third way of the club: out of its face.
      const [fx, fy, fz] = [ty * sz - tz * sy, tz * sx - tx * sz, tx * sy - ty * sx];
      basis.set(tx, sx, fx, ox, ty, sy, fy, oy, tz, sz, fz, oz, 0, 0, 0, 1);
      for (const [name, club] of Object.entries(clubs)) {
        club.visible = name === holdName;
        if (club.visible) {
          club.matrix.copy(basis);
          club.matrixWorld.copy(basis);
          club.matrixWorldNeedsUpdate = false;
        }
      }
    },
    hide() {
      mesh.visible = false;
      for (const club of Object.values(clubs)) club.visible = false;
    },
    wear(outfit) {
      const old = mesh.geometry;
      mesh.geometry = dress(piecesOf(parts, outfit));
      old.dispose();
      const share = (hex: string): [number, number, number] => rgb(hex).map((part) => part / 255) as [number, number, number];
      cloth.trim.value.set(...share(dyeOf(outfit.topDye).trim));
      cloth.under.value.set(...share(underVest(outfit)));
      cloth.stripes.value = outfit.top === 'stripes' ? 1 : 0;
      cloth.argyle.value = outfit.top === 'argyle' ? 1 : 0;
    },
  };
}
