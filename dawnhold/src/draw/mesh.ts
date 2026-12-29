/**
 * A small 3D kit: solids, and the step that lights them and lays them flat for
 * the screen. Nothing in here knows about Skia.
 *
 * A figure stands on (0, 0, 0) and looks along +x. y points to its right hand,
 * z points up, and one tile is 1 unit. On the map x goes east and y south. The
 * map is seen from the south-east and from above: a point on the ground is
 * where camera.ts puts it, and height moves it straight up the screen (see RISE).
 */
import type { CLAN, COLORS } from './brushes';
import { VIEW_ANGLE, flatX, flatY } from './camera';

export type Vec = readonly [number, number, number];
export type Rgb = readonly [number, number, number];

/** What a solid is made of: one of the clan's three colors, or a color they all share. */
export type Material = keyof (typeof CLAN)[number] | keyof typeof COLORS;

export interface Solid {
  material: Material;
  corners: Vec[];
  /** The way each corner looks. Faces that share corners look like one round surface. */
  normals: Vec[];
  /** The corners of each face, in order, as places in the lists above. */
  faces: number[][];
  /** Too small to need an edge line and a shadow of its own. */
  small: boolean;
  /** Drawn as if it were this much nearer to the viewer, to stay on top of what it encloses. */
  nearer: number;
}

/** How far up the screen one unit of height goes, in the measure in which a tile is 2 wide. */
export const RISE = Math.SQRT2 * Math.cos(VIEW_ANGLE);

const add = (a: Vec, b: Vec, scale: number = 1): Vec => [a[0] + b[0] * scale, a[1] + b[1] * scale, a[2] + b[2] * scale];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => {
  const length = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / length, a[1] / length, a[2] / length];
};

/** Two directions at right angles to `along` and to each other. The first one is level. */
function sideways(along: Vec): [Vec, Vec] {
  const side = Math.abs(along[2]) > 0.99 ? ([0, 1, 0] as const) : unit(cross([0, 0, 1], along));
  return [side, cross(along, side)];
}

// ---------------------------------------------------------------------------
// Solids

/** A round bar from one point to another. With two radii it is a cone, or a part of one. */
export function tube(material: Material, from: Vec, to: Vec, r0: number, r1: number = r0, sides: number = 6): Solid {
  const span = add(to, from, -1);
  const along = unit(span);
  const [u, v] = sideways(along);
  const slope = (r0 - r1) / Math.hypot(span[0], span[1], span[2]);
  const corners: Vec[] = [];
  const normals: Vec[] = [];
  const faces: number[][] = [];
  for (let i = 0; i < sides; i += 1) {
    const angle = ((i + 0.5) / sides) * 2 * Math.PI;
    const away = add(add([0, 0, 0], u, Math.cos(angle)), v, Math.sin(angle));
    const out = unit(add(away, along, slope));
    corners.push(add(from, away, r0), add(to, away, r1));
    normals.push(out, out);
    const next = ((i + 1) % sides) * 2;
    faces.push([i * 2, next, next + 1, i * 2 + 1]);
  }
  for (const [end, radius] of [[0, r0], [1, r1]] as const) {
    if (radius === 0) continue;
    const first = corners.length;
    const cap: number[] = [];
    for (let i = 0; i < sides; i += 1) {
      cap.push(first + i);
      corners.push(corners[i * 2 + end]!);
      normals.push(add([0, 0, 0], along, end === 1 ? 1 : -1));
    }
    faces.push(cap);
  }
  return { material, corners, normals, faces, small: false, nearer: 0 };
}

/** A square bar from one point to another: `width` is its level side, `height` the other one. */
export function bar(material: Material, from: Vec, to: Vec, width: number, height: number): Solid {
  const along = unit(add(to, from, -1));
  const [u, v] = sideways(along);
  const corner = (end: Vec, a: number, b: number) => add(add(end, u, (a * width) / 2), v, (b * height) / 2);
  const corners: Vec[] = [];
  const normals: Vec[] = [];
  const faces: number[][] = [];
  const face = (axis: Vec, sign: number, ...around: Vec[]) => {
    faces.push(around.map((_, i) => corners.length + i));
    corners.push(...around);
    const normal = add([0, 0, 0], axis, sign);
    normals.push(normal, normal, normal, normal);
  };
  for (const sign of [1, -1]) {
    const end = sign === 1 ? to : from;
    face(along, sign, corner(end, -1, -1), corner(end, 1, -1), corner(end, 1, 1), corner(end, -1, 1));
    face(u, sign, corner(from, sign, -1), corner(to, sign, -1), corner(to, sign, 1), corner(from, sign, 1));
    face(v, sign, corner(from, -1, sign), corner(to, -1, sign), corner(to, 1, sign), corner(from, 1, sign));
  }
  return { material, corners, normals, faces, small: false, nearer: 0 };
}

