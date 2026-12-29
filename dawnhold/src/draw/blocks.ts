/**
 * A kit for buildings: solids with flat sides, and the step that lights them
 * and lays them flat for the screen. Nothing in here knows about Skia.
 *
 * A building stands with the north-west corner of its ground on (0, 0, 0). x
 * goes east, y south and z up, and one tile is 1 unit. The viewer is in the
 * south-east (see camera.ts), so the south side, the east side and the top of
 * a solid can be seen: the south side is on the left and in the sun, the east
 * side is on the right and in the shade.
 */
import { flatX, flatY } from './camera';
import { LIGHT, RISE, VIEW, grown, hull, shadowOf, type Material, type Rgb, type Vec } from './mesh';

export interface Face {
  points: Vec[];
  normal: Vec;
  material: Material;
  /** Lighter or darker than the light alone makes it; 1 changes nothing. */
  tone: number;
  /** It shines by itself, such as a fire or a lit window: the light does not change it. */
  glow: boolean;
  /** Less than 1 lets what is behind it show through. */
  alpha: number;
}

/** A line on a side, such as a row of roof tiles or a beam. */
export interface Line {
  points: Vec[];
  normal: Vec;
  material: Material;
  tone: number;
  /** In tiles. */
  width: number;
}

/** A side of a block that details can be put on: `u` goes along it to the right as the viewer sees it, `v` up. */
interface Side {
  origin: Vec;
  u: Vec;
  v: Vec;
  normal: Vec;
}

/**
 * A solid without dents. Its faces do not hide each other, so only the order
 * of whole blocks matters. Details lie on its faces and are drawn after them.
 */
export interface Block {
  /** The box around it. */
  min: Vec;
  max: Vec;
  faces: Face[];
  lines: Line[];
  south: Side | null;
  east: Side | null;
  /** It lies flat on the ground, or is part of something else: no edge line and no shadow of its own. */
  flat: boolean;
}

const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (from: Vec, by: Vec, scale: number): Vec => [from[0] + by[0] * scale, from[1] + by[1] * scale, from[2] + by[2] * scale];
const unit = (a: Vec): Vec => {
  const length = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / length, a[1] / length, a[2] / length];
};
/** The way a face with these corners looks: the side from which they go around with the clock, on this map where y goes south. */
function normalOf(points: readonly Vec[]): Vec {
  const [a, b, c] = points as [Vec, Vec, Vec];
  const p: Vec = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const q: Vec = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return unit([p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]);
}

const face = (material: Material, points: Vec[], normal: Vec = normalOf(points), tone: number = 1): Face => ({ points, normal, material, tone, glow: false, alpha: 1 });

function blockOf(faces: Face[], south: Side | null = null, east: Side | null = null): Block {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const { points } of faces) {
    for (const point of points) {
      for (let axis = 0; axis < 3; axis += 1) {
        min[axis] = Math.min(min[axis]!, point[axis]!);
        max[axis] = Math.max(max[axis]!, point[axis]!);
      }
    }
  }
  return { min, max, faces, lines: [], south, east, flat: false };
}

// ---------------------------------------------------------------------------
// Solids

/** A box from one corner to the opposite one. */
export function box(material: Material, from: Vec, to: Vec, top: Material = material): Block {
  const [x0, y0, z0] = from;
  const [x1, y1, z1] = to;
  return blockOf(
    [
      face(material, [[x0, y0, z0], [x0, y0, z1], [x1, y0, z1], [x1, y0, z0]], [0, -1, 0]),
      face(material, [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], [-1, 0, 0]),
      face(material, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]),
      face(material, [[x1, y1, z0], [x1, y0, z0], [x1, y0, z1], [x1, y1, z1]], [1, 0, 0]),
      face(top, [[x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [x1, y0, z1]], [0, 0, 1]),
    ],
    { origin: [x0, y1, z0], u: [1, 0, 0], v: [0, 0, 1], normal: [0, 1, 0] },
    { origin: [x1, y1, z0], u: [0, -1, 0], v: [0, 0, 1], normal: [1, 0, 0] },
  );
}

/**
 * A roof with two slopes over the walls from (x0, y0) to (x1, y1), whose tops
 * are at `z`. The ridge runs along `ridge` and is `rise` higher. The slopes
 * reach `over` beyond the walls, and hang lower there. The two ends are walls
 * of `end`, and details can be put on the one that can be seen.
 */
