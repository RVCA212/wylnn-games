/** The snow of a slope: how high it is at a place, and how it leans. The skis, the camera and the picture all ask here. */
import { clamp } from '../math/numbers';
import { BEFORE, GRID, HALF, KICKERS, courseOf, type Course, type Jump, type Kicker, type RunPlan } from './runs';

/** A place on the snow. */
export interface Spot {
  z: number;
  /** Metres up for each metre to the right, and for each metre down the valley. */
  gx: number;
  gy: number;
}

export interface PlacedKicker extends Kicker {
  /** The middle of the lip. */
  x: number;
  y: number;
  /** The way it points: to the right, and down. */
  dx: number;
  dy: number;
  /** See `Jump`. */
  tilt: number;
}

export interface Ground {
  course: Course;
  cols: number;
  rows: number;
  /** The control points of a smooth sheet, row by row from the top, in metres. */
  heights: Float32Array;
  kickers: PlacedKicker[];
}

export function placeKickers(course: Course): PlacedKicker[] {
  const { jumps, cliffs } = course.plan;
  // The snow bends down a little before the edge of a cliff.
  const edges = cliffs.map(({ at, cut }): Jump => ({ at: at - 1, side: 0, size: 'E', cut }));
  return [...jumps, ...edges].map(({ at, side, size, cut = -1, turn = 0, tilt = 0 }) => {
    const way = Math.atan(course.bend(cut, at)) + (turn * Math.PI) / 180;
    return { ...KICKERS[size], x: course.middle(cut, at) + side, y: at, dx: Math.sin(way), dy: Math.cos(way), tilt };
  });
}

export function createGround(plan: RunPlan, cols: number, rows: number, heights: Float32Array): Ground {
  const course = courseOf(plan);
  return { course, cols, rows, heights, kickers: placeKickers(course) };
}

/** How much of its height a kicker has so far to the right of its middle. */
const share = ({ tilt, half }: PlacedKicker, across: number): number => 1 + tilt * clamp(across / half, -1.3, 1.3);

/** How high a kicker stands over the snow at a place, 0 outside of it. The slopes go into `out` when it is given, those of its soft edges only with `edges`. */
export function kickerAt(kicker: PlacedKicker, x: number, y: number, out?: Spot, edges = false): number {
  const rx = x - kicker.x;
  const ry = y - kicker.y;
  const along = rx * kicker.dx + ry * kicker.dy + kicker.long;
  if (along <= 0 || along > kicker.long) return 0;
  const across = rx * kicker.dy - ry * kicker.dx;
  const inside = (kicker.half + kicker.soft - Math.abs(across)) / kicker.soft;
  if (inside <= 0) return 0;
  const root = Math.sqrt(kicker.radius * kicker.radius - along * along);
  const part = share(kicker, across);
  const rise = (kicker.radius - root) * part;
  const edge = inside >= 1 ? 1 : inside * inside * (3 - 2 * inside);
  if (out) {
    const up = (along / root) * edge * part;
    const aside = inside >= 1 || !edges ? 0 : ((rise * 6 * inside * (1 - inside)) / kicker.soft) * (across > 0 ? -1 : 1);
    out.gx += up * kicker.dx + aside * kicker.dy;
    out.gy += up * kicker.dy - aside * kicker.dx;
  }
  return rise * edge;
}

/** The wall at the side of a ramp, for one who is so far in it. */
export interface Wall {
  kicker: PlacedKicker;
  /** The side of the ramp: -1 left, 1 right. */
  hand: -1 | 1;
  /** How high the ramp is here, and how far it is to the foot of the wall, in metres. */
  high: number;
  over: number;
}

/** Shoulders that are longer than this are no wall. */
const STEEP = 1.5;

export function wallAt(kickers: readonly PlacedKicker[], x: number, y: number): Wall | null {
  for (const kicker of kickers) {
    if (kicker.soft > STEEP) continue;
    const [rx, ry] = [x - kicker.x, y - kicker.y];
    const along = rx * kicker.dx + ry * kicker.dy + kicker.long;
    const across = rx * kicker.dy - ry * kicker.dx;
    const over = kicker.half + kicker.soft - Math.abs(across);
    if (along > 0 && along <= kicker.long && over > 0) return { kicker, hand: across < 0 ? -1 : 1, high: kicker.radius - Math.sqrt(kicker.radius * kicker.radius - along * along), over };
  }
  return null;
}

