/** Runs from their files, and players for the tests: thumbs that are told what to do in every picture. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Input, Rider } from '../../src/sim/rider';
import { createSession, start, stepSession, type Cue, type Session } from '../../src/sim/session';
import { heightAt } from '../../src/world/ground';
import { unpackPlace, type Place } from '../../src/world/place';

/** Most tests look at every second picture of a phone only: the ride itself goes by steps of its own. */
export const FRAME = 1 / 30;
const FULL = Math.PI * 2;

const places = new Map<string, Place>();

/** A run as the game gets it. */
export function placeOf(id: string): Place {
  let place = places.get(id);
  if (!place) {
    const file = readFileSync(resolve(import.meta.dirname, `../../assets/runs/${id}.glb`));
    place = unpackPlace(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
    places.set(id, place);
  }
  return place;
}

export type Thumbs = (session: Session) => Partial<Input>;

/** Rides through the gates, and straight at the jumps that count. */
export const aim: Thumbs = ({ rider, gate, place }) => {
  if (rider.flight) return {};
  const { course, kickers } = place.ground;
  const next = course.plan.gates[gate];
  const kicker = kickers.find(({ big, y }) => big >= 0 && y > rider.y + 1);
  let [x, y] = [course.way(rider.y + 25), rider.y + 25];
  if (next && (!kicker || next[0] < kicker.y)) [x, y] = [course.way(next[0]) + next[1], next[0]];
  else if (kicker) [x, y] = [kicker.x, kicker.y - kicker.long];
  const steer = (Math.atan2(x - rider.x, Math.max(6, y - rider.y)) - Math.atan(course.lean(rider.y + 10))) / 0.9;
  return { steer: Math.max(-1, Math.min(1, steer)) };
};

/** The flight is long enough for a trick. */
export const flying = ({ flight }: Rider): boolean => flight !== null && flight.time + flight.left > 1.4;

/** Holds a flip until the snow is in sight again after so many turns: the thumb slides down, or does another `slide`. */
export const flips = (count: number, slide: Partial<Input> = {}): Thumbs => ({ rider }) => {
  if (!flying(rider) || rider.flight!.over >= FULL * count - 1.1) return {};
  return { hold: true, slideY: -1, ...slide };
};

/** Holds both until so many turns round a leaning axis are nearly done. */
export const corks = (turns: number, way = 1, slide: Partial<Input> = {}): Thumbs => (session) => {
  const input = flips(turns, slide)(session);
  return input.hold ? { ...input, steer: way } : input;
};

/** Holds the dial to one side until so many half turns are nearly done. */
export const spins = (halves: number, way = 1): Thumbs => ({ rider }) => (flying(rider) && Math.abs(rider.flight!.spin) < Math.PI * halves - 0.5 ? { steer: way } : {});

/** One after the other, the later ones on top. */
export const both = (...all: readonly Thumbs[]): Thumbs => (session) => Object.assign({}, ...all.map((thumbs) => thumbs(session))) as Partial<Input>;

export const nobody: Thumbs = () => ({});

/** Lets time go by, for so many seconds or until something is true, and tells what was heard. */
export function play(session: Session, thumbs: Thumbs, until: number | ((session: Session) => boolean), frame = FRAME): Cue[] {
  const cues: Cue[] = [];
  const most = typeof until === 'number' ? until : 200;
  for (let time = 0; time < most - 1e-9; time += frame) {
    if (typeof until !== 'number' && until(session)) break;
    stepSession(session, { steer: 0, hold: false, slideX: 0, slideY: 0, ...thumbs(session) }, frame);
    cues.push(...session.cues.splice(0));
  }
  return cues;
}

/** A session on a run, already on its way. */
export function dropped(id: string, { stance = 1, slowMotion = false }: { stance?: 1 | -1; slowMotion?: boolean } = {}): Session {
  const session = createSession(placeOf(id), stance, slowMotion);
  start(session);
  return session;
}

/** Puts the rider somewhere on the snow, on the way down the piste: `way` is in radians to the right of it. */
export function put(session: Session, at: number, side: number, speed: number, way = 0): void {
  const { rider, place } = session;
  const { course } = place.ground;
  const x = course.way(at) + side;
  Object.assign(rider, { mode: 'ride', x, y: at, z: heightAt(place.ground, x, at), speed, heading: Math.atan(course.lean(at)) + way, turn: 0, flight: null, press: 0, since: 9 });
  while (session.gate < course.plan.gates.length && course.plan.gates[session.gate]![0] < at) session.gate += 1;
}
