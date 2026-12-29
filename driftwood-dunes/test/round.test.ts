import { describe, expect, it } from 'vitest';
import { distance } from '../src/sim/aim';
import { BALL_RADIUS, newBall, type Ball } from '../src/sim/ball';
import { MOST_OVER, canReplay, conditionsOf, dropNear, finishShot, holeOf, newRound, nextHole, onTee, pinOf, replay, scoreName, seedOf, toPar, totals, windOf, type Setup } from '../src/sim/round';
import { theLand } from './support/land';

const land = theLand();
const setup = (holes: number[] = [0, 1, 2], level: Setup['level'] = 'pro'): Setup => ({ holes, level, weather: 'breeze', seed: 4 });

/** A ball that has come to rest at a place. */
function restAt(x: number, z: number, state: Ball['state'] = 'rest'): Ball {
  const ball = newBall(x, land.heightAt(x, z) + BALL_RADIUS, z);
  ball.state = state;
  ball.dryX = x;
  ball.dryZ = z;
  return ball;
}

describe('a round', () => {
  it('starts on the first tee with nothing on the card', () => {
    const round = newRound(setup(), land);
    expect(holeOf(round)).toBe(0);
    expect(round.ball).toEqual(land.course.holes[0]!.tee);
    expect(onTee(round, land)).toBe(true);
    expect(round.cards).toEqual([]);
    expect(land.surfaceAt(pinOf(round, land).x, pinOf(round, land).z)).toBe('green');
  });

  it('counts strokes, putts, the fairway and the green', () => {
    const round = newRound(setup(), land);
    const hole = land.course.holes[0]!;
    const pin = pinOf(round, land);
    const fairway = { x: hole.line[80]!, z: hole.line[81]! };
    expect(land.surfaceAt(fairway.x, fairway.z)).toBe('fairway');
    expect(finishShot(round, land, restAt(fairway.x, fairway.z), 'D').kind).toBe('play');
    expect(round.strokes).toBe(1);
    expect(round.fairway).toBe(true);
    expect(round.drive).toBeCloseTo(distance(hole.tee, fairway), 1);
    expect(onTee(round, land)).toBe(false);
    expect(finishShot(round, land, restAt(pin.x + 3, pin.z), '8i').kind).toBe('play');
    expect(round.green).toBe(true);
    expect(finishShot(round, land, restAt(pin.x + 1, pin.z), 'P').kind).toBe('play');
    const outcome = finishShot(round, land, restAt(pin.x, pin.z, 'holed'), 'P');
    expect(outcome.kind).toBe('holed');
    expect(round.cards[0]).toMatchObject({ hole: 0, par: 4, strokes: 4, putts: 2, penalties: 0, fairway: true, green: true, pickedUp: false });
  });

  it('gives a putt that stops next to the hole, and counts it', () => {
    const round = newRound(setup(), land);
    const pin = pinOf(round, land);
    finishShot(round, land, restAt(pin.x + 5, pin.z), '7i');
    const outcome = finishShot(round, land, restAt(pin.x + 0.3, pin.z), 'P');
    expect(outcome.kind).toBe('gimme');
    expect(round.cards[0]).toMatchObject({ strokes: 3, putts: 2 });
    // On the hard level the same putt still has to be holed.
    const hard = newRound(setup([0], 'tour'), land);
    finishShot(hard, land, restAt(pin.x + 5, pin.z), '7i');
    expect(finishShot(hard, land, restAt(pinOf(hard, land).x + 0.3, pinOf(hard, land).z), 'P').kind).toBe('play');
  });

  it('plays a ball again from the tee when the water begins right in front of it, from a peg', () => {
    const round = newRound(setup([2]), land);
    const hole = land.course.holes[2]!;
    // Short of the green, in the cove. The last dry ground it flew over was the cliff by the tee.
    const wet = { x: (hole.tee.x + hole.green.x) / 2, z: (hole.tee.z + hole.green.z) / 2 };
    expect(land.surfaceAt(wet.x, wet.z)).toBe('water');
    const ball = restAt(wet.x, wet.z, 'water');
    let edge = { x: hole.tee.x, z: hole.tee.z };
    for (let t = 0; t < 1; t += 0.005) {
      const at = { x: hole.tee.x + (wet.x - hole.tee.x) * t, z: hole.tee.z + (wet.z - hole.tee.z) * t };
      if (land.surfaceAt(at.x, at.z) === 'water') break;
      edge = at;
    }
    expect(distance(edge, hole.tee)).toBeLessThan(30);
    ball.dryX = edge.x;
    ball.dryZ = edge.z;
    expect(finishShot(round, land, ball, '7i')).toEqual({ kind: 'water', again: true });
    expect(round.strokes).toBe(2);
    expect(round.penalties).toBe(1);
    expect(round.ball).toEqual(hole.tee);
    // The third stroke is a tee shot again.
    expect(onTee(round, land)).toBe(true);
  });

  it('drops a ball from the water on grass by where it went in, not nearer to the hole', () => {
    // Every place where a ball can leave the land of a hole for the water, all round the course.
    let seen = 0;
    for (const hole of land.course.holes) {
      const round = newRound(setup([hole.index]), land);
      const pin = pinOf(round, land);
      for (let turn = 0; turn < 2 * Math.PI; turn += 0.2) {
        // Outward from the middle of the hole until the water begins.
        const middle = { x: (hole.tee.x + hole.green.x) / 2, z: (hole.tee.z + hole.green.z) / 2 };
        let edge: { x: number; z: number } | null = null;
        for (let far = 0; far < 320; far += 1) {
          const at = { x: middle.x + Math.sin(turn) * far, z: middle.z - Math.cos(turn) * far };
          const surface = land.surfaceAt(at.x, at.z);
          if (surface === 'out') break;
          if (surface === 'water') {
            if (far > 0) edge = { x: middle.x + Math.sin(turn) * (far - 1), z: middle.z - Math.cos(turn) * (far - 1) };
            break;
          }
        }
        if (!edge || distance(edge, hole.tee) < 30) continue;
        seen += 1;
        const drop = dropNear(land, { dryX: edge.x, dryZ: edge.z }, hole.tee, pin);
        const where = `hole ${hole.index + 1}, by ${edge.x.toFixed(0)} ${edge.z.toFixed(0)}`;
        const surface = land.surfaceAt(drop.x, drop.z);
        expect(surface, where).not.toBe('water');
        expect(surface, where).not.toBe('out');
        expect(land.heightAt(drop.x, drop.z) - land.waterAt(drop.x, drop.z), where).toBeGreaterThanOrEqual(0.5);
        if (drop.x !== hole.tee.x || drop.z !== hole.tee.z) {
          expect(distance(drop, edge), where).toBeLessThanOrEqual(40.01);
          expect(distance(drop, pin), where).toBeGreaterThanOrEqual(distance(edge, pin) - 0.51);
        }
      }
    }
    expect(seen).toBeGreaterThan(40);
    // Dry grass is where the ball stays.
    const fairway = land.course.holes[0]!;
    const spot = { x: fairway.line[80]!, z: fairway.line[81]! };
    expect(dropNear(land, { dryX: spot.x, dryZ: spot.z }, fairway.tee, fairway.green)).toEqual(spot);
  });

  it('plays a ball out of bounds again from where it was, for one stroke', () => {
    const round = newRound(setup([5]), land);
    const tee = land.course.holes[5]!.tee;
    expect(finishShot(round, land, restAt(tee.x + 150, -60), '5i').kind).toBe('out');
    expect(round.strokes).toBe(2);
    expect(round.penalties).toBe(1);
    expect(round.ball).toEqual(tee);
  });

  it('lets the player take a ball back to where the last stroke was played, for one stroke', () => {
    const round = newRound(setup(), land);
    const tee = land.course.holes[0]!.tee;
    expect(canReplay(round)).toBe(false);
    finishShot(round, land, restAt(tee.x + 60, tee.z + 200), 'D');
    expect(canReplay(round)).toBe(true);
    expect(replay(round, land).kind).toBe('play');
    expect(round.ball).toEqual(tee);
    expect(round.strokes).toBe(2);
    expect(round.penalties).toBe(1);
  });

  it('picks the ball up after six over par', () => {
    const round = newRound(setup(), land);
    const tee = land.course.holes[0]!.tee;
    let outcome = finishShot(round, land, restAt(tee.x + 2, tee.z + 20), 'D');
    for (let i = 0; i < 20 && outcome.kind === 'play'; i += 1) outcome = finishShot(round, land, restAt(tee.x + 2, tee.z + 20 + i), 'LW');
    expect(outcome.kind).toBe('pickup');
    expect(round.cards[0]).toMatchObject({ strokes: 4 + MOST_OVER, pickedUp: true });
  });

  it('never writes more than six over par on a card, also when a tap-in is given', () => {
    const round = newRound(setup(), land);
    const pin = pinOf(round, land);
    const par = land.course.holes[0]!.par;
    // The last stroke the hole allows stops by the hole: the ball is picked up, not given.
    round.strokes = par + MOST_OVER - 1;
    const outcome = finishShot(round, land, restAt(pin.x + 0.2, pin.z), 'P');
    expect(outcome.kind).toBe('pickup');
    expect(round.cards[0]).toMatchObject({ strokes: par + MOST_OVER, pickedUp: true });
    // One stroke earlier it is given, and that makes six over.
    const other = newRound(setup(), land);
    other.strokes = par + MOST_OVER - 2;
    expect(finishShot(other, land, restAt(pin.x + 0.2, pin.z), 'P').kind).toBe('gimme');
    expect(other.cards[0]).toMatchObject({ strokes: par + MOST_OVER, pickedUp: false });
  });

  it('goes on to the next tee, and ends after the last hole', () => {
    const round = newRound(setup([16, 17]), land);
    nextHole(round, land);
    expect(holeOf(round)).toBe(17);
    expect(round.ball).toEqual(land.course.holes[17]!.tee);
    expect(round.strokes).toBe(0);
    expect(round.over).toBe(false);
    nextHole(round, land);
    expect(round.over).toBe(true);
  });

  it('has its own wind on every hole and its own luck for every stroke, the same each time', () => {
    const round = newRound(setup(), land);
    const again = newRound(setup(), land);
    expect(conditionsOf(round)).toEqual(conditionsOf(again));
    expect(seedOf(round)).toBe(seedOf(again));
    const first = { wind: windOf(round), seed: seedOf(round) };
    finishShot(round, land, restAt(650, 600), 'D');
    expect(seedOf(round)).not.toBe(first.seed);
    nextHole(round, land);
    expect(windOf(round).heading).not.toBe(first.wind.heading);
    expect(Math.hypot(conditionsOf(round).windX, conditionsOf(round).windZ)).toBeCloseTo(windOf(round).speed);
  });

  it('can be stored and picked up again', () => {
    const round = newRound(setup(), land);
    finishShot(round, land, restAt(650, 600), 'D');
    const stored = JSON.parse(JSON.stringify(round));
    expect(stored).toEqual(round);
    expect(seedOf(stored)).toBe(seedOf(round));
  });

  it('adds up the card and calls the scores by their names', () => {
    const sum = totals([
      { hole: 0, par: 4, strokes: 3, putts: 1, penalties: 0, fairway: true, green: true, drive: 250, pickedUp: false },
      { hole: 2, par: 3, strokes: 5, putts: 2, penalties: 1, fairway: null, green: false, drive: 0, pickedUp: false },
    ]);
    expect(sum).toMatchObject({ strokes: 8, par: 7, putts: 3, penalties: 1, fairways: 1, fairwayHoles: 1, greens: 1, holes: 2, longest: 250 });
    expect(toPar(8, 7)).toBe('+1');
    expect(toPar(7, 7)).toBe('E');
    expect(toPar(5, 7)).toBe('-2');
    expect([scoreName(1, 3), scoreName(2, 5), scoreName(3, 5), scoreName(3, 4), scoreName(4, 4), scoreName(5, 4), scoreName(6, 4), scoreName(7, 4), scoreName(9, 4)]).toEqual([
      'Hole in one',
      'Albatross',
      'Eagle',
      'Birdie',
      'Par',
      'Bogey',
      'Double bogey',
      'Triple bogey',
      '5 over',
    ]);
  });
});
