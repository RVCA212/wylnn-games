/** One ride from the start to the finish, with its clock: what happens in it, and what there is to tell about it. */
import type { Place } from '../world/place';
import { STEP, createRacer, go, stepRacer, type Events, type Input, type Landing, type Racer } from './racer';
import { createRecorder, record, timeAt, type Recorder, type Tape } from './tape';

/** Something to hear, to feel or to read. */
export type Cue =
  | { kind: 'go' | 'up' | 'net' | 'close' }
  | { kind: 'pop'; power: number }
  | { kind: 'land'; landing: Landing }
  | { kind: 'fall'; why: 'tree' | 'rock' | 'landing' }
  | { kind: 'graze'; why: 'tree' | 'rock'; lost: number }
  | { kind: 'finish'; millis: number };

export interface Tally {
  /** The highest speed, in metres a second. */
  top: number;
  /** Seconds in the air. */
  air: number;
  /** Flights with a ring, and how many of them ended in it. */
  jumps: number;
  good: number;
  falls: number;
  /** Trunks that went by within an arm's length. */
  close: number;
}

export interface Session {
  place: Place;
  racer: Racer;
  /** Where the racer was one step ago: the picture shows them in between. */
  was: { x: number; y: number; z: number };
  /** Steps since the start, and the time that is not ridden yet. */
  steps: number;
  debt: number;
  /** The time from the start to the finish in thousandths of a second, or null before that. */
  millis: number | null;
  tally: Tally;
  cues: Cue[];
  recorder: Recorder;
  /** The best ride so far, to race against. */
  best: Tape | null;
}

export function createSession(place: Place, best: Tape | null = null): Session {
  const racer = createRacer(place.ground);
  return { place, racer, was: { x: racer.x, y: racer.y, z: racer.z }, steps: 0, debt: 0, millis: null, tally: { top: 0, air: 0, jumps: 0, good: 0, falls: 0, close: 0 }, cues: [], recorder: createRecorder(), best };
}

const eventsOf = (session: Session): Events => ({
  onGo: () => session.cues.push({ kind: 'go' }),
  onPop: (power) => session.cues.push({ kind: 'pop', power }),
  onLand(landing) {
    const { tally } = session;
    if (landing.quality !== 'small') tally.jumps += 1;
    if (landing.quality === 'good' || landing.quality === 'perfect') tally.good += 1;
    session.cues.push({ kind: 'land', landing });
  },
  onFall(why) {
    session.tally.falls += 1;
    session.cues.push({ kind: 'fall', why });
  },
  onGraze: (why, lost) => session.cues.push({ kind: 'graze', why, lost }),
  onClose() {
    session.tally.close += 1;
    session.cues.push({ kind: 'close' });
  },
  onUp: () => session.cues.push({ kind: 'up' }),
  onNet: () => session.cues.push({ kind: 'net' }),
  onFinish(ago) {
    if (session.millis !== null) return;
    session.millis = Math.max(1, Math.round((session.steps * STEP - ago) * 1000));
    session.cues.push({ kind: 'finish', millis: session.millis });
  },
});

/** The gate opens, and the clock runs. */
export function start(session: Session): void {
  if (session.racer.mode !== 'gate') return;
  go(session.racer, eventsOf(session));
}

/** Lets time go by. A slow phone rides the same way as a fast one: the ride only knows whole steps. */
export function stepSession(session: Session, input: Input, dt: number): void {
  const { racer, tally } = session;
  if (racer.mode === 'gate') return;
  const events = eventsOf(session);
  session.debt = Math.min(session.debt + dt, 0.12);
  let { tap } = input;
  while (session.debt >= STEP) {
    session.debt -= STEP;
    session.steps += 1;
    Object.assign(session.was, { x: racer.x, y: racer.y, z: racer.z });
    stepRacer(racer, session.place, { ...input, tap }, STEP, events);
    tap = false;
    record(session.recorder, racer);
    if (session.millis === null) {
      tally.top = Math.max(tally.top, racer.speed);
      if (racer.flight) tally.air += STEP;
    }
  }
}

/** What the clock shows, in thousandths of a second. */
export const clockOf = ({ millis, steps, debt }: Session): number => millis ?? Math.round((steps * STEP + debt) * 1000);

/** Seconds behind the best ride at this place of the slope, less than nothing when ahead. Null when there is nothing to race against. */
export function gapOf(session: Session): number | null {
  const { best, racer, steps, millis } = session;
  if (!best || racer.mode === 'gate' || millis !== null) return null;
  return steps * STEP - timeAt(best, racer.y);
}
