/**
 * The light in the clearing, for every material of the game: a high sun through the trees, the sky between them,
 * green light from the leaves all round, and brown light from the ground.
 *
 * The materials do this arithmetic themselves, down to the color that goes to the screen. That is one pass over the
 * picture, without the extra buffers that three.js needs for its own lights and tone mapping, and a phone feels the
 * difference.
 *
 * x is to the right, y up, z towards us. The ground is at y = 0, and the middle of the clearing at 0, 0.
 */
import * as THREE from 'three/webgpu';
import { Discard, Fn, cameraPosition, clamp, cross, dFdx, dFdy, dot, exp, float, fract, max, mix, normalize, positionWorld, pow, screenCoordinate, shadow, sign, sin, smoothstep, sqrt, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';

// The types of TSL follow every step of a formula. Those here are long, and only their results matter.
export type Formula = any;

/** Seconds since the start, for everything that moves by itself, like leaves. */
export const clock = uniform(0);

/** Where the sun stands. */
export const SUN = new THREE.Vector3(0.46, 0.76, 0.4).normalize();
export const sunWay: Formula = vec3(SUN.x, SUN.y, SUN.z);
export const sunlight: Formula = vec3(5.0, 4.35, 3.25);
const skyUp: Formula = vec3(0.62, 0.8, 0.95);
const leavesAround: Formula = vec3(0.42, 0.47, 0.33);
const groundBelow: Formula = vec3(0.3, 0.24, 0.13);
/** The haze between the trees, and how it glows towards the sun. */
const haze: Formula = vec3(0.25, 0.32, 0.20);
const hazeInSun: Formula = vec3(0.78, 0.74, 0.42);

/** This many metres round the gorilla things throw a sharp shadow. */
export const SHADOW_REACH = 17;

export const sun = new THREE.DirectionalLight('#ffffff', 1);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.03;
sun.shadow.radius = 2;
Object.assign(sun.shadow.camera, { left: -SHADOW_REACH, right: SHADOW_REACH, top: SHADOW_REACH, bottom: -SHADOW_REACH, near: 1, far: 90 });

/** One node for all materials, because each node would draw a shadow map of its own. */
const sharp: Formula = shadow(sun);
const focus = uniform(new THREE.Vector3());

const right = new THREE.Vector3(0, 1, 0).cross(SUN).normalize();
const over = new THREE.Vector3().copy(SUN).cross(right);

/** Moves the sharp shadows to a place. They move in whole pixels, so that their edges do not crawl. */
export function aimSun(x: number, z: number): void {
  focus.value.set(x, 0, z);
  const pixel = (SHADOW_REACH * 2) / sun.shadow.mapSize.x;
  const u = focus.value.dot(right);
  const v = focus.value.dot(over);
  const place = sun.target.position.copy(focus.value);
  place.addScaledVector(right, Math.round(u / pixel) * pixel - u).addScaledVector(over, Math.round(v / pixel) * pixel - v);
  sun.position.copy(place).addScaledVector(SUN, 45);
  sun.target.updateMatrixWorld();
  sun.updateMatrixWorld();
}

/** Where right and up are on the screen, for everything that turns to the eye. */
export const seenRight = uniform(new THREE.Vector3(1, 0, 0));
export const seenUp = uniform(new THREE.Vector3(0, 1, 0));

/** Tells the materials where the eye looks. */
export function aimEye(eye: THREE.Camera): void {
  seenRight.value.setFromMatrixColumn(eye.matrixWorld, 0);
  seenUp.value.setFromMatrixColumn(eye.matrixWorld, 1);
}

/** How much sun comes through the leaves over every place on the ground. The stage puts the picture in. */
const everywhere = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
everywhere.needsUpdate = true;
export const canopy = texture(everywhere);
/** The picture is this many metres wide. */
export const CANOPY = 84;

/** 0 in the shade of the trees, 1 in the sun. A place high up gets the light of the place on the ground behind it. */
export const throughLeaves: Formula = Fn(([at]: [Formula]) => canopy.sample(at.xz.sub(sunWay.xz.mul(at.y.div(sunWay.y))).div(CANOPY).add(0.5)).r);

/** The sun at this place of the picture, 0 to 1. */
export const sunHere: Formula = Fn(() => {
  const away = positionWorld.xz.sub(focus.xz).length();
  return mix(sharp, float(1), smoothstep(SHADOW_REACH * 0.8, SHADOW_REACH * 0.97, away)).mul(throughLeaves(positionWorld));
});

/** The color of the haze in front of a place: it glows towards the sun. */
export const hazeAt: Formula = Fn(([place]: [Formula]) => mix(haze, hazeInSun, pow(max(dot(normalize(place.sub(cameraPosition)), sunWay).mul(0.5).add(0.5), 0), 5)));

/** What the air does to light on its way to the eye: far things sink into the haze. */
export const inAir: Formula = Fn(([light, place]: [Formula, Formula]) => {
  const through = exp(max(place.sub(cameraPosition).length().sub(10), 0).mul(-0.0085));
  return mix(hazeAt(place), light, through);
});

/** From light to the color on the screen: a film curve, and a little noise against bands. */
export const develop: Formula = Fn(([light]: [Formula]) => {
  const x = max(light, 0).mul(0.52);
  const film = x.mul(x.mul(2.51).add(0.03)).div(x.mul(x.mul(2.43).add(0.59)).add(0.14));
  const screen = pow(clamp(film, 0, 1), vec3(1 / 2.2));
  const noise = fract(sin(dot(screenCoordinate.xy, vec2(12.9898, 78.233))).mul(43758.5453));
  return screen.add(noise.sub(0.5).mul(1 / 255));
});

/** The light from everywhere but the sun, for a surface that looks in direction `normal`. */
export const around: Formula = Fn(([normal]: [Formula]) => {
  const up = normal.y;
  return mix(mix(leavesAround, skyUp, max(up, 0)), groundBelow, max(up.negate(), 0).mul(0.8));
});

export interface Surfacing {
  /** The color of the thing itself. */
  color: Formula;
  normal: Formula;
  /** Sun that reaches it, 0 to 1. */
  sun: Formula;
  /** How much of its surroundings it sees, 0 to 1. */
  open?: Formula;
  /** How much it shines, 0 to 1, and how sharp that is. */
  gloss?: Formula;
  polish?: Formula;
  /** Sunlight that comes through from behind: leaves, ears, cloth. */
  through?: Formula;
}

/** The light that leaves a surface towards the eye. */
export function lit({ color, normal, sun: sunny, open = float(1), gloss, polish = float(24), through }: Surfacing): Formula {
  const facing = dot(normal, sunWay);
  let light = sunlight.mul(max(facing, 0)).mul(sunny);
  if (through) light = light.add(sunlight.mul(max(facing.negate(), 0)).mul(sunny).mul(through));
  const shade = color.mul(light.add(around(normal).mul(open)));
  if (!gloss) return shade;
  const eye = normalize(cameraPosition.sub(positionWorld));
  const halfway = normalize(eye.add(sunWay));
  const glint = pow(max(dot(normal, halfway), 0.001), polish).mul(polish.mul(0.045).add(0.35)).mul(sunny).mul(smoothstep(0, 0.1, facing));
  const edge = pow(float(1).sub(max(dot(normal, eye), 0)), 5);
  const mirrored = around(normalize(eye.negate().reflect(normal)));
  return shade.add(sunlight.mul(glint).mul(gloss).mul(0.3)).add(mirrored.mul(edge.mul(0.7).add(0.04)).mul(gloss).mul(open));
}

/** A normal bent by a picture of bumps, without any other help than how the picture lies on the surface. `bumps` is from -1 to 1. */
export const bent: Formula = Fn(([normal, uv, bumps]: [Formula, Formula, Formula]) => {
  const px = dFdx(positionWorld);
  const py = dFdy(positionWorld);
  const ux: Formula = dFdx(uv);
  const uy: Formula = dFdy(uv);
  const a = cross(py, normal);
  const b = cross(normal, px);
  const along = a.mul(ux.x).add(b.mul(uy.x));
  const across = a.mul(ux.y).add(b.mul(uy.y));
  const size = float(1).div(sqrt(max(max(dot(along, along), dot(across, across)), 1e-12)));
  const hand = sign(dot(cross(px, py), normal));
  return normalize(along.mul(bumps.x).add(across.mul(bumps.y)).mul(size).mul(hand).add(normal.mul(bumps.z)));
});

/**
 * The simplest phones have one sample for each pixel, so a pixel cannot be covered in part: it is there or not. Of a veil some
 * are there, by a pattern that the eye does not see.
 */
const cut: Formula = Fn(([color, alpha]: [Formula, Formula], builder: THREE.NodeBuilder) => {
  const grain: Formula = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189));
  if (builder.renderer.samples === 0) Discard(alpha.lessThanEqual(grain));
  else Discard(alpha.lessThanEqual(0.02));
  return vec4(color, alpha);
});

