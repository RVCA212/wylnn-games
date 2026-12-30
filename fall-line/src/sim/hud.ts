/** What there is to read over the ride: the clock and the speed, what to do now, and how the last landing was. */
import { clamp01, step } from '../math/numbers';
import type { Profile } from './profile';
import { STEP } from './racer';
import { clockOf, gapOf, type Cue } from './session';
import { callOf, type Show } from './show';
import { speedOf } from './words';

/** A few words in a plate. `tone`: 0 plain, 1 good, -1 bad. */
export interface Note {
  text: string;
  tone: -1 | 0 | 1;
}

/** The clock, the speed and the way down. `render/dash.ts` draws them. */
export interface Dials {
  millis: number;
  /** Seconds behind the best ride, or null without one. */
  gap: number | null;
  /** The time to beat, as long as there is no gap to it yet. */
  best: number | null;
  /** The speed in the units of the player. */
  speed: number;
  unit: 'mph' | 'km/h';
  /** How far down the slope the racer is, 0 to 1, and their ghost. */
  at: number;
  ghost: number | null;
  /** 1 right after something that cost speed, and then less. */
  lost: number;
  /** 1 when the clock has stopped: it is bigger then. */
  stopped: number;
  /** How much of the clock is there, 0 to 1, and how much of the rest. */
  shown: number;
  dials: number;
}

/** Seconds that a word about the ride stays. */
const STAYS = 1.7;
/** So many landings in the ring, and a player knows how it goes. So many rides, and they know how to steer, or so many pictures in a turn. */
const TAUGHT = 4;
const RIDDEN = 2;
const TURNED = 40;

export interface Hud {
  /** What happened last, and when it was. */
  told: { note: Note; at: number } | null;
  /** Pictures in which the skis were on their edges. */
  turned: number;
}

export const createHud = (): Hud => ({ told: null, turned: 0 });

const HITS = { tree: 'Hit a tree', rock: 'Hit a rock', landing: 'Crash landing' } as const;

/** The word about what has just happened. What it cost or gave is part of it. */
export function tell(hud: Hud, cue: Cue, now: number, metric: boolean): void {
  const much = (speed: number): string => `${Math.max(1, speedOf(Math.abs(speed), metric))} ${metric ? 'km/h' : 'mph'}`;
  let note: Note | null = null;
  if (cue.kind === 'fall') note = { text: HITS[cue.why], tone: -1 };
  else if (cue.kind === 'graze') note = { text: `Clipped a ${cue.why}, lost ${much(cue.lost)}`, tone: -1 };
  else if (cue.kind === 'land' && cue.landing.quality !== 'small') {
    const { quality, cost } = cue.landing;
    if (cost > 0) note = { text: `${quality === 'early' ? 'Too early' : 'Missed the ring'}, lost ${much(cost)}`, tone: -1 };
    else note = { text: `${quality === 'perfect' ? 'Perfect' : 'Good'} landing${cost < 0 ? `, +${much(cost)}` : ''}`, tone: 1 };
  }
  if (note) hud.told = { note, at: now };
}

/** At the gate, and after a break: the ride waits for the first touch. */
export const GO: Note = { text: 'Tap to go', tone: 0 };

/** What there is to read at this moment. Who has not ridden much yet is told what the thumbs are for. */
export function noteNow(hud: Hud, show: Show, { landings, rides, swapped }: Pick<Profile, 'landings' | 'rides' | 'swapped'>): Note | null {
  const { scene, session, clock } = show;
  if (scene === 'gate') return GO;
  if (scene !== 'run' || session.millis !== null) return null;
  if (hud.told && clock - hud.told.at < STAYS) return hud.told.note;
  if (Math.abs(session.racer.edge) > 0.25) hud.turned += 1;
  const call = landings + session.tally.good < TAUGHT ? callOf(show) : null;
  if (call?.kind === 'jump') return { text: 'Tap to jump', tone: 0 };
  if (call) return { text: 'Tap when the ring closes', tone: call.now ? 1 : 0 };
  return rides < RIDDEN && hud.turned < TURNED ? { text: `Slide your ${swapped ? 'right' : 'left'} thumb to steer`, tone: 0 } : null;
}

/** `best`: the best time on this slope, or null. */
export function dialsOf(hud: Hud, show: Show, metric: boolean, best: number | null): Dials {
  const { scene, session, after, ghost, place, controls, time, clock, replay } = show;
  const { long } = place.ground.course.plan;
  const { told } = hud;
  // The first metres say nothing yet.
  const gap = session.steps * STEP > 1 ? gapOf(session) : null;
  const { millis } = session;
  return {
    millis: replay ? Math.min(replay.time * 1000, millis ?? Infinity) : clockOf(session),
    gap,
    best: gap === null && millis === null ? best : null,
    speed: speedOf(session.racer.speed, metric),
    unit: metric ? 'km/h' : 'mph',
    at: clamp01(session.racer.y / long),
    ghost: ghost ? clamp01(ghost.pose.y / long) : null,
    lost: told && told.note.tone < 0 ? clamp01(1 - (clock - told.at) / STAYS) : 0,
    stopped: scene === 'run' ? step(0, 0.35, after) : scene === 'result' ? 1 : 0,
    shown: scene === 'gate' ? controls : scene === 'result' ? clamp01(1 - time / 0.3) : scene === 'run' || scene === 'replay' ? 1 : 0,
    dials: scene === 'replay' ? 0 : 1 - clamp01(after / 0.3),
  };
}