export function gable(material: Material, x0: number, y0: number, x1: number, y1: number, z: number, rise: number, ridge: 'x' | 'y', end: Material, over: number = 0.1): Block {
  // Worked out for a ridge along x; the other one is the same with x and y changed over.
  const turn = (point: Vec): Vec => (ridge === 'x' ? point : [point[1], point[0], point[2]]);
  const [a0, b0, a1, b1] = ridge === 'x' ? [x0, y0, x1, y1] : [y0, x0, y1, x1];
  const middle = (b0 + b1) / 2;
  const half = (b1 - b0) / 2;
  const drop = (rise * over) / half;
  const top = z + rise;
  const low = z - drop;
  const slope = (side: number): Face => {
    const eave = middle + side * (half + over);
    const points: Vec[] = [turn([a0 - over, eave, low]), turn([a1 + over, eave, low]), turn([a1 + over, middle, top]), turn([a0 - over, middle, top])];
    return face(material, points, unit(turn([0, side * rise, half])));
  };
  const wall = (a: number, side: number): Face => face(end, [turn([a, b0, z]), turn([a, b1, z]), turn([a, middle, top])], turn([side, 0, 0]));
  const block = blockOf([slope(-1), slope(1), wall(a0, -1), wall(a1, 1)]);
  if (ridge === 'x') block.east = { origin: [x1, y1, z], u: [0, -1, 0], v: [0, 0, 1], normal: [1, 0, 0] };
  else block.south = { origin: [x0, y1, z], u: [1, 0, 0], v: [0, 0, 1], normal: [0, 1, 0] };
  return block;
}

/**
 * A roof with four slopes over the walls from (x0, y0) to (x1, y1). With a
 * `ridge` it has a ridge of that length along its longer side; without one it
 * comes to a point.
 */
export function hip(material: Material, x0: number, y0: number, x1: number, y1: number, z: number, rise: number, over: number = 0.1, ridge: number = 0): Block {
  const wide = x1 - x0 >= y1 - y0;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const rx = wide ? ridge / 2 : 0;
  const ry = wide ? 0 : ridge / 2;
  const drop = (rise * over) / (Math.min(x1 - x0, y1 - y0) / 2);
  const low = z - drop;
  const top = z + rise;
  const nw: Vec = [x0 - over, y0 - over, low];
  const ne: Vec = [x1 + over, y0 - over, low];
  const se: Vec = [x1 + over, y1 + over, low];
  const sw: Vec = [x0 - over, y1 + over, low];
  const west: Vec = [cx - rx, cy - ry, top];
  const east: Vec = [cx + rx, cy + ry, top];
  // The two corners at the eave come first; the order makes `normalOf` look outward.
  const faces = wide
    ? [face(material, [nw, ne, east, west]), face(material, [sw, nw, west]), face(material, [se, sw, west, east]), face(material, [ne, se, east])]
    : [face(material, [nw, ne, west]), face(material, [sw, nw, west, east]), face(material, [se, sw, east]), face(material, [ne, se, east, west])];
  return blockOf(faces);
}

/**
 * A round tower, or a part of a cone: `r0` is its radius at the height `z0`,
 * `r1` the one at `z1`. With `r1` of 0 it is a pointed roof.
 */
export function round(material: Material, cx: number, cy: number, z0: number, z1: number, r0: number, r1: number = r0, sides: number = 8, top: Material = material): Block {
  const faces: Face[] = [];
  const at = (i: number, r: number, z: number): Vec => {
    const angle = ((i + 0.5) / sides) * 2 * Math.PI;
    return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r, z];
  };
  for (let i = 0; i < sides; i += 1) {
    const points = r1 === 0 ? [at(i, r0, z0), at(i + 1, r0, z0), [cx, cy, z1] as Vec] : [at(i, r0, z0), at(i + 1, r0, z0), at(i + 1, r1, z1), at(i, r1, z1)];
    faces.push(face(material, points));
  }
  if (r1 > 0) faces.push(face(top, Array.from({ length: sides }, (_, i) => at(i, r1, z1)), [0, 0, 1]));
  return blockOf(faces);
}

/** A flat shape that is seen from both of its sides, such as a flag or an awning. */
export function panel(material: Material, points: Vec[], tone: number = 1): Block {
  let normal = normalOf(points);
  if (dot(normal, VIEW) < 0) normal = [-normal[0], -normal[1], -normal[2]];
  return blockOf([face(material, points, normal, tone)]);
}

