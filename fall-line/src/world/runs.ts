/**
 * The slope, as a plan: the way down, how steep and how wide it is, where one flies, and the other ways through.
 *
 * Every place on a slope is told by `at`, the metres down from the start, and `side`, the metres to the right of
 * the middle of the piste.
 */
import { through, type Points } from './curve';
import { clamp, step } from '../math/numbers';

/** `E` is only a line on the edge of a cliff: the drop is the jump. `S` is a hump in the woods, and `L` a ramp that one sees from far away. */
export type Size = 'E' | 'S' | 'L';

/** The jumps that are built of snow: an arc of `radius`, `long` metres along, and `half` as wide as it is. */
export interface Kicker {
  long: number;
  radius: number;
  half: number;
  /** After its lip the piste is flatter by `flat` degrees for `gap` metres. Then come `landing` metres that are steeper by `steep` degrees. */
  flat: number;
  gap: number;
  landing: number;
  steep: number;
}

export const KICKERS: Record<Size, Kicker> = {
  E: { long: 5, radius: 400, half: 13, flat: 0, gap: 0, landing: 0, steep: 0 },
  S: { long: 8, radius: 96, half: 4.6, flat: 4, gap: 24, landing: 26, steep: 2 },
  L: { long: 26, radius: 84, half: 7, flat: 13, gap: 56, landing: 58, steep: 2 },
};

export interface Jump {
  at: number;
  /** Beside the middle of the way that it stands in. */
  side: number;
  size: Size;
  /** The number of a cut. Without it: on the middle run. */
  cut?: number;
}

/** A step of rock right across a cut, `drop` metres deep. The snow runs flatter to its edge, and steeper away from its foot. */
export interface Cliff {
  at: number;
  drop: number;
  cut: number;
}

/** Another run: it leaves the middle one and comes back to it. */
export interface Cut {
  name: string;
  /** Its middle, in metres to the right of the straight line down the valley. The first and the last point lie on the middle run. */
  way: Points;
  /** Half of its width. */
  wide: Points;
  /** Degrees downhill, without what jumps and cliffs add. It is made a little steeper or flatter all along, so that it comes out as deep as the middle run does. */
  fall: Points;
  /** How much the air holds one back: an open run lies in the wind. */
  wind: number;
  /** The machines go here every night. */
  groomed: boolean;
}

/** Trees stand in the middle run. Two lines wind through them, `swing` metres to each side of its middle, and cross every half `beat` metres. So one is always about to choose between left and right. */
export interface Glade {
  from: number;
  to: number;
  swing: number;
  beat: number;
  /** The trees keep the wind off. */
  wind: number;
}

/** A wave in the snow across the middle run, `high` metres high and about four times `long` metres long. Less than nothing: a hollow. */
export interface Roll {
  at: number;
  long: number;
  high: number;
}

/** A single large rock, `side` metres beside the middle of the middle run. */
export interface Boulder {
  at: number;
  side: number;
  size: number;
}

/** The times that win the medals, in milliseconds: bronze, silver, gold and crystal. */
export type Medals = readonly [number, number, number, number];

export interface RunPlan {
  id: string;
  name: string;
  /** What the run in the middle is called. */
  middle: string;
  seed: number;
  /** From the start to the finish line, in metres. */
  long: number;
  /** How far to the right the middle of the middle run is. */
  way: Points;
  /** Degrees downhill, without what the jumps add. */
  fall: Points;
  /** Half of the width of the middle run. */
  wide: Points;
  /** How much its sides rise: metres for each square metre from its middle. */
  bowl: Points;
  /** Where the machines have been on it, 0 to 1. */
  groomed: Points;
  glade: Glade;
  /** The land beside all runs: 1 rises, 0 goes on level, -1 falls away. */
  left: Points;
  right: Points;
  /** How thick the woods are there, 0 to 1. */
  leftWoods: Points;
  rightWoods: Points;
  cuts: readonly Cut[];
  jumps: readonly Jump[];
  cliffs: readonly Cliff[];
  rolls: readonly Roll[];
  boulders: readonly Boulder[];
  /** How many rocks lie along the runs, 0 to 1. */
  rocks: Points;
  medals: Medals;
}

