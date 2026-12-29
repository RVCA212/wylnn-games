/**
 * A match as the player sees and steers it: the camera, what is selected, the
 * building about to be placed, messages, and the short-lived effects on the
 * map. It turns gestures and button presses into commands for the rules in
 * `sim/`, and what happens in the match into sound and messages.
 *
 * Nothing here knows about React or Skia, so all of it can be tested.
 */
import { BUILDING_HEIGHT, isSolid } from '../draw/buildings';
import { DOWN, clampCamera, flatX, flatY, panBy, toWorld, zoomAt, type Camera } from '../draw/camera';
import { RISE } from '../draw/mesh';
import { MUZZLE, MUZZLE_HEIGHT, RECOIL } from '../draw/models';
import { findSite } from '../sim/ai';
import { buildingAt, canDeliver, canPlace, issue, orderForTap, type Command, type CommandResult } from '../sim/commands';
import {
  BLAST,
  BUILDINGS,
  CLAN_NAMES,
  ERA_ADVANCE,
  ERA_NAMES,
  HOLD,
  RESOURCES,
  TECHS,
  TICK_RATE,
  TRADE,
  UNITS,
  WORKPLACES,
  nextLevel,
  type BuildingType,
  type Cost,
  type Resource,
  type TechId,
  type UnitType,
} from '../sim/defs';
import { BERRIES, ORE, TREE, type Point } from '../sim/map';
import { step } from '../sim/step';
import { createVision, updateVision, type Vision } from '../sim/vision';
import { inMap, isComplete, maxHp, popLimit, queuedPopulation, tileAt, type Building, type GameEvent, type PlayerId, type Unit, type World } from '../sim/world';
import type { Gesture } from './gestures';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Something short-lived that is only there to be looked at. `age` and `life` are in seconds; below an age of 0 it is still to come. */
export interface Effect {
  kind: 'slash' | 'arrow' | 'ball' | 'blast' | 'ping' | 'fall';
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  age: number;
  life: number;
  /** For a ping: 0 walk, 1 attack, 2 work. */
  tone: number;
}

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'good' | 'bad';
  /** The value of `session.time` at which it goes away. */
  until: number;
  /** A place on the map the message is about; a tap on the message shows it. */
  at: { x: number; y: number } | null;
}

/** A moment the player should hear or feel. The screen picks the sound and the vibration. */
export type Cue =
  | 'select'
  | 'order'
  | 'attack'
  | 'place'
  | 'deny'
  | 'ready'
  | 'built'
  | 'upgrade'
  | 'era'
  | 'alarm'
  | 'hit'
  | 'shot'
  | 'cannon'
  | 'fall'
  | 'win'
  | 'lose';

/** A press on a button of the screen. */
export type Action =
  | { type: 'train'; unit: UnitType }
  | { type: 'research'; tech: TechId }
  | { type: 'advance' }
  | { type: 'upgrade' }
  | { type: 'trade'; give: Resource; get: Resource }
  | { type: 'menu'; menu: 'main' | 'build' }
  /** Choose a building from the build menu; it then has to be placed. */
  | { type: 'pick'; building: BuildingType }
  | { type: 'place' }
  | { type: 'cancelPlace' }
  | { type: 'stop' }
  /** Bring all settlers into the selected hold, or let them out again. */
  | { type: 'shelter' }
  | { type: 'release' }
  | { type: 'arm'; mode: 'rally' | 'attackMove' }
  | { type: 'demolish' }
  | { type: 'unqueue'; index: number }
  | { type: 'deselect' }
  /** Select the next settler that has nothing to do, and show it. */
  | { type: 'idle' }
  /** Select every fighter. */
  | { type: 'army' }
  /** Take the pencil, or put it back: the next drag on the map draws around units to select them. */
  | { type: 'pencil' }
  /** The player held a button down and its popup opened. */
  | { type: 'read' }
  | { type: 'look'; x: number; y: number };

export interface Session {
  world: World;
  vision: Vision;
  /** The player this screen belongs to. */
  viewer: PlayerId;
  camera: Camera;
  width: number;
  height: number;
  /** Where the minimap is on screen. */
  minimap: Rect;
  /** How far the current tick is done, 0 to 1: units are drawn between their last two positions. */
  blend: number;
  /** Seconds this screen has been running, for effects and messages. */
  time: number;
  selectedUnits: Set<number>;
  /** The id of the selected building, or 0. */
  selectedBuilding: number;
  effects: Effect[];
  /** A building the player is about to place: its type and top-left tile. */
  placing: { type: BuildingType; tx: number; ty: number } | null;
  /** The next drag on the map draws a line around units, in place of moving the map. */
  pencil: boolean;
  /** The line the player is drawing around units, in screen points; empty when there is none. */
  trail: Point[];
  /** What the next tap on the map does in place of a normal order. */
  armed: 'none' | 'rally' | 'attackMove';
  menu: 'main' | 'build';
  /** The player has never held a button down: a hint says what that does. */
  teachHold: boolean;
  toasts: Toast[];
  /**
   * Buildings of other clans the player has laid eyes on. Only these are
   * drawn: what another clan builds in the fog stays unknown until seen.
   */
  seen: Set<number>;
  /** Where the clan was last attacked; it blinks on the minimap until `until`. */
  alarm: { x: number; y: number; until: number } | null;
  /** Set when what the buttons and panels show may have changed. */
  dirty: boolean;
  /** Set when the fog or the minimap no longer shows the state of the match. */
  staleFog: boolean;
  staleMap: boolean;
  /** Resource tiles that ran out and have to be drawn again. */
  changedTiles: number[];
  cue: (cue: Cue) => void;

