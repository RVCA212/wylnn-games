/**
 * What the game remembers between visits: the player's choices, the best rounds, and a round that was not
 * finished.
 *
 * Save data comes back from the phone as it was written, by this version of the game or an older one, or not
 * at all. Everything here reads it with care: what does not fit is left out, and the game goes on.
 */
import type { Land } from '../course/land';
import { newOutfit, readOutfit, type Outfit } from '../golfer/outfit';
import { LEVELS, type Level } from './clubs';
import { nextHole, totals, type Card, type Round, type Setup } from './round';
import { WEATHERS, type Weather } from './weather';

export const SAVE_KEY = 'save';
export const ROUND_KEY = 'round';

/** Which holes a round has. */
export type Holes = 'full' | 'front' | 'back' | 'three';

export const HOLES: ReadonlyArray<{ id: Holes; name: string; blurb: string }> = [
  { id: 'full', name: '18 holes', blurb: 'The whole course' },
  { id: 'front', name: 'Front nine', blurb: 'Holes 1 to 9' },
  { id: 'back', name: 'Back nine', blurb: 'Holes 10 to 18' },
  { id: 'three', name: 'Quick three', blurb: 'Three holes in a row' },
];

export interface Settings {
  units: 'yards' | 'metres';
  sound: boolean;
  level: Level['id'];
  weather: Weather['id'] | 'any';
  holes: Holes;
  /** How late this player's taps tend to come, in seconds: see the meter. */
  habit: number;
  /** How many swings the player has made with the game explaining them. */
  lessons: number;
}

export interface Best {
  strokes: number;
  par: number;
}

export interface Save {
  settings: Settings;
  outfit: Outfit;
  /** The best round for each kind of round and level. */
  bests: Record<string, Best>;
  rounds: number;
  /** For the round in progress: which kind it is. */
  playing: Holes;
}

/** A phone shows the picture a little after it is made, and feels a finger a little after it lands. */
export const FIRST_HABIT = 0.03;

