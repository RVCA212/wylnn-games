/** The two lines that the skis leave in the snow: narrow where an edge has cut, as wide as the ski where it lay flat, and a broad smear where it slid across. */
import * as THREE from 'three/webgpu';
import { abs, attribute, clamp, float, mix, positionWorld, smoothstep, varying } from 'three/tsl';
import type { Vec3 } from '../math/vec';
import { SKI } from '../sim/bones';
import type { Body } from '../sim/body';
import type { Pose } from '../sim/pose';
import { heightAt, type Ground } from '../world/ground';
import { SNOW, lightAt, ownShadow, paint, skylight, sunWay, sunlight, type Formula } from './look';

export interface Trail {
  mesh: THREE.Mesh;
  move(pose: Pose, body: Body, ground: Ground): void;
  clear(): void;
}

/** Points along each line, and the metres between two of them. */
const POINTS = 210;
const APART = 0.42;
/** The snow that was pushed out lies so far beside the groove. */
const RIDGE = 0.13;

interface Point {
  at: Vec3;
  right: Vec3;
  /** Half of the width of the groove, in metres. */
  half: number;
  strong: number;
}

export function createTrail(): Trail {
  const count = POINTS * 2 * 2;
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  /** How far from the middle of the groove, in metres, how wide the groove is, and how strong. */
  const state = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  for (const attributes of [position, state]) attributes.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('state', state);
  const index: number[] = [];
  for (const first of [0, POINTS * 2]) for (let i = first; i + 3 < first + POINTS * 2; i += 2) index.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  geometry.setIndex(index);

  const now: Formula = varying(attribute('state', 'vec3'));
  const off = abs(now.x);
  const half = now.y;
  // 1 where an edge has cut, 0 where the ski was flat or slid.
  const sharp = smoothstep(0.05, 0.026, half);
  const groove = smoothstep(half.add(0.022), half.sub(0.012), off);
  const ridge = smoothstep(0.045, 0, abs(off.sub(half.add(0.05)))).mul(0.8);
  const at: Formula = positionWorld;
  const baked = lightAt(at);
  const sunny = baked.r.mul(ownShadow());
  const sky = skylight.mul(baked.g);
  const inside = SNOW.mul(sky.mul(0.86).add(sunlight.mul(sunWay.z).mul(sunny).mul(mix(float(0.74), float(0.14), sharp))));
  const edge = SNOW.mul(sky.add(sunlight.mul(sunny).mul(0.82)));
  const alpha = clamp(groove.mul(mix(float(0.5), float(0.8), sharp)).add(ridge.mul(0.55)), 0, 1).mul(now.z);
  const material = paint(mix(edge, inside, groove), { alpha, double: true });
  material.polygonOffset = true;
  material.polygonOffsetFactor = -2;
  material.polygonOffsetUnits = -8;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;

  /** The newest point comes first. */
  let lines: [Point[], Point[]] = [[], []];
  return {
    mesh,
    move(pose, body, ground) {
      const on = (pose.mode === 'ride' || pose.mode === 'stop') && pose.speed > 0.4;
      const across = Math.abs(Math.sin(pose.across));
      const cut = Math.min(1, Math.max(0, (Math.abs(pose.edge) - 0.06) / 0.3));
      const right: Vec3 = { x: pose.way.y, y: -pose.way.x, z: 0 };
      lines.forEach((points, side) => {
        const ski = body.places[SKI + side]!;
        const [x, y] = [ski.x - pose.nose.x * 0.7, ski.y - pose.nose.y * 0.7];
        const point: Point = { at: { x, y, z: heightAt(ground, x, y) }, right, half: 0.05 - 0.028 * cut * (1 - across) + 0.62 * across, strong: on ? 1 - 0.35 * across : 0 };
        const [first, second] = points;
        if (first && Math.hypot(x - first.at.x, y - first.at.y) > 6) points.length = 0;
        if (points.length < 2 || Math.hypot(x - second!.at.x, y - second!.at.y) > APART) points.unshift(point);
        else points[0] = point;
        if (points.length > POINTS) points.length = POINTS;
        for (let i = 0; i < POINTS; i += 1) {
          const p = points[Math.min(i, points.length - 1)]!;
          const strong = i < points.length ? p.strong * Math.min(1, (points.length - i) / 40) * Math.min(1, i / 1.5) : 0;
          const reach = p.half + RIDGE;
          for (const hand of [0, 1]) {
            const corner = (side * POINTS + i) * 2 + hand;
            const out = hand ? reach : -reach;
            position.setXYZ(corner, p.at.x + p.right.x * out, p.at.y + p.right.y * out, p.at.z + 0.022);
            state.setXYZ(corner, out, p.half, strong);
          }
        }
      });
      mesh.visible = lines[0].length > 2;
      position.needsUpdate = true;
      state.needsUpdate = true;
    },
    clear() {
      lines = [[], []];
      mesh.visible = false;
    },
  };
}
