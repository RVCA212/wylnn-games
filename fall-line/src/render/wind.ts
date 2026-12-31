/** Ice in the air: small crystals that float round the camera, and that the speed draws out into lines. */
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, clamp, cross, float, fract, max, mix, normalize, positionGeometry, sin, smoothstep, uniform, varying, vec3 } from 'three/tsl';
import { clock, paint, skylight, sunlight, type Formula } from './look';

export interface Wind {
  mesh: THREE.Mesh;
  /** `rush` is how much the speed shows, 0 to 1, and a little more at the very top; `speed` the way of the camera, in metres a second. */
  move(rush: number, speed: { x: number; y: number; z: number }): void;
}

const FLAKES = 520;
/** They stand still in a box that goes with the eye. What leaves it on one side comes in on the other. */
const BOX = 14;

export function createWind(): Wind {
  const card = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = card.index;
  geometry.setAttribute('position', card.getAttribute('position'));
  const seeds = new Float32Array(FLAKES * 4);
  for (let i = 0; i < FLAKES; i += 1) seeds.set([(i * 0.6180339887) % 1, (i * 0.7548776662) % 1, (i * 0.5698402909) % 1, (i * 0.4301597091) % 1], i * 4);
  geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = FLAKES;
  const rush = uniform(0);
  const way = uniform(new THREE.Vector3(0, 1, 0));
  const seed: Formula = attribute('seed', 'vec4');
  const corner: Formula = positionGeometry;
  const drift: Formula = vec3(sin(clock.mul(0.6).add(seed.w.mul(20))).mul(0.4), sin(clock.mul(0.5).add(seed.x.mul(30))).mul(0.4), clock.mul(-0.35).add(sin(clock.mul(0.9).add(seed.y.mul(25))).mul(0.2)));
  const loose: Formula = seed.xyz.mul(BOX).add(drift).sub(cameraPosition).div(BOX);
  const spot: Formula = fract(loose).sub(0.5).mul(BOX);
  const away = spot.length();
  const size = seed.w.mul(0.012).add(0.008);
  const side: Formula = normalize(cross(way, spot));
  const at: Formula = cameraPosition.add(spot).add((way as Formula).mul(corner.y.mul(size.add((rush as Formula).mul(seed.w.mul(1.2).add(0.9)))))).add(side.mul(corner.x.mul(size).mul((rush as Formula).mul(0.9).add(1))));
  // At speed the middle of the picture stays clear: there one looks for the way.
  const aside = cross(way, spot).length().div(away);
  const clear = mix(float(1), smoothstep(0.1, 0.32, aside), clamp((rush as Formula).mul(2), 0, 1));
  const fade: Formula = varying(smoothstep(0.9, 2.2, away).mul(smoothstep(BOX * 0.5, BOX * 0.36, away)).mul(clear));
  const patch: Formula = varying(corner.xy);
  const round = mix(smoothstep(0.5, 0.15, patch.length()), smoothstep(0.5, 0.1, patch.x.abs()).mul(smoothstep(0.5, 0.1, patch.y.abs())), smoothstep(0.02, 0.15, rush));
  const own: Formula = varying(seed.x);
  const glint = max(sin(clock.mul(3).add(own.mul(60))), 0);
  const material = paint(sunlight.mul(glint.mul(0.5).add(0.4)).add(skylight), { alpha: round.mul(fade).mul(float(0.75).add(clamp(rush, 0, 1).mul(0.25))), double: true });
  material.positionNode = at;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  return {
    mesh,
    move(share, speed) {
      const fast = Math.hypot(speed.x, speed.y, speed.z);
      rush.value = share ** 1.2;
      if (fast > 0.5) way.value.set(speed.x / fast, speed.y / fast, speed.z / fast);
    },
  };
}