  // Bookkeeping.
  /** Seconds of play that have not become a tick yet. */
  debt: number;
  /** What the finger that is down now took hold of. */
  touch: 'map' | 'minimap' | 'ghost';
  grabX: number;
  grabY: number;
  lastTapUnit: number;
  lastTapTime: number;
  idleCursor: number;
  nextToastId: number;
  /** A second press on "Demolish" for this building before this time carries it out. */
  demolishId: number;
  demolishUntil: number;
  /** When each kind of sound was last played, so that a battle is not one long noise. */
  cueTimes: Partial<Record<Cue, number>>;
}

const TICK = 1 / TICK_RATE;
/** After a stall the match does not race to catch up. */
const MAX_TICKS_PER_FRAME = 3;
const START_ZOOM = 30;
/** How far above its ground the building that is being placed can be held, in tiles. */
const GHOST_TALL = 1.2;
/** A point one tile up is on screen over the ground this far to the north and to the west of it. */
const SHIFT = RISE / (2 * DOWN);
const TOAST_SECONDS = 3.5;
const MAX_TOASTS = 3;
const DOUBLE_TAP_SECONDS = 0.35;
/** The points of a drawn line are at least this far apart, in screen points. */
const TRAIL_STEP = 4;

export function createSession(world: World, explored: Uint8Array | null, cue: (cue: Cue) => void, viewer: PlayerId = 0): Session {
  const vision = createVision(world.size);
  if (explored && explored.length === vision.explored.length) vision.explored.set(explored);
  updateVision(world, viewer, vision);
  const base = world.bases[viewer];
  const seen = new Set<number>();
  // After loading: the player knows the buildings on land that has been explored.
  for (const building of world.buildings) {
    if (building.owner !== viewer && covers(world, building, vision.explored)) seen.add(building.id);
  }
  return {
    world,
    vision,
    viewer,
    seen,
    // The hold stands around the base tile: look at its middle.
    camera: { x: base.x + 0.5, y: base.y + 0.5, zoom: START_ZOOM },
    width: 1,
    height: 1,
    minimap: { x: 0, y: 0, width: 0, height: 0 },
    blend: 1,
    time: 0,
    selectedUnits: new Set(),
    selectedBuilding: 0,
    effects: [],
    placing: null,
    pencil: false,
    trail: [],
    armed: 'none',
    menu: 'main',
    teachHold: false,
    toasts: [],
    alarm: null,
    dirty: true,
    staleFog: true,
    staleMap: true,
    changedTiles: [],
    cue,
    debt: 0,
    touch: 'map',
    grabX: 0,
    grabY: 0,
    lastTapUnit: 0,
    lastTapTime: -10,
    idleCursor: 0,
    nextToastId: 1,
    demolishId: 0,
    demolishUntil: 0,
    cueTimes: {},
  };
}

/** Tells the session how large the screen is and where the minimap goes. */
export function layout(session: Session, width: number, height: number, minimap: Rect): void {
  session.width = width;
  session.height = height;
  session.minimap = minimap;
}

// ---------------------------------------------------------------------------
// Small helpers

/** True when one of the tiles under `building` is set in `tiles`. */
function covers(world: World, building: Building, tiles: Uint8Array): boolean {
  const size = BUILDINGS[building.type].size;
  for (let y = building.ty; y < building.ty + size; y += 1) {
    for (let x = building.tx; x < building.tx + size; x += 1) {
      if (tiles[y * world.size + x]) return true;
    }
  }
  return false;
}

/** Whether the player knows about a building: all of their own, and those of other clans they have seen. */
export function knows(session: Session, building: Building): boolean {
  return building.owner === session.viewer || session.seen.has(building.id) || session.world.winner !== -1;
}

export function toast(session: Session, text: string, tone: Toast['tone'] = 'info', at: Toast['at'] = null): void {
  const same = session.toasts.find((entry) => entry.text === text);
  if (same) {
    same.until = session.time + TOAST_SECONDS;
    same.at = at;
  } else {
    session.toasts.push({ id: session.nextToastId, text, tone, until: session.time + TOAST_SECONDS, at });
    session.nextToastId += 1;
    if (session.toasts.length > MAX_TOASTS) session.toasts.shift();
  }
  session.dirty = true;
}

/** Plays a cue, but not the same one twice within `gap` seconds. */
function cue(session: Session, name: Cue, gap: number = 0): void {
  const last = session.cueTimes[name];
  if (last !== undefined && session.time - last < gap) return;
  session.cueTimes[name] = session.time;
  session.cue(name);
}

