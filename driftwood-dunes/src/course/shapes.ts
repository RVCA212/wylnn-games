/**
 * The shapes of the holes on the map: middle lines, fairways, greens, bunkers and tees.
 *
 * Every shape answers one question: how far is this point from my edge? Below 0 is inside. The rules of the
 * game ask it to know what the ball lies on, and the tool that paints the course asks it for every pixel, so
 * the ball and the picture always agree.
 */
import { DEG, along as valueAlong, clamp, dice, noise, roundLine, type Vec2 } from './math';
import type { BunkerSpec, HoleSpec, LandFrame, Place } from './types';

/** A round shape with a wavy edge: a green or a bunker. */
export interface Blob {
  x: number;
  z: number;
  /** Half its length and half its width. */
  rx: number;
  rz: number;
  /** The direction of its length. */
  ux: number;
  uz: number;
  /** Two waves on the edge: how strong, and where they start. */
  a2: number;
  p2: number;
  a3: number;
  p3: number;
  /** No part of it is farther from its middle than this. */
  reach: number;
  /** For a bunker: how deep it is. */
  depth: number;
}

export interface Bump {
  x: number;
  z: number;
  radius: number;
  height: number;
}

export interface Hole {
  /** 0 for the first hole. */
  index: number;
  name: string;
  par: 3 | 4 | 5;
  tip: string;
  tee: Vec2;
  /** The middle line of the hole from the tee to the middle of the green, as x and z in turn. */
  line: Float32Array;
  /** How far from the tee each point of the line is. */
  marks: Float32Array;
  /** From the tee to the middle of the green along the line. */
  length: number;
  /** The line in pieces of a few points each: middle x, middle z and reach of every piece. A far piece is skipped whole. */
  pieces: Float32Array;
  /** The fairway starts and ends this far from the tee. */
  fairFrom: number;
  fairTo: number;
  /** Half the width of the fairway, as pairs of metres from the tee and half width. */
  widths: ReadonlyArray<readonly [number, number]>;
  green: Blob;
  /** The direction of play at the green. */
  fx: number;
  fz: number;
  /** The places for the hole. */
  pins: Vec2[];
  bunkers: Blob[];
  bumps: Bump[];
  spec: HoleSpec;
}

/** How far the short grass around a green reaches past its edge. */
export const APRON = 5.5;
/** How wide the collar of a green is. */
export const FRINGE = 1.1;
/** How wide the first cut beside a fairway is. */
export const FIRST_CUT = 3.4;
/** Half the width and half the length of a tee. */
export const TEE_HALF: readonly [number, number] = [3.4, 6.5];
/** Farther from every shape than this counts as "far". */
export const FAR = 60;

const LINE_STEPS = 40;
/** How many steps of a middle line make one piece. */
const PIECE = 8;

function makeBlob(x: number, z: number, rx: number, rz: number, ux: number, uz: number, turn: number, wave: number, seed: number, depth: number): Blob {
  const cos = Math.cos(turn * DEG);
  const sin = Math.sin(turn * DEG);
  const roll = dice(seed);
  return {
    x,
    z,
    rx,
    rz,
    // Clockwise on a map where z goes south.
    ux: ux * cos - uz * sin,
    uz: ux * sin + uz * cos,
    a2: wave * (0.5 + 0.5 * roll()),
    p2: roll() * Math.PI * 2,
    a3: wave * (0.4 + 0.6 * roll()),
    p3: roll() * Math.PI * 2,
    reach: Math.max(rx, rz) * (1 + 2 * wave),
    depth,
  };
}

/** How far a point is from the edge of a blob. Below 0 is inside. */
export function blobEdge(blob: Blob, x: number, z: number): number {
  const dx = x - blob.x;
  const dz = z - blob.z;
  const far = Math.hypot(dx, dz);
  if (far > blob.reach + FAR) return FAR;
  const lx = dx * blob.ux + dz * blob.uz;
  const lz = -dx * blob.uz + dz * blob.ux;
  const qx = lx / blob.rx;
  const qz = lz / blob.rz;
  const r = Math.hypot(qx, qz);
  if (r < 1e-6) return -Math.min(blob.rx, blob.rz);
  const angle = Math.atan2(qz, qx);
  const edge = 1 + blob.a2 * Math.cos(2 * angle + blob.p2) + blob.a3 * Math.cos(3 * angle + blob.p3);
  return far * (1 - edge / r);
}

