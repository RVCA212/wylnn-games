/**
 * Where the eye is: behind the gorilla and a bit above him while he fights, in front of his face when the men have him down and
 * when he wins, and on a slow way around him before it starts. It shakes when the ground does.
 */
import { clamp, follow, mix, smoothstep, wrap } from '../math/numbers';
import type { Battle } from './battle';
import { EVENT } from './events';
import { TOP } from './gorilla';

export interface View {
  x: number;
  y: number;
  z: number;
  /** What it looks at. */
  atX: number;
  atY: number;
  atZ: number;
  /** How much one sees from top to bottom, in degrees. */
  fov: number;
  /** How far the picture is tipped to the side. */
  roll: number;
}

export interface Eye {
  view: View;
  /** Which way the picture looks, as a direction in the clearing. The stick turns with it. */
  yaw: number;
  /** Something is written on the left half of the picture: he stands in the right half. */
  beside: boolean;
  /** A finger turns the picture. */
  turn(by: number): void;
  /** Something happened in the fight, see events.ts. */
  happen(kind: number, x: number, y: number, z: number, much: number): void;
  step(battle: Battle, dt: number, aspect: number): void;
  /** Goes to its place at once. */
  cut(battle: Battle, aspect: number): void;
}

/** The trees begin a little farther out than this. */
const ROOM = 27;
/** When he has thrown them all off he is seen from the front for so many seconds. */
const BEHOLD = 1;
/** So much one sees at least from left to right, in degrees. */
const BROAD = 76;
/** It goes round him no faster than this, in radians a second. */
const WHIRL = 5.5;

/** How the picture is taken: metres from him, metres above the ground, how high and how far before him it looks, how much one sees, and how far he is to the side. */
type Shot = [far: number, high: number, look: number, ahead: number, fov: number, aside: number];
const SHOTS = {
  title: [6.1, 1.75, 1.42, 0, 42, -1.75],
  fight: [7.2, 3.25, 1.15, 1.7, 48, 0],
  charge: [7.9, 2.9, 1.15, 2.6, 56, 0],
  held: [7.4, 3.3, 1.45, 1.6, 50, 0],
  heap: [5.0, 1.95, 0.85, 0, 46, 0],
  burst: [6.5, 1.25, 1.95, 0, 47, 0],
  won: [5.3, 1.25, 1.75, 0, 44, 0],
  lost: [8.4, 4.0, 0.7, 0, 46, 0],
} satisfies Record<string, Shot>;

