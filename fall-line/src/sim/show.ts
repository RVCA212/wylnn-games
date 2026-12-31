/**
 * What is on the screen from the title to the results, one picture after the other: who is where, and from where one
 * looks. The React part only asks for the next picture and shows the panels.
 */
import { clamp, clamp01, mix, step } from '../math/numbers';
import type { Vec3 } from '../math/vec';
import { MOOD } from '../world/light';
import { SUMMIT } from '../world/massif';
import { heightAt } from '../world/ground';
import type { Place } from '../world/place';
import { createBody, moveBody, strayOf, type Body } from './body';
import { createCamera, moveCamera, type Camera } from './camera';
import { lineOf, noteOf, type Note } from './compare';
import { calmDown, createPose, poseOf, type Pose, type Riding } from './pose';
import { GOOD, STEP, acrossOf, lipAhead, EARLIEST, type Input } from './racer';
import { createReplay, filmOf, type Replay } from './replay';
import { clockOf, createSession, start, stepSession, type Session } from './session';
import { lengthOf, momentOf, type Tape } from './tape';
import { between, finishView, flyOut, gateView, highView, swing, type View, type Window } from './views';

/** `gate`: the racer waits for the player's sign. `peak`: the whole mountain, before there is a line on it. */
export type Scene = 'title' | 'gate' | 'run' | 'result' | 'replay' | 'peak';

/** `result`: the ride is over and the panel can come. `replayed`: the film is over. */
export type Sign = 'result' | 'replayed';

interface Figure {
  pose: Pose;
  body: Body;
}

export interface Show {
  place: Place;
  session: Session;
  scene: Scene;
  /** Seconds in this scene, and altogether. */
  time: number;
  clock: number;
  racer: Figure;
  /** The best ride so far, and how much of it there is to see. */
  ghost: (Figure & { tape: Tape; fade: number }) | null;
  camera: Camera;
  /** What one sees now. */
  view: View & { rush: number };
  /** The way of the camera from another view into this one: seconds so far, and altogether. */
  from: View | null;
  gone: number;
  long: number;
  /** Seconds since the finish line. */
  after: number;
  /** There is something to be glad about. */
  happy: boolean;
  /** How much of the controls shows, 0 to 1. */
  controls: number;
  /** The part of the picture that the results leave free, and the width of the picture for each unit of its height. */
  window: Window;
  wide: number;
  /** The ridden line on the mountain. */
  marks: Vec3[];
  note: Note | null;
  replay: Replay | null;
  signs: Sign[];
  sunRight: boolean;
}

/** The racer stands at the gate. */
const WAITS: ReadonlySet<Scene> = new Set(['title', 'gate', 'peak']);
/** Seconds between the finish line and the results, and until the camera is over the valley. */
const AFTER_FINISH = 3;
const RISE = 2.6;
/** The ring closes in the last seconds of a flight. */
const CLOSES = 0.9;
/** Without a thumb on anything. */
export const IDLE: Readonly<Input> = { steer: 0, brake: 0, tap: false };

const figure = (): Figure => ({ pose: createPose(), body: createBody() });

export function createShow(place: Place, best: Tape | null): Show {
  const show: Show = {
    place,
    session: createSession(place, best),
    scene: 'title',
    time: 0,
    clock: 0,
    racer: figure(),
    ghost: null,
    camera: createCamera(),
    view: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 58, rush: 0 },
    from: null,
    gone: 0,
    long: 1,
    after: 0,
    happy: false,
    controls: 0,
    window: { left: 0.08, top: 0.15, right: 0.92, low: 0.52 },
    wide: 0.46,
    marks: [],
    note: null,
    replay: null,
    signs: [],
    sunRight: MOOD.sunSide > 0,
  };
  stepShow(show, IDLE, 0);
  return show;
}

