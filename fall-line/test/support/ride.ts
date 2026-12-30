/** Slopes from their files, and rides on them. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createSession, start, stepSession, type Cue, type Session } from '../../src/sim/session';
import { groundAt } from '../../src/world/ground';
import { unpackPlace, type Place } from '../../src/world/place';
import { FRAME, type Thumbs } from './thumbs';

export * from './thumbs';

const places = new Map<string, Place>();

/** A slope as the game gets it. */
export function placeOf(id: string): Place {
  let place = places.get(id);
  if (!place) {
    const file = readFileSync(resolve(import.meta.dirname, `../../assets/runs/${id}.glb`));
    place = unpackPlace(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
    places.set(id, place);
  }
  return place;
}

/** Lets time go by, for so many seconds or until something is true, and tells what was heard. */
export function play(session: Session, thumbs: Thumbs, until: number | ((session: Session) => boolean), frame = FRAME, each: (session: Session) => void = () => {}): Cue[] {
  const cues: Cue[] = [];
  const most = typeof until === 'number' ? until : 200;
  for (let time = 0; time < most - 1e-9; time += frame) {
    if (typeof until !== 'number' && until(session)) break;
    stepSession(session, { steer: 0, brake: 0, tap: false, ...thumbs(session) }, frame);
    cues.push(...session.cues.splice(0));
    each(session);
  }
  return cues;
}

export const done = ({ millis }: Session): boolean => millis !== null;

/** A session on a slope, already on its way. */
export function dropped(id: string): Session {
  const session = createSession(placeOf(id));
  start(session);
  return session;
}

/** Puts the racer somewhere on the snow, on the way down a run (-1: the middle one): `way` is in radians to the right of it. */
export function put(session: Session, at: number, side: number, speed: number, way = 0, lane = -1): void {
  const { racer, place } = session;
  const { course } = place.ground;
  const x = course.middle(lane, at) + side;
  const heading = Math.atan(course.bend(lane, at)) + way;
  const { z, gx, gy } = groundAt(place.ground, x, at, { z: 0, gx: 0, gy: 0 });
  const [fx, fy] = [Math.sin(heading), Math.cos(heading)];
  const up = gx * fx + gy * fy;
  const level = speed / Math.hypot(1, up);
  Object.assign(racer, { mode: 'ride', x, y: at, z, vx: fx * level, vy: fy * level, vz: up * level, gx, gy, speed, heading, turn: 0, flight: null, since: 9, kick: 0 });
  session.cues.length = 0;
}
