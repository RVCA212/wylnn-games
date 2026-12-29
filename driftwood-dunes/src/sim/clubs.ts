/**
 * The fourteen clubs in the bag, the kinds of shot, and what a swing gives the ball.
 *
 * A full swing with each club sends the ball off the way a tour player does on average: the speeds, launch
 * angles and spin rates are the ones launch monitors publish. Everything else starts from there: less power is
 * less speed, a mistimed strike turns the club face, and a bad lie takes speed and spin away.
 */
import type { Surface } from '../course/types';
import { GRAVITY, type Launch } from './ball';
import type { Conditions } from './turf';

const MPH = 0.44704;
const RPM = Math.PI / 30;
const DEG = Math.PI / 180;

export type ClubId = 'D' | '3W' | '5W' | '4i' | '5i' | '6i' | '7i' | '8i' | '9i' | 'PW' | 'GW' | 'SW' | 'LW' | 'P';
export type ShotType = 'full' | 'punch' | 'chip' | 'flop' | 'splash' | 'putt';

export interface Club {
  id: ClubId;
  name: string;
  /** Ball speed of a full swing. */
  speed: number;
  /** The angle the ball leaves at. */
  loft: number;
  /** Backspin of a full swing. */
  spin: number;
  /** The loft the club face really puts on the ball. The less of it, the more a crooked face bends the flight. */
  spinLoft: number;
  /** How far the face can be off after a badly timed swing, in degrees. */
  wild: number;
  /** How much room for error the swing has, against a 7 iron. */
  ease: number;
  /** 0 for wedges up to 3 for woods: long clubs are hard to hit out of grass and sand. */
  long: number;
}

const club = (id: ClubId, name: string, mph: number, loft: number, rpm: number, spinLoft: number, wild: number, ease: number, long: number): Club => ({
  id,
  name,
  speed: mph * MPH,
  loft: loft * DEG,
  spin: rpm * RPM,
  spinLoft: spinLoft * DEG,
  wild,
  ease,
  long,
});

export const CLUBS: ReadonlyArray<Club> = [
  club('D', 'Driver', 167, 10.9, 2686, 14, 5.2, 0.8, 3),
  club('3W', '3 wood', 158, 9.2, 3655, 17, 5, 0.84, 3),
  club('5W', '5 wood', 152, 9.4, 4350, 19, 4.8, 0.88, 3),
  club('4i', '4 iron', 137, 11, 4836, 21, 4.6, 0.9, 2),
  club('5i', '5 iron', 132, 12.1, 5361, 23, 4.5, 0.94, 2),
  club('6i', '6 iron', 127, 14.1, 6231, 26, 4.4, 0.97, 1),
  club('7i', '7 iron', 120, 16.3, 7097, 29, 4.2, 1, 1),
  club('8i', '8 iron', 115, 18.1, 7998, 33, 4, 1.03, 1),
  club('9i', '9 iron', 109, 20.4, 8647, 37, 3.8, 1.06, 0),
  club('PW', 'Pitching wedge', 102, 24.2, 9304, 42, 3.6, 1.1, 0),
  club('GW', 'Gap wedge', 93, 27, 9900, 46, 3.4, 1.12, 0),
  club('SW', 'Sand wedge', 85, 30, 10300, 50, 3.2, 1.14, 0),
  club('LW', 'Lob wedge', 77, 32.5, 10600, 54, 3, 1.16, 0),
  club('P', 'Putter', 0, 0, 0, 4, 3, 1, 0),
];

export function clubOf(id: ClubId): Club {
  return CLUBS.find((one) => one.id === id)!;
}

/** What each kind of shot makes of a full swing: its speed, its launch angle and its spin. */
const TYPES: Record<ShotType, { speed: number; loft: number; spin: number; ease: number; name: string }> = {
  full: { speed: 1, loft: 1, spin: 1, ease: 1, name: 'Full' },
  punch: { speed: 0.93, loft: 0.62, spin: 0.7, ease: 1.05, name: 'Punch' },
  chip: { speed: 0.36, loft: 0.72, spin: 0.45, ease: 1.5, name: 'Chip' },
  flop: { speed: 0.56, loft: 1.7, spin: 0.8, ease: 0.9, name: 'Flop' },
  splash: { speed: 0.42, loft: 1.4, spin: 0.55, ease: 1.1, name: 'Splash' },
  putt: { speed: 1, loft: 0, spin: 0, ease: 1, name: 'Putt' },
};

export const TYPE_NAMES: Record<ShotType, string> = { full: 'Full', punch: 'Punch', chip: 'Chip', flop: 'Flop', splash: 'Splash', putt: 'Putt' };

