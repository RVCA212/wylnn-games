/**
 * How each kind of ground treats a golf ball, and what the weather does to it.
 */
import type { Surface } from '../course/types';

/** The day's conditions. They are the same for every shot on a hole. */
export interface Conditions {
  /** The wind up where a full shot flies, in metres a second: toward the east and toward the south. */
  windX: number;
  windZ: number;
  /** From 0, dry, to 1, raining hard. */
  wet: number;
  /** How fast the greens are: how many feet a ball rolls from a standard start. */
  stimp: number;
  /** How hard the ground is. 1 is a normal day, above 1 the ball bounces and runs more. */
  firm: number;
}

export const CALM: Conditions = { windX: 0, windZ: 0, wet: 0, stimp: 10.5, firm: 1 };

export interface Ground {
  /** How much of its bounce the ball keeps, against a green. */
  bounce: number;
  /** How much the ball digs in when it lands, against a green. */
  give: number;
  /** How well the ground grips a ball that slides or spins on it. */
  grip: number;
  /** How quickly a rolling ball slows down, as a part of gravity. */
  drag: number;
}

const GROUNDS: Record<Surface, Ground> = {
  green: { bounce: 1, give: 1, grip: 0.4, drag: 0.056 },
  fringe: { bounce: 1, give: 0.95, grip: 0.4, drag: 0.09 },
  fairway: { bounce: 1.12, give: 0.85, grip: 0.4, drag: 0.14 },
  tee: { bounce: 1.1, give: 0.85, grip: 0.4, drag: 0.14 },
  semi: { bounce: 0.95, give: 1.1, grip: 0.45, drag: 0.26 },
  rough: { bounce: 0.75, give: 1.35, grip: 0.5, drag: 0.45 },
  fescue: { bounce: 0.5, give: 1.6, grip: 0.6, drag: 0.95 },
  sand: { bounce: 0.25, give: 2.2, grip: 0.7, drag: 1.3 },
  water: { bounce: 0, give: 1, grip: 1, drag: 3 },
  out: { bounce: 0.75, give: 1.35, grip: 0.5, drag: 0.45 },
};

const ground: Ground = { bounce: 1, give: 1, grip: 0.4, drag: 0.056 };

/** What a surface does to the ball today. The answer is one shared object. */
export function groundOf(surface: Surface, conditions: Conditions): Ground {
  const base = GROUNDS[surface];
  const soft = 1 / conditions.firm;
  ground.bounce = base.bounce * conditions.firm * (1 - 0.2 * conditions.wet);
  ground.give = base.give * soft * (1 + 0.3 * conditions.wet);
  ground.grip = base.grip;
  // A stimpmeter lets the ball go at 1.83 metres a second. From how far it rolls follows how fast the green slows it.
  ground.drag = surface === 'green' ? 0.5594 / conditions.stimp : base.drag * (1 + 0.4 * conditions.wet) * (surface === 'fringe' ? 10.5 / conditions.stimp : soft);
  return ground;
}
