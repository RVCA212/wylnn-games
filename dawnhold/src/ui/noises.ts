/**
 * The noises of the people on screen: tools, feet, talk and the effort of a fight. They are
 * worked out from what the figures are doing, so that a tool sounds at the
 * moment it lands. What happens to the player's clan is a cue instead (see
 * session.ts).
 *
 * Nothing here knows about React or Skia, so all of it can be tested.
 */
import { flatX, flatY } from '../draw/camera';
import { motionTurns } from '../draw/models';
import type { Unit } from '../sim/world';
import { onScreen, sees, type Session } from './session';

export type Noise = 'chop' | 'pick' | 'hammer' | 'march' | 'hooves' | 'talk' | 'effort';

/**
 * The shortest and the longest time between two noises of a kind, in seconds,
 * so that a crowd is not one long noise.
 */
const GAPS: Record<Noise, readonly [number, number]> = {
  // Settlers cut wood and mine all the time: only a stroke now and then is heard.
  chop: [12, 30],
  pick: [12, 30],
  hammer: [0.25, 0.6],
  march: [0.45, 0.6],
  hooves: [0.45, 0.6],
  talk: [7, 16],
  effort: [1.2, 3],
};

/** At this zoom and closer, the noises are at their loudest. */
const NEAR_ZOOM = 40;

export interface Listener {
  /** The value of `session.time` from which each kind of noise may sound again. */
  next: Partial<Record<Noise, number>>;
}

export function createListener(): Listener {
  return { next: {} };
}

/** What a unit sounds like right now, or null when it is quiet. */
export function noiseOf(unit: Unit): Noise | null {
  switch (unit.action) {
    case 'work':
      if (unit.order.kind !== 'gather') return 'hammer';
      return unit.order.resource === 'wood' ? 'chop' : unit.order.resource === 'ore' ? 'pick' : null;
    case 'walk':
      return unit.type === 'rider' ? 'hooves' : unit.type === 'settler' ? null : 'march';
    case 'fight':
      return 'effort';
    case 'stand':
      return unit.type === 'settler' ? 'talk' : null;
  }
}

/**
 * Plays what the people on screen do in the last `dt` seconds. `play` gets a
 * loudness from 0 to 1: people at the edge of the screen, or far below the
 * camera, are softer. Call it once for each frame, after `advance`.
 */
export function listen(listener: Listener, session: Session, dt: number, play: (noise: Noise, loudness: number) => void, random: () => number = Math.random): void {
  const { camera, time } = session;
  for (const unit of session.world.units) {
    const noise = noiseOf(unit);
    if (!noise || unit.hp <= 0 || !onScreen(session, unit.x, unit.y) || !sees(session, unit.x, unit.y)) continue;
    const [shortest, longest] = GAPS[noise];
    const gap = shortest + (longest - shortest) * random();
    const next = listener.next[noise];
    if (next === undefined && noise === 'talk') {
      // Nobody talks the moment the match starts.
      listener.next.talk = time + gap / 2;
      continue;
    }
    if (next !== undefined && time < next) continue;
    // A tool lands, and a stride starts, when the motion of the figure starts again.
    const moves = unit.action === 'work' || unit.action === 'walk';
    if (moves && Math.floor(motionTurns(unit, time)) === Math.floor(motionTurns(unit, time - dt))) continue;

    listener.next[noise] = time + gap;
    const across = (flatX(unit.x - camera.x, unit.y - camera.y) * camera.zoom) / (session.width / 2);
    const down = (flatY(unit.x - camera.x, unit.y - camera.y) * camera.zoom) / (session.height / 2);
    const away = Math.min(1, Math.hypot(across, down));
    play(noise, (1 - 0.6 * away) * Math.min(1, camera.zoom / NEAR_ZOOM));
  }
}
