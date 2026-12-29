/** What a flight was called, and what it is worth. */
import type { Flight, Landing } from './rider';

export interface Trick {
  name: string;
  /** The name in two parts, for a quick look: the turns, and what came on top of them. */
  core: string;
  extras: readonly string[];
  points: number;
  /** Whole turns head over heels, and half turns round. */
  flips: number;
  halves: number;
  front: boolean;
  grab: string;
}

/** Points for whole flips, and for half turns. The numbers after the last one go on in the same steps. */
const FLIPS = [0, 500, 1200, 2200, 3400];
const HALVES = [0, 100, 300, 500, 800, 1100, 1500, 1900, 2400];
const COUNT = ['', '', 'Double ', 'Triple ', 'Quad '];

const from = (list: readonly number[], n: number): number => (n < list.length ? list[n]! : list[list.length - 1]! + (n - list.length + 1) * (list[list.length - 1]! - list[list.length - 2]!));
const round = (points: number): number => Math.round(points / 10) * 10;

/** The turns that count: a flight that ends a little short still has them, the landing says how good they were. */
export function turnsOf({ flip, spin }: Flight): { flips: number; halves: number } {
  return { flips: Math.round(Math.abs(flip) / (Math.PI * 2)), halves: Math.round(Math.abs(spin) / Math.PI) };
}

/** Null for a jump without a trick. */
export function trickOf(flight: Flight, stance: number): Trick | null {
  const { flips, halves } = turnsOf(flight);
  const front = flight.way < 0;
  const grab = flight.grab && flight.grabTime >= 0.12 ? flight.grab : '';
  if (!flips && !halves && !grab) return null;
  let name = '';
  let points = 0;
  if (flips && halves) {
    // Off the axis: all the turns are counted together.
    name = `${COUNT[Math.min(4, flips)]}${front ? 'Misty' : 'Cork'} ${flips * 360 + halves * 180}`;
    points = (from(FLIPS, flips) + from(HALVES, halves)) * 1.25;
  } else if (flips) {
    name = `${COUNT[Math.min(4, flips)]}${front ? 'Frontflip' : 'Backflip'}`;
    points = from(FLIPS, flips) * (front ? 1.1 : 1);
  } else if (halves) {
    // A regular rider who turns to the left shows the chest to the valley first.
    const frontside = Math.sign(flight.spin) * stance < 0 !== flight.backwards;
    name = `${frontside ? 'Frontside' : 'Backside'} ${halves * 180}`;
    points = from(HALVES, halves);
  }
  const core = name || grab;
  const extras: string[] = [];
  if (flight.backwards) extras.push('Switch');
  if (grab && name) extras.push(grab);
  if (grab) {
    name = name ? `${name} ${grab}` : grab;
    points += 100 + 150 * Math.min(2, flight.grabTime);
  }
  if (flight.backwards) {
    name = `Switch ${name}`;
    points *= 1.1;
  }
  return { name, core, extras, points: round(points), flips, halves, front, grab };
}

/** How much of a trick's points a landing is worth. */
export const WORTH: Record<Landing, number> = { perfect: 1, clean: 1, shaky: 0.5, crash: 0 };
