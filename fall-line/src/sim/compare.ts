/** The line of a ride, and where on it the ride was faster or slower than the best one before it. */
import type { Vec3 } from '../math/vec';
import { BEAT, placeAt, timeAt, type Tape } from './tape';

/** The stretch that made the greatest difference: how many seconds were won on it (or lost, less than nothing), and where that was. */
export interface Note {
  seconds: number;
  at: Vec3;
}

/** The length of a stretch, in beats, and the seconds that make one worth telling. */
const STRETCH = 80;
const WORTH = 0.08;

const beatsOf = (tape: Tape, seconds: number): number => Math.min(tape.count, Math.floor(seconds / BEAT) + 1);

/** The line of the first `seconds` of a tape. */
export const lineOf = (tape: Tape, seconds: number): Vec3[] => Array.from({ length: beatsOf(tape, seconds) }, (_, i) => placeAt(tape, i));

/** Seconds behind the best ride at every beat. */
function gapsOf(tape: Tape, count: number, best: Tape): number[] {
  return Array.from({ length: count }, (_, i) => i * BEAT - timeAt(best, placeAt(tape, i).y));
}

export function noteOf(tape: Tape, seconds: number, best: Tape | null): Note | null {
  if (!best) return null;
  const count = beatsOf(tape, seconds);
  const gaps = gapsOf(tape, count, best);
  let note: Note | null = null;
  for (let i = 0; i + STRETCH < count; i += 4) {
    const won = gaps[i]! - gaps[i + STRETCH]!;
    if (Math.abs(won) > Math.max(WORTH, Math.abs(note?.seconds ?? 0))) note = { seconds: won, at: placeAt(tape, i + STRETCH / 2) };
  }
  return note;
}
