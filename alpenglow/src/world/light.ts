/**
 * The light over the mountain at the times of the day. The game and the tool that paints the mountains
 * round it take their colors from here, so that the snow under the board and the summits far away belong together.
 *
 * Directions: x to the right, y down the valley (the way the runs go), z up.
 */
export type Rgb = readonly [number, number, number];

/** The film curve: from light to the color on the screen, 0 to 1. */
export function develop(light: number): number {
  const x = light * 0.4;
  const film = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  return Math.min(1, Math.max(0, film)) ** (1 / 2.2);
}

/** The light that looks like this color on the screen: the film curve backwards. */
export function fromScreen(color: string): Rgb {
  const back = (value: number): number => {
    const y = Math.min(0.985, (value / 255) ** 2.2);
    const a = 2.51 - 2.43 * y;
    const b = 0.03 - 0.59 * y;
    return (-b + Math.sqrt(b * b + 4 * a * 0.14 * y)) / (2 * a) / 0.4;
  };
  const n = parseInt(color.slice(1), 16);
  return [back(n >> 16), back((n >> 8) & 255), back(n & 255)];
}

export interface Mood {
  id: string;
  /** Where the sun is: degrees to the right of straight ahead, and degrees up. */
  sunSide: number;
  sunHigh: number;
  sunlight: Rgb;
  skylight: Rgb;
  /** Light that comes back from sunny snow. */
  bounce: Rgb;
  /** The clear sky at the horizon and high above, and the shine round the sun. */
  skyLow: Rgb;
  skyHigh: Rgb;
  glow: Rgb;
  /** The color of much air, and the metres after which one sees mostly air. */
  air: Rgb;
  clear: number;
  /** Clouds: how much of the sky, and their colors in the light and in the shade. */
  clouds: number;
  cloudLit: Rgb;
  cloudShade: Rgb;
  /** The top of the mist in the valley, in metres above the rider, and how thick it is, 0 to 1. */
  mistTop: number;
  mist: number;
}

const scaled = (color: Rgb, by: number): Rgb => [color[0] * by, color[1] * by, color[2] * by];

export const MOODS: readonly Mood[] = [
  {
    id: 'morning',
    sunSide: 98,
    sunHigh: 27,
    sunlight: [5.9, 4.75, 3.7],
    skylight: [0.43, 0.69, 1.5],
    bounce: [0.95, 0.86, 0.84],
    skyLow: fromScreen('#98c3e0'),
    skyHigh: fromScreen('#2a76b8'),
    glow: scaled(fromScreen('#fff0d2'), 0.8),
    air: fromScreen('#7fa8c8'),
    clear: 15500,
    clouds: 0.5,
    cloudLit: fromScreen('#f4f1ee'),
    cloudShade: fromScreen('#9fbbd8'),
    mistTop: -330,
    mist: 0.6,
  },
  {
    // The sun has gone round to the other side, and everything gets warm.
    id: 'golden',
    sunSide: -104,
    sunHigh: 17,
    sunlight: [7.6, 4.25, 2.05],
    skylight: [0.38, 0.62, 1.12],
    bounce: [1.05, 0.78, 0.6],
    skyLow: fromScreen('#cdd6d6'),
    skyHigh: fromScreen('#2f74b8'),
    glow: scaled(fromScreen('#ffe2b0'), 0.9),
    air: fromScreen('#9fb2c2'),
    clear: 15000,
    clouds: 0.62,
    cloudLit: fromScreen('#fff0da'),
    cloudShade: fromScreen('#9caecb'),
    mistTop: -300,
    mist: 0.8,
  },
  {
    // The last light: the valley is blue already, the summits burn.
    id: 'alpenglow',
    sunSide: 120,
    sunHigh: 9,
    sunlight: [9.2, 3.3, 1.75],
    skylight: [0.37, 0.46, 0.92],
    bounce: [0.72, 0.42, 0.44],
    skyLow: fromScreen('#f3bdab'),
    skyHigh: fromScreen('#4464b2'),
    glow: scaled(fromScreen('#ffc49a'), 0.9),
    air: fromScreen('#8f93b8'),
    clear: 16500,
    clouds: 0.56,
    cloudLit: fromScreen('#ffc3a2'),
    cloudShade: fromScreen('#8a90bd'),
    mistTop: -230,
    mist: 1,
  },
];

export function sunOf(mood: Mood): Rgb {
  const side = (mood.sunSide * Math.PI) / 180;
  const high = (mood.sunHigh * Math.PI) / 180;
  return [Math.cos(high) * Math.sin(side), Math.cos(high) * Math.cos(side), Math.sin(high)];
}

/** The part of the mountain picture that has its own file: a half turn from the left to the right, and this many degrees up and down. */
export const PICTURE = { low: -15, high: 30, wide: 4096, tall: 1024 } as const;