/** The kinds of shot a club can play from a lie. The first is the usual one. */
export function typesFor(id: ClubId, surface: Surface): ShotType[] {
  if (id === 'P') return ['putt'];
  const types: ShotType[] = ['full', 'punch'];
  const index = CLUBS.findIndex((one) => one.id === id);
  if (index >= 6) types.push('chip');
  if (id === 'SW' || id === 'LW') types.push('flop');
  if (surface === 'sand' && (id === 'GW' || id === 'SW' || id === 'LW')) types.push('splash');
  return types;
}

/** How demanding the game is. */
export interface Level {
  id: 'casual' | 'pro' | 'tour';
  name: string;
  /** Seconds the backswing takes to reach full power. */
  back: number;
  /** Seconds from the top of the swing to the ball. Always the same: this is the tempo to learn. */
  down: number;
  /** A strike this many seconds early or late is as bad as a swing gets without missing the ball. */
  window: number;
  /** The part of the window, on both sides of perfect, that still counts as perfect. */
  perfect: number;
  /** Power this close to the mark counts as on the mark. */
  snap: number;
  /** Whether the landing mark allows for the wind. */
  windInPreview: boolean;
  /** How much of a putt's path is drawn, from 0 to 1. */
  puttPreview: number;
  /** A putt that stops this close to the hole is given. */
  gimme: number;
  wind: number;
}

export const LEVELS: ReadonlyArray<Level> = [
  { id: 'casual', name: 'Casual', back: 1.25, down: 0.6, window: 0.13, perfect: 0.22, snap: 0.025, windInPreview: true, puttPreview: 1, gimme: 0.9, wind: 0.7 },
  { id: 'pro', name: 'Pro', back: 1, down: 0.45, window: 0.09, perfect: 0.2, snap: 0.012, windInPreview: false, puttPreview: 0.35, gimme: 0.45, wind: 1 },
  { id: 'tour', name: 'Tour', back: 0.85, down: 0.36, window: 0.065, perfect: 0.18, snap: 0, windInPreview: false, puttPreview: 0, gimme: 0.25, wind: 1.15 },
];

export function levelOf(id: Level['id']): Level {
  return LEVELS.find((one) => one.id === id)!;
}

/** Where the ball lies and how the ground tilts under the golfer. */
export interface Lie {
  surface: Surface;
  /** How much the ground rises in the direction of the shot. */
  rise: number;
  /** How much it rises toward the right of the shot. Above 0 the ball is above a right-hander's feet. */
  tilt: number;
}

/** What the golfer means to do. */
export interface Plan {
  club: ClubId;
  type: ShotType;
  /** Direction on the map: 0 is north, a quarter turn clockwise is east. */
  heading: number;
  /** The power to swing with, from 0 to 1. */
  power: number;
  /** A shaped shot: -1 is a full draw to the left, 1 a full fade to the right. */
  curve: number;
  /** For a putt: how far full power rolls the ball on a flat green. */
  reach: number;
}

/** What the golfer did. */
export interface Strike {
  /** Where the backswing stopped, up to 1.1. */
  power: number;
  /** Seconds between the perfect moment and the strike: below 0 is early. */
  timing: number;
}

export type Contact = 'perfect' | 'good' | 'fair' | 'poor' | 'fat' | 'thin';

export interface Struck extends Launch {
  contact: Contact;
  /** How far the club face was off, in degrees: below 0 closed, to the left. */
  face: number;
}

/** How much of its speed a club keeps for a swing with part of the power. Half the power is about half the carry. */
export function speedShare(power: number): number {
  return Math.pow(Math.max(power, 0), 1 / 1.75);
}

/** The speed that rolls a ball `distance` metres on a flat green. */
export function puttSpeed(distance: number, conditions: Conditions): number {
  return Math.sqrt(2 * (0.5594 / conditions.stimp) * GRAVITY * Math.max(distance, 0));
}

const LIES: Record<Surface, { speed: number; long: number; spin: number; loft: number; ease: number; luck: number }> = {
  tee: { speed: 1, long: 0, spin: 1, loft: 0, ease: 1, luck: 0 },
  fairway: { speed: 1, long: 0, spin: 1, loft: 0, ease: 1, luck: 0 },
  fringe: { speed: 1, long: 0, spin: 1, loft: 0, ease: 1, luck: 0 },
  green: { speed: 1, long: 0, spin: 1, loft: 0, ease: 1, luck: 0 },
  semi: { speed: 0.98, long: 0.005, spin: 0.85, loft: 0, ease: 0.92, luck: 0.01 },
  rough: { speed: 0.92, long: 0.025, spin: 0.6, loft: 1, ease: 0.8, luck: 0.04 },
  fescue: { speed: 0.68, long: 0.07, spin: 0.45, loft: 2, ease: 0.65, luck: 0.1 },
  sand: { speed: 0.9, long: 0.035, spin: 0.85, loft: 0, ease: 0.7, luck: 0.03 },
  water: { speed: 0.5, long: 0, spin: 0.5, loft: 0, ease: 0.5, luck: 0 },
  out: { speed: 0.92, long: 0.025, spin: 0.6, loft: 1, ease: 0.8, luck: 0.04 },
};

