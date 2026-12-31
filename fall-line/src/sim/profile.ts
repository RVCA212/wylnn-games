/** What the game remembers about the player. It is saved as it is, and checked when it is read: a save can come from another version. */
import { RUN, type RunPlan } from '../world/runs';

/** A ride that came to the finish: its slope, what the run is called that it went down, and its time. */
export interface Ride {
  slope: string;
  route: string;
  millis: number;
}

/** The names that the slope has had in a save. Version 3.5.0 called it `evergreen-4`. */
export const NAMES: readonly string[] = [RUN.id, 'evergreen-4'];

export interface Profile {
  /** The best time, in thousandths of a second. It has the name of its slope: a time from another one says nothing here. */
  best: Record<string, number>;
  /** The fastest rides on this slope, the best one first. */
  runs: Ride[];
  sound: boolean;
  /** The best ride comes along as a ghost. */
  ghost: boolean;
  /** Kilometres instead of miles. */
  metric: boolean;
  /** The stick at the right and the buttons at the left. */
  swapped: boolean;
  /** How many rides came to the finish. */
  rides: number;
  /** Landings in the ring, altogether: who has had a few of them needs no more words about it. */
  landings: number;
  /** The player was asked for a name for the list of all players. */
  asked: boolean;
}

export function newProfile(): Profile {
  return { best: {}, runs: [], sound: true, ghost: true, metric: false, swapped: false, rides: 0, landings: 0, asked: false };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const whole = (value: unknown, most: number): number => (typeof value === 'number' && Number.isFinite(value) ? Math.min(most, Math.max(0, Math.floor(value))) : 0);

/** So many rides are kept. */
const KEPT = 20;
const fastest = (runs: Ride[]): Ride[] => runs.sort((a, b) => a.millis - b.millis).slice(0, KEPT);

export function readProfile(saved: unknown): Profile {
  const profile = newProfile();
  if (!isRecord(saved)) return profile;
  const { best } = saved;
  const times = isRecord(best) ? NAMES.map((name) => whole(best[name], 3_600_000)).filter((time) => time > 0) : [];
  if (times.length) profile.best[RUN.id] = Math.min(...times);
  // Rides on another slope say nothing here.
  const routes: unknown[] = [RUN.middle, ...RUN.cuts.map(({ name }) => name)];
  if (Array.isArray(saved.runs)) profile.runs = fastest(saved.runs.filter(isRecord).filter(({ slope }) => NAMES.includes(slope as string)).map(({ route, millis }) => ({ slope: RUN.id, route: route as string, millis: whole(millis, 3_600_000) })).filter(({ route, millis }) => routes.includes(route) && millis > 0));
  for (const key of ['sound', 'ghost', 'metric', 'swapped', 'asked'] as const) if (typeof saved[key] === 'boolean') profile[key] = saved[key];
  profile.rides = whole(saved.rides, 1_000_000);
  profile.landings = whole(saved.landings, 1_000_000);
  return profile;
}

export const MEDALS = ['Bronze', 'Silver', 'Gold', 'Crystal'] as const;

/** The medal for a time: 0 for none, and 1 to 4 for bronze to crystal. */
export const medalOf = ({ medals }: RunPlan, millis: number | undefined): number => (millis === undefined ? 0 : medals.filter((limit) => millis <= limit).length);

/** Version 3.5.0 has written over the best time of many players, but not over the tape of that ride. A time from a tape is not exact to the last thousandths: close to the best time it is the same ride. */
export function restore(profile: Profile, route: string, millis: number): void {
  if (!(millis < (profile.best[RUN.id] ?? Infinity) - 10)) return;
  profile.best[RUN.id] = millis;
  profile.runs = fastest([...profile.runs, { slope: RUN.id, route, millis }]);
}

/** What a ride has brought, for the panel at its end. */
export interface Outcome {
  /** What the run is called that it went down. */
  route: string;
  millis: number;
  /** The best time before this ride. */
  before: number | null;
  record: boolean;
  /** The medal of this ride, and the best one before it. */
  medal: number;
  had: number;
}

/** Writes a finished ride into the profile. */
export function bank(profile: Profile, run: RunPlan, millis: number, good: number, route: string): Outcome {
  const before = profile.best[run.id] ?? null;
  const record = before === null || millis < before;
  if (record) profile.best[run.id] = millis;
  profile.runs = fastest([...profile.runs, { slope: run.id, route, millis }]);
  profile.rides += 1;
  profile.landings += good;
  return {
    route,
    millis,
    before,
    record,
    medal: medalOf(run, millis),
    had: medalOf(run, before ?? undefined),
  };
}
