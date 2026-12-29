/**
 * The one who films. They ride behind, a little higher, and look past the rider down the valley. On a big
 * flight they swing out to the side, so that one sees the whole of the trick before the mountains, and they are
 * behind the rider again before the snow comes.
 */
import { clamp, mix, step } from '../math/numbers';
import type { Vec3 } from '../math/vec';
import { groundAt, hoodAt, type Ground, type Spot } from '../world/ground';
import { follow, rest } from './body';
import { GRAVITY, type Rider } from './rider';

interface Spring {
  at: number;
  speed: number;
}

export interface Camera {
  x: number;
  y: number;
  z: number;
  /** To the right of straight down the valley, and up, in radians. */
  yaw: number;
  pitch: number;
  roll: number;
  /** Degrees from the lower to the upper edge of the picture. */
  fov: number;
  /** How fast it feels, 0 to 1. */
  rush: number;
  springs: Record<'way' | 'high' | 'away' | 'swing' | 'rise' | 'lift' | 'bank' | 'wide' | 'kick' | 'shake' | 'aim' | 'side' | 'strayX' | 'strayY' | 'strayZ', Spring>;
  begun: boolean;
  time: number;
  /** How far over its lowest place it was in the last picture. */
  over: number;
  /** Where the rider was in the last picture, and how fast. When something has stopped them or pushed them aside since then, `slip` is what the camera has still to make up for. */
  last: { x: number; y: number; vx: number; vy: number };
  slip: { x: Spring; y: Spring };
}

export function createCamera(): Camera {
  const spring = (): Spring => ({ at: 0, speed: 0 });
  return {
    x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 60, rush: 0,
    springs: { way: spring(), high: spring(), away: spring(), swing: spring(), rise: spring(), lift: spring(), bank: spring(), wide: spring(), kick: spring(), shake: spring(), aim: spring(), side: spring(), strayX: spring(), strayY: spring(), strayZ: spring() },
    begun: false, time: 0, over: 0, last: { x: 0, y: 0, vx: 0, vy: 0 }, slip: { x: spring(), y: spring() },
  };
}

/** The camera feels a landing. */
export function shakeCamera(camera: Camera, hit: number): void {
  camera.springs.kick.speed -= hit * 0.2;
  camera.springs.shake.at = Math.max(camera.springs.shake.at, clamp((hit - 5) / 12, 0, 1));
}

/** No turn and no slope changes the speed by more than this, in metres a second for each second. */
const SOFT = 40;
const spot: Spot = { z: 0, gx: 0, gy: 0 };
/** The rider's middle is this far over the snow. */
const MIDDLE = 0.8;
/** They are this far below the middle of the picture, in radians. */
const BELOW = 0.112;

/** `stray`: how far the body is from the ride. The camera films the one who tumbles, wherever they roll. */
export function moveCamera(camera: Camera, rider: Rider, ground: Ground, dt: number, stray: Vec3 = { x: 0, y: 0, z: 0 }): void {
  const { springs: s } = camera;
  const go = (spring: Spring, goal: number, speed: number): number => (camera.begun ? follow(spring, goal, speed, dt) : rest(spring, goal));
  camera.time += dt;
  const { last, slip } = camera;
  if (camera.begun) {
    // The camera goes as fast as the rider, but it does not change its speed as suddenly as a trunk does.
    const [more, on] = [rider.vx - last.vx, rider.vy - last.vy];
    const sudden = Math.max(0, 1 - (SOFT * dt) / Math.max(1e-6, Math.hypot(more, on)));
    slip.x.at += rider.x - last.x - (last.vx + (more * (1 - sudden)) / 2) * dt;
    slip.y.at += rider.y - last.y - (last.vy + (on * (1 - sudden)) / 2) * dt;
    follow(slip.x, 0, 7, dt);
    follow(slip.y, 0, 7, dt);
    slip.x.speed += more * sudden;
    slip.y.speed += on * sudden;
  }
  Object.assign(last, { x: rider.x, y: rider.y, vx: rider.vx, vy: rider.vy });
  const { flight } = rider;
  const { course } = ground;
  const fast = clamp((rider.speed - 9) / 21, 0, 1.15);
  const way = Math.atan(course.lean(rider.y + 14));

  // ---- Round the rider.
  const whole = flight ? flight.time + flight.left : 0;
  const big = flight ? step(1.15, 1.9, whole) : 0;
  const out = flight ? big * step(0.12, 0.62, flight.time) * step(0.28, 0.95, flight.left) : 0;
  const heading = go(s.way, mix(way, rider.heading, flight ? 0.75 : 0.6), flight ? 3 : 4.2);
  // They film from the side to which the rider's chest looks.
  const swing = go(s.swing, out * 0.74 * rider.stance, 4.4);
  const away = go(s.away, 4.75 + 0.9 * fast + 1.6 * out - 0.5 * rider.tuck + (rider.mode === 'fall' ? 0.8 : 0) - (rider.mode === 'stop' ? 0.6 : 0), 3.2);
  const high = go(s.high, 1.6 - 0.1 * fast - 0.85 * out, 3.6);
  const kick = go(s.kick, 0, 13);
  const angle = heading - swing;

  // The eye follows up and down more slowly: a jump rises in the picture before the camera does.
  const height = rider.z + MIDDLE + go(s.strayZ, Math.max(0, stray.z - MIDDLE), 12);
  if (!camera.begun) s.rise.at = height;
  // It knows the way down, so it does not lag behind.
  const rise = go(s.rise, height + rider.vz * (flight ? 0.11 : 0.1), flight ? 13 : 17);
  camera.x = rider.x + go(s.strayX, stray.x, 12) - slip.x.at - Math.sin(angle) * away;
  camera.y = rider.y + go(s.strayY, stray.y, 12) - slip.y.at - Math.cos(angle) * away;
  const floor = groundAt(ground, camera.x, camera.y, spot, false).z + hoodAt(ground.kickers, camera.x, camera.y) + 0.72;
  const wish = rise + high + kick;
  // Softly over the snow, never through it. Coming down from high up it slows down before it gets there.
  const over = wish - floor;
  const sinks = camera.begun ? Math.max(0, camera.over - over) / dt : 0;
  camera.over = over;
  const brake = Math.max(0, (sinks - 7) * 0.14 - Math.max(0, over));
  const safe = over + go(s.lift, brake, brake > s.lift.at ? 22 : 7);
  camera.z = floor + (safe > 0.5 ? safe : 0.5 * Math.exp((safe - 0.5) / 0.5));

  // ---- What it looks at.
  const lead = go(s.side, flight ? 0 : clamp(rider.turn * 0.075, -0.13, 0.13), 3.2);
  camera.yaw = angle + lead;
  const down = Math.atan2(rise - camera.z, away);
  // Before the snow comes it looks down to where that will be.
  const soon = flight ? big * (1 - step(0.1, 0.75, flight.left)) : 0;
  const aim = go(s.aim, down + BELOW + 0.02 * out - 0.1 * soon, 14);
  const bank = go(s.bank, flight ? 0 : clamp((rider.turn * rider.speed) / GRAVITY, -1.6, 1.6) * 0.052, 4.5);
  const shake = go(s.shake, 0, 6) * 0.014;
  camera.pitch = aim + Math.sin(camera.time * 61) * shake;
  camera.roll = bank + Math.sin(camera.time * 47 + 1) * shake * 0.8;
  camera.rush = clamp((rider.speed - 17) / 14, 0, 1);
  camera.fov = go(s.wide, 59 + 9 * fast + 3 * out, 3);
  camera.begun = true;
}