/** Something that lies flat on the ground and has no height to speak of. */
export function ground(material: Material, x0: number, y0: number, x1: number, y1: number, z: number = 0.01): Block {
  return { ...blockOf([face(material, [[x0, y0, z], [x0, y1, z], [x1, y1, z], [x1, y0, z]], [0, 0, 1])]), flat: true };
}

/** A line through the air, such as a rope or the shaft of a spear. */
export function wire(material: Material, width: number, points: Vec[], tone: number = 1): Block {
  const block = blockOf([face(material, points, VIEW)]);
  block.faces.length = 0;
  block.lines.push({ points, normal: VIEW, material, tone, width });
  return { ...block, flat: true };
}

// ---------------------------------------------------------------------------
// Details

export interface Look {
  tone?: number;
  glow?: boolean;
  alpha?: number;
}

function sideOf(block: Block, side: 'south' | 'east'): Side {
  const found = block[side];
  if (!found) throw new Error(`This block has no ${side} side for details.`);
  return found;
}

const onSide = (side: Side, u: number, v: number): Vec => along(along(side.origin, side.u, u), side.v, v);

/** A shape on the south or the east side of a block, through the points (u, v, u, v, ...) on that side. */
export function shape(block: Block, side: 'south' | 'east', material: Material, points: readonly number[], look: Look = {}): void {
  const on = sideOf(block, side);
  const corners: Vec[] = [];
  for (let i = 0; i < points.length; i += 2) corners.push(onSide(on, points[i]!, points[i + 1]!));
  block.faces.push({ points: corners, normal: on.normal, material, tone: look.tone ?? 1, glow: look.glow ?? false, alpha: look.alpha ?? 1 });
}

/** A rectangle on a side of a block, from (u0, v0) to (u1, v1). */
export function patch(block: Block, side: 'south' | 'east', material: Material, u0: number, v0: number, u1: number, v1: number, look: Look = {}): void {
  shape(block, side, material, [u0, v0, u1, v0, u1, v1, u0, v1], look);
}

/** A line on a side of a block, through the points (u, v, u, v, ...). */
export function trace(block: Block, side: 'south' | 'east', material: Material, width: number, points: readonly number[], tone: number = 1): void {
  const on = sideOf(block, side);
  const corners: Vec[] = [];
  for (let i = 0; i < points.length; i += 2) corners.push(onSide(on, points[i]!, points[i + 1]!));
  block.lines.push({ points: corners, normal: on.normal, material, tone, width });
}

/** A line around a round block at the height `z`, such as the hoop of a barrel. */
export function hoop(block: Block, z: number, material: Material, width: number = 0.02, tone: number = 1): void {
  for (const { points, normal } of [...block.faces]) {
    if (points.length !== 4 || Math.abs(normal[2]) > 0.9) continue;
    const [a, b, c, d] = points as [Vec, Vec, Vec, Vec];
    const t = (z - a[2]) / (d[2] - a[2]);
    const mix = (from: Vec, to: Vec): Vec => along(from, [to[0] - from[0], to[1] - from[1], to[2] - from[2]], t);
    block.lines.push({ points: [mix(a, d), mix(b, c)], normal, material, tone, width });
  }
}

/**
 * Lines across every sloping face of a block: rows of tiles on a roof (`rows`
 * of them, level) or the strands of a thatched one (`strands`, from the eave
 * up). The lines are a darker shade of the face.
 */
export function courses(block: Block, rows: number, strands: number = 0, tone: number = 0.78, width: number = 0.02): void {
  for (const { points, normal, material } of [...block.faces]) {
    if (normal[2] < 0.05 || normal[2] > 0.995) continue;
    // The two corners at the eave come first, then the one or two at the top.
    const [a, b, c, d = c] = points as [Vec, Vec, Vec, Vec?];
    const mix = (from: Vec, to: Vec, t: number): Vec => along(from, [to[0] - from[0], to[1] - from[1], to[2] - from[2]], t);
    for (let row = 1; row <= rows; row += 1) {
      const t = row / (rows + 1);
      block.lines.push({ points: [mix(a, d!, t), mix(b, c, t)], normal, material, tone, width });
    }
    for (let strand = 1; strand <= strands; strand += 1) {
      const t = strand / (strands + 1);
      const low = mix(a, b, t);
      const high = mix(d!, c, t);
      // Strands of different lengths, always the same ones.
      const reach = 0.35 + 0.5 * (((strand * 7919) % 13) / 13);
      block.lines.push({ points: [low, mix(low, high, reach)], normal, material, tone, width });
    }
  }
}

// ---------------------------------------------------------------------------
// Laying a building flat

export type Rgba = readonly [number, number, number, number];