/** What is so close to the eye that it would hide the fight gets thin, by the same pattern, and is gone when it touches it. */
const thin: Formula = Fn(([color]: [Formula]) => {
  const grain: Formula = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189));
  Discard(smoothstep(0.9, 2.7, positionWorld.sub(cameraPosition).length()).lessThanEqual(grain.mul(0.98)));
  return vec4(color, 1);
});

/** One can see it from both sides. three.js would draw a thing that lets light through twice for that: its back, and then its front. */
export function bothSides(material: THREE.Material): void {
  material.side = THREE.DoubleSide;
  material.forceSinglePass = true;
}

/** A material whose color, light and all, is the result of a formula. A `cutout` has holes with sharp edges, like leaves: `alpha` is 0 there. `thins`: see above. */
export function paint(light: Formula, options: { alpha?: Formula; cutout?: boolean; double?: boolean; thins?: boolean } = {}): THREE.MeshBasicNodeMaterial {
  const material = new THREE.MeshBasicNodeMaterial();
  const color = develop(inAir(light, positionWorld));
  material.fragmentNode = options.cutout ? cut(color, options.alpha) : options.thins ? thin(color) : vec4(color, options.alpha ?? 1);
  if (options.cutout) {
    material.alphaToCoverage = true;
    // The picture itself stays solid: half-covered edges must not let the app behind the game shine through.
    material.blending = THREE.CustomBlending;
    material.blendSrc = THREE.OneFactor;
    material.blendDst = THREE.ZeroFactor;
    material.blendSrcAlpha = THREE.ZeroFactor;
    material.blendDstAlpha = THREE.OneFactor;
  } else if (options.alpha) {
    material.transparent = true;
    material.depthWrite = false;
  }
  if (options.double) bothSides(material);
  return material;
}

/** A number from 0 to 1 that is the same every time for the same place. */
export const chance: Formula = Fn(([at]: [Formula]) => fract(sin(dot(at, vec2(127.1, 311.7))).mul(43758.5453)));
