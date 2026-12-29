/**
 * What is on the screen from the title to the results, one picture after the other: who stands where, from where one
 * looks, and what is told to the player. The React part only asks for the next picture and shows the panels.
 */
import { clamp01, mix, step, clamp } from '../math/numbers';
import { heightAt } from '../world/ground';
import { MOODS } from '../world/light';
import type { Place } from '../world/place';
import { sunSideOf } from '../world/runs';
import { normalize, type Vec3 } from '../math/vec';
import { moveBody, type Body } from './body';
import { coach, createCoach, type Coach } from './coach';
import { poseOf, type Pose } from './pose';
import type { Profile } from './profile';
import { createReplay, stepReplay, type Replay } from './replay';
import type { Input } from './rider';
import { createSession, start, stepSession, type Session } from './session';
import { between, finishView, gateView, gearView, type View } from './views';

/** `drop`: the camera goes to its place behind the rider, and the start beeps. */
export type Scene = 'title' | 'gear' | 'drop' | 'run' | 'result';

/** `cut`: the picture jumps to another place. `finish`: the ride is over and the results can come. */
export type Sign = 'beep' | 'cut' | 'finish';

export interface Show {
  place: Place;
  session: Session;
  coach: Coach;
  replay: Replay | null;
  scene: Scene;
  /** Seconds in this scene, and altogether. */
  time: number;
  clock: number;
  /** What one sees now. */
  view: View & { rush: number };
  /** The way of the camera from the last scene into this one. */
  from: View | null;
  long: number;
  /** How far the rider is up in the air for the choice of gear, 0 to 1. */
  hop: number;
  /** How much of the two controls shows, 0 to 1. */
  controls: number;
  /** The share of the picture that a panel covers from below: what it is, and what the camera has made of it so far. */
  covered: number;
  cover: number;
  signs: Sign[];
  sunRight: boolean;
  stance: 1 | -1;
}

/** Seconds from the button to the start: the first time with a flight of the camera, then only as long as one needs to get ready. */
const DROP = 1.5;
const DROP_AGAIN = 0.8;
/** Seconds between the finish line and the results. */
const AFTER_FINISH = 2.1;
/** Without a thumb on anything. */
export const IDLE: Readonly<Input> = { steer: 0, flip: false, slideX: 0, slideY: 0 };

export function createShow(place: Place, profile: Pick<Profile, 'stance' | 'slowMotion' | 'lessons'>, covered = 0.4): Show {
  const { plan } = place.ground.course;
  const side = sunSideOf(plan, MOODS.find(({ id }) => id === plan.mood)!);
  const show: Show = {
    place,
    session: createSession(place, profile.stance, profile.slowMotion),
    coach: createCoach(profile.lessons),
    replay: null,
    scene: 'title',
    time: 0,
    clock: 0,
    view: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 50, rush: 0 },
    from: null,
    long: 0,
    hop: 0,
    controls: 0,
    covered,
    cover: covered,
    signs: [],
    sunRight: Math.sin((side * Math.PI) / 180) > 0,
    stance: profile.stance,
  };
  wait(show, 0);
  Object.assign(show.view, goalOf(show));
  return show;
}

/** A new ride down the same run. */
export function again(show: Show, profile: Pick<Profile, 'stance' | 'slowMotion' | 'lessons'>): void {
  show.session = createSession(show.place, profile.stance, profile.slowMotion);
  show.coach = createCoach(profile.lessons);
  show.replay = null;
  show.stance = profile.stance;
  show.hop = 0;
  show.from = null;
}

export function enter(show: Show, scene: Scene): void {
  const { scene: before } = show;
  show.scene = scene;
  show.time = 0;
  const near = (before === 'title' || before === 'gear') && scene !== 'result' && scene !== 'run';
  show.from = near ? { ...show.view } : null;
  show.long = scene === 'drop' ? DROP - 0.15 : 0.7;
  if (scene === 'result') {
    const { best } = show.session.film;
    show.replay = best ? createReplay(best, show.place.ground, show.sunRight, show.cover) : null;
    show.signs.push('cut');
  }
  if (scene === 'drop') show.signs.push('beep');
}

