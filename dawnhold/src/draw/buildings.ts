/**
 * The buildings as 3D models. See blocks.ts for the axes and the scale.
 *
 * A clan builds in the way of its era: logs and thatch in the Ember Era,
 * timber frames and shingles in the Hearth Era, stone and slate in the Forge
 * Era, and cut stone under roofs in the clan's color in the Beacon Era. When a
 * clan advances at its hold, all of its buildings change with it.
 */
import { BUILDINGS, LAST_ERA, type BuildingType } from '../sim/defs';
import { box, courses, gable, ground, hip, hoop, panel, patch, round, shape, trace, wire, type Block } from './blocks';
import type { Material, Vec } from './mesh';

export interface Model {
  blocks: Block[];
  /** Where a fire burns: x, y and z of its foot, and how large it is. */
  fires: Array<readonly [number, number, number, number]>;
  /** Where smoke rises: the tops of chimneys. */
  smoke: Vec[];
}

type Side = 'south' | 'east';
const SIDES: readonly Side[] = ['south', 'east'];

/** What walls are made of. */
type Walling = 'log' | 'frame' | 'plank' | 'stone' | 'ashlar';
const WALL: Record<Walling, Material> = { log: 'log', frame: 'plaster', plank: 'wood', stone: 'stone', ashlar: 'ashlar' };

interface Style {
  /** The walls of houses, and those of towers and other strong things. */
  house: Walling;
  strong: Walling;
  roof: Material;
  /** The roof is of straw: strands, not rows of tiles. */
  straw: boolean;
  /** The strip along the ridge of a roof. */
  cap: Material;
  /** Lit windows, shutters and other signs of wealth. */
  rich: boolean;
}

const STYLES: readonly Style[] = [
  { house: 'log', strong: 'log', roof: 'thatch', straw: true, cap: 'main', rich: false },
  { house: 'frame', strong: 'plank', roof: 'shingle', straw: false, cap: 'main', rich: false },
  { house: 'stone', strong: 'stone', roof: 'slate', straw: false, cap: 'main', rich: true },
  { house: 'ashlar', strong: 'ashlar', roof: 'main', straw: false, cap: 'light', rich: true },
];