/**
 * The mountain. From an open shoulder over the clouds the slope tips into a deep wood, and there are three ways through it: straight
 * on between the trees, to the left over three great ramps of snow, and to the right down three steps of rock. Under the wood
 * all of them come together on an open face, and the finish lies at its foot.
 */
export const RUN: RunPlan = {
  id: 'evergreen',
  name: 'Evergreen',
  middle: 'The Trees',
  seed: 31,
  long: 1100,
  way: [[0, 0], [160, 0], [330, 2.5], [520, -2.5], [700, 2.5], [880, 0], [1100, 0]],
  fall: [
    [-40, 1], [-8, 5], [8, 23], [40, 27], [100, 24], [150, 20], [210, 22], [330, 20.5], [430, 23], [540, 20.5], [640, 23.5], [740, 20.5], [830, 22], [900, 24], [980, 22], [1040, 17],
    [1102, 9], [1150, 1.5], [1210, -2],
  ],
  wide: [[0, 9], [50, 17], [110, 28], [150, 27], [196, 16], [800, 16], [860, 23], [930, 27], [1010, 24], [1060, 17], [1100, 13], [1128, 20], [1160, 24]],
  bowl: [[0, 0.0008], [160, 0.0008], [220, 0.004], [780, 0.004], [880, 0.0014], [1100, 0.0011], [1150, 0.0035]],
  groomed: [[0, 1], [100, 1], [165, 0], [930, 0], [1010, 1]],
  glade: { from: 188, to: 820, swing: 6, beat: 176, wind: 0.64 },
  left: [[0, 0], [90, 0.1], [200, 0.5], [420, 0.6], [700, 0.45], [900, 0.5], [1100, 0.4]],
  right: [[0, 0.1], [90, 0.2], [200, 0.55], [420, 0.7], [700, 0.6], [900, 0.6], [1100, 0.4]],
  leftWoods: [[0, 0.5], [50, 0.7], [130, 0.95], [240, 1], [900, 1], [1000, 0.9], [1100, 0.85]],
  rightWoods: [[0, 0.55], [50, 0.75], [130, 0.95], [240, 1], [900, 1], [1000, 0.9], [1100, 0.85]],
  cuts: [
    {
      name: 'The Ramps', groomed: true, wind: 1,
      way: [[124, -9], [200, -36], [270, -57], [330, -62], [500, -62], [590, -68], [690, -68], [770, -54], [850, -24], [920, -7]],
      wide: [[124, 13], [210, 12.5], [760, 13], [850, 13], [920, 15]],
      fall: [[124, 22], [230, 24.5], [420, 24.5], [600, 24.5], [780, 24], [920, 23]],
    },
    {
      name: 'The Cliffs', groomed: false, wind: 1,
      way: [[124, 9], [200, 36], [270, 56], [340, 62], [520, 60], [600, 66], [700, 66], [780, 52], [850, 25], [920, 7]],
      wide: [[124, 13], [210, 12], [312, 12], [347, 8.2], [382, 12], [492, 12], [527, 8.2], [562, 12], [668, 12], [703, 8.2], [738, 12], [760, 12.5], [850, 12.5], [920, 15]],
      fall: [[124, 22], [230, 20.5], [420, 19], [780, 19], [830, 21], [920, 22]],
    },
  ],
  jumps: [
    { at: 364, side: 0, size: 'L', cut: 0 },
    { at: 540, side: 0, size: 'L', cut: 0 },
    { at: 716, side: 0, size: 'L', cut: 0 },
    { at: 364, side: 0, size: 'S' },
    { at: 628, side: 0, size: 'S' },
  ],
  cliffs: [{ at: 350, drop: 5.5, cut: 1 }, { at: 530, drop: 8, cut: 1 }, { at: 706, drop: 10.5, cut: 1 }],
  rolls: [{ at: 84, long: 15, high: 1 }, { at: 936, long: 15, high: 1.3 }],
  boulders: [{ at: 203, side: -19.5, size: 2.3 }, { at: 206, side: 19.5, size: 2.7 }, { at: 828, side: 24, size: 2.4 }],
  rocks: [[0, 0.15], [150, 0.4], [300, 0.7], [860, 0.7], [980, 0.3], [1060, 0.1]],
  medals: [45000, 40000, 37500, 35500],
};