/** Another ride down the same slope, from the gate. */
export function again(show: Show, best: Tape | null): void {
  const { scene, view } = show;
  const near = scene === 'title';
  Object.assign(show, {
    session: createSession(show.place, best), scene: 'gate', time: 0, racer: figure(), camera: createCamera(), after: 0, happy: false, marks: [], note: null, replay: null,
    ghost: best && { ...figure(), tape: best, fade: 0 },
  });
  // From the title the camera goes to its place behind the racer. From anywhere else it is there almost at once.
  show.from = near ? { ...view } : gateView(show.place.ground, show.session.racer, show.clock);
  show.gone = 0;
  show.long = near ? 1.3 : 0.7;
}

/** Back to the title. */
export function home(show: Show): void {
  Object.assign(show, { session: createSession(show.place, null), scene: 'title', time: 0, racer: figure(), camera: createCamera(), ghost: null, after: 0, happy: false, marks: [], note: null, replay: null, from: null });
}

/** From the title up over the valley. */
export function survey(show: Show): void {
  Object.assign(show, { scene: 'peak', time: 0, from: { ...show.view }, gone: 0, long: RISE });
}

/** The sign to go. */
export function leaveGate(show: Show): void {
  if (show.scene !== 'gate') return;
  show.scene = 'run';
  show.time = 0;
  start(show.session);
}

/** The camera rises over the valley, and the line is drawn on the mountain. */
export function rise(show: Show): void {
  const { session, scene, view } = show;
  const seconds = (session.millis ?? 0) / 1000;
  show.marks = lineOf(session.recorder.tape, seconds);
  show.note = noteOf(session.recorder.tape, seconds, session.best);
  show.scene = 'result';
  show.replay = null;
  show.from = scene === 'run' ? { ...view } : null;
  show.gone = 0;
  show.long = RISE;
  show.time = scene === 'run' ? 0 : RISE;
}

/** The ride that has just ended, once more. */
export function playAgain(show: Show): void {
  const { session, place } = show;
  show.replay = createReplay(place, session.recorder.tape, (session.millis ?? 0) / 1000, show.sunRight);
  show.racer = figure();
  show.scene = 'replay';
  show.time = 0;
  show.from = null;
}

/** Where the racer is in the picture. The ride goes in whole steps, the picture does not: it shows them in between. */
function ridingOf({ racer, was, debt }: Session): Riding {
  const t = racer.mode === 'gate' ? 1 : debt / STEP;
  const { mode, vx, vy, vz, speed, heading, edge, turn, tuck, crouch, wobble, flight } = racer;
  return { mode, x: mix(was.x, racer.x, t), y: mix(was.y, racer.y, t), z: mix(was.z, racer.z, t), vx, vy, vz, speed, heading, edge, turn, tuck, crouch, wobble, across: acrossOf(racer), left: flight?.left ?? 0 };
}

/** The racer at the gate: they breathe, and look down the slope. Before the player comes they stand there at ease. */
function wait(show: Show, dt: number): void {
  const { session, racer, place, clock, scene } = show;
  poseOf(racer.pose, ridingOf(session), place.ground, -1, dt);
  if (scene !== 'gate') Object.assign(racer.pose, { calm: 1, lookX: 0.3 * Math.sin(clock * 0.43) * step(0.1, 0.6, Math.abs(Math.sin(clock * 0.43))) });
  moveBody(racer.body, racer.pose, dt, place.ground);
}

/** The ghost of the best ride at the same time of it. Close to the racer or to the eye it is not there: it would only be in the way. */
function haunt(show: Show, dt: number): void {
  const { ghost, session, place, racer, view } = show;
  if (!ghost) return;
  const time = clockOf(session) / 1000;
  const running = session.millis === null;
  if (running) {
    poseOf(ghost.pose, { ...momentOf(ghost.tape, time) }, place.ground, session.steps ? time : -1, dt);
    moveBody(ghost.body, ghost.pose, dt, place.ground);
  }
  const { x, y, z } = ghost.pose;
  const off = Math.hypot(x - racer.pose.x, y - racer.pose.y, z - racer.pose.z);
  const eye = Math.hypot(x - view.x, y - view.y, z + 0.8 - view.z);
  const wish = running && time < lengthOf(ghost.tape) ? clamp01((off - 1.4) / 2.4) * clamp01((eye - 1.8) / 2.2) : 0;
  ghost.fade += (wish - ghost.fade) * (1 - Math.exp(-dt * 6));
}

