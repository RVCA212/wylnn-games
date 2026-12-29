/**
 * The light over the course, for every material of the game: a low sun over the sea, the sky, and the air in
 * between, which turns far things pale.
 *
 * The materials do this arithmetic themselves, down to the colour that goes to the screen. That is one pass
 * over the picture, without the extra buffers three.js needs for its own lights, and a phone feels the
 * difference. The weather changes the numbers, not the materials. Only the golfer casts a shadow that is drawn
 * anew for every picture; those of trees and hills are in a picture made ahead of time.
 *
 * Directions are those of the game: x east, y up, z south.
 */
import * as THREE from 'three/webgpu';
import { Fn, cameraPosition, clamp, dot, exp, float, fract, max, mix, normalize, positionWorld, pow, screenCoordinate, shadow, sin, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { SUN } from '../course/sun';
import type { Weather } from '../sim/weather';

// The types of TSL follow every step of a formula. Those here are long, and only their results matter.
export type Formula = any;

/** Seconds since the start, for everything that moves by itself: water, flags, clouds. */
export const clock = uniform(0);

export const sunWay: Formula = vec3(SUN.x, SUN.y, SUN.z);

/** The numbers of a day's light. */
interface Sky {
  /** The light of the sun, and the light of the whole sky on open ground. */
  sun: [number, number, number];
  sky: [number, number, number];
  /** The colours of the sky straight up and at the horizon. */
  zenith: [number, number, number];
  horizon: [number, number, number];
  /** How quickly far things fade, and how strong the glow round the sun is. */
  haze: number;
  glare: number;
  /** How much of the sky is cloud, how dark the clouds are below, and how fast they go. */
  cover: number;
  gloom: number;
  drift: number;
  /** How sharp the shadows are. */
  shadow: number;
}

const SKIES: Record<Weather['id'], Sky> = {
  still: { sun: [4.3, 3.35, 2.3], sky: [0.56, 0.74, 1.04], zenith: [0.1, 0.31, 0.9], horizon: [1.3, 1.42, 1.5], haze: 0.00062, glare: 1.25, cover: 0.16, gloom: 0.25, drift: 0.004, shadow: 1 },
  breeze: { sun: [4.4, 3.5, 2.55], sky: [0.5, 0.72, 1.12], zenith: [0.06, 0.26, 0.95], horizon: [0.98, 1.32, 1.66], haze: 0.00034, glare: 1, cover: 0.4, gloom: 0.35, drift: 0.012, shadow: 1 },
  gale: { sun: [3.7, 3.05, 2.4], sky: [0.62, 0.78, 1.02], zenith: [0.12, 0.3, 0.8], horizon: [1.08, 1.28, 1.46], haze: 0.00044, glare: 0.9, cover: 0.62, gloom: 0.5, drift: 0.03, shadow: 0.85 },
  rain: { sun: [0.5, 0.52, 0.55], sky: [1.2, 1.3, 1.42], zenith: [0.5, 0.56, 0.62], horizon: [0.86, 0.9, 0.94], haze: 0.0017, glare: 0.12, cover: 1, gloom: 0.75, drift: 0.02, shadow: 0.22 },
};

/** The light of the day, as numbers the materials read while they draw. */
export const air = {
  sun: uniform(new THREE.Vector3(...SKIES.breeze.sun)),
  sky: uniform(new THREE.Vector3(...SKIES.breeze.sky)),
  zenith: uniform(new THREE.Vector3(...SKIES.breeze.zenith)),
  horizon: uniform(new THREE.Vector3(...SKIES.breeze.horizon)),
  /** Haze, glare, cloud cover, gloom. */
  mood: uniform(new THREE.Vector4(SKIES.breeze.haze, SKIES.breeze.glare, SKIES.breeze.cover, SKIES.breeze.gloom)),
  /** How sharp the shadows are, how wet the ground is, how fast the clouds drift. */
  state: uniform(new THREE.Vector4(1, 0, SKIES.breeze.drift, 0)),
  /** Where the wind blows to, east and south, and how hard, in metres a second. */
  wind: uniform(new THREE.Vector3(0.7, 0.7, 3)),
  /** How much of the haze there is for this camera: from high up the air is thin. */
  thin: uniform(1),
};

/** This many metres round the golfer, seen from the sun, get a sharp shadow: enough for a club at full stretch. */
const SHADOW_REACH = 2.6;
/** Where the middle of the golfer is. */
const focus = uniform(new THREE.Vector3());

/** It lights nothing by itself: the materials do that. It is here for the shadow of the golfer. */
export const sun = new THREE.DirectionalLight('#ffffff', 1);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.bias = -0.0006;
sun.shadow.radius = 2;
Object.assign(sun.shadow.camera, { left: -SHADOW_REACH, right: SHADOW_REACH, top: SHADOW_REACH, bottom: -SHADOW_REACH, near: 1, far: 24 });

/** One node for all materials, because each node would draw a shadow map of its own. */
const sharp: Formula = shadow(sun);

const toSun = new THREE.Vector3(SUN.x, SUN.y, SUN.z);
const right = new THREE.Vector3(0, 1, 0).cross(toSun).normalize();
const over = new THREE.Vector3().copy(toSun).cross(right);

/** Moves the sharp shadow to the golfer. It moves in whole pixels, so that its edges do not crawl. */
export function aimSun(x: number, y: number, z: number): void {
  focus.value.set(x, y, z);
  const pixel = (SHADOW_REACH * 2) / sun.shadow.mapSize.x;
  const u = focus.value.dot(right);
  const v = focus.value.dot(over);
  const place = sun.target.position.copy(focus.value);
  place.addScaledVector(right, Math.round(u / pixel) * pixel - u).addScaledVector(over, Math.round(v / pixel) * pixel - v);
  sun.position.copy(place).addScaledVector(toSun, 8);
  sun.target.updateMatrixWorld();
  sun.updateMatrixWorld();
}

/** 1 in the sun, 0 in the shadow of the golfer. Under clouds the shadow is faint. */
export const golferShade: Formula = Fn(() => {
  const away = positionWorld.sub(focus);
  // Seen from the sun, the shadow is where the golfer is.
  const beside = away.sub(sunWay.mul(dot(away, sunWay))).length();
  return mix(float(1), sharp, float(1).sub(smoothstep(SHADOW_REACH * 0.85, SHADOW_REACH * 0.98, beside)).mul(air.state.x));
});

/** Sets the light for a kind of weather, and the wind for everything that moves in it. */
export function setWeather(id: Weather['id'], wet: number, windX: number, windZ: number): void {
  const now = SKIES[id];
  air.sun.value.set(...now.sun);
  air.sky.value.set(...now.sky);
  air.zenith.value.set(...now.zenith);
  air.horizon.value.set(...now.horizon);
  air.mood.value.set(now.haze, now.glare, now.cover, now.gloom);
  air.state.value.set(now.shadow, wet, now.drift, 0);
  const speed = Math.hypot(windX, windZ);
  air.wind.value.set(speed > 0.01 ? windX / speed : 0.7, speed > 0.01 ? windZ / speed : 0.7, speed);
}

/** The colour of the open sky in a direction, without clouds. */
export const skyAt: Formula = Fn(([way]: [Formula]) => {
  const high = max(way.y, 0);
  const near = max(dot(way, sunWay), 0);
  const base = mix(air.horizon, air.zenith, pow(high, 0.42));
  const glare = air.mood.y;
  return mix(base, air.sun.mul(0.6), pow(near, 7).mul(0.5).mul(glare).min(1)).add(air.sun.mul(pow(near, 70).mul(0.2).mul(glare)));
});

/** The air between the eye and a place: far things fade into the sky. */
export const inAir: Formula = Fn(([color, place]: [Formula, Formula]) => {
  const way = place.sub(cameraPosition);
  const far = way.length();
  const level = normalize(vec3(way.x, max(way.y, far.mul(0.03)), way.z));
  // Clouds make the far air grey.
  const pale = mix(skyAt(level), air.horizon.mul(float(1).sub(air.mood.w.mul(0.3))), air.mood.z.mul(0.5));
  return mix(color, pale, float(1).sub(exp(far.mul(air.mood.x).mul(air.thin).negate())).mul(0.94));
});

/** From light to the colour on the screen: a film curve, and a little noise against bands in the sky. */
export const develop: Formula = Fn(([light]: [Formula]) => {
  const x = light.mul(0.4);
  const film = x.mul(x.mul(2.51).add(0.03)).div(x.mul(x.mul(2.43).add(0.59)).add(0.14));
  const screen = pow(clamp(film, 0, 1), vec3(1 / 2.2));
  const noise = fract(sin(dot(screenCoordinate.xy, vec2(12.9898, 78.233))).mul(43758.5453));
  return screen.add(noise.sub(0.5).mul(1 / 255));
});

/** A colour as people write it, as the share of light that a thing of this colour throws back. */
export function tone(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255].map((part) => Math.pow(part, 2.2)) as [number, number, number];
}

