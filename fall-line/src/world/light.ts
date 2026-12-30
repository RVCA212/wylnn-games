/**
 * The light over the mountain. The game and the tool that paints the mountains
 * round it take their colors from here, so that the snow under the skis and the summits far away belong together.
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
  /** Where the sun is: degrees to the right of straight ahead, and degrees up. */
  sunSide: number;
  sunHigh: number;
  sunlight: Rgb;
  skylight: Rgb;
  /** Light that comes back from sunny snow. */
  bounce: Rgb;
  /** The clear sky at the horizon, on the side of the sun and on the other one, and high above, and the shine round the sun. */
  skyLow: Rgb;
  skyAway: Rgb;
  skyHigh: Rgb;
  glow: Rgb;
  /** The color of much air, and the metres after which one sees mostly air. */
  air: Rgb;
  clear: number;
  /** The sea of clouds in the light and in the shade. */
  cloudLit: Rgb;
  cloudShade: Rgb;
  /** The top of the mist in the valley, in metres above the racer, and how thick it is, 0 to 1. */
  mistTop: number;
  mist: number;
}

/** The last hour of light over a sea of clouds: the sun stands low at the left, the snow is peach, and all the shade is lavender. */
export const MOOD: Mood = {
  sunSide: -40,
  sunHigh: 14,
  sunlight: [4.7, 2.95, 1.55],
  skylight: [0.42, 0.5, 0.86],
  bounce: [0.6, 0.44, 0.38],
  skyLow: fromScreen('#ecd0b0'),
  skyAway: fromScreen('#b5a0b2'),
  skyHigh: [0.34, 0.39, 0.7],
  glow: [4.4, 2.6, 1.35],
  air: fromScreen('#c9aeb4'),
  clear: 4000,
  cloudLit: fromScreen('#e7cdba'),
  cloudShade: fromScreen('#b7a8c0'),
  mistTop: -190,
  mist: 1,
};

export function sunOf(mood: Mood): Rgb {
  const side = (mood.sunSide * Math.PI) / 180;
  const high = (mood.sunHigh * Math.PI) / 180;
  return [Math.cos(high) * Math.sin(side), Math.cos(high) * Math.cos(side), Math.sin(high)];
}

/** The part of the mountain picture that has its own file: a half turn from the left to the right, and this many degrees up and down. */
export const PICTURE = { low: -22, high: 30, wide: 4096, tall: 1184 } as const;
