/**
 * Draws the units: 3D figures that turn and move.
 *
 * A figure is laid flat (see mesh.ts) once for each direction and each step of
 * a motion, the first time it is needed, and kept as a Skia picture. After that
 * a unit costs one picture per frame, whatever its model is made of.
 */
import { BlendMode, Skia, VertexMode, createPicture, type SkCanvas, type SkPaint, type SkPicture } from '@shopify/react-native-skia';
import { TICK_RATE, UNITS } from '../sim/defs';
import { PLAYER_IDS, type PlayerId, type Unit } from '../sim/world';
import { CLAN, COLORS, fill } from './brushes';
import { flatten, type Material, type Rgb } from './mesh';
import { LOOKS, modelOf, motionTurns, type Look, type Motion } from './models';

/** Directions a figure can look in. */
const TURNS = 16;
/** Steps of each motion. */
const STEPS: Record<Motion, number> = { stand: 4, walk: 8, act: 12 };
/** Where the steps of each motion start in the list of all steps. */
const FIRST: Record<Motion, number> = { stand: 0, walk: 4, act: 12 };
const ALL_STEPS = 24;
/** Laying a figure flat takes a moment: a frame starts no more of them after this many milliseconds. */
const NEW_FOR_MS = 4;
/** The most pictures to keep, about 20 MB. A large battle uses less than half of them. */
const KEEP = 2000;

export interface Figures {
  /** By clan, look, direction and step (see `pictureOf`), the oldest first. */
  pictures: Map<number, SkPicture>;
  /** The time, in milliseconds, after which the current frame makes no more new pictures. */
  until: number;
  colors: Array<(material: Material) => Rgb>;
  /** The edge line of each clan. */
  edges: SkPaint[];
  shadow: SkPaint;
  plain: SkPaint;
}

export function createFigures(): Figures {
  const colorsOf = (clan: PlayerId) => {
    const hex: Record<Material, string> = { ...COLORS, ...CLAN[clan] };
    const known = new Map<Material, Rgb>();
    return (material: Material): Rgb => {
      let color = known.get(material);
      if (!color) {
        const [red, green, blue] = Skia.Color(hex[material]);
        color = [red!, green!, blue!];
        known.set(material, color);
      }
      return color;
    };
  };
  return {
    pictures: new Map(),
    until: 0,
    colors: PLAYER_IDS.map(colorsOf),
    edges: [fill('#2B1808'), fill('#170F33'), fill('#06252E'), fill('#330A08')],
    shadow: fill(COLORS.shadow),
    plain: Skia.Paint(),
  };
}

/** To be called before the units of a frame are drawn. */
export function startFigures(figures: Figures): void {
  figures.until = Date.now() + NEW_FOR_MS;
}

/** One path around all of these outlines. */
export function pathOf(outlines: number[][]) {
  const builder = Skia.PathBuilder.Make();
  for (const points of outlines) {
    builder.moveTo(points[0]!, points[1]!);
    for (let i = 2; i < points.length; i += 2) builder.lineTo(points[i]!, points[i + 1]!);
    builder.close();
  }
  return builder.detach();
}

function record(figures: Figures, clan: PlayerId, look: Look, turn: number, motion: Motion, step: number, shadow: boolean): SkPicture {
  const flat = flatten(modelOf(look, motion, step / STEPS[motion]), (turn / TURNS) * 2 * Math.PI, figures.colors[clan]!);
  const positions = [];
  const colors = [];
  for (let i = 0; i < flat.points.length; i += 2) positions.push({ x: flat.points[i]!, y: flat.points[i + 1]! });
  for (let i = 0; i < flat.colors.length; i += 3) colors.push(Float32Array.of(flat.colors[i]!, flat.colors[i + 1]!, flat.colors[i + 2]!, 1));
  const mesh = Skia.MakeVertices(VertexMode.Triangles, positions, null, colors, flat.indices);
  return createPicture((canvas) => {
    if (shadow) canvas.drawPath(pathOf(flat.shadow), figures.shadow);
    // Skia does not smooth the rim of triangles, but it does smooth this shape, which is a little larger.
    canvas.drawPath(pathOf(flat.outline), figures.edges[clan]!);
    // `Dst` keeps the colors of the mesh and leaves out the color of the paint.
    canvas.drawVertices(mesh, BlendMode.Dst, figures.plain);
  });
}

