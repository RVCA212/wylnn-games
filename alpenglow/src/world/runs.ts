/**
 * The runs of the day, as plans: the way down, how steep and how wide it is, and where one flies.
 *
 * Every place on a run is told by `at`, the metres down from the start, and `side`, the metres to the
 * right of the middle of the piste.
 */
import { through, type Points } from './curve';
import { clamp } from '../math/numbers';

export type Grade = 'blue' | 'red' | 'black';
export type Size = 'S' | 'M' | 'L' | 'XL';

/** The jumps that are built of snow: an arc of `radius`, `long` metres along, and `half` as wide as it is. */
export interface Kicker {
  long: number;
  radius: number;
  half: number;
  /** After the lip comes a level part of `gap` metres, then `landing` metres that are steeper than the piste by `steep` degrees. */
  gap: number;
  landing: number;
  steep: number;
  /** No flight takes longer than this, in seconds: who comes too fast pushes less, as riders do, and still meets the landing. */
  most: number;
}

export const KICKERS: Record<Size, Kicker> = {
  S: { long: 6, radius: 19, half: 3, gap: 8, landing: 22, steep: 5, most: 1.7 },
  M: { long: 9.5, radius: 27, half: 3.8, gap: 14, landing: 38, steep: 8, most: 2.6 },
  L: { long: 12, radius: 31, half: 4.5, gap: 20, landing: 50, steep: 10, most: 3.15 },
  XL: { long: 14.5, radius: 35, half: 5.4, gap: 28, landing: 66, steep: 12, most: 3.9 },
};

/** Half of the way between the two flags of a gate, in metres, by how hard the rules of the run are. */
const GATE_HALVES = { 0: 3.1, 1: 2.8, 2: 2.5, 3: 2.3 } as const;
export const gateHalfOf = ({ hard }: Pick<RunPlan, 'hard'>): number => GATE_HALVES[hard ?? 0];

export interface Jump {
  at: number;
  side: number;
  size: Size;
  /** One of the jumps that count: each has its diamond at the top of the screen. */
  big?: boolean;
}

export interface RunPlan {
  id: string;
  name: string;
  grade: Grade;
  /** One line about it. */
  about: string;
  /** This many diamonds open it. */
  opens: number;
  /** The last runs have harder rules: tighter gates, stricter landings and less help. Without it: the usual ones. */
  hard?: 1 | 2 | 3;
  mood: string;
  /** Degrees that the run points to the right of the middle of the mountain picture. */
  facing: number;
  /** Where the sun is, in degrees to the right of straight down the run. Without it: where the picture of the mountains has it. */
  sunSide?: number;
  seed: number;
  /** From the start to the finish line, in metres. */
  long: number;
  /** How far to the right the middle of the piste is. */
  way: Points;
  /** Degrees downhill, without what the jumps add. */
  fall: Points;
  /** Half of the width of the piste. */
  wide: Points;
  /** The land beside the piste: 1 rises, 0 goes on level, -1 falls away. */
  left: Points;
  right: Points;
  /** How thick the woods are there, 0 to 1. */
  leftWoods: Points;
  rightWoods: Points;
  jumps: readonly Jump[];
  /** Pairs of flags to ride through. */
  gates: readonly (readonly [at: number, side: number])[];
  /** On which side the gondola goes, and how far from the middle. Without it: none. */
  lift?: number;
  huts: readonly Hut[];
  /** How many rocks lie beside it, 0 to 1. */
  rocks: number;
}

/** A house: where it stands, where its front looks in degrees to the right of up the hill, and how big it is. */
export interface Hut {
  at: number;
  side: number;
  turn: number;
  size?: number;
}