/** A building as the screen shows it, in the measure of camera.ts, around the north-west corner of its ground. */
export interface Drawing {
  /** In the order to draw them: filled shapes as x and y of their corners, and lines. */
  shapes: Array<{ points: number[]; color: Rgba; width: number }>;
  /** A shape a little larger than each block. Together, under the building, they are its edge line. */
  outline: number[][];
  /** The shadow on the ground. */
  shadow: number[][];
  /** How far up the screen the building reaches from the corner it is placed by. */
  top: number;
}

const EDGE = 0.022;

/** The color of a face in the light. Shaded sides turn a little blue. */
function lit(color: Rgb, normal: Vec, tone: number): Rgb {
  const light = (0.56 + 0.56 * Math.max(0, dot(normal, LIGHT))) * tone;
  const shade = Math.max(0, 0.9 - light);
  return [Math.min(1, color[0] * light * (1 - 0.12 * shade)), Math.min(1, color[1] * light * (1 - 0.03 * shade)), Math.min(1, color[2] * light * (1 + 0.16 * shade))];
}

/** True when nothing of `a` can be in front of anything of `b`. */
const behind = (a: Block, b: Block): boolean => a.max[0] <= b.min[0] + 1e-6 || a.max[1] <= b.min[1] + 1e-6 || a.max[2] <= b.min[2] + 1e-6;

/**
 * The order in which to draw blocks, as places in the list. A block comes
 * after the ones it can hide. Where two blocks reach into each other, the one
 * that is later in the list is drawn later.
 */
export function drawingOrder(blocks: readonly Block[]): number[] {
  const count = blocks.length;
  const after: number[][] = blocks.map(() => []);
  const waitsFor = new Array<number>(count).fill(0);
  for (let i = 0; i < count; i += 1) {
    for (let j = i + 1; j < count; j += 1) {
      const first = behind(blocks[i]!, blocks[j]!);
      const second = behind(blocks[j]!, blocks[i]!);
      // Behind each other both ways: the two are side by side on screen.
      if (first && second) continue;
      const [early, late] = second ? [j, i] : [i, j];
      after[early]!.push(late);
      waitsFor[late]! += 1;
    }
  }
  const order: number[] = [];
  const done = new Array<boolean>(count).fill(false);
  while (order.length < count) {
    // The first one that waits for nothing. If all of them wait, the first one that is left.
    let next = -1;
    for (let i = 0; i < count && next === -1; i += 1) if (!done[i] && waitsFor[i] === 0) next = i;
    if (next === -1) next = done.indexOf(false);
    done[next] = true;
    order.push(next);
    for (const late of after[next]!) waitsFor[late]! -= 1;
  }
  return order;
}

/** Lights a building and lays it flat. */
export function layOut(blocks: readonly Block[], colorOf: (material: Material) => Rgb): Drawing {
  const drawing: Drawing = { shapes: [], outline: [], shadow: [], top: 0 };
  const flatOf = (point: Vec): [number, number] => [flatX(point[0], point[1]), flatY(point[0], point[1]) - point[2] * RISE];

  for (const at of drawingOrder(blocks)) {
    const block = blocks[at]!;
    const outline: Array<[number, number]> = [];
    const shadow: Array<[number, number]> = [];
    for (const { points, normal, material, tone, glow, alpha } of block.faces) {
      for (const point of points) {
        const [x, y] = flatOf(point);
        drawing.top = Math.max(drawing.top, -y);
        if (block.flat) continue;
        outline.push([x, y]);
        const [sx, sy] = shadowOf(point[0], point[1], point[2]);
        shadow.push([flatX(sx, sy), flatY(sx, sy)]);
      }
      // Leave out what looks away from the viewer.
      if (dot(normal, VIEW) <= 0) continue;
      const color = colorOf(material);
      const [red, green, blue] = glow ? [color[0] * tone, color[1] * tone, color[2] * tone] : lit(color, normal, tone);
      drawing.shapes.push({ points: points.flatMap(flatOf), color: [red, green, blue, alpha], width: 0 });
    }
    for (const { points, normal, material, tone, width } of block.lines) {
      if (dot(normal, VIEW) <= 0) continue;
      drawing.shapes.push({ points: points.flatMap(flatOf), color: [...lit(colorOf(material), normal, tone), 1], width });
    }
    if (!block.flat && outline.length > 2) {
      drawing.outline.push(grown(hull(outline), EDGE));
      drawing.shadow.push(hull(shadow));
    }
  }
  return drawing;
}
