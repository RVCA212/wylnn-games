/**
 * What buildings look like. The units are in figures.ts.
 *
 * A building is a 3D model (see buildings.ts) that is lit and laid flat once
 * for each clan, era and level, the first time it is needed, and kept as a Skia
 * picture. The picture is drawn with the north-west corner of the building's
 * ground at (0, 0), in the measure of camera.ts.
 *
 * The picture of a building is a hundred shapes or more, which is too much to
 * draw for every building in every frame. So it is also drawn once into an
 * image, and a frame draws the image. Only a view from close by, which shows
 * few buildings and would show the pixels of the image, draws the shapes.
 */
import {
  FilterMode,
  MipmapMode,
  PaintStyle,
  Skia,
  StrokeJoin,
  createPicture,
  type SkCanvas,
  type SkImage,
  type SkPaint,
  type SkPath,
  type SkPicture,
  type SkRect,
} from '@shopify/react-native-skia';
import { BUILDINGS, type BuildingType } from '../sim/defs';
import { COLORS } from './brushes';
import type { PlayerId } from '../sim/world';
import { layOut, type Drawing } from './blocks';
import { buildingModel } from './buildings';
import { DOWN, flatX, flatY } from './camera';
import { createFigures, pathOf, type Figures } from './figures';
import { RISE } from './mesh';
import { createStanding, imageOf, polygon, tilt, type Standing } from './terrain';

/** The images are as sharp as the screen up to this zoom. */
const IMAGE_ZOOM = 32;
/** Past this zoom the shapes are drawn in place of the images, which would look soft. */
export const SHARP_ZOOM = 48;

export interface BuildingSprite {
  clan: PlayerId;
  era: number;
  body: SkPicture;
  /** The same as an image; null when Skia gave none. `whole` is all of it, and `frame` is where it goes. */
  image: SkImage | null;
  whole: SkRect;
  frame: SkRect;
  /** Its shadow on the ground. */
  shadow: SkPath;
  /** How far up the screen it reaches from the north-west corner of its ground. */
  top: number;
  /** Where its fires burn: x and y on the picture, and how large. */
  fires: Array<readonly [number, number, number]>;
  /** Where smoke rises from it: x and y on the picture. */
  smoke: Array<readonly [number, number]>;
}

export interface Sprites {
  figures: Figures;
  /** By clan, kind, era and level (see `buildingSprite`). */
  buildings: Map<number, BuildingSprite>;
  /** The ground under a building, by size and era (see `yardPicture`). */
  yards: Map<number, SkPicture>;
  /** Trees, bushes and rocks. */
  standing: Standing;
  /** How many pixels of an image are a tile. */
  scale: number;
  /** Draws an image as it is. */
  plain: SkPaint;
  /** A flame that is 1 high and stands on (0, 0). */
  flame: SkPath;
  edge: SkPaint;
  fill: SkPaint;
  line: SkPaint;
}

const TYPES = Object.keys(BUILDINGS) as BuildingType[];

/** `pixels` is the number of pixels to a point of this screen. */
export function createSprites(pixels: number = 2): Sprites {
  const fill = Skia.Paint();
  fill.setAntiAlias(true);
  fill.setStyle(PaintStyle.Fill);
  const line = Skia.Paint();
  line.setAntiAlias(true);
  line.setStyle(PaintStyle.Stroke);
  line.setStrokeJoin(StrokeJoin.Round);
  const edge = Skia.Paint();
  edge.setAntiAlias(true);
  edge.setStyle(PaintStyle.Fill);
  edge.setColor(Skia.Color('#2A1F17'));
  const flame = polygon([0, -1, 0.2, -0.62, 0.38, -0.3, 0.34, -0.06, 0.18, 0.06, -0.18, 0.06, -0.34, -0.06, -0.38, -0.3, -0.2, -0.62]);
  const plain = Skia.Paint();
  plain.setAntiAlias(true);
  // Sharper screens than this gain little, and an image costs memory by the pixel.
  const scale = IMAGE_ZOOM * Math.min(3, Math.max(1, pixels));
  return { figures: createFigures(), buildings: new Map(), yards: new Map(), standing: createStanding(scale), scale, plain, flame, edge, fill, line };
}

