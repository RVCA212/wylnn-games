/**
 * Draws one frame of a match: land, buildings, units, effects, the fog over
 * what the player cannot see, and the minimap.
 *
 * Inside the frame there are two measures. Most things are drawn on the flat
 * picture of the map (see camera.ts), on which a tile is a diamond and what
 * stands on it rises straight up. Squares on the ground, such as the fog, are
 * drawn as on a map seen from straight above, on a canvas that `tilt` has turned.
 */
import {
  AlphaType,
  ClipOp,
  ColorType,
  FilterMode,
  MipmapMode,
  Skia,
  type SkCanvas,
  type SkImage,
} from '@shopify/react-native-skia';
import { BUILDINGS, UNITS } from '../sim/defs';
import { BERRIES, ORE, TREE, WATER } from '../sim/map';
import { isComplete, maxHp, type Building, type Unit } from '../sim/world';
import { destinations, knows, placementFits, ringed, type Effect, type Session } from '../ui/session';
import type { Brushes } from './brushes';
import { BUILDING_HEIGHT, BUILDING_SIDE } from './buildings';
import { DOWN, flatX, flatY, toWorld } from './camera';
import { drawFigure, startFigures } from './figures';
import { RISE } from './mesh';
import { FIGURE_REACH } from './models';
import { SHARP_ZOOM, buildingSprite, drawBody, yardPicture, type BuildingSprite, type Sprites } from './sprites';
import { drawAllStanding, drawGround, drawStanding, polygon, stands, tilt, type TerrainCache, type View } from './terrain';

export interface Art {
  brushes: Brushes;
  sprites: Sprites;
  terrain: TerrainCache;
  /** The fog image of the frame before this one: a new one means that the player may have seen more of the land. */
  fog?: SkImage | null;
}

// ---------------------------------------------------------------------------
// Images made from the state of the map

function imageFrom(pixels: Uint8Array, size: number): SkImage | null {
  return Skia.Image.MakeImage(
    { width: size, height: size, alphaType: AlphaType.Premul, colorType: ColorType.RGBA_8888 },
    Skia.Data.fromBytes(pixels),
    size * 4,
  );
}

/**
 * The fog as an image of one pixel per tile: nothing where the player sees,
 * a veil over what has been seen before, black over the rest. It is drawn
 * stretched and smoothed, which gives the fog soft edges.
 */
export function makeFogImage(session: Session, pixels: Uint8Array): SkImage | null {
  const { vision } = session;
  const size = session.world.size;
  for (let tile = 0; tile < size * size; tile += 1) {
    const alpha = vision.visible[tile] ? 0 : vision.explored[tile] ? 120 : 255;
    // Premultiplied near-black: (11, 16, 12) at full alpha.
    pixels[tile * 4] = (11 * alpha) >> 8;
    pixels[tile * 4 + 1] = (16 * alpha) >> 8;
    pixels[tile * 4 + 2] = (12 * alpha) >> 8;
    pixels[tile * 4 + 3] = alpha;
  }
  return imageFrom(pixels, size);
}

const MAP_COLORS: Record<number, [number, number, number]> = {
  0: [63, 108, 59],
  [WATER]: [46, 108, 140],
  [TREE]: [31, 77, 45],
  [BERRIES]: [219, 69, 128],
  [ORE]: [167, 172, 186],
};
const MAP_CLAN: Array<[number, number, number]> = [
  [255, 196, 64],
  [170, 132, 255],
  [110, 230, 250],
  [255, 84, 60],
];