function ping(session: Session, x: number, y: number, tone: number): void {
  session.effects.push({ kind: 'ping', x0: x, y0: y, x1: x, y1: y, age: 0, life: 0.45, tone });
}

export function onScreen(session: Session, x: number, y: number): boolean {
  const { camera, width, height } = session;
  return Math.abs(flatX(x - camera.x, y - camera.y)) < width / 2 / camera.zoom + 1 && Math.abs(flatY(x - camera.x, y - camera.y)) < height / 2 / camera.zoom + 1;
}

export function sees(session: Session, x: number, y: number): boolean {
  return inMap(session.world, Math.floor(x), Math.floor(y)) && session.vision.visible[tileAt(session.world, x, y)] === 1;
}

function lookAt(session: Session, x: number, y: number): void {
  session.camera.x = x;
  session.camera.y = y;
  clampCamera(session.camera, session.world.size);
}

function isFighter(unit: Unit): boolean {
  return UNITS[unit.type].cls !== 'worker';
}

export function selectedUnitList(session: Session): Unit[] {
  const units: Unit[] = [];
  for (const id of session.selectedUnits) {
    const unit = session.world.unitsById.get(id);
    if (unit) units.push(unit);
  }
  return units;
}

export function selectedBuildingOf(session: Session): Building | null {
  return session.world.buildingsById.get(session.selectedBuilding) ?? null;
}

function selectUnits(session: Session, units: readonly Unit[]): void {
  session.selectedUnits = new Set(units.map((unit) => unit.id));
  session.selectedBuilding = 0;
  session.menu = 'main';
  session.armed = 'none';
  session.pencil = false;
  session.placing = null;
  session.dirty = true;
}

function selectBuilding(session: Session, building: Building | null): void {
  session.selectedUnits = new Set();
  session.selectedBuilding = building ? building.id : 0;
  session.menu = 'main';
  session.armed = 'none';
  session.pencil = false;
  session.placing = null;
  session.dirty = true;
}

/** The first resource of `cost` the player does not have enough of, or null. */
export function missing(session: Session, cost: Cost): Resource | null {
  const stock = session.world.players[session.viewer].resources;
  for (const resource of RESOURCES) {
    if ((cost[resource] ?? 0) > stock[resource]) return resource;
  }
  return null;
}

/** What makes room for more people in the player's clan. */
function roomAdvice(session: Session): string {
  const { world, viewer } = session;
  const limit = popLimit(world, viewer);
  if (world.players[viewer].popCap < limit) return 'Build huts.';
  return limit < HOLD.popLimit[2] ? 'Upgrade the hold to level 3.' : 'Your clan is at its largest.';
}

/** Says why a command was refused. */
function explain(session: Session, result: CommandResult, cost: Cost, era: number, requires?: TechId): void {
  if (result.ok) return;
  const text = {
    resources: `Not enough ${missing(session, cost) ?? 'resources'}`,
    era: `Needs the ${ERA_NAMES[era] ?? 'next era'}`,
    blocked: 'Cannot build there',
    queue: 'Already in progress, or the queue is full',
    requires: requires ? `Needs ${TECHS[requires].name} first` : 'Not ready yet',
    invalid: 'Cannot do that',
  }[result.why];
  toast(session, text, 'bad');
  cue(session, 'deny');
}

/**
 * True when the building being placed fits where it is: open land, no other
 * building, and nothing the player has never seen.
 */
export function placementFits(session: Session): boolean {
  const placing = session.placing;
  if (!placing) return false;
  if (!canPlace(session.world, placing.type, placing.tx, placing.ty)) return false;
  const size = BUILDINGS[placing.type].size;
  for (let y = placing.ty; y < placing.ty + size; y += 1) {
    for (let x = placing.tx; x < placing.tx + size; x += 1) {
      if (!session.vision.explored[y * session.world.size + x]) return false;
    }
  }
  return true;
}

function moveGhost(session: Session, tx: number, ty: number): void {
  const placing = session.placing;
  if (!placing) return;
  const limit = session.world.size - BUILDINGS[placing.type].size;
  placing.tx = Math.min(limit, Math.max(0, Math.round(tx)));
  placing.ty = Math.min(limit, Math.max(0, Math.round(ty)));
}

// ---------------------------------------------------------------------------
// Time

/** Fire and smoke at the mouth of a cannon on (x0, y0), a ball that flies to (x1, y1), and a blast when it lands. */
function fireCannon(session: Session, x0: number, y0: number, x1: number, y1: number): void {
  const distance = Math.hypot(x1 - x0, y1 - y0);
  const share = distance > 0 ? Math.min(0.5, (MUZZLE - RECOIL) / distance) : 0;
  const mouth = { x0: x0 + (x1 - x0) * share, y0: y0 + (y1 - y0) * share };
  const flight = Math.max(0.1, distance / 24);
  session.effects.push(
    { kind: 'blast', ...mouth, x1: 0.35, y1: MUZZLE_HEIGHT, age: 0, life: 0.6, tone: 0 },
    { kind: 'ball', ...mouth, x1, y1, age: 0, life: flight, tone: 0 },
    { kind: 'blast', x0: x1, y0: y1, x1: BLAST.radius * 0.6, y1: 0.2, age: -flight, life: 0.8, tone: 0 },
  );
}