/** The same shape with its corners in the order that Skia fills without holes when shapes overlap. */
function wound(points: number[]): number[] {
  let area = 0;
  for (let i = 0; i < points.length; i += 2) {
    const next = (i + 2) % points.length;
    area += points[i]! * points[next + 1]! - points[next]! * points[i + 1]!;
  }
  if (area >= 0) return points;
  const turned: number[] = [];
  for (let i = points.length - 2; i >= 0; i -= 2) turned.push(points[i]!, points[i + 1]!);
  return turned;
}

/** The part of the screen that a building covers around the north-west corner of its ground, in tiles. */
function boundsOf(drawing: Drawing): SkRect {
  let left = 0;
  let right = 0;
  let bottom = 0;
  for (const points of drawing.outline) {
    for (let i = 0; i < points.length; i += 2) {
      left = Math.min(left, points[i]!);
      right = Math.max(right, points[i]!);
      bottom = Math.max(bottom, points[i + 1]!);
    }
  }
  return Skia.XYWHRect(left - 0.2, -drawing.top - 0.2, right - left + 0.4, drawing.top + bottom + 0.4);
}

function record(sprites: Sprites, drawing: Drawing, bounds: SkRect): SkPicture {
  const { fill, line } = sprites;
  return createPicture((canvas) => {
    // Under everything: it shows as a thin dark line around the building, and between its sides.
    canvas.drawPath(pathOf(drawing.outline), sprites.edge);
    const { shapes } = drawing;
    for (let from = 0; from < shapes.length; ) {
      // Shapes of one color that follow each other are one path.
      const { color, width } = shapes[from]!;
      const builder = Skia.PathBuilder.Make();
      let to = from;
      for (; to < shapes.length; to += 1) {
        const next = shapes[to]!;
        if (next.width !== width || next.color.some((value, i) => value !== color[i])) break;
        const points = width > 0 ? next.points : wound(next.points);
        builder.moveTo(points[0]!, points[1]!);
        for (let i = 2; i < points.length; i += 2) builder.lineTo(points[i]!, points[i + 1]!);
        if (width === 0) builder.close();
      }
      const paint = width > 0 ? line : fill;
      paint.setColor(Float32Array.of(color[0], color[1], color[2], color[3]));
      if (width > 0) paint.setStrokeWidth(width);
      canvas.drawPath(builder.detach(), paint);
      from = to;
    }
  }, bounds);
}

/** The picture of a building of `clan`, which is in `era`. */
export function buildingSprite(sprites: Sprites, clan: PlayerId, type: BuildingType, era: number, level: number): BuildingSprite {
  const key = ((clan * TYPES.length + TYPES.indexOf(type)) * 4 + era) * 4 + level;
  let sprite = sprites.buildings.get(key);
  if (!sprite) {
    // All buildings of a clan are of its era: the looks of another era are not needed any more.
    for (const [old, other] of sprites.buildings) {
      if (other.clan !== clan || other.era === era) continue;
      other.image?.dispose();
      sprites.buildings.delete(old);
    }
    const model = buildingModel(type, era, level);
    const drawing = layOut(model.blocks, sprites.figures.colors[clan]!);
    const bounds = boundsOf(drawing);
    const body = record(sprites, drawing, bounds);
    const image = imageOf(bounds.width, bounds.height, sprites.scale, (canvas) => {
      canvas.translate(-bounds.x, -bounds.y);
      canvas.drawPicture(body);
    });
    sprite = {
      clan,
      era,
      body,
      image,
      whole: Skia.XYWHRect(0, 0, image?.width() ?? 0, image?.height() ?? 0),
      // The image is a whole number of pixels, which is a little more than the bounds.
      frame: Skia.XYWHRect(bounds.x, bounds.y, (image?.width() ?? 0) / sprites.scale, (image?.height() ?? 0) / sprites.scale),
      shadow: pathOf(drawing.shadow),
      top: drawing.top,
      fires: model.fires.map(([x, y, z, size]) => [flatX(x, y), flatY(x, y) - z * RISE, size] as const),
      smoke: model.smoke.map(([x, y, z]) => [flatX(x, y), flatY(x, y) - z * RISE] as const),
    };
    sprites.buildings.set(key, sprite);
  }
  return sprite;
}

