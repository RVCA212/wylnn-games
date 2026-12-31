/**
 * How many pixels the picture has for each point of the screen, to each side. A phone that is too slow for the most
 * gets fewer, step by step. When even the fewest do not make it faster, because the phone saves its battery and only
 * shows so many pictures a second, it gets them all back.
 */
const MOST = 2;
const LEAST = 1.25;
const STEP = 0.25;
/** A picture that takes longer than this many seconds is late, and this many seconds of late pictures are too many. */
const LATE = 1 / 40;
const TOO_LATE = 1.5;
/** Fewer pixels have helped when a picture takes no more than this share of the time that it took before. */
const HELPS = 0.85;

export interface Sharpness {
  pixels: number;
  most: number;
  /** Seconds of late pictures. */
  late: number;
  /** Seconds that a picture takes of late, and that it took with the most pixels. */
  pace: number;
  before: number;
  /** Nothing changes any more. */
  settled: boolean;
}

/** `density`: how many pixels the screen itself has for each point. */
export function createSharpness(density: number): Sharpness {
  const most = Math.min(density, MOST);
  return { pixels: most, most, late: 0, pace: 1 / 60, before: 0, settled: most <= LEAST };
}

/** Call it for each picture, with the seconds since the last one. True when `pixels` is another number now. */
export function watchPace(state: Sharpness, dt: number): boolean {
  if (state.settled) return false;
  state.pace += (dt - state.pace) * 0.04;
  state.late = dt > LATE ? state.late + dt : Math.max(0, state.late - dt / 2);
  if (state.late < TOO_LATE) return false;
  state.late = 0;
  if (state.pixels === state.most) state.before = state.pace;
  if (state.pixels > LEAST) {
    state.pixels = Math.max(LEAST, state.pixels - STEP);
    return true;
  }
  state.settled = true;
  if (state.pace <= state.before * HELPS) return false;
  state.pixels = state.most;
  return true;
}
