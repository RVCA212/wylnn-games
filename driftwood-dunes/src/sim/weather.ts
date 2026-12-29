/**
 * The weather of a round, and what it means for the ball on each hole.
 */
import type { Level } from './clubs';
import type { Conditions } from './turf';

export interface Weather {
  id: 'still' | 'breeze' | 'gale' | 'rain';
  name: string;
  blurb: string;
  /** The slowest and the fastest wind of the day, in metres a second. */
  wind: readonly [number, number];
  wet: number;
  stimp: number;
  firm: number;
}

export const WEATHERS: ReadonlyArray<Weather> = [
  { id: 'still', name: 'Still morning', blurb: 'Hardly a breath of wind. Soft light, true greens.', wind: [0.4, 1.8], wet: 0, stimp: 10.5, firm: 1 },
  { id: 'breeze', name: 'Sea breeze', blurb: 'A steady breeze off the water. A club more, a club less.', wind: [3, 5.5], wet: 0, stimp: 10.5, firm: 1.05 },
  { id: 'gale', name: 'Links day', blurb: 'It blows. The ground is hard and fast, the ball runs for miles.', wind: [6.5, 10], wet: 0, stimp: 10, firm: 1.15 },
  { id: 'rain', name: 'Showers', blurb: 'Rain on the wind. The ball stops where it lands and the greens are slow.', wind: [3, 7], wet: 0.8, stimp: 8.8, firm: 0.88 },
];

export function weatherOf(id: Weather['id']): Weather {
  return WEATHERS.find((one) => one.id === id)!;
}

function luck(seed: number): number {
  let t = (seed + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export interface Wind {
  /** Metres a second, up where a full shot flies. */
  speed: number;
  /** Where it blows to, as a direction on the map: 0 is to the north. */
  heading: number;
}

/** The wind on a hole. It comes off the sea in the south-west on most days, and it shifts a little from hole to hole. */
export function windOn(weather: Weather, level: Level, seed: number, hole: number): Wind {
  const day = (40 + (luck(seed * 7 + 1) - 0.5) * 150) * (Math.PI / 180);
  const heading = day + (luck(seed * 31 + hole * 13 + 5) - 0.5) * 0.7;
  const speed = (weather.wind[0] + (weather.wind[1] - weather.wind[0]) * luck(seed * 17 + hole * 29 + 3)) * level.wind;
  return { speed, heading };
}

export function conditionsOn(weather: Weather, level: Level, seed: number, hole: number): Conditions {
  const wind = windOn(weather, level, seed, hole);
  return { windX: Math.sin(wind.heading) * wind.speed, windZ: -Math.cos(wind.heading) * wind.speed, wet: weather.wet, stimp: weather.stimp, firm: weather.firm };
}
