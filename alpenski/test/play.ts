/** Players for the tests: thumbs that are told what to do in every picture. */
import { createGround } from '../src/sim/ground';
import type { Hard, Input } from '../src/sim/rider';
import { createSession, start, stepSession, type Cue, type Place, type Session } from '../src/sim/session';
import { createTumble } from '../src/sim/tumble';
import { readPoses } from './poses';

export const FRAME = 1 / 60;
export const place: Place = { ground: createGround(), tumble: createTumble(readPoses()) };
export type Thumbs = (session: Session) => Partial<Input>;

/** Holds the button on the way up to a jump, and does something in the flight off it. */
export const over = (stage: number, trick: Thumbs): Thumbs => (session) => {
  const { rider } = session;
  if (rider.flight) return rider.flight.stage === stage && rider.flight.jump ? trick(session) : {};
  const { y } = place.ground.jumps.find((jump) => jump.stage === stage)!;
  return { hold: rider.y > y - 12 && rider.y < y + 5 };
};
/** Holds a flip until so many turns are nearly done. */
export const flips = (count: number, more: Partial<Input> = {}): Thumbs => ({ rider }) => (rider.flight!.over < Math.PI * 2 * count - 1.65 ? { hold: true, slideY: -1, ...more } : {});
export const grabs = (slideX: number): Thumbs => ({ rider }) => ({ hold: rider.flight!.left > 0.35, slideX });
export const spins = (halves: number, way: 1 | -1 = 1): Thumbs => ({ rider }) => (Math.abs(rider.flight!.spin) < Math.PI * halves - 0.9 ? { steer: way } : {});

/** Rides down, or until `stop`. `x` is where the ride begins. */
export function ride(thumbs: Thumbs, { hard = 0, x = 0, stop, each }: { hard?: Hard; x?: number; stop?: (session: Session) => boolean; each?: (session: Session) => void } = {}): { session: Session; cues: Cue[] } {
  const session = createSession(place, hard, true);
  session.rider.x = x;
  start(session);
  const cues: Cue[] = [];
  for (let t = 0; t < 90 && session.phase !== 'done' && !stop?.(session); t += FRAME) {
    stepSession(session, { steer: 0, hold: false, slideX: 0, slideY: 0, ...thumbs(session) }, FRAME);
    cues.push(...session.cues.splice(0));
    each?.(session);
  }
  return { session, cues };
}
