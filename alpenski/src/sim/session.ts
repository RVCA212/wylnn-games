/** One way down the park: the skier, the points, the parts that are done, and what the player is told about it. */
import { clamp, mix, step } from '../math/numbers';
import { createBody, moveBody, type Body } from './body';
import { createCamera, moveCamera, shakeCamera, type Camera } from './camera';
import { STAGES, groundAt, railAt, type Ground, type Spot } from './ground';
import { calmDown, createPose, poseOf, type Leaving, type Pose } from './pose';
import { createRider, dropIn, railUnder, standUp, stepRider, type Events, type Flight, type Hard, type Input, type Landing, type Rider, type Slide } from './rider';
import { WORTH, slideOf, trickOf, type Trick } from './tricks';
import type { Tumble } from './tumble';

/** What the player hears and feels. */
export type Cue = 'go' | 'pop' | 'lift' | 'flip' | 'spin' | 'grab' | 'land' | 'heavy' | 'rail' | 'box' | 'perfect' | 'trick' | 'big' | 'shaky' | 'fall' | 'release' | 'flow' | 'finish';

/** How each part of the park stands: still to come, next, done with a trick, or passed without one. */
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
  /** How many parts of the park had a trick. */
  stages: number;
  /** Metres on rails. */
  metres: number;
  perfects: number;
  falls: number;
  /** The longest flight, in seconds, and the highest speed, in metres a second. */
  air: number;
  fastest: number;
}

/** What stays from one ride to the next. */
export interface Place {
  ground: Ground;
  tumble: Tumble;
}

export interface Session {
  place: Place;
  hard: Hard;
  rider: Rider;
  camera: Camera;
  body: Body;
  pose: Pose;
  leaving: Leaving;
  ahead: Spot;
  /** Seconds since the start, and how much of the last picture's time went by for the skier. */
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
  /** A rail that is behind the skier, but does not count before they are safely on the snow. */
  slide: { slide: Slide; stage: number } | null;
  callout: Callout | null;
  cues: Cue[];
  tally: Tally;
  /** The seconds after the finish at which the skier began to cheer. `null`: they do not. */
  cheer: number | null;
}

const STEP = 1 / 120;
/** Two good things in a row give half as much again, and so on, up to three times the points. */
export const timesOf = (chain: number): number => 1 + 0.5 * Math.min(4, Math.floor(chain / 2));

export function createSession(place: Place, hard: Hard, slowMotion: boolean): Session {
  const session: Session = {
    place,
    hard,
    rider: createRider(place.ground),
    camera: createCamera(),
    body: createBody(place.tumble),
    pose: createPose(),
    leaving: { up: { x: 0, y: 0, z: 1 }, bank: null },
    ahead: { z: 0, gx: 0, gy: 0 },
    time: 0,
    pace: 1,
    passed: 0,
    slowMotion,
    phase: 'gate',
    after: 0,
    score: 0,
    chain: 0,
    diamonds: STAGES.map((_, i) => (i === 0 ? 'now' : 'later')),
    slide: null,
    callout: null,
    cues: [],
    tally: { tricks: [], best: null, bestPoints: 0, stages: 0, metres: 0, perfects: 0, falls: 0, air: 0, fastest: 0 },
    cheer: null,
  };
  settle(session, 0);
  return session;
}

const spot: Spot = { z: 0, gx: 0, gy: 0 };

/** Brings the picture of the skier and the camera to where the ride is. */
function settle(session: Session, dt: number): void {
  const { rider, place, ahead } = session;
  const soon = rider.flight ? rider.flight.left : 0.1;
  const [x, y] = [rider.x + rider.vx * soon, rider.y + rider.vy * soon];
  const { gx, gy } = groundAt(place.ground, x, y, spot);
  const rail = rider.flight && railUnder(place.ground.rails, x, y);
  // Where a flight ends can change from one picture to the next. The skier takes a moment to see it.
  const seen = rider.flight ? 1 - Math.exp(-dt * 14) : 1;
  ahead.gx = mix(ahead.gx, rail ? 0 : gx, seen);
  ahead.gy = mix(ahead.gy, rail ? railAt(rail, y).slope : gy, seen);
  poseOf(rider, session.leaving, ahead, session.pose, dt);
  if (session.phase === 'done') calmDown(session.pose, session.after, session.cheer === null ? -1 : session.after - session.cheer);
  if (rider.mode === 'fall') place.tumble.show(session.body);
  else moveBody(session.body, session.pose, dt);
  moveCamera(session.camera, rider, place.ground, dt);
}

export function start(session: Session): void {
  if (session.phase !== 'gate') return;
  session.phase = 'run';
  dropIn(session.rider);
  session.cues.push('go');
}

let calls = 0;

