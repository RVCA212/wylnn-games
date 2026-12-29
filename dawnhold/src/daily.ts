/**
 * The daily battle: one match a day that is the same for every player. The date
 * decides the map and the rivals, so there is nothing to download, and a win
 * goes to the leaderboards in `wylnn.json`.
 */
import type { AiLevel } from './sim/ai';
import { TICK_RATE } from './sim/defs';
import { loadMatch, type SavedMatch } from './sim/save';
import type { World } from './sim/world';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Wylnn takes a result up to 14 days after the start of its match. */
const LAST_DAYS = 14;

/** The rivals of each day of the week, from Sunday. They get stronger towards the weekend. */
const WEEK: ReadonlyArray<readonly AiLevel[]> = [
  ['hard', 'hard'],
  ['easy'],
  ['normal'],
  ['easy', 'easy'],
  ['normal', 'normal'],
  ['hard'],
  ['normal', 'normal', 'normal'],
];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export interface DailyBattle {
  seed: number;
  corner: number;
  rivals: readonly AiLevel[];
}

/** A daily battle that is being played. */
export interface DailyMatch {
  /** The day it belongs to, like `2026-12-28`, also when it goes on after midnight. */
  day: string;
  /** The id of its run on the leaderboards. Null when the player has no name, or had no connection at the start. */
  run: string | null;
}

export interface DailyWin {
  day: string;
  run: string;
  seconds: number;
  lost: number;
}

/** Today where the player is, like `2026-12-28`. */
export function today(now: Date = new Date()): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** The battle of a day. Players compare their times, so a change here has to wait for a day that nobody has played yet. */
export function dailyBattle(day: string): DailyBattle {
  let hash = 0x811c9dc5;
  for (let i = 0; i < day.length; i += 1) hash = Math.imul(hash ^ day.charCodeAt(i), 0x01000193);
  const seed = hash >>> 1;
  return { seed, corner: seed % 4, rivals: WEEK[weekdayOf(day)]! };
}

/** For example `Monday 28 December`. */
export function dayName(day: string): string {
  return `${WEEKDAYS[weekdayOf(day)]} ${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
}

/** What the leaderboards need to know about a won match, or null for one that is not for them. */
export function winOf(daily: DailyMatch, world: World): DailyWin | null {
  if (daily.run === null || world.winner !== 0) return null;
  return { day: daily.day, run: daily.run, seconds: Math.floor(world.tick / TICK_RATE), lost: world.players[0].stats.lost };
}

function isOpen(day: unknown, now: Date): day is string {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  return now.getTime() - Date.parse(`${day}T00:00:00Z`) < LAST_DAYS * DAY_MS;
}

export interface SavedDaily extends DailyMatch {
  match: SavedMatch;
}

/** A daily battle from save data. Null when it cannot be continued, or is too old for the leaderboards. */
export function loadDaily(data: unknown, now: Date = new Date()): (DailyMatch & { world: World; explored: Uint8Array }) | null {
  const saved = data as Partial<SavedDaily> | null;
  if (!saved || !isOpen(saved.day, now)) return null;
  const loaded = loadMatch(saved.match);
  return loaded && { day: saved.day, run: typeof saved.run === 'string' ? saved.run : null, ...loaded };
}

/** A win from save data that did not reach the leaderboards. Null when there is none, or it is too old for them. */
export function loadWin(data: unknown, now: Date = new Date()): DailyWin | null {
  const win = data as DailyWin | null;
  return win && isOpen(win.day, now) && typeof win.run === 'string' ? win : null;
}