/** The minimap as an image of one pixel per tile. */
export function makeMapImage(session: Session, pixels: Uint8Array): SkImage | null {
  const { world, vision, viewer } = session;
  const { size, terrain } = world;
  const put = (tile: number, color: [number, number, number], light: number) => {
    pixels[tile * 4] = color[0] * light;
    pixels[tile * 4 + 1] = color[1] * light;
    pixels[tile * 4 + 2] = color[2] * light;
    pixels[tile * 4 + 3] = 255;
  };
  for (let tile = 0; tile < size * size; tile += 1) {
    const light = vision.visible[tile] ? 1 : vision.explored[tile] ? 0.55 : 0;
    if (light === 0) put(tile, [11, 16, 12], 1);
    else put(tile, MAP_COLORS[terrain[tile]!] ?? MAP_COLORS[0]!, light);
  }
  for (const building of world.buildings) {
    if (!knows(session, building)) continue;
    const span = BUILDINGS[building.type].size;
    for (let y = building.ty; y < building.ty + span; y += 1) {
      for (let x = building.tx; x < building.tx + span; x += 1) put(y * size + x, MAP_CLAN[building.owner]!, 1);
    }
  }
  for (const unit of world.units) {
    const tile = Math.floor(unit.y) * size + Math.floor(unit.x);
    if (unit.owner === viewer || vision.visible[tile]) put(tile, MAP_CLAN[unit.owner]!, 1);
  }
  return imageFrom(pixels, size);
}

// ---------------------------------------------------------------------------
// The frame

/** The outline of the ground under `size` tiles along each side, on the flat picture of the map. */
const groundOf = (tx: number, ty: number, size: number, grow: number = 0) =>
  polygon([0, -2 * grow * DOWN, size + 2 * grow, size * DOWN, 0, 2 * (size + grow) * DOWN, -size - 2 * grow, size * DOWN], flatX(tx, ty), flatY(tx, ty));

function healthBar(canvas: SkCanvas, brushes: Brushes, x: number, y: number, width: number, share: number, site: boolean): void {
  const left = x - width / 2;
  canvas.drawLine(left - 0.02, y, left + width + 0.02, y, brushes.barBack);
  if (share > 0) canvas.drawLine(left, y, left + width * Math.min(1, share), y, site ? brushes.barSite : share > 0.35 ? brushes.barGood : brushes.barLow);
}

/** A flag whose pole stands on the map position (x, y). */
function drawFlag(canvas: SkCanvas, brushes: Brushes, x: number, y: number): void {
  const fx = flatX(x, y);
  const fy = flatY(x, y);
  canvas.drawOval(Skia.XYWHRect(fx - 0.16, fy - 0.16 * DOWN, 0.32, 0.32 * DOWN), brushes.shadow);
  canvas.drawLine(fx, fy, fx, fy - 0.9, brushes.rallyPole);
  canvas.drawPath(polygon([0, -0.92, 0.46, -0.74, 0, -0.56], fx, fy), brushes.rally);
}

/** A fire that stands on (x, y) of the flat picture. */
function drawFlame(canvas: SkCanvas, art: Art, x: number, y: number, size: number, time: number): void {
  const { brushes, sprites } = art;
  // Each fire flickers in its own time.
  const own = x * 3.1 + y * 1.7;
  const flicker = 0.5 * Math.sin(time * 11 + own) + 0.5 * Math.sin(time * 17.3 + own * 2.1);
  canvas.drawCircle(x, y - size * 0.14, size * 0.42, brushes.glow);
  canvas.save();
  canvas.translate(x + size * 0.02 * Math.sin(time * 7 + own), y);
  canvas.scale(size * (0.36 - 0.03 * flicker), size * (0.36 + 0.07 * flicker));
  canvas.drawPath(sprites.flame, brushes.flame);
  canvas.scale(0.55, 0.58 + 0.08 * Math.sin(time * 23 + own));
  canvas.drawPath(sprites.flame, brushes.flameCore);
  canvas.restore();
}