/**
 * The part of a ball that is within `reach` radians of the direction `axis`,
 * such as a helmet or a hood. It is hollow and only has an outside, and it covers
 * the head inside it.
 */
export function dome(material: Material, center: Vec, axis: Vec, radius: number | Vec, reach: number, sides: number = 8, rows: number = 4): Solid {
  const [rx, ry, rz] = typeof radius === 'number' ? [radius, radius, radius] : radius;
  const top = unit(axis);
  const [u, v] = sideways(top);
  const whole = reach >= Math.PI;
  const corners: Vec[] = [];
  const normals: Vec[] = [];
  const faces: number[][] = [];
  const put = (n: Vec) => {
    corners.push([center[0] + n[0] * rx, center[1] + n[1] * ry, center[2] + n[2] * rz]);
    normals.push(unit([n[0] / rx, n[1] / ry, n[2] / rz]));
  };
  // Rings of corners from the top down, after the top itself. The far end of a whole ball is one corner too.
  put(top);
  const rings = whole ? rows - 1 : rows;
  for (let ring = 1; ring <= rings; ring += 1) {
    const down = (ring / rows) * reach;
    const level = add([0, 0, 0], top, Math.cos(down));
    const first = corners.length;
    for (let side = 0; side < sides; side += 1) {
      const angle = (side / sides) * 2 * Math.PI;
      put(add(add(level, u, Math.sin(down) * Math.cos(angle)), v, Math.sin(down) * Math.sin(angle)));
      const next = (side + 1) % sides;
      faces.push(ring === 1 ? [0, first + side, first + next] : [first - sides + side, first + side, first + next, first - sides + next]);
    }
  }
  if (whole) {
    const last = corners.length;
    put(add([0, 0, 0], top, -1));
    for (let side = 0; side < sides; side += 1) faces.push([last - sides + side, last, last - sides + ((side + 1) % sides)]);
  }
  return { material, corners, normals, faces, small: false, nearer: whole ? 0 : 0.1 };
}

/** A ball, or an egg when the three radii differ. */
export function ball(material: Material, center: Vec, rx: number, ry: number = rx, rz: number = rx, sides: number = 8, rows: number = 5): Solid {
  return dome(material, center, [0, 0, 1], [rx, ry, rz], Math.PI, sides, rows);
}

/** Marks a detail, such as an eye, that gets no edge line and no shadow. */
export function small(solid: Solid): Solid {
  return { ...solid, small: true };
}

// ---------------------------------------------------------------------------
// Laying a figure flat

/** A figure as the screen shows it, in tiles around the point it stands on. */
export interface Flat {
  /** x and y of every corner. */
  points: number[];
  /** Red, green and blue of every corner, 0 to 1. */
  colors: number[];
  /** Three corners per triangle. What is nearer to the viewer comes later. */
  indices: number[];
  /** A shape a little larger than each solid, as x and y of its corners. Together, under the figure, they are its edge line. */
  outline: number[][];
  /** The same for the shadow on the ground. */
  shadow: number[][];
}

/** Where the light comes from: high, from the left of the screen. South sides are in the sun, east sides in the shade. */
export const LIGHT = unit([-0.2, 0.5, 0.84]);
/** Where the viewer is. Points in a line along this direction meet in one spot on screen. */
export const VIEW = unit([1, 1, Math.SQRT2 * Math.tan(VIEW_ANGLE)]);

/** Where the shadow of a point falls on the ground. */
export const shadowOf = (x: number, y: number, z: number): [number, number] => [x - (LIGHT[0] / LIGHT[2]) * z, y - (LIGHT[1] / LIGHT[2]) * z];

/** The smallest outline without dents around some points, always turning the same way. */
export function hull(points: Array<readonly [number, number]>): number[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: typeof sorted) => {
    const line: typeof sorted = [];
    for (const p of list) {
      while (line.length > 1) {
        const a = line[line.length - 2]!;
        const b = line[line.length - 1]!;
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        line.pop();
      }
      line.push(p);
    }
    line.pop();
    return line;
  };
  return [...half(sorted), ...half(sorted.reverse())].flat();
}

