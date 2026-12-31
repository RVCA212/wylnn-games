/** What the game remembers about the player. It is saved as it is, and checked when it is read: a save can come from another version. */
import type { MoodId } from '../render/moods';
import { OUTFITS } from '../render/outfits';
import { RIDES, rideOf } from './goals';
import type { Tally } from './session';

export interface Profile {
  /** The best score of each ride. */
  bests: Record<string, number>;
  /** The goals of each ride that were reached: 1, 2 and 4, added up. */
  goals: Record<string, number>;
  /** The ride that was chosen last: the time of day. */
  mood: MoodId;
  outfit: string;
  /** The dial at the right and the button at the left. */
  swapped: boolean;
  sound: boolean;
  slowMotion: boolean;
  /** How many times the player got to the bottom, and which lessons are over. */
  rides: number;
  lessons: string[];
}

export const newProfile = (): Profile => ({ bests: {}, goals: {}, mood: 'morning', outfit: OUTFITS[0]!.id, swapped: false, sound: true, slowMotion: true, rides: 0, lessons: [] });

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const whole = (value: unknown, most: number): number => (typeof value === 'number' && Number.isFinite(value) ? Math.min(most, Math.max(0, Math.floor(value))) : 0);

/** Saved data as a profile. What is missing or makes no sense is as in a new one. */
export function readProfile(saved: unknown): Profile {
  const profile = newProfile();
  if (!isRecord(saved)) return profile;
  for (const { id } of RIDES) {
    const best = whole(isRecord(saved.bests) ? saved.bests[id] : 0, 9_999_999);
    if (best > 0) profile.bests[id] = best;
    const goals = whole(isRecord(saved.goals) ? saved.goals[id] : 0, 7);
    if (goals > 0) profile.goals[id] = goals;
  }
  for (const key of ['swapped', 'sound', 'slowMotion'] as const) if (typeof saved[key] === 'boolean') profile[key] = saved[key];
  profile.mood = RIDES.find(({ id }) => id === saved.mood)?.id ?? profile.mood;
  profile.outfit = OUTFITS.find(({ id }) => id === saved.outfit)?.id ?? profile.outfit;
  profile.rides = whole(saved.rides, 1_000_000);
  if (Array.isArray(saved.lessons)) profile.lessons = saved.lessons.filter((lesson): lesson is string => typeof lesson === 'string').slice(0, 20);
  return profile;
}

const reached = (goals: number): number => (goals & 1) + ((goals >> 1) & 1) + ((goals >> 2) & 1);
/** All diamonds that the player has, and all that there are. */
export const diamondsOf = (profile: Profile): number => Object.values(profile.goals).reduce((sum, goals) => sum + reached(goals), 0);
export const ALL_DIAMONDS = RIDES.length * 3;

/** What a ride has brought, for the panel at its end. */
export interface Result {
  score: number;
  /** The best score before, 0 for none, and whether it was beaten. */
  before: number;
  record: boolean;
  /** For each goal: whether it was reached ever, whether now, and whether that is new. */
  goals: { text: string; done: boolean; now: boolean; fresh: boolean }[];
}

/** Writes a finished ride into the profile. */
export function bank(profile: Profile, id: MoodId, tally: Tally, score: number): Result {
  const before = profile.bests[id] ?? 0;
  const had = profile.goals[id] ?? 0;
  let has = had;
  const goals = rideOf(id).goals.map((goal, i) => {
    const now = goal.done(tally, score);
    if (now) has |= 1 << i;
    return { text: goal.text, now, done: (has & (1 << i)) !== 0, fresh: now && (had & (1 << i)) === 0 };
  });
  profile.goals[id] = has;
  if (score > before) profile.bests[id] = score;
  profile.rides += 1;
  return { score, before, record: score > before, goals };
}
