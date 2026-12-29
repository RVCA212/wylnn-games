/** The tracks of the skis: a clean groove where a ski runs straight, a wide scraped band where it slides. */
import * as THREE from 'three/webgpu';
import { abs, attribute, clamp, float, max, mix, positionGeometry, positionWorld, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { bounce, lampLight, lightAt, ownShadow, paint, skylight, sunWay, sunlight, type Formula } from './look';

/** One end of a piece of track. */
export interface Print {
  x: number;
  y: number;
  z: number;
  /** To the right of the way that the ski goes. */
  sideX: number;
  sideZ: number;
  /** Half of its width, in metres. */
  half: number;
  /** 0 a flat ski, 1 one that stands on its edge. */
  edge: number;
  /** 0 nothing, 1 a track. */
  strong: number;
  /** How much the snow rises to that side, in metres for each metre. */
  rise: number;
}

export interface Trail {
  mesh: THREE.Mesh;
  /** The place of a ski in this picture, or `null` when it is not on the snow. */
  move(ski: number, now: Print | null): void;
  clear(): void;
}

const PIECES = 1800;
/** A piece of track is this long. */
const APART = 0.34;
/** The band that a piece is painted on goes this far beyond the groove. */
const RIM = 0.05;

const codeOf = ({ edge, strong }: Print): number => Math.round(edge * 100) + Math.min(0.98, strong * 0.98);

export function createTrail(snow: THREE.Texture): Trail {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 0, 1, 1, 0, 1], 3));
  geometry.setIndex([0, 1, 2, 1, 3, 2]);
  const lists = ['trackA', 'trackB', 'wayA', 'wayB'].map((name) => {
    const list = new THREE.InstancedBufferAttribute(new Float32Array(PIECES * 4), 4);
    list.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, list);
    return list;
  });
  geometry.instanceCount = 0;
  const [from, to, fromWay, toWay] = ['trackA', 'trackB', 'wayA', 'wayB'].map((name) => attribute(name, 'vec4') as Formula);
  const corner: Formula = positionGeometry;
  const end = corner.z;
  // x, y, z and how the snow rises; then the way to the side, half the width, and in one number the edge and how strong
  const middle: Formula = mix(from, to, end);
  const way: Formula = mix(fromWay, toWay, end);
  const reach = way.z.add(RIM);
  const edgeOf = (code: Formula): Formula => code.floor().div(100);
  const state: Formula = varying(vec4(corner.x.mul(reach), way.z, mix(edgeOf(fromWay.w), edgeOf(toWay.w), end), mix(fromWay.w.fract(), toWay.w.fract(), end)));

  const off = state.x;
  const half = state.y;
  const sharp = state.z;
  const wide = smoothstep(0.08, 0.3, half);
  const grain: Formula = texture(snow, positionWorld.xz.div(0.7)).b.sub(0.5);
  const inside = smoothstep(half.add(0.012), half.sub(0.012), abs(off).add(grain.mul(wide).mul(0.12)));
  // one side of a groove is in its own shade, the other one looks into the sun
  const lean: Formula = varying(way.x.mul(sunWay.x).add(way.y.mul(sunWay.z)));
  const wall = off.div(max(half, 0.02)).mul(lean);
  const map: Formula = lightAt(positionWorld);
  const sunny = map.x.mul(ownShadow());
  const depth = mix(float(0.86), float(0.5), sharp).mul(mix(float(1), float(1.12), wide));
  const lightInside = vec3(0.86, 0.92, 0.985).mul(mix(bounce, skylight, 0.95).mul(0.94).add(sunlight.mul(max(sunWay.y, 0.2)).mul(sunny).mul(depth.sub(wall.mul(0.34)).add(grain.mul(wide).mul(0.5)))).add(lampLight(map.y, vec3(0, 1, 0)).mul(0.8)));
  const lightRim = vec3(0.96, 0.97, 0.99).mul(skylight.add(sunlight.mul(sunny).mul(clamp(sunWay.y.add(0.25).add(wall.mul(0.2)), 0, 1))).add(lampLight(map.y, vec3(0, 1, 0))));
  const rim = smoothstep(half.add(RIM), half.add(0.012), abs(off)).mul(float(1).sub(inside)).mul(0.5);
  const alpha = max(inside.mul(mix(float(0.62), float(0.85), sharp)).mul(mix(float(1), float(0.62), wide)), rim).mul(state.w);
  const material = paint(mix(lightRim, lightInside, inside), { alpha: clamp(alpha, 0, 1), double: true });
  material.positionNode = middle.xyz.add(vec3(way.x, middle.w, way.y).mul(corner.x.mul(reach)));
  material.polygonOffset = true;
  material.polygonOffsetFactor = -4;
  material.polygonOffsetUnits = -16;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  mesh.visible = false;

  let next = 0;
  let count = 0;
  /** For each ski: where the piece began that is growing now, and its number. */
  const open: ({ last: Print; piece: number } | null)[] = [null, null];
  const write = (piece: number, a: Print, b: Print): void => {
    const [one, two, three, four] = lists as [THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute];
    one.setXYZW(piece, a.x, a.y, a.z, a.rise);
    two.setXYZW(piece, b.x, b.y, b.z, b.rise);
    three.setXYZW(piece, a.sideX, a.sideZ, a.half, codeOf(a));
    four.setXYZW(piece, b.sideX, b.sideZ, b.half, codeOf(b));
    for (const list of lists) {
      list.addUpdateRange(piece * 4, 4);
      list.needsUpdate = true;
    }
  };
  const take = (): number => {
    const piece = next;
    next = (next + 1) % PIECES;
    count = Math.min(PIECES, Math.max(count, piece + 1));
    geometry.instanceCount = count;
    mesh.visible = true;
    return piece;
  };
  return {
    mesh,
    move(ski, now) {
      const at = open[ski];
      if (!now) {
        open[ski] = null;
        return;
      }
      if (!at || Math.hypot(now.x - at.last.x, now.z - at.last.z) > 4) {
        open[ski] = { last: { ...now, strong: 0 }, piece: take() };
        write(open[ski]!.piece, now, now);
        return;
      }
      write(at.piece, at.last, now);
      if (Math.hypot(now.x - at.last.x, now.z - at.last.z) > APART) open[ski] = { last: { ...now }, piece: take() };
      // the piece that was just begun has no length yet
      if (open[ski]!.piece !== at.piece) write(open[ski]!.piece, now, now);
    },
    clear() {
      next = 0;
      count = 0;
      open[0] = open[1] = null;
      geometry.instanceCount = 0;
      mesh.visible = false;
    },
  };
}
