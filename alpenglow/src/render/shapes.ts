/** Builds the things along the runs out of tubes, boxes and cloths, all into one mesh. */
import * as THREE from 'three/webgpu';
import { add, addScaled, cross, normalize, reject, scale, sub, UP, vec, type Vec3 } from '../math/vec';
import { fromHex } from '../ui/theme';

/** A part of the picture with the signs: its left, upper, right and lower edge, in pixels. */
export type Patch = readonly [number, number, number, number];
export const SIGNS_WIDE = 1024;
export const SIGNS_HIGH = 768;
/** White: for things that have only their own color. */
const PLAIN: Patch = [600, 700, 600, 700];

export interface Paint {
  color?: string;
  patch?: Patch;
  /** The number of the gate that it belongs to, from 1. */
  gate?: number;
  /** Cloth moves in the wind: from its left edge in the picture (0) to the right one (1). */
  wave?: number;
}

/** A color as the mesh keeps it, made once for each. */
const kept = new Map<string, readonly [number, number, number]>();
function bytesOf(color: string): readonly [number, number, number] {
  let found = kept.get(color);
  if (!found) {
    const [r, g, b] = fromHex(color).map((value) => Math.round((value / 255) ** 2.2 * 235));
    found = [r!, g!, b!];
    kept.set(color, found);
  }
  return found;
}

export class Shapes {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly color: number[] = [];
  private readonly more: number[] = [];
  private readonly index: number[] = [];

  /** `high` tells how far over the snow a place is, for its light. */
  constructor(private readonly high: (at: Vec3) => number) {}

  get empty(): boolean {
    return this.index.length === 0;
  }

  corner(at: Vec3, normal: Vec3, { color = '#ffffff', gate = 0 }: Paint, u: number, v: number, wave: number): number {
    const [r, g, b] = bytesOf(color);
    this.position.push(at.x, at.y, at.z);
    this.normal.push(normal.x * 127, normal.y * 127, normal.z * 127, 0);
    this.color.push(r, g, b, gate);
    this.more.push(u / SIGNS_WIDE, v / SIGNS_HIGH, wave, Math.max(0, this.high(at)));
    return this.position.length / 3 - 1;
  }

  triangle(a: number, b: number, c: number): void {
    this.index.push(a, b, c);
  }

  /** A flat piece with four corners: upper left, upper right, lower left, lower right as one reads it. */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, paint: Paint = {}, normal: Vec3 = normalize(cross(sub(c, a), sub(b, a)))): void {
    const [left, top, right, low] = paint.patch ?? PLAIN;
    const wave = paint.wave ?? 0;
    const p = this.corner(a, normal, paint, left, top, 0);
    const q = this.corner(b, normal, paint, right, top, wave);
    const r = this.corner(c, normal, paint, left, low, 0);
    const s = this.corner(d, normal, paint, right, low, wave);
    this.index.push(p, r, q, q, r, s);
  }

  /** A round pole from one place to another. */
  pole(from: Vec3, to: Vec3, r0: number, r1: number, paint: Paint = {}, sides = 6, capped = true): void {
    const along = normalize(sub(to, from));
    const u = normalize(reject(Math.abs(along.z) > 0.9 ? vec(1, 0, 0) : UP, along));
    const v = cross(along, u);
    const [a, b] = paint.patch ?? PLAIN;
    const first = this.position.length / 3;
    for (let i = 0; i <= sides; i += 1) {
      const angle = (i / sides) * Math.PI * 2;
      const out = add(scale(u, Math.cos(angle)), scale(v, Math.sin(angle)));
      this.corner(addScaled(from, out, r0), out, paint, a, b, 0);
      this.corner(addScaled(to, out, r1), out, paint, a, b, 0);
    }
    for (let i = 0; i < sides; i += 1) {
      const k = first + i * 2;
      this.index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
    if (!capped) return;
    const top = this.corner(to, along, paint, a, b, 0);
    for (let i = 0; i < sides; i += 1) {
      const angle = (i / sides) * Math.PI * 2;
      this.corner(addScaled(to, add(scale(u, Math.cos(angle)), scale(v, Math.sin(angle))), r1), along, paint, a, b, 0);
    }
    for (let i = 0; i < sides; i += 1) this.index.push(top, top + 1 + i, top + 1 + ((i + 1) % sides));
  }

  /** A box round `middle`, with half its edges as vectors. */
  box(middle: Vec3, x: Vec3, y: Vec3, z: Vec3, paint: Paint = {}): void {
    for (const [n, a, b] of [[x, y, z], [y, z, x], [z, x, y]] as const) {
      for (const way of [1, -1]) {
        const at = addScaled(middle, n, way);
        const p = scale(a, way);
        this.quad(add(sub(at, p), b), add(add(at, p), b), sub(sub(at, p), b), sub(add(at, p), b), paint, normalize(scale(n, way)));
      }
    }
  }

  /** A thick hose along a row of places. Each piece between two places has one color. */
  hose(path: readonly Vec3[], radius: number, colors: (piece: number) => string, sides = 10): void {
    const row = sides + 1;
    let u = vec(0, 1, 0);
    const rings = path.map((at, i) => {
      const along = normalize(sub(path[Math.min(path.length - 1, i + 1)]!, path[Math.max(0, i - 1)]!));
      u = normalize(reject(u, along));
      const v = cross(along, u);
      return Array.from({ length: row }, (_, k) => {
        const angle = (k / sides) * Math.PI * 2;
        const out = add(scale(u, Math.cos(angle)), scale(v, Math.sin(angle)));
        return { at: addScaled(at, out, radius), out };
      });
    });
    for (let i = 0; i + 1 < rings.length; i += 1) {
      const first = this.position.length / 3;
      const color = colors(i);
      for (const ring of [rings[i]!, rings[i + 1]!]) for (const { at, out } of ring) this.corner(at, out, { color }, PLAIN[0], PLAIN[1], 0);
      for (let k = 0; k < sides; k += 1) this.index.push(first + k, first + k + 1, first + k + row, first + k + 1, first + k + row + 1, first + k + row);
    }
  }

  /** A cloth that hangs on a pole at its left edge. */
  cloth(corner: (u: number, v: number) => Vec3, normal: Vec3, paint: Paint, across = 4, down = 5): void {
    const [left, top, right, low] = paint.patch ?? PLAIN;
    const first = this.position.length / 3;
    for (let j = 0; j <= down; j += 1) {
      for (let i = 0; i <= across; i += 1) {
        const [u, v] = [i / across, j / down];
        this.corner(corner(u, v), normal, paint, left + (right - left) * u, top + (low - top) * v, u * (paint.wave ?? 1));
      }
    }
    for (let j = 0; j < down; j += 1) {
      for (let i = 0; i < across; i += 1) {
        const a = first + j * (across + 1) + i;
        this.index.push(a, a + across + 1, a + 1, a + 1, a + across + 1, a + across + 2);
      }
    }
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.normal), 4, true));
    geometry.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(this.color), 4, true));
    geometry.setAttribute('more', new THREE.Float32BufferAttribute(this.more, 4));
    geometry.setIndex(this.index);
    geometry.computeBoundingSphere();
    return geometry;
  }
}
