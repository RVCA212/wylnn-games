/** The ride once more, as television shows it: from masts beside the slope, from the side, and from behind. */
import { clamp, mix } from '../math/numbers';
import type { Vec3 } from '../math/vec';
import { heightAt, type Ground } from '../world/ground';
import { ROCK, TREE, type Place } from '../world/place';
import { KICKERS } from '../world/runs';
import { moveCamera, createCamera, type Camera } from './camera';
import type { Pose } from './pose';
import { lengthOf, momentOf, timeAt, type Tape } from './tape';
import { lookAt, mastView, type View } from './views';

/** A piece of the film. It begins when the racer has come so far down, and is seen from close to them or from a mast that stands there. */
interface Shot {
  from: number;
  eye: 'behind' | 'beside' | Vec3;
}

export interface Replay {
  tape: Tape;
  time: number;
  /** Seconds after which it is over. */
  end: number;
  shots: Shot[];
  /** Which of them is on. */
  on: number;
  camera: Camera;
}

/** No piece is longer than this, in metres of the slope. */
const LONGEST = 150;
/** Where a mast may stand, as shares of the place that it is meant for. */
const TRIES = [1, 0.7, 0.4, 0.1, -0.2, -0.5, -0.8];
/** The branches of a tree reach so far, in metres. */
const BRANCHES = 1.4;

/** `sunRight`: the masts stand where the sun is, so the racer is bright. `finish`: seconds to the finish line. */
export function createReplay({ ground, trees, treeCount, rocks, rockCount }: Place, tape: Tape, finish: number, sunRight: boolean): Replay {
  const { course, kickers } = ground;
  const { long } = course.plan;
  const hand = sunRight ? 1 : -1;
  /** All that can stand in the way: its place, and how far it reaches. */
  const things = [
    ...Array.from({ length: treeCount }, (_, i) => ({ x: trees[i * TREE]!, y: trees[i * TREE + 1]!, reach: BRANCHES })),
    ...Array.from({ length: rockCount }, (_, i) => ({ x: rocks[i * ROCK]!, y: rocks[i * ROCK + 1]!, reach: rocks[i * ROCK + 3]! })),
  ];
  /** A mast on the snow of the way that the racer takes, at the first place from which one sees the most of them. */
  const mast = (from: number, at: number, side: number, high: number): Shot => {
    const seen = Array.from({ length: Math.floor((at - from) / 8) }, (_, i) => momentOf(tape, timeAt(tape, from + i * 8)));
    const near = things.filter(({ y }) => y > from && y < at + 2);
    const lane = course.lane(momentOf(tape, timeAt(tape, at)).x, at);
    const [middle, wide] = [course.middle(lane, at), lane < 0 ? course.wide(at) : course.lanes[lane]!.wide(at)];
    let [best, least] = [middle, Infinity];
    for (const share of TRIES) {
      const x = middle + side * share * wide;
      const hidden = seen.filter((racer) => {
        const [dx, dy] = [racer.x - x, racer.y - at];
        return near.some((thing) => {
          const along = clamp(((thing.x - x) * dx + (thing.y - at) * dy) / (dx * dx + dy * dy), 0, 1);
          return Math.hypot(x + dx * along - thing.x, at + dy * along - thing.y) < thing.reach;
        });
      }).length;
      if (hidden < least) [best, least] = [x, hidden];
    }
    return { from, eye: { x: best, y: at, z: heightAt(ground, best, at) + high } };
  };
  const shots: Shot[] = [mast(-10, 15, hand * 0.45, 1.5)];
  let last = 0;
  let turn = 0;
  const fill = (until: number): void => {
    for (let at = last; at < until - 30; at += LONGEST) {
      turn += 1;
      // Between trees there is no room beside the racer.
      const woods = course.threads(at + 40).length > 0 && course.lane(momentOf(tape, timeAt(tape, at + 40)).x, at + 40) < 0;
      if (turn % 3 === 0) shots.push(mast(at, at + 80, hand * 0.8, 2.6));
      else shots.push({ from: at, eye: turn % 3 === 1 || woods ? 'behind' : 'beside' });
    }
  };
  last = 16;
  for (const kicker of [...kickers].sort((a, b) => a.y - b.y)) {
    const time = timeAt(tape, kicker.y);
    const { x } = momentOf(tape, time);
    // A ramp is seen from its side and from over it: from below it would hide the racer. From the foot of a cliff one looks up at its edge until they come over it.
    const from = kicker.y - (kicker.landing ? 46 : 16);
    // Only the jumps and the cliffs that were taken.
    if (Math.abs(x - kicker.x) > kicker.half + 1 || from < last) continue;
    fill(from);
    shots.push(kicker.half === KICKERS.L.half ? mast(from, kicker.y - 2, hand * 0.95, 6) : mast(from, kicker.y + 30, hand * 0.72, 1.7));
    last = kicker.y + 62;
  }
  fill(long - 70);
  shots.push(mast(long - 70, long + 20, hand * 0.5, 2));
  return { tape, time: 0, end: Math.min(lengthOf(tape), finish + 3.2), shots, on: 0, camera: createCamera() };
}

/** What the film shows now. `pose` is the racer at `replay.time`. */
export function filmOf(replay: Replay, pose: Pose, ground: Ground, dt: number): View & { rush: number } {
  const { shots, camera } = replay;
  moveCamera(camera, pose, ground, dt);
  while (replay.on + 1 < shots.length && pose.y > shots[replay.on + 1]!.from) replay.on += 1;
  const { eye, from } = shots[replay.on]!;
  if (eye === 'behind') return camera;
  if (eye !== 'beside') return { ...mastView(eye, pose), rush: 0 };
  // Beside the racer, first a little behind them and then a little before them.
  const side = Math.sign(ground.course.way(pose.y + 40) - pose.x || 1);
  const angle = Math.atan2(pose.way.x, pose.way.y) + side * mix(2.1, 1.1, clamp((pose.y - from) / LONGEST, 0, 1));
  return { ...lookAt(ground, { x: pose.x, y: pose.y, z: pose.z + 0.8 }, angle, 5.4, 0.7, 56, 0.02), rush: camera.rush * 0.6 };
}
