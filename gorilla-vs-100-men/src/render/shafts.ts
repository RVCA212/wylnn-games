/** Where the sun finds a way through the trees one sees it in the air: long soft stripes of light at the edge of the clearing. */
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cross, dot, max, normalize, pow, sin, smoothstep, uv, varying, vec3, vec4 } from 'three/tsl';
import { createRoll } from '../math/numbers';
import { bothSides, clock, develop, sunWay, type Formula } from './look';

const COUNT = 26;
/** They are so long, in metres, and end in the crowns. */
const LONG = 21;

export function createShafts(): THREE.Mesh {
  const roll = createRoll(5);
  /** Where each of them meets the ground, how wide it is, and a number of its own. */
  const list = new Float32Array(COUNT * 4);
  for (let i = 0; i < COUNT; i += 1) {
    const angle = ((i + roll() * 0.9) / COUNT) * Math.PI * 2;
    const far = 23.5 + roll() * 7;
    list.set([Math.sin(angle) * far, Math.cos(angle) * far, 0.9 + roll() * 2.2, roll()], i * 4);
  }
  const plane = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', plane.getAttribute('position'));
  geometry.setAttribute('uv', plane.getAttribute('uv'));
  geometry.setIndex(plane.index);
  geometry.setAttribute('shaft', new THREE.InstancedBufferAttribute(list, 4));
  geometry.instanceCount = COUNT;

  const corner: Formula = attribute('position', 'vec3');
  const shaft: Formula = attribute('shaft', 'vec4');
  const foot = vec3(shaft.x, 0, shaft.y);
  const side = normalize(cross(sunWay, cameraPosition.sub(foot)));
  const at = foot.add(sunWay.mul(corner.y.mul(LONG))).add(side.mul(corner.x.mul(shaft.z)));
  // Dust in the air passes most of the light on the way it goes already, so towards the sun they are brightest.
  const towards: Formula = varying(pow(max(dot(normalize(foot.sub(cameraPosition).mul(vec3(1, 0, 1))), normalize(sunWay.mul(vec3(1, 0, 1)))), 0), 1.5));
  const own: Formula = varying(shaft.w);
  const across: Formula = (uv() as Formula).x.mul(2).sub(1);
  const up: Formula = (uv() as Formula).y;
  const soft = pow(max(across.mul(across).oneMinus(), 0), 1.6);
  const stripes = sin(across.mul(own.mul(5).add(6)).add(own.mul(40)).add(clock.mul(0.21))).mul(0.3).add(0.7);
  const slowly = sin(clock.mul(0.33).add(own.mul(50))).mul(0.25).add(0.75);
  const much = soft.mul(stripes).mul(slowly).mul(smoothstep(0, 0.2, up)).mul(smoothstep(1, 0.45, up)).mul(towards.mul(0.85).add(0.15));
  const material = new THREE.MeshBasicNodeMaterial();
  material.fragmentNode = vec4(develop(vec3(0.34, 0.31, 0.15).mul(much)), 0);
  material.positionNode = at;
  material.transparent = true;
  material.depthWrite = false;
  // Light comes on top of what is there.
  material.blending = THREE.CustomBlending;
  material.blendSrc = THREE.OneFactor;
  material.blendDst = THREE.OneMinusSrcColorFactor;
  material.blendSrcAlpha = THREE.ZeroFactor;
  material.blendDstAlpha = THREE.OneFactor;
  bothSides(material);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return mesh;
}
