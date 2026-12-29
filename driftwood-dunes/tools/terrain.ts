/**
 * The shape of the land. Only the tool that makes the height map uses this file: the game reads the finished map.
 *
 * The land is built in layers. First the coast, the hills and the dunes. Then the lake. Then every hole lays
 * down its green and its tees, calms the dunes under its fairway and digs its bunkers.
 */
import { CLUBHOUSE, COAST, HILLS, HOLES, LAKE, LAND, WOODS } from '../src/course/layout';
import { clamp, dice, inside, mix, noise, roundLine, smoothstep, swell, toSegment } from '../src/course/math';
import { blobEdge, buildCourse, project, spotOn, teeEdge, type Course, type Hole, type Turf } from '../src/course/shapes';
import { lakeOutline, type Tree } from '../src/course/land';

export { LAND };
export const course: Course = buildCourse(HOLES, LAND);

/** The lowest and the highest ground the height map can hold. One step is about a millimetre. */
export const LOW = -9;
export const HIGH = 56;

/** A map of distances on a coarse grid, read with smooth steps in between. Much faster than asking the outline every time. */
function distanceMap(far: (x: number, z: number) => number, step: number) {
  const columns = Math.ceil(LAND.width / step) + 1;
  const rows = Math.ceil(LAND.depth / step) + 1;
  const values = new Float32Array(columns * rows);
  for (let r = 0; r < rows; r += 1) for (let c = 0; c < columns; c += 1) values[r * columns + c] = far(LAND.x0 + c * step, LAND.z0 + r * step);
  return (x: number, z: number): number => {
    const fx = clamp((x - LAND.x0) / step, 0, columns - 1.001);
    const fz = clamp((z - LAND.z0) / step, 0, rows - 1.001);
    const c = Math.floor(fx);
    const r = Math.floor(fz);
    const tx = fx - c;
    const tz = fz - r;
    const i = r * columns + c;
    return mix(mix(values[i]!, values[i + 1]!, tx), mix(values[i + columns]!, values[i + columns + 1]!, tx), tz);
  };
}

function outlineDistance(outline: ArrayLike<number>) {
  const count = outline.length / 2;
  return (x: number, z: number): number => {
    let nearest = Infinity;
    for (let i = 0, j = count - 1; i < count; j = i, i += 1) {
      const { far } = toSegment(x, z, outline[j * 2]!, outline[j * 2 + 1]!, outline[i * 2]!, outline[i * 2 + 1]!);
      if (far < nearest) nearest = far;
    }
    return inside(outline, x, z) ? nearest : -nearest;
  };
}

const shore = roundLine(COAST, 8);
const landOutline = new Float32Array(shore.length + 2);
landOutline.set(shore);
landOutline[shore.length] = 1600;
landOutline[shore.length + 1] = -300;
/** How far inland a point is. Below 0 it is in the sea. */
export const inland = distanceMap(outlineDistance(landOutline), 3);

/** How far inside the lake a point is. Below 0 it is on the land around it. */
export const inLake = distanceMap(outlineDistance(lakeOutline), 2);

/** 1 where the coast is a cliff, 0 where it is a beach. */
function cliffs(x: number, z: number): number {
  return smoothstep(930, 770, z) * smoothstep(400, 190, x);
}

/** The height the land would have far from the sea. */
function plateau(x: number, z: number): number {
  let h = 6 + 5 * (1 - (z - LAND.z0) / LAND.depth);
  for (const [hx, hz, wide, high] of HILLS) h += high * Math.exp((-1.6 * ((x - hx) * (x - hx) + (z - hz) * (z - hz))) / (wide * wide));
  return h + swell(x / 310, z / 310, 11) * 2.6;
}

/** Dunes, from about -0.5 to 0.5: long rounded ridges with smaller waves on them. */
function dunes(x: number, z: number): number {
  const wx = x + 36 * swell(x / 170, z / 170, 7);
  const wz = z + 36 * swell(x / 170, z / 170, 8);
  const n = swell(wx / 105, wz / 105, 3);
  const ridge = 1 - Math.sqrt(n * n + 0.03);
  return ridge * ridge * 0.72 + swell(wx / 47, wz / 47, 4) * 0.2 + swell(x / 19, z / 19, 5) * 0.06 - 0.3;
}

