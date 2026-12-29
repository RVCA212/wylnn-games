import { describe, expect, it } from 'vitest';
import type { Flight } from '../src/sim/rider';
import { trickOf } from '../src/sim/tricks';

/** A flight with so many turns: flips above 0 are backflips, half turns above 0 go to the right. */
const flight = (flips: number, halves: number, more: Partial<Flight> = {}): Flight => ({
  time: 2.5, left: 0, asked: 0, top: 8, x: 0, y: 0, kicker: 0, spin: halves * Math.PI, spinRate: 0, over: Math.abs(flips) * Math.PI * 2, rate: 0, axis: 0, flat: true, flip: flips * Math.PI * 2, flipRate: 0, way: Math.sign(flips), arch: 0, thrown: false, grab: '', held: 0, grabTime: 0, neat: true, flipping: false, twisting: false, backwards: false, ...more,
});
const named = (...args: Parameters<typeof flight>): [string, number] => {
  const trick = trickOf(flight(...args), 1)!;
  return [trick.name, trick.points];
};

describe('tricks', () => {
  it('are named and paid by their turns', () => {
    // As in the design: a backflip is worth 500.
    expect(named(1, 0)).toEqual(['Backflip', 500]);
    expect(named(-1, 0)).toEqual(['Frontflip', 550]);
    expect(named(2, 0)).toEqual(['Double Backflip', 1200]);
    expect(named(3, 0)).toEqual(['Triple Backflip', 2200]);
    expect(named(0, 1)).toEqual(['Backside 180', 100]);
    expect(named(0, -2)).toEqual(['Frontside 360', 300]);
    expect(named(0, 6)).toEqual(['Backside 1080', 1500]);
    expect(named(1, 2)).toEqual(['Cork 720', 1000]);
    expect(named(-1, 1)).toEqual(['Misty 540', 750]);
    expect(named(2, 2)).toEqual(['Double Cork 1080', 1880]);
  });

  it('are corks when the axis leans, also without a turn on top', () => {
    const cork = (turns: number, share: number, way = 1): string => trickOf(flight(way, 0, { over: turns * Math.PI * 2, flip: way * share * turns * Math.PI * 2 }), 1)!.name;
    expect([1, 2, 3, 4].map((turns) => cork(turns, 0.53))).toEqual(['Cork 360', 'Cork 720', 'Double Cork 1080', 'Double Cork 1440']);
    expect(cork(4, 0.8)).toBe('Triple Cork 1440');
    expect(cork(2, 0.53, -1)).toBe('Misty 720');
  });

  it('turn frontside or backside by the foot in front', () => {
    expect(trickOf(flight(0, 2), -1)!.name).toBe('Frontside 360');
    expect(trickOf(flight(0, -2), -1)!.name).toBe('Backside 360');
    expect(trickOf(flight(0, 2, { backwards: true }), 1)!.name).toBe('Switch Frontside 360');
  });

  it('are worth more with a hand on the board, the longer the better, up to two seconds', () => {
    const held = (grabTime: number): number => trickOf(flight(0, 0, { grab: 'Method', grabTime }), 1)?.points ?? 0;
    expect(held(0.05)).toBe(0);
    expect(held(0.4)).toBe(160);
    expect(held(1)).toBe(250);
    expect(held(2)).toBe(400);
    expect(held(5)).toBe(400);
    // In a spin the hand is a choice. In a flip it is there anyway, and worth half.
    expect(named(0, 2, { grab: 'Indy', grabTime: 1 })).toEqual(['Backside 360 Indy', 550]);
    expect(named(1, 0, { grab: 'Indy', grabTime: 1 })).toEqual(['Backflip Indy', 630]);
  });

  it('have a short core for a quick look, and the rest beside it', () => {
    const parts = (...args: Parameters<typeof flight>): string[] => {
      const { core, extras } = trickOf(flight(...args), 1)!;
      return [core, ...extras];
    };
    expect(parts(1, 0)).toEqual(['Backflip']);
    expect(parts(-2, 2, { grab: 'Stalefish', grabTime: 1, backwards: true })).toEqual(['Double Misty 1080', 'Switch', 'Stalefish']);
    expect(parts(0, 0, { grab: 'Method', grabTime: 1, backwards: true })).toEqual(['Method', 'Switch']);
    // No core is longer than the sign for it has room.
    for (const flips of [-4, -3, -2, -1, 0, 1, 2, 3, 4]) for (let halves = -8; halves <= 8; halves += 1) if (flips || halves) expect(parts(flips, halves)[0]!.length).toBeLessThanOrEqual(17);
  });

  it('go on past the end of the list, always up', () => {
    let before = 0;
    for (let flips = 1; flips < 8; flips += 1) {
      const { points, name } = trickOf(flight(flips, 0), 1)!;
      expect(points).toBeGreaterThan(before + 400);
      expect(name).toMatch(/Backflip$/);
      before = points;
    }
    before = 0;
    for (let halves = 1; halves < 14; halves += 1) {
      const { points } = trickOf(flight(0, halves), 1)!;
      expect(points).toBeGreaterThan(before);
      before = points;
    }
  });

  it('are none when the rider only flies', () => {
    expect(trickOf(flight(0, 0), 1)).toBeNull();
    expect(trickOf(flight(0.3, 0.3), 1)).toBeNull();
  });
});
