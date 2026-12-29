/**
 * The sea and the lake. The water knows how deep it is at every place, from the heights of the ground: it is
 * clear over the sand of the shore and dark over the deep, and it breaks into foam where it meets the land.
 */
import * as THREE from 'three/webgpu';
import { cameraPosition, clamp, dot, float, max, mix, normalize, positionWorld, pow, sin, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import { LAKE } from '../course/layout';
import { lakeOutline } from '../course/land';
import type { Heights } from './ground';
import { air, clock, develop, inAir, skyAt, sunWay, tone, type Formula } from './look';
import type { Textures } from './textures';

function waterMaterial(heights: Heights, tex: Textures, level: number, still: boolean): THREE.Material {
  const at: Formula = positionWorld.xz;
  const deep = float(level).sub(heights.at(at));
  // Small waves: two layers of the same picture that drift apart.
  const blow = vec2(air.wind.x, air.wind.y);
  const push = clock.mul(still ? 0.012 : 0.03);
  const first: Formula = texture(tex.noise, at.mul(still ? 0.09 : 0.031).add(blow.mul(push))).gb.sub(0.5);
  const second: Formula = texture(tex.noise, at.mul(still ? 0.23 : 0.083).sub(blow.yx.mul(push.mul(1.4)))).gb.sub(0.5);
  const choppy = air.wind.z.mul(0.035).add(still ? 0.12 : 0.3);
  const tilt = first.add(second.mul(0.6)).mul(choppy);
  const normal = normalize(vec3(tilt.x.negate(), 1, tilt.y.negate()));
  const eye = normalize(cameraPosition.sub(positionWorld));
  const facing = max(dot(normal, eye), 0);
  const mirror = pow(float(1).sub(facing), 5).mul(0.94).add(0.04);
  // Under the water: sand near the shore, then green, then blue.
  const shallow = vec3(...tone(still ? '#6f8f6a' : '#7fc7b4'));
  const middle = vec3(...tone(still ? '#2f5d57' : '#2a8fa0'));
  const depths = vec3(...tone(still ? '#1b3b40' : '#0f3f66'));
  const body = mix(mix(shallow, middle, smoothstep(0.1, 1.5, deep)), depths, smoothstep(1.2, still ? 3.5 : 7, deep)).mul(air.sky.mul(0.5).add(air.sun.mul(0.16)));
  const sky = skyAt(normalize(eye.negate().reflect(normal)));
  const glint = pow(max(dot(normalize(eye.add(sunWay)), normal), 0), 260).mul(air.mood.y).mul(9);
  let light: Formula = mix(body, sky, mirror).add(air.sun.mul(glint));
  // Foam: a line where the water ends, and waves that run up the beach.
  const wash = sin(deep.mul(still ? 16 : 7).sub(clock.mul(still ? 0.6 : 1.15)).add(first.x.mul(9))).mul(0.5).add(0.5);
  const foam = max(float(1).sub(smoothstep(0.03, still ? 0.07 : 0.14, deep)), smoothstep(0.72, 0.95, wash).mul(float(1).sub(smoothstep(0.15, still ? 0.3 : 1.1, deep))).mul(still ? 0.25 : 0.8));
  light = mix(light, air.sky.mul(0.8).add(air.sun.mul(0.42)), clamp(foam, 0, 1));
  const cover = smoothstep(-0.02, 0.5, deep).mul(0.92).add(clamp(foam, 0, 1).mul(0.5)).clamp(0, 1);
  const material = new THREE.MeshBasicNodeMaterial();
  material.fragmentNode = vec4(develop(inAir(light, positionWorld)), cover.mul(smoothstep(-0.05, 0.0, deep)));
  material.transparent = true;
  material.depthWrite = false;
  return material;
}

/** The sea, out to where the air hides it. */
export function createSea(heights: Heights, tex: Textures): THREE.Mesh {
  const shape = new THREE.PlaneGeometry(60000, 60000, 1, 1).rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(shape, waterMaterial(heights, tex, 0, false));
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}

export function createLake(heights: Heights, tex: Textures): THREE.Mesh {
  const points: THREE.Vector2[] = [];
  for (let i = 0; i < lakeOutline.length; i += 2) points.push(new THREE.Vector2(lakeOutline[i]!, lakeOutline[i + 1]!));
  const faces = THREE.ShapeUtils.triangulateShape(points, []);
  const position = new Float32Array(points.length * 3);
  points.forEach((point, i) => position.set([point.x, LAKE.level, point.y], i * 3));
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.BufferAttribute(position, 3));
  shape.setIndex(faces.flat());
  const material = waterMaterial(heights, tex, LAKE.level, true);
  material.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(shape, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}