/** The land with its coast, hills and dunes, before the lake and the holes. `calm` from 0 to 1 flattens the dunes. */
function wild(x: number, z: number, calm: number): number {
  const d = inland(x, z);
  const cliff = cliffs(x, z);
  if (d < 0) return -7 * (1 - Math.exp(d / mix(40, 10, cliff)));
  const top = plateau(x, z);
  const beach = 1.3 * (1 - Math.exp(-d / 9)) + (top - 1.3) * smoothstep(14, 110, d);
  const rock = top * (0.84 * smoothstep(-1, 11, d) + 0.16 * smoothstep(0, 70, d));
  const size = (2.4 + 3.2 * smoothstep(260, 60, d)) * smoothstep(mix(8, 4, cliff), mix(46, 22, cliff), d);
  const small = (noise(x / 5.3, z / 5.3, 6) - 0.5) * 0.05 * smoothstep(3, 20, d);
  return mix(beach, rock, cliff) + dunes(x, z) * size * mix(1, 0.4, calm) + small * mix(1, 0.5, calm);
}

/** The lake is dug into the land, and the land around it comes down to the water. */
function withLake(h: number, x: number, z: number): number {
  const d = inLake(x, z);
  if (d > 0) return LAKE.level - 2.6 * smoothstep(0, 13, d);
  if (d < -30) return h;
  const out = -d;
  return LAKE.level + (Math.max(h, LAKE.level + 0.35) - LAKE.level) * smoothstep(0, 30, out);
}

/** The lowest land near the lake as it was before the lake. The lake has to lie below it, or it would need a dam. */
export function lowestShore(): number {
  let lowest = Infinity;
  for (let z = LAND.z0; z < LAND.z0 + LAND.depth; z += 2) {
    for (let x = LAND.x0; x < LAND.x0 + LAND.width; x += 2) {
      const d = inLake(x, z);
      if (d < 0 && d > -34) lowest = Math.min(lowest, wild(x, z, 0), wild(x, z, 1));
    }
  }
  return lowest;
}

function bump(dx: number, dz: number, radius: number): number {
  return Math.exp((-2.2 * (dx * dx + dz * dz)) / (radius * radius));
}

/** The height of the ground before any hole is built on it. */
function natural(x: number, z: number, calm: number): number {
  let h = wild(x, z, calm);
  let bits = course.near(x, z);
  for (let index = 0; bits !== 0; index += 1, bits >>>= 1) {
    if ((bits & 1) === 0) continue;
    for (const one of course.holes[index]!.bumps) {
      const dx = x - one.x;
      const dz = z - one.z;
      if (dx * dx + dz * dz < one.radius * one.radius * 4) h += one.height * bump(dx, dz, one.radius) * smoothstep(0, 30, inland(x, z));
    }
  }
  return withLake(h, x, z);
}

interface Pad {
  hole: Hole;
  base: number;
  tee: number;
}

const pads: Pad[] = course.holes.map((hole) => ({
  hole,
  base: Math.max(natural(hole.green.x, hole.green.z, 1), 1.6) + (hole.spec.shape.raise ?? 0),
  tee: Math.max(natural(hole.tee.x, hole.tee.z, 1), 1.4) + 0.35,
}));

/** The height of a green's own surface at a point, also a little way past its edge. */
function greenSurface(pad: Pad, x: number, z: number): number {
  const { hole } = pad;
  const dx = x - hole.green.x;
  const dz = z - hole.green.z;
  const past = dx * hole.fx + dz * hole.fz;
  const right = -dx * hole.fz + dz * hole.fx;
  const shape = hole.spec.shape;
  let h = pad.base + 0.01 * (shape.tilt[0] * past - shape.tilt[1] * right);
  for (const [hp, hr, radius, height] of shape.humps ?? []) h += height * bump(past - hp, right - hr, radius);
  return h;
}

const turf: Turf = { fair: 0, green: 0, sand: 0, tee: 0, hole: -1 };

