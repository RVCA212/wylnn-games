/** One way down: the rider, the points, the jumps that are done, and what the player is told about it. */
import { copy } from '../math/vec';
import { clamp, step } from '../math/numbers';
import { groundAt, type Spot } from '../world/ground';
import type { Place } from '../world/place';
import { GATE_HALF } from '../world/runs';
import { createBody, moveBody, strayOf, type Body } from './body';
import { createCamera, moveCamera, shakeCamera, type Camera } from './camera';
import { createPose, poseOf, type Leaving, type Pose } from './pose';
import { createRider, dropIn, stepRider, type Events, type Flight, type Input, type Landing, type Rider } from './rider';
import { WORTH, trickOf, type Trick } from './tricks';

/** What the player hears and feels. */
export type Cue = 'go' | 'pop' | 'lift' | 'flip' | 'spin' | 'grab' | 'land' | 'heavy' | 'perfect' | 'trick' | 'big' | 'shaky' | 'fall' | 'tree' | 'net' | 'up' | 'gate' | 'miss' | 'flow' | 'finish';

/** How each of the jumps that count stands: still to come, next, done with a trick, or passed without one. */
export type Diamond = 'later' | 'now' | 'done' | 'missed';

/** A sign for the player. */
export interface Callout {
  id: number;
  title: string;
  /** What else there was to the trick, in smaller letters. */
  extras: readonly string[];
  points: number;
  /** A word about the landing. */
  tag: '' | 'Perfect' | 'Shaky' | 'Fall';
  big: boolean;
}

/** What the way down was like, for the end. */
export interface Tally {
  tricks: Trick[];
  best: Trick | null;
  bestPoints: number;
  gates: number;
  gatesInAll: number;
  perfects: number;
  falls: number;
  /** The longest flight, in seconds, and the highest speed, in metres a second. */
  air: number;
  fastest: number;
  time: number;
}

/** A part of the ride to look at again. */
export interface Tape {
  poses: Pose[];
  /** Seconds between two poses. */
  beat: number;
  title: string;
  points: number;
}

export interface Session {
  place: Place;
  rider: Rider;
  camera: Camera;
  body: Body;
  pose: Pose;
  leaving: Leaving;
  ahead: Spot;
  /** Seconds since the start, and how much of the last picture's time went by for the rider. */
  time: number;
  pace: number;
  passed: number;
  slowMotion: boolean;
  phase: 'gate' | 'run' | 'done';
  /** Seconds since the finish line. */
  after: number;
  score: number;
  /** How many good things came one after the other. */
  chain: number;
  diamonds: Diamond[];
  /** For each gate: 0 to come, 1 taken, -1 missed. */
  gates: Int8Array;
  gate: number;
  callout: Callout | null;
  cues: Cue[];
  tally: Tally;
  film: { recent: Pose[]; clock: number; keep: number; at: number; best: Tape | null; next: { title: string; points: number } | null };
}

export const GATE_POINTS = 50;
const CHAINS = [3, 6, 10, 15] as const;
const STEP = 1 / 120;
const TAPE_BEAT = 1 / 40;
/** Seconds of the ride before and after a flight that belong to its film. */
const BEFORE_FLIGHT = 0.9;
const AFTER_FLIGHT = 0.8;

/** The points count this many times. */
export function timesOf(chain: number): number {
  let times = 1;
  for (const mark of CHAINS) if (chain >= mark) times += 0.5;
  return times;
}

export function createSession(place: Place, stance: 1 | -1, slowMotion: boolean): Session {
  const { plan } = place.ground.course;
  const big = plan.jumps.filter((jump) => jump.big).length;
  const session: Session = {
    place,
    rider: createRider(place.ground, stance),
    camera: createCamera(),
    body: createBody(),
    pose: createPose(),
    leaving: { up: { x: 0, y: 0, z: 1 } },
    ahead: { z: 0, gx: 0, gy: 0 },
    time: 0,
    pace: 1,
    passed: 0,
    slowMotion,
    phase: 'gate',
    after: 0,
    score: 0,
    chain: 0,
    diamonds: Array.from({ length: big }, (_, i) => (i === 0 ? 'now' : 'later')),
    gates: new Int8Array(plan.gates.length),
    gate: 0,
    callout: null,
    cues: [],
    tally: { tricks: [], best: null, bestPoints: 0, gates: 0, gatesInAll: plan.gates.length, perfects: 0, falls: 0, air: 0, fastest: 0, time: 0 },
    film: { recent: [], clock: 0, keep: 0, at: 0, best: null, next: null },
  };
  settle(session, 0);
  return session;
}