/** Smoke that rises from (x, y) of the flat picture and drifts with the wind. */
function drawSmoke(canvas: SkCanvas, brushes: Brushes, x: number, y: number, time: number, dark: boolean): void {
  for (let puff = 0; puff < 3; puff += 1) {
    const age = (time * 0.3 + puff / 3 + x * 0.37) % 1;
    brushes.smoke.setAlphaf((dark ? 0.55 : 0.42) * (1 - age) * Math.min(1, age * 6));
    canvas.drawCircle(x + 0.34 * age * age + 0.04 * Math.sin(time * 2 + puff * 2), y - 0.9 * age, 0.07 + 0.16 * age, brushes.smoke);
  }
}

function drawBuilding(canvas: SkCanvas, art: Art, session: Session, building: Building, sprite: BuildingSprite, sharp: boolean): void {
  const { brushes, sprites } = art;
  const size = BUILDINGS[building.type].size;
  const x = flatX(building.tx, building.ty);
  const y = flatY(building.tx, building.ty);
  // How far down the picture the west and the east corner of its ground are; the south one is twice as far.
  const side = size * DOWN;
  canvas.save();
  canvas.translate(x, y);
  if (isComplete(building)) {
    drawBody(canvas, sprites, sprite, sharp);
    for (const [fx, fy, large] of sprite.fires) drawFlame(canvas, art, fx, fy, large, session.time);
    for (const [sx, sy] of sprite.smoke) drawSmoke(canvas, brushes, sx, sy, session.time, false);
    // A building that has taken much damage burns.
    const health = building.hp / maxHp(building);
    if (health < 0.6) {
      const middle = side - sprite.top * 0.3;
      drawFlame(canvas, art, -size * 0.3, middle, 1.1 + size * 0.2, session.time);
      drawSmoke(canvas, brushes, -size * 0.3, middle - 0.4, session.time, true);
      if (health < 0.3) {
        drawFlame(canvas, art, size * 0.34, middle - 0.1, 0.9 + size * 0.2, session.time + 1.3);
        drawSmoke(canvas, brushes, size * 0.34, middle - 0.5, session.time + 1.3, true);
      }
    }
  } else {
    // A building site: the building rises from the ground behind a frame of poles.
    const tall = sprite.top + 2 * side;
    const done = tall * building.progress;
    canvas.save();
    canvas.clipRect(Skia.XYWHRect(-size - 1, 2 * side - done, 2 * size + 2, done + 0.5), ClipOp.Intersect, true);
    drawBody(canvas, sprites, sprite, sharp);
    canvas.restore();
    const high = Math.max(0.5, sprite.top * 0.7);
    const corners = [[0, 0], [-size, side], [size, side], [0, 2 * side]] as const;
    for (const [cx, cy] of corners) canvas.drawLine(cx, cy, cx, cy - high, brushes.scaffold);
    for (const level of [high * 0.5, high]) {
      canvas.drawLine(-size, side - level, 0, 2 * side - level, brushes.scaffold);
      canvas.drawLine(0, 2 * side - level, size, side - level, brushes.scaffold);
    }
    canvas.drawLine(-size, side, 0, 2 * side - high * 0.5, brushes.scaffold);
    canvas.drawLine(size, side, 0, 2 * side - high * 0.5, brushes.scaffold);
  }
  canvas.restore();
}

/** Blows, arrows and cannonballs are drawn this far above the ground, in tiles. */
const CHEST = 0.4;