function onEvent(session: Session, event: GameEvent): void {
  const { viewer, world } = session;
  switch (event.type) {
    case 'trained':
      if (event.owner === viewer) cue(session, 'ready', 0.3);
      break;
    case 'built':
      if (event.owner === viewer) {
        const building = world.buildingsById.get(event.id);
        const half = BUILDINGS[event.building].size / 2;
        toast(session, `${BUILDINGS[event.building].name} complete`, 'good', building ? { x: building.tx + half, y: building.ty + half } : null);
        cue(session, 'built', 0.3);
      }
      break;
    case 'researched':
      if (event.owner === viewer) {
        toast(session, `${TECHS[event.tech].name} ready`, 'good');
        cue(session, 'upgrade');
      }
      break;
    case 'upgraded':
      if (event.owner === viewer) {
        const building = world.buildingsById.get(event.id);
        const half = BUILDINGS[event.building].size / 2;
        toast(session, `${BUILDINGS[event.building].name} is now level ${event.level}`, 'good', building ? { x: building.tx + half, y: building.ty + half } : null);
        cue(session, 'upgrade');
      }
      break;
    case 'era':
      if (event.owner === viewer) {
        toast(session, `Your clan has reached the ${ERA_NAMES[event.era]}`, 'good');
        cue(session, 'era');
      } else {
        toast(session, `The ${CLAN_NAMES[event.owner]} clan has reached the ${ERA_NAMES[event.era]}`, 'bad');
      }
      break;
    case 'strike':
      if (!sees(session, event.x1, event.y1) && !sees(session, event.x0, event.y0)) break;
      if (event.weapon === 'cannon') {
        fireCannon(session, event.x0, event.y0, event.x1, event.y1);
        if (onScreen(session, event.x0, event.y0) || onScreen(session, event.x1, event.y1)) cue(session, 'cannon', 0.14);
        break;
      }
      if (event.weapon === 'arrow') {
        const distance = Math.hypot(event.x1 - event.x0, event.y1 - event.y0);
        session.effects.push({ kind: 'arrow', x0: event.x0, y0: event.y0, x1: event.x1, y1: event.y1, age: 0, life: Math.max(0.1, distance / 22), tone: 0 });
      } else {
        session.effects.push({ kind: 'slash', x0: event.x0, y0: event.y0, x1: event.x1, y1: event.y1, age: 0, life: 0.2, tone: 0 });
      }
      if (onScreen(session, event.x1, event.y1)) cue(session, event.weapon === 'arrow' ? 'shot' : 'hit', 0.14);
      break;
    case 'death':
      if (event.owner !== viewer && !sees(session, event.x, event.y)) break;
      session.effects.push({ kind: 'fall', x0: event.x, y0: event.y, x1: event.building ? 1.3 : 0.4, y1: 0, age: 0, life: event.building ? 0.7 : 0.45, tone: 0 });
      if (event.building && onScreen(session, event.x, event.y)) cue(session, 'fall', 0.2);
      break;
    case 'attacked':
      if (event.owner === viewer) {
        session.alarm = { x: event.x, y: event.y, until: session.time + 6 };
        // No message for a fight the player is watching anyway.
        if (!onScreen(session, event.x, event.y)) {
          toast(session, 'Your clan is under attack', 'bad', { x: event.x, y: event.y });
          cue(session, 'alarm', 4);
        }
      }
      break;
    case 'tile':
      session.changedTiles.push(event.tile);
      break;
    case 'crowded':
      if (event.owner === viewer) toast(session, `No room for more people. ${roomAdvice(session)}`, 'bad');
      break;
    case 'fallen':
      toast(session, `The ${CLAN_NAMES[event.owner]} clan has fallen`, 'good');
      break;
    case 'over':
      cue(session, event.winner === viewer ? 'win' : 'lose');
      // The match is over: show all of the map.
      session.vision.explored.fill(1);
      session.vision.visible.fill(1);
      session.placing = null;
      session.trail = [];
      break;
  }
}

/** Forgets selected units and buildings that are gone. */
function prune(session: Session): void {
  for (const id of session.selectedUnits) {
    if (!session.world.unitsById.has(id)) {
      session.selectedUnits.delete(id);
      session.dirty = true;
    }
  }
  if (session.selectedBuilding !== 0 && !session.world.buildingsById.has(session.selectedBuilding)) {
    session.selectedBuilding = 0;
    session.dirty = true;
  }
  if (session.selectedUnits.size === 0 && session.selectedBuilding === 0 && (session.placing || session.menu !== 'main' || session.armed !== 'none')) {
    session.placing = null;
    session.menu = 'main';
    session.armed = 'none';
    session.dirty = true;
  }
}