/** How wide the edge line around a figure is. */
const EDGE = 0.028;

/** Moves the sides of a shape from `hull` outward by `edge`. */
export function grown(points: number[], edge: number = EDGE): number[] {
  const count = points.length;
  const larger: number[] = [];
  for (let i = 0; i < count; i += 2) {
    const x = points[i]!;
    const y = points[i + 1]!;
    // The sides before and after this corner, turned to look outward.
    const ax = y - points[(i + count - 1) % count]!;
    const ay = points[(i + count - 2) % count]! - x;
    const bx = points[(i + 3) % count]! - y;
    const by = x - points[(i + 2) % count]!;
    const a = Math.hypot(ax, ay);
    const b = Math.hypot(bx, by);
    const mx = ax / a + bx / b;
    const my = ay / a + by / b;
    // At a sharp corner the two sides would meet far away: stop at twice the width.
    const size = Math.max(0.01, Math.hypot(mx, my));
    const reach = (2 * edge) / size / Math.max(1, size);
    larger.push(x + mx * reach, y + my * reach);
  }
  return larger;
}

/** Turns a figure to `facing` (radians, as on the map), lights it and lays it flat. */
export function flatten(solids: readonly Solid[], facing: number, colorOf: (material: Material) => Rgb): Flat {
  const cos = Math.cos(facing);
  const sin = Math.sin(facing);
  const flat: Flat = { points: [], colors: [], indices: [], outline: [], shadow: [] };
  const seen: Array<{ depth: number; corners: number[] }> = [];

  for (const { material, corners, normals, faces, small: detail, nearer } of solids) {
    const [red, green, blue] = colorOf(material);
    const count = corners.length;
    const depths: number[] = [];
    const toViewer: number[] = [];
    const outline: Array<[number, number]> = [];
    const shadow: Array<[number, number]> = [];
    for (let i = 0; i < count; i += 1) {
      const [cx, cy, z] = corners[i]!;
      const x = cx * cos - cy * sin;
      const y = cx * sin + cy * cos;
      outline.push([flatX(x, y), flatY(x, y) - z * RISE]);
      if (!detail) {
        const [sx, sy] = shadowOf(x, y, z);
        shadow.push([flatX(sx, sy), flatY(sx, sy)]);
      }
      depths.push(x * VIEW[0] + y * VIEW[1] + z * VIEW[2] + nearer);
      const normal = normals[i]!;
      toViewer.push((normal[0] * cos - normal[1] * sin) * VIEW[0] + (normal[0] * sin + normal[1] * cos) * VIEW[1] + normal[2] * VIEW[2]);
    }

    /** Where each corner is in `flat`, once a face that can be seen needs it. */
    const placed: number[] = [];
    const place = (i: number): number => {
      const ready = placed[i];
      if (ready !== undefined) return ready;
      const [nx, ny, nz] = normals[i]!;
      const sun = (nx * cos - ny * sin) * LIGHT[0] + (nx * sin + ny * cos) * LIGHT[1] + nz * LIGHT[2];
      // Daylight from all around, the sun, and a little light from the viewer's side.
      const light = 0.4 + 0.55 * Math.max(0, sun) + 0.25 * Math.max(0, toViewer[i]!);
      const at = flat.points.length / 2;
      flat.points.push(outline[i]![0], outline[i]![1]);
      // Shaded sides turn a little blue.
      flat.colors.push(Math.min(1, red * light), Math.min(1, green * light), Math.min(1, blue * light + 0.05 * Math.max(0, 1 - light)));
      placed[i] = at;
      return at;
    };
    for (const face of faces) {
      let front = 0;
      let depth = 0;
      for (const i of face) {
        front += toViewer[i]!;
        depth += depths[i]!;
      }
      // Leave out what looks away from the viewer.
      if (front > 0) seen.push({ depth: depth / face.length, corners: face.map(place) });
    }
    if (!detail) {
      flat.outline.push(grown(hull(outline)));
      flat.shadow.push(hull(shadow));
    }
  }

  seen.sort((a, b) => a.depth - b.depth);
  for (const { corners } of seen) {
    for (let i = 2; i < corners.length; i += 1) flat.indices.push(corners[0]!, corners[i - 1]!, corners[i]!);
  }
  return flat;
}