/** Moves everything on by the time of one picture. */
export function stepShow(show: Show, input: Input, dt: number): void {
  const { session, racer, place, camera } = show;
  const { ground } = place;
  show.time += dt;
  show.clock += dt;
  show.gone += dt;
  if (WAITS.has(show.scene)) wait(show, dt);
  else if (show.replay) {
    const { replay } = show;
    const before = replay.time;
    replay.time += dt;
    poseOf(racer.pose, momentOf(replay.tape, replay.time), ground, replay.time, dt);
    const over = replay.time - (session.millis ?? 0) / 1000;
    if (over > 0) calmDown(racer.pose, over, show.happy);
    moveBody(racer.body, racer.pose, dt, ground);
    if (replay.time >= replay.end && before < replay.end) show.signs.push('replayed');
  } else {
    const before = show.after;
    stepSession(session, session.millis === null ? input : IDLE, dt);
    if (session.millis !== null) show.after += dt;
    poseOf(racer.pose, ridingOf(session), ground, session.steps * STEP, dt);
    if (show.after > 0) calmDown(racer.pose, show.after, show.happy);
    moveBody(racer.body, racer.pose, dt, ground);
    if (show.scene === 'run' && show.after >= AFTER_FINISH && before < AFTER_FINISH) show.signs.push('result');
  }
  haunt(show, dt);
  if (!show.replay) moveCamera(camera, racer.pose, ground, dt, strayOf(racer.body));

  // ---- From where one looks.
  const { pose } = racer;
  const goal = goalOf(show, dt);
  // The racer still slides to a stop while the camera leaves them.
  if (show.from && show.scene === 'result') {
    show.from.x += pose.vx * dt;
    show.from.y += pose.vy * dt;
    show.from.z += pose.vz * dt;
  }
  const t = show.from ? show.gone / show.long : 1;
  if (t >= 1) show.from = null;
  const seen = !show.from ? goal : show.scene === 'result' || show.scene === 'peak' ? flyOut(ground, show.from, pose, goal, halfway(show), t) : between(show.from, goal, t);
  Object.assign(show.view, seen, { rush: 'rush' in goal ? goal.rush : 0 });
  if (show.scene === 'run' && show.after > TURNS) {
    const front = finishView(ground, pose, show.after - TURNS, show.sunRight ? 1 : -1);
    Object.assign(show.view, swing(ground, camera, front, pose.x, pose.y, (show.after - TURNS) / 1.5), { rush: camera.rush * clamp01(1 - (show.after - TURNS)) });
  }
  const wish = show.scene === 'gate' ? clamp01((show.time - (show.long > 1 ? 0.6 : 0.1)) / 0.4) : show.scene === 'run' ? 1 - clamp01(show.after / 0.4) : 0;
  show.controls = show.scene === 'gate' ? Math.max(show.controls, wish) : wish;
}

/** So many seconds after the finish the camera begins to go round the racer. */
const TURNS = 0.7;

/** The start and the finish. */
export const endsOf = ({ ground }: Place): [Vec3, Vec3] => {
  const { way, plan } = ground.course;
  return [0, plan.long].map((y) => ({ x: way(y), y, z: heightAt(ground, way(y), y) })) as [Vec3, Vec3];
};

/** The middle of the slope. */
function halfway({ place: { ground } }: Show): Vec3 {
  const { way, plan } = ground.course;
  return { x: way(plan.long / 2), y: plan.long / 2, z: heightAt(ground, way(plan.long / 2), plan.long / 2) };
}