export function createEye(): Eye {
  const view: View = { x: 0, y: 3, z: -8, atX: 0, atY: 1, atZ: 0, fov: 48, roll: 0 };
  const now: Shot = [...SHOTS.title];
  let time = 0;
  /** Seconds since a finger turned it, and since he was under the heap. */
  let calm = 9;
  let freed = 9;
  let shake = 0;
  let kick = 0;
  /** How fast it goes round him now. */
  let spin = 0;
  const middle = { x: 0, y: 0, z: 0 };

  const place = (aspect: number) => {
    const [far, high, look, ahead, fov, aside] = now;
    const [sin, cos] = [Math.sin(eye.yaw), Math.cos(eye.yaw)];
    // The right side of the picture is at minus x when one looks along z.
    const [rightX, rightZ] = [-cos, sin];
    const tx = middle.x + sin * ahead + rightX * aside;
    const tz = middle.z + cos * ahead + rightZ * aside;
    const ox = middle.x + rightX * aside;
    const oz = middle.z + rightZ * aside;
    // As far back as the trees let it.
    const along = ox * sin + oz * cos;
    const room = along + Math.sqrt(Math.max(0, along * along + ROOM * ROOM - ox * ox - oz * oz));
    const back = clamp(far, 2.5, Math.max(2.5, room));
    const lifted = (far - back) * 0.55;
    const s = shake * shake;
    view.x = ox - sin * back + rightX * s * 0.3 * (Math.sin(time * 43) + Math.sin(time * 27.1 + 1)) * 0.5;
    view.y = high + lifted + middle.y * 0.25 + s * 0.26 * (Math.sin(time * 51 + 2) + Math.sin(time * 33.3)) * 0.5;
    view.z = oz - cos * back + rightZ * s * 0.3 * (Math.sin(time * 43) + Math.sin(time * 27.1 + 1)) * 0.5;
    view.atX = tx;
    view.atY = look + middle.y * 0.5 + s * 0.2 * Math.sin(time * 39.7);
    view.atZ = tz;
    // On a narrow screen one has to see more from top to bottom, or the men at the sides are missing.
    const least = (Math.atan(Math.tan((BROAD * Math.PI) / 360) / aspect) * 360) / Math.PI;
    view.fov = Math.max(fov, least + (fov - 48)) + kick;
    view.roll = s * 0.035 * Math.sin(time * 29.3);
  };

  const shotOf = (battle: Battle): Shot => {
    const { gorilla } = battle;
    if (battle.stage === 'wait') return SHOTS.title;
    if (battle.stage === 'won') return battle.since > 0.9 ? SHOTS.won : SHOTS.fight;
    if (battle.stage === 'lost') return SHOTS.lost;
    if (gorilla.act === 'buried') return SHOTS.heap;
    // Far enough away that one sees his face when he stands up.
    if (gorilla.act === 'burst' && gorilla.time < BEHOLD) return SHOTS.burst;
    if (gorilla.act === 'charge') return SHOTS.charge;
    return gorilla.held >= 0 ? SHOTS.held : SHOTS.fight;
  };

  /** How the picture turns by itself, in radians for this step. */
  const turning = (battle: Battle, dt: number): number => {
    const { gorilla } = battle;
    const to = (yaw: number, rate: number) => wrap(yaw - eye.yaw) * follow(rate, dt);
    if (battle.stage === 'wait') return dt * 0.085;
    if (battle.stage === 'won') return battle.since > 0.9 ? to(gorilla.yaw + Math.PI - 0.3 + battle.since * 0.05, 3.2) : 0;
    if (battle.stage === 'lost') return dt * 0.12;
    if (battle.time < 0.9) return to(gorilla.yaw, 5);
    if (gorilla.act === 'buried' || (gorilla.act === 'burst' && gorilla.time < BEHOLD)) return to(gorilla.yaw + Math.PI + 0.3, 4.2);
    if (freed < 1.1) return to(gorilla.yaw, 4.5);
    if (calm < 1.1) return 0;
    // It follows him round, the more the faster he goes. Towards the eye he can run without turning it.
    const way = Math.sin(wrap(gorilla.yaw - eye.yaw));
    return way * dt * 1.25 * smoothstep(0.1, 0.75, gorilla.speed / TOP);
  };

  const eye: Eye = {
    view,
    yaw: Math.PI,
    beside: false,
    turn(by) {
      eye.yaw = wrap(eye.yaw + by);
      calm = 0;
    },
    happen(kind, x, _y, z, much) {
      const far = Math.hypot(x - view.x, z - view.z);
      const near = clamp(1.25 - far / 26, 0.15, 1);
      const jolt = (most: number) => void (shake = Math.min(1, Math.max(shake, most * near)));
      if (kind === EVENT.slam) {
        jolt(0.85 * Math.min(1.15, 0.45 + 0.6 * much));
        kick = -3.5 * much;
      } else if (kind === EVENT.burst) {
        jolt(1);
        kick = 9;
      } else if (kind === EVENT.hit) jolt(0.3 + 0.12 * much);
      else if (kind === EVENT.punch) jolt(0.16);
      else if (kind === EVENT.land && much > 5) jolt(0.12 + 0.012 * much);
      else if (kind === EVENT.roar) {
        jolt(0.6);
        kick = -4;
      } else if (kind === EVENT.heap) jolt(0.6);
      else if (kind === EVENT.tug) jolt(0.42);
      else if (kind === EVENT.step && much > 0.8) jolt(0.14);
      else if (kind === EVENT.charge) kick = 4;
    },
    step(battle, dt, aspect) {
      const { gorilla } = battle;
      time += dt;
      calm += dt;
      freed = gorilla.act === 'buried' || gorilla.act === 'burst' ? Math.min(0, freed) + 0 : freed + dt;
      if (gorilla.act === 'burst' && gorilla.time >= BEHOLD) freed = gorilla.time - BEHOLD;
      shake = Math.max(0, shake - dt * 1.5);
      kick *= 1 - follow(5, dt);
      spin += (clamp(turning(battle, dt) / dt, -WHIRL, WHIRL) - spin) * follow(14, dt);
      eye.yaw = wrap(eye.yaw + spin * dt);
      const shot = shotOf(battle);
      const pace = battle.stage === 'fight' && battle.time < 1.2 ? 3.6 : gorilla.act === 'burst' && gorilla.time < BEHOLD ? 8 : gorilla.act === 'buried' ? 4 : battle.stage === 'won' ? 2.4 : 3.4;
      for (let i = 0; i < now.length; i += 1) {
        const aside = i === 5 && eye.beside ? -shot[0] * 0.29 : shot[i]!;
        now[i] = mix(now[i]!, aside, follow(pace, dt));
      }
      const ease = follow(9, dt);
      middle.x += (gorilla.x - middle.x) * ease;
      middle.y += (gorilla.y - middle.y) * ease;
      middle.z += (gorilla.z - middle.z) * ease;
      place(aspect);
    },
    cut(battle, aspect) {
      const { gorilla } = battle;
      shake = kick = spin = 0;
      calm = freed = 9;
      shotOf(battle).forEach((value, i) => (now[i] = value));
      Object.assign(middle, { x: gorilla.x, y: gorilla.y, z: gorilla.z });
      eye.yaw = battle.stage === 'wait' ? wrap(gorilla.yaw + Math.PI - 0.5) : gorilla.yaw;
      place(aspect);
    },
  };
  return eye;
}
