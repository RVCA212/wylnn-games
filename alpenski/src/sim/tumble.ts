/**
 * A fall. For as long as it lasts, the skier is the simulated body of skispil (`src/core`): it gets
 * the pose, the speed and the turning of the flight that went wrong, and the snow does the rest. The skis may come off.
 */
import { Vector3 } from 'three';
import { PARK } from '../core/baner';
import { emptyInput } from '../core/controller';
import { pakUd, type PackedPose } from '../core/reach';
import { Sim } from '../core/sim';
import type { Unpacked } from '../world/pack';
import type { Body } from './body';
import type { Rider } from './rider';

/** A fall takes this long, in seconds, until the skier is back on the skis. */
export const FALL_TIME = 1.6;

/** Poses: see `tools/bake-poses.mjs`. */
export interface PoseNotes {
  keys: string[];
  wide: number;
}

export interface Tumble {
  sim: Sim;
  /** Seconds since the fall. */
  time: number;
  /** How many skis have come off. */
  released: number;
  begin(rider: Rider, body: Body): void;
  /** Lets time go by, and moves the skier along with the body. True when it is over. */
  pass(rider: Rider, dt: number): boolean;
  show(body: Body): void;
  /** How the parts lie at the end, seen from the skier. */
  leave(rider: Rider): Float32Array;
}

/** Hands over the poses that were found beforehand. */
function learn({ rider }: Sim, file: Unpacked<PoseNotes>): void {
  const rows = file.floats('rows');
  const { keys, wide } = file.notes;
  const long = wide - 14;
  keys.forEach((key, i) => {
    const row = Array.from(rows.subarray(i * wide, (i + 1) * wide));
    const [cost, inertia, gap, slack, shoulder] = row.slice(-5) as [number, number, number, number, number];
    const pose: PackedPose = [row.slice(0, 3), row.slice(3, 3 + long), row.slice(3 + long, 6 + long), row.slice(6 + long, 9 + long), cost, inertia, gap, slack, shoulder];
    rider.grabCache[key] ??= pakUd(rider, pose);
  });
}

const speed = new Vector3();
const spin = new Vector3();
const axis = new Vector3();
const at = new Vector3();

export function createTumble(poses: Unpacked<PoseNotes>): Tumble {
  const sim = new Sim({ map: PARK });
  learn(sim, poses);
  const still = emptyInput();
  let S: Float32Array = new Float32Array(sim.rider.n * 7);
  const tumble: Tumble = {
    sim,
    time: 0,
    released: 0,
    begin(rider, { solver, at: feet, turned }) {
      const { flight } = rider;
      const { rider: parts, ctrl } = tumble.sim;
      tumble.time = 0;
      tumble.released = 0;
      ctrl.reset();
      tumble.sim.left = 0;
      tumble.sim.tickN = 0;
      tumble.sim.acc = 0;
      speed.set(rider.vx, Math.max(rider.vz, -9), -rider.vy);
      at.copy(feet);
      at.y = Math.max(at.y, rider.z + 0.02);
      parts.place(solver, at, turned, speed);
      // The whole body turns as it did in the air.
      const up = Y.clone().applyQuaternion(turned);
      axis.set(-rider.vy, 0, -rider.vx).normalize();
      spin.copy(up).multiplyScalar(-(flight?.spinRate ?? 0) * 0.6);
      // Over the way to the right: a backflip is a turn that brings the chest up.
      spin.addScaledVector(axis, -(flight ? flight.flipRate * 0.7 : -2.5));
      const { com, vel, ang, pos, n } = parts;
      for (let i = 0; i < n; i += 1) {
        const [x, y, z] = [pos[i * 3]! - com.x, pos[i * 3 + 1]! - com.y, pos[i * 3 + 2]! - com.z];
        vel[i * 3]! += spin.y * z - spin.z * y;
        vel[i * 3 + 1]! += spin.z * x - spin.x * z;
        vel[i * 3 + 2]! += spin.x * y - spin.y * x;
        ang[i * 3]! += spin.x;
        ang[i * 3 + 1]! += spin.y;
        ang[i * 3 + 2]! += spin.z;
      }
      ctrl.crash('balance');
      tumble.sim.snapshot(S);
      tumble.sim.drain();
    },
    pass(rider, dt) {
      tumble.time += dt;
      tumble.sim.advance(dt, still);
      const { com, vcom } = tumble.sim.rider;
      const next = tumble.sim.snapshot(new Float32Array(S.length));
      if (!next.every(Number.isFinite) || !Number.isFinite(com.x)) {
        // A safety net: when the numbers break, the skier just gets up, and the next fall has a new body.
        console.warn('The physics broke and was restarted');
        const { grabCache } = tumble.sim.rider;
        tumble.sim = new Sim({ map: PARK });
        tumble.sim.rider.grabCache = grabCache;
        return true;
      }
      S = next;
      for (const { type } of tumble.sim.drain()) if (type === 'release') tumble.released += 1;
      Object.assign(rider, { x: com.x, y: -com.z, z: tumble.sim.terrain.height(com.x, com.z), vx: vcom.x, vy: -vcom.z, vz: vcom.y, speed: Math.hypot(vcom.x, vcom.y, vcom.z) });
      return tumble.time >= FALL_TIME;
    },
    show(body) {
      body.S.set(S);
    },
    leave(rider) {
      const lies = S.slice();
      for (let e = 0; e < lies.length; e += 7) {
        lies[e]! -= rider.x;
        lies[e + 1]! -= rider.z;
        lies[e + 2]! += rider.y;
      }
      return lies;
    },
  };
  return tumble;
}

const Y = new Vector3(0, 1, 0);