/** The rider at the gate: they breathe, look down the run, and get ready. For the choice of gear they jump and show their board. */
function wait(show: Show, dt: number): void {
  const { session, clock } = show;
  const { rider, pose, body, place } = session;
  rider.stance = show.stance;
  poseOf(rider, session.leaving, session.ahead, pose);
  show.hop = clamp01(show.hop + (show.scene === 'gear' ? dt : -dt) / 0.62);
  if (show.hop <= 0) {
    pose.lookX = 0.34 * Math.sin(clock * 0.43) * step(0.1, 0.6, Math.abs(Math.sin(clock * 0.43)));
    pose.tuck = 0.1 + 0.09 * Math.sin(clock * 1.7) + (show.scene === 'drop' ? 0.45 * step(0.35, 0.9, show.time / dropTime(show)) : 0);
    pose.tip = 0.02 * Math.sin(clock * 0.8);
    moveBody(body, pose, dt);
    return;
  }
  const t = show.hop * show.hop * (3 - 2 * show.hop);
  // The chest looks to the camera, and the underside of the board a little too.
  const side = show.sunRight ? 1 : -1;
  const turned = pose.stance * side > 0 ? 0 : Math.PI;
  const angle = turned * t + 0.16 * Math.sin(clock * 0.9) * t;
  const up: Vec3 = normalize({ x: mix(pose.up.x, -0.62 * side, t), y: mix(pose.up.y, 0.1, t), z: mix(pose.up.z, 0.78, t) });
  const nose: Vec3 = { x: Math.sin(angle), y: Math.cos(angle), z: 0.12 * t };
  const flat = nose.x * up.x + nose.y * up.y + nose.z * up.z;
  pose.mode = 'air';
  pose.up = up;
  pose.nose = normalize({ x: nose.x - up.x * flat, y: nose.y - up.y * flat, z: nose.z - up.z * flat });
  pose.z = heightAt(place.ground, rider.x, rider.y) + 1.12 * t + 0.05 * Math.sin(clock * 1.4) * t;
  pose.grab = 'Method';
  pose.held = clamp((show.hop - 0.45) / 0.5, 0, 1);
  pose.airTime = 1;
  pose.airLeft = 1;
  pose.vx = pose.vy = 0;
  pose.vz = 0;
  moveBody(body, pose, dt);
}

const dropTime = (show: Show): number => (show.from ? DROP : DROP_AGAIN);

function goalOf(show: Show): View {
  const { scene, session, place, clock, sunRight, cover } = show;
  const { rider } = session;
  if (scene === 'gear') return gearView(place.ground, rider.x, rider.y, rider.z, clock, sunRight, cover);
  if (scene === 'title') return gateView(place.ground, rider.x, rider.y, rider.z, clock, sunRight, cover);
  if (scene === 'result') return show.replay?.camera ?? finishView(place.ground, rider.x, rider.y, rider.z, clock, sunRight, cover);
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
  if (show.scene === 'result') {
    if (show.replay) {
      show.replay.covered = show.cover;
      if (stepReplay(show.replay, dt)) show.signs.push('cut');
    } else stepSession(session, IDLE, dt);
  }
  const goal = goalOf(show);
  const t = show.from && show.scene !== 'run' ? show.time / show.long : 1;
  Object.assign(show.view, t < 1 && show.from ? between(show.from, goal, t) : goal, { rush: show.scene === 'run' ? session.camera.rush : 0 });
  const wish = show.scene === 'drop' ? clamp01((show.time - (show.from ? 0.7 : 0.1)) / 0.4) : show.scene === 'run' ? 1 - clamp01(session.after / 0.4) : 0;
  show.controls = show.scene === 'drop' ? Math.max(show.controls, wish) : wish;
}

/** The parts of the show that the stage draws. */
export function shownOf(show: Show): { pose: Pose; body: Body; camera: View & { rush: number }; gate: number; deep: number; passed: number } {
  const { replay, session, view } = show;
  if (replay && show.scene === 'result') return { pose: replay.pose, body: replay.body, camera: view, gate: -1, deep: 0, passed: replay.passed };
  return { pose: session.pose, body: session.body, camera: view, gate: session.gate, deep: session.rider.deep, passed: show.scene === 'run' || show.scene === 'result' ? session.passed : 0 };
}
