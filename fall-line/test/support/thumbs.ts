/** Racers for the tests: thumbs that are told what to do in every picture. */
import { clamp } from '../../src/math/numbers';
import { EARLIEST, lipAhead, type Input } from '../../src/sim/racer';
import type { Session } from '../../src/sim/session';
import type { Place } from '../../src/world/place';

export const FRAME = 1 / 60;

export type Thumbs = (session: Session) => Partial<Input>;

/** How a racer rides: which cuts they take, how near to the inside of a bend they dare to go, and how well they hit the moments. */
export interface Style {
  cuts?: readonly number[];
  /** Which of the lines through the trees. */
  thread?: number;
  /** 0: down the middle. 1: right along the edge. */
  dare?: number;
  jumps?: boolean;
  /** Seconds before the snow at which the button goes down, or null for never. */
  lands?: number | null;
  /** Seconds before the lip at which the button goes down. */
  pops?: number;
  /** The most speed with which they go over a crooked kicker in the wood, in metres a second: they brake before it. */
  pace?: number;
  /** How far ahead they look, in seconds. */
  looks?: number;
}

/** The line of a racer: the middle of their way, pulled towards the inside of the bends. */
export function lineOf(place: Place, { cuts = [], dare = 0.7, jumps = true, thread = 1 }: Style): (at: number) => number {
  const { course, kickers } = place.ground;
  const laneAt = (at: number, inside: number): number | undefined => cuts.find((cut) => at > course.lanes[cut]!.from + inside && at < course.lanes[cut]!.to - inside);
  const raw = (at: number): number => {
    const lane = laneAt(at, 14);
    // Between trees only one of the lines will do.
    return lane === undefined ? (course.threads(at)[thread] ?? course.middle(-1, at)) : course.middle(lane, at);
  };
  const half = (at: number): number => {
    const lane = laneAt(at, 0);
    return lane !== undefined ? course.lanes[lane]!.wide(at) : course.threads(at - 12).length || course.threads(at + 12).length ? 2.2 : course.wide(at);
  };
  // A band that is pulled tight inside of the piste: every place goes to the middle of its neighbours, as far as the edges let it.
  const { long } = course.plan;
  const gap = 5;
  const count = Math.ceil((long + 80) / gap);
  const x = Array.from({ length: count }, (_, i) => raw(i * gap));
  const middle = [...x];
  const room = x.map((_, i) => Math.max(0.5, half(i * gap) * dare - 0.9));
  const rocks = course.plan.boulders.map((one) => ({ ...one, x: course.way(one.at) + one.side }));
  for (let round = 0; round < 900; round += 1) {
    for (let i = 2; i + 1 < count; i += 1) {
      let to = (x[i - 1]! + x[i + 1]!) / 2;
      to = clamp(to, middle[i]! - room[i]!, middle[i]! + room[i]!);
      for (const rock of rocks) {
        const keep = rock.size + 2.2;
        if (Math.abs(i * gap - rock.at) < 14 && Math.abs(to - rock.x) < keep) to = rock.x + (to < rock.x ? -keep : keep);
      }
      if (jumps) {
        for (const kicker of kickers) {
          const at = i * gap;
          if (at < kicker.y - kicker.long - 14 || at > kicker.y + 8 || Math.abs(middle[i]! - kicker.x) > kicker.half + 6) continue;
          to = clamp(to, kicker.x - kicker.half * 0.6, kicker.x + kicker.half * 0.6);
        }
      }
      x[i] = to;
    }
  }
  return (at) => {
    const k = clamp(at / gap, 0, count - 1.001);
    const i = Math.floor(k);
    return x[i]! + (x[i + 1]! - x[i]!) * (k - i);
  };
}

/** A racer with a style. */
export function racerOf(place: Place, style: Style = {}): Thumbs {
  const { jumps = true, lands = 0.05, pops = 0.08, looks = 0.8, pace = 33 } = style;
  const line = lineOf(place, style);
  return ({ racer }) => {
    const far = Math.max(9, racer.speed * looks);
    const goal = Math.atan2(line(racer.y + far) - racer.x, far);
    const off = goal - racer.heading;
    const input: Partial<Input> = { steer: clamp((off * racer.speed) / 6.5, -0.7, 0.7) };
    if (racer.flight) {
      input.tap = lands !== null && racer.flight.counts && racer.flight.pressed < 0 && racer.flight.left <= lands;
      return input;
    }
    if (racer.speed > pace && place.ground.kickers.some(({ tilt, y }) => tilt && y > racer.y && y < racer.y + 30) && place.ground.course.lane(racer.x, racer.y) < 0) input.brake = 1;
    if (jumps && racer.ready < 0) {
      const lip = lipAhead(racer, place.ground.kickers, EARLIEST);
      if (lip && lip.time <= pops + FRAME) input.tap = true;
    }
    return input;
  };
}

export const nobody: Thumbs = () => ({});