function drawEffect(canvas: SkCanvas, brushes: Brushes, effect: Effect): void {
  if (effect.age < 0) return;
  const t = Math.min(1, effect.age / effect.life);
  const lift = CHEST * RISE;
  if (effect.kind === 'arrow') {
    // A short streak that flies from the shooter to the target, in a low arc.
    const from = Math.max(0, t - 0.25);
    const at = (share: number, pick: (x: number, y: number) => number) =>
      pick(effect.x0 + (effect.x1 - effect.x0) * share, effect.y0 + (effect.y1 - effect.y0) * share);
    const arc = (share: number) => lift + 0.5 * RISE * 4 * share * (1 - share);
    canvas.drawLine(at(from, flatX), at(from, flatY) - arc(from), at(t, flatX), at(t, flatY) - arc(t), brushes.arrow);
  } else if (effect.kind === 'ball') {
    // A ball in a low arc, with a thin trail of smoke, and its shadow on the ground.
    const { x0, y0, x1, y1 } = effect;
    const high = 0.12 * Math.hypot(x1 - x0, y1 - y0) * RISE;
    const at = (share: number): [number, number] => [x0 + (x1 - x0) * share, y0 + (y1 - y0) * share];
    const up = (share: number) => lift + high * 4 * share * (1 - share);
    for (let puff = 4; puff > 0; puff -= 1) {
      const share = t - puff * 0.07;
      if (share < 0) continue;
      brushes.smoke.setAlphaf(0.4 - puff * 0.08);
      canvas.drawCircle(flatX(...at(share)), flatY(...at(share)) - up(share), 0.05 + puff * 0.015, brushes.smoke);
    }
    const x = flatX(...at(t));
    const y = flatY(...at(t));
    canvas.drawOval(Skia.XYWHRect(x - 0.1, y - 0.1 * DOWN, 0.2, 0.2 * DOWN), brushes.shadow);
    canvas.drawCircle(x, y - up(t), 0.1, brushes.ball);
  } else if (effect.kind === 'blast') {
    // A flash that is over at once, and smoke that swells and rises. `x1` is how large it is, `y1` how high above the ground.
    const x = flatX(effect.x0, effect.y0);
    const y = flatY(effect.x0, effect.y0) - effect.y1 * RISE;
    const size = effect.x1 * Math.SQRT2;
    for (let puff = 0; puff < 6; puff += 1) {
      const angle = (puff / 6) * 2 * Math.PI + 0.4;
      const out = size * (0.25 + 0.55 * Math.sqrt(t));
      brushes.smoke.setAlphaf(0.6 * (1 - t));
      canvas.drawCircle(x + Math.cos(angle) * out, y + Math.sin(angle) * out * DOWN - size * 0.6 * t, size * (0.28 + 0.2 * t), brushes.smoke);
    }
    const flash = 1 - t / 0.35;
    if (flash > 0) {
      brushes.blast.setAlphaf(flash);
      brushes.blastCore.setAlphaf(flash);
      canvas.drawCircle(x, y, size * (0.75 - 0.2 * flash), brushes.blast);
      canvas.drawCircle(x, y, size * 0.45 * flash, brushes.blastCore);
    }
  } else if (effect.kind === 'slash') {
    const angle = Math.atan2(effect.y1 - effect.y0, effect.x1 - effect.x0);
    const sweep = angle - 0.9 + t * 1.8;
    brushes.slash.setAlphaf(1 - t);
    const x0 = effect.x1 - Math.cos(sweep) * 0.12;
    const y0 = effect.y1 - Math.sin(sweep) * 0.12;
    const x1 = effect.x1 + Math.cos(sweep) * 0.22;
    const y1 = effect.y1 + Math.sin(sweep) * 0.22;
    canvas.drawLine(flatX(x0, y0), flatY(x0, y0) - lift, flatX(x1, y1), flatY(x1, y1) - lift, brushes.slash);
  } else if (effect.kind === 'ping') {
    // A ring on the ground that grows.
    brushes.ping.setColor(Skia.Color(effect.tone === 1 ? '#F0554B' : effect.tone === 2 ? '#F2B33D' : '#FFFFFF'));
    brushes.ping.setAlphaf(1 - t);
    const wide = (0.15 + t * 0.4) * Math.SQRT2;
    canvas.drawOval(Skia.XYWHRect(flatX(effect.x0, effect.y0) - wide, flatY(effect.x0, effect.y0) - wide * DOWN, wide * 2, wide * 2 * DOWN), brushes.ping);
  } else {
    // Dust where something fell.
    brushes.dust.setAlphaf(0.7 * (1 - t));
    const wide = effect.x1 * (0.5 + t);
    const fx = flatX(effect.x0, effect.y0);
    const fy = flatY(effect.x0, effect.y0);
    canvas.drawOval(Skia.XYWHRect(fx - wide, fy - wide * DOWN - t * 0.3, wide * 2, wide * 2 * DOWN), brushes.dust);
    canvas.drawCircle(fx - wide * 0.5, fy - wide * 0.4 - t * 0.5, wide * 0.4, brushes.dust);
    canvas.drawCircle(fx + wide * 0.45, fy - wide * 0.3 - t * 0.6, wide * 0.34, brushes.dust);
  }
}