/** Brings the picture of the rider and the camera to where the ride is. */
function settle(session: Session, dt: number): void {
  const { rider, place, ahead } = session;
  if (rider.flight) groundAt(place.ground, rider.x + rider.vx * rider.flight.left, rider.y + rider.vy * rider.flight.left, ahead);
  poseOf(rider, session.leaving, ahead, session.pose);
  moveBody(session.body, session.pose, dt, place.ground);
  moveCamera(session.camera, rider, place.ground, dt, strayOf(session.body));
}

export function start(session: Session): void {
  if (session.phase !== 'gate') return;
  session.phase = 'run';
  dropIn(session.rider);
  session.cues.push('go');
}

let calls = 0;

/** A trick comes to the snow. */
function count(session: Session, flight: Flight, landing: Landing, hit: number): void {
  const { rider, tally } = session;
  const trick = trickOf(flight, rider.stance);
  shakeCamera(session.camera, hit);
  tally.air = Math.max(tally.air, flight.time);
  if (landing !== 'crash') session.cues.push(hit > 9 ? 'heavy' : 'land');
  const jump = flight.kicker >= 0 ? session.place.ground.kickers[flight.kicker]!.big : -1;
  if (landing === 'crash') {
    if (trick) session.callout = { id: (calls += 1), title: trick.core, extras: trick.extras, points: 0, tag: 'Fall', big: false };
    session.chain = 0;
    pass(session, jump, false);
    return;
  }
  if (!trick) {
    pass(session, jump, false);
    return;
  }
  const times = timesOf(session.chain);
  const points = Math.round((trick.points * WORTH[landing] * times) / 10) * 10 + (landing === 'perfect' && trick.flips + trick.halves > 0 ? 100 : 0);
  if (landing === 'shaky') session.chain = 0;
  else link(session);
  session.score += points;
  tally.tricks.push(trick);
  if (landing === 'perfect') tally.perfects += 1;
  const great = trick.points >= 1100;
  if (points > tally.bestPoints) {
    tally.bestPoints = points;
    tally.best = trick;
    session.film.next = { title: trick.core, points };
    session.film.keep = AFTER_FLIGHT;
  }
  session.callout = { id: (calls += 1), title: trick.core, extras: trick.extras, points, tag: landing === 'perfect' ? 'Perfect' : landing === 'shaky' ? 'Shaky' : '', big: great };
  session.cues.push(great ? 'big' : 'trick');
  if (landing === 'perfect') session.cues.push('perfect');
  if (landing === 'shaky') session.cues.push('shaky');
  pass(session, jump, true);
}

/** One more good thing in a row. */
function link(session: Session): void {
  const before = timesOf(session.chain);
  session.chain += 1;
  if (timesOf(session.chain) > before) session.cues.push('flow');
}

/** One of the jumps that count is behind the rider. */
function pass(session: Session, jump: number, done: boolean): void {
  if (jump < 0) return;
  const { diamonds } = session;
  if (diamonds[jump] === 'done') return;
  diamonds[jump] = done ? 'done' : 'missed';
  for (let i = 0; i < jump; i += 1) if (diamonds[i] === 'now' || diamonds[i] === 'later') diamonds[i] = 'missed';
  if (jump + 1 < diamonds.length && diamonds[jump + 1] === 'later') diamonds[jump + 1] = 'now';
}

function meetGates(session: Session, before: number): void {
  const { rider, gates, place } = session;
  const { plan, way } = place.ground.course;
  while (session.gate < plan.gates.length && rider.y >= plan.gates[session.gate]![0]) {
    const [at, side] = plan.gates[session.gate]!;
    const share = rider.y > before ? clamp((at - before) / (rider.y - before), 0, 1) : 1;
    const x = rider.x - rider.vx * STEP * (1 - share);
    const hit = Math.abs(x - way(at) - side) < GATE_HALF + 0.35 && rider.mode !== 'fall';
    gates[session.gate] = hit ? 1 : -1;
    session.gate += 1;
    if (hit) {
      session.score += Math.round(GATE_POINTS * timesOf(session.chain));
      session.tally.gates += 1;
      link(session);
      session.cues.push('gate');
    } else {
      session.chain = Math.floor(session.chain / 2);
      session.cues.push('miss');
    }
  }
}