/** Lets `dt` seconds pass: the match advances in whole ticks, effects and messages age. */
export function advance(session: Session, dt: number): void {
  session.time += dt;

  let kept = 0;
  for (const effect of session.effects) {
    effect.age += dt;
    if (effect.age < effect.life) {
      session.effects[kept] = effect;
      kept += 1;
    }
  }
  session.effects.length = kept;

  if (session.toasts.some((entry) => entry.until <= session.time)) {
    session.toasts = session.toasts.filter((entry) => entry.until > session.time);
    session.dirty = true;
  }
  if (session.alarm && session.alarm.until <= session.time) session.alarm = null;

  const { world } = session;
  if (world.winner !== -1) return;

  session.debt += dt;
  let ticks = 0;
  while (session.debt >= TICK && ticks < MAX_TICKS_PER_FRAME && world.winner === -1) {
    session.debt -= TICK;
    ticks += 1;
    for (const event of step(world)) onEvent(session, event);
  }
  if (session.debt > TICK) session.debt = TICK;
  session.blend = Math.min(1, session.debt / TICK);

  if (ticks > 0) {
    if (world.winner === -1) {
      updateVision(world, session.viewer, session.vision);
      for (const building of world.buildings) {
        if (building.owner !== session.viewer && !session.seen.has(building.id) && covers(world, building, session.vision.visible)) session.seen.add(building.id);
      }
    }
    session.staleFog = true;
    session.staleMap = true;
    prune(session);
  }
}

// ---------------------------------------------------------------------------
// Gestures on the map

function inMinimap(session: Session, x: number, y: number): boolean {
  const map = session.minimap;
  return map.width > 0 && x >= map.x - 4 && y >= map.y - 4 && x <= map.x + map.width + 4 && y <= map.y + map.height + 4;
}

function lookThroughMinimap(session: Session, x: number, y: number): void {
  const map = session.minimap;
  lookAt(session, ((x - map.x) / map.width) * session.world.size, ((y - map.y) / map.height) * session.world.size);
}

/** Gives the selected units the order that fits what is at (x, y) on the map. */
function order(session: Session, x: number, y: number): void {
  const { world, viewer, vision } = session;
  const ids = [...session.selectedUnits];
  const tile = tileAt(world, x, y);
  let command: Command | null;
  const there = buildingAt(world, x, y);
  if (!vision.explored[tile] || (there && !knows(session, there))) {
    // The player does not know what is there: the units just go and look.
    command = { type: 'move', unitIds: ids, x, y, attack: session.armed === 'attackMove', hunt: session.armed === 'attackMove' };
  } else {
    command = orderForTap(world, viewer, ids, x, y, (seen) => vision.visible[seen] === 1, session.armed === 'attackMove');
  }
  if (!command) return;
  const result = issue(world, viewer, command);
  if (!result.ok) {
    toast(session, command.type === 'gather' ? 'They cannot reach that' : 'Cannot do that', 'bad');
    cue(session, 'deny');
    return;
  }
  const attack = command.type === 'attack';
  ping(session, x, y, attack ? 1 : command.type === 'move' ? 0 : 2);
  cue(session, attack ? 'attack' : 'order');
  if (session.armed === 'attackMove') {
    session.armed = 'none';
    session.dirty = true;
  }
}

/** How high trees, and bushes and rocks, stand on screen, in tiles. */
const TREE_TALL = 1.5;
const BUSH_TALL = 0.55;

/**
 * The map position that a finger means, which is over `ground`. Buildings,
 * trees and rocks stand up and hide the land behind them: a finger on the
 * picture of one means that thing, and not the land that would be there.
 */
function meant(session: Session, ground: Point): Point {
  const { world, vision } = session;
  // What is nearer to the viewer hides the rest, so the search starts there. A
  // point this far up on screen is over a place this far to the south-east.
  for (let lift = BUILDING_HEIGHT * SHIFT; lift > 0; lift -= 0.1) {
    const x = ground.x + lift;
    const y = ground.y + lift;
    if (!inMap(world, Math.floor(x), Math.floor(y))) continue;
    const building = buildingAt(world, x, y);
    if (building) {
      const era = world.players[building.owner].era;
      if (knows(session, building) && isSolid(building.type, era, building.level, x - building.tx, y - building.ty, lift / SHIFT)) return { x, y };
      continue;
    }
    const tile = tileAt(world, x, y);
    const kind = world.terrain[tile];
    const tall = kind === TREE ? TREE_TALL : kind === BERRIES || kind === ORE ? BUSH_TALL : 0;
    if (tall === 0 || !vision.explored[tile]) continue;
    // Where the middle of the tile is on screen, seen from the finger.
    const middle = { x: Math.floor(x) + 0.5, y: Math.floor(y) + 0.5 };
    if (flatY(middle.x - ground.x, middle.y - ground.y) < tall && Math.abs(flatX(middle.x - ground.x, middle.y - ground.y)) < 0.5) return middle;
  }
  return ground;
}

/**
 * The living unit whose figure is closest to a finger over `ground`, within
 * `reach` tiles on screen, that `accept` lets through. Units stand up on the
 * map: a finger on the head of one counts as much as one on its feet.
 */
