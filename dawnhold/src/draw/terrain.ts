/**
 * The land: grass, water, trees, berry bushes and ore.
 *
 * Drawing every tile every frame would be thousands of calls, so the map is
 * cut into squares of CHUNK tiles and each square is recorded as Skia
 * pictures. A frame draws the pictures that are on screen. When a resource
 * tile runs out, only its square is recorded again.
 *
 * A square has two pictures, the ground and what stands on it. Both are
 * recorded as the screen shows them, in the measure of camera.ts. A round spot
 * on the ground is an oval there, which Skia draws fast. Squares on the ground
 * are drawn on a canvas that `tilt` has turned, so that it takes map positions.
 *
 * A tree is a dozen shapes, and a forest is hundreds of trees. That is too
 * much to draw in every frame, so the trees, bushes and rocks are drawn once,
 * side by side, into one image, and a tree on the map is a piece of that image.
 * Only a view from close by, which shows few trees, draws their shapes.
 */
import {
  ClipOp,
  FilterMode,
  MipmapMode,
  Skia,
  createPicture,
  type SkCanvas,
  type SkImage,
  type SkPaint,
  type SkPath,
  type SkPicture,
  type SkRect,
} from '@shopify/react-native-skia';
import { BERRIES, ORE, TREE, WATER } from '../sim/map';
import { COLORS, fill } from './brushes';
import { DOWN, flatX, flatY } from './camera';
import { shadowOf } from './mesh';

export const CHUNK = 8;

