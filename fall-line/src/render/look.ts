/**
 * The light on the mountain, for every material of the game: the sun, the sky, and the light that sunny
 * snow throws back. The colors are those of the mood, which also painted the mountains far away.
 *
 * The materials do this arithmetic themselves, down to the color that goes to the screen. That is one pass
 * over the picture, without the extra buffers that three.js needs for its own lights and tone mapping, and
 * a phone feels the difference.
 *
 * Directions and places are those of a run: x to the right, y down the valley, z up.
 */
import * as THREE from 'three/webgpu';
import { Discard, Fn, cameraPosition, clamp, dot, exp, float, fract, max, mix, normalize, positionWorld, pow, screenCoordinate, shadow, sin, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { develop as filmed, sunOf, type Mood, type Rgb } from '../world/light';
import { AFTER, BEFORE, HALF, type RunPlan } from '../world/runs';

// The types of TSL follow every step of a formula. Those here are long, and only their results matter.
export type Formula = any;

/** Seconds since the start, for everything that moves by itself, like flags. */
export const clock = uniform(0);
/** Where the racer is: the sharp shadow is theirs. */
export const focus = uniform(new THREE.Vector3());
/** How high the snow is under them. */
export const under = uniform(0);

const color = (): { value: THREE.Vector3 } & Formula => uniform(new THREE.Vector3());
export const sunWay = color();
export const sunlight = color();
export const skylight = color();
export const bounce = color();
const skyLow = color();
const skyAway = color();
const skyHigh = color();
const glow = color();
export const air = color();
/** The mist in the valley, as it looks on the screen. */
export const mist = color();
/** Metres of air that hide half of what is behind it. */
const clear = uniform(5000);
/** 1 while one looks at the whole mountain from over the valley: the air is clear then. */
export const aloft = uniform(0);
/** The length of the run with its ends, for the light map. */
const reachLong = uniform(1000);

/** This many metres round the racer, seen from the sun, get a sharp shadow. */
export const SHADOW_REACH = 4.2;

export const sun = new THREE.DirectionalLight('#ffffff', 1);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.bias = -0.0012;
sun.shadow.normalBias = 0.012;
sun.shadow.radius = 2;
Object.assign(sun.shadow.camera, { left: -SHADOW_REACH, right: SHADOW_REACH, top: SHADOW_REACH, bottom: -SHADOW_REACH, near: 1, far: 140 });

/** One node for all materials, because each node would draw a shadow map of its own. */
const sharp: Formula = shadow(sun);

const toSun = new THREE.Vector3(0, 0, 1);
const right = new THREE.Vector3();
const over = new THREE.Vector3();

const set = (to: { value: THREE.Vector3 }, [r, g, b]: Rgb): void => {
  to.value.set(r, g, b);
};

/** The color of snow. In the sun it is a little warm. */
export const SNOW = vec3(1, 0.915, 0.95);

/** The light of a run. */
export function setMood(mood: Mood, plan: RunPlan): void {
  const [x, y, z] = sunOf(mood);
  toSun.set(x, y, z);
  sunWay.value.copy(toSun);
  set(sunlight, mood.sunlight);
  set(skylight, mood.skylight);
  set(bounce, mood.bounce);
  set(skyLow, mood.skyLow);
  set(skyAway, mood.skyAway);
  set(skyHigh, mood.skyHigh);
  set(glow, mood.glow);
  set(air, mood.air);
  set(mist, [filmed(mood.air[0] * 1.12), filmed(mood.air[1] * 1.1), filmed(mood.air[2] * 1.06)]);
  clear.value = 3600;
  reachLong.value = plan.long + BEFORE + AFTER;
}

/** Moves the sharp shadow to the racer. It moves in whole pixels, so that its edges do not crawl. */
export function aimSun(x: number, y: number, z: number, ground: number): void {
  focus.value.set(x, y, z);
  under.value = ground;
  right.set(0, 0, 1).cross(toSun).normalize();
  over.copy(toSun).cross(right);
  const pixel = (SHADOW_REACH * 2) / sun.shadow.mapSize.x;
  const u = focus.value.dot(right);
  const v = focus.value.dot(over);
  const place = sun.target.position.copy(focus.value);
  place.addScaledVector(right, Math.round(u / pixel) * pixel - u).addScaledVector(over, Math.round(v / pixel) * pixel - v);
  sun.position.copy(place).addScaledVector(toSun, 40);
  sun.target.updateMatrixWorld();
  sun.updateMatrixWorld();
}

/** The color of the clear sky in a direction. */
export const skyAt: Formula = Fn(([way]: [Formula]) => {
  const near = max(dot(way, sunWay), 0);
  const base = mix(mix(skyAway, skyLow, dot(way.xy, normalize(sunWay.xy)).mul(0.5).add(0.5)), skyHigh, pow(clamp(way.z, 0, 1), 0.44));
  return mix(base, skyLow.mul(1.25), pow(near, 9).mul(0.45)).add(glow.mul(pow(near, 40).mul(0.55)));
});

const BLUE = vec3(0.62, 1, 1.62);

/** The air between the eye and a place: far things sink into the blue. */
export const inAir: Formula = Fn(([light, place]: [Formula, Formula]) => {
  const way = place.sub(cameraPosition);
  const far = way.length();
  const through = exp(BLUE.mul(far.div(clear).negate()).mul(float(1).sub(aloft.mul(0.9))));
  const inSun = pow(max(dot(way.div(far), sunWay), 0), 7).mul(0.3);
  const seen = mix(air.add(glow.mul(inSun)), light, through);
  // The foot of the mountain stands in the sea of clouds.
  const wave = sin(place.x.mul(0.013).add(place.y.mul(0.009))).mul(22).add(sin(place.x.mul(0.031).sub(place.y.mul(0.024))).mul(12));
  return mix(seen, air.mul(vec3(1.12, 1.1, 1.06)), smoothstep(-610, -760, place.z.add(wave)));
});

/** From light to the color on the screen: a film curve, and a little noise against bands. */
export const develop: Formula = Fn(([light]: [Formula]) => {
  const x = max(light, 0).mul(0.4);
  const film = x.mul(x.mul(2.51).add(0.03)).div(x.mul(x.mul(2.43).add(0.59)).add(0.14));
  const screen = pow(clamp(film, 0, 1), vec3(1 / 2.2));
  const noise = fract(sin(dot(screenCoordinate.xy, vec2(12.9898, 78.233))).mul(43758.5453));
  return screen.add(noise.sub(0.5).mul(1 / 255));
});

/** The light map of the run that is on: red is the sun, green the open sky, blue the tracks of others. It is changed with the run. */
export const lightMap = texture(new THREE.DataTexture(new Uint8Array([255, 255, 0, 255]), 1, 1));

export const lightUv = (at: Formula): Formula => vec2(at.x.add(HALF).div(2 * HALF), at.y.add(BEFORE).div(reachLong));

/** What the light map says about a place that is `high` metres over the snow: its light has gone by over another place of the snow. */
export const lightAt = (at: Formula, high: Formula = float(0)): Formula => lightMap.sample(lightUv(at.xy.sub(sunWay.xy.mul(high.div(max(sunWay.z, 0.12))))));

/** 1 in the sun, 0 in the racer's own shadow. */
export const ownShadow: Formula = Fn(() => {
  const away = positionWorld.sub(focus);
  // Seen from the sun, the shadow is where the racer is, however high they fly.
  const beside = away.sub(sunWay.mul(dot(away, sunWay))).length();
  return mix(sharp, float(1), smoothstep(SHADOW_REACH * 0.8, SHADOW_REACH * 0.98, beside));
});

export interface Surfacing {
  /** The color of the thing itself. */
  color: Formula;
  normal: Formula;
  /** Sun that reaches it, 0 to 1. */
  sun: Formula;
  /** Sky it can see, 0 to 1. Without it: a thing that stands in the open. */
  sky?: Formula;
  /** How much it shines, 0 to 1, and how sharp that is. */
  gloss?: Formula;
  polish?: Formula;
  /** Sunlight that comes through from behind: cloth, thin snow. */
  through?: Formula;
}

/** The part of the sky that a surface in the open sees: all of it from the ground, half of it from a wall. */
export const openSky = (normal: Formula): Formula => normal.z.mul(0.5).add(0.5);

/** The light that leaves a surface towards the eye. */
export function lit({ color: own, normal, sun: sunny, sky = openSky(normal), gloss, polish = float(24), through }: Surfacing): Formula {
  const facing = dot(normal, sunWay);
  let light = sunlight.mul(max(facing, 0)).mul(sunny);
  if (through) light = light.add(sunlight.mul(max(facing.negate(), 0)).mul(sunny).mul(through));
  // Snow all round throws light at whatever looks down.
  const around = skylight.mul(sky).add(bounce.mul(float(1).sub(normal.z).mul(0.5)).mul(sky.mul(0.5).add(0.5)));
  const shade = own.mul(light.add(around));
  if (!gloss) return shade;
  const eye = normalize(cameraPosition.sub(positionWorld));
  const halfway = normalize(eye.add(sunWay));
  const glint = pow(max(dot(normal, halfway), 0.001), polish).mul(polish.mul(0.045).add(0.35)).mul(sunny);
  const edge = pow(float(1).sub(max(dot(normal, eye), 0)), 5);
  const mirrored = skyAt(normalize(eye.negate().reflect(normal)));
  return shade.add(sunlight.mul(glint).mul(gloss).mul(0.5)).add(mirrored.mul(edge.mul(0.8).add(0.035)).mul(gloss).mul(sky));
}

/**
 * The simplest phones have one sample for each pixel, so a pixel cannot be covered in part: it is there or not. Of a veil some
 * are there, by a pattern that the eye does not see.
 */
const cut: Formula = Fn(([color, alpha]: [Formula, Formula], builder: THREE.NodeBuilder) => {
  if (builder.renderer.samples === 0) Discard(alpha.lessThanEqual(fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189))));
  return vec4(color, alpha);
});

/** One can see it from both sides. three.js would draw a thing that lets light through twice for that: its back, and then its front. */
export function bothSides(material: THREE.Material): void {
  material.side = THREE.DoubleSide;
  material.forceSinglePass = true;
}

/** A material whose color, light and all, is the result of a formula. A `cutout` has holes with sharp edges, like branches: `alpha` is 0 there. */
export function paint(light: Formula, options: { alpha?: Formula; cutout?: boolean; double?: boolean } = {}): THREE.MeshBasicNodeMaterial {
  const material = new THREE.MeshBasicNodeMaterial();
  const color = develop(inAir(light, positionWorld));
  material.fragmentNode = options.cutout ? cut(color, options.alpha) : vec4(color, options.alpha ?? 1);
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
