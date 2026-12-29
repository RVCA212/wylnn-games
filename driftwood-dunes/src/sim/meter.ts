/**
 * The swing meter: three taps make a swing.
 *
 * The first tap starts the backswing and the power climbs. The second tap stops it at the top: that is the power.
 * From there the club comes down in a time that is always the same, and the third tap should fall on the moment
 * it reaches the ball. Early closes the club face, late leaves it open.
 *
 * The meter only knows times, which the screen hands in. So tests can swing it with any timing they like.
 */
import type { Level } from './clubs';

export type MeterPhase = 'ready' | 'back' | 'down' | 'done';

/** What the player sees is a little behind what is: a tap aimed at the picture comes this many seconds late. */
export const DISPLAY_LAG = 0.045;
/** The meter runs on past full power this far, for those who want to swing out of their shoes. */
export const MOST_POWER = 1.1;
/** A backswing held at the top this long without a tap is called off. */
const HOLD = 0.4;

export interface Meter {
  phase: MeterPhase;
  level: Level;
  /** The power the golfer is going for, shown as a mark on the meter. */
  target: number;
  /** Seconds after the perfect moment at which the swing goes off by itself, as a miss. */
  patience: number;
  /** How late this player's taps tend to come. The meter allows for it. */
  habit: number;
  startedAt: number;
  toppedAt: number;
  power: number;
  timing: number;
  /** The strike came from the meter, not from a tap. */
  missed: boolean;
}

export function newMeter(level: Level, target: number, patience: number, habit = 0): Meter {
  return { phase: 'ready', level, target, patience, habit, startedAt: 0, toppedAt: 0, power: 0, timing: 0, missed: false };
}

/** The power the meter shows at a time during the backswing. */
function powerAt(meter: Meter, now: number): number {
  return Math.min(Math.max((now - meter.startedAt) / meter.level.back, 0), MOST_POWER);
}

export type MeterEvent = 'none' | 'started' | 'top' | 'struck' | 'cancelled';

/** A tap. */
export function press(meter: Meter, now: number): MeterEvent {
  if (meter.phase === 'ready') {
    meter.phase = 'back';
    meter.startedAt = now;
    return 'started';
  }
  if (meter.phase === 'back') {
    const power = powerAt(meter, now - DISPLAY_LAG);
    if (power < 0.06) {
      // Two taps on top of each other: not a swing.
      meter.phase = 'ready';
      return 'cancelled';
    }
    meter.power = Math.abs(power - meter.target) <= meter.level.snap ? meter.target : power;
    meter.toppedAt = now;
    meter.phase = 'down';
    return 'top';
  }
  if (meter.phase === 'down') {
    meter.timing = now - (meter.toppedAt + meter.level.down) - meter.habit;
    meter.phase = 'done';
    return 'struck';
  }
  return 'none';
}

/** Time goes on. Call it every frame while a swing is under way. */
export function tick(meter: Meter, now: number): MeterEvent {
  if (meter.phase === 'back' && now - meter.startedAt > meter.level.back * MOST_POWER + HOLD) {
    meter.phase = 'ready';
    return 'cancelled';
  }
  if (meter.phase === 'down' && now - (meter.toppedAt + meter.level.down) > meter.patience) {
    meter.timing = meter.patience;
    meter.missed = true;
    meter.phase = 'done';
    return 'struck';
  }
  return 'none';
}

/** Calls the swing off, as a pause does. */
export function cancel(meter: Meter): void {
  if (meter.phase !== 'done') meter.phase = 'ready';
}

/**
 * Where the swing is, for the picture of the meter and for the golfer.
 * `power` is the height of the backswing. `down` goes from 0 at the top to 1 at the ball, and on past 1 while the tap is late.
 */
export function reading(meter: Meter, now: number): { power: number; down: number } {
  if (meter.phase === 'back') return { power: powerAt(meter, now), down: 0 };
  if (meter.phase === 'down') return { power: meter.power, down: (now - meter.toppedAt) / meter.level.down };
  if (meter.phase === 'done') return { power: meter.power, down: 1 + (meter.timing + meter.habit) / meter.level.down };
  return { power: 0, down: 0 };
}

/** After a swing: what the player's habit looks like now. Only swings that were close teach anything. */
export function learnHabit(habit: number, level: Level, timing: number, missed: boolean): number {
  if (missed || Math.abs(timing) > level.window) return habit;
  const seen = Math.max(-0.05, Math.min(0.05, timing + habit));
  return habit + (seen - habit) * 0.12;
}
