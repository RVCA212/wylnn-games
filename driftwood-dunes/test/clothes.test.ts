import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHORTS, bareLegs, belt, bucketHat, buckle, cap, collar, hairUnder, shorts, snug, socks, sunVisor, takeIn, tuck, waistOf, type HatName } from '../src/golfer/clothes';
import { readModel, type Part } from '../src/golfer/model';
import { BONES } from '../src/golfer/rig';

const file = readFileSync(new URL('../assets/person/person.glb', import.meta.url));
const { parts, joints } = readModel(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
const { tee, pants, hair, head, beanie } = parts as Record<'tee' | 'pants' | 'hair' | 'head' | 'beanie', Part>;
const waist = waistOf(pants);

type Spot = readonly [number, number, number];
const spots = ({ position }: Part): Spot[] => Array.from({ length: position.length / 3 }, (_, i) => [position[i * 3]!, position[i * 3 + 1]!, position[i * 3 + 2]!]);

/** How far the outside of a piece is from a middle, in a direction. 0 where there is nothing. */
function outside(part: Part, middle: Spot, way: Spot): number {
  const { position, index } = part;
  const cross = (p: readonly number[], q: readonly number[]): number[] => [p[1]! * q[2]! - p[2]! * q[1]!, p[2]! * q[0]! - p[0]! * q[2]!, p[0]! * q[1]! - p[1]! * q[0]!];
  const dot = (p: readonly number[], q: readonly number[]): number => p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!;
  let far = 0;
  for (let k = 0; k < index.length; k += 3) {
    const [a, b, c] = [0, 1, 2].map((q) => middle.map((m, axis) => position[index[k + q]! * 3 + axis]! - m)) as [number[], number[], number[]];
    const sides = [dot(way, cross(a, b)), dot(way, cross(b, c)), dot(way, cross(c, a))];
    if (Math.min(...sides) < 0 && Math.max(...sides) > 0) continue;
    const flat = cross(b.map((v, i) => v - a[i]!), c.map((v, i) => v - a[i]!));
    const share = dot(way, flat);
    if (Math.abs(share) > 1e-12) far = Math.max(far, dot(a, flat) / share);
  }
  return far;
}

/** How far the worst corner of a piece comes out of a hat. Corners that no part of the hat covers do not count. */
function comesOut(piece: Part, hat: Part, step = 1): number {
  const middle: Spot = [0, 0.03, 1.68];
  let worst = -Infinity;
  spots(piece).forEach((at, i) => {
    if (i % step > 0 || at[2] < 1.6) return;
    const off = at.map((value, axis) => value - middle[axis]!);
    const far = Math.hypot(...off);
    const cover = outside(hat, middle, off.map((value) => value / far) as unknown as Spot);
    if (cover > 0) worst = Math.max(worst, far - cover);
  });
  return worst;
}

const HATS: Record<Exclude<HatName, 'visor'>, Part> = { bucket: bucketHat(), cap: cap(), beanie: snug(beanie) };

describe("the golfer's clothes", () => {
  it('are whole pieces that hang on the bones', () => {
    const all: Record<string, Part> = {
      ...HATS,
      visor: sunVisor(),
      polo: tuck(tee, waist),
      collar: collar(tee),
      belt: belt(waist),
      buckle: buckle(waist),
      trousers: takeIn(pants, joints, [[0.1, 0.78], [0.86, 1]]),
      shorts: shorts(pants, joints),
      legs: bareLegs(joints),
      socks: socks(joints),
      hair: hairUnder(hair, 'bucket'),
    };
    for (const [name, part] of Object.entries(all)) {
      const corners = part.position.length / 3;
      expect(part.position.every(Number.isFinite) && part.normal.every(Number.isFinite) && part.uv.every(Number.isFinite), name).toBe(true);
      expect(Math.max(...part.index), name).toBeLessThan(corners);
      for (let i = 0; i < corners; i += 1) {
        expect(part.weights.subarray(i * 4, i * 4 + 4).reduce((sum, share) => sum + share, 0), name).toBe(255);
        for (let k = 0; k < 4; k += 1) expect(part.joints[i * 4 + k]!, name).toBeLessThan(BONES.length);
      }
    }
  });

  it('keep the hair and the head inside a hat', () => {
    for (const [name, hat] of Object.entries(HATS) as Array<[Exclude<HatName, 'visor'>, Part]>) {
      // As the model has it, it comes through.
      expect(comesOut(hair, hat), name).toBeGreaterThan(0.001);
      expect(comesOut(hairUnder(hair, name), hat), name).toBeLessThan(0);
      expect(comesOut(head, hat, 5), name).toBeLessThan(0);
    }
  });

  it('give the bucket hat a brim all the way round, that slopes down and leaves the eyes free', () => {
    const middle: Spot = [0, 0.0428, 1.69];
    const around = (part: Part, angle: number): Spot[] => spots(part).filter(([x, y]) => Math.cos(Math.atan2(x, y - middle[1]) - angle) > 0.99);
    const far = ([x, y]: Spot): number => Math.hypot(x, y - middle[1]);
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 8) {
      const edge = around(HATS.bucket, angle).reduce((a, b) => (far(b) > far(a) ? b : a));
      const crown = around(HATS.bucket, angle).filter(([, , z]) => z > edge[2] + 0.06);
      expect(far(edge) - Math.max(...crown.map(far))).toBeGreaterThan(0.035);
      // A cap has that only in front.
      if (Math.abs(angle - Math.PI) < 1.5) expect(far(edge)).toBeGreaterThan(Math.max(...around(HATS.cap, angle).map(far)) + 0.03);
    }
    const eyes = Math.max(...spots(parts.eyes!).map(([, , z]) => z));
    const front = spots(HATS.bucket).filter(([x, y]) => Math.abs(x) < 0.05 && y > middle[1] + 0.12);
    expect(Math.min(...front.map(([, , z]) => z))).toBeGreaterThan(eyes);
  });

  it('tuck the polo in behind the belt', () => {
    const polo = spots(tuck(tee, waist));
    // Nothing of it is left where it could come through the trousers.
    expect(Math.min(...polo.map(([, , z]) => z))).toBeGreaterThan(1);
    const far = ([x, y]: Spot): number => Math.hypot(x, y - 0.02);
    for (const at of polo.filter(([, , z]) => z < 1.025)) expect(far(at)).toBeLessThan(waist.far(Math.atan2(at[0], at[1] - 0.02) + Math.PI * 2));
    // The sleeves and the chest are as they were.
    expect(polo.filter(([, , z]) => z > 1.2)).toEqual(spots(tee).filter(([, , z]) => z > 1.2));
  });

  it('fold the collar round the neck, open in front', () => {
    const at = spots(collar(tee));
    const angles = at.map(([x, y]) => Math.abs(Math.atan2(x - 0.005, y - 0.022)));
    expect(Math.min(...angles)).toBeGreaterThan(0.05);
    expect(Math.max(...angles)).toBeGreaterThan(3);
    for (const [x, y, z] of at) {
      expect(Math.hypot(x, y - 0.02)).toBeLessThan(0.16);
      expect(z).toBeGreaterThan(1.42);
      expect(z).toBeLessThan(1.57);
    }
  });

  it('end shorts in a straight edge above the knee, with legs down to the socks', () => {
    const cut = shorts(pants, joints);
    const low = Math.min(...spots(cut).map(([, , z]) => z));
    expect(low).toBeCloseTo(SHORTS, 4);
    expect(low).toBeGreaterThan(joints.shinL!.z);
    // The knee bends without them.
    const shins = [BONES.indexOf('shinL'), BONES.indexOf('shinR')];
    cut.joints.forEach((which, i) => expect(shins.includes(which) && cut.weights[i]! > 0).toBe(false));
    const legs = spots(bareLegs(joints)).map(([, , z]) => z);
    expect(Math.max(...legs)).toBeGreaterThan(SHORTS + 0.05);
    expect(Math.min(...legs)).toBeLessThan(Math.max(...spots(socks(joints)).map(([, , z]) => z)) - 0.03);
    // And they are inside the shorts.
    for (const side of [-1, 1]) {
      const ring = (part: Part): Spot[] => spots(part).filter(([x, , z]) => x * side > 0 && Math.abs(z - SHORTS) < 0.012);
      const width = (list: Spot[], axis: 0 | 1): [number, number] => [Math.min(...list.map((at) => at[axis])), Math.max(...list.map((at) => at[axis]))];
      for (const axis of [0, 1] as const) {
        const [cloth, skin] = [width(ring(cut), axis), width(ring(bareLegs(joints)), axis)];
        expect(skin[0]).toBeGreaterThan(cloth[0]);
        expect(skin[1]).toBeLessThan(cloth[1]);
      }
    }
  });
});
