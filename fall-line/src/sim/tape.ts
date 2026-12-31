/**
 * A ride on tape: where the racer was, twenty times a second, and what they did. The ghost of the best ride and the
 * replay are both played from such a tape.
 */
import { clamp, mix, wrapAngle } from '../math/numbers';
import { FORK, JOIN, type Course } from '../world/runs';
import { STEP, acrossOf, type Mode, type Racer } from './racer';

/** Steps of the ride between two places on the tape. */
const EVERY = 6;
export const BEAT = EVERY * STEP;
/** x, y, z, heading, edge, tuck, how far the skis are across, crouch, what the racer does, the seconds until the snow, and how shaky they are. */
const FIELDS = 11;
const MODES: readonly Mode[] = ['ride', 'air', 'fall', 'stop'];

export interface Tape {
  count: number;
  data: Float32Array;
}

export interface Recorder {
  tape: Tape;
  steps: number;
}

/** A moment of a tape. */
export interface Moment {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  speed: number;
  heading: number;
  edge: number;
  turn: number;
  tuck: number;
  across: number;
  crouch: number;
  mode: Mode;
  left: number;
  wobble: number;
}

export function createRecorder(): Recorder {
  return { tape: { count: 0, data: new Float32Array(FIELDS * 400) }, steps: 0 };
}

/** Called after every step of the ride. */
export function record(recorder: Recorder, racer: Racer): void {
  recorder.steps += 1;
  if ((recorder.steps - 1) % EVERY !== 0) return;
  const { tape } = recorder;
  if ((tape.count + 1) * FIELDS > tape.data.length) {
    const more = new Float32Array(tape.data.length * 2);
    more.set(tape.data);
    tape.data = more;
  }
  const { x, y, z, heading, edge, tuck, crouch, mode, flight, wobble } = racer;
  tape.data.set([x, y, z, heading, edge, tuck, acrossOf(racer), crouch, Math.max(0, MODES.indexOf(mode)), flight ? flight.left : 0, wobble], tape.count * FIELDS);
  tape.count += 1;
}

/** The seconds from the start to the end of a tape. */
export const lengthOf = (tape: Tape): number => Math.max(0, tape.count - 1) * BEAT;

/** A smooth curve through four places that lie one beat apart, and its slope. */
function smooth(a: number, b: number, c: number, d: number, t: number): [at: number, speed: number] {
  const [m, n] = [(c - a) / 2, (d - b) / 2];
  const [k3, k2] = [2 * b - 2 * c + m + n, -3 * b + 3 * c - 2 * m - n];
  return [((k3 * t + k2) * t + m) * t + b, ((3 * k3 * t + 2 * k2) * t + m) / BEAT];
}

/** What the tape shows at a time. Before its beginning and after its end it stands still. */
export function momentOf(tape: Tape, time: number): Moment {
  const { data, count } = tape;
  const at = clamp(time / BEAT, 0, Math.max(0, count - 1.0001));
  const i = Math.floor(at);
  const t = at - i;
  const value = (k: number, field: number): number => data[clamp(k, 0, count - 1) * FIELDS + field]!;
  const curve = (field: number): [number, number] => smooth(value(i - 1, field), value(i, field), value(i + 1, field), value(i + 2, field), t);
  const line = (field: number): number => mix(value(i, field), value(i + 1, field), t);
  const [x, vx] = curve(0);
  const [y, vy] = curve(1);
  const [z, vz] = curve(2);
  const still = time <= 0 || time >= lengthOf(tape);
  const bend = wrapAngle(value(i + 1, 3) - value(i, 3));
  const move = still ? 0 : 1;
  return {
    x, y, z, vx: vx * move, vy: vy * move, vz: vz * move,
    speed: Math.hypot(vx, vy, vz) * move,
    heading: value(i, 3) + bend * t,
    turn: (bend / BEAT) * move,
    edge: line(4), tuck: line(5), across: line(6), crouch: line(7), wobble: line(10),
    mode: MODES[value(i, 8)] ?? 'ride',
    left: value(i, 9) > 0 && value(i + 1, 9) > 0 ? line(9) : Math.max(0, value(i, 9) - t * BEAT),
  };
}

