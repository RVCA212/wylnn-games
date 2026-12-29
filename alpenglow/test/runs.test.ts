import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { goalsOf } from '../src/sim/goals';
import { MOODS } from '../src/world/light';
import { createGround, groundAt, heightAt, kickerAt, lineAt, type Spot } from '../src/world/ground';
import { unpackNumbers } from '../src/world/pack';
import { ROCK, TREE, packPlace, printOf, unpackPlace, type Notes } from '../src/world/place';
import { AFTER, BEFORE, GRID, HALF, RUNS, RUN_OUT, courseOf, descentOf, gateHalfOf } from '../src/world/runs';
import { placeOf } from './support/ride';

const each = RUNS.map((plan) => [plan.name, plan] as const);
const spot = (): Spot => ({ z: 0, gx: 0, gy: 0 });

describe('the plans of the runs', () => {
  it('opens every run with the diamonds of the runs before it', () => {
    expect(new Set(RUNS.map(({ id }) => id)).size).toBe(RUNS.length);
    expect(RUNS[0]!.opens).toBe(0);
    RUNS.forEach(({ opens }, i) => {
      if (i === 0) return;
      expect(opens).toBeGreaterThan(RUNS[i - 1]!.opens);
      // Not every goal has to be reached for the next run.
      expect(opens).toBeLessThan(i * 3);
    });
  });

  it.each(each)('%s has four big jumps, three goals and a sky', (_, plan) => {
    expect(plan.jumps.filter(({ big }) => big)).toHaveLength(4);
    expect(goalsOf(plan)).toHaveLength(3);
    expect(MOODS.map(({ id }) => id)).toContain(plan.mood);
  });

  it.each(each)('%s can be drawn from the side, from the start to the finish', (_, plan) => {
    const { points, jumps } = descentOf(plan);
    expect(points[0]).toEqual({ x: 0, y: 0 });
    expect(points.at(-1)).toEqual({ x: 1, y: 1 });
    points.slice(1).forEach(({ x, y }, i) => {
      expect(x).toBeGreaterThan(points[i]!.x);
      expect(y).toBeGreaterThanOrEqual(points[i]!.y);
    });
    expect(jumps).toHaveLength(4);
  });

  it.each(each)('%s has its gates in order, on the piste and away from the jumps', (_, plan) => {
    const course = courseOf(plan);
    let before = 40;
    for (const [at, side] of plan.gates) {
      expect(at).toBeGreaterThan(before + 20);
      expect(at).toBeLessThan(plan.long - 20);
      expect(Math.abs(side) + gateHalfOf(plan)).toBeLessThan(course.wide(at));
      before = at;
    }
    for (const { x, y, long, half } of createGround(plan, 2, 2, new Float32Array(4)).kickers) {
      expect(Math.abs(x - course.way(y)) + half).toBeLessThan(course.wide(y));
      for (const [at, side] of plan.gates) {
        // A flag never stands on a jump, nor where one lands just behind it.
        const beside = Math.abs(course.way(at) + side - x) > half + gateHalfOf(plan);
        expect(at < y - long - 1 || at > y + 26 || beside).toBe(true);
      }
    }
  });
});