function pictureOf(figures: Figures, clan: PlayerId, look: Look, turn: number, motion: Motion, step: number): SkPicture {
  const first = (clan * LOOKS.length + LOOKS.indexOf(look)) * TURNS * ALL_STEPS;
  const at = first + turn * ALL_STEPS + FIRST[motion] + step;
  const ready = figures.pictures.get(at);
  if (ready) return ready;
  if (Date.now() >= figures.until) {
    // Another step does for a frame or two, in the same direction or the nearest one there is.
    for (let away = 0; away <= TURNS / 2; away += 1) {
      for (const side of [turn + away, turn - away]) {
        const row = first + (side & (TURNS - 1)) * ALL_STEPS;
        for (let other = row; other < row + ALL_STEPS; other += 1) {
          const picture = figures.pictures.get(other);
          if (picture) return picture;
        }
      }
    }
  }
  // A load is drawn together with the settler that carries it, whose shadow is enough.
  const picture = record(figures, clan, look, turn, motion, step, look !== 'wood' && look !== 'ore' && look !== 'food');
  figures.pictures.set(at, picture);
  if (figures.pictures.size > KEEP) {
    const [oldest] = figures.pictures.keys();
    figures.pictures.get(oldest!)!.dispose();
    figures.pictures.delete(oldest!);
  }
  return picture;
}

/** What a unit looks like: a settler holds the tool for its job. */
function lookOf(unit: Unit): Look {
  if (unit.type !== 'settler') return unit.type;
  if (unit.order.kind !== 'gather') return 'mason';
  return unit.order.resource === 'wood' ? 'woodcutter' : unit.order.resource === 'ore' ? 'miner' : 'farmer';
}

/** How far a unit is in its motion, 0 to 1. `time` is in seconds, `blend` is the share of the current tick that is over. */
function progressOf(unit: Unit, time: number, blend: number): number {
  if (unit.action !== 'fight') return motionTurns(unit, time) % 1;
  // A swing lands at the moment the unit strikes, which is when its cooldown starts again.
  const left = Math.max(0, unit.cooldown - blend) / (UNITS[unit.type].cooldown * TICK_RATE);
  return Math.min(0.999, Math.max(0, 1 - left));
}

/** Draws a unit that stands on (x, y). */
export function drawFigure(canvas: SkCanvas, figures: Figures, unit: Unit, x: number, y: number, time: number, blend: number): void {
  const turn = Math.round((unit.facing / (2 * Math.PI)) * TURNS) & (TURNS - 1);
  const motion: Motion = unit.action === 'work' || unit.action === 'fight' ? 'act' : unit.action;
  const step = Math.floor(progressOf(unit, time, blend) * STEPS[motion]);
  const figure = pictureOf(figures, unit.owner, lookOf(unit), turn, motion, step);
  const load = unit.carried > 0 && unit.carrying ? pictureOf(figures, unit.owner, unit.carrying, turn, 'stand', 0) : null;

  canvas.save();
  canvas.translate(x, y);
  // The load is on the back: behind the figure when that one looks toward the viewer, in front of it otherwise.
  const behind = Math.cos(unit.facing) + Math.sin(unit.facing) > 0;
  if (load && behind) canvas.drawPicture(load);
  canvas.drawPicture(figure);
  if (load && !behind) canvas.drawPicture(load);
  canvas.restore();
}

/**
 * A settler of the person's clan on its way to the right, as on the map, for a
 * button, without a shadow: `height` is that of the picture, in points, and it is
 * as wide as it is high.
 */
export function settlerPicture(height: number): SkPicture {
  const figure = record(createFigures(), 0, 'mason', 0, 'walk', 1, false);
  return createPicture((canvas) => {
    canvas.translate(height * 0.5, height * 0.88);
    canvas.scale(height * 0.8, height * 0.8);
    canvas.drawPicture(figure);
  }, { width: height, height });
}