/** The part of the flat picture of the map that is on screen. */
export interface View {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

type TerrainPaints = Record<
  'grassDark' | 'grassLight' | 'tuft' | 'flower' | 'flowerGold' | 'forestFloor' | 'sand' | 'water' | 'waterDeep' | 'waterLight' | 'bank' | 'foam' | 'shadow',
  SkPaint
>;

type PlantPaints = Record<
  'edge' | 'bark' | 'barkDark' | 'leafDark' | 'leaf' | 'leafLight' | 'firDark' | 'fir' | 'firLight' | 'bush' | 'berry' | 'rockDark' | 'rock' | 'rockLight' | 'glint',
  SkPaint
>;

export interface TerrainCache {
  size: number;
  chunks: number;
  ground: Array<SkPicture | null>;
  standing: Array<SkPicture | null>;
  /** How many tiles of each square the player had seen when its standing picture was recorded: the rest is left out of it. */
  seen: Int32Array;
  /** Whether the standing pictures hold shapes, for a view from close by, and not pieces of the image. */
  sharp: boolean;
  paints: TerrainPaints;
}

/** What stands on a tile, in a few shapes of each kind: trees, then berry bushes, then rocks. */
export interface Standing {
  pictures: SkPicture[];
  /** All of the pictures side by side in one image; null when Skia gave none. */
  sheet: SkImage | null;
  /** Where on the sheet each picture is. */
  cells: SkRect[];
  paint: SkPaint;
}

/** The first shape of each kind in `Standing.pictures`, and how many there are. */
const SHAPES: Record<number, readonly [number, number]> = { [TREE]: [0, 6], [BERRIES]: [6, 2], [ORE]: [8, 3] };
/** The part of the screen that a standing thing can cover around the spot it stands on, in tiles: no shape reaches its edge. */
const CELL = Skia.XYWHRect(-0.8, -2.05, 1.6, 2.4);
const SHEET_COLUMNS = 4;

/** Turns a canvas that takes the flat picture of the map into one that takes map positions. */
export function tilt(canvas: SkCanvas): void {
  canvas.scale(Math.SQRT2, Math.SQRT2 * DOWN);
  canvas.rotate(45, 0, 0);
}

/** A closed shape through the points (x0, y0, x1, y1, ...), moved by (dx, dy). */
export function polygon(points: readonly number[], dx: number = 0, dy: number = 0): SkPath {
  const builder = Skia.PathBuilder.Make();
  builder.moveTo(points[0]! + dx, points[1]! + dy);
  for (let i = 2; i < points.length; i += 2) builder.lineTo(points[i]! + dx, points[i + 1]! + dy);
  return builder.close().detach();
}

/** A number from 0 to 1 that is always the same for the same tile and `salt`. */
function noise(x: number, y: number, salt: number): number {
  let h = Math.imul(x * 374761393 + y * 668265263 + salt * 2147483647, 1274126177);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

// ---------------------------------------------------------------------------
// What stands on a tile. Each picture has the spot it stands on at (0, 0).

/** A leafy tree: a trunk and a crown of a few rounds, lit from the left. */
function leafTree(paints: PlantPaints, tall: number, wide: number, lean: number): SkPicture {
  return createPicture((canvas) => {
    const crown = -tall + wide * 0.9;
    const rounds: Array<[number, number, number]> = [
      [wide * 0.5, crown + wide * 0.42, wide * 0.52],
      [-wide * 0.52, crown + wide * 0.36, wide * 0.5],
      [lean, crown, wide * 0.92],
    ];
    for (const [x, y, r] of rounds) canvas.drawCircle(x, y, r + 0.03, paints.edge);
    canvas.drawPath(polygon([-0.075, 0.02, 0.075, 0.02, 0.055, crown + 0.2, -0.055, crown + 0.2]), paints.edge);
    canvas.drawPath(polygon([-0.055, 0, 0.055, 0, 0.04, crown + 0.2, -0.04, crown + 0.2]), paints.bark);
    canvas.drawPath(polygon([0.005, 0, 0.055, 0, 0.04, crown + 0.2, 0.005, crown + 0.2]), paints.barkDark);
    for (const [x, y, r] of rounds) canvas.drawCircle(x, y, r, paints.leafDark);
    canvas.drawCircle(-wide * 0.5 - 0.02, crown + wide * 0.3, wide * 0.4, paints.leaf);
    canvas.drawCircle(lean - wide * 0.1, crown - wide * 0.08, wide * 0.76, paints.leaf);
    canvas.drawCircle(lean - wide * 0.3, crown - wide * 0.32, wide * 0.4, paints.leafLight);
    canvas.drawCircle(wide * 0.42, crown + wide * 0.3, wide * 0.26, paints.leaf);
  }, CELL);
}

/** A fir: tiers of boughs that get smaller toward the top. */
function firTree(paints: PlantPaints, tall: number, wide: number): SkPicture {
  return createPicture((canvas) => {
    const tiers = 3;
    const foot = -tall * 0.14;
    const tier = (at: number, grow: number): number[] => {
      const base = foot - (tall - 0.2) * (at / tiers) * 0.86;
      const half = wide * (1 - at * 0.24) + grow;
      const top = at === tiers - 1 ? -tall - grow : base - (tall * 0.5) / (1 + at * 0.25);
      return [-half, base + grow, 0, top, half, base + grow, 0, base + half * 0.22 + grow];
    };
    canvas.drawPath(polygon([-0.07, 0.02, 0.07, 0.02, 0.05, foot, -0.05, foot]), paints.edge);
    for (let at = 0; at < tiers; at += 1) canvas.drawPath(polygon(tier(at, 0.03)), paints.edge);
    canvas.drawPath(polygon([-0.05, 0, 0.05, 0, 0.04, foot, -0.04, foot]), paints.bark);
    for (let at = 0; at < tiers; at += 1) {
      const [left, base, , top, right, , , dip] = tier(at, 0) as [number, number, number, number, number, number, number, number];
      canvas.drawPath(polygon([left, base, 0, top, right, base, 0, dip]), paints.firDark);
      canvas.drawPath(polygon([left, base, 0, top, 0, dip]), paints.fir);
      canvas.drawPath(polygon([left * 0.62, base - (base - top) * 0.3, 0, top, -0.02, base - (base - top) * 0.2]), paints.firLight);
    }
  }, CELL);
}

function berryBush(paints: PlantPaints, variant: number): SkPicture {
  return createPicture((canvas) => {
    const rounds: Array<[number, number, number]> = [
      [-0.2, -0.2, 0.26],
      [0.2, -0.18, 0.24],
      [0, -0.32, 0.3],
    ];
    for (const [x, y, r] of rounds) canvas.drawCircle(x, y, r + 0.03, paints.edge);
    for (const [x, y, r] of rounds) canvas.drawCircle(x, y, r, paints.bush);
    canvas.drawCircle(-0.22, -0.24, 0.19, paints.leaf);
    canvas.drawCircle(-0.04, -0.38, 0.22, paints.leaf);
    canvas.drawCircle(-0.1, -0.44, 0.1, paints.leafLight);
    for (let i = 0; i < 7; i += 1) {
      const angle = noise(i, variant, 11) * Math.PI * 2;
      const reach = 0.08 + noise(i, variant, 17) * 0.24;
      canvas.drawCircle(Math.cos(angle) * reach, -0.28 + Math.sin(angle) * reach * 0.7, 0.055, paints.edge);
      canvas.drawCircle(Math.cos(angle) * reach, -0.28 + Math.sin(angle) * reach * 0.7, 0.042, paints.berry);
    }
  }, CELL);
}

/** A rock with veins of ore: a top in the light, a side in the sun and one in the shade. */
function oreRock(paints: PlantPaints, variant: number): SkPicture {
  return createPicture((canvas) => {
    const tall = 0.5 + variant * 0.12;
    const top = [-0.3, -tall + 0.12, -0.02, -tall, 0.26, -tall + 0.1, 0.02, -tall + 0.26];
    const left = [-0.46, -0.06, -0.3, -tall + 0.12, 0.02, -tall + 0.26, 0.02, 0.2];
    const right = [0.02, 0.2, 0.02, -tall + 0.26, 0.26, -tall + 0.1, 0.44, -0.04];
    canvas.drawPath(polygon([-0.5, -0.05, -0.33, -tall + 0.09, -0.02, -tall - 0.04, 0.29, -tall + 0.07, 0.48, -0.03, 0.02, 0.24]), paints.edge);
    canvas.drawPath(polygon(left), paints.rock);
    canvas.drawPath(polygon(right), paints.rockDark);
    canvas.drawPath(polygon(top), paints.rockLight);
    for (const [x, y, r] of [[-0.2, -0.16, 0.06], [-0.1, -tall + 0.4, 0.045], [0.2, -0.14, 0.05], [0.14, -tall + 0.3, 0.04], [-0.04, -tall + 0.12, 0.04]] as const) {
      canvas.drawPath(polygon([x - r, y, x, y - r * 1.2, x + r, y, x, y + r * 1.2]), paints.glint);
    }
  }, CELL);
}

/**
 * Draws into a new image of `width` by `height` tiles on screen, with `scale`
 * pixels to a tile. Null when Skia gives no surface to draw on: the caller
 * then has to draw the shapes themselves in every frame.
 */
export function imageOf(width: number, height: number, scale: number, draw: (canvas: SkCanvas) => void): SkImage | null {
  const surface = Skia.Surface.Make(Math.ceil(width * scale), Math.ceil(height * scale));
  if (!surface) return null;
  const canvas = surface.getCanvas();
  canvas.scale(scale, scale);
  draw(canvas);
  surface.flush();
  return surface.makeImageSnapshot();
}

/** Makes the trees, bushes and rocks. The image of them has `scale` pixels to a tile. */
export function createStanding(scale: number): Standing {
  const names = ['bark', 'barkDark', 'leafDark', 'leaf', 'leafLight', 'firDark', 'fir', 'firLight', 'bush', 'berry', 'rock', 'rockLight'] as const;
  const paints = { edge: fill('#14231A'), rockDark: fill('#565A68'), glint: fill(COLORS.oreGlint) } as PlantPaints;
  for (const name of names) paints[name] = fill(COLORS[name]);
  const pictures = [
    leafTree(paints, 1.55, 0.52, 0.04),
    leafTree(paints, 1.75, 0.58, -0.05),
    leafTree(paints, 1.4, 0.48, 0.02),
    firTree(paints, 1.9, 0.44),
    leafTree(paints, 1.65, 0.55, 0.06),
    firTree(paints, 1.65, 0.4),
    berryBush(paints, 0),
    berryBush(paints, 1),
    oreRock(paints, 0),
    oreRock(paints, 1),
    oreRock(paints, 2),
  ];
  // Whole pixels for each cell, so that no picture is cut between two of them.
  const wide = Math.ceil(CELL.width * scale);
  const high = Math.ceil(CELL.height * scale);
  const cells = pictures.map((_, at) => Skia.XYWHRect((at % SHEET_COLUMNS) * wide, Math.floor(at / SHEET_COLUMNS) * high, wide, high));
  const sheet = imageOf((SHEET_COLUMNS * wide) / scale, (Math.ceil(pictures.length / SHEET_COLUMNS) * high) / scale, scale, (canvas) => {
    pictures.forEach((picture, at) => {
      canvas.save();
      canvas.translate(cells[at]!.x / scale - CELL.x, cells[at]!.y / scale - CELL.y);
      canvas.drawPicture(picture);
      canvas.restore();
    });
  });
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  return { pictures, sheet, cells, paint };
}

export function createTerrainCache(size: number): TerrainCache {
  const chunks = Math.ceil(size / CHUNK);
  const names = ['grassDark', 'grassLight', 'tuft', 'flower', 'flowerGold', 'forestFloor', 'sand', 'water', 'waterDeep', 'waterLight', 'bank', 'foam', 'shadow'] as const;
  const paints = {} as TerrainPaints;
  for (const name of names) paints[name] = fill(COLORS[name]);
  paints.grassDark.setAlphaf(0.55);
  paints.grassLight.setAlphaf(0.55);
  return {
    size,
    chunks,
    ground: new Array<SkPicture | null>(chunks * chunks).fill(null),
    standing: new Array<SkPicture | null>(chunks * chunks).fill(null),
    seen: new Int32Array(chunks * chunks),
    sharp: false,
    paints,
  };
}

/** Forgets the pictures of the square that holds `tile`, so that it is drawn afresh. */
export function invalidateTile(cache: TerrainCache, tile: number): void {
  const x = tile % cache.size;
  const y = Math.floor(tile / cache.size);
  const at = Math.floor(y / CHUNK) * cache.chunks + Math.floor(x / CHUNK);
  cache.ground[at] = null;
  cache.standing[at] = null;
}

/** Whether something stands on a tile of this kind. */
export const stands = (kind: number): boolean => kind === TREE || kind === BERRIES || kind === ORE;

/** Where on its tile a thing stands: not all in the middle, so that a forest does not look planted. */
const spotX = (x: number, y: number): number => x + 0.5 + (noise(x, y, 8) - 0.5) * 0.3;
const spotY = (x: number, y: number): number => y + 0.5 + (noise(x, y, 9) - 0.5) * 0.3;

/** Draws what stands on tile (x, y), which is of `kind`: as shapes when `sharp`, as a piece of the image otherwise. */
export function drawStanding(canvas: SkCanvas, standing: Standing, sharp: boolean, kind: number, x: number, y: number): void {
  const [first, count] = SHAPES[kind]!;
  const at = first + Math.floor(noise(x, y, 10) * count);
  const px = flatX(spotX(x, y), spotY(x, y));
  const py = flatY(spotX(x, y), spotY(x, y));
  canvas.translate(px, py);
  if (sharp || !standing.sheet) canvas.drawPicture(standing.pictures[at]!);
  else canvas.drawImageRectOptions(standing.sheet, standing.cells[at]!, CELL, FilterMode.Linear, MipmapMode.Linear, standing.paint);
  canvas.translate(-px, -py);
}

// ---------------------------------------------------------------------------
// The squares

function recordGround(cache: TerrainCache, terrain: Uint8Array, chunkX: number, chunkY: number): SkPicture {
  const { size, paints } = cache;
  const x0 = chunkX * CHUNK;
  const y0 = chunkY * CHUNK;
  const x1 = Math.min(size, x0 + CHUNK);
  const y1 = Math.min(size, y0 + CHUNK);
  const kind = (x: number, y: number) => (x < 0 || y < 0 || x >= size || y >= size ? -1 : terrain[y * size + x]!);
  /** Calls `each` for the tiles of the square and of a rim of `rim` tiles around it. What is drawn there is cut off at the edge of the square. */
  const around = (rim: number, each: (x: number, y: number) => void) => {
    for (let y = y0 - rim; y < y1 + rim; y += 1) {
      for (let x = x0 - rim; x < x1 + rim; x += 1) each(x, y);
    }
  };

  return createPicture((canvas: SkCanvas) => {
    canvas.save();
    canvas.clipPath(polygon([flatX(x0, y0), flatY(x0, y0), flatX(x1, y0), flatY(x1, y0), flatX(x1, y1), flatY(x1, y1), flatX(x0, y1), flatY(x0, y1)]), ClipOp.Intersect, false);
    /** A round spot on the ground around the map position (x, y): on screen that is an oval. */
    const spot = (x: number, y: number, radius: number, paint: SkPaint) =>
      canvas.drawOval(Skia.XYWHRect(flatX(x, y) - radius * Math.SQRT2, flatY(x, y) - radius * Math.SQRT2 * DOWN, radius * 2 * Math.SQRT2, radius * 2 * Math.SQRT2 * DOWN), paint);

    // Wide patches of lighter and darker grass.
    around(3, (x, y) => {
      const pick = noise(x, y, 1);
      if (pick < 0.9) return;
      const wide = 1.5 + noise(x, y, 2) * 1.8;
      const high = (1.2 + noise(x, y, 3) * 1.6) * DOWN;
      canvas.drawOval(Skia.XYWHRect(flatX(x, y) - wide, flatY(x + 0.5, y + 0.5) - high, wide * 2, high * 2), pick < 0.95 ? paints.grassDark : paints.grassLight);
    });
    // Tufts and flowers.
    around(0, (x, y) => {
      if (kind(x, y) !== 0) return;
      const pick = noise(x, y, 4);
      if (pick > 0.55) {
        const tx = x + 0.15 + noise(x, y, 5) * 0.7;
        const ty = y + 0.15 + noise(x, y, 6) * 0.7;
        spot(tx, ty, 0.07, pick > 0.75 ? paints.tuft : paints.grassLight);
        if (pick > 0.93) {
          const bloom = noise(x, y, 7) > 0.5 ? paints.flower : paints.flowerGold;
          for (const [dx, dy] of [[0.2, 0.05], [0.05, 0.22], [0.26, 0.24]] as const) spot(tx + dx - 0.1, ty + dy - 0.1, 0.045, bloom);
        }
      }
    });
    // The floor of a forest is dark, and so is the ground around rocks.
    around(1, (x, y) => {
      if (kind(x, y) === TREE) spot(spotX(x, y), spotY(x, y), 0.7, paints.forestFloor);
      else if (kind(x, y) === ORE) spot(spotX(x, y), spotY(x, y), 0.5, paints.forestFloor);
    });

    // Water is made of squares on the map, which the canvas takes when it is tilted.
    canvas.save();
    tilt(canvas);
    // A rim of sand under the water, then the water on top: the sand shows only at the shore.
    around(1, (x, y) => {
      if (kind(x, y) === WATER) canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x - 0.2, y - 0.2, 1.4, 1.4), 0.34, 0.34), paints.sand);
    });
    around(1, (x, y) => {
      if (kind(x, y) !== WATER) return;
      // Round the corners that stick out into the land.
      const open = (dx: number, dy: number) => kind(x + dx, y + dy) !== WATER;
      const lonely = open(-1, 0) && open(1, 0) && open(0, -1) && open(0, 1);
      if (lonely) canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x, y, 1, 1), 0.3, 0.3), paints.water);
      else canvas.drawRect(Skia.XYWHRect(x - 0.01, y - 0.01, 1.02, 1.02), paints.water);
    });
    around(0, (x, y) => {
      if (kind(x, y) !== WATER) return;
      const open = (dx: number, dy: number) => kind(x + dx, y + dy) !== WATER;
      // Deep water away from the shore.
      if (!open(-1, 0) && !open(1, 0) && !open(0, -1) && !open(0, 1)) canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x - 0.12, y - 0.12, 1.24, 1.24), 0.4, 0.4), paints.waterDeep);
      // The far banks stand over the water and are dark; foam lies along the near ones.
      if (open(-1, 0)) canvas.drawRect(Skia.XYWHRect(x, y, 0.16, 1), paints.bank);
      if (open(0, -1)) canvas.drawRect(Skia.XYWHRect(x, y, 1, 0.16), paints.bank);
      if (open(1, 0)) canvas.drawRect(Skia.XYWHRect(x + 0.93, y, 0.07, 1), paints.foam);
      if (open(0, 1)) canvas.drawRect(Skia.XYWHRect(x, y + 0.93, 1, 0.07), paints.foam);
    });
    canvas.restore();
    // Ripples that lie level on screen.
    around(0, (x, y) => {
      if (kind(x, y) !== WATER || noise(x, y, 5) <= 0.45) return;
      const wx = x + 0.3 + noise(x, y, 6) * 0.4;
      const wy = y + 0.3 + noise(x, y, 7) * 0.4;
      canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(flatX(wx, wy) - 0.28, flatY(wx, wy) - 0.022, 0.56, 0.044), 0.022, 0.022), paints.waterLight);
    });

    // The shadows of what stands on the land.
    around(2, (x, y) => {
      const tile = kind(x, y);
      if (!stands(tile)) return;
      const [sx, sy] = shadowOf(spotX(x, y), spotY(x, y), tile === TREE ? 0.8 : 0.25);
      spot(sx, sy, tile === TREE ? 0.52 : 0.36, paints.shadow);
    });
    canvas.restore();
    // Without these bounds a picture has none left of 0, where the west half of the flat map is.
  }, Skia.XYWHRect(flatX(x0, y1), flatY(x0, y0), x1 - x0 + y1 - y0, (x1 - x0 + y1 - y0) * DOWN));
}