/** Whether a point is inside a blob. Quicker than `blobEdge` for the many blobs that are nowhere near. */
export function inBlob(blob: Blob, x: number, z: number): boolean {
  const dx = x - blob.x;
  const dz = z - blob.z;
  if (dx > blob.reach || dx < -blob.reach || dz > blob.reach || dz < -blob.reach) return false;
  return blobEdge(blob, x, z) < 0;
}

/** The point of a hole's middle line that is `at` metres from the tee, and the direction of play there. Goes on straight past both ends. */
export function spotOn(hole: Hole, at: number, out: { x: number; z: number; dx: number; dz: number } = { x: 0, z: 0, dx: 0, dz: 0 }) {
  const { line, marks } = hole;
  const last = marks.length - 1;
  let i = 0;
  if (at >= hole.length) i = last - 1;
  else if (at > 0) {
    let low = 0;
    let high = last;
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (marks[mid]! <= at) low = mid;
      else high = mid;
    }
    i = low;
  }
  const ax = line[i * 2]!;
  const az = line[i * 2 + 1]!;
  const piece = marks[i + 1]! - marks[i]!;
  out.dx = (line[i * 2 + 2]! - ax) / piece;
  out.dz = (line[i * 2 + 3]! - az) / piece;
  out.x = ax + out.dx * (at - marks[i]!);
  out.z = az + out.dz * (at - marks[i]!);
  return out;
}

const found = { along: 0, side: 0, far: 0 };

/**
 * The nearest point of a hole's middle line between `from` and `to` metres from the tee: how far along the hole
 * it is, how far the asked point is from it, and on which side (right is above 0). The answer is one shared object.
 */
export function project(hole: Hole, x: number, z: number, from = 0, to = hole.length): typeof found {
  const { line, marks, pieces } = hole;
  let best = Infinity;
  let bestAlong = from;
  let bestSide = 0;
  const last = marks.length - 1;
  for (let i = 0; i < last; i += 1) {
    if (i % PIECE === 0) {
      // Is this whole piece farther away than the best so far? Then on to the next piece.
      const p = (i / PIECE) * 3;
      const reach = pieces[p + 2]!;
      const px = x - pieces[p]!;
      const pz = z - pieces[p + 1]!;
      const gap = Math.sqrt(px * px + pz * pz) - reach;
      if (gap > 0 && gap * gap > best) {
        i += PIECE - 1;
        continue;
      }
    }
    const m0 = marks[i]!;
    const m1 = marks[i + 1]!;
    if (m1 < from || m0 > to) continue;
    const ax = line[i * 2]!;
    const az = line[i * 2 + 1]!;
    const dx = line[i * 2 + 2]! - ax;
    const dz = line[i * 2 + 3]! - az;
    const piece = m1 - m0;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (piece * piece), Math.max(0, (from - m0) / piece), Math.min(1, (to - m0) / piece));
    const ox = x - ax - dx * t;
    const oz = z - az - dz * t;
    const d = ox * ox + oz * oz;
    if (d < best) {
      best = d;
      bestAlong = m0 + piece * t;
      // Right of the direction of play is (-dz, dx) on a map where z goes south.
      bestSide = -ox * dz + oz * dx;
    }
  }
  found.far = Math.sqrt(best);
  found.along = bestAlong;
  found.side = bestSide >= 0 ? found.far : -found.far;
  return found;
}

/** Half the width of the fairway at a place along the hole. The two edges wander on their own. */
export function fairwayHalf(hole: Hole, at: number, right: boolean): number {
  const wide = valueAlong(hole.widths, at);
  return wide * (0.86 + 0.28 * noise(at / 46, right ? 3.7 : 9.2, hole.index * 13 + 5));
}

/** How far a point is from the edge of a hole's fairway. Below 0 is on it. */
export function fairwayEdge(hole: Hole, x: number, z: number): number {
  if (hole.fairTo <= hole.fairFrom) return FAR;
  const at = project(hole, x, z, hole.fairFrom, hole.fairTo);
  if (at.far > FAR + 40) return FAR;
  return at.far - fairwayHalf(hole, at.along, at.side >= 0);
}

/** How far a point is from the edge of a hole's tee. Below 0 is on it. */
export function teeEdge(hole: Hole, x: number, z: number): number {
  const dx = x - hole.tee.x;
  const dz = z - hole.tee.z;
  const lineX = hole.line[2]! - hole.line[0]!;
  const lineZ = hole.line[3]! - hole.line[1]!;
  const size = Math.hypot(lineX, lineZ);
  const ux = lineX / size;
  const uz = lineZ / size;
  // The tee reaches a little farther back than forward of the markers.
  const forward = dx * ux + dz * uz + 2.5;
  const across = -dx * uz + dz * ux;
  const round = 1.4;
  const qx = Math.abs(across) - (TEE_HALF[0] - round);
  const qz = Math.abs(forward) - (TEE_HALF[1] - round);
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - round;
}

