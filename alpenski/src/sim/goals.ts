/** The three rides of a day, and what there is to do on each of them besides getting down. Every goal is a diamond. */
import { points } from '../ui/theme';
import type { MoodId } from '../render/moods';
import { STAGES } from './ground';
import type { Hard } from './rider';
import type { Tally } from './session';

export interface Goal {
  text: string;
  done(tally: Tally, score: number): boolean;
}

export interface Ride {
  id: MoodId;
  name: string;
  hard: Hard;
  /** How hard it is, in a word, and what is harder about it. */
  grade: string;
  goals: readonly [Goal, Goal, Goal];
}

const score = (n: number): Goal => ({ text: `Score ${points(n)}`, done: (_, now) => now >= n });

export const RIDES: readonly [Ride, Ride, Ride] = [
  {
    id: 'morning',
    name: 'First Laps',
    hard: 0,
    grade: 'Easy',
    goals: [{ text: 'Land a flip', done: ({ tricks }) => tricks.some(({ flips }) => flips > 0) }, { text: 'Slide a rail for 15 m', done: ({ tricks }) => tricks.some(({ metres }) => metres >= 15) }, score(3000)],
  },
  {
    id: 'sunset',
    name: 'Golden Session',
    hard: 1,
    grade: 'Medium',
    goals: [{ text: `A trick on all ${STAGES.length} parts`, done: ({ stages }) => stages === STAGES.length }, { text: 'Land 3 different grabs', done: ({ tricks }) => new Set(tricks.map(({ grab }) => grab).filter(Boolean)).size >= 3 }, score(6000)],
  },
  {
    id: 'night',
    name: 'Night Shift',
    hard: 2,
    grade: 'Hard',
    goals: [{ text: 'Land a cork or a misty', done: ({ tricks }) => tricks.some(({ flips, halves }) => flips > 0 && halves > 0) }, { text: '5,000 without a fall', done: ({ falls }, now) => falls === 0 && now >= 5000 }, score(10000)],
  },
];

export const rideOf = (id: string): Ride => RIDES.find((ride) => ride.id === id) ?? RIDES[0];