function unitUnder(session: Session, ground: Point, reach: number, accept: (unit: Unit) => boolean): Unit | null {
  let best: Unit | null = null;
  let bestDistance = reach;
  for (const unit of session.world.units) {
    if (unit.hp <= 0) continue;
    const { radius } = UNITS[unit.type];
    const tall = UNITS[unit.type].tall * RISE;
    // How far the finger is beside and above the spot the unit stands on.
    const aside = flatX(ground.x - unit.x, ground.y - unit.y);
    const above = -flatY(ground.x - unit.x, ground.y - unit.y);
    // The nearest point on the line from its feet up to the middle of its head.
    const near = Math.max(0, Math.min(tall - radius, above));
    const distance = Math.hypot(aside, above - near) - radius;
    if (distance < bestDistance && accept(unit)) {
      best = unit;
      bestDistance = distance;
    }
  }
  return best;
}

function tap(session: Session, screenX: number, screenY: number): void {
  const { world, viewer, camera } = session;
  const ground = toWorld(camera, session.width, session.height, screenX, screenY);
  const point = session.placing ? ground : meant(session, ground);
  if (!inMap(world, Math.floor(point.x), Math.floor(point.y))) return;
  if (session.pencil) {
    // A tap is no line: it does what it always does, and the pencil goes back.
    session.pencil = false;
    session.dirty = true;
  }

  if (session.placing) {
    const size = BUILDINGS[session.placing.type].size;
    moveGhost(session, Math.floor(point.x) - Math.floor((size - 1) / 2), Math.floor(point.y) - Math.floor((size - 1) / 2));
    cue(session, 'select');
    return;
  }

  const building = buildingAt(world, point.x, point.y);

  if (session.armed === 'rally' && session.selectedBuilding !== 0) {
    const result = issue(world, viewer, { type: 'rally', buildingId: session.selectedBuilding, x: point.x, y: point.y });
    session.armed = 'none';
    session.dirty = true;
    if (result.ok) {
      ping(session, point.x, point.y, 0);
      cue(session, 'order');
    }
    return;
  }

  // A finger is wide: a unit counts as hit a little outside its body, more so when the map is small.
  const loose = 20 / camera.zoom;
  const tight = 8 / camera.zoom;
  const hasUnits = session.selectedUnits.size > 0;
  const own = unitUnder(session, ground, hasUnits ? tight : loose, (unit) => unit.owner === viewer);

  if (own) {
    const again = session.lastTapUnit === own.id && session.time - session.lastTapTime < DOUBLE_TAP_SECONDS;
    session.lastTapUnit = own.id;
    session.lastTapTime = session.time;
    // A second tap on the same unit takes all of its kind that are on screen.
    selectUnits(session, again ? world.units.filter((unit) => unit.owner === viewer && unit.type === own.type && onScreen(session, unit.x, unit.y)) : [own]);
    cue(session, 'select');
    return;
  }

  if (hasUnits) {
    const enemy = unitUnder(session, ground, loose, (unit) => unit.owner !== viewer && sees(session, unit.x, unit.y));
    if (enemy && session.armed !== 'attackMove') {
      const result = issue(world, viewer, { type: 'attack', unitIds: [...session.selectedUnits], targetId: enemy.id });
      if (result.ok) {
        ping(session, enemy.x, enemy.y, 1);
        cue(session, 'attack');
      }
      return;
    }
    // A tap on one of the player's own buildings selects it, unless the settlers have work to do there.
    if (building && building.owner === viewer && session.armed !== 'attackMove') {
      const settlers = selectedUnitList(session).filter((unit) => unit.type === 'settler');
      const work =
        settlers.length > 0 &&
        (!isComplete(building) || building.hp < maxHp(building) || WORKPLACES[building.type] !== undefined || settlers.some((unit) => canDeliver(unit, building)));
      if (!work) {
        selectBuilding(session, building);
        cue(session, 'select');
        return;
      }
    }
    order(session, point.x, point.y);
    return;
  }

  if (building && building.owner === viewer) {
    selectBuilding(session, building);
    cue(session, 'select');
  } else if (session.selectedBuilding !== 0) {
    selectBuilding(session, null);
  }
}

/**
 * Whether the line goes around (x, y), with a straight edge from its end back
 * to its start. It counts how often the line winds around the point, so that a
 * circle whose ends overlap has no hole where they do.
 */
function goesAround(line: readonly Point[], x: number, y: number): boolean {
  let winding = 0;
  let from = line[line.length - 1];
  if (!from) return false;
  for (const to of line) {
    // Which side of this edge the point is on.
    const side = (to.x - from.x) * (y - from.y) - (x - from.x) * (to.y - from.y);
    if (from.y <= y && to.y > y && side > 0) winding += 1;
    else if (from.y > y && to.y <= y && side < 0) winding -= 1;
    from = to;
  }
  return winding !== 0;
}

