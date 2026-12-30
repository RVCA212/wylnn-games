/** Other places to look from than behind the racer: at the start, after the finish, over the whole mountain, and beside the slope for the replay. */
import { clamp, mix, step, wrapAngle } from '../math/numbers';
import type { Vec3 } from '../math/vec';
import { heightAt, type Ground } from '../world/ground';

/** Where the eye is and where it looks. */
export interface View {
  x: number;
  y: number;
  z: number;
  /** To the right of straight down the valley, up, and tilted to the right, in radians. */
  yaw: number;
  pitch: number;
  roll: number;
  /** Degrees from the lower to the upper edge of the picture. */
  fov: number;
}

/**
 * Looks at a place from `angle` (0 is from down the valley, a quarter turn is from the right), `away` metres off and
 * `high` metres over it. `lower` moves the place down in the picture and `aside` to the right, in radians.
 */
export function lookAt(ground: Ground, { x, y, z }: Vec3, angle: number, away: number, high: number, fov: number, lower: number, aside = 0): View {
  const [eyeX, eyeY] = [x + Math.sin(angle) * away, y + Math.cos(angle) * away];
  const eyeZ = Math.max(z + high, heightAt(ground, eyeX, eyeY) + 0.5);
  return { x: eyeX, y: eyeY, z: eyeZ, yaw: wrapAngle(angle + Math.PI) - aside, pitch: Math.atan2(z - eyeZ, away) + lower, roll: 0, fov };
}

/** Low behind the racer at the gate, a little to their left: beside them stand the flags, and before them is all the way down. */
export function gateView(ground: Ground, at: Vec3, time: number): View {
  const angle = Math.PI + 0.42 + 0.06 * Math.sin(time * 0.23);
  return lookAt(ground, { ...at, z: at.z + 0.95 }, angle, 4.1 + 0.14 * Math.sin(time * 0.31), 0.1 + 0.05 * Math.sin(time * 0.19), 56, -0.07, -0.04);
}

/** Close behind the racer after the finish: before them are the bowl with the people, and the clouds. `time`: seconds since the camera began to come nearer. */
export function finishView(ground: Ground, at: Vec3, time: number, hand: number): View {
  const angle = Math.PI + hand * (0.34 + 0.07 * time);
  return lookAt(ground, { ...at, z: at.z + 0.95 }, angle, 5.2 - 0.12 * time, 0.75, 54, 0.05);
}

/** What of the picture is free for the mountain: from the left, from the top, as shares of it. */
export interface Window {
  left: number;
  top: number;
  right: number;
  low: number;
}

/** Looks back up the whole slope from over the valley, from where all of `places` are inside the window. `wide` is the width of the picture for each unit of its height. */
export function highView(places: readonly Vec3[], window: Window, wide: number): View {
  const fov = 34;
  const half = Math.tan((fov * Math.PI) / 360);
  const [yaw, pitch] = [Math.PI - 0.12, -0.03];
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  /** To the right, up and ahead of an eye in the origin. */
  const seen = places.map(({ x, y, z }) => {
    const level = x * sy + y * cy;
    return { right: x * cy - y * sy, up: z * cp - level * sp, ahead: level * cp + z * sp };
  });
  // The edges of the window, as slopes from the eye.
  const [l, r] = [(window.left * 2 - 1) * half * wide, (window.right * 2 - 1) * half * wide];
  const [t, b] = [(1 - window.top * 2) * half, (1 - window.low * 2) * half];
  /** For an eye so far back: how much room is left over, and where it has to be to the side and up. */
  const fit = (ahead: number): { room: number; right: number; up: number } => {
    const range = (key: 'right' | 'up', low: number, high: number): [number, number] => [Math.max(...seen.map((p) => p[key] - high * (p.ahead - ahead))), Math.min(...seen.map((p) => p[key] - low * (p.ahead - ahead)))];
    const [side, height] = [range('right', l, r), range('up', b, t)];
    return { room: Math.min(side[1] - side[0], height[1] - height[0]), right: (side[0] + side[1]) / 2, up: (height[0] + height[1]) / 2 };
  };
  const nearest = Math.min(...seen.map(({ ahead }) => ahead)) - 1;
  let [near, far] = [nearest, nearest - 9000];
  for (let i = 0; i < 30; i += 1) {
    const middle = (near + far) / 2;
    if (fit(middle).room >= 0) far = middle;
    else near = middle;
  }
  const { right, up } = fit(far);
  const level = far * cp - up * sp;
  return { x: right * cy + level * sy, y: -right * sy + level * cy, z: up * cp + far * sp, yaw, pitch, roll: 0, fov };
}

