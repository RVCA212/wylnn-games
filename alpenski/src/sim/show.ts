/**
 * What is on the screen from the title to the results, one picture after the other: who stands where, from where one
 * looks, and what is told to the player. The React part only asks for the next picture and shows the panels.
 */
import { clamp01, step } from '../math/numbers';
import { moveBody } from './body';
import { coach, createCoach, type Coach } from './coach';
import { rideOf } from './goals';
import { poseOf } from './pose';
import type { Profile } from './profile';
import type { Input } from './rider';
import { createSession, start, stepSession, type Place, type Session } from './session';
import { between, finishView, gateView, gearView, swing, type View } from './views';

/** `drop`: the camera goes to its place behind the skier, and the start beeps. */
export type Scene = 'title' | 'gear' | 'drop' | 'run' | 'result';

/** `finish`: the ride is over and the results can come. */
export type Sign = 'beep' | 'finish';

export type Rules = Pick<Profile, 'mood' | 'slowMotion' | 'lessons'>;

export interface Show {
  place: Place;
  session: Session;
  coach: Coach;
  scene: Scene;
  /** Seconds in this scene, and altogether. */
  time: number;
  clock: number;
  /** What one sees now. */
  view: View;
  /** The way of the camera from the last scene into this one. */
  from: View | null;
  long: number;
  /** How much of the two controls shows, 0 to 1. */
  controls: number;
  /** The share of the picture that a panel covers from below: what it is, and what the camera has made of it so far. */
  covered: number;
  cover: number;
  signs: Sign[];
}

/** Seconds from the button to the start: the first time with a flight of the camera, then only as long as one needs to get ready. */
const DROP = 1.4;
const DROP_AGAIN = 0.7;
/** Seconds between the finish line and the results. */
const AFTER_FINISH = 1.8;
/** Seconds in which the camera goes round the skier to its place behind the results. */
const ROUND = 2.4;
/** Without a thumb on anything. */
export const IDLE: Readonly<Input> = { steer: 0, hold: false, slideX: 0, slideY: 0 };

export function createShow(place: Place, rules: Rules, covered = 0.4): Show {
  const show: Show = {
    place,
    session: createSession(place, rideOf(rules.mood).hard, rules.slowMotion),
    coach: createCoach(rules.lessons),
    scene: 'title',
    time: 0,
    clock: 0,
    view: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 50 },
    from: null,
    long: 0,
    controls: 0,
    covered,
    cover: covered,
    signs: [],
  };
  wait(show, 0);
  Object.assign(show.view, goalOf(show));
  return show;
}

/** A new ride down the park. */
export function again(show: Show, rules: Rules): void {
  show.session = createSession(show.place, rideOf(rules.mood).hard, rules.slowMotion);
  show.coach = createCoach([...show.coach.known]);
  show.from = null;
}

export function enter(show: Show, scene: Scene): void {
  const { scene: before } = show;
  show.scene = scene;
  show.time = 0;
  const near = (before === 'title' || before === 'gear') && scene !== 'result' && scene !== 'run';
  show.from = near || scene === 'result' ? { ...show.view } : null;
  show.long = scene === 'drop' ? DROP - 0.15 : scene === 'result' ? ROUND : 1.1;
  if (scene === 'drop') show.signs.push('beep');
}

/** The skier at the top: they breathe, look down the park, and get ready. */
function wait(show: Show, dt: number): void {
  const { session, clock } = show;
  const { rider, pose, body } = session;
  poseOf(rider, session.leaving, session.ahead, pose, dt);
  pose.look = 0.4 * Math.sin(clock * 0.43) * step(0.1, 0.6, Math.abs(Math.sin(clock * 0.43)));
  const ready = show.scene === 'drop' ? step(0.35, 0.9, show.time / dropTime(show)) : 0;
  pose.calm = 0.75 * (1 - ready);
  pose.tuck = 0.05 + 0.05 * Math.sin(clock * 1.7) + 0.4 * ready;
  moveBody(body, pose, dt);
}

const dropTime = (show: Show): number => (show.from ? DROP : DROP_AGAIN);

function goalOf(show: Show): View {
  const { scene, session, place, clock, cover } = show;
  const { x, y, z } = session.rider;
  if (scene === 'gear') return gearView(place.ground, x, y, z, clock, cover);
  if (scene === 'title') return gateView(place.ground, x, y, z, clock, cover);
  if (scene === 'result') return finishView(place.ground, x, y, z, show.time, session.rider.backwards, cover);
  return session.camera;
}

/** Moves everything on by the time of one picture. */
export function stepShow(show: Show, input: Input, dt: number): void {
  const { session } = show;
  show.time += dt;
  show.clock += dt;
  show.cover += (show.covered - show.cover) * (1 - Math.exp(-dt * 7));
  if (show.scene === 'title' || show.scene === 'gear') wait(show, dt);
  if (show.scene === 'drop') {
    const long = dropTime(show);
    if (show.time > long / 2 && show.time - dt <= long / 2) show.signs.push('beep');
    if (show.time < long) wait(show, dt);
    else {
      start(session);
      show.scene = 'run';
      show.time = 0;
    }
  }
  if (show.scene === 'run') {
    const before = session.after;
    stepSession(session, input, dt);
    coach(show.coach, session, input, dt);
    if (session.after >= AFTER_FINISH && before < AFTER_FINISH) show.signs.push('finish');
  }
  if (show.scene === 'result') stepSession(session, IDLE, dt);
  const goal = goalOf(show);
  const t = show.from && show.scene !== 'run' ? show.time / show.long : 1;
  const { rider } = session;
  Object.assign(show.view, t >= 1 || !show.from ? goal : show.scene !== 'drop' ? swing(show.place.ground, show.from, goal, rider.x, rider.y, t) : between(show.from, goal, t));
  const wish = show.scene === 'drop' ? clamp01((show.time - (show.from ? 0.7 : 0.1)) / 0.4) : show.scene === 'run' ? 1 - clamp01(session.after / 0.4) : 0;
  show.controls = show.scene === 'drop' ? Math.max(show.controls, wish) : wish;
}
