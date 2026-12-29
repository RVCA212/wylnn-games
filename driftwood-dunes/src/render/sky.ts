/** The sky: its colours, the sun, and clouds that drift with the wind. */
import * as THREE from 'three/webgpu';
import { cameraPosition, dot, float, max, mix, normalize, positionWorld, pow, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import { air, clock, develop, skyAt, sunWay, type Formula } from './look';
import type { Textures } from './textures';

export function createSky(tex: Textures): THREE.Mesh {
  const way: Formula = normalize(positionWorld.sub(cameraPosition));
  const clear = skyAt(way);
  // The clouds lie on a flat layer high above: far ones crowd together toward the horizon.
  const up = max(way.y, 0.0);
  const spot = way.xz.div(up.add(0.11)).mul(0.11).add(vec2(air.wind.x, air.wind.y).mul(clock.mul(air.state.z)));
  const large: Formula = texture(tex.noise, spot).r;
  const small: Formula = texture(tex.noise, spot.mul(3.7).add(vec2(0.31, 0.67)).add(vec2(air.wind.x, air.wind.y).mul(clock.mul(air.state.z).mul(0.6)))).r;
  const body = large.mul(0.72).add(small.mul(0.28));
  const cover = air.mood.z;
  const edge = mix(float(0.78), float(0.18), cover);
  const cloud = smoothstep(edge, edge.add(0.26), body).mul(smoothstep(0.0, 0.1, way.y));
  // Lit from the side of the sun, grey below where they are thick.
  const thick = smoothstep(edge.add(0.1), edge.add(0.5), body);
  const toward = pow(max(dot(way, sunWay), 0), 3);
  const bright = air.sun.mul(0.3).add(air.sky.mul(1.25)).mul(mix(float(1), float(1.5), toward));
  const dark = air.sky.mul(0.62).add(air.sun.mul(0.07));
  const cloudLight = mix(bright, dark, thick.mul(air.mood.w));
  // Toward the horizon the clouds fade into the haze.
  const far = float(1).sub(smoothstep(0.02, 0.32, way.y)).mul(0.75);
  const light = mix(clear, mix(cloudLight, clear, far), cloud);
  const material = new THREE.MeshBasicNodeMaterial();
  material.fragmentNode = vec4(develop(light), 1);
  material.side = THREE.BackSide;
  material.depthWrite = false;
  material.depthTest = false;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 12), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}