export const RUNS: readonly RunPlan[] = [
  {
    id: 'first-chair',
    name: 'First Chair',
    grade: 'blue',
    about: 'Fresh corduroy and nobody on it.',
    opens: 0,
    mood: 'morning',
    facing: 0,
    seed: 11,
    long: 1420,
    way: [[0, 0], [130, 0], [300, 16], [470, -4], [640, -22], [830, 6], [1010, 24], [1200, 2], [1420, 0]],
    fall: [[-40, 1], [-8, 3], [14, 17], [90, 15], [260, 13.5], [420, 14.5], [600, 13], [820, 15], [1000, 13.5], [1180, 15], [1360, 13], [1430, 6], [1490, 1.5], [1560, -1]],
    wide: [[0, 11], [60, 17], [260, 19], [420, 15], [560, 20], [760, 17], [900, 22], [1090, 17], [1250, 23], [1340, 19], [1420, 11], [1472, 18]],
    left: [[0, 0.3], [150, -0.5], [330, -1], [520, 0.2], [700, 0.7], [860, -0.6], [1080, -1], [1260, 0.1], [1420, 0.4]],
    right: [[0, 0.4], [140, 0.6], [360, 0.4], [520, -0.5], [690, -1], [880, 0.3], [1060, 0.7], [1230, -0.3], [1420, 0.3]],
    leftWoods: [[0, 0.2], [120, 0.1], [300, 0], [470, 0.5], [660, 0.8], [830, 0.15], [1050, 0], [1230, 0.5], [1420, 0.4]],
    rightWoods: [[0, 0.5], [160, 0.75], [380, 0.6], [520, 0.15], [700, 0], [860, 0.4], [1040, 0.8], [1200, 0.25], [1420, 0.4]],
    jumps: [
      { at: 212, side: 0, size: 'M', big: true },
      { at: 392, side: -7, size: 'S' },
      { at: 540, side: 0, size: 'M', big: true },
      { at: 742, side: 8, size: 'S' },
      { at: 872, side: 0, size: 'L', big: true },
      { at: 1190, side: 0, size: 'L', big: true },
    ],
    gates: [[70, 0], [112, 5], [154, -3], [318, -7], [358, 6], [452, 7], [492, -4], [640, -8], [684, 7], [728, -6], [800, 5], [1000, -9], [1044, 8], [1090, -6], [1138, 3], [1320, -7], [1366, 5]],
    lift: 58,
    huts: [{ at: 14, side: -24, turn: 62 }, { at: 1462, side: 36, turn: -60, size: 1.15 }],
    rocks: 0.32,
  },
  {
    id: 'spruce-alley',
    name: 'Spruce Alley',
    grade: 'red',
    about: 'A narrow lane through deep woods.',
    opens: 1,
    mood: 'morning',
    facing: 26,
    seed: 27,
    long: 1560,
    way: [[0, 0], [90, 0], [220, -26], [360, 10], [500, 34], [660, -6], [800, -34], [960, 0], [1100, 30], [1260, 4], [1400, -14], [1560, -10]],
    fall: [[-40, 1], [-8, 3], [14, 19], [120, 16], [300, 15], [460, 16.5], [640, 15], [860, 17], [1040, 15.5], [1240, 16.5], [1480, 15], [1570, 7], [1630, 1.5], [1700, -1]],
    wide: [[0, 10], [60, 13], [240, 10.5], [400, 12], [560, 14], [700, 10], [880, 11], [1010, 15], [1150, 10.5], [1330, 15], [1480, 13], [1560, 11], [1612, 18]],
    left: [[0, 0.5], [180, 0.8], [360, 0.2], [560, -0.35], [760, 0.6], [980, 0.9], [1200, 0.1], [1400, 0.5], [1560, 0.3]],
    right: [[0, 0.5], [200, 0.2], [420, 0.7], [620, 0.9], [820, 0.1], [1020, -0.35], [1240, 0.6], [1440, 0.8], [1560, 0.3]],
    leftWoods: [[0, 0.7], [120, 1], [420, 0.9], [560, 0.6], [760, 1], [1000, 0.95], [1300, 0.85], [1560, 0.6]],
    rightWoods: [[0, 0.7], [120, 1], [400, 1], [640, 0.95], [820, 0.85], [1020, 0.6], [1220, 1], [1560, 0.6]],
    jumps: [
      { at: 178, side: -2, size: 'S' },
      { at: 330, side: 0, size: 'M', big: true },
      { at: 566, side: 0, size: 'M', big: true },
      { at: 748, side: 3, size: 'S' },
      { at: 1000, side: 0, size: 'L', big: true },
      { at: 1190, side: -3, size: 'S' },
      { at: 1322, side: 0, size: 'L', big: true },
    ],
    gates: [[62, 0], [104, -4], [140, 4], [236, 3], [274, -4], [430, 4], [468, -5], [506, 4], [664, -4], [706, 4], [820, 4], [862, -4], [902, 5], [946, -4], [1106, -4], [1146, 3], [1236, 4], [1430, -4], [1470, 4], [1512, -3]],
    lift: -64,
    huts: [{ at: 10, side: 26, turn: -58, size: 0.9 }, { at: 806, side: 34, turn: -70, size: 0.8 }, { at: 1604, side: -33, turn: 60 }],
    rocks: 0.2,
  },
  {
    id: 'glacier-mile',
    name: 'Glacier Mile',
    grade: 'red',
    about: 'Wide, white and made for flying.',
    opens: 3,
    mood: 'golden',
    facing: 30,
    sunSide: -112,
    seed: 41,
    long: 1780,
    way: [[0, 0], [160, 0], [380, -30], [620, 8], [860, 38], [1120, 4], [1360, -30], [1600, 0], [1780, 6]],
    fall: [[-40, 1], [-8, 3], [14, 18], [140, 16], [420, 14.5], [700, 16], [980, 14.5], [1260, 16], [1520, 14.5], [1700, 14], [1790, 6], [1850, 1.5], [1920, -1]],
    wide: [[0, 13], [90, 22], [400, 26], [700, 23], [1000, 28], [1300, 23], [1600, 28], [1690, 21], [1780, 11.5], [1832, 19]],
    left: [[0, 0.2], [200, -0.6], [460, -1], [760, 0.25], [1000, 0.5], [1240, -0.7], [1500, -1], [1780, 0.1]],
    right: [[0, 0.3], [220, 0.6], [480, 0.2], [740, -0.8], [1040, -1], [1300, 0.4], [1540, 0.7], [1780, 0.2]],
    leftWoods: [[0, 0], [1500, 0], [1700, 0.12], [1780, 0.2]],
    rightWoods: [[0, 0], [1500, 0], [1700, 0.15], [1780, 0.25]],
    jumps: [
      { at: 236, side: 0, size: 'L', big: true },
      { at: 430, side: -9, size: 'M' },
      { at: 640, side: 0, size: 'L', big: true },
      { at: 836, side: 10, size: 'M' },
      { at: 1066, side: 0, size: 'XL', big: true },
      { at: 1270, side: -8, size: 'M' },
      { at: 1500, side: 0, size: 'XL', big: true },
    ],
    gates: [[80, 0], [128, 8], [176, -5], [356, -10], [398, 7], [520, 10], [566, -9], [760, -10], [802, 8], [930, 11], [978, -10], [1210, 9], [1254, -9], [1360, 10], [1408, -9], [1650, -10], [1698, 9], [1740, -3]],
    lift: 62,
    huts: [{ at: 12, side: 28, turn: -62, size: 1.1 }, { at: 1824, side: -40, turn: 58, size: 1.1 }],
    rocks: 0.55,
  },
  {
    id: 'ridge-line',
    name: 'Ridge Line',
    grade: 'black',
    about: 'Nothing but air on both sides.',
    opens: 6,
    mood: 'golden',
    facing: 12,
    seed: 59,
    long: 1700,
    way: [[0, 0], [110, 0], [260, 24], [430, -8], [590, -38], [780, -4], [950, 34], [1130, 8], [1290, -26], [1480, 2], [1700, 10]],
    fall: [[-40, 1], [-8, 3], [14, 21], [130, 18], [360, 17], [600, 19], [840, 17], [1080, 19.5], [1320, 17.5], [1560, 18], [1640, 15], [1712, 7], [1780, 1.5], [1850, -1]],
    wide: [[0, 10], [70, 13], [260, 11], [440, 14], [620, 11], [800, 13.5], [980, 11], [1150, 14], [1320, 11], [1520, 14], [1640, 13], [1700, 11], [1752, 18]],
    left: [[0, 0.1], [90, -0.8], [800, -1], [1560, -1], [1660, -0.2], [1700, 0.1]],
    right: [[0, 0.1], [90, -0.9], [760, -1], [1540, -1], [1660, -0.2], [1700, 0.2]],
    leftWoods: [[0, 0.05], [200, 0.1], [900, 0.05], [1500, 0.2], [1700, 0.35]],
    rightWoods: [[0, 0.05], [300, 0.05], [1000, 0.14], [1500, 0.2], [1700, 0.35]],
    jumps: [
      { at: 196, side: 0, size: 'M' },
      { at: 372, side: 0, size: 'L', big: true },
      { at: 700, side: 0, size: 'L', big: true },
      { at: 872, side: 0, size: 'M' },
      { at: 1086, side: 0, size: 'XL', big: true },
      { at: 1420, side: 0, size: 'XL', big: true },
    ],
    gates: [[66, 0], [106, 5], [144, -4], [286, 5], [324, -5], [492, -5], [534, 5], [578, -5], [622, 5], [812, 5], [842, -4], [956, -5], [996, 5], [1036, -4], [1232, 5], [1276, -5], [1318, 5], [1360, -4], [1572, 5], [1616, -5], [1658, 4]],
    huts: [{ at: 1744, side: 34, turn: -58 }],
    rocks: 0.6,
  },
  {
    id: 'last-light',
    name: 'Last Light',
    grade: 'black',
    about: 'One more, before the summits go out.',
    opens: 9,
    mood: 'alpenglow',
    facing: -30,
    sunSide: 101,
    seed: 73,
    long: 1960,
    way: [[0, 0], [140, 0], [340, 28], [560, -6], [780, -36], [1010, 2], [1240, 34], [1470, 0], [1700, -24], [1960, -8]],
    fall: [[-40, 1], [-8, 3], [14, 20], [150, 17], [420, 16], [700, 18], [980, 16.5], [1260, 18], [1540, 16.5], [1820, 17], [1900, 14], [1975, 6], [2035, 1.5], [2100, -1]],
    wide: [[0, 12], [80, 18], [360, 20], [600, 16], [840, 21], [1100, 17], [1360, 22], [1640, 18], [1880, 18], [1960, 11], [2012, 18]],
    left: [[0, 0.3], [200, -0.5], [480, -1], [760, 0.4], [1020, 0.7], [1300, -0.8], [1600, -0.4], [1820, 0.5], [1960, 0.3]],
    right: [[0, 0.3], [220, 0.5], [500, 0.7], [780, -0.7], [1060, -1], [1320, 0.5], [1600, 0.8], [1960, 0.3]],
    leftWoods: [[0, 0.15], [300, 0.1], [700, 0.5], [1000, 0.7], [1240, 0.1], [1600, 0.35], [1820, 0.7], [1960, 0.5]],
    rightWoods: [[0, 0.3], [300, 0.55], [560, 0.65], [820, 0.1], [1100, 0], [1340, 0.5], [1640, 0.8], [1960, 0.5]],
    jumps: [
      { at: 232, side: 0, size: 'L', big: true },
      { at: 420, side: 7, size: 'M' },
      { at: 640, side: 0, size: 'XL', big: true },
      { at: 930, side: -6, size: 'M' },
      { at: 1130, side: 0, size: 'XL', big: true },
      { at: 1370, side: 7, size: 'M' },
      { at: 1600, side: 0, size: 'XL', big: true },
    ],
    gates: [[74, 0], [120, 7], [168, -5], [352, 8], [392, -6], [500, -8], [546, 7], [764, -8], [808, 7], [852, -7], [894, 6], [1030, 7], [1070, -5], [1252, 8], [1298, -7], [1340, 6], [1470, -8], [1516, 7], [1740, -7], [1786, 7], [1832, -7], [1878, 6], [1922, -3]],
    lift: -66,
    huts: [{ at: 12, side: -25, turn: 60 }, { at: 1000, side: -40, turn: 72, size: 0.9 }, { at: 2004, side: 36, turn: -60, size: 1.2 }],
    rocks: 0.34,
  },
  // The next day, on the other side of the mountain.
  {
    id: 'new-snow',
    name: 'New Snow',
    grade: 'red',
    about: 'A new day, and the first tracks are yours.',
    opens: 11,
    mood: 'morning',
    facing: -18,
    sunSide: 104,
    seed: 89,
    long: 1640,
    way: [[0, 0], [140, 0], [320, -24], [520, 14], [720, 34], [920, 0], [1120, -32], [1330, -4], [1500, 14], [1640, 8]],
    fall: [[-40, 1], [-8, 3], [14, 19], [140, 16], [400, 15], [680, 16.5], [960, 15], [1240, 16.5], [1480, 15], [1580, 14], [1652, 6], [1712, 1.5], [1780, -1]],
    wide: [[0, 12], [80, 19], [340, 22], [580, 18], [820, 23], [1060, 18], [1300, 23], [1540, 19], [1640, 11], [1692, 18]],
    left: [[0, 0.3], [180, 0.6], [440, 0.3], [700, -0.8], [980, -1], [1220, 0.4], [1460, 0.7], [1640, 0.3]],
    right: [[0, 0.3], [200, -0.7], [460, -1], [720, 0.3], [960, 0.7], [1200, -0.6], [1420, -0.8], [1640, 0.2]],
    leftWoods: [[0, 0.4], [200, 0.7], [460, 0.5], [720, 0.05], [980, 0], [1240, 0.5], [1460, 0.8], [1640, 0.5]],
    rightWoods: [[0, 0.3], [220, 0.05], [480, 0], [740, 0.5], [980, 0.75], [1220, 0.1], [1440, 0.1], [1640, 0.4]],
    jumps: [
      { at: 226, side: 0, size: 'L', big: true },
      { at: 416, side: 8, size: 'M' },
      { at: 610, side: 0, size: 'L', big: true },
      { at: 806, side: -8, size: 'M' },
      { at: 1010, side: 0, size: 'L', big: true },
      { at: 1330, side: 0, size: 'XL', big: true },
    ],
    gates: [[72, 0], [120, -6], [168, 5], [350, 8], [392, -7], [506, -7], [552, 8], [734, -8], [780, 7], [900, 9], [948, -8], [1134, 9], [1180, -9], [1226, 8], [1272, -6], [1478, 8], [1524, -8], [1570, 7], [1612, -3]],
    lift: 64,
    huts: [{ at: 12, side: -26, turn: 60 }, { at: 1684, side: 36, turn: -60 }],
    rocks: 0.3,
  },
  {
    id: 'wolf-gully',
    name: 'Wolf Gully',
    grade: 'red',
    about: 'Walls of snow on both sides.',
    opens: 13,
    mood: 'morning',
    facing: 16,
    seed: 103,
    long: 1700,
    way: [[0, 0], [100, 0], [240, 28], [390, -6], [540, -36], [700, 0], [850, 34], [1010, 4], [1170, -30], [1330, 2], [1500, 26], [1700, 12]],
    fall: [[-40, 1], [-8, 3], [14, 20], [130, 17], [360, 16], [620, 17.5], [880, 16], [1140, 17.5], [1400, 16], [1630, 15], [1712, 7], [1776, 1.5], [1840, -1]],
    wide: [[0, 10], [70, 13], [220, 11], [390, 14], [560, 11], [740, 14], [900, 11], [1080, 15], [1240, 11.5], [1470, 15], [1620, 13], [1700, 11], [1752, 18]],
    left: [[0, 0.4], [110, 0.9], [300, 1], [1560, 1], [1660, 0.6], [1700, 0.3]],
    right: [[0, 0.4], [110, 0.9], [300, 1], [1560, 1], [1660, 0.6], [1700, 0.3]],
    leftWoods: [[0, 0.3], [160, 0.2], [460, 0.45], [760, 0.15], [1060, 0.5], [1380, 0.2], [1700, 0.5]],
    rightWoods: [[0, 0.3], [180, 0.4], [480, 0.12], [780, 0.5], [1080, 0.15], [1400, 0.45], [1700, 0.5]],
    jumps: [
      { at: 178, side: -3, size: 'S' },
      { at: 350, side: 0, size: 'L', big: true },
      { at: 700, side: 0, size: 'L', big: true },
      { at: 1040, side: 0, size: 'XL', big: true },
      { at: 1262, side: -3, size: 'S' },
      { at: 1430, side: 0, size: 'XL', big: true },
    ],
    gates: [[64, 0], [106, 4], [146, -4], [250, 4], [290, -5], [472, -5], [514, 4], [556, -5], [598, 4], [640, -4], [822, 4], [864, -5], [906, 5], [948, -4], [1188, -4], [1230, 5], [1336, -5], [1376, 4], [1578, 5], [1622, -5], [1664, 4]],
    huts: [{ at: 1744, side: -34, turn: 58 }],
    rocks: 0.7,
  },
  {
    id: 'hairpins',
    name: 'Hairpins',
    grade: 'black',
    about: 'Left, right, left. Never straight.',
    opens: 18,
    hard: 1,
    mood: 'golden',
    facing: -8,
    seed: 127,
    long: 1760,
    way: [[0, 0], [100, 0], [250, 34], [430, -30], [610, 34], [790, -34], [970, 32], [1150, -32], [1330, 32], [1510, -28], [1660, 8], [1760, 4]],
    fall: [[-40, 1], [-8, 3], [14, 22], [130, 19.5], [380, 18.5], [640, 20], [900, 18.5], [1160, 20], [1420, 18.5], [1690, 16], [1772, 7], [1838, 1.5], [1900, -1]],
    wide: [[0, 10], [70, 12], [250, 11], [430, 13], [610, 11], [790, 13], [970, 11], [1150, 13], [1330, 11], [1510, 13], [1690, 12], [1760, 11], [1812, 18]],
    left: [[0, 0.2], [120, 0.6], [340, -0.8], [520, 0.5], [700, -0.8], [880, 0.6], [1060, -0.8], [1240, 0.5], [1420, -0.8], [1600, 0.4], [1760, 0.2]],
    right: [[0, 0.2], [120, -0.6], [340, 0.6], [520, -0.8], [700, 0.5], [880, -0.8], [1060, 0.6], [1240, -0.8], [1420, 0.5], [1600, -0.5], [1760, 0.2]],
    leftWoods: [[0, 0.3], [340, 0.1], [520, 0.7], [700, 0.1], [880, 0.7], [1060, 0.1], [1240, 0.7], [1420, 0.1], [1760, 0.5]],
    rightWoods: [[0, 0.1], [340, 0.7], [520, 0.1], [700, 0.7], [880, 0.1], [1060, 0.7], [1240, 0.1], [1420, 0.7], [1760, 0.5]],
    jumps: [
      { at: 330, side: 0, size: 'L', big: true },
      { at: 524, side: 0, size: 'M' },
      { at: 704, side: 0, size: 'L', big: true },
      { at: 1050, side: 0, size: 'XL', big: true },
      { at: 1420, side: 0, size: 'XL', big: true },
    ],
    gates: [[66, 0], [108, 5], [150, -4], [192, 5], [234, -5], [278, 4], [450, -5], [492, 5], [622, 5], [660, -4], [826, -5], [868, 5], [910, -5], [952, 5], [994, -4], [1196, -5], [1238, 5], [1280, -5], [1322, 5], [1364, -4], [1566, -5], [1610, 5], [1654, -4], [1700, 5]],
    huts: [{ at: 12, side: 25, turn: -60 }, { at: 1804, side: 35, turn: -58 }],
    rocks: 0.5,
  },
  {
    id: 'airline',
    name: 'Airline',
    grade: 'black',
    about: 'Four giants in a row.',
    opens: 21,
    hard: 2,
    mood: 'golden',
    facing: 34,
    sunSide: -108,
    seed: 149,
    long: 1900,
    way: [[0, 0], [180, 0], [440, 22], [740, -12], [1060, -30], [1380, 6], [1680, 24], [1900, 8]],
    fall: [[-40, 1], [-8, 3], [14, 22], [150, 19.5], [440, 18.5], [740, 20], [1040, 18.5], [1340, 20], [1640, 18.5], [1820, 15], [1912, 6], [1974, 1.5], [2040, -1]],
    wide: [[0, 13], [90, 16], [420, 17], [740, 14.5], [1060, 17], [1380, 14.5], [1700, 16], [1810, 15], [1900, 11.5], [1952, 19]],
    left: [[0, 0.2], [180, -0.8], [620, -1], [900, 0.3], [1180, 0.6], [1440, -0.8], [1720, -0.6], [1900, 0.1]],
    right: [[0, 0.2], [200, 0.5], [560, 0.3], [820, -0.9], [1220, -1], [1500, 0.4], [1740, 0.6], [1900, 0.2]],
    leftWoods: [[0, 0], [1600, 0], [1800, 0.15], [1900, 0.25]],
    rightWoods: [[0, 0], [1600, 0], [1800, 0.2], [1900, 0.3]],
    jumps: [
      { at: 260, side: 0, size: 'XL', big: true },
      { at: 454, side: 9, size: 'M' },
      { at: 646, side: 0, size: 'XL', big: true },
      { at: 858, side: 9, size: 'M' },
      { at: 1050, side: 0, size: 'XL', big: true },
      { at: 1272, side: -9, size: 'M' },
      { at: 1470, side: 0, size: 'XL', big: true },
      { at: 1692, side: 8, size: 'M' },
    ],
    gates: [[80, 0], [132, 8], [184, -7], [410, -9], [546, 9], [592, -8], [792, 9], [834, -9], [950, -8], [996, 7], [1196, 9], [1242, -9], [1366, 9], [1412, -8], [1616, -9], [1662, 9], [1788, -8], [1834, 6], [1872, -2]],
    lift: -66,
    huts: [{ at: 12, side: 28, turn: -62, size: 1.1 }, { at: 1944, side: 40, turn: -58, size: 1.1 }],
    rocks: 0.6,
  },
  {
    id: 'home-run',
    name: 'Home Run',
    grade: 'black',
    about: 'All you know, all the way to the valley.',
    opens: 24,
    hard: 3,
    mood: 'alpenglow',
    facing: 22,
    seed: 167,
    long: 2080,
    way: [[0, 0], [140, 0], [350, -28], [570, 8], [800, 38], [1040, 0], [1270, -36], [1510, -2], [1750, 32], [1940, 4], [2080, -4]],
    fall: [[-40, 1], [-8, 3], [14, 22], [150, 19.5], [440, 18.5], [740, 20.5], [1040, 19], [1340, 20.5], [1640, 19], [1900, 19.5], [2010, 15], [2094, 6], [2156, 1.5], [2220, -1]],
    wide: [[0, 12], [80, 14], [360, 14.5], [620, 12.5], [860, 14.5], [1120, 12.5], [1380, 14.5], [1640, 12.5], [1860, 14], [2000, 13], [2080, 11], [2132, 18]],
    left: [[0, 0.3], [220, 0.6], [500, -0.8], [800, -1], [1080, 0.6], [1340, 0.9], [1620, -0.7], [1860, 0.5], [2080, 0.3]],
    right: [[0, 0.3], [200, -0.7], [480, 0.5], [780, 0.8], [1060, -0.9], [1360, -0.8], [1640, 0.7], [1880, 0.8], [2080, 0.3]],
    leftWoods: [[0, 0.1], [300, 0.4], [540, 0.05], [820, 0], [1100, 0.5], [1360, 0.8], [1640, 0.15], [1880, 0.8], [2080, 0.6]],
    rightWoods: [[0, 0.05], [260, 0], [520, 0.4], [800, 0.6], [1080, 0.1], [1360, 0.1], [1660, 0.7], [1900, 0.9], [2080, 0.6]],
    jumps: [
      { at: 236, side: 0, size: 'L', big: true },
      { at: 424, side: -7, size: 'M' },
      { at: 640, side: 0, size: 'XL', big: true },
      { at: 900, side: -6, size: 'M' },
      { at: 1130, side: 0, size: 'XL', big: true },
      { at: 1390, side: 7, size: 'M' },
      { at: 1640, side: 0, size: 'XL', big: true },
      { at: 1850, side: 6, size: 'M' },
    ],
    gates: [[74, 0], [120, -7], [168, 6], [360, -8], [400, 7], [520, 8], [566, -7], [786, 8], [832, -7], [876, 7], [1000, 7], [1046, -6], [1278, -8], [1322, 7], [1366, -7], [1490, -8], [1536, 7], [1580, -6], [1788, 8], [1826, -7], [1950, -7], [1996, 7], [2040, -4]],
    lift: 66,
    huts: [{ at: 12, side: 25, turn: -60 }, { at: 1080, side: 40, turn: -72, size: 0.9 }, { at: 2124, side: -36, turn: 60, size: 1.2 }],
    rocks: 0.4,
  },
];

