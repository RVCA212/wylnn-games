import { describe, expect, it } from 'vitest';
import { COURSE_KEY } from '../assets/course/course.key';
import { FENCE, LAKE } from '../src/course/layout';
import { blobEdge, spotOn } from '../src/course/shapes';
import { courseKey } from '../tools/key.mjs';
import { theLand } from './support/land';

describe('the files of the course', () => {
  it('were made for the course as it is written down now', () => {
    // They were not? Then run `node tools/make-course.mjs`.
    expect(courseKey()).toBe(COURSE_KEY);
  });
});

describe('the course', () => {
  const land = theLand();
  const { holes } = land.course;

  it('has eighteen holes, par 72, between 6,600 and 7,000 yards', () => {
    expect(holes).toHaveLength(18);
    expect(holes.reduce((sum, hole) => sum + hole.par, 0)).toBe(72);
    expect(holes.filter((hole) => hole.par === 3)).toHaveLength(4);
    expect(holes.filter((hole) => hole.par === 5)).toHaveLength(4);
    const yards = holes.reduce((sum, hole) => sum + hole.length, 0) / 0.9144;
    expect(yards).toBeGreaterThan(6600);
    expect(yards).toBeLessThan(7000);
  });

  it('has holes as long as their par says', () => {
    for (const hole of holes) {
      const yards = hole.length / 0.9144;
      if (hole.par === 3) expect(yards).toBeGreaterThan(120), expect(yards).toBeLessThan(240);
      if (hole.par === 4) expect(yards).toBeGreaterThan(260), expect(yards).toBeLessThan(490);
      if (hole.par === 5) expect(yards).toBeGreaterThan(480), expect(yards).toBeLessThan(620);
    }
  });

  it('starts every hole on a level tee', () => {
    for (const hole of holes) {
      expect(land.surfaceAt(hole.tee.x, hole.tee.z)).toBe('tee');
      const slope = land.slopeAt(hole.tee.x, hole.tee.z, { x: 0, z: 0 });
      expect(Math.hypot(slope.x, slope.z)).toBeLessThan(0.02);
    }
  });

  it('cuts every hole on the green, away from the edge, where the green is not too steep', () => {
    for (const hole of holes) {
      expect(hole.pins).toHaveLength(3);
      for (const pin of hole.pins) {
        expect(land.surfaceAt(pin.x, pin.z)).toBe('green');
        expect(blobEdge(hole.green, pin.x, pin.z)).toBeLessThan(-3.5);
        const slope = land.slopeAt(pin.x, pin.z, { x: 0, z: 0 });
        expect(Math.hypot(slope.x, slope.z)).toBeLessThan(0.036);
      }
    }
  });

  it('keeps every green gentle enough to putt on', () => {
    for (const hole of holes) {
      let steepest = 0;
      for (let dz = -hole.green.reach; dz <= hole.green.reach; dz += 1) {
        for (let dx = -hole.green.reach; dx <= hole.green.reach; dx += 1) {
          const x = hole.green.x + dx;
          const z = hole.green.z + dz;
          if (blobEdge(hole.green, x, z) > -0.5) continue;
          const slope = land.slopeAt(x, z, { x: 0, z: 0 });
          steepest = Math.max(steepest, Math.hypot(slope.x, slope.z));
        }
      }
      expect(steepest).toBeLessThan(0.07);
    }
  });

  it('keeps sand out of the greens, and puts sand in every bunker', () => {
    for (const hole of holes) {
      for (const bunker of hole.bunkers) {
        expect(land.surfaceAt(bunker.x, bunker.z)).toBe('sand');
        for (const other of holes) expect(blobEdge(other.green, bunker.x, bunker.z)).toBeGreaterThan(Math.min(bunker.rx, bunker.rz) + 1);
        // A bunker is dug in: somewhere around it the grass is higher than its floor.
        let rim = -Infinity;
        for (let angle = 0; angle < 6.28; angle += 0.4) rim = Math.max(rim, land.heightAt(bunker.x + Math.cos(angle) * (bunker.reach + 2), bunker.z + Math.sin(angle) * (bunker.reach + 2)));
        expect(land.heightAt(bunker.x, bunker.z)).toBeLessThan(rim - 0.3);
      }
    }
  });

  it('has a fairway to hit on every par 4 and par 5, and none in the water', () => {
    const spot = { x: 0, z: 0, dx: 0, dz: 0 };
    for (const hole of holes) {
      if (hole.par === 3) continue;
      for (let at = hole.fairFrom + 5; at < hole.fairTo - 5; at += 10) {
        spotOn(hole, at, spot);
        expect(land.surfaceAt(spot.x, spot.z), `hole ${hole.index + 1} at ${at} m`).toBe('fairway');
      }
    }
  });

  it('has the sea beside it, a carry over the cove on the third and a lake by the sixteenth green', () => {
    expect(land.surfaceAt(-100, 500)).toBe('water');
    expect(land.surfaceAt(600, 1000)).toBe('water');
    const third = holes[2]!;
    let wet = 0;
    const spot = { x: 0, z: 0, dx: 0, dz: 0 };
    for (let at = 0; at < third.length; at += 2) {
      spotOn(third, at, spot);
      if (land.surfaceAt(spot.x, spot.z) === 'water') wet += 2;
    }
    expect(wet).toBeGreaterThan(50);
    expect(land.surfaceAt(1075, 480)).toBe('water');
    expect(land.waterAt(1075, 480)).toBe(LAKE.level);
    expect(land.heightAt(holes[15]!.green.x, holes[15]!.green.z)).toBeGreaterThan(LAKE.level + 0.5);
  });

  it('is out of bounds behind the fences', () => {
    expect(land.surfaceAt(600, FENCE.north - 5)).toBe('out');
    expect(land.surfaceAt(FENCE.east + 5, 500)).toBe('out');
    expect(land.surfaceAt(600, FENCE.north + 5)).not.toBe('out');
  });

  it('climbs to the fourteenth green and comes down again on the fifteenth', () => {
    const height = (index: number, where: 'tee' | 'green') => land.heightAt(holes[index]![where].x, holes[index]![where].z);
    expect(height(13, 'green')).toBeGreaterThan(height(12, 'tee') + 20);
    expect(height(14, 'green')).toBeLessThan(height(14, 'tee') - 12);
  });

  it('plants its trees beside the holes, not on them', () => {
    expect(land.trees.length).toBeGreaterThan(300);
    for (const tree of land.trees) {
      const surface = land.surfaceAt(tree.x, tree.z);
      expect(surface === 'rough' || surface === 'fescue' || surface === 'out').toBe(true);
      expect(land.treesNear(tree.x, tree.z)).toContain(tree);
    }
  });
});