/** A trick comes to the snow, or onto a rail. */
function count(session: Session, flight: Flight, landing: Landing, hit: number, onRail: boolean): void {
  const { tally } = session;
  const flown = trickOf(flight);
  const { slide } = session;
  const trick = slide ? slideOf(slide.slide, flown) : flown;
  const stage = slide?.stage ?? flight.stage;
  session.slide = null;
  shakeCamera(session.camera, hit);
  if (!flight.offRail) tally.air = Math.max(tally.air, flight.time);
  if (landing !== 'crash' && !onRail && flight.time > 0.25) session.cues.push(hit > 8 ? 'heavy' : 'land');
  if (landing === 'crash') {
    if (trick) session.callout = { id: (calls += 1), title: trick.core, extras: trick.extras, points: 0, tag: 'Fall', big: false };
    session.chain = 0;
    return;
  }
  if (!trick) return;
  const times = timesOf(session.chain);
  // Straight down again is no art: a landing is perfect after a turn.
  const perfect = landing === 'perfect' && trick.flips + trick.halves > 0;
  const points = Math.round((trick.points * WORTH[landing] * times) / 10) * 10 + (perfect ? 100 : 0);
  if (landing === 'shaky') session.chain = 0;
  else {
    session.chain += 1;
    if (timesOf(session.chain) > times) session.cues.push('flow');
  }
  session.score += points;
  tally.tricks.push(trick);
  tally.metres += trick.metres;
  if (perfect) tally.perfects += 1;
  if (points > tally.bestPoints) {
    tally.bestPoints = points;
    tally.best = trick;
  }
  const great = trick.points >= 1100;
  session.callout = { id: (calls += 1), title: trick.core, extras: trick.extras, points, tag: perfect ? 'Perfect' : landing === 'shaky' ? 'Shaky' : '', big: great };
  session.cues.push(great ? 'big' : 'trick');
  if (perfect) session.cues.push('perfect');
  if (landing === 'shaky') session.cues.push('shaky');
  if (stage >= 0 && session.diamonds[stage] !== 'done') {
    session.diamonds[stage] = 'done';
    tally.stages += 1;
  }
}

/** Parts of the park that are behind the skier are passed, and the next one is on. */
function pass({ diamonds, rider, place, slide }: Session): void {
  let next = true;
  for (let i = 0; i < diamonds.length; i += 1) {
    if (diamonds[i] === 'done') continue;
    const end = i === 0 ? 80 : Math.max(...place.ground.jumps.filter(({ stage }) => stage === i).map(({ y }) => y)) + 12;
    const waits = rider.flight?.stage === i || slide?.stage === i || rider.slide?.rail.stage === i;
    if (rider.y > end && !waits && rider.mode !== 'fall') diamonds[i] = 'missed';
    else if (next) {
      diamonds[i] = 'now';
      next = false;
    } else diamonds[i] = 'later';
  }
}

/** Moves everything on by the time of one picture. */
export function stepSession(session: Session, input: Input, dt: number): void {
  const { rider, tally, place, hard } = session;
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
      if (popped) session.cues.push(now.jump ? 'lift' : 'pop');
    },
    onLand(now, landing, hit, rail) {
      count(session, now, landing, hit, rail !== null);
    },
    onRail({ box }) {
      session.cues.push(box ? 'box' : 'rail');
    },
    onSlid(slide) {
      session.slide = { slide, stage: slide.rail.stage };
    },
    onFall() {
      tally.falls += 1;
      session.chain = 0;
      session.slide = null;
      shakeCamera(session.camera, 12);
      session.cues.push('fall');
      place.tumble.begin(rider, session.body);
      rider.flight = null;
    },
    onFinish() {
      session.phase = 'done';
      session.cues.push('finish');
    },
  };
  const world = { ground: place.ground, hard, events };
  if (rider.mode === 'fall') {
    const { released } = place.tumble;
    const over = place.tumble.pass(rider, passed);
    if (place.tumble.released > released) session.cues.push('release');
    if (over) {
      session.body.last = place.tumble.leave(rider);
      session.body.blend = 1;
      standUp(rider, place.ground, rider.x, rider.y);
    }
  } else if (passed > 0) {
    const steps = Math.max(1, Math.ceil(passed / STEP - 0.01));
    const slice = passed / steps;
    for (let i = 0; i < steps && (rider.mode as Rider['mode']) !== 'fall'; i += 1) {
      const was = { way: rider.flight?.way ?? 0, grab: rider.flight?.grab ?? '', quick: Math.abs(rider.flight?.spinRate ?? 0) > 2 };
      stepRider(rider, world, input, slice);
      const now = rider.flight;
      if (now) {
        if (now.way !== 0 && was.way === 0) session.cues.push('flip');
        if (now.grab !== '' && now.grab !== was.grab) session.cues.push('grab');
        if (Math.abs(now.spinRate) > 2 && !was.quick && !now.offRail) session.cues.push('spin');
      }
    }
  }
  if (session.phase === 'run') {
    session.time += passed;
    pass(session);
  } else if (session.phase === 'done') session.after += dt;
  tally.fastest = Math.max(tally.fastest, rider.speed);
  settle(session, passed);
}