function recordStanding(cache: TerrainCache, standing: Standing, terrain: Uint8Array, explored: Uint8Array, chunkX: number, chunkY: number): SkPicture {
  const { size } = cache;
  const x0 = chunkX * CHUNK;
  const y0 = chunkY * CHUNK;
  const x1 = Math.min(size, x0 + CHUNK);
  const y1 = Math.min(size, y0 + CHUNK);
  return createPicture((canvas: SkCanvas) => {
    // From the back to the front, so that a tree hides the ones behind it.
    for (let depth = x0 + y0; depth <= x1 + y1 - 2; depth += 1) {
      for (let x = Math.max(x0, depth - y1 + 1); x < x1 && depth - x >= y0; x += 1) {
        const tile = (depth - x) * size + x;
        if (stands(terrain[tile]!) && explored[tile]) drawStanding(canvas, standing, cache.sharp, terrain[tile]!, x, depth - x);
      }
    }
    // Without these bounds a picture has none left of 0, where the west half of the flat map is.
  }, Skia.XYWHRect(flatX(x0, y1) - 1.5, flatY(x0, y0) - 3, x1 - x0 + y1 - y0 + 3, (x1 - x0 + y1 - y0) * DOWN + 4));
}

/** Calls `each` for the squares that overlap the view, from the back to the front. */
function squaresIn(cache: TerrainCache, view: View, each: (at: number, chunkX: number, chunkY: number) => void): void {
  const { chunks, size } = cache;
  for (let depth = 0; depth <= 2 * (chunks - 1); depth += 1) {
    for (let chunkX = Math.max(0, depth - chunks + 1); chunkX < chunks && chunkX <= depth; chunkX += 1) {
      const chunkY = depth - chunkX;
      const x0 = chunkX * CHUNK;
      const y0 = chunkY * CHUNK;
      const x1 = Math.min(size, x0 + CHUNK);
      const y1 = Math.min(size, y0 + CHUNK);
      // A tree is up to 2.4 high and its crown reaches over the edge of its tile.
      if (flatX(x1, y0) < view.left - 1 || flatX(x0, y1) > view.right + 1 || flatY(x1, y1) < view.top - 0.5 || flatY(x0, y0) > view.bottom + 2.6) continue;
      each(chunkY * chunks + chunkX, chunkX, chunkY);
    }
  }
}

