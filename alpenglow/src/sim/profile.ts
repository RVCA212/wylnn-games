/** What the game remembers about the player. It is saved as it is, and checked when it is read: a save can come from another version. */
import { RUNS } from '../world/runs';
import { BOARDS, JACKETS } from './outfits';
import { goalsOf } from './goals';
import type { Tally } from './session';

export interface Profile {
  /** The best score of each run. */
  best: Record<string, number>;
  /** The goals of each run that were reached: 1, 2 and 4, added up. */
  goals: Record<string, number>;
  /** The run that was chosen last. */
  run: string;
  jacket: string;
  board: string;
  /** 1: the left foot in front, 'regular'. -1: the right one, 'goofy'. */
  stance: 1 | -1;
  /** The dial at the right and the button at the left. */
  swapped: boolean;
  sound: boolean;
  slowMotion: boolean;
  /** How many runs were ridden to the end, and which lessons are over. */
  rides: number;
  lessons: string[];
  /** The player was asked for a name for the list of all players. */
  asked: boolean;
}

export function newProfile(): Profile {
  return { best: {}, goals: {}, run: RUNS[0]!.id, jacket: JACKETS[0]!.id, board: BOARDS[0]!.id, stance: 1, swapped: false, sound: true, slowMotion: true, rides: 0, lessons: [], asked: false };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const whole = (value: unknown, most: number): number => (typeof value === 'number' && Number.isFinite(value) ? Math.min(most, Math.max(0, Math.floor(value))) : 0);

export function readProfile(saved: unknown): Profile {
  const profile = newProfile();
  if (!isRecord(saved)) return profile;
  for (const { id } of RUNS) {
    const best = whole(isRecord(saved.best) ? saved.best[id] : 0, 9_999_999);
    if (best > 0) profile.best[id] = best;
    const goals = whole(isRecord(saved.goals) ? saved.goals[id] : 0, 7);
    if (goals > 0) profile.goals[id] = goals;
  }
  for (const key of ['swapped', 'sound', 'slowMotion', 'asked'] as const) if (typeof saved[key] === 'boolean') profile[key] = saved[key];
  if (saved.stance === -1) profile.stance = -1;
  profile.rides = whole(saved.rides, 1_000_000);
  if (Array.isArray(saved.lessons)) profile.lessons = saved.lessons.filter((lesson): lesson is string => typeof lesson === 'string').slice(0, 20);
  // What is chosen has to be open.
  const all = diamondsOf(profile);
  const run = RUNS.find(({ id }) => id === saved.run);
  if (run && run.opens <= all) profile.run = run.id;
  const jacket = JACKETS.find(({ id }) => id === saved.jacket);
  if (jacket && jacket.opens <= all) profile.jacket = jacket.id;
  const board = BOARDS.find(({ id }) => id === saved.board);
  if (board && board.opens <= all) profile.board = board.id;
  return profile;
}

/** How many of a run's three goals were reached. */
export const reached = (goals: number): number => (goals & 1) + ((goals >> 1) & 1) + ((goals >> 2) & 1);

/** All diamonds that the player has. */
export const diamondsOf = (profile: Profile): number => Object.values(profile.goals).reduce((sum, goals) => sum + reached(goals), 0);

/** What a run has brought, for the panel at its end. */
export interface Result {
  run: string;
  score: number;
  /** The best score before, 0 for none, and whether it was beaten. */
  before: number;
  record: boolean;
  /** For each goal: whether it was reached now, and whether that is new. */
  goals: { text: string; done: boolean; now: boolean; fresh: boolean }[];
  /** What the new diamonds have opened. */
  opened: { kind: 'run' | 'jacket' | 'board'; name: string }[];
}

/** Writes a finished run into the profile. */
export function bank(profile: Profile, run: string, tally: Tally, score: number): Result {
  const before = profile.best[run] ?? 0;
  const had = profile.goals[run] ?? 0;
  const diamonds = diamondsOf(profile);
  let has = had;
  const goals = goalsOf({ id: run }).map((goal, i) => {
    const now = goal.done(tally, score);
    if (now) has |= 1 << i;
    return { text: goal.text, now, done: (has & (1 << i)) !== 0, fresh: now && (had & (1 << i)) === 0 };
  });
  profile.goals[run] = has;
  if (score > before) profile.best[run] = score;
  profile.rides += 1;
  const after = diamondsOf(profile);
  const fresh = ({ opens }: { opens: number }): boolean => opens > diamonds && opens <= after;
  return {
    run,
    score,
    before,
    record: score > before,
    goals,
    opened: [
      ...RUNS.filter(fresh).map(({ name }) => ({ kind: 'run' as const, name })),
      ...JACKETS.filter(fresh).map(({ name }) => ({ kind: 'jacket' as const, name })),
      ...BOARDS.filter(fresh).map(({ name }) => ({ kind: 'board' as const, name })),
    ],
  };
}