/** Behind the lip of a jump, and beside it, the way of the camera goes down to the snow over so many metres. */
const HOOD_BEHIND = 11;
const HOOD_BESIDE = 4;

/** How high the jumps lift the one who films: up with their snow, on over the lip, and softly down behind it. */
export function hoodAt(kickers: readonly PlacedKicker[], x: number, y: number): number {
  let most = 0;
  for (const kicker of kickers) {
    const { x: lipX, y: lipY, dx, dy, long, radius, half } = kicker;
    const [rx, ry] = [x - lipX, y - lipY];
    const past = rx * dx + ry * dy;
    if (past < -long || past > HOOD_BEHIND) continue;
    const beside = (half + HOOD_BESIDE - Math.abs(rx * dy - ry * dx)) / HOOD_BESIDE;
    if (beside <= 0) continue;
    const part = (beside >= 1 ? 1 : beside * beside * (3 - 2 * beside)) * share(kicker, rx * dy - ry * dx);
    const along = Math.min(past, 0) + long;
    const root = Math.sqrt(radius * radius - along * along);
    let high = radius - root;
    if (past > 0) {
      const t = past / HOOD_BEHIND;
      // It leaves the lip as steeply as one rides over it.
      high = high * (2 * t * t * t - 3 * t * t + 1) + (along / root) * HOOD_BEHIND * (t * t * t - 2 * t * t + t);
    }
    most = Math.max(most, high * part);
  }
  return most;
}

/** The snow at a place. The skis do not lean on the edge of a jump: its slope is left out. Between the points of the grid it is a cubic spline: smooth in height, in slope and in bend, so nothing jolts. */
export function groundAt(ground: Ground, x: number, y: number, out: Spot, kickers = true): Spot {
  const { cols, rows, heights } = ground;
  let u = (x + HALF) / GRID;
  let v = (y + BEFORE) / GRID;
  u = u < 1 ? 1 : u > cols - 2.001 ? cols - 2.001 : u;
  v = v < 1 ? 1 : v > rows - 2.001 ? rows - 2.001 : v;
  const i = u | 0;
  const j = v | 0;
  const a = u - i;
  const b = v - j;
  const a2 = a * a;
  const na = 1 - a;
  const x0 = (na * na * na) / 6;
  const x3 = (a2 * a) / 6;
  const x1 = (3 * a2 * a - 6 * a2 + 4) / 6;
  const x2 = 1 - x0 - x1 - x3;
  const dx0 = -0.5 * na * na;
  const dx3 = 0.5 * a2;
  const dx1 = 1.5 * a2 - 2 * a;
  const dx2 = -dx0 - dx1 - dx3;
  const b2 = b * b;
  const nb = 1 - b;
  const y0 = (nb * nb * nb) / 6;
  const y3 = (b2 * b) / 6;
  const y1 = (3 * b2 * b - 6 * b2 + 4) / 6;
  const y2 = 1 - y0 - y1 - y3;
  const dy0 = -0.5 * nb * nb;
  const dy3 = 0.5 * b2;
  const dy1 = 1.5 * b2 - 2 * b;
  const dy2 = -dy0 - dy1 - dy3;
  const at = (j - 1) * cols + i - 1;
  const h = heights;
  const p = at + cols;
  const q = p + cols;
  const r = q + cols;
  const a0 = h[at]! * x0 + h[at + 1]! * x1 + h[at + 2]! * x2 + h[at + 3]! * x3;
  const a1 = h[p]! * x0 + h[p + 1]! * x1 + h[p + 2]! * x2 + h[p + 3]! * x3;
  const c0 = h[q]! * x0 + h[q + 1]! * x1 + h[q + 2]! * x2 + h[q + 3]! * x3;
  const c1 = h[r]! * x0 + h[r + 1]! * x1 + h[r + 2]! * x2 + h[r + 3]! * x3;
  out.z = a0 * y0 + a1 * y1 + c0 * y2 + c1 * y3;
  out.gy = (a0 * dy0 + a1 * dy1 + c0 * dy2 + c1 * dy3) / GRID;
  out.gx =
    ((h[at]! * dx0 + h[at + 1]! * dx1 + h[at + 2]! * dx2 + h[at + 3]! * dx3) * y0 +
      (h[p]! * dx0 + h[p + 1]! * dx1 + h[p + 2]! * dx2 + h[p + 3]! * dx3) * y1 +
      (h[q]! * dx0 + h[q + 1]! * dx1 + h[q + 2]! * dx2 + h[q + 3]! * dx3) * y2 +
      (h[r]! * dx0 + h[r + 1]! * dx1 + h[r + 2]! * dx2 + h[r + 3]! * dx3) * y3) /
    GRID;
  if (kickers) {
    for (const kicker of ground.kickers) {
      if (y < kicker.y - kicker.long - 6 || y > kicker.y + 6) continue;
      out.z += kickerAt(kicker, x, y, out);
    }
  }
  return out;
}

