/** What the eye and the ear want to know beyond the places of the body: how hard each ski presses, how it slides, the speed. */
import type { Sim } from '../core/sim';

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
  railForce: number;
  load: number;
  air: number;
  grabs: [boolean, boolean];
  skis: [SkiEffects, SkiEffects];
  vx: number;
  vy: number;
  vz: number;
  crashed: boolean;
}

const ski = (): SkiEffects => ({ load: 0, slip: 0, powder: 0, edge: 0, acrossX: 0, acrossZ: 0 });
export const noEffects = (): Effects => ({ speed: 0, ground: true, rail: 0, railForce: 0, load: 1, air: 0, grabs: [false, false], skis: [ski(), ski()], vx: 0, vy: 0, vz: 0, crashed: false });

export function readEffects(sim: Sim, out: Effects): Effects {
  const { rider, ctrl } = sim;
  out.speed = ctrl.speed;
  out.ground = ctrl.grounded;
  out.rail = ctrl.onRail ? (ctrl.rail?.rail?.tube === false ? 2 : 1) : 0;
  out.railForce = rider.railN;
  out.load = ctrl.load;
  out.air = ctrl.airT;
  out.grabs[0] = !!rider.grab[0];
  out.grabs[1] = !!rider.grab[1];
  out.crashed = ctrl.crashed;
  out.vx = rider.vcom.x;
  out.vy = rider.vcom.y;
  out.vz = rider.vcom.z;
  for (let i = 0; i < 2; i += 1) {
    const from = rider.skis[i]!;
    const to = out.skis[i]!;
    const m = from.mid * 9;
    const v = from.mid * 3;
    const fx = -rider.R[m + 2]!;
    const fy = -rider.R[m + 5]!;
    const fz = -rider.R[m + 8]!;
    const along = rider.vel[v]! * fx + rider.vel[v + 1]! * fy + rider.vel[v + 2]! * fz;
    to.load = from.load;
    to.slip = from.slip;
    to.powder = from.powder ?? 0;
    to.edge = from.edge;
    to.acrossX = rider.vel[v]! - along * fx;
    to.acrossZ = rider.vel[v + 2]! - along * fz;
  }
  return out;
}