export function newSave(): Save {
  return { settings: { units: 'yards', sound: true, level: 'casual', weather: 'breeze', holes: 'front', habit: FIRST_HABIT, lessons: 0 }, outfit: newOutfit(), bests: {}, rounds: 0, playing: 'front' };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isCount = (value: unknown, most: number): value is number => isNumber(value) && Number.isInteger(value) && value >= 0 && value <= most;
const isHoles = (value: unknown): value is Holes => HOLES.some((one) => one.id === value);
const isLevel = (value: unknown): value is Level['id'] => LEVELS.some((one) => one.id === value);
const isWeather = (value: unknown): value is Weather['id'] => WEATHERS.some((one) => one.id === value);

export function readSave(raw: unknown): Save {
  const save = newSave();
  if (!isRecord(raw)) return save;
  const settings = raw.settings;
  if (isRecord(settings)) {
    if (settings.units === 'yards' || settings.units === 'metres') save.settings.units = settings.units;
    if (typeof settings.sound === 'boolean') save.settings.sound = settings.sound;
    if (isLevel(settings.level)) save.settings.level = settings.level;
    if (settings.weather === 'any' || isWeather(settings.weather)) save.settings.weather = settings.weather;
    if (isHoles(settings.holes)) save.settings.holes = settings.holes;
    if (isNumber(settings.habit)) save.settings.habit = Math.max(-0.05, Math.min(0.05, settings.habit));
    if (isCount(settings.lessons, 1e6)) save.settings.lessons = settings.lessons;
  }
  save.outfit = readOutfit(raw.outfit);
  if (isRecord(raw.bests)) {
    for (const holes of HOLES) {
      for (const level of LEVELS) {
        const key = bestKey(holes.id, level.id);
        const best = raw.bests[key];
        if (isRecord(best) && isCount(best.strokes, 999) && isCount(best.par, 99) && best.strokes > 0) save.bests[key] = { strokes: best.strokes, par: best.par };
      }
    }
  }
  if (isCount(raw.rounds, 1e6)) save.rounds = raw.rounds;
  if (isHoles(raw.playing)) save.playing = raw.playing;
  return save;
}

export function bestKey(holes: Holes, level: Level['id']): string {
  return `${holes}-${level}`;
}

function luck(seed: number): number {
  let t = (seed + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** The holes of a round, in the order of play. */
export function holesFor(holes: Holes, seed: number): number[] {
  if (holes === 'front') return [0, 1, 2, 3, 4, 5, 6, 7, 8];
  if (holes === 'back') return [9, 10, 11, 12, 13, 14, 15, 16, 17];
  if (holes === 'three') {
    const first = Math.floor(luck(seed) * 16);
    return [first, first + 1, first + 2];
  }
  return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
}

/** A round as the player has set it up. `seed` decides the wind, the pins, and the weather if that is left open. */
export function setupFor(settings: Settings, seed: number): Setup {
  const weather = settings.weather === 'any' ? WEATHERS[Math.floor(luck(seed * 3 + 11) * WEATHERS.length)]!.id : settings.weather;
  return { holes: holesFor(settings.holes, seed), level: settings.level, weather, seed: seed >>> 0 };
}

function readCard(raw: unknown): Card | null {
  if (!isRecord(raw)) return null;
  const { hole, par, strokes, putts, penalties, fairway, green, drive, pickedUp } = raw;
  if (!isCount(hole, 17) || (par !== 3 && par !== 4 && par !== 5) || !isCount(strokes, 20) || strokes < 1 || !isCount(putts, 20) || !isCount(penalties, 20)) return null;
  if (fairway !== null && typeof fairway !== 'boolean') return null;
  if (typeof green !== 'boolean' || !isNumber(drive) || typeof pickedUp !== 'boolean') return null;
  return { hole, par, strokes, putts, penalties, fairway, green, drive: Math.max(0, Math.min(500, drive)), pickedUp };
}

/**
 * A round that was stored, if all of it makes sense on this course. A hole that was finished when the game
 * went away is left behind: the round comes back on the next tee, or as over when that was its last hole.
 */
export function readRound(raw: unknown, land: Land): Round | null {
  if (!isRecord(raw) || !isRecord(raw.setup)) return null;
  const { setup } = raw;
  if (!Array.isArray(setup.holes) || setup.holes.length < 1 || setup.holes.length > 18 || !setup.holes.every((hole) => isCount(hole, 17))) return null;
  if (!isLevel(setup.level) || !isWeather(setup.weather) || !isCount(setup.seed, 0xffffffff)) return null;
  const holes = setup.holes as number[];
  if (raw.over === true || !isCount(raw.at, holes.length - 1)) return null;
  const { frame } = land;
  const spot = (value: unknown): { x: number; z: number } | null => {
    if (!isRecord(value) || !isNumber(value.x) || !isNumber(value.z)) return null;
    if (value.x < frame.x0 || value.z < frame.z0 || value.x > frame.x0 + frame.width || value.z > frame.z0 + frame.depth) return null;
    return { x: value.x, z: value.z };
  };
  const ball = spot(raw.ball);
  const from = spot(raw.from);
  if (!ball || !from) return null;
  if (!isCount(raw.strokes, 12) || !isCount(raw.putts, 12) || !isCount(raw.penalties, 12) || !isCount(raw.shots, 100000)) return null;
  if (raw.fairway !== null && typeof raw.fairway !== 'boolean') return null;
  if (typeof raw.green !== 'boolean' || !isNumber(raw.drive)) return null;
  // The card of the hole in play is there once the hole is finished, until the player goes on.
  if (!Array.isArray(raw.cards) || (raw.cards.length !== raw.at && raw.cards.length !== raw.at + 1)) return null;
  const finished = raw.cards.length === raw.at + 1;
  // A ball that lies in the water or out of bounds is not a place to go on from.
  const surface = land.surfaceAt(ball.x, ball.z);
  if (!finished && (surface === 'water' || surface === 'out')) return null;
  const cards: Card[] = [];
  for (const [i, entry] of raw.cards.entries()) {
    const card = readCard(entry);
    if (!card || card.hole !== holes[i] || card.par !== land.course.holes[card.hole]!.par) return null;
    cards.push(card);
  }
  const round: Round = {
    setup: { holes: [...holes], level: setup.level, weather: setup.weather, seed: setup.seed },
    at: raw.at,
    ball,
    from,
    strokes: raw.strokes,
    putts: raw.putts,
    penalties: raw.penalties,
    fairway: raw.fairway,
    green: raw.green,
    drive: Math.max(0, Math.min(500, raw.drive)),
    shots: raw.shots,
    cards,
    over: false,
  };
  if (finished) nextHole(round, land);
  return round;
}

/** Writes a finished round into the bests. Says whether it is the best of its kind so far. */
export function recordRound(save: Save, round: Round, holes: Holes): boolean {
  save.rounds += 1;
  // A round with a hole that was picked up does not count as a best.
  if (!round.over || round.cards.length !== round.setup.holes.length || round.cards.some((card) => card.pickedUp)) return false;
  // Three holes are different ones every time: there the score against par is what is compared.
  const sum = totals(round.cards);
  const key = bestKey(holes, round.setup.level);
  const best = save.bests[key];
  if (best && best.strokes - best.par <= sum.strokes - sum.par) return false;
  save.bests[key] = { strokes: sum.strokes, par: sum.par };
  return true;
}
