/** The sky: a picture that is unrolled round the park, and the sun in it. */
import * as THREE from 'three/webgpu';
import { asin, atan, clamp, dot, exp, float, max, normalize, positionLocal, pow, smoothstep, sqrt, texture, uniform, vec2, vec3 } from 'three/tsl';
import { paint, sunWay, type Formula } from './look';

export interface Sky {
  mesh: THREE.Mesh;
  show(picture: THREE.Texture, sun: readonly [number, number, number]): void;
}

export function createSky(): Sky {
  const picture = texture(new THREE.DataTexture(new Uint8Array([120, 160, 230, 255]), 1, 1)) as Formula;
  const tint = uniform(new THREE.Vector3());
  const way: Formula = normalize(positionLocal);
  const high = clamp(way.y, 0, 1);
  const place = vec2(atan(way.x, way.z).div(Math.PI * 2).add(0.5), float(1).sub(sqrt(asin(high).mul(2 / Math.PI))));
  // The picture is as large as it is seen: level 0 also at the seam, where the numbers jump.
  const seen = picture.sample(place).level(0).rgb;
  const near = max(dot(way, sunWay), 0);
  const sun = smoothstep(0.9998, 0.99993, near).mul(1.4).add(pow(near, 900).mul(0.8)).add(pow(near, 90).mul(0.18)).mul(exp(high.mul(-0.4)));
  const material = paint(seen.add((tint as Formula).mul(sun)).add(vec3(0)), { raw: true });
  material.side = THREE.BackSide;
  material.depthWrite = false;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(11000, 40, 20), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return {
    mesh,
    show(next, [r, g, b]) {
      picture.value = next;
      tint.value.set(r, g, b);
    },
  };
}
