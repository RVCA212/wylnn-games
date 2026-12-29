/**
 * The light in the park, for every material of the game: the sun, the sky, and what the snow throws back.
 *
 * The materials do this arithmetic themselves, down to the color that goes to the screen. That is one pass over
 * the picture, without the buffers that three.js needs for its own lights and tone mapping, and a phone feels the
 * difference. The way it is done comes from Alpenglow, the colors come from Crab Park for the browser.
 *
 * x is to the right, y up, and the park goes down along -z.
 */
import * as THREE from 'three/webgpu';
import { Fn, cameraPosition, clamp, dot, exp, float, fract, max, min, mix, normalize, positionWorld, pow, screenCoordinate, select, shadow, sin, smoothstep, sRGBTransferOETF, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { LIGHT } from '../world/sizes';
import { lightOf, sunOf, type Mood, type Rgb } from './moods';

// The types of TSL follow every step of a formula. Those here are long, and only their results matter.
export type Formula = any;

/** Seconds since the start, for what moves by itself. */
export const clock = uniform(0);
/** Where the skier is: the sharp shadow is theirs. */
export const focus = uniform(new THREE.Vector3());
/** How high the snow is under them. */
export const under = uniform(0);

const color = (): { value: THREE.Vector3 } & Formula => uniform(new THREE.Vector3());
export const sunWay = color();
export const sunlight = color();
export const skylight = color();
export const bounce = color();
const fog = color();
const sunTint = color();
const thick = uniform(0.00015);
const glow = uniform(0.3);
const exposure = uniform(1);
export const glint = uniform(1);
/** 1 when the lamps are on. */
export const lamps = uniform(0);
/** Which shadows of the light map count: those of the morning or those of the evening. */
const morning = uniform(1);

/** This many metres round the skier, seen from the sun, get a sharp shadow. */
const SHADOW_REACH = 3.2;

export const sun = new THREE.DirectionalLight('#ffffff', 1);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.bias = -0.0012;
sun.shadow.normalBias = 0.012;
sun.shadow.radius = 2;
Object.assign(sun.shadow.camera, { left: -SHADOW_REACH, right: SHADOW_REACH, top: SHADOW_REACH, bottom: -SHADOW_REACH, near: 1, far: 160 });

/** One node for all materials, because each node would draw a shadow map of its own. */
const sharp: Formula = shadow(sun);

const toSun = new THREE.Vector3(0, 1, 0);
const right = new THREE.Vector3();
const over = new THREE.Vector3();
const set = (to: { value: THREE.Vector3 }, [r, g, b]: Rgb): void => {
  to.value.set(r, g, b);
};

export function setMood(mood: Mood): void {
  toSun.set(...sunOf(mood));
  sunWay.value.copy(toSun);
  const light = lightOf(mood);
  set(sunlight, light.sunlight);
  set(skylight, light.skylight);
  set(bounce, light.bounce);
  set(fog, mood.fog);
  set(sunTint, mood.sun);
  thick.value = mood.luftD;
  glow.value = mood.luftG;
  exposure.value = mood.exp;
  glint.value = mood.glint;
  lamps.value = mood.night ? 1 : 0;
  morning.value = mood.id === 'sunset' ? 0 : 1;
}

/** Moves the sharp shadow to the skier. It moves in whole pixels, so that its edges do not crawl. */
export function aimSun(at: Readonly<THREE.Vector3>, ground: number): void {
  focus.value.copy(at);
  under.value = ground;
  right.set(0, 1, 0).cross(toSun).normalize();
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

/** The air between the eye and a place. */
export const inAir: Formula = Fn(([light, place]: [Formula, Formula]) => {
  const way = place.sub(cameraPosition);
  const far = way.length();
  const near = max(dot(way.div(far), sunWay), 0);
  const air = fog.add(sunTint.mul(glow).mul(pow(near, 5).mul(0.55).add(pow(near, 26).mul(0.75))));
  return mix(light, air, float(1).sub(exp(far.mul(thick).negate())));
});

/** From light to the color on the screen: the "neutral" curve of the Khronos Group, and a little noise against bands. */
export const develop: Formula = Fn(([light]: [Formula]) => {
  const x: Formula = max(light, 0).mul(exposure);
  const least = min(x.r, min(x.g, x.b));
  const c: Formula = x.sub(select(least.lessThan(0.08), least.sub(least.mul(least).mul(6.25)), 0.04)).toVar();
  const peak = max(max(c.r, max(c.g, c.b)), 1e-4).toVar();
  const next = float(1).sub(float(0.0576).div(peak.add(0.24 - 0.76)));
  const less = float(1).sub(float(1).div(peak.sub(next).mul(0.15).add(1)));
  const film: Formula = select(peak.lessThan(0.76), c, mix(c.mul(next.div(peak)), vec3(next), less));
  const noise = fract(sin(dot(screenCoordinate.xy, vec2(12.9898, 78.233))).mul(43758.5453));
  return (sRGBTransferOETF(clamp(film, 0, 1) as Formula) as Formula).add(noise.sub(0.5).mul(1 / 255));
});

/** The light on the snow: red is the sun of the morning, green the sun of the evening, blue the lamps. */
export const lightMap = texture(new THREE.DataTexture(new Uint8Array([255, 255, 0, 255]), 1, 1));

/** What the light map says about a place that is `high` metres over the snow: x is the sun, y the lamps. */
export const lightAt: Formula = (at: Formula, high: Formula = float(0)): Formula => {
  const away = sunWay.xz.mul(high.div(max(sunWay.y, 0.14)));
  const uvOf = (place: Formula): Formula => vec2(place.x.sub(LIGHT.X0).div(LIGHT.W * LIGHT.CELL), float(LIGHT.Z0).sub(place.y).div(LIGHT.H * LIGHT.CELL));
  const here: Formula = lightMap.sample(uvOf(at.xz.sub(away)));
  const lamp: Formula = lightMap.sample(uvOf(at.xz)).b;
  return vec2(mix(here.g, here.r, morning), lamp.mul(lamps));
};

/** 1 in the sun, 0 in the skier's own shadow. */
export const ownShadow: Formula = Fn(() => {
  const away = positionWorld.sub(focus);
  // Seen from the sun, the shadow is where the skier is, however high they fly.
  const beside = away.sub(sunWay.mul(dot(away, sunWay))).length();
  return mix(sharp, float(1), smoothstep(SHADOW_REACH * 0.8, SHADOW_REACH * 0.97, beside));
});

/** The light of the lamps along the piste. */
export const lampLight = (lit: Formula, normal: Formula): Formula => vec3(1, 0.93, 0.8).mul(lit).mul(clamp(normal.y.add(normal.z.mul(0.25)), 0, 1).mul(0.45).add(0.55)).mul(0.62);

export interface Surfacing {
  color: Formula;
  normal: Formula;
  /** What `lightAt` says, with the skier's own shadow in it. */
  light: Formula;
  /** Sky it can see, 0 to 1. */
  open?: Formula;
  /** How much it shines, 0 to 1, and how sharp that is. */
  gloss?: Formula;
  polish?: Formula;
}

/** The light that leaves a surface towards the eye. */
export function lit({ color: own, normal, light, open = float(1), gloss, polish = float(24) }: Surfacing): Formula {
  const facing = dot(normal, sunWay);
  const around = mix(bounce, skylight, normal.y.mul(0.5).add(0.5)).mul(open);
  const shade = own.mul(sunlight.mul(max(facing, 0)).mul(light.x).add(around).add(lampLight(light.y, normal)));
  if (!gloss) return shade;
  const eye = normalize(cameraPosition.sub(positionWorld));
  const halfway = normalize(eye.add(sunWay));
  const shine = pow(max(dot(normal, halfway), 0.001), polish).mul(polish.mul(0.045).add(0.35)).mul(light.x);
  const edge = pow(float(1).sub(max(dot(normal, eye), 0)), 5);
  const mirrored = mix(bounce, skylight, clamp(eye.negate().reflect(normal).y.mul(2).add(0.5), 0, 1)).mul(1.25);
  return shade.add(sunlight.mul(shine).mul(gloss).mul(0.5)).add(mirrored.mul(edge.mul(0.8).add(0.05)).mul(gloss).mul(open));
}

/** A material whose color, light and all, is the result of a formula. A `cutout` has holes with sharp edges, like branches: `alpha` is 0 there. */
export function paint(light: Formula, options: { alpha?: Formula; cutout?: boolean; double?: boolean; raw?: boolean } = {}): THREE.MeshBasicNodeMaterial {
  const material = new THREE.MeshBasicNodeMaterial();
  material.fragmentNode = vec4(options.raw ? light : develop(inAir(light, positionWorld)), options.alpha ?? 1);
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
  material.forceSinglePass = true;
  return material;
}