/** Draws the ground of the squares that overlap the view. */
export function drawGround(canvas: SkCanvas, cache: TerrainCache, terrain: Uint8Array, view: View): void {
  squaresIn(cache, view, (at, chunkX, chunkY) => {
    const picture = (cache.ground[at] ??= recordGround(cache, terrain, chunkX, chunkY));
    canvas.drawPicture(picture);
  });
}

/**
 * Draws what stands on the squares that overlap the view, on tiles the player
 * has seen: as shapes when `sharp`, as pieces of the image otherwise. With
 * `recount`, squares in which the player has seen more tiles since they were
 * recorded are recorded again.
 */
export function drawAllStanding(
  canvas: SkCanvas,
  cache: TerrainCache,
  standing: Standing,
  sharp: boolean,
  terrain: Uint8Array,
  explored: Uint8Array,
  view: View,
  recount: boolean,
): void {
  const { size } = cache;
  if (cache.sharp !== sharp) {
    cache.sharp = sharp;
    cache.standing.fill(null);
  }
  squaresIn(cache, view, (at, chunkX, chunkY) => {
    let picture = cache.standing[at];
    if (recount || !picture) {
      let seen = 0;
      for (let y = chunkY * CHUNK; y < Math.min(size, chunkY * CHUNK + CHUNK); y += 1) {
        for (let x = chunkX * CHUNK; x < Math.min(size, chunkX * CHUNK + CHUNK); x += 1) seen += explored[y * size + x]!;
      }
      if (seen !== cache.seen[at]) picture = null;
      cache.seen[at] = seen;
    }
    if (!picture) {
      picture = recordStanding(cache, standing, terrain, explored, chunkX, chunkY);
      cache.standing[at] = picture;
    }
    canvas.drawPicture(picture);
  });
}
