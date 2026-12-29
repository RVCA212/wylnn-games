/**
 * What the golfer does besides the swing: it waggles the club and looks at the target before a shot, watches the
 * ball afterwards, holds the finish of a good strike, and shows what it thinks of the result.
 *
 * None of it touches the game: the meter, the strike and the ball do not know of it.
 */
import type { Play } from '../sim/play';
import type { Contact } from '../sim/clubs';
import { newManner, type Manner } from './rig';

/** The golfer breathes in and out about every four seconds. */
const BREATHS = 1.5;
/** It goes through what it does before a shot once in this many seconds, for the first time after the pause. */
const ROUTINE = 9.5;
const PAUSE = 0.7;
/** How high the eyes are, and how far they are from the line of the shot. */
const EYES = 1.6;
const ASIDE = 0.85;
/** The finish of a strike is held for so many seconds. */
const HELD: Record<Contact, number> = { perfect: 2.4, good: 1.9, fair: 1.1, poor: 0.75, fat: 0.6, thin: 0.6 };

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
const smoothstep = (from: number, to: number, value: number): number => {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
const toward = (value: number, goal: number, most: number): number => value + clamp(goal - value, -most, most);

export interface Acting {
  manner: Manner;
  phase: Play['phase'] | null;
}

export const newActing = (): Acting => ({ manner: newManner(), phase: null });

/** Turns the eyes to the ball. */
function watch(play: Play, manner: Manner): void {
  const { ball, shotFrom, land } = play;
  const { heading } = play.plan;
  const [dx, dz] = [ball.x - shotFrom.x, ball.z - shotFrom.z];
  const along = dx * Math.sin(heading) - dz * Math.cos(heading);
  const beside = dx * Math.cos(heading) + dz * Math.sin(heading) + ASIDE;
  const high = ball.y - land.heightAt(shotFrom.x, shotFrom.z) - EYES;
  manner.turn = clamp(Math.atan2(along, beside), 0, 1.6);
  manner.up = clamp(Math.atan2(high, Math.hypot(along, beside)), -0.9, 0.6);
}

/** Works out what the golfer does at this moment, a little time after the last. */
export function act(acting: Acting, play: Play, dt: number): Manner {
  const { manner } = acting;
  const { phase, time } = play;
  const putt = play.club === 'P';
  // A new shot is a new start: the golfer stands at another place.
  if (phase !== acting.phase && (phase === 'aim' || phase === 'intro') && acting.phase !== 'swing') Object.assign(manner, newManner());
  acting.phase = phase;
  manner.breath = Math.sin(play.clock * BREATHS);

  if (phase === 'aim') {
    const at = time < PAUSE ? 0 : (time - PAUSE) % ROUTINE;
    // Two waggles, and then a look at the target. Over a putt the golfer only looks, twice.
    manner.waggle = !putt && at < 2.3 ? Math.sin((Math.PI * at) / 1.15) ** 2 * (at < 1.15 ? 0.8 : 1) : 0;
    const look = (from: number, to: number): number => smoothstep(from, from + 0.55, at) * (1 - smoothstep(to - 0.55, to, at));
    manner.look = Math.max(look(2.7, 5), putt ? look(0, 2.2) : 0);
    manner.turn = 1.25;
    manner.up = -0.12;
    return manner;
  }
  if (phase === 'swing' || phase === 'intro') {
    // The tap may come in the middle of it: the club and the eyes go back to the ball at once.
    manner.waggle = toward(manner.waggle, 0, dt * 7);
    manner.look = toward(manner.look, 0, dt * 5);
    return manner;
  }

  // ---- The ball is gone.
  const contact = play.lastSwing?.contact ?? 'fair';
  const kind = phase === 'result' ? play.outcome?.kind : undefined;
  const holed = kind === 'holed';
  const missed = putt ? kind === 'play' : kind === 'water' || kind === 'out';
  const bad = !putt && phase === 'flight' && HELD[contact] < 1 && time > HELD[contact];
  watch(play, manner);
  manner.look = toward(manner.look, phase === 'result' || time > 0.2 ? 1 : 0, dt / 0.4);
  manner.rest = toward(manner.rest, phase === 'result' || time > (putt ? 0.9 : HELD[contact]) ? 1 : 0, dt / (putt ? (holed ? 0.4 : 0.95) : 1.6));
  manner.slump = toward(manner.slump, missed || bad ? 1 : 0, dt / 0.6);
  // Down go the eyes, and the head says no.
  manner.turn += manner.slump * (0.7 + 0.16 * Math.sin(play.clock * 8) - manner.turn);
  manner.up += manner.slump * (-0.85 - manner.up);
  manner.cheer = toward(manner.cheer, holed ? 1 : 0, dt);
  return manner;
}
