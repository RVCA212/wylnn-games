/** What the game remembers about the player. It is saved as it is, and checked when it is read: a save can come from another version. */
import { MEN } from './crowd';

/** How a fight ended. */
export interface Score {
  /** How many men he knocked out. */
  men: number;
  /** Thousandths of a second from the first step to the end. */
  millis: number;
}

export interface Profile {
  best: Score | null;
  /** All fights, those he won, and the men he knocked out in all of them. */
  fights: number;
  wins: number;
  out: number;
  sound: boolean;
  /** The stick at the right and the buttons at the left. */
  swapped: boolean;
  /** The player was asked for a name for the list of all players. */
  asked: boolean;
}

export function newProfile(): Profile {
  return { best: null, fights: 0, wins: 0, out: 0, sound: true, swapped: false, asked: false };
}

/** More men are better, and with as many men less time. This is also the order of the list of all players. */
export const isBetter = (score: Score, than: Score | null): boolean => !than || score.men > than.men || (score.men === than.men && score.millis < than.millis);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const whole = (value: unknown, most: number): number => (typeof value === 'number' && Number.isFinite(value) ? Math.min(most, Math.max(0, Math.floor(value))) : 0);

/** The shortest and the longest fight that count. These are also the limits in wylnn.json. Even who does nothing at all lasts longer than the shortest. */
export const SHORTEST = 20_000;
export const LONGEST = 1_800_000;

export function readProfile(saved: unknown): Profile {
  const profile = newProfile();
  if (!isRecord(saved)) return profile;
  const { best } = saved;
  if (isRecord(best)) {
    const score = { men: whole(best.men, MEN), millis: whole(best.millis, LONGEST) };
    if (score.men > 0 && score.millis > 0) profile.best = score;
  }
  for (const key of ['sound', 'swapped', 'asked'] as const) if (typeof saved[key] === 'boolean') profile[key] = saved[key];
  for (const key of ['fights', 'wins', 'out'] as const) profile[key] = whole(saved[key], 1_000_000_000);
  return profile;
}

/** Keeps the result of a fight. Gives back whether it is the best one so far. Who knocked nobody out has nothing to be proud of. */
export function bank(profile: Profile, score: Score): boolean {
  const record = score.men > 0 && isBetter(score, profile.best);
  if (record) profile.best = { men: score.men, millis: score.millis };
  profile.fights += 1;
  profile.out += score.men;
  if (score.men >= MEN) profile.wins += 1;
  return record;
}

/** 83.4 seconds as 1:23.4 */
export function timeText(millis: number): string {
  const tenths = Math.floor(millis / 100);
  const seconds = Math.floor(tenths / 10);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}.${tenths % 10}`;
}
