/**
 * A fall. The racer becomes a set of points that hang together: each keeps its distance to its neighbours, falls,
 * and slides on the snow. The bindings open, and each ski goes its own way.
 *
 * It is for the eye only. Where the racer is, and when they are up again, is decided by `racer.ts`: the slide of the
 * points follows that place.
 */
import { lerp, type Vec3 } from '../math/vec';
import { groundAt, type Ground, type Spot } from '../world/ground';

/** The points of the body. Of pairs the left one comes first. */
export const [HIPS, NAPE, SKULL, HIP, SHOULDER, ELBOW, WRIST, KNEE, ANKLE] = [0, 1, 2, 3, 5, 7, 9, 11, 13] as const;
const POINTS = 15;
/** Three points for each ski, the left one first: its tail, its tip, and one over the binding. */
export const SKI_POINTS = 3;

/** How thick the body is at each point, in its puffy clothes. */
const RADIUS = [0.15, 0.13, 0.17, 0.13, 0.13, 0.12, 0.12, 0.08, 0.08, 0.07, 0.07, 0.1, 0.1, 0.09, 0.09, 0.02, 0.02, 0.03, 0.02, 0.02, 0.03];
const STEP = 1 / 90;
const GRAVITY = 10.5;

/** Two points and how far apart they are: exactly, or at least. `give` is how much of an error is left after a step. */
interface Link {
  a: number;
  b: number;
  size: number;
  least: boolean;
  give: number;
}

export interface Fall {
  /** Where the points are, and were a step ago. What stops a point changes where it "was", as that is its speed. */
  at: Vec3[];
  was: Vec3[];
  /** Where they really were a step ago, to draw them in between. */
  from: Vec3[];
  links: Link[];
  time: number;
  debt: number;
}

const between = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * Begins a fall. `places` are the points of the body and of the skis now, `rest` the points of a
 * body that stands straight. `speeds` tells how fast each of them moves.
 */
export function createFall(places: readonly Vec3[], rest: readonly Vec3[], speeds: readonly Vec3[]): Fall {
  const links: Link[] = [];
  const tie = (a: number, b: number, give = 0, from: readonly Vec3[] = rest): void => {
    links.push({ a, b, size: between(from[a]!, from[b]!), least: false, give });
  };
  const keep = (a: number, b: number, size: number): void => {
    links.push({ a, b, size, least: true, give: 0.5 });
  };
  tie(HIPS, NAPE);
  tie(HIP, HIP + 1);
  tie(SHOULDER, SHOULDER + 1);
  tie(NAPE, SKULL);
  keep(SKULL, HIPS, 0.55);
  for (const side of [0, 1]) {
    tie(HIPS, HIP + side);
    tie(NAPE, SHOULDER + side);
    // The back bends and twists a little.
    tie(HIP + side, SHOULDER + side, 0.45);
    tie(HIP + side, SHOULDER + 1 - side, 0.45);
    tie(SKULL, SHOULDER + side, 0.6);
    tie(SHOULDER + side, ELBOW + side);
    tie(ELBOW + side, WRIST + side);
    tie(HIP + side, KNEE + side);
    tie(KNEE + side, ANKLE + side);
    keep(SHOULDER + side, WRIST + side, 0.28);
    keep(HIP + side, ANKLE + side, 0.44);
    keep(ELBOW + side, HIPS, 0.27);
    keep(WRIST + side, HIPS, 0.24);
    keep(KNEE + side, NAPE, 0.4);
    const ski = POINTS + side * SKI_POINTS;
    tie(ski, ski + 1, 0, places);
    tie(ski, ski + 2, 0, places);
    tie(ski + 1, ski + 2, 0, places);
  }
  keep(KNEE, KNEE + 1, 0.24);
  const at = places.map((place) => ({ ...place }));
  const was = at.map((place, i) => ({ x: place.x - speeds[i]!.x * STEP, y: place.y - speeds[i]!.y * STEP, z: place.z - speeds[i]!.z * STEP }));
  // The pictures are up to a step behind the points, so those begin a step ahead.
  return { at, was, from: at.map((place) => ({ ...place })), links, time: 0, debt: STEP };
}