/** The player's units inside the line drawn so far: its end selects them. */
function circled(session: Session): Unit[] {
  const { camera, width, height, world, viewer, trail } = session;
  const line = trail.map((point) => toWorld(camera, width, height, point.x, point.y));
  return world.units.filter((unit) => unit.owner === viewer && goesAround(line, unit.x, unit.y));
}

/** The units to draw a ring around: the selected ones, or those the player is drawing a line around. */
export function ringed(session: Session): ReadonlySet<number> {
  const units = circled(session);
  return units.length > 0 ? new Set(units.map((unit) => unit.id)) : session.selectedUnits;
}

/** Where the selected units are walking to, or searching for enemies: one point for each group that was sent off together. */
export function destinations(session: Session): Point[] {
  const points: Point[] = [];
  for (const { order } of selectedUnitList(session)) {
    const flag = order.kind === 'hunt' ? order : order.kind === 'move' ? order.flag : undefined;
    if (!flag) continue;
    const { x, y } = flag;
    if (!points.some((point) => point.x === x && point.y === y)) points.push({ x, y });
  }
  return points;
}

function selectCircled(session: Session): void {
  const units = circled(session);
  if (units.length > 0) {
    selectUnits(session, units);
    cue(session, 'select');
  } else if (session.trail.length > 1) {
    // The pencil stays on, for another try.
    toast(session, 'Nobody inside the circle');
  }
}

export function handleGesture(session: Session, gesture: Gesture): void {
  const { world, camera, width, height } = session;
  const over = world.winner !== -1;
  switch (gesture.type) {
    case 'down': {
      session.touch = 'map';
      if (inMinimap(session, gesture.x, gesture.y)) {
        session.touch = 'minimap';
        lookThroughMinimap(session, gesture.x, gesture.y);
      } else if (session.placing) {
        const point = toWorld(camera, width, height, gesture.x, gesture.y);
        const size = BUILDINGS[session.placing.type].size;
        const { tx, ty } = session.placing;
        // The picture of the building stands over its ground: a finger on the picture holds the building as well.
        const lift = Math.min(GHOST_TALL * SHIFT, Math.max(0, tx - point.x, ty - point.y));
        if (point.x + lift >= tx && point.y + lift >= ty && point.x + lift <= tx + size && point.y + lift <= ty + size) {
          session.touch = 'ghost';
          session.grabX = point.x - tx;
          session.grabY = point.y - ty;
        }
      }
      break;
    }
    case 'tap':
      if (session.touch !== 'minimap' && !over) tap(session, gesture.x, gesture.y);
      break;
    case 'drag':
      if (session.touch === 'minimap') {
        lookThroughMinimap(session, gesture.x, gesture.y);
      } else if (session.touch === 'ghost' && session.placing) {
        const point = toWorld(camera, width, height, gesture.x, gesture.y);
        moveGhost(session, point.x - session.grabX, point.y - session.grabY);
      } else {
        panBy(camera, gesture.dx, gesture.dy, world.size);
      }
      break;
    case 'pinch':
      zoomAt(camera, width, height, gesture.x, gesture.y, gesture.scale, world.size);
      panBy(camera, gesture.dx, gesture.dy, world.size);
      break;
    case 'draw':
      if (session.touch !== 'map' || session.placing || over) break;
      if (gesture.phase === 'start') {
        session.trail = [{ x: gesture.x, y: gesture.y }];
        cue(session, 'select');
      } else if (gesture.phase === 'move') {
        const last = session.trail[session.trail.length - 1];
        if (!last || Math.hypot(gesture.x - last.x, gesture.y - last.y) >= TRAIL_STEP) session.trail.push({ x: gesture.x, y: gesture.y });
      } else {
        if (gesture.phase === 'end') selectCircled(session);
        session.trail = [];
      }
      break;
  }
}

// ---------------------------------------------------------------------------
// Buttons