/**
 * The snow without the jumps along a whole line across the valley: the same sheet as `groundAt`, for those who need many
 * places with the same `y`. The part of the sums that these have in common is done once.
 */
export function lineAt(ground: Ground, y: number): (x: number, out: Spot) => Spot {
  const { cols, rows, heights: h } = ground;
  let v = (y + BEFORE) / GRID;
  v = v < 1 ? 1 : v > rows - 2.001 ? rows - 2.001 : v;
  const j = v | 0;
  const b = v - j;
  const b2 = b * b;
  const nb = 1 - b;
  const y0 = (nb * nb * nb) / 6;
  const y3 = (b2 * b) / 6;
  const y1 = (3 * b2 * b - 6 * b2 + 4) / 6;
  const y2 = 1 - y0 - y1 - y3;
  const dy0 = -0.5 * nb * nb;
  const dy3 = 0.5 * b2;
  const dy1 = 1.5 * b2 - 2 * b;
  const dy2 = -dy0 - dy1 - dy3;
  const high = new Float64Array(cols);
  const fall = new Float64Array(cols);
  for (let i = 0, at = (j - 1) * cols; i < cols; i += 1, at += 1) {
    const h0 = h[at]!;
    const h1 = h[at + cols]!;
    const h2 = h[at + 2 * cols]!;
    const h3 = h[at + 3 * cols]!;
    high[i] = h0 * y0 + h1 * y1 + h2 * y2 + h3 * y3;
    fall[i] = (h0 * dy0 + h1 * dy1 + h2 * dy2 + h3 * dy3) / GRID;
  }
  return (x, out) => {
    let u = (x + HALF) / GRID;
    u = u < 1 ? 1 : u > cols - 2.001 ? cols - 2.001 : u;
    const i = u | 0;
    const a = u - i;
    const a2 = a * a;
    const na = 1 - a;
    const x0 = (na * na * na) / 6;
    const x3 = (a2 * a) / 6;
    const x1 = (3 * a2 * a - 6 * a2 + 4) / 6;
    const x2 = 1 - x0 - x1 - x3;
    const dx0 = -0.5 * na * na;
    const dx3 = 0.5 * a2;
    const dx1 = 1.5 * a2 - 2 * a;
    const dx2 = -dx0 - dx1 - dx3;
    const h0 = high[i - 1]!;
    const h1 = high[i]!;
    const h2 = high[i + 1]!;
    const h3 = high[i + 2]!;
    out.z = h0 * x0 + h1 * x1 + h2 * x2 + h3 * x3;
    out.gx = (h0 * dx0 + h1 * dx1 + h2 * dx2 + h3 * dx3) / GRID;
    out.gy = fall[i - 1]! * x0 + fall[i]! * x1 + fall[i + 1]! * x2 + fall[i + 2]! * x3;
    return out;
  };
}

const spare: Spot = { z: 0, gx: 0, gy: 0 };

export const heightAt = (ground: Ground, x: number, y: number): number => groundAt(ground, x, y, spare).z;
