/** The track that the board leaves in the snow: a groove where the edge has cut, or a smooth band where it lay flat. */
import * as THREE from 'three/webgpu';
import { abs, attribute, clamp, float, mix, positionWorld, smoothstep, varying } from 'three/tsl';
import { cross, scale, type Vec3 } from '../math/vec';
import type { Pose } from '../sim/pose';
import { SNOW, lightAt, ownShadow, paint, skylight, sunWay, sunlight, type Formula } from './look';

export interface Trail {
  mesh: THREE.Mesh;
  move(pose: Pose): void;
  clear(): void;
}

const POINTS = 260;
/** Two points are this far apart, in metres. */
const APART = 0.36;
/** The track is painted on a band that reaches this far to each side. */
const REACH = 0.34;

export function createTrail(): Trail {
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(POINTS * 2 * 3), 3);
  /** Which side of the band it is on, where on the band the groove is, how sharp it is (0 a flat board, 1 an edge), and how strong. */
  const state = new THREE.BufferAttribute(new Float32Array(POINTS * 2 * 4), 4);
  for (const attributes of [position, state]) attributes.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('state', state);
  const index: number[] = [];
  for (let i = 0; i + 1 < POINTS; i += 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  geometry.setIndex(index);

  const now: Formula = varying(attribute('state', 'vec4'));
  const off = now.x.sub(now.y).mul(REACH);
  const sharp = now.z;
  const half = mix(float(0.13), float(0.035), sharp);
  const groove = smoothstep(half.add(0.03), half.sub(0.01), abs(off));
  // The snow that was pushed out lies beside the groove, on the side away from the edge.
  const ridge = smoothstep(0.05, 0.0, abs(abs(off).sub(half.add(0.055)))).mul(0.8);
  const at: Formula = positionWorld;
  const baked = lightAt(at);
  const sunny = baked.r.mul(ownShadow());
  const sky = skylight.mul(baked.g);
  const inside = SNOW.mul(sky.mul(0.86).add(sunlight.mul(sunWay.z).mul(sunny).mul(mix(float(0.72), float(0.12), sharp))));
  const edge = SNOW.mul(sky.add(sunlight.mul(sunny).mul(0.82)));
  const alpha = clamp(groove.mul(mix(float(0.5), float(0.78), sharp)).add(ridge.mul(sharp.mul(0.5).add(0.2))), 0, 1).mul(now.w);
  const material = paint(mix(edge, inside, groove), { alpha, double: true });
  material.polygonOffset = true;
  material.polygonOffsetFactor = -2;
  material.polygonOffsetUnits = -8;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;

  /** The points go round in a ring: the newest one is at `head`. */
  let points: { at: Vec3; side: Vec3; groove: number; sharp: number; strong: number }[] = [];
  return {
    mesh,
    move(pose) {
      const on = pose.mode === 'ride' && pose.speed > 0.4;
      const right = scale(cross(pose.nose, { x: 0, y: 0, z: 1 }), 1);
      const sharp = Math.min(1, Math.max(0, (Math.abs(pose.edge) - 0.06) / 0.3));
      const point = {
        at: { x: pose.x - pose.nose.x * 0.55, y: pose.y - pose.nose.y * 0.55, z: pose.z - pose.nose.z * 0.55 },
        side: right,
        groove: (Math.sign(pose.edge) * sharp * 0.13) / REACH,
        sharp,
        strong: on ? 1 : 0,
      };
      const second = points[1];
      if (points[0] && Math.hypot(point.at.x - points[0].at.x, point.at.y - points[0].at.y) > 6) points = [];
      if (points.length < 2 || Math.hypot(point.at.x - second!.at.x, point.at.y - second!.at.y) > APART) points.unshift(point);
      else points[0] = point;
      if (points.length > POINTS) points.length = POINTS;
      mesh.visible = points.length > 2;
      if (!mesh.visible) return;
      for (let i = 0; i < POINTS; i += 1) {
        const p = points[Math.min(i, points.length - 1)]!;
        const strong = i < points.length ? p.strong * Math.min(1, (points.length - i) / 40) * Math.min(1, i / 1.5) : 0;
        for (const edge of [0, 1]) {
          const out = edge === 0 ? -REACH : REACH;
          position.setXYZ(i * 2 + edge, p.at.x + p.side.x * out, p.at.y + p.side.y * out, p.at.z + p.side.z * out + 0.025);
          state.setXYZW(i * 2 + edge, edge === 0 ? -1 : 1, p.groove, p.sharp, strong);
        }
      }
      position.needsUpdate = true;
      state.needsUpdate = true;
    },
    clear() {
      points = [];
      mesh.visible = false;
    },
  };
}
