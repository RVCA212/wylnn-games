/** The meshes that a slope is made of, without a screen. */
import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { createCliffs } from '../src/render/cliffs';
import { createCrowd, crowdOf } from '../src/render/crowd';
import { createDash } from '../src/render/dash';
import { createFurniture } from '../src/render/furnish';
import { createLine } from '../src/render/line';
import { createRest } from '../src/render/rest';
import { createRocks, rockShape } from '../src/render/rocks';
import { createSnow } from '../src/render/snow';
import { createTrees } from '../src/render/trees';
import { createPads, placePads } from '../src/ui/pads';
import { groundAt, heightAt } from '../src/world/ground';
import { onTower } from '../src/world/place';
import { RUN } from '../src/world/runs';
import { placeOf } from './support/ride';

const look = new THREE.MeshBasicMaterial();
const seen = (object: THREE.Object3D): THREE.Mesh[] => (object.children as THREE.Mesh[]).filter(({ visible }) => visible);
const triangles = (mesh: THREE.Mesh): number => (mesh.geometry.index!.count / 3) * ((mesh.geometry as THREE.InstancedBufferGeometry).isInstancedBufferGeometry ? (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount : 1);

describe('the snow', () => {
  it('lies on the ground everywhere, and is light enough for a phone from every place', async () => {
    const { ground } = placeOf(RUN.id);
    const { long } = ground.course.plan;
    const snow = await createSnow(ground, { material: look, finish: { value: 0 } });
    const spot = { z: 0, gx: 0, gy: 0 };
    let worst = 0;
    // The last mesh are the jumps: they stand on the snow.
    const [sheets, jumps] = [(snow.object.children as THREE.Mesh[]).slice(0, -1), snow.object.children.at(-1) as THREE.Mesh];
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
    expect(triangles(jumps)).toBeGreaterThan(100);

    for (let y = -10; y < long + 40; y += 37) {
      snow.look(y);
      const shown = seen(snow.object);
      expect(shown.length).toBeLessThan(26);
      expect(shown.reduce((sum, mesh) => sum + triangles(mesh), 0)).toBeLessThan(95_000);
      // Every metre down the slope is there exactly once.
      const spans = shown.slice(0, -1).map((mesh) => {
        mesh.geometry.computeBoundingBox();
        const { min, max } = mesh.geometry.boundingBox!;
        return [min.y, max.y] as const;
      }).sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < spans.length; i += 1) expect(spans[i]![0]).toBeCloseTo(spans[i - 1]![1], 3);
      expect(spans[0]![0]).toBeLessThan(-40);
      expect(spans.at(-1)![1]).toBeGreaterThan(long + 100);
    }
    snow.dispose();
  });
});