function copyPose(pose: Pose): Pose {
  return { ...pose, nose: copy(pose.nose), up: copy(pose.up) };
}

/** The last seconds are always on film. When a trick was the best so far, they are kept. */
function record(session: Session, passed: number): void {
  const { film, rider } = session;
  film.clock += passed;
  if (film.clock < TAPE_BEAT) return;
  film.clock %= TAPE_BEAT;
  film.recent.push(copyPose(session.pose));
  if (!rider.flight && !film.next && film.recent.length > BEFORE_FLIGHT / TAPE_BEAT) film.recent.shift();
  if (film.recent.length > 400) film.recent.shift();
  if (film.next && !rider.flight) {
    film.keep -= TAPE_BEAT;
    if (film.keep <= 0 || rider.mode === 'fall') {
      film.best = { poses: film.recent, beat: TAPE_BEAT, ...film.next };
      film.next = null;
      film.recent = [];
    }
  }
}

/** Moves everything on by the time of one picture. */
export function stepSession(session: Session, input: Input, dt: number): void {
  const { rider, tally } = session;
  // In a trick time goes slower, and it is back to normal when the snow comes.
  const { flight } = rider;
  let pace = 1;
  if (session.slowMotion && flight && session.phase === 'run') {
    const busy = Math.max(clamp(Math.abs(flight.flipRate) / 4, 0, 1), clamp(Math.abs(flight.spinRate) / 5, 0, 1) * 0.8, flight.held * 0.8);
    const long = step(1.2, 2, flight.time + flight.left);
    pace = 1 - 0.42 * busy * long * step(0.18, 0.5, flight.left);
  }
  session.pace += (pace - session.pace) * (1 - Math.exp(-dt * 9));
  const passed = dt * session.pace;
  session.passed = passed;

  const events: Events = {
    onLeave(now, popped) {
      if (popped) session.cues.push(now.kicker >= 0 ? 'lift' : 'pop');
    },
    onLand(now, landing, hit) {
      count(session, now, landing, hit);
    },
    onFall(why) {
      tally.falls += 1;
      session.chain = 0;
      shakeCamera(session.camera, 12);
      session.cues.push(why === 'tree' ? 'tree' : 'fall');
    },
    onNet() {
      session.cues.push('net');
    },
    onUp() {
      session.cues.push('up');
    },
    onFinish() {
      session.phase = 'done';
      tally.time = session.time;
      session.cues.push('finish');
    },
  };
  const steps = Math.max(1, Math.ceil(passed / STEP - 0.01));
  const slice = passed / steps;
  if (passed > 0) {
    for (let i = 0; i < steps; i += 1) {
      const before = rider.y;
      const was = { way: rider.flight?.way ?? 0, grab: rider.flight?.grab ?? '', quick: Math.abs(rider.flight?.spinRate ?? 0) > 2 };
      stepRider(rider, session.place, input, slice, events);
      meetGates(session, before);
      const now = rider.flight;
      if (now) {
        if (now.way !== 0 && was.way === 0) session.cues.push('flip');
        if (now.grab !== '' && was.grab === '') session.cues.push('grab');
        if (Math.abs(now.spinRate) > 2 && !was.quick) session.cues.push('spin');
      }
    }
  }
  if (session.phase === 'run') session.time += passed;
  if (session.phase === 'done') session.after += dt;
  tally.fastest = Math.max(tally.fastest, rider.speed);
  // A jump that the rider went round is passed as well.
  const { kickers } = session.place.ground;
  for (const kicker of kickers) if (kicker.big >= 0 && rider.y > kicker.y + 30 && !rider.flight && session.diamonds[kicker.big] === 'now') pass(session, kicker.big, false);
  settle(session, passed);
  record(session, passed);
}