/** The height of the finished ground at a point. */
export function groundAt(x: number, z: number): number {
  course.turfAt(x, z, turf);
  let h = natural(x, z, smoothstep(16, -4, turf.fair));
  let bits = course.near(x, z);
  if (bits !== 0) {
    for (let index = 0; bits !== 0; index += 1, bits >>>= 1) {
      if ((bits & 1) === 0) continue;
      const pad = pads[index]!;
      const green = blobEdge(pad.hole.green, x, z);
      if (green < 18) h = mix(h, greenSurface(pad, x, z), smoothstep(18, 1.5, green));
      const tee = teeEdge(pad.hole, x, z);
      if (tee < 6) h = mix(h, pad.tee, smoothstep(6, 0.4, tee));
    }
    bits = course.near(x, z);
    for (let index = 0; bits !== 0; index += 1, bits >>>= 1) {
      if ((bits & 1) === 0) continue;
      for (const one of course.holes[index]!.bunkers) {
        const sand = blobEdge(one, x, z);
        // A low lip around the bunker, then the face, then a floor that is nearly flat.
        if (sand < 2.5) h += 0.12 * smoothstep(2.5, 0.4, sand) * smoothstep(-0.6, 0.4, sand) - one.depth * smoothstep(0.3, -1.7, sand);
      }
    }
  }
  return clamp(h, LOW, HIGH - 0.001);
}

/** Plants the trees: the belts beside the holes and the woods between them. Always the same trees for the same course. */
export function plantTrees(heightAt: (x: number, z: number) => number): Tree[] {
  const trees: Tree[] = [];
  const roll = dice(4711);
  const spot = { x: 0, z: 0, dx: 0, dz: 0 };
  const at: Turf = { fair: 0, green: 0, sand: 0, tee: 0, hole: -1 };

  const free = (x: number, z: number, room: number): boolean => {
    if (x < LAND.x0 + 6 || z < LAND.z0 + 6 || x > LAND.x0 + LAND.width - 6 || z > LAND.z0 + LAND.depth - 6) return false;
    if (inland(x, z) < 24 || inLake(x, z) > -9) return false;
    if (Math.hypot(x - CLUBHOUSE.x, z - CLUBHOUSE.z) < 34) return false;
    course.turfAt(x, z, at);
    if (at.fair < 7 || at.green < 16 || at.sand < 4 || at.tee < 9) return false;
    // Nothing grows in the way of a tee shot.
    for (const hole of course.holes) {
      const near = project(hole, x, z, 0, Math.max(hole.fairFrom, 40));
      if (near.far < 15) return false;
    }
    for (const other of trees) if (Math.abs(other.x - x) < room && Math.abs(other.z - z) < room && Math.hypot(other.x - x, other.z - z) < room) return false;
    return true;
  };
  const plant = (x: number, z: number): boolean => {
    if (!free(x, z, 5.5)) return false;
    const bent = inland(x, z) < 230 && roll() < 0.8;
    const height = bent ? 6.5 + roll() * 4 : 11 + roll() * 8;
    trees.push({ x, z, y: heightAt(x, z), height, radius: bent ? height * (0.42 + roll() * 0.12) : height * (0.2 + roll() * 0.07), kind: bent ? 1 : 0 });
    return true;
  };

  for (const hole of course.holes) {
    for (const belt of hole.spec.trees ?? []) {
      let planted = 0;
      for (let tries = 0; planted < belt.count && tries < belt.count * 30; tries += 1) {
        spotOn(hole, mix(belt.from, belt.to, roll()), spot);
        const side = mix(belt.near, belt.far, roll());
        if (plant(spot.x - spot.dz * side, spot.z + spot.dx * side)) planted += 1;
      }
    }
  }
  for (const [wx, wz, wide, count] of WOODS) {
    let planted = 0;
    for (let tries = 0; planted < count && tries < count * 30; tries += 1) {
      const angle = roll() * Math.PI * 2;
      const far = Math.sqrt(roll()) * wide;
      if (plant(wx + Math.cos(angle) * far, wz + Math.sin(angle) * far)) planted += 1;
    }
  }
  return trees;
}
