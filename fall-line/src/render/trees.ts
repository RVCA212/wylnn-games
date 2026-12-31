/**
 * The trees beside a run. Each one is a card that turns to the eye, all of them in one go. The picture on it
 * says how much light gets to every twig from three sides; the material mixes these for the sun of the mood.
 * How the picture is made: `tools/trees`.
 */
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, clamp, cross, dot, float, fract, fwidth, max, mix, normalize, positionGeometry, sin, smoothstep, step, texture, varying, vec2, vec3 } from 'three/tsl';
import { TREE, type Place } from '../world/place';
import { HALF } from '../world/runs';
import { aloft, air, bounce, clock, focus, paint, skylight, sunWay, sunlight, type Formula } from './look';

/** The sizes of the picture, as in `tools/trees/bake.ts`. */
const CELL_WIDE = 432;
const CELL_HIGH = 1024;
const WIDE = 2592;
/** Between the branches only the blue of the sky is left. */
const DEEP = vec3(0.62, 0.86, 1.25);
/** After so many metres one sees more of the evening air than of a tree. */
const HAZE = 430;
const FOOT = 0.012;
const TALL = 1.024;

export interface Trees {
  mesh: THREE.Mesh;
  dispose(): void;
}

export function createTreeLook(picture: THREE.Texture): THREE.Material {
  const corner: Formula = positionGeometry;
  const place: Formula = attribute('tree', 'vec4');
  const more: Formula = attribute('more', 'vec4');
  const own = more.y;
  // Seen from over the valley only every third of those beside the runs is there, and all are taller: so one can tell the runs from the woods.
  const stays = max(smoothstep(0.34, 0.28, fract(own.mul(57.31))), step(HALF, abs(place.x)));
  const high = place.w.mul(mix(float(1), stays.mul(1.55), aloft));
  // Some are seen from the other side.
  const hand = step(0.5, fract(own.mul(7.7))).mul(2).sub(1);
  const away = place.xy.sub(cameraPosition.xy);
  const ahead: Formula = normalize(vec3(away, 0.0001));
  const right: Formula = cross(ahead, vec3(0, 0, 1));
  const wide = high.mul((TALL * CELL_WIDE) / CELL_HIGH).mul(own.mul(0.22).add(0.92));
  const share = corner.y;
  // The wind moves the tips.
  const sway = sin(clock.mul(1.1).add(own.mul(40)).add(place.x.mul(0.13))).mul(share.mul(share)).mul(0.012).mul(high);
  const at: Formula = place.xyz.add(right.mul(corner.x.mul(wide).add(sway))).add(vec3(0, 0, share.mul(TALL).sub(FOOT).mul(high)));

  const u = more.x.add(0.5).add(corner.x.mul(hand)).mul(CELL_WIDE / WIDE);
  const spot: Formula = varying(vec2(u, float(1).sub(share)));
  const light: Formula = texture(picture, spot);
  const mask: Formula = texture(picture, spot.add(vec2(0.5, 0)));

  // ---- The sun, as this card sees it: from the right, from the left, from behind the eye, or against it.
  const side = varying(dot(sunWay, right).mul(hand));
  const back = varying(dot(sunWay, ahead).negate());
  const against = max(back.negate(), 0);
  const [fromRight, fromLeft, fromEye] = [max(side, 0), max(side.negate(), 0), max(back, 0)];
  // The farther the sun stands behind the tree, the narrower is the bright side; and right against it only the rims are bright.
  const narrow = (from: Formula): Formula => mix(from, from.mul(from), against);
  const rim = light.r.add(light.g).mul(0.12);
  const direct = narrow(light.r).mul(fromRight.mul(fromRight)).add(narrow(light.g).mul(fromLeft.mul(fromLeft))).add(light.b.mul(fromEye.mul(fromEye))).add(rim.mul(against.mul(against)));
  const grown: Formula = varying(share.mul(TALL).sub(FOOT));
  const dark: Formula = varying(more.z);
  const sunny = smoothstep(dark.sub(0.05), dark.add(0.07), grown);

  // ---- What it is made of.
  const snowy = smoothstep(0.22, 0.6, mask.g);
  const tone = varying(fract(own.mul(13.3)));
  // A little frost lies on every needle that sees the sky.
  const needles = mix(vec3(0.03, 0.036, 0.034), vec3(0.044, 0.046, 0.034), tone).mul(mask.r.mul(0.7).add(0.65)).add(vec3(0.075, 0.082, 0.09).mul(mask.r));
  const wood = vec3(0.05, 0.036, 0.028);
  const close = mix(mix(needles, wood, smoothstep(0.08, 0.13, mask.g).mul(float(1).sub(snowy))), vec3(0.88, 0.91, 0.95), snowy);
  // From far away snow and needles are one color.
  const own2 = mix(close, vec3(0.088, 0.093, 0.125).mul(snowy.mul(0.8).add(0.75)), aloft.mul(0.86));
  const shine = mix(float(1.55), float(1.12), snowy);
  const lightOn = sunlight.mul(direct.mul(0.72)).mul(sunny).mul(shine).add(skylight.mul(DEEP).mul(mask.r.mul(1.05).add(0.05))).add(bounce.mul(0.1).mul(mask.r.add(0.25)).mul(float(1).sub(grown.mul(0.7))));

  // ---- Its edge stays as sharp as a pixel, and very near to the eye it dissolves.
  // So does a tree that stands between the eye and the racer.
  const line: Formula = (focus as Formula).xy.sub(cameraPosition.xy);
  const long = max(line.length(), 0.5);
  const along = dot(away, line).div(long.mul(long));
  const beside = abs(away.x.mul(line.y).sub(away.y.mul(line.x))).div(long);
  const hides = smoothstep(4.4, 2.2, beside).mul(smoothstep(0, 0.15, along)).mul(smoothstep(1.12, 0.96, along));
  const near = varying(smoothstep(1.6, 4.5, away.length()).mul(float(1).sub(hides.mul(0.62))));
  const cover = mask.b.mul(near);
  const alpha = clamp(cover.sub(0.42).div(max(fwidth(cover), 0.02)).add(0.5), 0, 1);
  // The woods farther down stand in the evening haze, one row behind the other.
  const haze = varying(float(1).sub(away.length().div(-HAZE).exp()).mul(float(1).sub(aloft)));
  const material = paint(mix(own2.mul(lightOn), air.mul(vec3(0.27, 0.32, 0.45)), haze), { alpha, cutout: true, double: true });
  material.positionNode = at;
  return material;
}

export function createTrees({ trees, treeCount }: Pick<Place, 'trees' | 'treeCount'>, look: THREE.Material): Trees {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 1, 3, 2]);
  const place = new Float32Array(treeCount * 4);
  const more = new Float32Array(treeCount * 4);
  for (let i = 0; i < treeCount; i += 1) {
    const at = i * TREE;
    place.set(trees.subarray(at, at + 4), i * 4);
    more.set(trees.subarray(at + 4, at + 7), i * 4);
  }
  geometry.setAttribute('tree', new THREE.InstancedBufferAttribute(place, 4));
  geometry.setAttribute('more', new THREE.InstancedBufferAttribute(more, 4));
  geometry.instanceCount = treeCount;
  const mesh = new THREE.Mesh(geometry, look);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return { mesh, dispose: () => geometry.dispose() };
}