export interface Surfacing {
  /** The colour of the thing itself. */
  color: Formula;
  normal: Formula;
  /** Sun that reaches it, 0 to 1. */
  sun?: Formula;
  /** Sky it can see, 0 to 1. Without it: a thing that stands in the open. */
  sky?: Formula;
  /** How much it shines, 0 to 1, and how sharp that is. */
  gloss?: Formula;
  polish?: Formula;
  /** Sunlight that comes through from behind: leaves, cloth. */
  through?: Formula;
}

/** The part of the sky that a surface in the open sees: all of it from the ground, half of it from a wall. */
export const openSky = (normal: Formula): Formula => normal.y.mul(0.5).add(0.5);

/** The light that leaves a surface toward the eye. */
export function lit({ color, normal, sun: sunny = float(1), sky, gloss, polish = float(24), through }: Surfacing): Formula {
  const eye = normalize(cameraPosition.sub(positionWorld));
  const facing = dot(normal, sunWay);
  let light: Formula = air.sun.mul(max(facing, 0)).mul(sunny);
  if (through) light = light.add(air.sun.mul(max(facing.negate(), 0)).mul(sunny).mul(through));
  const open = openSky(normal);
  // From below comes the light that the grass throws back.
  const below = air.sun.mul(vec3(0.05, 0.075, 0.03)).add(air.sky.mul(0.12));
  const around = mix(below, air.sky, open).mul(sky ?? 1);
  let out: Formula = color.mul(light.add(around));
  if (gloss) {
    const halfway = normalize(eye.add(sunWay));
    const glint = pow(max(dot(normal, halfway), 0.001), polish).mul(polish.mul(0.045).add(0.35)).mul(sunny);
    const edge = pow(float(1).sub(max(dot(normal, eye), 0)), 5);
    const mirrored = skyAt(normalize(eye.negate().reflect(normal)));
    out = out.add(air.sun.mul(glint).mul(gloss).mul(0.5)).add(mirrored.mul(edge.mul(0.85).add(0.03)).mul(gloss).mul(sky ?? 1));
  }
  return out;
}

/** A material whose colour, light and all, is the result of a formula. A `cutout` has holes with sharp edges, like leaves: `alpha` is 0 there. */
export function paint(light: Formula, options: { alpha?: Formula; cutout?: boolean; double?: boolean; clear?: boolean } = {}): THREE.MeshBasicNodeMaterial {
  const material = new THREE.MeshBasicNodeMaterial();
  material.fragmentNode = vec4(develop(options.clear ? light : inAir(light, positionWorld)), options.alpha ?? 1);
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
  if (options.double) material.side = THREE.DoubleSide;
  return material;
}

/** A number from 0 to 1 that is the same every time for the same place. */
export const chance: Formula = Fn(([at]: [Formula]) => fract(sin(dot(at, vec2(127.1, 311.7))).mul(43758.5453)));