/** A number from 0 to 1 that is always the same for the same `seed`. */
function chance(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

// ---------------------------------------------------------------------------
// Walls and roofs

/** Marks on a side of a block that show what it is made of: `length` along it and `height` up. */
function dress(block: Block, side: Side, kind: Walling, length: number, height: number, from: number = 0): void {
  const material = WALL[kind];
  if (kind === 'log') {
    for (let v = 0.13; v < height - 0.04; v += 0.13) trace(block, side, material, 0.02, [0, from + v, length, from + v], 0.68);
  } else if (kind === 'plank') {
    for (let u = 0.14; u < length - 0.05; u += 0.14) trace(block, side, material, 0.018, [u, from, u, from + height], 0.7);
  } else if (kind === 'frame') {
    const bays = Math.max(1, Math.round(length / 0.48));
    const bay = (length - 0.06) / bays;
    const low = from + 0.03;
    const high = from + height - 0.03;
    trace(block, side, 'timber', 0.05, [0, low, length, low]);
    trace(block, side, 'timber', 0.05, [0, high, length, high]);
    for (let post = 0; post <= bays; post += 1) trace(block, side, 'timber', 0.05, [0.03 + post * bay, low, 0.03 + post * bay, high]);
    // A brace in the first and the last bay.
    trace(block, side, 'timber', 0.04, [0.03, low, 0.03 + bay, high]);
    if (bays > 1) trace(block, side, 'timber', 0.04, [length - 0.03, low, length - 0.03 - bay, high]);
  } else {
    const course = kind === 'stone' ? 0.15 : 0.19;
    const stone = kind === 'stone' ? 0.3 : 0.38;
    let row = 0;
    for (let v = 0; v < height - 0.02; v += course) {
      const top = Math.min(height, v + course);
      if (v > 0) trace(block, side, material, 0.013, [0, from + v, length, from + v], 0.8);
      for (let u = row % 2 === 0 ? stone : stone / 2; u < length - 0.04; u += stone) {
        trace(block, side, material, 0.013, [u, from + v, u, from + top], 0.8);
        // Now and then a stone that is lighter or darker than the rest.
        const pick = chance(row * 31 + u * 17 + length * 7);
        if (pick > 0.8 && u + stone < length) patch(block, side, material, u + 0.01, from + v + 0.01, u + stone - 0.01, from + top - 0.01, { tone: pick > 0.9 ? 1.08 : 0.9 });
      }
      row += 1;
    }
  }
}

/** Four walls from (x0, y0, z0) to (x1, y1, z1). */
function walls(model: Model, kind: Walling, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, footing: boolean = false): Block {
  const block = box(WALL[kind], [x0, y0, z0], [x1, y1, z1]);
  for (const side of SIDES) {
    const length = side === 'south' ? x1 - x0 : y1 - y0;
    if (footing) {
      // A low wall of stones under the timber.
      patch(block, side, 'stone', 0, 0, length, 0.14);
      trace(block, side, 'stone', 0.013, [0, 0.14, length, 0.14], 0.75);
      for (let u = 0.2; u < length; u += 0.27) trace(block, side, 'stone', 0.013, [u, 0, u, 0.14], 0.75);
      dress(block, side, kind, length, z1 - z0 - 0.14, 0.14);
    } else {
      dress(block, side, kind, length, z1 - z0);
    }
  }
  model.blocks.push(block);
  return block;
}

/** A roof with two slopes on walls of `end`, in the style of the era. */
function roof(model: Model, style: Style, end: Walling, x0: number, y0: number, x1: number, y1: number, z: number, rise: number, ridge: 'x' | 'y', over: number = 0.12): Block {
  const block = gable(style.roof, x0, y0, x1, y1, z, rise, ridge, WALL[end], over);
  const span = ridge === 'x' ? y1 - y0 : x1 - x0;
  const length = (ridge === 'x' ? x1 - x0 : y1 - y0) + 2 * over;
  const slope = Math.hypot(rise, span / 2 + over);
  if (style.straw) courses(block, 1, Math.round(length / 0.085), 0.8, 0.022);
  else courses(block, Math.max(2, Math.round(slope / 0.15)), 0, style.roof === 'main' ? 0.82 : 0.74);
  const top = z + rise;
  const middle = ridge === 'x' ? (y0 + y1) / 2 : (x0 + x1) / 2;
  const cap: Vec[] = ridge === 'x' ? [[x0 - over, middle, top], [x1 + over, middle, top]] : [[middle, y0 - over, top], [middle, y1 + over, top]];
  block.lines.push({ points: cap, normal: [0, 0, 1], material: style.cap, tone: 1, width: 0.075 });

  // The end wall under the roof.
  const side: Side = ridge === 'x' ? 'east' : 'south';
  const half = span / 2;
  if (end === 'frame') {
    trace(block, side, 'timber', 0.05, [0, 0.02, span, 0.02]);
    trace(block, side, 'timber', 0.05, [half, 0, half, rise - 0.04]);
    trace(block, side, 'timber', 0.04, [half * 0.5, 0.02, half, rise * 0.55, half * 1.5, 0.02]);
  } else if (end === 'log' || end === 'plank') {
    for (let v = 0.13; v < rise - 0.1; v += 0.13) trace(block, side, WALL[end], 0.02, [(half * v) / rise + 0.03, v, span - (half * v) / rise - 0.03, v], 0.68);
  }
  // The roof keeps the sun off the top of the wall.
  shape(block, side, 'night', [0, 0, half, rise, span, 0, span - 0.1, 0, half, rise - 0.12, 0.1, 0], { alpha: 0.22 });
  model.blocks.push(block);
  return block;
}

/** A house: four walls and a roof with two slopes. */
function house(model: Model, style: Style, kind: Walling, x0: number, y0: number, x1: number, y1: number, height: number, rise: number, ridge: 'x' | 'y', z0: number = 0): { walls: Block; roof: Block } {
  const body = walls(model, kind, x0, y0, z0, x1, y1, z0 + height, kind === 'frame' && z0 === 0);
  // The shadow of the eaves.
  const eave: Side = ridge === 'x' ? 'south' : 'east';
  patch(body, eave, 'night', 0, height - 0.09, eave === 'south' ? x1 - x0 : y1 - y0, height, { alpha: 0.24 });
  return { walls: body, roof: roof(model, style, kind, x0, y0, x1, y1, z0 + height, rise, ridge) };
}

/** A door in the middle of `u`, `width` wide and `height` high. With `arch` its top is round. A `leaf` other than a door is what shows in the open doorway. */
function door(block: Block, side: Side, u: number, width: number, height: number, arch: boolean = false, leaf: Material = 'door'): void {
  const half = width / 2;
  const outline = (grow: number, top: number): number[] => {
    if (!arch) return [u - half - grow, 0, u + half + grow, 0, u + half + grow, top, u - half - grow, top];
    const points = [u - half - grow, 0, u + half + grow, 0];
    const spring = top - half - grow;
    for (let step = 0; step <= 6; step += 1) {
      const angle = (step / 6) * Math.PI;
      points.push(u + Math.cos(angle) * (half + grow), spring + Math.sin(angle) * (half + grow));
    }
    return points;
  };
  shape(block, side, arch ? 'stoneDark' : 'timber', outline(0.035, height + 0.035));
  shape(block, side, leaf, outline(0, height), { glow: leaf === 'fire' });
  if (leaf === 'door') {
    trace(block, side, 'door', 0.014, [u, 0, u, height - (arch ? 0.02 : 0)], 0.6);
    patch(block, side, 'gold', u + 0.02, height * 0.42, u + 0.05, height * 0.5);
  }
}

/** A window whose lower left corner is at (u, v). `lit` shows a light inside, `shutters` are in the clan's color. */
function opening(block: Block, side: Side, u: number, v: number, width: number, height: number, lit: boolean, shutters: boolean = false): void {
  patch(block, side, 'timber', u - 0.025, v - 0.025, u + width + 0.025, v + height + 0.025);
  patch(block, side, lit ? 'glass' : 'night', u, v, u + width, v + height, { glow: lit, tone: lit ? 1 : 1.6 });
  trace(block, side, 'timber', 0.014, [u + width / 2, v, u + width / 2, v + height]);
  trace(block, side, 'timber', 0.014, [u, v + height / 2, u + width, v + height / 2]);
  if (shutters) {
    patch(block, side, 'main', u - 0.1, v - 0.01, u - 0.03, v + height + 0.01, { tone: 0.9 });
    patch(block, side, 'main', u + width + 0.03, v - 0.01, u + width + 0.1, v + height + 0.01, { tone: 0.9 });
  }
}

/** A narrow window in a strong wall. */
function slit(block: Block, side: Side, u: number, v: number, height: number = 0.2): void {
  patch(block, side, 'night', u - 0.02, v, u + 0.02, v + height, { tone: 1.4 });
}

/** A chimney from `z0` up to `z1`, with smoke. */
function chimney(model: Model, x: number, y: number, z0: number, z1: number, width: number = 0.2): void {
  const stack = box('stone', [x, y, z0], [x + width, y + width, z1], 'stoneDark');
  for (const side of SIDES) dress(stack, side, 'stone', width, z1 - z0);
  model.blocks.push(stack, box('stoneDark', [x - 0.025, y - 0.025, z1], [x + width + 0.025, y + width + 0.025, z1 + 0.05], 'night'));
  model.smoke.push([x + width / 2, y + width / 2, z1 + 0.05]);
}

/** The teeth along the top of a strong wall, around the square from (x0, y0) to (x1, y1). */
function battlements(model: Model, material: Material, x0: number, y0: number, x1: number, y1: number, z: number, tooth: number = 0.13, tall: number = 0.13): void {
  const countX = Math.max(2, Math.round((x1 - x0) / (tooth * 2)));
  const countY = Math.max(2, Math.round((y1 - y0) / (tooth * 2)));
  const at = (from: number, to: number, count: number, i: number) => from + ((to - from - tooth) * i) / (count - 1);
  for (let i = 0; i < countX; i += 1) {
    const x = at(x0, x1, countX, i);
    model.blocks.push(box(material, [x, y0, z], [x + tooth, y0 + tooth * 0.7, z + tall]), box(material, [x, y1 - tooth * 0.7, z], [x + tooth, y1, z + tall]));
  }
  for (let i = 1; i < countY - 1; i += 1) {
    const y = at(y0, y1, countY, i);
    model.blocks.push(box(material, [x0, y, z], [x0 + tooth * 0.7, y + tooth, z + tall]), box(material, [x1 - tooth * 0.7, y, z], [x1, y + tooth, z + tall]));
  }
}

/** A round tower with teeth, and from `roofed` on a pointed roof. */
function roundTower(model: Model, kind: Walling, cx: number, cy: number, radius: number, height: number, roofMaterial: Material | null, flag: boolean = false): void {
  const shaft = round(WALL[kind], cx, cy, 0, height, radius, radius, 10);
  for (let z = 0.2; z < height; z += 0.2) hoop(shaft, z, WALL[kind], 0.013, 0.82);
  const crown = round(WALL[kind], cx, cy, height, height + 0.2, radius + 0.06, radius + 0.06, 10, 'stoneDark');
  hoop(crown, height + 0.1, WALL[kind], 0.05, 0.62);
  model.blocks.push(shaft, crown);
  if (roofMaterial) {
    const cone = round(roofMaterial, cx, cy, height + 0.2, height + 0.2 + radius * 2.2, radius + 0.12, 0, 10);
    courses(cone, 3, 0, 0.82);
    model.blocks.push(cone);
    if (flag) pennant(model, cx, cy, height + 0.2 + radius * 2.1, height + 0.75 + radius * 2.2);
  } else {
    for (let tooth = 0; tooth < 6; tooth += 1) {
      const x = cx + Math.cos((tooth + 0.5) * (Math.PI / 3)) * radius;
      const y = cy + Math.sin((tooth + 0.5) * (Math.PI / 3)) * radius;
      model.blocks.push(box(WALL[kind], [x - 0.05, y - 0.05, height + 0.2], [x + 0.05, y + 0.05, height + 0.33]));
    }
  }
}

// ---------------------------------------------------------------------------
// Small things around a building

/** A pole with a small flag in the clan's color. The flag faces the viewer and flies to the right. */
function pennant(model: Model, x: number, y: number, z0: number, z1: number, length: number = 0.36): void {
  const reach = length / 2;
  model.blocks.push(
    box('timber', [x - 0.022, y - 0.022, z0], [x + 0.022, y + 0.022, z1]),
    panel('main', [[x, y, z1], [x + reach, y - reach, z1 - 0.1], [x, y, z1 - 0.22]], 1.3),
  );
}

/** A long flag that hangs from a bar on a pole. */
function standard(model: Model, x: number, y: number, z1: number): void {
  const reach = 0.13;
  model.blocks.push(
    box('timber', [x - 0.025, y - 0.025, 0], [x + 0.025, y + 0.025, z1]),
    wire('timber', 0.035, [[x - reach, y + reach, z1 - 0.06], [x + reach, y - reach, z1 - 0.06]]),
    panel('main', [[x - reach, y + reach, z1 - 0.08], [x + reach, y - reach, z1 - 0.08], [x + reach, y - reach, z1 - 0.52], [x, y, z1 - 0.62], [x - reach, y + reach, z1 - 0.52]], 1.3),
    panel('light', [[x, y, z1 - 0.2], [x + 0.06, y - 0.06, z1 - 0.3], [x, y, z1 - 0.4], [x - 0.06, y + 0.06, z1 - 0.3]], 1.3),
  );
}

function barrel(model: Model, x: number, y: number, z: number = 0): void {
  const body = round('wood', x, y, z, z + 0.24, 0.1, 0.1, 8, 'woodDark');
  hoop(body, z + 0.07, 'iron', 0.02);
  hoop(body, z + 0.18, 'iron', 0.02);
  model.blocks.push(body);
}

function crate(model: Model, x: number, y: number, size: number = 0.22, z: number = 0): void {
  const body = box('woodLight', [x, y, z], [x + size, y + size, z + size]);
  for (const side of SIDES) {
    trace(body, side, 'wood', 0.02, [0.01, 0.01, size - 0.01, 0.01, size - 0.01, size - 0.01, 0.01, size - 0.01, 0.01, 0.01]);
    trace(body, side, 'wood', 0.02, [0.01, 0.01, size - 0.01, size - 0.01]);
  }
  model.blocks.push(body);
}

function sack(model: Model, x: number, y: number, z: number = 0): void {
  model.blocks.push(round('rope', x, y, z, z + 0.17, 0.1, 0.07, 6, 'cloth'));
}

function hayBale(model: Model, x: number, y: number, long: number = 0.36): void {
  const bale = box('hay', [x, y, 0], [x + long, y + 0.22, 0.2]);
  for (const side of SIDES) for (let v = 0.05; v < 0.2; v += 0.05) trace(bale, side, 'hay', 0.014, [0, v, side === 'south' ? long : 0.22, v], 0.78);
  model.blocks.push(bale);
}

function haystack(model: Model, x: number, y: number, radius: number = 0.24): void {
  const stack = round('hay', x, y, 0, radius * 1.9, radius, radius * 0.2, 8);
  courses(stack, 2, 0, 0.8);
  model.blocks.push(stack);
}

/** A pile of logs along x. */
function woodpile(model: Model, x: number, y: number): void {
  for (const [dx, dz] of [[0, 0], [0.1, 0], [0.05, 0.09]] as const) {
    const log = box('log', [x, y + dx, dz], [x + 0.34, y + dx + 0.1, dz + 0.1], 'woodLight');
    patch(log, 'east', 'woodLight', 0.02, 0.02, 0.08, 0.08);
    model.blocks.push(log);
  }
}

/** A fence of posts and rails from (x0, y0) to (x1, y1), along x or along y. */
function fence(model: Model, x0: number, y0: number, x1: number, y1: number, material: Material = 'wood'): void {
  const alongX = Math.abs(x1 - x0) > Math.abs(y1 - y0);
  const length = alongX ? x1 - x0 : y1 - y0;
  const posts = Math.max(2, Math.round(length / 0.45) + 1);
  for (let i = 0; i < posts; i += 1) {
    const at = (length * i) / (posts - 1);
    const x = alongX ? x0 + at : x0;
    const y = alongX ? y0 : y0 + at;
    model.blocks.push(box(material, [x - 0.03, y - 0.03, 0], [x + 0.03, y + 0.03, 0.3]));
  }
  for (const z of [0.12, 0.23]) {
    model.blocks.push(alongX ? box(material, [x0, y0 - 0.012, z], [x1, y0 + 0.012, z + 0.04]) : box(material, [x0 - 0.012, y0, z], [x0 + 0.012, y1, z + 0.04]));
  }
}

/** A wall of pointed stakes, along x or along y. */
function palisade(model: Model, x0: number, y0: number, x1: number, y1: number, height: number = 0.5): void {
  const alongX = Math.abs(x1 - x0) > Math.abs(y1 - y0);
  const length = alongX ? x1 - x0 : y1 - y0;
  const wall = alongX ? box('log', [x0, y0 - 0.04, 0], [x1, y0 + 0.04, height]) : box('log', [x0 - 0.04, y0, 0], [x0 + 0.04, y1, height]);
  const side: Side = alongX ? 'south' : 'east';
  const stakes = Math.round(length / 0.12);
  const wide = length / stakes;
  for (let i = 0; i < stakes; i += 1) {
    shape(wall, side, 'log', [i * wide, height, (i + 1) * wide, height, (i + 0.5) * wide, height + 0.1]);
    if (i > 0) trace(wall, side, 'log', 0.016, [i * wide, 0, i * wide, height], 0.66);
  }
  model.blocks.push(wall);
}

/** A bowl of iron on three legs with a fire in it. */
function brazier(model: Model, x: number, y: number, z: number = 0, size: number = 0.8): void {
  model.blocks.push(round('iron', x, y, z, z + 0.16, 0.035, 0.035, 5), round('iron', x, y, z + 0.16, z + 0.27, 0.07, 0.14, 8, 'fire'));
  model.fires.push([x, y, z + 0.27, size]);
}

/** A ring of stones with a fire in it. */
function firePit(model: Model, x: number, y: number, size: number = 1): void {
  model.blocks.push(round('stoneDark', x, y, 0, 0.09, 0.2, 0.17, 8, 'iron'));
  model.fires.push([x, y, 0.09, size]);
}

/** A straw man on a post, to practice on. */
function dummy(model: Model, x: number, y: number): void {
  model.blocks.push(
    box('timber', [x - 0.025, y - 0.025, 0], [x + 0.025, y + 0.025, 0.62]),
    wire('timber', 0.04, [[x - 0.14, y + 0.14, 0.47], [x + 0.14, y - 0.14, 0.47]]),
    round('hay', x, y, 0.26, 0.52, 0.1, 0.09, 6),
    round('hay', x, y, 0.56, 0.7, 0.065, 0.05, 6),
    panel('main', [[x - 0.07, y + 0.07, 0.3], [x + 0.07, y - 0.07, 0.3], [x + 0.07, y - 0.07, 0.42], [x - 0.07, y + 0.07, 0.42]], 1.2),
  );
}

/** Spears that lean on a rail. */
function spearRack(model: Model, x: number, y: number, long: number = 0.6): void {
  model.blocks.push(box('timber', [x, y - 0.02, 0], [x + 0.04, y + 0.02, 0.36]), box('timber', [x + long - 0.04, y - 0.02, 0], [x + long, y + 0.02, 0.36]), box('timber', [x, y - 0.015, 0.3], [x + long, y + 0.015, 0.34]));
  for (let at = 0.1; at < long - 0.05; at += 0.12) {
    model.blocks.push(wire('woodLight', 0.022, [[x + at, y + 0.12, 0], [x + at, y, 0.6]]), wire('steel', 0.04, [[x + at, y, 0.6], [x + at, y - 0.014, 0.69]]));
  }
}

/** A round target of straw on a stand, which faces the viewer. */
function target(model: Model, x: number, y: number): void {
  const disc = (material: Material, radius: number): Block =>
    panel(material, Array.from({ length: 10 }, (_, i): Vec => {
      const angle = (i / 10) * 2 * Math.PI;
      return [x + Math.cos(angle) * radius * 0.707, y - Math.cos(angle) * radius * 0.707, 0.42 + Math.sin(angle) * radius];
    }), 1.25);
  model.blocks.push(wire('timber', 0.035, [[x - 0.1, y - 0.1, 0], [x, y, 0.42]]), wire('timber', 0.035, [[x - 0.14, y + 0.14, 0], [x, y, 0.3]]), wire('timber', 0.035, [[x + 0.14, y - 0.14, 0], [x, y, 0.3]]));
  model.blocks.push(disc('hay', 0.2), disc('cloth', 0.15), disc('main', 0.09), disc('cloth', 0.035));
}

/** A well with a small roof. */
function well(model: Model, x: number, y: number, style: Style): void {
  const ring = round('stone', x, y, 0, 0.2, 0.19, 0.19, 8, 'water');
  hoop(ring, 0.1, 'stone', 0.013, 0.8);
  model.blocks.push(ring, box('timber', [x - 0.2, y - 0.02, 0], [x - 0.16, y + 0.02, 0.56]), box('timber', [x + 0.16, y - 0.02, 0], [x + 0.2, y + 0.02, 0.56]));
  const top = hip(style.roof, x - 0.2, y - 0.12, x + 0.2, y + 0.12, 0.56, 0.2, 0.07, 0.2);
  courses(top, 2, 0, 0.78);
  model.blocks.push(top);
}

/** A market stall: a counter with goods on it under a striped cloth. */
function stall(model: Model, x: number, y: number, wide: number, deep: number, goods: readonly Material[]): void {
  const back = 0.66;
  const front = 0.46;
  for (const [px, py, tall] of [[x, y, back], [x + wide, y, back], [x, y + deep, front], [x + wide, y + deep, front]] as const) {
    model.blocks.push(box('timber', [px - 0.02, py - 0.02, 0], [px + 0.02, py + 0.02, tall]));
  }
  const counter = box('wood', [x + 0.04, y + deep * 0.35, 0], [x + wide - 0.04, y + deep - 0.04, 0.22], 'woodLight');
  dress(counter, 'south', 'plank', wide - 0.08, 0.22);
  model.blocks.push(counter);
  goods.forEach((material, at) => {
    const gx = x + 0.08 + (at * (wide - 0.16)) / goods.length;
    model.blocks.push(box(material, [gx, y + deep * 0.5, 0.22], [gx + (wide - 0.24) / goods.length, y + deep - 0.1, 0.29]));
  });
  const stripes = Math.max(3, Math.round(wide / 0.14));
  for (let stripe = 0; stripe < stripes; stripe += 1) {
    const x0 = x - 0.05 + ((wide + 0.1) * stripe) / stripes;
    const x1 = x - 0.05 + ((wide + 0.1) * (stripe + 1)) / stripes;
    model.blocks.push(panel(stripe % 2 === 0 ? 'main' : 'cloth', [[x0, y - 0.04, back + 0.02], [x0, y + deep + 0.1, front - 0.02], [x1, y + deep + 0.1, front - 0.02], [x1, y - 0.04, back + 0.02]]));
  }
}

/** A horse that stands still and looks east. */
function horse(model: Model, x: number, y: number): void {
  for (const [dx, dy] of [[0.02, 0.01], [0.02, 0.11], [0.36, 0.01], [0.36, 0.11]] as const) model.blocks.push(box('mountDark', [x + dx, y + dy, 0], [x + dx + 0.05, y + dy + 0.05, 0.22]));
  model.blocks.push(
    box('mount', [x, y, 0.2], [x + 0.44, y + 0.17, 0.4]),
    wire('mountDark', 0.03, [[x, y + 0.085, 0.38], [x - 0.07, y + 0.085, 0.16]]),
    box('mount', [x + 0.36, y + 0.035, 0.36], [x + 0.46, y + 0.135, 0.6]),
    box('mount', [x + 0.42, y + 0.045, 0.5], [x + 0.6, y + 0.125, 0.6]),
    box('mountDark', [x + 0.34, y + 0.07, 0.4], [x + 0.38, y + 0.1, 0.63]),
  );
}

/** A gallery of wood that hangs around the top of a keep, with slits for those who shoot from it. `trim` is the strip along its foot. */
function gallery(model: Model, x0: number, y0: number, x1: number, y1: number, z: number, trim: Material): void {
  const height = 0.32;
  const wall = box('wood', [x0, y0, z], [x1, y1, z + height], 'woodDark');
  for (const side of SIDES) {
    const length = side === 'south' ? x1 - x0 : y1 - y0;
    dress(wall, side, 'plank', length, height);
    patch(wall, side, trim, 0, 0, length, 0.07);
    for (let at = 1; at < 5; at += 1) slit(wall, side, (length * at) / 5, 0.12, 0.14);
  }
  model.blocks.push(wall);
}

// ---------------------------------------------------------------------------
// The buildings

type Maker = (model: Model, era: number, level: number) => void;

const MAKERS: Record<BuildingType, Maker> = {
  /** The heart of the clan: a hall of logs at first, a castle with a beacon at last. Level 2 gives its keep a gallery to shoot from, level 3 a high turret and fires at the gate. */
  hold(model, era, level) {
    const style = STYLES[era]!;
    if (era === 0) {
      // A long hall under a steep roof of straw, with a fire before its door.
      const hall = house(model, style, 'log', 0.4, 0.7, 2.3, 2.3, 0.72, 1.08, 'x');
      door(hall.walls, 'east', 0.8, 0.4, 0.56);
      patch(hall.walls, 'east', 'main', 0.52, 0.56, 1.08, 0.66);
      opening(hall.walls, 'south', 0.45, 0.3, 0.2, 0.2, false);
      opening(hall.walls, 'south', 1.25, 0.3, 0.2, 0.2, false);
      // The clan's cloth under the ridge, and crossed beams over it.
      shape(hall.roof, 'east', 'main', [0.62, 0.42, 0.98, 0.42, 0.8, 0.86]);
      model.blocks.push(wire('timber', 0.05, [[2.42, 1.62, 1.6], [2.42, 1.3, 2.08]]), wire('timber', 0.05, [[2.42, 1.38, 1.6], [2.42, 1.7, 2.08]]));
      palisade(model, 0.15, 0.2, 2.85, 0.2, 0.42);
      palisade(model, 0.15, 0.2, 0.15, 2.85, 0.42);
      firePit(model, 2.68, 1.5, 1.1);
      woodpile(model, 0.55, 2.5);
      barrel(model, 1.25, 2.55);
      standard(model, 2.55, 2.55, 1.25);
      return;
    }
    if (era === 1) {
      // A hall of timber frames with a porch, a chimney and a small lantern tower on the ridge.
      const hall = house(model, style, 'frame', 0.3, 0.5, 2.7, 1.8, 0.95, 0.9, 'x');
      opening(hall.walls, 'south', 0.3, 0.42, 0.22, 0.26, false);
      opening(hall.walls, 'south', 1.88, 0.42, 0.22, 0.26, false);
      opening(hall.walls, 'east', 0.36, 0.42, 0.22, 0.26, false);
      opening(hall.walls, 'east', 0.78, 0.42, 0.22, 0.26, false);
      shape(hall.roof, 'east', 'main', [0.5, 0.36, 0.8, 0.36, 0.65, 0.7]);
      chimney(model, 0.5, 0.72, 1.3, 2.15, 0.24);
      const lantern = box('plaster', [1.72, 1.02, 1.74], [1.98, 1.28, 2.02]);
      for (const side of SIDES) patch(lantern, side, 'night', 0.06, 0.06, 0.2, 0.22, { tone: 1.5 });
      const spire = hip('main', 1.72, 1.02, 1.98, 1.28, 2.02, 0.34, 0.06);
      model.blocks.push(lantern, spire);
      const porch = house(model, style, 'frame', 1.05, 1.8, 1.85, 2.5, 0.8, 0.6, 'y');
      door(porch.walls, 'south', 0.4, 0.38, 0.6);
      shape(porch.roof, 'south', 'main', [0.26, 0.2, 0.54, 0.2, 0.4, 0.46]);
      model.blocks.push(box('stone', [1.15, 2.5, 0], [1.75, 2.62, 0.06]));
      pennant(model, 1.85, 1.15, 2.3, 2.85);
      brazier(model, 2.3, 2.45);
      brazier(model, 0.7, 2.45);
      barrel(model, 2.5, 2.05);
      fence(model, 0.2, 2.8, 0.95, 2.8);
      fence(model, 1.95, 2.8, 2.8, 2.8);
      return;
    }
    if (era === 2) {
      // A square keep of stone behind a hall with a slate roof.
      const keep = walls(model, 'stone', 0.85, 0.3, 0, 2.15, 1.5, 2.0);
      for (const side of SIDES) {
        slit(keep, side, 0.4, 1.2);
        slit(keep, side, 0.85, 1.2);
        slit(keep, side, 0.62, 1.6);
        patch(keep, side, 'stone', -0.03, 1.86, side === 'south' ? 1.33 : 1.23, 2.0, { tone: 0.84 });
      }
      if (level > 1) gallery(model, 0.72, 0.17, 2.28, 1.63, 1.66, 'main');
      battlements(model, 'stone', 0.82, 0.27, 2.18, 1.53, 2.0);
      model.blocks.push(box('stoneDark', [0.95, 0.4, 2.0], [2.05, 1.4, 2.03]));
      brazier(model, 1.5, 0.9, 2.03, 1.2);
      pennant(model, 1.02, 0.47, 2.0, 2.75);
      const hall = house(model, style, 'stone', 0.3, 1.5, 2.7, 2.5, 0.85, 0.72, 'x');
      door(hall.walls, 'south', 1.2, 0.44, 0.62, true);
      opening(hall.walls, 'south', 0.3, 0.38, 0.2, 0.26, true);
      opening(hall.walls, 'south', 1.9, 0.38, 0.2, 0.26, true);
      opening(hall.walls, 'east', 0.4, 0.38, 0.2, 0.26, true);
      patch(hall.walls, 'south', 'main', 0.72, 0.3, 0.86, 0.78);
      patch(hall.walls, 'south', 'main', 1.54, 0.3, 1.68, 0.78);
      chimney(model, 2.3, 1.62, 1.2, 1.95);
      model.blocks.push(box('stone', [1.1, 2.5, 0], [1.9, 2.66, 0.07]));
      brazier(model, 0.95, 2.72);
      brazier(model, 2.05, 2.72);
      return;
    }
    // A castle: a wall with four round towers around a high keep, and a beacon on top of that.
    const yard = walls(model, 'ashlar', 0.38, 0.38, 0, 2.62, 2.62, 1.0);
    door(yard, 'south', 1.12, 0.5, 0.7, true, 'night');
    for (let bar = 0.94; bar < 1.34; bar += 0.09) trace(yard, 'south', 'iron', 0.02, [bar, 0, bar, 0.62]);
    patch(yard, 'south', 'main', 0.52, 0.34, 0.7, 0.9);
    patch(yard, 'south', 'light', 0.57, 0.58, 0.65, 0.7);
    patch(yard, 'south', 'main', 1.54, 0.34, 1.72, 0.9);
    patch(yard, 'south', 'light', 1.59, 0.58, 1.67, 0.7);
    slit(yard, 'east', 0.7, 0.5);
    slit(yard, 'east', 1.54, 0.5);
    battlements(model, 'ashlar', 0.38, 0.38, 2.62, 2.62, 1.0);
    const keep = walls(model, 'ashlar', 0.98, 0.9, 1.0, 2.02, 1.9, 2.25);
    for (const side of SIDES) {
      opening(keep, side, 0.2, 0.55, 0.16, 0.26, true);
      opening(keep, side, 0.66, 0.55, 0.16, 0.26, true);
      patch(keep, side, 'ashlar', -0.03, 1.1, 1.07, 1.25, { tone: 0.84 });
    }
    if (level > 1) gallery(model, 0.85, 0.77, 2.15, 2.03, 1.9, level === 3 ? 'gold' : 'main');
    battlements(model, 'ashlar', 0.95, 0.87, 2.05, 1.93, 2.25);
    model.blocks.push(box('stoneDark', [1.08, 1.0, 2.25], [1.92, 1.8, 2.28]));
    if (level === 3) {
      const turret = round('ashlar', 1.24, 1.64, 2.28, 2.72, 0.2, 0.2, 8);
      hoop(turret, 2.64, 'gold', 0.05);
      const spire = round('main', 1.24, 1.64, 2.72, 3.12, 0.27, 0, 8);
      courses(spire, 3, 0, 0.82);
      model.blocks.push(turret, spire);
      pennant(model, 1.24, 1.64, 3.04, 3.38);
      brazier(model, 1.68, 1.2, 2.28, 1.4);
      brazier(model, 1.08, 2.8, 0, 1);
      brazier(model, 1.92, 2.8, 0, 1);
    } else {
      brazier(model, 1.5, 1.4, 2.28, 1.7);
    }
    for (const [cx, cy] of [[0.42, 0.42], [2.58, 0.42], [0.42, 2.58], [2.58, 2.58]] as const) roundTower(model, 'ashlar', cx, cy, 0.34, 1.55, 'main', true);
  },

  hut(model, era) {
    const style = STYLES[era]!;
    if (era === 0) {
      // A round hut of woven branches under a pointed roof of straw.
      const wall = round('hide', 1, 1, 0, 0.5, 0.62, 0.62, 8);
      hoop(wall, 0.17, 'hide', 0.016, 0.72);
      hoop(wall, 0.34, 'hide', 0.016, 0.72);
      // The way in is on the side that faces the viewer.
      const facing = wall.faces[0]!;
      const [a, b, , d] = facing.points as [Vec, Vec, Vec, Vec];
      const on = (u: number, v: number): Vec => [a[0] + (b[0] - a[0]) * u + (d[0] - a[0]) * v, a[1] + (b[1] - a[1]) * u + (d[1] - a[1]) * v, a[2] + (d[2] - a[2]) * v];
      wall.faces.push({ ...facing, material: 'night', tone: 1.3, points: [on(0.24, 0), on(0.76, 0), on(0.76, 0.84), on(0.24, 0.84)] });
      wall.faces.push({ ...facing, material: 'main', points: [on(0.24, 0.5), on(0.5, 0.84), on(0.24, 0.84)] });
      const cone = round('thatch', 1, 1, 0.42, 1.42, 0.86, 0, 8);
      courses(cone, 2, 6, 0.8, 0.022);
      model.blocks.push(wall, cone, round('main', 1, 1, 1.3, 1.48, 0.1, 0, 6));
      woodpile(model, 0.25, 1.62);
      return;
    }
    if (era < 3) {
      // A cottage with a chimney on its east wall.
      const home = house(model, style, style.house, 0.28, 0.5, 1.62, 1.5, era === 1 ? 0.62 : 0.72, 0.66, 'x');
      door(home.walls, 'south', 0.38, 0.26, 0.46, era === 2);
      opening(home.walls, 'south', 0.82, 0.28, 0.2, 0.2, era === 2, era === 2);
      opening(home.walls, 'east', 0.2, 0.28, 0.18, 0.2, era === 2);
      chimney(model, 1.62, 0.7, 0, 1.5, 0.22);
      barrel(model, 0.42, 1.72);
      if (era === 2) crate(model, 1.2, 1.62, 0.2);
      else fence(model, 0.75, 1.85, 1.75, 1.85);
      return;
    }
    // A town house of two floors; the upper one reaches out over the street.
    const lower = walls(model, 'ashlar', 0.34, 0.54, 0, 1.6, 1.46, 0.6);
    door(lower, 'south', 0.34, 0.26, 0.46, true);
    opening(lower, 'south', 0.76, 0.22, 0.22, 0.22, true);
    opening(lower, 'east', 0.36, 0.22, 0.2, 0.22, true);
    const upper = house(model, style, 'frame', 0.26, 0.46, 1.68, 1.54, 0.56, 0.78, 'x', 0.6);
    opening(upper.walls, 'south', 0.26, 0.16, 0.2, 0.24, true, true);
    opening(upper.walls, 'south', 0.92, 0.16, 0.2, 0.24, true, true);
    opening(upper.walls, 'east', 0.44, 0.16, 0.2, 0.24, true);
    chimney(model, 1.68, 0.72, 0, 2.0, 0.22);
    barrel(model, 0.42, 1.72);
    crate(model, 1.22, 1.62, 0.2);
  },

  storehouse(model, era) {
    const style = STYLES[era]!;
    if (era === 0) {
      // An open shed: a roof of straw on four posts, with the clan's goods under it.
      for (const [x, y] of [[0.35, 0.45], [1.65, 0.45], [0.35, 1.45], [1.65, 1.45]] as const) model.blocks.push(box('log', [x - 0.04, y - 0.04, 0], [x + 0.04, y + 0.04, 0.6]));
      crate(model, 0.5, 0.62, 0.26);
      crate(model, 0.82, 0.6, 0.24);
      crate(model, 0.62, 0.66, 0.2, 0.26);
      sack(model, 1.3, 0.85);
      sack(model, 1.42, 1.08);
      barrel(model, 0.6, 1.2);
      barrel(model, 0.86, 1.26);
      const top = roof(model, style, 'log', 0.3, 0.4, 1.7, 1.5, 0.6, 0.55, 'x', 0.14);
      shape(top, 'east', 'main', [0.4, 0.14, 0.7, 0.14, 0.55, 0.4]);
      sack(model, 1.72, 1.72);
      woodpile(model, 0.3, 1.66);
      return;
    }
    const barn = house(model, style, era === 1 ? 'plank' : style.strong, 0.26, 0.42, 1.66, 1.5, era === 3 ? 0.86 : 0.74, 0.62, 'x');
    // A wide door for carts.
    door(barn.walls, 'south', 0.7, 0.56, 0.54, era === 3);
    trace(barn.walls, 'south', 'iron', 0.022, [0.45, 0.16, 0.95, 0.16]);
    trace(barn.walls, 'south', 'iron', 0.022, [0.45, 0.38, 0.95, 0.38]);
    patch(barn.walls, 'east', 'main', 0.4, 0.3, 0.68, 0.6);
    patch(barn.walls, 'east', 'light', 0.48, 0.4, 0.6, 0.5);
    if (era >= 2) {
      // A beam under the ridge, with a rope, to lift sacks to the loft.
      shape(barn.roof, 'east', 'night', [0.44, 0.1, 0.64, 0.1, 0.64, 0.36, 0.44, 0.36], { tone: 1.4 });
      const top = (era === 3 ? 0.86 : 0.74) + 0.5;
      model.blocks.push(box('timber', [1.66, 0.93, top], [1.98, 0.99, top + 0.06]), wire('rope', 0.018, [[1.92, 0.96, top], [1.92, 0.96, 0.42]]));
      sack(model, 1.92, 0.96, 0.25);
    }
    if (era === 3) {
      for (const x of [0.2, 1.56]) model.blocks.push(box('ashlar', [x, 1.5, 0], [x + 0.16, 1.6, 0.6]));
    }
    barrel(model, 0.36, 1.72);
    barrel(model, 0.58, 1.78);
    crate(model, 1.3, 1.64, 0.24);
    crate(model, 1.56, 1.68, 0.2);
    sack(model, 1.86, 1.5);
  },

  /** Rows of crops in turned soil. A higher level has more and riper grain; a later era has a better fence. */
  field(model, era, level) {
    model.blocks.push(ground('soil', 0.1, 0.1, 1.9, 1.9));
    for (let row = 0; row < 6; row += 1) {
      const y = 0.24 + row * 0.27;
      const ripe = level === 3 || (level === 2 && row % 2 === 1);
      const tall = ripe ? 0.2 : level === 1 ? 0.08 : 0.12;
      const plants = box(ripe ? 'hay' : 'crop', [0.22, y, 0], [1.72, y + 0.14, tall], ripe ? 'thatch' : 'crop');
      for (let u = 0.1; u < 1.5; u += 0.1) trace(plants, 'south', ripe ? 'hay' : 'crop', 0.016, [u, 0, u, tall], 0.76);
      model.blocks.push(plants);
    }
    if (era === 0) {
      for (const [x, y] of [[0.1, 0.1], [1.9, 0.1], [0.1, 1.9], [1.9, 1.9]] as const) model.blocks.push(box('log', [x - 0.04, y - 0.04, 0], [x + 0.04, y + 0.04, 0.26]));
    } else if (era < 3) {
      fence(model, 0.08, 0.08, 1.92, 0.08);
      fence(model, 0.08, 0.08, 0.08, 1.92);
      if (era === 2) {
        fence(model, 0.08, 1.92, 1.92, 1.92);
        fence(model, 1.92, 0.08, 1.92, 1.92);
      }
    } else {
      // A low wall of stones around it.
      for (const [x0, y0, x1, y1] of [[0.04, 0.04, 1.96, 0.12], [0.04, 0.12, 0.12, 1.88], [0.04, 1.88, 1.96, 1.96], [1.88, 0.12, 1.96, 1.88]] as const) {
        const wall = box('ashlar', [x0, y0, 0], [x1, y1, 0.16]);
        for (const side of SIDES) dress(wall, side, 'stone', side === 'south' ? x1 - x0 : y1 - y0, 0.16);
        model.blocks.push(wall);
      }
    }
    if (era >= 1) {
      // A straw man in the clan's color keeps the birds away.
      model.blocks.push(
        box('timber', [1.58, 0.36, 0], [1.62, 0.4, 0.66]),
        wire('timber', 0.035, [[1.44, 0.54, 0.5], [1.76, 0.22, 0.5]]),
        panel('main', [[1.5, 0.48, 0.52], [1.7, 0.28, 0.52], [1.67, 0.31, 0.26], [1.53, 0.45, 0.26]], 1.25),
        round('hay', 1.6, 0.38, 0.6, 0.74, 0.07, 0.05, 6),
      );
    }
    if (level === 3) haystack(model, 1.62, 1.6, 0.2);
  },

  /** A timbered way into a mound of rock, with a cart of ore on its rails. */
  mine(model, era) {
    const hill = round('rock', 0.92, 0.8, 0, 0.82, 0.78, 0.42, 7, 'rockLight');
    hoop(hill, 0.3, 'rock', 0.014, 0.8);
    hoop(hill, 0.58, 'rock', 0.014, 0.8);
    model.blocks.push(hill, round('rock', 0.42, 1.2, 0, 0.42, 0.36, 0.2, 6, 'rockLight'), round('rock', 1.6, 0.62, 0, 0.36, 0.3, 0.16, 6, 'rockLight'));
    const frame: Material = era === 3 ? 'ashlar' : 'timber';
    const mouth = box('night', [0.82, 1.2, 0], [1.3, 1.5, 0.5], 'rock');
    patch(mouth, 'south', 'night', 0, 0, 0.48, 0.5, { tone: 0.6 });
    patch(mouth, 'east', 'rock', 0, 0, 0.3, 0.5);
    model.blocks.push(mouth, box(frame, [0.76, 1.46, 0], [0.84, 1.56, 0.56]), box(frame, [1.28, 1.46, 0], [1.36, 1.56, 0.56]), box(frame, [0.72, 1.46, 0.52], [1.4, 1.56, 0.62]));
    model.blocks.push(panel('main', [[0.96, 1.57, 0.62], [1.16, 1.57, 0.62], [1.06, 1.57, 0.46]], 1.2));
    // Rails, and a cart with ore.
    model.blocks.push(wire('iron', 0.02, [[0.96, 1.5, 0.01], [0.96, 1.98, 0.01]]), wire('iron', 0.02, [[1.16, 1.5, 0.01], [1.16, 1.98, 0.01]]));
    for (let tie = 1.58; tie < 1.98; tie += 0.1) model.blocks.push(wire('timber', 0.03, [[0.92, tie, 0.01], [1.2, tie, 0.01]]));
    model.blocks.push(box('wood', [0.92, 1.68, 0.06], [1.2, 1.94, 0.24], 'ore'));
    for (const [x, y] of [[0.97, 1.74], [1.08, 1.82], [1.02, 1.86]] as const) model.blocks.push(round('ore', x, y, 0.24, 0.31, 0.055, 0.02, 5));
    for (const [x, y, r] of [[1.62, 1.5, 0.13], [1.78, 1.66, 0.1], [1.56, 1.72, 0.09]] as const) model.blocks.push(round(r > 0.1 ? 'rock' : 'ore', x, y, 0, r * 1.2, r, r * 0.35, 6, 'rockLight'));
    crate(model, 0.3, 1.62, 0.22);
    if (era === 3) {
      pennant(model, 0.74, 0.62, 0.8, 1.45);
      brazier(model, 1.5, 1.34, 0, 0.6);
    }
  },

  /** Barracks: a yard to train in, behind stakes at first and under a tower later. Level 2 brings more to practice on, level 3 a second tower. */
  musterYard(model, era, level) {
    const style = STYLES[era]!;
    if (era === 0) {
      palisade(model, 0.15, 0.2, 2.85, 0.2);
      palisade(model, 0.15, 0.2, 0.15, 2.85);
      // A tent of hides.
      const tent = hip('hide', 0.45, 0.5, 1.55, 1.6, 0, 0.92, 0);
      courses(tent, 2, 0, 0.8);
      model.blocks.push(tent, panel('night', [[0.86, 1.61, 0], [1.14, 1.61, 0], [1, 1.61, 0.4]]), round('main', 1, 1.05, 0.84, 1.04, 0.09, 0, 6));
      dummy(model, 2.2, 1.0);
      spearRack(model, 0.5, 2.35);
      firePit(model, 2.05, 2.2, 0.8);
      standard(model, 2.6, 0.55, 1.2);
      return;
    }
    // A hall for the fighters, and from the Forge Era a tower at its west end.
    const west = era >= 2 ? 1.02 : 0.3;
    const hall = house(model, style, era === 1 ? 'frame' : style.strong, west, 0.3, 2.7, 1.32, 0.8, 0.66, 'x');
    const long = 2.7 - west;
    door(hall.walls, 'south', long * 0.5, 0.36, 0.56, era >= 2);
    opening(hall.walls, 'south', long * 0.14, 0.36, 0.2, 0.22, style.rich);
    opening(hall.walls, 'south', long * 0.86 - 0.2, 0.36, 0.2, 0.22, style.rich);
    patch(hall.walls, 'east', 'main', 0.36, 0.26, 0.66, 0.66);
    patch(hall.walls, 'east', 'light', 0.45, 0.4, 0.57, 0.54);
    if (era >= 2) {
      const tower = walls(model, style.strong, 0.28, 0.28, 0, 1.02, 1.02, 1.55);
      for (const side of SIDES) {
        slit(tower, side, 0.37, 0.95);
        patch(tower, side, WALL[style.strong], -0.03, 1.42, 0.77, 1.55, { tone: 0.84 });
      }
      battlements(model, WALL[style.strong], 0.25, 0.25, 1.05, 1.05, 1.55);
      if (era === 3) {
        const spire = hip('main', 0.38, 0.38, 0.92, 0.92, 1.55, 0.6, 0.02);
        courses(spire, 3, 0, 0.82);
        model.blocks.push(spire);
        pennant(model, 0.65, 0.65, 2.1, 2.7);
      } else {
        pennant(model, 0.4, 0.4, 1.55, 2.3);
      }
    }
    dummy(model, 0.75, 1.95);
    spearRack(model, 1.3, 2.62);
    if (era >= 2) target(model, 2.35, 2.1);
    else dummy(model, 2.3, 2.0);
    if (level > 1 && era >= 2) {
      target(model, 1.75, 1.8);
      dummy(model, 1.25, 2.1);
      spearRack(model, 0.4, 2.5);
    }
    if (level === 3 && era >= 2) {
      // It stands on the east end of the hall, with shields of gold on it.
      const turret = walls(model, style.strong, 2.12, 0.42, 0.8, 2.74, 1.2, 1.75);
      for (const side of SIDES) {
        const middle = side === 'south' ? 0.31 : 0.39;
        slit(turret, side, middle - 0.2, 0.62);
        slit(turret, side, middle + 0.2, 0.62);
        patch(turret, side, 'gold', middle - 0.1, 0.56, middle + 0.1, 0.8);
        patch(turret, side, 'main', middle - 0.07, 0.59, middle + 0.07, 0.77);
      }
      battlements(model, WALL[style.strong], 2.09, 0.39, 2.77, 1.23, 1.75);
      pennant(model, 2.43, 0.8, 1.75, 2.45);
    }
    if (era === 3) {
      // A low wall with a gate around the yard.
      for (const [x0, y0, x1, y1] of [[0.12, 2.76, 1.05, 2.88], [1.95, 2.76, 2.88, 2.88], [2.76, 1.5, 2.88, 2.76]] as const) {
        const wall = box('ashlar', [x0, y0, 0], [x1, y1, 0.34]);
        for (const side of SIDES) dress(wall, side, 'ashlar', side === 'south' ? x1 - x0 : y1 - y0, 0.34);
        model.blocks.push(wall);
      }
      brazier(model, 1.12, 2.82);
      brazier(model, 1.88, 2.82);
    } else {
      fence(model, 0.15, 2.85, 1.05, 2.85);
      fence(model, 1.95, 2.85, 2.85, 2.85);
      standard(model, 0.3, 2.5, 1.15);
    }
  },

  /** A tower that shoots. Level 2 gives it a roof and a flag, level 3 a signal fire. */
  watchtower(model, era, level) {
    const style = STYLES[era]!;
    const tall = 1.25 + 0.2 * (level - 1);
    if (era === 3) {
      roundTower(model, 'ashlar', 0.5, 0.5, 0.32, tall + 0.2, level > 1 ? 'main' : null, level > 1);
      if (level === 3) {
        brazier(model, 0.86, 0.86, 0, 0.7);
        brazier(model, 0.14, 0.86, 0, 0.7);
      }
      return;
    }
    if (era <= 1) {
      // Four legs of timber with braces between them.
      for (const [x, y] of [[0.22, 0.22], [0.78, 0.22], [0.22, 0.78], [0.78, 0.78]] as const) model.blocks.push(box('timber', [x - 0.04, y - 0.04, 0], [x + 0.04, y + 0.04, tall]));
      model.blocks.push(wire('timber', 0.035, [[0.22, 0.78, 0.05], [0.78, 0.78, tall - 0.1]]), wire('timber', 0.035, [[0.78, 0.78, 0.05], [0.22, 0.78, tall - 0.1]]));
      model.blocks.push(wire('timber', 0.035, [[0.78, 0.78, 0.05], [0.78, 0.22, tall - 0.1]]), wire('timber', 0.035, [[0.78, 0.22, 0.05], [0.78, 0.78, tall - 0.1]]));
    } else {
      const shaft = walls(model, 'stone', 0.2, 0.2, 0, 0.8, 0.8, tall);
      slit(shaft, 'south', 0.3, tall * 0.5);
      slit(shaft, 'east', 0.3, tall * 0.5);
      door(shaft, 'south', 0.3, 0.2, 0.34, true);
    }
    // The platform, with a rail around it.
    model.blocks.push(box(era <= 1 ? 'wood' : 'timber', [0.08, 0.08, tall], [0.92, 0.92, tall + 0.08]));
    const rail = box('wood', [0.08, 0.08, tall + 0.08], [0.92, 0.92, tall + 0.34], 'woodDark');
    for (const side of SIDES) {
      dress(rail, side, 'plank', 0.84, 0.26);
      patch(rail, side, 'main', 0.27, 0.04, 0.57, 0.22);
    }
    model.blocks.push(rail);
    if (level > 1) {
      for (const [x, y] of [[0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]] as const) model.blocks.push(box('timber', [x - 0.03, y - 0.03, tall + 0.34], [x + 0.03, y + 0.03, tall + 0.62]));
      const top = hip(style.roof, 0.1, 0.1, 0.9, 0.9, tall + 0.62, 0.42, 0.1);
      if (style.straw) courses(top, 1, 8, 0.8, 0.022);
      else courses(top, 3, 0, 0.76);
      model.blocks.push(top);
      pennant(model, 0.5, 0.5, tall + 1.0, tall + 1.5);
    }
    if (level === 3) brazier(model, 0.9, 0.9, 0, 0.7);
  },

  /** A forge under a roof, with a high chimney and an anvil outside. */
  smithy(model, era) {
    const style = STYLES[era]!;
    const forge = house(model, style, era === 1 ? 'plank' : style.strong, 0.3, 0.34, 1.34, 1.46, 0.7, 0.6, 'y');
    // The fire of the forge shines out of a wide arch.
    door(forge.walls, 'south', 0.52, 0.5, 0.56, true, 'fire');
    shape(forge.walls, 'south', 'fireLight', [0.38, 0, 0.66, 0, 0.66, 0.2, 0.52, 0.3, 0.38, 0.2], { glow: true });
    opening(forge.walls, 'east', 0.5, 0.3, 0.2, 0.2, true);
    shape(forge.roof, 'south', 'main', [0.38, 0.12, 0.66, 0.12, 0.52, 0.36]);
    chimney(model, 0.42, 0.42, 0.9, era === 1 ? 1.75 : 1.95, 0.3);
    if (era === 3) chimney(model, 0.95, 0.5, 0.9, 1.7, 0.22);
    // A lean-to on the east side keeps the rain off the anvil.
    for (const y of [0.62, 1.4]) model.blocks.push(box('timber', [1.74, y - 0.025, 0], [1.79, y + 0.025, 0.5]));
    model.blocks.push(box('log', [1.48, 1.08, 0], [1.66, 1.26, 0.16]), box('iron', [1.44, 1.1, 0.16], [1.7, 1.24, 0.24]), box('iron', [1.5, 1.12, 0.24], [1.76, 1.22, 0.3]));
    barrel(model, 1.56, 0.78);
    const awning = panel(style.roof, [[1.34, 0.52, 0.7], [1.84, 0.52, 0.5], [1.84, 1.5, 0.5], [1.34, 1.5, 0.7]]);
    model.blocks.push(awning);
    if (era >= 2) spearRack(model, 0.4, 1.76, 0.5);
    else woodpile(model, 0.4, 1.66);
    if (era === 3) crate(model, 1.2, 1.66, 0.2);
  },

  /** Stalls under striped cloths around a well, and later a market hall. */
  market(model, era) {
    const style = STYLES[era]!;
    if (era >= 2) model.blocks.push(ground('cobble', 0.1, 0.1, 2.9, 2.9));
    if (era === 1) {
      stall(model, 0.3, 0.3, 0.95, 0.6, ['food', 'crop', 'ore']);
      stall(model, 1.75, 0.3, 0.95, 0.6, ['cloth', 'food']);
    } else {
      // The hall where the clan's scales are kept.
      const hall = house(model, style, style.strong, 0.4, 0.3, 2.6, 1.15, 0.8, 0.62, 'x');
      for (const u of [0.38, 0.92, 1.46, 2.0]) door(hall.walls, 'south', u - 0.1, 0.34, 0.56, true, 'night');
      opening(hall.walls, 'east', 0.32, 0.34, 0.2, 0.24, true);
      shape(hall.roof, 'east', 'main', [0.3, 0.12, 0.55, 0.12, 0.42, 0.36]);
      if (era === 3) {
        const turret = box('ashlar', [1.34, 0.56, 1.36], [1.66, 0.88, 1.66]);
        for (const side of SIDES) patch(turret, side, 'cloth', 0.08, 0.06, 0.24, 0.22);
        const spire = hip('main', 1.34, 0.56, 1.66, 0.88, 1.66, 0.4, 0.06);
        model.blocks.push(turret, spire);
        pennant(model, 1.5, 0.72, 2.0, 2.5);
      }
    }
    stall(model, 0.25, 1.85, 0.95, 0.62, ['food', 'crop', 'food']);
    stall(model, 1.8, 1.85, 0.95, 0.62, ['ore', 'cloth']);
    well(model, 1.5, 1.6, style);
    barrel(model, 1.38, 2.5);
    crate(model, 1.5, 2.52, 0.2);
    sack(model, 0.32, 1.5);
    sack(model, 2.62, 1.5);
    if (era === 1) standard(model, 1.5, 0.75, 1.2);
  },

  /** A long house with a stall for each horse, and a paddock before it. */
  stable(model, era) {
    const style = STYLES[era]!;
    const hall = house(model, style, style.strong, 0.25, 0.3, 2.75, 1.38, 0.74, 0.6, 'x');
    for (const u of [0.22, 0.8, 1.38, 1.96]) {
      // The lower half of each door is shut; a horse looks out over two of them.
      patch(hall.walls, 'south', 'timber', u - 0.03, 0, u + 0.37, 0.59);
      patch(hall.walls, 'south', 'night', u, 0, u + 0.34, 0.56, { tone: 1.3 });
      patch(hall.walls, 'south', 'door', u, 0, u + 0.34, 0.28);
      trace(hall.walls, 'south', 'door', 0.014, [u, 0.28, u + 0.34, 0, u + 0.34, 0.28, u, 0], 0.62);
      if (u === 0.22 || u === 1.38) shape(hall.walls, 'south', 'mount', [u + 0.08, 0.28, u + 0.2, 0.28, u + 0.24, 0.4, u + 0.33, 0.36, u + 0.33, 0.45, u + 0.2, 0.52, u + 0.12, 0.5]);
    }
    patch(hall.walls, 'east', 'main', 0.36, 0.26, 0.72, 0.6);
    patch(hall.walls, 'east', 'light', 0.47, 0.37, 0.61, 0.49);
    shape(hall.roof, 'east', 'night', [0.44, 0.1, 0.64, 0.1, 0.64, 0.32, 0.44, 0.32], { tone: 1.4 });
    if (era === 3) {
      // A small tower for the doves that carry the clan's messages.
      const cote = box('ashlar', [0.5, 0.66, 1.3], [0.82, 0.98, 1.62]);
      for (const side of SIDES) patch(cote, side, 'night', 0.11, 0.1, 0.21, 0.24, { tone: 1.4 });
      const spire = hip('main', 0.5, 0.66, 0.82, 0.98, 1.62, 0.36, 0.06);
      model.blocks.push(cote, spire);
      pennant(model, 0.66, 0.82, 1.94, 2.4);
    }
    fence(model, 0.2, 1.6, 0.2, 2.8);
    fence(model, 0.2, 2.8, 2.8, 2.8);
    fence(model, 2.8, 1.6, 2.8, 2.8);
    horse(model, 1.5, 2.1);
    hayBale(model, 0.4, 1.75);
    hayBale(model, 0.44, 2.05, 0.3);
    haystack(model, 0.6, 2.5, 0.17);
    model.blocks.push(box('wood', [2.2, 1.66, 0], [2.66, 1.84, 0.14], 'water'));
  },

  /** A yard where cannons are built: a shed for the tools, timber, cannonballs, and a cannon that is not done yet. */
  siegeWorks(model, era) {
    const style = STYLES[era]!;
    model.blocks.push(ground('cobble', 0.1, 0.1, 2.9, 2.9));
    for (const [x, y] of [[0.36, 0.36], [1.84, 0.36], [0.36, 1.24], [1.84, 1.24]] as const) model.blocks.push(box('timber', [x - 0.045, y - 0.045, 0], [x + 0.045, y + 0.045, 0.85]));
    model.blocks.push(box('wood', [0.5, 0.5, 0], [1.3, 0.8, 0.26], 'woodLight'));
    model.blocks.push(box('iron', [0.6, 0.58, 0.26], [0.78, 0.7, 0.32]), box('steel', [0.95, 0.56, 0.26], [1.2, 0.62, 0.29]));
    barrel(model, 1.55, 0.6);
    const top = roof(model, style, 'plank', 0.3, 0.3, 1.9, 1.3, 0.85, 0.56, 'x', 0.14);
    shape(top, 'east', 'main', [0.36, 0.12, 0.64, 0.12, 0.5, 0.38]);
    // The cannon: a barrel on a carriage. One wheel is on, and the other one leans against the shed.
    const disc = (x: number, y: number, r: number): Vec[] => Array.from({ length: 12 }, (_, i): Vec => [x + Math.cos((i / 12) * 2 * Math.PI) * r, y, r + Math.sin((i / 12) * 2 * Math.PI) * r]);
    for (const y of [1.9, 2.24]) model.blocks.push(box('wood', [1.02, y - 0.05, 0.2], [2.1, y + 0.05, 0.36], 'woodLight'));
    model.blocks.push(box('timber', [1.1, 1.82, 0], [1.24, 2.32, 0.2]), box('timber', [1.82, 1.7, 0.2], [1.92, 2.4, 0.3]));
    model.blocks.push(box('iron', [1.12, 1.94, 0.38], [1.7, 2.2, 0.64]), box('iron', [1.7, 1.97, 0.41], [2.6, 2.17, 0.61]));
    model.blocks.push(box('main', [1.2, 1.92, 0.36], [1.28, 2.22, 0.66]), box('main', [1.68, 1.92, 0.36], [1.76, 2.22, 0.66]), box('gold', [2.6, 1.94, 0.38], [2.7, 2.2, 0.64]));
    model.blocks.push(panel('woodDark', disc(1.87, 2.42, 0.3)), panel('woodLight', disc(1.87, 2.43, 0.3).map(([x, y, z]): Vec => [1.87 + (x - 1.87) * 0.75, y, 0.3 + (z - 0.3) * 0.75])));
    model.blocks.push(panel('woodDark', disc(1.05, 1.42, 0.3)), panel('woodLight', disc(1.05, 1.43, 0.3).map(([x, y, z]): Vec => [1.05 + (x - 1.05) * 0.75, y, 0.3 + (z - 0.3) * 0.75])));
    // Timber to work with.
    for (const [y, z] of [[1.7, 0], [1.84, 0], [1.77, 0.11]] as const) model.blocks.push(box('woodLight', [0.25, y, z], [0.95, y + 0.12, z + 0.11], 'woodLight'));
    crate(model, 0.35, 2.45, 0.24);
    for (const [x, y, r] of [[2.3, 0.6, 0.1], [2.5, 0.72, 0.1], [2.38, 0.84, 0.1], [2.42, 0.7, 0.09]] as const) model.blocks.push(round('iron', x, y, r === 0.09 ? 0.14 : 0, (r === 0.09 ? 0.14 : 0) + r * 1.5, r, r * 0.5, 6, 'steel'));
    standard(model, 2.6, 2.62, 1.2);
  },
};

/**
 * The model of a building of a clan in `era`. A building that only comes with
 * a later era is shown in the style of that one.
 */
export function buildingModel(type: BuildingType, era: number, level: number): Model {
  const model: Model = { blocks: [], fires: [], smoke: [] };
  MAKERS[type](model, Math.min(LAST_ERA, Math.max(era, BUILDINGS[type].era)), level);
  return model;
}

/** No building is higher than this, in tiles. */
export const BUILDING_HEIGHT = 3.4;
/** No part of a building or of its shadow is further to the side of its middle than its size and this, in tiles on screen. */
export const BUILDING_SIDE = 2.5;

/** The parts of a look: the box around each one, and the planes of its sides as a direction and how far out the side is. */
const PARTS = new Map<string, Array<{ min: Vec; max: Vec; sides: Array<readonly [Vec, number]> }>>();

/**
 * Whether a building of this look has something at (x, y, z), measured from
 * the north-west corner of its ground. This finds the building under a finger,
 * which is wide: every part counts as a little larger than it is.
 */
export function isSolid(type: BuildingType, era: number, level: number, x: number, y: number, z: number): boolean {
  const key = `${type} ${era} ${level}`;
  let parts = PARTS.get(key);
  if (!parts) {
    parts = buildingModel(type, era, level)
      .blocks.filter((block) => !block.flat)
      .map(({ min, max, faces }) => ({
        min,
        max,
        sides: faces.map(({ normal, points: [corner] }) => [normal, normal[0] * corner![0] + normal[1] * corner![1] + normal[2] * corner![2]] as const),
      }));
    PARTS.set(key, parts);
  }
  const more = 0.06;
  return parts.some(
    ({ min, max, sides }) =>
      x > min[0] - more &&
      x < max[0] + more &&
      y > min[1] - more &&
      y < max[1] + more &&
      z > min[2] - more &&
      z < max[2] + more &&
      // A part has no dents: a point is in it when it is behind all of its sides. The box alone is too large around a roof.
      sides.every(([normal, out]) => normal[0] * x + normal[1] * y + normal[2] * z < out + more),
  );
}
