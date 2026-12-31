/**
 * The one who films. They ride behind the racer, a little higher, and look down the slope past them. The faster it goes
 * the wider they look and the closer they come to the snow, so that speed can be seen.
 */
import { clamp, clamp01, mix, step } from '../math/numbers';
import type { Vec3 } from '../math/vec';
import { groundAt, heightAt, hoodAt, type Ground, type Spot } from '../world/ground';
import { follow, rest } from './body';
import type { Pose } from './pose';
import type { Cue } from './session';
import type { View } from './views';

interface Spring {
  at: number;
  speed: number;
}

const NAMES = ['way', 'steep', 'high', 'away', 'rise', 'lift', 'bank', 'wide', 'punch', 'kick', 'shake', 'aim', 'side', 'near', 'surge', 'strayX', 'strayY', 'strayZ', 'slipX', 'slipY'] as const;

export interface Camera extends View {
  /** How fast it feels, 0 to 1. */
  rush: number;
  springs: Record<(typeof NAMES)[number], Spring>;
  begun: boolean;
  time: number;
  /** How far over its lowest place it was in the last picture. */
  over: number;
  /** Where the racer was in the last picture, and how fast they came there. When something has stopped them or pushed them aside since then, the camera has still to make up for it. */
  last: { x: number; y: number; vx: number; vy: number };
}

export function createCamera(): Camera {
  return {
    x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 62, rush: 0,
    springs: Object.fromEntries(NAMES.map((name) => [name, { at: 0, speed: 0 }])) as Camera['springs'],
    begun: false, time: 0, over: 0, last: { x: 0, y: 0, vx: 0, vy: 0 },
  };
}

/** The camera feels what happens to the racer: it is shaken, and new speed throws its view wide open and lets the racer get away from it for a moment. */
export function feelCue({ springs: { kick, shake, punch, surge } }: Camera, cue: Cue): void {
  let hard = 0;
  if (cue.kind === 'go') punch.speed += 70;
  else if (cue.kind === 'close') hard = 0.3;
  else if (cue.kind === 'graze' || cue.kind === 'net') hard = 1.1;
  else if (cue.kind === 'fall') hard = 1.5;
  else if (cue.kind === 'land') {
    const { hit, cost } = cue.landing;
    kick.speed -= hit * 0.18;
    hard = clamp((hit - 4) / 9, 0, 1.2);
    punch.speed += clamp(-cost * 34, 0, 150);
    surge.speed += clamp(-cost * 0.65, 0, 5);
  }
  shake.at = Math.max(shake.at, hard);
}

/** No turn and no slope changes the speed by more than this, in metres a second for each second. */
const SOFT = 45;
const spot: Spot = { z: 0, gx: 0, gy: 0 };
/** The racer's middle is this far over the snow. */
const MIDDLE = 0.75;
/** They are this far below the middle of the picture, in radians. */
const BELOW = 0.27;
/** The camera stands over the slope of so many metres ahead: so there is always snow to see before the skis. */
const AHEAD = 36;