function resolve(hole: Hole, place: Place): { x: number; z: number; dx: number; dz: number } {
  const spot = spotOn(hole, place.from === 'tee' ? place.a : hole.length + place.a);
  return { x: spot.x - spot.dz * place.b, z: spot.z + spot.dx * place.b, dx: spot.dx, dz: spot.dz };
}

/** How much grass there is at least between a bunker and a green. */
const SAND_GAP = 2.2;

function bunker(hole: Hole, spec: BunkerSpec, seed: number): Blob {
  const at = resolve(hole, spec.at);
  const blob = makeBlob(at.x, at.z, spec.size[0], spec.size[1], at.dx, at.dz, spec.turn ?? 0, 0.11, seed, spec.depth ?? 0.9);
  // A bunker that would reach into the green moves straight away from it until it does not.
  const awayX = blob.x - hole.green.x;
  const awayZ = blob.z - hole.green.z;
  const away = Math.hypot(awayX, awayZ) || 1;
  for (let tries = 0; tries < 40 && away < 60; tries += 1) {
    let gap = Infinity;
    for (let k = 0; k < 32; k += 1) {
      const angle = (k / 32) * Math.PI * 2;
      let far = 0;
      while (far < 40 && blobEdge(blob, blob.x + Math.cos(angle) * far, blob.z + Math.sin(angle) * far) < 0) far += 0.3;
      gap = Math.min(gap, blobEdge(hole.green, blob.x + Math.cos(angle) * far, blob.z + Math.sin(angle) * far));
    }
    if (gap >= SAND_GAP) break;
    const step = Math.min(3, SAND_GAP - gap + 0.2);
    blob.x += (awayX / away) * step;
    blob.z += (awayZ / away) * step;
  }
  return blob;
}

function buildHole(spec: HoleSpec, index: number): Hole {
  const corners = [spec.tee, ...(spec.via ?? []), spec.green];
  const line = roundLine(corners, LINE_STEPS);
  const count = line.length / 2;
  const marks = new Float32Array(count);
  for (let i = 1; i < count; i += 1) marks[i] = marks[i - 1]! + Math.hypot(line[i * 2]! - line[i * 2 - 2]!, line[i * 2 + 1]! - line[i * 2 - 1]!);
  const length = marks[count - 1]!;
  const pieces = new Float32Array(Math.ceil((count - 1) / PIECE) * 3);
  for (let first = 0, p = 0; first < count - 1; first += PIECE, p += 3) {
    const end = Math.min(first + PIECE, count - 1);
    const cx = (line[first * 2]! + line[end * 2]!) / 2;
    const cz = (line[first * 2 + 1]! + line[end * 2 + 1]!) / 2;
    let reach = 0;
    for (let i = first; i <= end; i += 1) reach = Math.max(reach, Math.hypot(line[i * 2]! - cx, line[i * 2 + 1]! - cz));
    pieces[p] = cx;
    pieces[p + 1] = cz;
    pieces[p + 2] = reach;
  }
  const widths = spec.fairway.map(([at, half]) => [at < 0 ? length + at : at, half] as const);
  const hole: Hole = {
    index,
    name: spec.name,
    par: spec.par,
    tip: spec.tip,
    tee: { x: spec.tee[0], z: spec.tee[1] },
    line,
    marks,
    length,
    pieces,
    fairFrom: widths[0]?.[0] ?? 0,
    fairTo: widths[widths.length - 1]?.[0] ?? 0,
    widths,
    green: undefined as unknown as Blob,
    fx: 0,
    fz: 0,
    pins: [],
    bunkers: [],
    bumps: [],
    spec,
  };
  const end = spotOn(hole, length);
  hole.fx = end.dx;
  hole.fz = end.dz;
  hole.green = makeBlob(spec.green[0], spec.green[1], spec.shape.size[0], spec.shape.size[1], end.dx, end.dz, spec.shape.turn ?? 0, 0.07, index * 31 + 7, 0);
  hole.pins = spec.shape.pins.map(([past, right]) => ({ x: spec.green[0] + end.dx * past - end.dz * right, z: spec.green[1] + end.dz * past + end.dx * right }));
  hole.bunkers = spec.sand.map((one, i) => bunker(hole, one, index * 101 + i * 17 + 3));
  hole.bumps = (spec.bumps ?? []).map((one) => ({ ...resolve(hole, one.at), radius: one.radius, height: one.height }));
  return hole;
}