describe('what stands beside it', () => {
  it('is two posts, a few flags and the nets at the finish, in a few pieces', async () => {
    const { ground } = placeOf(RUN.id);
    const furniture = await createFurniture(ground, { things: look, shade: look }, { x: 0.5, y: 0.6, z: 0.62 }, []);
    const meshes = furniture.object.children as THREE.Mesh[];
    expect(meshes.length).toBeLessThan(18);
    expect(meshes.reduce((sum, mesh) => sum + (mesh.geometry.index ? triangles(mesh) : 0), 0)).toBeLessThan(90_000);
    for (const { geometry, position } of meshes) {
      const at = geometry.getAttribute('position');
      let [low, high] = [Infinity, -Infinity];
      for (let i = 0; i < at.count; i += 5) {
        const over = at.getZ(i) + position.z - heightAt(ground, at.getX(i) + position.x, at.getY(i) + position.y);
        low = Math.min(low, over);
        high = Math.max(high, over);
      }
      expect(low).toBeGreaterThan(-3);
      expect(high).toBeLessThan(14);
    }
    furniture.wand(0.5);
    furniture.dispose();
  });

  it('has the people behind the nets, and on the snow', () => {
    const { ground } = placeOf(RUN.id);
    const people = crowdOf(ground);
    expect(people.length).toBeGreaterThan(80);
    for (const { at } of people) {
      expect(at.z).toBeCloseTo(heightAt(ground, at.x, at.y), 3);
      expect(ground.course.nets.some(({ hand, off }) => hand * (at.x - ground.course.way(at.y)) > ground.course.wide(at.y) + off) || at.y > ground.course.plan.long + 30).toBe(true);
    }
    const crowd = createCrowd(people, { material: look, loud: { value: 0 } });
    expect(triangles(crowd.mesh)).toBeLessThan(120_000);
    crowd.dispose();
  });

  it('draws every rock once, the near ones finer', () => {
    const shapes = rockShape();
    const place = placeOf(RUN.id);
    const { way, plan } = place.ground.course;
    const rocks = createRocks(place, shapes, look);
    const counts = shapes.map((shape) => shape.index!.count / 3);
    // Those on the towers are made of blocks.
    const lying = Array.from({ length: place.rockCount }, (_, i) => i).filter((i) => !onTower(place, i));
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    for (let y = 0; y < plan.long; y += 90) {
      rocks.look(way(y), y);
      const grades = rocks.object.children.map((mesh) => (mesh as THREE.Mesh).geometry as THREE.InstancedBufferGeometry);
      expect(grades.reduce((sum, { instanceCount }) => sum + instanceCount, 0)).toBe(lying.length);
      expect(grades.reduce((sum, { instanceCount }, i) => sum + instanceCount * counts[i]!, 0)).toBeLessThan(110_000);
    }
  });

  it('puts rock on the walls of the cliffs, and leaves the way over their edge free', () => {
    const place = placeOf(RUN.id);
    const { ground } = place;
    const cliffs = createCliffs(place, look);
    const all = cliffs.object.children as THREE.Mesh[];
    const [walls, towers] = [all.slice(0, -1), all.at(-1)!];
    expect(walls).toHaveLength(RUN.cliffs.length);
    expect(all.reduce((sum, { geometry }) => sum + geometry.getAttribute('position').count / 3, 0)).toBeLessThan(26_000);
    walls.forEach(({ geometry }, i) => {
      const { at, cut } = RUN.cliffs[i]!;
      const { way, wide } = ground.course.lanes[cut]!;
      const position = geometry.getAttribute('position');
      expect(position.count / 3).toBeGreaterThan(600);
      const edge = heightAt(ground, way(at), at - 1.5);
      for (let k = 0; k < position.count; k += 1) {
        const [x, y, z] = [position.getX(k), position.getY(k), position.getZ(k)];
        expect(Math.abs(y - at)).toBeLessThan(9);
        // Nothing stands higher than the snow over which one comes to it.
        if (Math.abs(x - way(at)) < wide(at) - 1) expect(z).toBeLessThan(edge + 0.1);
      }
    });
    // The towers stand beside the way out, and high over it.
    const position = towers.geometry.getAttribute('position');
    const high = RUN.cliffs.map(() => 0);
    for (let k = 0; k < position.count; k += 1) {
      const [x, y, z] = [position.getX(k), position.getY(k), position.getZ(k)];
      const i = RUN.cliffs.findIndex(({ at }) => Math.abs(at - y) < 14);
      const { at, cut } = RUN.cliffs[i]!;
      const { way, wide } = ground.course.lanes[cut]!;
      expect(Math.abs(x - way(at))).toBeGreaterThan(wide(at) - 0.6);
      high[i] = Math.max(high[i]!, z - heightAt(ground, way(at), at - 3));
    }
    for (const top of high) expect(top).toBeGreaterThan(9);
    cliffs.dispose();
  });

  it('gives every tree a card', () => {
    const place = placeOf(RUN.id);
    expect((createTrees(place, look).mesh.geometry as THREE.InstancedBufferGeometry).instanceCount).toBe(place.treeCount);
  });
});

describe('what is drawn on the picture', () => {
  it('has room for the longest line and for all that the dials can show', () => {
    const line = createLine();
    line.lay(Array.from({ length: 3000 }, (_, i) => ({ x: 0, y: i, z: -i })));
    line.show(0.5);
    expect(line.mesh.geometry.drawRange.count).toBeLessThanOrEqual(line.mesh.geometry.index!.count);
    const dash = createDash(new THREE.Texture());
    dash.resize(390, 844);
    const pads = createPads();
    placePads(pads, 390, 844, 34, false);
    dash.move(
      { shown: 1, dials: 1, stopped: 0.5, millis: 599_999, gap: null, best: 599_999, speed: 160, unit: 'km/h', lost: 0.4, at: 0.5, ghost: 0.6 },
      { clockX: 150, speedX: 290, top: 60, wayX: 370, wayTop: 200, wayLow: 500, size: 1 },
      { pads, call: { kind: 'land', open: 0.5, now: true }, steer: 0.3, air: true, shown: 1 },
    );
    const { geometry } = dash.mesh;
    expect(geometry.drawRange.count).toBeGreaterThan(100);
    expect(geometry.drawRange.count).toBeLessThan(geometry.index!.count);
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