/** How much room for error a swing has: the seconds early or late at which it is as bad as it gets. */
export function windowFor(plan: Plan, lie: Lie, level: Level, power: number): number {
  const one = clubOf(plan.club);
  const lieEase = plan.type === 'putt' || (plan.type === 'splash' && lie.surface === 'sand') ? 1 : LIES[lie.surface].ease;
  // Swinging harder than full leaves less room.
  const over = power > 1 ? 1 - 4 * (power - 1) : 1;
  return level.window * one.ease * TYPES[plan.type].ease * lieEase * Math.max(over, 0.5);
}

/** The part of the window around the perfect moment in which a strike has no flaw at all. */
const FLAWLESS = 0.05;

function luck(seed: number): number {
  let t = (seed + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * What the ball gets from a swing. Without a strike it is the swing as planned and timed perfectly.
 * `seed` decides how the grass grabs the club in a bad lie: the same seed, the same grab.
 */
export function launchFor(plan: Plan, strike: Strike | null, lie: Lie, level: Level, conditions: Conditions, seed: number): Struck {
  const one = clubOf(plan.club);
  const type = TYPES[plan.type];
  const power = strike ? strike.power : plan.power;
  const timing = strike ? strike.timing : 0;
  const u = timing / windowFor(plan, lie, level, power);
  const off = Math.abs(u);
  // Only a strike on the very moment is flawless. From there the face turns a little more with every millisecond,
  // so that the best timing gets the best shot, also among swings that all count as perfect.
  const miss = Math.min(Math.max(off - FLAWLESS, 0) / (1 - FLAWLESS), 1);
  let contact: Contact = off <= level.perfect ? 'perfect' : off < 0.45 ? 'good' : off < 0.75 ? 'fair' : 'poor';
  // Early closes the face and sends the ball left. Late leaves it open.
  let face = Math.sign(u) * Math.pow(miss, 1.3) * one.wild;

  if (plan.type === 'putt') {
    return { speed: puttSpeed(Math.min(power, 1.1) * plan.reach, conditions), loft: 0, heading: plan.heading + face * 0.75 * DEG, spin: 0, lean: 0, contact, face };
  }

  const ground = plan.type === 'splash' && lie.surface === 'sand' ? LIES.fairway : LIES[lie.surface];
  let speed = one.speed * type.speed * speedShare(Math.min(power, 1)) * (power > 1 ? 1 + 0.4 * (Math.min(power, 1.1) - 1) : 1);
  let loft = one.loft * type.loft + ground.loft * DEG;
  let spin = one.spin * type.spin * Math.pow(speedShare(Math.min(power, 1)), 0.8);
  // Grass and sand between club and ball: less speed, less spin, and never quite the same twice.
  speed *= ground.speed - ground.long * one.long * 2 + (luck(seed) - 0.5) * 2 * ground.luck;
  spin *= ground.spin;
  // A driver wants a tee.
  if (plan.club === 'D' && lie.surface !== 'tee') {
    speed *= 0.95;
    loft -= 3 * DEG;
  }
  speed *= 1 - 0.1 * miss * miss;

  if (off > 1) {
    // Past the window the club does not find the middle of the ball at all.
    const worse = Math.min(off - 1, 1);
    if (u < 0) {
      contact = 'fat';
      speed *= 0.6 - 0.25 * worse;
      loft += 3 * DEG;
      spin *= 0.6;
      face = -one.wild * 0.6;
    } else {
      contact = 'thin';
      speed *= 0.72 - 0.2 * worse;
      loft *= 0.35;
      spin *= 0.4;
      face = one.wild * 0.8;
    }
  }

  // Uphill the ball starts higher, downhill lower.
  loft = Math.max(2 * DEG, loft + Math.max(-6 * DEG, Math.min(6 * DEG, Math.atan(lie.rise) * 0.6)));
  // The spin leans by how far the face is off for the loft, by the shape the golfer asked for,
  // and by the ground: with the ball above the feet a shot draws.
  const bend = Math.min(1, 14 * DEG / one.spinLoft);
  const lean = ((face * 0.75) / Math.sin(one.spinLoft)) * DEG + plan.curve * 13 * DEG * (0.45 + 0.55 * bend) - Math.max(-0.2, Math.min(0.2, lie.tilt)) * 55 * DEG * bend;
  const heading = plan.heading + face * 0.85 * DEG - Math.max(-0.2, Math.min(0.2, lie.tilt)) * 12 * DEG;
  return { speed, loft, heading, spin, lean, contact, face };
}
