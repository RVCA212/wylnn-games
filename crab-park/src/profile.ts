/** What the game remembers about the player. */
import type { ViewName } from './render/camera';
import { OUTFITS } from './render/outfits';
import type { MoodId } from './render/stage';
import { SPOTS } from './ride/run';

export interface Profile {
  /** The name of the place to start from. */
  spot: string;
  mood: MoodId;
  view: ViewName;
  outfit: string;
  sound: boolean;
  /** Thumb up folds the upper body forward, or back when this is on. */
  inverted: boolean;
  /** How many of the first steps are done. */
  lessons: number;
  /** The most points for one trick, and its name. */
  best: number;
  bestName: string;
}

export const LIGHTS: readonly { id: MoodId; name: string }[] = [
  { id: 'morning', name: 'Morning' },
  { id: 'sunset', name: 'Sunset' },
  { id: 'night', name: 'Night' },
];
export const VIEWS: readonly { id: ViewName; name: string }[] = [
  { id: 'follow', name: 'Behind the rider' },
  { id: 'film', name: 'Filmer' },
  { id: 'close', name: 'Close-up' },
  { id: 'side', name: 'From the side' },
  { id: 'low', name: 'Low' },
  { id: 'head', name: 'Helmet cam' },
];

export const newProfile = (): Profile => ({ spot: SPOTS[0]!.navn, mood: 'morning', view: 'follow', outfit: OUTFITS[0]!.id, sound: true, inverted: false, lessons: 0, best: 0, bestName: '' });

/** Saved data as a profile. What is missing or makes no sense is as in a new one. */
export function readProfile(saved: unknown): Profile {
  const profile = newProfile();
  if (typeof saved !== 'object' || saved === null) return profile;
  const from = saved as Partial<Record<keyof Profile, unknown>>;
  const one = <T extends string>(value: unknown, all: readonly T[], or: T): T => all.find((entry) => entry === value) ?? or;
  profile.spot = one(from.spot, SPOTS.map(({ navn }) => navn), profile.spot);
  profile.mood = one(from.mood, LIGHTS.map(({ id }) => id), profile.mood);
  profile.view = one(from.view, VIEWS.map(({ id }) => id), profile.view);
  profile.outfit = one(from.outfit, OUTFITS.map(({ id }) => id), profile.outfit);
  if (typeof from.sound === 'boolean') profile.sound = from.sound;
  if (typeof from.inverted === 'boolean') profile.inverted = from.inverted;
  if (typeof from.lessons === 'number' && from.lessons >= 0 && from.lessons <= 5) profile.lessons = Math.floor(from.lessons);
  if (typeof from.best === 'number' && Number.isFinite(from.best) && from.best > 0) {
    profile.best = Math.round(from.best);
    if (typeof from.bestName === 'string') profile.bestName = from.bestName;
  }
  return profile;
}