/** The seconds after which the ride on the tape had come this far down. */
export function timeAt(tape: Tape, y: number): number {
  const { data, count } = tape;
  if (count < 2) return 0;
  let [low, high] = [0, count - 1];
  if (y <= data[1]!) return 0;
  if (y >= data[high * FIELDS + 1]!) return lengthOf(tape);
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (data[middle * FIELDS + 1]! <= y) low = middle;
    else high = middle;
  }
  const [a, b] = [data[low * FIELDS + 1]!, data[high * FIELDS + 1]!];
  return (low + (y - a) / Math.max(1e-6, b - a)) * BEAT;
}

/** The time of the ride on a tape that goes `long` metres down to the finish, in thousandths of a second. Its first place was written down after one step. */
export const millisOf = (tape: Tape, long: number): number => (tape.count > 1 && tape.data[(tape.count - 1) * FIELDS + 1]! >= long ? Math.round((timeAt(tape, long) + STEP) * 1000) : Infinity);

/** The place at a beat, for the line on the mountain. */
export const placeAt = ({ data }: Tape, beat: number): { x: number; y: number; z: number } => ({ x: data[beat * FIELDS]!, y: data[beat * FIELDS + 1]!, z: data[beat * FIELDS + 2]! });

/** Units of the numbers in a saved tape: centimetres, thousandths, hundredths. */
const UNITS = [100, 100, 100, 1000, 100, 100, 100, 100, 1, 100, 100] as const;

/** A tape as a short list of whole numbers: every row tells only how much has changed. */
export function packTape(tape: Tape, seconds: number): number[] {
  const count = Math.min(tape.count, Math.ceil(seconds / BEAT) + 1);
  const out: number[] = [];
  const last = new Array<number>(FIELDS).fill(0);
  const step = new Array<number>(FIELDS).fill(0);
  for (let i = 0; i < count; i += 1) {
    for (let k = 0; k < FIELDS; k += 1) {
      const now = Math.round(tape.data[i * FIELDS + k]! * UNITS[k]!);
      const change = now - last[k]!;
      // A place changes as fast as a moment ago: only what is new goes into the list.
      out.push(k < 3 ? change - step[k]! : change);
      last[k] = now;
      step[k] = change;
    }
  }
  return out;
}

/** The tape of such a list, or null when it is not one. */
export function unpackTape(list: unknown): Tape | null {
  if (!Array.isArray(list) || list.length < FIELDS * 20 || list.length % FIELDS !== 0 || !list.every((value) => Number.isInteger(value))) return null;
  const data = new Float32Array(list.length);
  const last = new Array<number>(FIELDS).fill(0);
  const step = new Array<number>(FIELDS).fill(0);
  for (let i = 0; i < list.length; i += 1) {
    const k = i % FIELDS;
    const change = (list[i] as number) + (k < 3 ? step[k]! : 0);
    last[k]! += change;
    step[k] = change;
    data[i] = last[k]! / UNITS[k]!;
  }
  return { count: list.length / FIELDS, data };
}

/** The run that most of a ride went down, as `Course.lane` counts them: -1 is the one in the middle. */
export function routeOf({ count, data }: Tape, course: Course): number {
  const beats = new Map<number, number>();
  for (let i = 0; i < count; i += 1) {
    const [x, y] = [data[i * FIELDS]!, data[i * FIELDS + 1]!];
    // Above and below there is only one way.
    if (y < FORK || y > JOIN) continue;
    const lane = course.lane(x, y);
    beats.set(lane, (beats.get(lane) ?? 0) + 1);
  }
  return [...beats].reduce((most, one) => (one[1] > most[1] ? one : most), [-1, 0])[0];
}
