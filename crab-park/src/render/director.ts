/** Who holds the camera: the friend who skis behind, or someone who walks round the skier while the menu is open. */
import * as THREE from 'three/webgpu';
import type { Run } from '../ride/run';
import { FollowCam, OrbitCam, type Snow, type ViewName } from './camera';

export type Scene = 'ride' | 'still' | 'round';

export interface Director {
  /** `covered`: the share of the picture that a panel covers from the left. */
  look(run: Run, scene: Scene, dt: number, covered: number): void;
  /** The skier is somewhere else all of a sudden. */
  cut(): void;
  view(name: ViewName): void;
  bump(strength: number): void;
  drag(dx: number, dy: number): void;
  /** From behind, from the front. */
  face(yaw: number, away: number): void;
}

/** The snow as it is seen, for the camera and for the tracks. */
export function snowOf(run: Run): Snow {
  const seen = ((x: number, z: number) => run.sim.terrain.visible(x, z)) as Snow;
  seen.base = (x, z) => run.sim.terrain.base(x, -z);
  return seen;
}

export function createDirector(eye: THREE.PerspectiveCamera): Director {
  const follow = new FollowCam(eye);
  const round = new OrbitCam(eye);
  const middle = new THREE.Vector3();
  const speed = new THREE.Vector3();
  let shifted = '';
  let idle = 0;
  const shift = (covered: number): void => {
    const { aspect } = eye;
    const key = `${covered.toFixed(3)} ${aspect.toFixed(3)}`;
    if (key === shifted) return;
    shifted = key;
    const wide = 1000 * aspect;
    if (covered > 0) eye.setViewOffset(wide, 1000, -0.5 * covered * wide, 0, wide, 1000);
    else eye.clearViewOffset();
  };
  return {
    look(run, scene, dt, covered) {
      const { S, effects, sim } = run;
      const snow = snowOf(run);
      middle.set((S[0]! + S[14]!) / 2, (S[1]! + S[15]!) / 2, (S[2]! + S[16]!) / 2);
      speed.set(effects.vx, effects.vy, effects.vz);
      if (scene === 'round') {
        idle += dt;
        if (idle > 2.5) round.yaw += dt * 0.12;
        round.update(middle, snow, sim.spawn.yaw ?? 0);
      } else follow.update(Math.max(dt, 1e-4) * (scene === 'ride' ? 1 : 0.0001), middle, speed, S, snow, effects.ground ? 0 : effects.air, 1, effects.grabs[0] || effects.grabs[1] ? 1 : 0);
      shift(covered);
    },
    cut: () => follow.reset(),
    view(name) {
      follow.view = name;
      follow.reset();
    },
    bump: (strength) => follow.bump(strength),
    drag(dx, dy) {
      idle = 0;
      round.drag(dx, dy);
    },
    face(yaw, away) {
      Object.assign(round, { yaw, pitch: 0.1, dist: away });
      idle = 0;
    },
  };
}
