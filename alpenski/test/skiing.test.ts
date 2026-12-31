import { describe, expect, it } from 'vitest';
import { noEffects, readEffects } from '../src/sim/effects';
import { heightAt, railAt } from '../src/sim/ground';
import type { Session } from '../src/sim/session';
import { FRAME, flips, over, place, ride, spins, type Thumbs } from './play';

/** How far the middle of each ski is over the snow under it. */
const gaps = ({ body: { S } }: Session): number[] => [16, 21].map((part) => S[part * 7 + 1]! - heightAt(place.ground, S[part * 7]!, -S[part * 7 + 2]!));
/** Full to one side, and in the middle of that turn to the other, on the open snow before the first rails. */
const OTHER = 0.9;
const sway: Thumbs = ({ time }) => ({ steer: time < 0.4 ? 0 : time < OTHER ? 1 : -1 });
const open = { stop: ({ rider }: Session) => rider.y > 34 };
/** Holds the button for some time on the open snow. */
const crouch = (seconds: number): Thumbs => ({ time }) => ({ hold: time > 0.5 && time < 0.5 + seconds });

describe('turns', () => {
  it('keeps both skis on the snow, however far the skier leans', () => {
    let most = 0;
    ride(sway, { ...open, each: (session) => {
      most = Math.max(most, Math.abs(session.pose.lean));
      for (const gap of gaps(session)) expect(Math.abs(gap)).toBeLessThan(0.04);
    } });
    expect(most).toBeGreaterThan(0.6);
  });
  it('tips the body over from edge to edge, and never at once', () => {
    let was = 0;
    ride(sway, { ...open, each: ({ rider }) => {
      expect(Math.abs(rider.lean - was)).toBeLessThan(5.1 * FRAME);
      was = rider.lean;
    } });
  });
  it('comes up over the skis before the way bends to the other side', () => {
    const flat = { lean: 0, turn: 0 };
    ride(sway, { ...open, each: ({ rider, time }) => {
      if (time < OTHER) return;
      if (!flat.lean && rider.lean < 0) flat.lean = time;
      if (!flat.turn && rider.turn < 0) flat.turn = time;
    } });
    expect(flat.lean).toBeGreaterThan(OTHER);
    expect(flat.lean).toBeLessThanOrEqual(flat.turn + FRAME);
  });
  it('presses the outer ski harder into the snow, and both alike straight on', () => {
    const share = (thumbs: Thumbs): number => {
      const [left, right] = readEffects(ride(thumbs, { stop: ({ time }) => time > 0.5 }).session, noEffects()).skis;
      return left.load / right.load;
    };
    expect(share(() => ({ steer: 1 }))).toBeGreaterThan(1.3);
    expect(share(() => ({ steer: -1 }))).toBeLessThan(0.77);
    expect(share(() => ({}))).toBeCloseTo(1, 1);
  });
});

describe('jumps', () => {
  /** How long the legs are in every picture of a hop, and whether the skier is still on the snow. */
  const hop = (seconds: number) => {
    const legs: { ext: number; air: boolean; time: number }[] = [];
    const { session } = ride(crouch(seconds), { stop: ({ rider, time }) => time > 1 && rider.flight !== null && rider.flight.time > 0.2, each: ({ body, rider, time }) => legs.push({ ext: body.now.ext, air: rider.flight !== null, time }) });
    return { legs, session };
  };
  it('bends the knees, and stretches them before the skis leave the snow', () => {
    const { legs } = hop(0.6);
    // The picture in which they leave it.
    const off = legs.findIndex(({ air }) => air);
    expect(Math.min(...legs.slice(0, off).map(({ ext }) => ext))).toBeLessThan(0.62);
    expect(legs[off]!.ext).toBeGreaterThan(0.9);
    // The push takes its time.
    expect(legs[off]!.time - 1.1).toBeGreaterThan(0.1);
    expect(legs[off]!.time - 1.1).toBeLessThan(0.2);
  });
  it('goes higher the longer the knees were bent', () => {
    const [short, long] = [hop(0.1), hop(0.6)].map(({ session }) => session.rider.pop);
    expect(long! - short!).toBeGreaterThan(1);
  });
  it('gives the whole push to a jump when the button is let go just before the edge', () => {
    const up = (early: number): number => {
      const { y } = place.ground.jumps.find(({ stage }) => stage === 2)!;
      const { rider } = ride((session) => ({ hold: session.rider.y > y - 12 && session.rider.y < y - early * session.rider.vy }), { stop: ({ rider: { flight } }) => flight?.jump?.stage === 2 }).session;
      return rider.vz;
    };
    expect(up(0.08)).toBeGreaterThan(up(-1) + 0.3);
  });
  it('sinks deeper into the knees the harder it lands', () => {
    const landing = (thumbs: Thumbs, long: number): { hit: number; deep: number } => {
      let deep = 0;
      let flown = 0;
      const { session } = ride(thumbs, { stop: ({ rider }) => flown > long && !rider.flight && rider.since > 0.4, each: ({ body, rider }) => {
        if (rider.flight) flown = rider.flight.time;
        else if (flown > long) deep = Math.max(deep, body.sink.at);
      } });
      return { hit: session.rider.hit, deep };
    };
    const soft = landing(crouch(0.05), 0.2);
    const hard = landing(over(2, () => ({})), 1.5);
    expect(hard.hit).toBeGreaterThan(soft.hit);
    expect(hard.deep).toBeGreaterThan(soft.deep);
    expect(hard.deep).toBeGreaterThan(0.12);
  });
});

describe('the body', () => {
  it('gets onto a rail without sinking into it', () => {
    for (const x of [-7.4, 0, 7.4]) {
      let slid = false;
      ride(() => ({}), { x, stop: ({ rider }) => rider.y > 72, each: ({ rider }) => {
        slid ||= rider.slide !== null;
        const rail = place.ground.rails.find(({ from, to, x: middle }) => rider.y > from && rider.y < to && Math.abs(rider.x - middle) < 1);
        if (rail) expect(rider.z).toBeGreaterThan(railAt(rail, rider.y).z - 0.03);
      } });
      expect(slid).toBe(true);
    }
  });
  it('never jumps from one picture to the next', () => {
    const hops: Thumbs = ({ time }) => ({ hold: Math.floor(time * 1.6) % 2 === 0 });
    for (const thumbs of [() => ({}), hops, over(2, spins(2)), over(4, flips(1))]) {
      // The head, seen from where the skier is, in this picture and in the two before.
      const were: number[][] = [];
      ride(thumbs, { each: ({ body: { S }, rider }) => {
        const [b, a] = were;
        const now = [S[21]! - rider.x, S[22]! - rider.z, S[23]! + rider.y];
        if (a && b) expect(Math.hypot(...now.map((at, i) => at - 2 * b[i]! + a[i]!))).toBeLessThan(0.25);
        were.unshift(now);
        were.length = Math.min(were.length, 2);
      } });
    }
  });
});
