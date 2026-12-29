/**
 * How a hole is written down. All lengths are metres. On the map x goes east and z goes south.
 *
 * Most things on a hole are placed from the tee or from the green, the way a golfer talks about them:
 * "a bunker 240 out on the right", "a pot bunker short left of the green".
 */

/** What the ball can lie on. */
export type Surface = 'tee' | 'fairway' | 'fringe' | 'green' | 'semi' | 'rough' | 'fescue' | 'sand' | 'water' | 'out';

/** A place on a hole. From the tee: metres along the hole, metres to the right. From the green: metres past its middle, metres to the right. */
export interface Place {
  from: 'tee' | 'green';
  a: number;
  b: number;
}

/** A place counted from the tee: how far along the hole, and how far right of its middle line (left is below 0). */
export const T = (along: number, right: number): Place => ({ from: 'tee', a: along, b: right });
/** A place counted from the middle of the green: how far past it (short is below 0), and how far right. */
export const G = (past: number, right: number): Place => ({ from: 'green', a: past, b: right });

export interface BunkerSpec {
  at: Place;
  /** Half its length along the hole and half its width. */
  size: readonly [number, number];
  /** Turned clockwise, in degrees. */
  turn?: number;
  /** How deep the sand lies under the grass around it. */
  depth?: number;
}

/** A mound (height above 0) or a hollow (below 0). */
export interface BumpSpec {
  at: Place;
  radius: number;
  height: number;
}

/** A strip of trees beside a hole, from `from` to `to` metres along it, between `near` and `far` metres to the side. */
export interface TreeBelt {
  from: number;
  to: number;
  near: number;
  far: number;
  count: number;
}

export interface GreenSpec {
  /** Half its length along the line of play and half its width. */
  size: readonly [number, number];
  /** Turned clockwise, in degrees. */
  turn?: number;
  /** How much it falls toward the front and toward the right, in percent. */
  tilt: readonly [number, number];
  /** How far it sits above (or below) the land around it. */
  raise?: number;
  /** Humps and hollows on the green: metres past the middle, metres right, radius, height. */
  humps?: ReadonlyArray<readonly [number, number, number, number]>;
  /** Three places for the hole: metres past the middle and metres right. */
  pins: ReadonlyArray<readonly [number, number]>;
}

export interface HoleSpec {
  name: string;
  par: 3 | 4 | 5;
  tee: readonly [number, number];
  /** The corners of a dogleg, if the hole has any. */
  via?: ReadonlyArray<readonly [number, number]>;
  green: readonly [number, number];
  /** Where the fairway runs: pairs of metres from the tee (below 0: metres before the middle of the green) and half its width there. */
  fairway: ReadonlyArray<readonly [number, number]>;
  shape: GreenSpec;
  sand: ReadonlyArray<BunkerSpec>;
  bumps?: ReadonlyArray<BumpSpec>;
  trees?: ReadonlyArray<TreeBelt>;
  /** A tip from the caddie on the tee. */
  tip: string;
}

/** The rectangle of land that the height map and the pictures of the course cover. */
export interface LandFrame {
  x0: number;
  z0: number;
  width: number;
  depth: number;
}