function goalOf(show: Show, dt: number): View | Camera {
  const { scene, session, place, clock, camera, replay, racer, marks, window, wide } = show;
  if (scene === 'title') return gateView(place.ground, session.racer, clock);
  if (replay) return filmOf(replay, racer.pose, place.ground, dt);
  if (scene === 'result' || scene === 'peak') {
    const every = Math.max(1, Math.floor(marks.length / 40));
    return highView([SUMMIT, ...endsOf(place), ...marks.filter((_, i) => i % every === 0)], window, wide);
  }
  return camera;
}

/** What the button is good for now: a jump at the lip ahead, or the landing. `open` tells how far the ring still is from its target. */
export interface Call {
  kind: 'jump' | 'land';
  open: number;
  now: boolean;
}

export function callOf({ scene, session, place }: Show): Call | null {
  const { racer, millis } = session;
  if (scene !== 'run' || millis !== null) return null;
  const { flight } = racer;
  if (flight) return flight.counts && flight.pressed < 0 ? { kind: 'land', open: clamp(flight.left / CLOSES, 0, 1), now: flight.left <= GOOD } : null;
  if (racer.mode !== 'ride' || racer.ready >= 0) return null;
  const lip = lipAhead(racer, place.ground.kickers, EARLIEST);
  return lip ? { kind: 'jump', open: lip.time / EARLIEST, now: true } : null;
}

/** The parts of the show that the stage draws. */
export interface Shown {
  pose: Pose;
  body: Body;
  ghost: { body: Body; fade: number } | null;
  view: View & { rush: number };
  /** The place of the landing, and the ring round it. */
  ring: { spot: { x: number; y: number; z: number; gx: number; gy: number }; open: number; now: boolean } | null;
  /** How deep the loose snow is, 0 to 1. */
  deep: number;
  /** Seconds that have gone by for the racer since the last picture. */
  passed: number;
  /** How far the wand at the start is open, 0 to 1. */
  wand: number;
  /** How loud the crowd is, 0 to 1. */
  loud: number;
  /** Smoke shoots up at the finish. */
  smoke: boolean;
  marks: readonly Vec3[];
  /** How much of the line on the mountain is drawn, 0 to 1. */
  drawn: number;
  /** 1 while one looks at the whole mountain from over the valley. */
  aloft: number;
}

export function shownOf(show: Show, dt: number): Shown {
  const { session, racer, ghost, view, scene, replay, time, marks, place } = show;
  const { pose, body } = racer;
  const finish = session.millis === null ? Infinity : session.millis / 1000;
  const ridden = replay ? replay.time : clockOf(session) / 1000;
  const flight = scene === 'run' ? session.racer.flight : null;
  const call = callOf(show);
  const { long } = place.ground.course.plan;
  const after = replay ? replay.time - finish : show.after;
  const caught = flight && flight.pressed >= 0 && flight.pressed <= GOOD ? { open: clamp(flight.left / CLOSES, 0, 1), now: true } : null;
  const target = call?.kind === 'land' ? call : caught;
  return {
    pose,
    body,
    ghost: ghost && scene === 'run' ? ghost : null,
    view,
    ring: flight && target ? { spot: flight.spot, open: target.open, now: target.now } : null,
    deep: replay ? 0 : session.racer.deep,
    passed: WAITS.has(scene) ? 0 : dt,
    wand: WAITS.has(scene) ? 0 : step(0.02, 0.24, ridden),
    loud: WAITS.has(scene) ? 0 : step(long - 260, long - 20, pose.y),
    smoke: after > 0 && after < 1.5,
    marks,
    drawn: scene === 'result' ? clamp01((time - RISE * 0.55) / 1.5) : 0,
    aloft: scene === 'result' || scene === 'peak' ? step(RISE * 0.25, RISE * 0.8, time) : 0,
  };
}