/** What `turfAt` tells about a point: how far it is from the nearest edge of each kind. Below 0 is inside. */
export interface Turf {
  /** Fairway, tee, or the short grass around a green. */
  fair: number;
  green: number;
  sand: number;
  tee: number;
  /** The hole whose fairway, green or tee is nearest, or -1 far from all. */
  hole: number;
}

export interface Course {
  holes: Hole[];
  frame: LandFrame;
  /** Fills in `out` for a point of the map and gives it back. */
  turfAt(x: number, z: number, out: Turf): Turf;
  /** The holes that have something within about 60 metres of a point, as bits. */
  near(x: number, z: number): number;
}

const CELL = 32;

export function buildCourse(specs: ReadonlyArray<HoleSpec>, frame: LandFrame): Course {
  const holes = specs.map(buildHole);
  const columns = Math.ceil(frame.width / CELL);
  const rows = Math.ceil(frame.depth / CELL);
  const cells = new Int32Array(columns * rows);
  const mark = (x: number, z: number, reach: number, bit: number) => {
    const c0 = Math.max(0, Math.floor((x - reach - frame.x0) / CELL));
    const c1 = Math.min(columns - 1, Math.floor((x + reach - frame.x0) / CELL));
    const r0 = Math.max(0, Math.floor((z - reach - frame.z0) / CELL));
    const r1 = Math.min(rows - 1, Math.floor((z + reach - frame.z0) / CELL));
    for (let r = r0; r <= r1; r += 1) for (let c = c0; c <= c1; c += 1) cells[r * columns + c]! |= bit;
  };
  for (const hole of holes) {
    const bit = 1 << hole.index;
    const widest = hole.widths.reduce((most, [, half]) => Math.max(most, half), 0) * 1.14;
    for (let i = 0; i < hole.marks.length; i += 1) {
      const at = hole.marks[i]!;
      if (at >= hole.fairFrom - 8 && at <= hole.fairTo + 8) mark(hole.line[i * 2]!, hole.line[i * 2 + 1]!, widest + FAR, bit);
    }
    mark(hole.tee.x, hole.tee.z, TEE_HALF[1] + 4 + FAR, bit);
    mark(hole.green.x, hole.green.z, hole.green.reach + APRON + FAR, bit);
    for (const one of hole.bunkers) mark(one.x, one.z, one.reach + FAR, bit);
  }

  const near = (x: number, z: number): number => {
    const c = Math.floor((x - frame.x0) / CELL);
    const r = Math.floor((z - frame.z0) / CELL);
    return c < 0 || r < 0 || c >= columns || r >= rows ? 0 : cells[r * columns + c]!;
  };

  const turfAt = (x: number, z: number, out: Turf): Turf => {
    out.fair = FAR;
    out.green = FAR;
    out.sand = FAR;
    out.tee = FAR;
    out.hole = -1;
    let bits = near(x, z);
    let nearest = FAR;
    for (let index = 0; bits !== 0; index += 1, bits >>>= 1) {
      if ((bits & 1) === 0) continue;
      const hole = holes[index]!;
      const green = blobEdge(hole.green, x, z);
      const tee = teeEdge(hole, x, z);
      const fair = Math.min(fairwayEdge(hole, x, z), green - APRON, tee);
      if (fair < nearest) {
        nearest = fair;
        out.hole = index;
      }
      if (fair < out.fair) out.fair = fair;
      if (green < out.green) out.green = green;
      if (tee < out.tee) out.tee = tee;
      for (const one of hole.bunkers) {
        const sand = blobEdge(one, x, z);
        if (sand < out.sand) out.sand = sand;
      }
    }
    return out;
  };

  return { holes, frame, turfAt, near };
}

/** From 0 to 1: how much tall grass grows at a point. It grows away from the holes, in patches. `fair` is what `turfAt` said. */
export function wildAt(x: number, z: number, fair: number): number {
  if (fair < 9) return 0;
  const far = fair <= 9 ? 0 : fair >= 22 ? 1 : (fair - 9) / 13;
  const patch = noise(x / 31, z / 31, 21) * 0.7 + noise(x / 9, z / 9, 22) * 0.3 + (fair >= FAR ? 0.35 : fair > 20 ? ((fair - 20) / (FAR - 20)) * 0.35 : 0);
  return far * far * (3 - 2 * far) * clamp((patch - 0.34) / 0.24, 0, 1);
}