/** `stray`: how far the body is from the ride. The camera films the one who tumbles, wherever they roll. */
export function moveCamera(camera: Camera, pose: Pose, ground: Ground, dt: number, stray: Vec3 = { x: 0, y: 0, z: 0 }): void {
  const { springs: s, last } = camera;
  const go = (spring: Spring, goal: number, speed: number): number => (camera.begun ? follow(spring, goal, speed, dt) : rest(spring, goal));
  camera.time += dt;
  if (camera.begun && dt > 0) {
    // The camera goes as fast as the racer, but it does not change its speed as suddenly as a tree does.
    const [vx, vy] = [(pose.x - last.x) / dt, (pose.y - last.y) / dt];
    const [more, on] = [vx - last.vx, vy - last.vy];
    const sudden = Math.max(0, 1 - (SOFT * dt) / Math.max(1e-6, Math.hypot(more, on)));
    follow(s.slipX, 0, 7, dt);
    follow(s.slipY, 0, 7, dt);
    s.slipX.at += more * sudden * dt;
    s.slipY.at += on * sudden * dt;
    s.slipX.speed += more * sudden;
    s.slipY.speed += on * sudden;
    Object.assign(last, { vx, vy });
  }
  Object.assign(last, { x: pose.x, y: pose.y });
  const flying = pose.mode === 'air';
  const { course } = ground;
  const fast = clamp((pose.speed - 6) / 26, 0, 1.4);

  // ---- Round the racer: half with their way, half with the way of the slope.
  const lane = course.lane(pose.x, pose.y);
  const way = Math.atan(course.bend(lane, pose.y + 16));
  const heading = go(s.way, mix(way, Math.atan2(pose.way.x, pose.way.y), flying ? 0.7 : 0.62), flying ? 3 : 4.6);
  // At the gate they stand farther back.
  const begun = go(s.near, clamp01(pose.speed / 13), 9);
  const away = go(s.away, mix(5.1, 3.15, begun) + 0.5 * fast + (flying ? 0.5 : 0) + (pose.mode === 'fall' ? 1.2 : 0), 2.6) + go(s.surge, 0, 2);
  const falls = heightAt(ground, course.middle(lane, pose.y), pose.y) - heightAt(ground, course.middle(lane, pose.y + AHEAD), pose.y + AHEAD);
  const steep = go(s.steep, clamp(falls / AHEAD, 0.05, 0.75), 2.2);
  // Low over the snow it rushes by. In the air one has to see where one comes down.
  const high = away * steep * mix(0.55, 1, begun) + go(s.high, mix(0.7, 0.85, begun) + (flying ? 0.35 + 0.25 * fast : -0.3 * fast), 3);
  const kick = go(s.kick, 0, 13);

  // The eye follows up and down more slowly: a jump rises in the picture before the camera does.
  const height = pose.z + MIDDLE + go(s.strayZ, Math.max(0, stray.z - MIDDLE), 12);
  if (!camera.begun) s.rise.at = height;
  // It knows the way down, so it does not lag behind.
  const rise = go(s.rise, height + pose.vz * (flying ? 0.11 : 0.1), flying ? 13 : 17);
  camera.x = pose.x + go(s.strayX, stray.x, 12) - s.slipX.at - Math.sin(heading) * away;
  camera.y = pose.y + go(s.strayY, stray.y, 12) - s.slipY.at - Math.cos(heading) * away;
  const floor = groundAt(ground, camera.x, camera.y, spot, false).z + hoodAt(ground.kickers, camera.x, camera.y) + 0.7;
  // Softly over the snow, never through it. Coming down from high up it slows down before it gets there.
  const over = rise + high + kick - floor;
  const sinks = camera.begun ? Math.max(0, camera.over - over) / Math.max(dt, 1e-4) : 0;
  camera.over = over;
  const brake = Math.max(0, (sinks - 7) * 0.14 - Math.max(0, over));
  const safe = over + go(s.lift, brake, brake > s.lift.at ? 22 : 7);
  camera.z = floor + (safe > 0.5 ? safe : 0.5 * Math.exp((safe - 0.5) / 0.5));

  // ---- What it looks at: into the bend, and before the snow comes down to where that will be.
  const lead = go(s.side, flying ? 0 : clamp(pose.turn * 0.1, -0.16, 0.16), 3.4);
  camera.yaw = heading + lead;
  const down = Math.atan2(rise - camera.z, away);
  const soon = flying ? step(1.1, 0.3, pose.airLeft) * step(0.1, 0.5, pose.airTime) : 0;
  const aim = go(s.aim, down + BELOW * mix(0.46, 1, begun) + 0.02 * fast - 0.05 * soon, 12);
  const bank = go(s.bank, flying ? 0 : pose.lean * 0.085, 4.5);
  camera.rush = clamp((pose.speed - 16) / 21, 0, 1.2);
  // At full speed the snow is rough.
  const shake = go(s.shake, 0, 6) * 0.018 + (flying ? 0 : 0.0016 * camera.rush ** 2);
  camera.pitch = aim + Math.sin(camera.time * 61) * shake;
  camera.roll = bank + Math.sin(camera.time * 47 + 1) * shake * 0.8;
  const punch = go(s.punch, 0, 6);
  camera.rush = Math.min(1.35, camera.rush + Math.max(0, punch) * 0.06);
  camera.fov = go(s.wide, 57 + 20 * fast, 2.6) + punch;
  camera.begun = true;
}
