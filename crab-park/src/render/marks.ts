/** What the skis do to the snow in one picture: they leave a track, and they throw snow up. */
import type { Effects } from '../ride/effects';
import type { Spray } from './spray';
import type { Trail } from './trail';

/** The first part of each ski in the list of parts, and the one in its middle. A ski has five, from tail to tip. */
const FIRST = [14, 19] as const;
/** Half of a ski: its width under the foot, and how long it is on the snow. */
const HALF_WIDE = 0.052;
const HALF_LONG = 0.78;

export interface Marks {
  move(S: Float32Array, now: Effects, dt: number, snow: (x: number, z: number) => number): void;
  clear(): void;
}

export function createMarks(trail: Trail, spray: Spray): Marks {
  const carry = [0, 0];
  const was = [1000, 1000];
  const R = Math.random;
  return {
    move(S, now, dt, snow) {
      if (dt <= 0) return;
      spray.pass(dt);
      for (let i = 0; i < 2; i += 1) {
        const ski = now.skis[i]!;
        const e = FIRST[i]! * 7;
        const m = e + 14;
        const x = S[m]!;
        const z = S[m + 2]!;
        const { load, slip, powder, edge } = ski;
        const hit = load > 1500 && was[i]! < 200 ? Math.min(1, load / 5000) : 0;
        was[i] = load;
        const top = snow(x, z);
        // ---- The track. A ski that lies across the way it goes scrapes a band as wide as it is long.
        if (load < 25 || now.rail || now.crashed || now.speed < 0.7 || S[m + 1]! - top > 0.14) trail.move(i, null);
        else {
          const speed = Math.max(0.3, Math.hypot(now.vx, now.vz));
          const sideX = -now.vz / speed;
          const sideZ = now.vx / speed;
          const across = Math.min(1, slip / speed);
          const rise = (snow(x + sideX * 0.3, z + sideZ * 0.3) - snow(x - sideX * 0.3, z - sideZ * 0.3)) / 0.6;
          const deep = Math.min(1, powder * 8);
          trail.move(i, { x, y: top + 0.006, z, sideX, sideZ, half: HALF_WIDE + across * HALF_LONG + deep * 0.05, edge: Math.min(1, edge * 1.6 + deep * 0.6), strong: Math.min(1, 0.45 + load / 700) * Math.min(1, Math.max(0, now.speed - 0.7)), rise });
        }
        if (load < 25) continue;
        // ---- The snow in the air.
        const speed = now.speed;
        const pressed = Math.min(2.6, load / 500);
        const rate = pressed * (Math.max(0, slip - 0.35) * 14 + powder * speed * 34 + speed * 0.35 + Math.max(0, edge - 0.12) * speed * 12) * (now.rail ? 0 : 1);
        carry[i] = Math.min(24, carry[i]! + rate * dt + hit * 42);
        let count = Math.floor(carry[i]!);
        carry[i]! -= count;
        const [qx, qy, qz, qw] = [S[m + 3]!, S[m + 4]!, S[m + 5]!, S[m + 6]!];
        const outX = -2 * (qx * qy - qz * qw) * edge * speed * 0.34;
        const outZ = -2 * (qy * qz + qx * qw) * edge * speed * 0.34;
        const less = 1 / (Math.hypot(ski.acrossX, ski.acrossZ) + 0.3);
        const inPowder = powder > 0.05;
        while (count > 0) {
          count -= 1;
          const q = e + Math.min(4, Math.floor(R() * 5)) * 7;
          const up = 0.5 + R() * (0.8 + slip * 0.42 + powder * speed * 0.55 + edge * speed * 0.13) + hit * 2.2 * R();
          const along = 0.25 + R() * 0.55;
          const wide = inPowder || hit ? 2.2 * (hit + 0.5) : 0;
          const large = R() < (inPowder ? 0.75 : hit ? 0.65 : 0.45);
          spray.add(
            S[q]! + ski.acrossX * less * 0.05 + (R() - 0.5) * 0.12 + now.vx * dt * R(),
            S[q + 1]! + 0.01 + R() * 0.03,
            S[q + 2]! + ski.acrossZ * less * 0.05 + (R() - 0.5) * 0.12 + now.vz * dt * R(),
            now.vx * along + outX * R() + (ski.acrossX + (R() - 0.5) * 1.6) * (0.45 + R() * 0.7) + (R() - 0.5) * wide,
            Math.max(now.vy * along, -2.5) + up,
            now.vz * along + outZ * R() + (ski.acrossZ + (R() - 0.5) * 1.6) * (0.45 + R() * 0.7) + (R() - 0.5) * wide,
            large ? 0.1 + R() * (inPowder ? 0.26 : 0.16) : 0.008 + R() * 0.016,
            large ? 0.55 + R() * (inPowder ? 1.3 : 0.9) : 0.35 + R() * 0.6,
            !large,
          );
        }
      }
    },
    clear() {
      trail.clear();
      spray.clear();
      carry.fill(0);
      was.fill(1000);
    },
  };
}