/** Tiles next to the one a unit is on whose tree can be in front of the unit, the nearest ones last. */
const IN_FRONT = [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2], [2, 2]] as const;

/**
 * Draws the whole frame onto `canvas`, which is `session.width` by
 * `session.height` points. `fog` and `map` are the images of the two
 * functions above.
 */
export function drawFrame(canvas: SkCanvas, art: Art, session: Session, fog: SkImage | null, map: SkImage | null): void {
  const { brushes, sprites, terrain } = art;
  const { world, vision, viewer, camera, width, height } = session;
  const size = world.size;
  canvas.drawRect(Skia.XYWHRect(0, 0, width, height), brushes.night);
  // From close by, buildings and trees are drawn as shapes, and from further off as their images.
  const sharp = camera.zoom > SHARP_ZOOM;

  const middleX = flatX(camera.x, camera.y);
  const middleY = flatY(camera.x, camera.y);
  const view: View = {
    left: middleX - width / 2 / camera.zoom,
    right: middleX + width / 2 / camera.zoom,
    top: middleY - height / 2 / camera.zoom,
    bottom: middleY + height / 2 / camera.zoom,
  };
  /** True when something that stands on the map position (x, y), and is at most `tall` high and `wide` to each side, can be on screen. */
  const inView = (x: number, y: number, wide: number, tall: number) =>
    flatX(x, y) > view.left - wide && flatX(x, y) < view.right + wide && flatY(x, y) > view.top - wide && flatY(x, y) < view.bottom + tall;

  canvas.save();
  canvas.translate(width / 2, height / 2);
  canvas.scale(camera.zoom, camera.zoom);
  canvas.translate(-middleX, -middleY);

  // What is on screen, with the picture of each building.
  const buildings: Array<{ building: Building; sprite: BuildingSprite }> = [];
  for (const building of world.buildings) {
    const span = BUILDINGS[building.type].size;
    if (!knows(session, building) || !inView(building.tx + span / 2, building.ty + span / 2, span + BUILDING_SIDE, BUILDING_HEIGHT * RISE + 2)) continue;
    buildings.push({ building, sprite: buildingSprite(sprites, building.owner, building.type, world.players[building.owner].era, building.level) });
  }
  const units = world.units.filter(
    (unit) => inView(unit.x, unit.y, FIGURE_REACH, FIGURE_REACH) && (unit.owner === viewer || vision.visible[Math.floor(unit.y) * size + Math.floor(unit.x)]),
  );

  // --- The ground, and what lies flat on it.
  canvas.save();
  tilt(canvas);
  canvas.drawRect(Skia.XYWHRect(0, 0, size, size), brushes.grass);
  canvas.restore();
  drawGround(canvas, terrain, world.terrain, view);
  for (const { building } of buildings) {
    const x = flatX(building.tx, building.ty);
    const y = flatY(building.tx, building.ty);
    canvas.translate(x, y);
    canvas.drawPicture(yardPicture(sprites, BUILDINGS[building.type].size, world.players[building.owner].era));
    canvas.translate(-x, -y);
  }

  for (const { building, sprite } of buildings) {
    if (!isComplete(building)) continue;
    const x = flatX(building.tx, building.ty);
    const y = flatY(building.tx, building.ty);
    canvas.translate(x, y);
    canvas.drawPath(sprite.shadow, brushes.shadow);
    canvas.translate(-x, -y);
  }
  const selected = buildings.find(({ building }) => building.id === session.selectedBuilding);
  if (selected) canvas.drawPath(groundOf(selected.building.tx, selected.building.ty, BUILDINGS[selected.building.type].size, 0.1), brushes.ringOwn);
  const rings = ringed(session);
  const placeOf = (unit: Unit) => ({ x: unit.px + (unit.x - unit.px) * session.blend, y: unit.py + (unit.y - unit.py) * session.blend });
  for (const unit of units) {
    if (!rings.has(unit.id)) continue;
    const { x, y } = placeOf(unit);
    const wide = (UNITS[unit.type].radius + 0.12) * Math.SQRT2;
    canvas.drawOval(Skia.XYWHRect(flatX(x, y) - wide, flatY(x, y) - wide * DOWN, wide * 2, wide * 2 * DOWN), brushes.ringOwn);
  }

  // --- What stands on the ground, from the back to the front.
  drawAllStanding(canvas, terrain, sprites.standing, sharp, world.terrain, vision.explored, view, art.fog !== fog);
  art.fog = fog;
  /** Draws again what stands on tile (x, y): it is in front of what was drawn just before. */
  const again = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const tile = y * size + x;
    if (stands(world.terrain[tile]!) && vision.explored[tile]) drawStanding(canvas, sprites.standing, sharp, world.terrain[tile]!, x, y);
  };
  const things: Array<{ depth: number; unit: Unit | null; at: number }> = [];
  // A building is in front of everything north and west of it: its depth is that of its middle.
  buildings.forEach(({ building }, at) => things.push({ depth: building.tx + building.ty + BUILDINGS[building.type].size, unit: null, at }));
  for (const unit of units) {
    const { x, y } = placeOf(unit);
    things.push({ depth: x + y, unit, at: 0 });
  }
  things.sort((a, b) => a.depth - b.depth);
  startFigures(sprites.figures);
  for (const { unit, at } of things) {
    if (unit) {
      const { x, y } = placeOf(unit);
      drawFigure(canvas, sprites.figures, unit, flatX(x, y), flatY(x, y), session.time, session.blend);
      for (const [dx, dy] of IN_FRONT) again(Math.floor(x) + dx, Math.floor(y) + dy);
    } else {
      const { building, sprite } = buildings[at]!;
      const span = BUILDINGS[building.type].size;
      drawBuilding(canvas, art, session, building, sprite, sharp);
      // The two rows of tiles before its south and its east side.
      for (let depth = span; depth <= 2 * span + 2; depth += 1) {
        for (let dx = Math.max(0, depth - span - 1); dx <= Math.min(span + 1, depth); dx += 1) {
          if (dx >= span || depth - dx >= span) again(building.tx + dx, building.ty + depth - dx);
        }
      }
    }
  }

  // Health, over everything that stands.
  for (const { building, sprite } of buildings) {
    const span = BUILDINGS[building.type].size;
    const full = maxHp(building);
    const x = flatX(building.tx, building.ty);
    const y = flatY(building.tx, building.ty) - Math.max(sprite.top * (isComplete(building) ? 1 : 0.7), 0.6) - 0.25;
    if (!isComplete(building)) healthBar(canvas, brushes, x, y, span * 0.8, building.progress, true);
    else if (building.hp < full || building === selected?.building) healthBar(canvas, brushes, x, y, span * 0.8, building.hp / full, false);
  }
  for (const unit of units) {
    const def = UNITS[unit.type];
    if (unit.hp >= unit.maxHp) continue;
    const { x, y } = placeOf(unit);
    healthBar(canvas, brushes, flatX(x, y), flatY(x, y) - def.tall * RISE - 0.16, 0.7, unit.hp / unit.maxHp, false);
  }

  for (const effect of session.effects) drawEffect(canvas, brushes, effect);

  // --- The fog lies on the ground.
  canvas.save();
  tilt(canvas);
  if (fog) {
    canvas.drawImageRectOptions(fog, Skia.XYWHRect(0, 0, size, size), Skia.XYWHRect(0, 0, size, size), FilterMode.Linear, MipmapMode.None, brushes.plain);
  }
  // Smoothed edges let a hair of grass show through at the rim of the map: paint over it.
  const rim = 1.5 / camera.zoom;
  canvas.drawRect(Skia.XYWHRect(-1, -1, size + 2, 1 + rim), brushes.night);
  canvas.drawRect(Skia.XYWHRect(-1, size - rim, size + 2, 1 + rim), brushes.night);
  canvas.drawRect(Skia.XYWHRect(-1, -1, 1 + rim, size + 2), brushes.night);
  canvas.drawRect(Skia.XYWHRect(size - rim, -1, 1 + rim, size + 2), brushes.night);
  canvas.restore();

  // Over the fog: units can be sent to land the player has not seen.
  if (selected && selected.building.rallyX >= 0) drawFlag(canvas, brushes, selected.building.rallyX, selected.building.rallyY);
  for (const { x, y } of destinations(session)) drawFlag(canvas, brushes, x, y);

  const placing = session.placing;
  if (placing) {
    const span = BUILDINGS[placing.type].size;
    const ground = groundOf(placing.tx, placing.ty, span);
    canvas.drawPath(ground, placementFits(session) ? brushes.ghostGood : brushes.ghostBad);
    canvas.drawPath(ground, brushes.ghostEdge);
    canvas.saveLayer(brushes.ghost);
    canvas.translate(flatX(placing.tx, placing.ty), flatY(placing.tx, placing.ty));
    drawBody(canvas, sprites, buildingSprite(sprites, viewer, placing.type, world.players[viewer].era, 1), sharp);
    canvas.restore();
  }
  canvas.restore();

  if (session.trail.length > 1) {
    const [first, ...rest] = session.trail;
    const line = Skia.PathBuilder.Make().moveTo(first!.x, first!.y);
    for (const point of rest) line.lineTo(point.x, point.y);
    // The fill closes the shape, as the end of the line will; the line itself is only where the finger went.
    const path = line.detach();
    canvas.drawPath(path, brushes.trailFill);
    canvas.drawPath(path, brushes.trail);
  }

  // The minimap shows the land from straight above, with a frame around the part of it that is on screen.
  const mini = session.minimap;
  if (map && mini.width > 0) {
    const area = Skia.XYWHRect(mini.x, mini.y, mini.width, mini.height);
    const scale = mini.width / size;
    canvas.drawRect(Skia.XYWHRect(mini.x - 3, mini.y - 3, mini.width + 6, mini.height + 6), brushes.mapBack);
    canvas.drawImageRectOptions(map, Skia.XYWHRect(0, 0, size, size), area, FilterMode.Nearest, MipmapMode.None, brushes.plain);
    canvas.save();
    canvas.clipRect(area, ClipOp.Intersect, true);
    const corners: number[] = [];
    for (const [sx, sy] of [[0, 0], [width, 0], [width, height], [0, height]] as const) {
      const corner = toWorld(camera, width, height, sx, sy);
      corners.push(mini.x + corner.x * scale, mini.y + corner.y * scale);
    }
    canvas.drawPath(polygon(corners), brushes.mapView);
    if (session.alarm) {
      // A ring that closes in on the place where the clan is under attack.
      const beat = (session.time * 1.6) % 1;
      brushes.mapAlarm.setAlphaf(0.35 + 0.65 * beat);
      canvas.drawCircle(mini.x + session.alarm.x * scale, mini.y + session.alarm.y * scale, 4 + (1 - beat) * 9, brushes.mapAlarm);
    }
    canvas.restore();
    canvas.drawRect(Skia.XYWHRect(mini.x - 1.5, mini.y - 1.5, mini.width + 3, mini.height + 3), brushes.mapFrame);
  }
}
