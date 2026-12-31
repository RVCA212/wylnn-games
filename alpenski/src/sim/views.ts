/** Other places to look from than behind the rider: the slow circle at the start, and the way from there into the ride. */
import { clamp, wrapAngle, mix } from '../math/numbers';
import { heightAt, type Ground } from './ground';

/** Where the eye is and where it looks. */
export interface View {
  x: number;
  y: number;
  z: number;
  /** To the right of straight down the park, up, and tilted to the right, in radians. */
  yaw: number;
  pitch: number;
  roll: number;
  /** Degrees from the lower to the upper edge of the picture. */
  fov: number;
}

/**
 * Looks at a place from `angle` (0 is from down the park, a quarter turn is from the right), `away` metres off and
 * `high` metres over it. `lower` moves the place down in the picture, in radians.
 */
export function lookAt(ground: Ground, x: number, y: number, z: number, angle: number, away: number, high: number, fov: number, lower: number): View {
  const eyeX = x + Math.sin(angle) * away;
  const eyeY = y + Math.cos(angle) * away;
  const eyeZ = Math.max(z + high, heightAt(ground, eyeX, eyeY) + 0.55);
  return { x: eyeX, y: eyeY, z: eyeZ, yaw: wrapAngle(angle + Math.PI), pitch: Math.atan2(z - eyeZ, away) + lower, roll: 0, fov };
}

/**
 * The lower part of the picture is under a panel, `covered` of its height, and words cover `top` of it. How far down
 * the eye has to look, in radians, for the rider to stand in the middle of what is left.
 */
export function lookLower(fov: number, top: number, covered: number): number {
  return -Math.atan(Math.tan((fov * Math.PI) / 360) * (covered - top));
}

/** Where less than `usual` of the picture is left, the eye goes back by this much. */
export const farther = (top: number, covered: number, usual: number): number => clamp(usual / Math.max(0.1, 1 - top - covered), 1, 1.7);

/** The rider at the gate with the park behind them, from the side where the sun is in the morning and in the evening. */
export function gateView(ground: Ground, x: number, y: number, z: number, time: number, covered: number): View {
  // From farther round one would see how flat the nearest mountain is.
  const angle = -(2.55 + 0.17 * Math.sin(time * 0.16));
  const away = (5.3 + 0.3 * Math.sin(time * 0.21)) * farther(0.15, covered, 0.45);
  return lookAt(ground, x, y, z + 0.86, angle, away, 0.3 + 0.16 * Math.sin(time * 0.17), 50, lookLower(50, 0.17, covered));
}

/** The rider at the gate from close by, all the way round, for the choice of what to wear. */
export function gearView(ground: Ground, x: number, y: number, z: number, time: number, covered: number): View {
  return lookAt(ground, x, y, z + 0.92, 0.5 + time * 0.35, 4.9 * farther(0.05, covered, 0.4), 0.2, 42, lookLower(42, 0.05, covered));
}

/** The rider after the finish, behind the results, from the side to which their chest looks. */
export function finishView(ground: Ground, x: number, y: number, z: number, time: number, backwards: boolean, covered: number): View {
  const angle = (backwards ? -1 : 1) * (1.2 + 0.4 * Math.sin(time * 0.16));
  return lookAt(ground, x, y, z + 0.86, angle, 5.2 * farther(0.08, covered, 0.42), 0.25, 50, lookLower(50, 0.08, covered));
}

/** From one view into another one round what stands between them, `t` from 0 to 1: the eye keeps its distance from `x`, `y`. */
export function swing(ground: Ground, a: View, b: View, x: number, y: number, t: number): View {
  const s = clamp(t, 0, 1);
  const soft = s * s * (3 - 2 * s);
  const [from, to] = [Math.atan2(a.x - x, a.y - y), Math.atan2(b.x - x, b.y - y)];
  const angle = from + wrapAngle(to - from) * soft;
  const away = mix(Math.hypot(a.x - x, a.y - y), Math.hypot(b.x - x, b.y - y), soft);
  const [eyeX, eyeY] = [x + Math.sin(angle) * away, y + Math.cos(angle) * away];
  // Up over the panel first: what is looked at is hidden behind it until then.
  const view = { ...between(a, b, t), pitch: between(a, b, t * 2.6).pitch };
  return { ...view, x: eyeX, y: eyeY, z: Math.max(mix(a.z, b.z, soft), heightAt(ground, eyeX, eyeY) + 0.55), yaw: a.yaw + wrapAngle(b.yaw - a.yaw) * soft };
}

/** From one view into another one, `t` from 0 to 1. */
export function between(a: View, b: View, t: number): View {
  const s = clamp(t, 0, 1);
  const soft = s * s * s * (s * (s * 6 - 15) + 10);
  return {
    x: mix(a.x, b.x, soft),
    y: mix(a.y, b.y, soft),
    z: mix(a.z, b.z, soft) + Math.sin(soft * Math.PI) * 0.25,
    yaw: a.yaw + wrapAngle(b.yaw - a.yaw) * soft,
    pitch: mix(a.pitch, b.pitch, soft),
    roll: mix(a.roll, b.roll, soft),
    fov: mix(a.fov, b.fov, soft),
  };
}