/** Between these metres the three runs lie apart. */
export const FORK = 270;
export const JOIN = 800;

/** A net beside the piste, `off` metres from its edge. */
export interface Net {
  hand: -1 | 1;
  from: number;
  to: number;
  off: number;
}

/** So many metres behind the finish the last net stands. It is an arc: at its ends it is nearer to the finish by `ROUND` metres. */
export const RUN_OUT = 72;
export const ROUND = 16;

/** The way of a cut, ready to ask. */
export interface Lane {
  from: number;
  to: number;
  cut: Cut;
  way(at: number): number;
  wide(at: number): number;
  /** How much higher than the middle run it lies. */
  over(at: number): number;
}

export interface Course {
  plan: RunPlan;
  nets: readonly Net[];
  lanes: readonly Lane[];
  /** The middle of the piste, and its direction: metres to the right for each metre down. */
  way(at: number): number;
  lean(at: number): number;
  /** Half of the width. */
  wide(at: number): number;
  /** Degrees downhill, jumps and all. */
  fall(at: number): number;
  /** Metres from here to the nearest edge of the piste or of a cut: less than nothing on it. */
  out(x: number, y: number): number;
  /** The way that goes on from here, the piste (-1) or the number of a cut. */
  lane(x: number, y: number): number;
  /** The middle of a way (see `lane`), and its direction. */
  middle(lane: number, at: number): number;
  bend(lane: number, at: number): number;
  /** The lines between the trees of the middle run. None where there are no trees in it. */
  threads(at: number): number[];
  /** Where one is safe at this height of the slope: the middle of a way, or the nearest line between its trees. */
  safe(lane: number, x: number, at: number): number;
  /** How much the air holds one back. */
  windOf(lane: number, at: number): number;
  nameOf(lane: number): string;
}

/** What a jump does to the slope round it, in degrees: a dip before it, flatter for the flight, steep for the landing. */
function aroundJump({ at, size }: Jump): Points {
  const { long, flat, gap, landing, steep } = KICKERS[size];
  return [[at - long - 38, 0], [at - long - 14, 3], [at - long, 1], [at, -flat * 0.35], [at + 6, -flat], [at + gap - 5, -flat], [at + gap + 8, steep], [at + gap + landing, steep * 0.8], [at + gap + landing + 34, 0]];
}

/** The same for a cliff: flatter up to its edge, so that one sees nothing but air behind it, and steep below, for longer under a higher one. */
const aroundCliff = ({ at, drop }: Cliff): Points => [[at - 60, 0], [at - 26, -2.5], [at - 2, -4], [at + 4, 2], [at + 24, 5], [at + 42 + 4 * drop, 5], [at + 68 + 4 * drop, 0]];

const down = (degrees: number): number => Math.tan((degrees * Math.PI) / 180);

/** The metres that a fall adds up to, metre by metre from `from` to `to`. */
function depths(fall: (at: number) => number, from: number, to: number): number[] {
  const list = [0];
  for (let at = from; at < to; at += 1) list.push(list.at(-1)! + down(fall(at + 0.5)));
  return list;
}

/** A fall, and all that jumps and cliffs do to it. */
function shaped(fall: Points, around: readonly Points[]): (at: number) => number {
  const [base, parts] = [through(fall), around.map(through)];
  return (at) => clamp(parts.reduce((sum, part) => sum + part(at), base(at)), -8, 36);
}