export function act(session: Session, action: Action): void {
  const { world, viewer } = session;
  const player = world.players[viewer];
  session.dirty = true;
  if (world.winner !== -1) return;

  switch (action.type) {
    case 'look':
      lookAt(session, action.x, action.y);
      return;

    case 'deselect':
      selectBuilding(session, null);
      return;

    case 'idle': {
      const idle = world.units.filter((unit) => unit.owner === viewer && unit.type === 'settler' && unit.order.kind === 'idle');
      if (idle.length === 0) return;
      const next = idle[session.idleCursor % idle.length]!;
      session.idleCursor += 1;
      selectUnits(session, [next]);
      lookAt(session, next.x, next.y);
      cue(session, 'select');
      return;
    }

    case 'army': {
      const fighters = world.units.filter((unit) => unit.owner === viewer && isFighter(unit));
      if (fighters.length === 0) return;
      selectUnits(session, fighters);
      // Show them, unless some of them are on screen already.
      if (!fighters.some((unit) => onScreen(session, unit.x, unit.y))) lookAt(session, fighters[0]!.x, fighters[0]!.y);
      cue(session, 'select');
      return;
    }

    case 'pencil':
      session.pencil = !session.pencil;
      session.placing = null;
      session.menu = 'main';
      session.armed = 'none';
      cue(session, 'select');
      return;

    case 'read':
      session.teachHold = false;
      return;

    case 'menu':
      session.menu = action.menu;
      session.armed = 'none';
      cue(session, 'select');
      return;

    case 'arm':
      session.armed = session.armed === action.mode ? 'none' : action.mode;
      session.pencil = false;
      cue(session, 'select');
      return;

    case 'stop':
      issue(world, viewer, { type: 'stop', unitIds: [...session.selectedUnits] });
      cue(session, 'order');
      return;

    case 'shelter':
    case 'release': {
      const result = issue(world, viewer, { type: action.type, buildingId: session.selectedBuilding });
      if (!result.ok) {
        toast(session, action.type === 'shelter' ? 'No settlers left to hide' : 'They cannot come out', 'bad');
        cue(session, 'deny');
        return;
      }
      cue(session, 'order');
      return;
    }

    case 'pick': {
      const def = BUILDINGS[action.building];
      if (def.era > player.era) return explain(session, { ok: false, why: 'era' }, def.cost, def.era);
      if (missing(session, def.cost)) return explain(session, { ok: false, why: 'resources' }, def.cost, def.era);
      // Start with a place that works, near the middle of the screen if there is one.
      const site = findSite(world, action.building, session.camera.x, session.camera.y, 0, 7);
      session.placing = { type: action.building, tx: 0, ty: 0 };
      if (site) moveGhost(session, site.x, site.y);
      else moveGhost(session, session.camera.x - def.size / 2, session.camera.y - def.size / 2);
      session.armed = 'none';
      session.pencil = false;
      session.trail = [];
      cue(session, 'select');
      return;
    }

    case 'cancelPlace':
      session.placing = null;
      cue(session, 'select');
      return;

    case 'place': {
      const placing = session.placing;
      if (!placing) return;
      const def = BUILDINGS[placing.type];
      if (!placementFits(session)) return explain(session, { ok: false, why: 'blocked' }, def.cost, def.era);
      const settlers = selectedUnitList(session).filter((unit) => unit.type === 'settler');
      const result = issue(world, viewer, { type: 'place', unitIds: settlers.map((unit) => unit.id), building: placing.type, tx: placing.tx, ty: placing.ty });
      if (!result.ok) return explain(session, result, def.cost, def.era);
      session.placing = null;
      session.menu = 'main';
      ping(session, placing.tx + def.size / 2, placing.ty + def.size / 2, 2);
      cue(session, 'place');
      return;
    }

    case 'train': {
      const def = UNITS[action.unit];
      const result = issue(world, viewer, { type: 'train', buildingId: session.selectedBuilding, unit: action.unit });
      if (!result.ok) return explain(session, result, def.cost, def.era);
      if (player.pop + queuedPopulation(world, viewer) > player.popCap) toast(session, `No room yet. ${roomAdvice(session)}`, 'info');
      cue(session, 'order');
      return;
    }

    case 'research': {
      const def = TECHS[action.tech];
      const result = issue(world, viewer, { type: 'research', buildingId: session.selectedBuilding, tech: action.tech });
      if (!result.ok) return explain(session, result, def.cost, def.era, def.requires);
      toast(session, `${def.name}: ${def.blurb}`, 'info');
      cue(session, 'order');
      return;
    }

    case 'advance': {
      const next = ERA_ADVANCE[player.era];
      const result = issue(world, viewer, { type: 'advance', buildingId: session.selectedBuilding });
      if (!result.ok) return explain(session, result, next?.cost ?? {}, player.era + 1);
      cue(session, 'order');
      return;
    }

    case 'upgrade': {
      const building = selectedBuildingOf(session);
      const next = building ? nextLevel(building.type, building.level) : undefined;
      const result = issue(world, viewer, { type: 'upgrade', buildingId: session.selectedBuilding });
      if (!result.ok) return explain(session, result, next?.cost ?? {}, next?.era ?? 0);
      if (building && next) toast(session, `Level ${building.level + 1}: ${next.blurb}`, 'info');
      cue(session, 'order');
      return;
    }

    case 'trade': {
      const result = issue(world, viewer, { type: 'trade', buildingId: session.selectedBuilding, give: action.give, get: action.get });
      if (!result.ok) return explain(session, result, { [action.give]: TRADE.lot }, 0);
      cue(session, 'order');
      return;
    }

    case 'unqueue': {
      const result = issue(world, viewer, { type: 'cancel', buildingId: session.selectedBuilding, index: action.index });
      if (result.ok) cue(session, 'select');
      return;
    }

    case 'demolish': {
      if (session.demolishId !== session.selectedBuilding || session.time >= session.demolishUntil) {
        session.demolishId = session.selectedBuilding;
        session.demolishUntil = session.time + 3;
        toast(session, 'Press again to take it down', 'info');
        return;
      }
      session.demolishId = 0;
      const result = issue(world, viewer, { type: 'demolish', buildingId: session.selectedBuilding });
      if (result.ok) selectBuilding(session, null);
      return;
    }
  }
}