/** A camera on a mast beside the slope. It turns after the racer, and looks closer when they are far away. */
export function mastView(from: Vec3, at: Vec3): View {
  const [dx, dy, dz] = [at.x - from.x, at.y - from.y, at.z + 0.8 - from.z];
  const away = Math.hypot(dx, dy);
  return { ...from, yaw: Math.atan2(dx, dy), pitch: Math.atan2(dz, away) - 0.02, roll: 0, fov: clamp((Math.atan(4.4 / Math.hypot(away, dz)) * 360) / Math.PI, 12, 64) };
}

/** From one view into another one round what stands between them, `t` from 0 to 1: the eye keeps its distance from `x`, `y`. */
export function swing(ground: Ground, a: View, b: View, x: number, y: number, t: number): View {
  const s = clamp(t, 0, 1);
  const soft = s * s * (3 - 2 * s);
  const [from, to] = [Math.atan2(a.x - x, a.y - y), Math.atan2(b.x - x, b.y - y)];
  const angle = from + wrapAngle(to - from) * soft;
  const away = mix(Math.hypot(a.x - x, a.y - y), Math.hypot(b.x - x, b.y - y), soft);
  const [eyeX, eyeY] = [x + Math.sin(angle) * away, y + Math.cos(angle) * away];
  return { ...between(a, b, t), x: eyeX, y: eyeY, z: Math.max(mix(a.z, b.z, soft), heightAt(ground, eyeX, eyeY) + 0.55), yaw: a.yaw + wrapAngle(b.yaw - a.yaw) * soft };
}

/**
 * Up and away from `at`, which one sees in the view `a`, until the whole of `whole` is in the picture in the view `b`. The
 * distance grows by the same share all the time, and what is in the middle of the picture moves on as the distance grows:
 * so there is always something to see, and the flight feels even.
 */
export function flyOut(ground: Ground, a: View, at: Vec3, b: View, whole: Vec3, t: number): View {
  const soft = step(0, 1, t);
  const far = (view: View, place: Vec3): number => Math.max(1, Math.hypot(place.x - view.x, place.y - view.y, place.z - view.z));
  const ahead = ({ yaw, pitch }: { yaw: number; pitch: number }): Vec3 => ({ x: Math.sin(yaw) * Math.cos(pitch), y: Math.cos(yaw) * Math.cos(pitch), z: Math.sin(pitch) });
  const [from, to] = [far(a, at), far(b, whole)];
  const away = from * (to / from) ** soft;
  const share = (away - from) / (to - from);
  const [wayA, wayB] = [ahead(a), ahead(b)];
  const yaw = a.yaw + wrapAngle(b.yaw - a.yaw) * soft;
  // On the way up one looks down more steeply.
  const pitch = mix(a.pitch, b.pitch, soft) - 0.4 * Math.sin(Math.PI * soft) ** 2;
  const way = ahead({ yaw, pitch });
  const place = (key: 'x' | 'y' | 'z'): number => mix(a[key] + wayA[key] * from, b[key] + wayB[key] * to, share) - way[key] * away;
  const [x, y] = [place('x'), place('y')];
  return { x, y, z: Math.max(place('z'), soft < 0.6 ? heightAt(ground, x, y) + 0.6 : -Infinity), yaw, pitch, roll: mix(a.roll, b.roll, soft), fov: mix(a.fov, b.fov, soft) };
}

/** From one view into another one, `t` from 0 to 1. */
export function between(a: View, b: View, t: number): View {
  const soft = step(0, 1, t);
  return {
    x: mix(a.x, b.x, soft),
    y: mix(a.y, b.y, soft),
    z: mix(a.z, b.z, soft),
    yaw: a.yaw + wrapAngle(b.yaw - a.yaw) * soft,
    pitch: mix(a.pitch, b.pitch, soft),
    roll: mix(a.roll, b.roll, soft),
    fov: mix(a.fov, b.fov, soft),
  };
}

/** Where a place is in the picture: shares of its width and of its height, from the upper left corner. Null behind the eye. */
export function onPicture({ x, y, z, yaw, pitch, fov }: View, at: Vec3, wide: number): { x: number; y: number } | null {
  const [dx, dy, dz] = [at.x - x, at.y - y, at.z - z];
  const level = dx * Math.sin(yaw) + dy * Math.cos(yaw);
  const ahead = level * Math.cos(pitch) + dz * Math.sin(pitch);
  if (ahead <= 0) return null;
  const half = Math.tan((fov * Math.PI) / 360) * ahead * 2;
  return { x: 0.5 + (dx * Math.cos(yaw) - dy * Math.sin(yaw)) / (half * wide), y: 0.5 - (dz * Math.cos(pitch) - level * Math.sin(pitch)) / half };
}