function laneOf(plan: RunPlan, number: number, main: (at: number) => number): Lane {
  const cut = plan.cuts[number]!;
  const cliffs = plan.cliffs.filter((cliff) => cliff.cut === number);
  const [from, to] = [cut.way[0]![0], cut.way.at(-1)![0]];
  const fall = shaped(cut.fall, [...plan.jumps.filter((jump) => jump.cut === number).map(aroundJump), ...cliffs.map(aroundCliff)]);
  const here = depths(fall, from, to).map((deep, i) => cliffs.reduce((sum, { at, drop }) => sum + drop * clamp((from + i - at) / GRID, 0, 1), deep));
  const there = depths(main, from, to);
  const share = there.at(-1)! / here.at(-1)!;
  // Softly in and out: a corner in the height would be felt.
  const over = here.map((deep, i) => (there[i]! - deep * share) * step(0, 40, i) * step(to - from, to - from - 40, i));
  return {
    from, to, cut,
    way: through(cut.way),
    wide: through(cut.wide),
    over(at) {
      const k = clamp(at - from, 0, over.length - 1.001);
      const i = Math.floor(k);
      return over[i]! + (over[i + 1]! - over[i]!) * (k - i);
    },
  };
}

/** The lines through a glade come together at its ends over so many metres. */
const MOUTH = 30;

export function courseOf(plan: RunPlan): Course {
  const way = through(plan.way);
  const wide = through(plan.wide);
  const fall = shaped(plan.fall, plan.jumps.filter(({ cut }) => cut === undefined).map(aroundJump));
  const lanes = plan.cuts.map((_, i) => laneOf(plan, i, fall));
  const middle = (lane: number, at: number): number => (lane < 0 ? way(at) : lanes[lane]!.way(at));
  const { glade } = plan;
  const threads = (at: number): number[] => {
    if (at < glade.from || at > glade.to) return [];
    const swing = glade.swing * Math.sin(((at - glade.from) / glade.beat) * Math.PI * 2) * step(0, MOUTH, at - glade.from) * step(0, MOUTH, glade.to - at);
    return [way(at) - swing, way(at) + swing];
  };
  return {
    plan,
    nets: [-1, 1].map((hand) => ({ hand: hand as -1 | 1, from: plan.long - 70, to: plan.long + RUN_OUT - ROUND, off: 1.2 })),
    lanes,
    way,
    lean: (at) => (way(at + 2) - way(at - 2)) / 4,
    wide,
    fall,
    out(x, y) {
      let out = Math.abs(x - way(y)) - wide(y);
      for (const lane of lanes) if (y >= lane.from && y <= lane.to) out = Math.min(out, Math.abs(x - lane.way(y)) - lane.wide(y));
      return out;
    },
    lane(x, y) {
      let best = -1;
      let near = Math.abs(x - way(y)) - wide(y) + 0.5;
      lanes.forEach((lane, i) => {
        if (y < lane.from || y > lane.to - 4) return;
        const off = Math.abs(x - lane.way(y)) - lane.wide(y);
        if (off < near) [best, near] = [i, off];
      });
      return best;
    },
    middle,
    bend: (lane, at) => (middle(lane, at + 2) - middle(lane, at - 2)) / 4,
    threads,
    safe(lane, x, at) {
      const lines = lane < 0 ? threads(at) : [];
      return lines.length ? lines.reduce((best, one) => (Math.abs(one - x) < Math.abs(best - x) ? one : best)) : middle(lane, at);
    },
    windOf: (lane, at) => (lane >= 0 ? lanes[lane]!.cut.wind : at > glade.from && at < glade.to ? glade.wind : 1),
    nameOf: (lane) => (lane < 0 ? plan.middle : lanes[lane]!.cut.name),
  };
}

/** How far down a slope goes from the start to the finish, in metres. */
export function dropOf(plan: RunPlan): number {
  const { fall } = courseOf(plan);
  let low = 0;
  for (let at = 1; at < plan.long; at += 2) low += down(fall(at)) * 2;
  return low;
}

/** How high the waves in the snow stand at a place of the middle run. */
export function rollsAt(plan: RunPlan, at: number): number {
  let high = 0;
  for (const roll of plan.rolls) {
    const far = (at - roll.at) / roll.long;
    if (Math.abs(far) < 3) high += roll.high * Math.exp(-far * far);
  }
  return high;
}

/** The part of the world that the slope fills: `HALF` metres to each side, from `BEFORE` metres above the start to `AFTER` metres below the finish. */
export const HALF = 120;
export const BEFORE = 48;
export const AFTER = 140;
/** Metres between two points of the grid of heights. */
export const GRID = 2;
