import type { Controls } from './controller';
import type { Quaternion, Vector3 } from 'three';
import type { Spot, Park } from './baner';
import type { PoseSolver, Skeleton } from './pose';

export interface XYZ {
  x: number;
  y: number;
  z: number;
}

/** Everything that is told about a trick. */
export interface Trick {
  text: string;
  pts: number;
  quality: number;
  air?: number;
  /** A rail: its name, how many metres, and how much of it. */
  rail?: unknown;
  len: number;
  done: number;
  /** A butter: more than 0 on the nose, less on the tail, and how long. */
  butter?: number;
  t: number;
}

export interface SimEvent {
  type: string;
  t: number;
  why?: string;
  ski?: number;
  trick?: Trick;
}

export interface Ski {
  load: number;
  slip: number;
  powder?: number;
  edge: number;
  high: number;
  mid: number;
}

/** One way to hold a ski, see `config.js`. */
export interface Grab {
  navn: string;
  ski: 'same' | 'cross';
  along: number;
  side: number;
}

export class Sim {
  constructor(options?: { map?: Park; rider?: unknown; tweaks?: Record<string, number> });
  time: number;
  acc: number;
  left: number;
  tickN: number;
  tw: Record<string, number>;
  input: Controls;
  spawn: Spot;
  terrain: {
    half: number;
    height(x: number, z: number): number;
    visible(x: number, z: number): number;
    base(x: number, s: number): number;
    sample(x: number, z: number, out: Record<string, unknown>): { h: number; nx: number; ny: number; nz: number };
  };
  rider: {
    n: number;
    com: XYZ;
    vcom: XYZ;
    skis: Ski[];
    grab: [unknown, unknown];
    railN: number;
    /** Turns (9 numbers a part) and speeds (3 numbers a part). */
    R: ArrayLike<number>;
    vel: Float64Array;
    /** The places and speeds themselves, three numbers a part: place, speed, turning. */
    pos: Float64Array;
    ang: Float64Array;
    grabCache: Record<string, unknown>;
    sk: Skeleton;
    cfg: { grabs: { ski: Record<string, Grab> } };
    halfWidth(z: number): number;
    /** Puts all of the body into a pose, at a place and with a speed. */
    place(pose: PoseSolver, at: Vector3, turn: Quaternion, speed: Vector3): void;
    read(): void;
    momentum(): void;
  };
  ctrl: {
    speed: number;
    grounded: boolean;
    airT: number;
    throwT: number;
    crashed: boolean;
    crashT: number;
    onRail: boolean;
    rail?: { rail?: { tube?: boolean } } | null;
    twist: number;
    fold: number;
    load: number;
    lip: { t: number } | null;
    reset(): void;
    crash(why: string): void;
  };
  tricks: { air: { t: number; spin: number; flip: number; grabs: { navn: string; t: number }[] } | null };
  respawn(spot?: Spot): void;
  advance(dt: number, input?: Controls): number;
  snapshot(out?: Float32Array): Float32Array;
  drain(): SimEvent[];
}
export function defaultRider(gear?: 'ski'): unknown;