const spot: Spot = { z: 0, gx: 0, gy: 0 };

/** `x`, `y`: where the racer is. `vx`, `vy`: how fast the slide goes there. */
function step(fall: Fall, ground: Ground, x: number, y: number, vx: number, vy: number): void {
  const { at, was, from, links } = fall;
  fall.time += STEP;
  for (let i = 0; i < at.length; i += 1) {
    const now = at[i]!;
    const before = was[i]!;
    const old = from[i]!;
    let mx = (now.x - before.x) * 0.998;
    let my = (now.y - before.y) * 0.998;
    const mz = (now.z - before.z) * 0.998 - GRAVITY * STEP * STEP;
    if (i <= NAPE) {
      // The body stays near the place where the racer will get up.
      mx += (x - now.x) * 0.005;
      my += (y - now.y) * 0.005;
    }
    old.x = before.x = now.x;
    old.y = before.y = now.y;
    old.z = before.z = now.z;
    now.x += mx;
    now.y += my;
    now.z += mz;
  }
  // The skis do too, or they would be gone when they are needed again.
  for (const ski of [POINTS, POINTS + SKI_POINTS]) {
    const middle = at[ski + 2]!;
    for (let i = ski; i < ski + SKI_POINTS; i += 1) {
      at[i]!.x += (x - middle.x) * 0.0016;
      at[i]!.y += (y - middle.y) * 0.0016;
    }
  }
  for (let round = 0; round < 6; round += 1) {
    for (let l = 0; l < links.length; l += 1) {
      const { a, b, size, least, give } = links[l]!;
      const p = at[a]!;
      const q = at[b]!;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const dz = q.z - p.z;
      const far = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      if (least && far >= size) continue;
      const k = ((far - size) / far) * 0.5 * (1 - give);
      p.x += dx * k;
      p.y += dy * k;
      p.z += dz * k;
      q.x -= dx * k;
      q.y -= dy * k;
      q.z -= dz * k;
    }
  }
  // The snow takes everything along at the speed of the slide. Loose snow is soft: one sinks in and comes out again.
  for (let i = 0; i < at.length; i += 1) {
    const now = at[i]!;
    const before = was[i]!;
    groundAt(ground, now.x, now.y, spot);
    const deep = spot.z + RADIUS[i]! * 0.82 - now.z;
    if (deep <= 0) continue;
    now.z += deep;
    before.z = now.z - Math.max(0, now.z - deep - before.z) * 0.15 - (vx * spot.gx + vy * spot.gy) * STEP;
    const grip = 0.14;
    before.x = now.x - ((now.x - before.x) * (1 - grip) + vx * STEP * grip);
    before.y = now.y - ((now.y - before.y) * (1 - grip) + vy * STEP * grip);
  }
}

/** Moves a fall on by `dt` seconds. */
export function stepFall(fall: Fall, ground: Ground, slide: { x: number; y: number; vx: number; vy: number }, dt: number): void {
  fall.debt = Math.min(fall.debt + dt, STEP * 9);
  while (fall.debt >= STEP) {
    fall.debt -= STEP;
    step(fall, ground, slide.x, slide.y, slide.vx, slide.vy);
  }
}

/** Where the points are at this moment, between two steps. In slow motion there are more pictures than steps. */
export function placesOf(fall: Fall): Vec3[] {
  return fall.at.map((place, i) => lerp(fall.from[i]!, place, fall.debt / STEP));
}

/** The points of a ski among them: 0 is the left one. */
export const skiOf = (places: readonly Vec3[], side: number): Vec3[] => places.slice(POINTS + side * SKI_POINTS, POINTS + (side + 1) * SKI_POINTS);