describe('the files of the runs', () => {
  it.each(each)('%s was baked from the plan that it has now', (_, plan) => {
    const { buffer, byteOffset, byteLength } = readFileSync(resolve(import.meta.dirname, `../assets/runs/${plan.id}.glb`));
    const { notes } = unpackNumbers<Notes>(buffer.slice(byteOffset, byteOffset + byteLength) as ArrayBuffer);
    // It was not? Then run `node tools/bake-runs.mjs`.
    expect(notes.plan).toBe(printOf(plan));
    expect(printOf({ ...plan, seed: plan.seed + 1 })).not.toBe(notes.plan);
  });

  it.each(each)('%s has snow without steps, as deep as its plan says', (_, plan) => {
    const { ground } = placeOf(plan.id);
    const { heights, cols, rows, course } = ground;
    expect(ground.course.plan).toBe(plan);
    expect(cols).toBe((2 * HALF) / GRID + 1);
    expect(rows).toBe((plan.long + BEFORE + AFTER) / GRID + 1);
    // Beside the piste there may be cliffs, but on it there are only slopes.
    let [cliff, slope] = [0, 0];
    for (let i = cols; i < heights.length; i += 1) {
      if (i % cols === 0) continue;
      const rise = Math.max(Math.abs(heights[i]! - heights[i - cols]!), Math.abs(heights[i]! - heights[i - 1]!));
      const at = Math.floor(i / cols) * GRID - BEFORE;
      if (Math.abs((i % cols) * GRID - HALF - course.way(at)) < course.wide(at)) slope = Math.max(slope, rise);
      else cliff = Math.max(cliff, rise);
    }
    expect(cliff).toBeLessThan(GRID * 2.5);
    expect(slope).toBeLessThan(GRID * 0.8);
    let drop = 0;
    for (let at = 0; at < plan.long; at += 1) drop += Math.tan((course.fall(at + 0.5) * Math.PI) / 180);
    const [top, end] = [heightAt(ground, course.way(0), 0), heightAt(ground, course.way(plan.long), plan.long)];
    expect(top - end).toBeGreaterThan(drop - 6);
    expect(top - end).toBeLessThan(drop + 6);
  });

  it.each(each)('%s has its trees and rocks on the snow, beside the piste, from the top to the bottom', (_, plan) => {
    const { ground, trees, treeCount, rocks, rockCount } = placeOf(plan.id);
    const { course } = ground;
    expect(treeCount).toBeGreaterThan(100);
    expect(rockCount).toBeGreaterThan(10);
    for (const [list, count, size] of [[trees, treeCount, TREE], [rocks, rockCount, ROCK]] as const) {
      let [before, floating, onPiste, disorder] = [-Infinity, 0, 0, 0];
      for (let i = 0; i < count; i += 1) {
        const [x, y, z] = [list[i * size]!, list[i * size + 1]!, list[i * size + 2]!];
        if (Math.abs(z - heightAt(ground, x, y)) > 1.6) floating += 1;
        // Behind the net at the end there is a wood right across.
        if (y < plan.long + RUN_OUT && Math.abs(x - course.way(y)) < course.wide(y)) onPiste += 1;
        if (y < before) disorder += 1;
        before = y;
      }
      expect({ floating, onPiste, disorder }).toEqual({ floating: 0, onPiste: 0, disorder: 0 });
    }
  });

  it('keeps every height to the centimetre, however deep a run goes', () => {
    const plan = RUNS[4]!;
    const [cols, rows] = [(2 * HALF) / GRID + 1, (plan.long + BEFORE + AFTER) / GRID + 1];
    // Twice as steep as any run.
    const heights = Float32Array.from({ length: cols * rows }, (_, i) => -1.4 * Math.floor(i / cols) + Math.sin(i * 0.37) * 9 + Math.cos(i / 300) * 14);
    const ground = createGround(plan, cols, rows, heights);
    expect(Math.min(...[...heights].filter((_, i) => i % 97 === 0))).toBeLessThan(-1300);
    const file = packPlace({ ground, trees: new Float32Array(TREE), treeCount: 1, rocks: new Float32Array(ROCK), rockCount: 1 });
    const back = unpackPlace(file.buffer as ArrayBuffer);
    let worst = 0;
    for (let i = 0; i < heights.length; i += 1) worst = Math.max(worst, Math.abs(heights[i]! - back.ground.heights[i]!));
    expect(worst).toBeLessThan(0.01);
    expect(back.ground.course.plan).toBe(plan);
    expect([back.treeCount, back.rockCount]).toEqual([1, 1]);
  });
});

describe('the snow', () => {
  const { ground } = placeOf('first-chair');

  it('leans as it is high', () => {
    const h = 0.01;
    for (const [x, y] of [[0.3, 20.4], [-14.2, 333.3], [31, 871], [ground.kickers[0]!.x + 1.1, ground.kickers[0]!.y - 3.2], [ground.kickers[2]!.x - 5, ground.kickers[2]!.y - 5]] as const) {
      const { gx, gy } = groundAt(ground, x, y, spot());
      expect(gx).toBeCloseTo((heightAt(ground, x + h, y) - heightAt(ground, x - h, y)) / (2 * h), 2);
      expect(gy).toBeCloseTo((heightAt(ground, x, y + h) - heightAt(ground, x, y - h)) / (2 * h), 2);
    }
  });

  it('is the same sheet for a whole line at once, only without the jumps', () => {
    for (const y of [-40, 0.7, 211, 640.33, 1420, 1540]) {
      const line = lineAt(ground, y);
      for (const x of [-95, -20.5, 0, 3.3, 44, 95]) {
        const [a, b] = [groundAt(ground, x, y, spot(), false), line(x, spot())];
        expect(b.z).toBeCloseTo(a.z, 4);
        expect(b.gx).toBeCloseTo(a.gx, 4);
        expect(b.gy).toBeCloseTo(a.gy, 4);
      }
    }
  });

  it('rises on a jump up to its lip, and falls off behind it', () => {
    for (const kicker of ground.kickers) {
      const at = (along: number): number => kickerAt(kicker, kicker.x + kicker.dx * along, kicker.y + kicker.dy * along);
      expect(at(-kicker.long - 0.1)).toBe(0);
      expect(at(-kicker.long / 2)).toBeGreaterThan(0.1);
      expect(at(-0.01)).toBeGreaterThan(at(-kicker.long / 2) * 3);
      expect(at(0.1)).toBe(0);
    }
  });
});