/** Where the sun is on a run, in degrees to the right of straight down it. */
export const sunSideOf = (plan: RunPlan, mood: { sunSide: number }): number => plan.sunSide ?? mood.sunSide - plan.facing;

export function runOf(id: string): RunPlan {
  return RUNS.find((run) => run.id === id) ?? RUNS[0]!;
}

/** A net along the piste, on its left (-1) or its right (1), `off` metres outside of its edge. */
export interface Net {
  hand: -1 | 1;
  from: number;
  to: number;
  off: number;
  /** With the boards of those who paid for it. */
  boards: boolean;
}

/** The net behind the finish, where every ride ends, is this far down from the line. */
export const RUN_OUT = 55;

/** Nets stand at the start and at the finish, and where the land beside the piste falls away. */
function netsOf(plan: RunPlan): Net[] {
  const nets: Net[] = [];
  for (const hand of [-1, 1] as const) {
    nets.push({ hand, from: -9, to: 40, off: 2, boards: true }, { hand, from: plan.long - 46, to: plan.long + RUN_OUT, off: 1.4, boards: true });
    const land = through(hand < 0 ? plan.left : plan.right);
    let from = -1;
    for (let at = 60; at <= plan.long - 60; at += 4) {
      const open = land(at) < -0.42 && at < plan.long - 64;
      if (open && from < 0) from = at;
      if (!open && from >= 0) {
        if (at - from > 34) nets.push({ hand, from, to: at, off: 3.4, boards: false });
        from = -1;
      }
    }
  }
  return nets;
}