/** Draws the building itself, without its shadow and its fires: as shapes when `sharp`, as its image otherwise. */
export function drawBody(canvas: SkCanvas, sprites: Sprites, sprite: BuildingSprite, sharp: boolean): void {
  if (sharp || !sprite.image) canvas.drawPicture(sprite.body);
  else canvas.drawImageRectOptions(sprite.image, sprite.whole, sprite.frame, FilterMode.Linear, MipmapMode.Linear, sprites.plain);
}

/** A number from 0 to 1 that is always the same for the same `seed`. */
function chance(seed: number): number {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

/**
 * The ground under a building with `size` tiles along each side, with the
 * north-west corner of the building at (0, 0): trodden earth at first, and
 * paving stones from the Forge Era on.
 */
export function yardPicture(sprites: Sprites, size: number, era: number): SkPicture {
  const key = size * 4 + era;
  let yard = sprites.yards.get(key);
  if (!yard) {
    const { fill } = sprites;
    const paved = era >= 2;
    yard = createPicture((canvas) => {
      const rim = 0.22;
      // Its square shapes are drawn as on a map seen from straight above.
      canvas.save();
      tilt(canvas);
      fill.setColor(Skia.Color(paved ? COLORS.stoneDark : COLORS.dirt));
      fill.setAlphaf(paved ? 0.7 : 0.55);
      canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(-rim - 0.08, -rim - 0.08, size + 2 * rim + 0.16, size + 2 * rim + 0.16), 0.5, 0.5), fill);
      fill.setColor(Skia.Color(paved ? (era === 3 ? '#A9A393' : COLORS.cobble) : era === 1 ? '#8A7150' : COLORS.dirt));
      fill.setAlphaf(1);
      canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(-rim, -rim, size + 2 * rim, size + 2 * rim), 0.42, 0.42), fill);
      if (paved) {
        // Paving stones, some lighter and some darker.
        const step = 0.36;
        let seed = size * 7 + era;
        for (let y = -rim + 0.1; y < size + rim - 0.3; y += step) {
          for (let x = -rim + 0.1 + (Math.round(y / step) % 2) * 0.18; x < size + rim - 0.3; x += step) {
            seed += 1;
            const pick = chance(seed);
            if (pick < 0.35) continue;
            fill.setColor(Skia.Color(pick > 0.7 ? '#FFFFFF' : '#000000'));
            fill.setAlphaf(pick > 0.7 ? 0.1 : 0.09);
            // Plain rectangles: on the tilted ground Skia draws those far faster than rounded ones.
            canvas.drawRect(Skia.XYWHRect(x, y, step - 0.06, step - 0.06), fill);
          }
        }
      }
      canvas.restore();
      if (!paved) {
        // Stones and darker earth: round spots, which are ovals on screen.
        for (let seed = 1; seed <= size * size * 3; seed += 1) {
          const x = -rim + 0.15 + chance(seed * 3 + era) * (size + 2 * rim - 0.3);
          const y = -rim + 0.15 + chance(seed * 5 + size) * (size + 2 * rim - 0.3);
          fill.setColor(Skia.Color(seed % 3 === 0 ? '#B7AE98' : '#000000'));
          fill.setAlphaf(seed % 3 === 0 ? 0.5 : 0.1);
          const wide = (seed % 3 === 0 ? 0.06 : 0.22 + chance(seed) * 0.22) * Math.SQRT2;
          canvas.drawOval(Skia.XYWHRect(flatX(x, y) - wide, flatY(x, y) - wide * DOWN, wide * 2, wide * 2 * DOWN), fill);
        }
      }
      fill.setAlphaf(1);
    }, Skia.XYWHRect(-size - 2, -1, 2 * size + 4, 2 * size * DOWN + 2));
    sprites.yards.set(key, yard);
  }
  return yard;
}
