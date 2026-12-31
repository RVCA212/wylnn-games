/** What the eye and the ear want to know beyond the places of the body: how hard each ski presses, how it slides, the speed. */
import { clamp, clamp01 } from '../math/numbers';
import { MOST_LEAN } from './rider';
import type { Session } from './session';

export interface SkiEffects {
  /** Newton, metres a second across, metres deep in the powder, 0 to 1 on its edge. */
  load: number;
  slip: number;
  powder: number;
  edge: number;
  /** The way it slides across. */
  acrossX: number;
  acrossZ: number;
}

export interface Effects {
  speed: number;
  ground: boolean;
  /** 0 no rail, 1 a rail of steel, 2 a box. */
  rail: 0 | 1 | 2;
  crashed: boolean;
  skis: [SkiEffects, SkiEffects];
  vx: number;
  vy: number;
  vz: number;
}

const ski = (): SkiEffects => ({ load: 0, slip: 0, powder: 0, edge: 0, acrossX: 0, acrossZ: 0 });
export const noEffects = (): Effects => ({ speed: 0, ground: true, rail: 0, crashed: false, skis: [ski(), ski()], vx: 0, vy: 0, vz: 0 });

/** The skier and the skis weigh this much, in newton. */
const WEIGHT = 780;

export function readEffects({ rider, place }: Session, out: Effects): Effects {
  const { mode, speed, skid, turn, lean, deep, since, hit, heading } = rider;
  const snow = mode === 'ride' || mode === 'stop' || mode === 'gate';
  Object.assign(out, { speed, ground: snow, rail: rider.slide ? (rider.slide.rail.box ? 2 : 1) : 0, crashed: mode === 'fall', vx: rider.vx, vy: rider.vz, vz: -rider.vy });
  // Hard turns, hollows and landings press the skis into the snow, and over a hump they are light.
  const pressed = snow ? clamp(rider.load, 0.1, 3) + Math.min(1.4, Math.abs(turn * speed) / 11) + (since < 0.12 ? hit * 0.7 : 0) : 0;
  // The farther the skier leans, the more of it is on the outer ski. That is the left one in a turn to the right, unless the tails go first.
  const outer = clamp(lean / MOST_LEAN, -1, 1) * (rider.backwards ? -0.25 : 0.25);
  const slip = Math.abs(Math.sin(skid)) * speed;
  for (const [i, to] of out.skis.entries()) {
    if (mode === 'fall') {
      // The body throws up snow where it slides, at the place of its skis.
      const parts = place.tumble.sim.rider.skis[i]!;
      const low = parts.high < 0.5;
      Object.assign(to, { load: low ? 420 : 0, slip: Math.min(7, speed * 0.55), powder: 0.05, edge: 0.3, acrossX: rider.vx * 0.3, acrossZ: -rider.vy * 0.3 });
      continue;
    }
    to.load = (WEIGHT / 2) * pressed * (1 + (i ? -outer : outer));
    to.slip = snow ? slip : 0;
    to.powder = snow ? deep * 0.22 : 0;
    to.edge = snow ? clamp01(Math.abs(lean) * 1.1 + Math.abs(skid) * 0.25) : 0;
    // The snow flies to the outside of the turn.
    to.acrossX = -Math.sign(skid) * slip * Math.cos(heading) * 0.8;
    to.acrossZ = -Math.sign(skid) * slip * Math.sin(heading) * 0.8;
  }
  return out;
}