/** A run with its curves, ready to be asked. */
export interface Course {
  plan: RunPlan;
  nets: readonly Net[];
  /** The middle of the piste, and its direction: metres to the right for each metre down. */
  way(at: number): number;
  lean(at: number): number;
  /** Half of the width. */
  wide(at: number): number;
  /** Degrees downhill, jumps and all. */
  fall(at: number): number;
}

/** What a jump does to the slope round it, in degrees: level for the flight, steep for the landing. */
function aroundJump({ at, size }: Jump, big: boolean): Points {
  const { gap, landing, steep } = KICKERS[size];
  const level = big ? -6.5 : -4;
  return [[at - 48, 0], [at - 16, level * 0.55], [at, level], [at + gap - 5, level], [at + gap + 9, steep], [at + gap + landing, steep * 0.85], [at + gap + landing + 34, 0]];
}

export function courseOf(plan: RunPlan): Course {
  const way = through(plan.way);
  const base = through(plan.fall);
  const around = plan.jumps.map((jump) => through(aroundJump(jump, jump.big === true)));
  return {
    plan,
    nets: netsOf(plan),
    way,
    lean: (at) => (way(at + 2) - way(at - 2)) / 4,
    wide: through(plan.wide),
    fall: (at) => clamp(around.reduce((sum, part) => sum + part(at), base(at)), -8, 34),
  };
}

/** A run seen from the side, with the jumps that count: `x` along it and `y` down it, both from 0 to 1. */
export function descentOf(plan: RunPlan, count = 40): { points: { x: number; y: number }[]; jumps: { x: number; y: number }[] } {
  const { fall } = courseOf(plan);
  const metre = 4;
  const low = [0];
  for (let at = 0; at < plan.long; at += metre) low.push(low.at(-1)! + Math.tan((fall(at) * Math.PI) / 180) * metre);
  const place = (at: number): { x: number; y: number } => {
    const i = Math.round(at / metre);
    return { x: i / (low.length - 1), y: low[i]! / low.at(-1)! };
  };
  return { points: Array.from({ length: count }, (_, i) => place((plan.long * i) / (count - 1))), jumps: plan.jumps.filter(({ big }) => big).map(({ at }) => place(at)) };
}

/** The part of the world that a run fills: `HALF` metres to each side, from `BEFORE` metres above the start to `AFTER` metres below the finish. */
export const HALF = 96;
export const BEFORE = 48;
export const AFTER = 132;
/** Metres between two points of the grid of heights. */
export const GRID = 2;
