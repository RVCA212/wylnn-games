/** The meshes that a run is made of, without a screen. */
import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { createFurniture } from '../src/render/furnish';
import { createLift } from '../src/render/lift';
import { createRest } from '../src/render/rest';
import { createRocks, rockShape } from '../src/render/rocks';
import { createSnow } from '../src/render/snow';
import { createTrees } from '../src/render/trees';
import { groundAt, heightAt } from '../src/world/ground';
import { RUNS } from '../src/world/runs';
import { placeOf } from './support/ride';

const look = new THREE.MeshBasicMaterial();
const each = RUNS.map(({ name, id }) => [name, id] as const);
const seen = (object: THREE.Object3D): THREE.Mesh[] => (object.children as THREE.Mesh[]).filter(({ visible }) => visible);
const triangles = (mesh: THREE.Mesh): number => (mesh.geometry.index!.count / 3) * ((mesh.geometry as THREE.InstancedBufferGeometry).isInstancedBufferGeometry ? (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount : 1);

describe('the snow', () => {
  it.each(each)('%s lies on the ground everywhere, and is light enough for a phone from every place', async (_, id) => {
    const { ground } = placeOf(id);
    const { long } = ground.course.plan;
    const snow = await createSnow(ground, look);
    // The last mesh are the jumps.
    const sheets = (snow.object.children as THREE.Mesh[]).slice(0, -1);
    const spot = { z: 0, gx: 0, gy: 0 };
    let worst = 0;
    for (const { geometry } of sheets) {
      const at = geometry.getAttribute('position');
      for (let i = 0; i < at.count; i += 7) {
        const off = groundAt(ground, at.getX(i), at.getY(i), spot, false).z - at.getZ(i);
        // The hem at the ends hangs down.
        worst = Math.max(worst, Math.min(Math.abs(off), Math.abs(off - 1.2)));
      }
      const { index } = geometry;
      for (let i = 0; i < index!.count; i += 1) if (index!.getX(i) >= at.count) throw new Error('A triangle without a corner');
    }
    expect(worst).toBeLessThan(0.01);

    for (let y = -10; y < long + 40; y += 37) {
      snow.look(y);
      const shown = seen(snow.object);
      expect(shown.length).toBeLessThan(22);
      expect(shown.reduce((sum, mesh) => sum + triangles(mesh), 0)).toBeLessThan(75_000);
      // Every metre down the run is there exactly once.
      const spans = shown.slice(0, -1).map((mesh) => {
        mesh.geometry.computeBoundingBox();
        const { min, max } = mesh.geometry.boundingBox!;
        return [min.y, max.y] as const;
      }).sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < spans.length; i += 1) expect(spans[i]![0]).toBeCloseTo(spans[i - 1]![1], 3);
      expect(spans[0]![0]).toBeLessThan(-40);
      expect(spans.at(-1)![1]).toBeGreaterThan(long + 100);
      // And it is fine where the board is.
      const here = shown.slice(0, -1).find((_, i) => spans[i]![0] <= y && spans[i]![1] >= y)!;
      expect(triangles(here)).toBeGreaterThan(5000);
    }
    snow.dispose();
  });
});

describe('what stands beside it', () => {
  it.each(each)('%s: poles, nets and flags stand on the snow, in a few pieces', async (_, id) => {
    const { ground } = placeOf(id);
    const furniture = await createFurniture(ground, { things: look, shade: look, next: { value: 0 } }, { x: 0.5, y: 0.6, z: 0.62 });
    const meshes = furniture.object.children as THREE.Mesh[];
    expect(meshes.length).toBeLessThan(13);
    expect(meshes.reduce((sum, mesh) => sum + triangles(mesh), 0)).toBeLessThan(70_000);
    for (const { geometry } of meshes) {
      const at = geometry.getAttribute('position');
      let [low, high] = [Infinity, -Infinity];
      for (let i = 0; i < at.count; i += 5) {
        const over = at.getZ(i) - heightAt(ground, at.getX(i), at.getY(i));
        low = Math.min(low, over);
        high = Math.max(high, over);
      }
      expect(low).toBeGreaterThan(-3);
      expect(high).toBeLessThan(14);
    }
    furniture.dispose();
  });

  it('draws every rock once, the near ones finer', () => {
    const shapes = rockShape();
    const place = placeOf('glacier-mile');
    const rocks = createRocks(place, shapes, look);
    const counts = shapes.map((shape) => shape.index!.count / 3);
    expect(counts).toEqual([5120, 1280, 320]);
    for (let y = 0; y < 1700; y += 90) {
      rocks.look(place.ground.course.way(y), y);
      const grades = rocks.object.children.map((mesh) => (mesh as THREE.Mesh).geometry as THREE.InstancedBufferGeometry);
      expect(grades.reduce((sum, { instanceCount }) => sum + instanceCount, 0)).toBe(place.rockCount);
      expect(grades.reduce((sum, { instanceCount }, i) => sum + instanceCount * counts[i]!, 0)).toBeLessThan(110_000);
      const near = grades[2]!.getAttribute('rock');
      for (let i = 0; i < grades[2]!.instanceCount; i += 1) expect(Math.hypot(near.getX(i) - place.ground.course.way(y), near.getY(i) - y)).toBeGreaterThan(75);
    }
  });

  it('gives every tree a card, and hangs the gondola where the plan says so', () => {
    for (const { id, lift } of RUNS) {
      const place = placeOf(id);
      const { mesh } = createTrees(place, look);
      expect((mesh.geometry as THREE.InstancedBufferGeometry).instanceCount).toBe(place.treeCount);
      const made = createLift(place.ground, { things: look, rope: look });
      expect(made !== null).toBe(lift !== undefined);
      made?.move(300);
      made?.dispose();
    }
  });
});

describe('long work', () => {
  it('lets others go first again and again', async () => {
    vi.useFakeTimers();
    try {
      const rest = createRest(5);
      let pauses = 0;
      for (let i = 0; i < 40; i += 1) {
        // A millisecond of work.
        vi.setSystemTime(Date.now() + 1);
        const pause = rest();
        if (!pause) continue;
        pauses += 1;
        let over = false;
        void pause.then(() => { over = true; });
        await Promise.resolve();
        expect(over).toBe(false);
        await vi.advanceTimersByTimeAsync(0);
        expect(over).toBe(true);
      }
      expect(pauses).toBe(8);
    } finally {
      vi.useRealTimers();
    }
  });
});
