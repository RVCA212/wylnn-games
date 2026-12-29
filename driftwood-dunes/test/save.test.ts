import { describe, expect, it } from 'vitest';
import { newOutfit } from '../src/golfer/outfit';
import { newPlay, skipIntro } from '../src/sim/play';
import { finishShot, newRound, nextHole, type Round } from '../src/sim/round';
import { bestKey, holesFor, newSave, readRound, readSave, recordRound, setupFor } from '../src/sim/save';
import { newBall } from '../src/sim/ball';
import { theLand } from './support/land';

const land = theLand();

/** What comes back from the phone: the same data, as plain JSON. */
const stored = <T>(value: T): unknown => JSON.parse(JSON.stringify(value));

describe('save data', () => {
  it('starts a new player with yards, sound and the easy level', () => {
    for (const raw of [undefined, null, 7, 'x', [], { settings: 3 }, { settings: { units: 'miles', level: 'god', sound: 'yes', habit: 9, lessons: -1 } }]) {
      const save = readSave(raw);
      expect(save.settings.units).toBe('yards');
      expect(save.settings.level).toBe('casual');
      expect(save.settings.sound).toBe(true);
      expect(Math.abs(save.settings.habit)).toBeLessThanOrEqual(0.05);
      expect(save.settings.lessons).toBe(0);
    }
  });

  it('keeps what was stored', () => {
    const save = newSave();
    save.settings = { units: 'metres', sound: false, level: 'tour', weather: 'any', holes: 'full', habit: 0.012, lessons: 14 };
    save.bests[bestKey('full', 'tour')] = { strokes: 74, par: 72 };
    save.outfit = { hat: 'bucket', hatDye: 'sand', top: 'argyle', topDye: 'sea', legs: 'shorts', legsDye: 'pink', shoesDye: 'black' };
    save.rounds = 5;
    save.playing = 'back';
    expect(readSave(stored(save))).toEqual(save);
    // Bests of kinds that do not exist are dropped.
    const odd = stored(save) as { bests: Record<string, unknown> };
    odd.bests['__proto__x'] = { strokes: 1, par: 1 };
    odd.bests[bestKey('front', 'pro')] = { strokes: -4, par: 36 };
    expect(Object.keys(readSave(odd).bests)).toEqual([bestKey('full', 'tour')]);
  });

  it('dresses the golfer as before, and leaves out clothes that do not exist', () => {
    // Save data from before there were outfits.
    const { outfit: _, ...old } = stored(newSave()) as Record<string, unknown>;
    expect(readSave(old).outfit).toEqual(newOutfit());
    for (const raw of [null, 7, 'x', [], { hat: 'crown', hatDye: 3, top: null }]) expect(readSave({ outfit: raw }).outfit).toEqual(newOutfit());
    // What can be read of an outfit is kept.
    expect(readSave({ outfit: { hat: 'bucket', hatDye: 'plaid', legs: 'shorts' } }).outfit).toEqual({ ...newOutfit(), hat: 'bucket', legs: 'shorts' });
  });

  it('gives each kind of round its holes', () => {
    expect(holesFor('full', 1)).toHaveLength(18);
    expect(holesFor('front', 1)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(holesFor('back', 1)[0]).toBe(9);
    for (let seed = 0; seed < 300; seed += 1) {
      const three = holesFor('three', seed);
      expect(three).toHaveLength(3);
      expect(three[0]).toBeGreaterThanOrEqual(0);
      expect(three[2]).toBeLessThanOrEqual(17);
      expect(three[1]).toBe(three[0]! + 1);
    }
    const setup = setupFor({ ...newSave().settings, weather: 'any', holes: 'three' }, 123456789);
    expect(['still', 'breeze', 'gale', 'rain']).toContain(setup.weather);
    expect(setup.seed).toBe(123456789);
  });

  it('picks a stored round up where it was left', () => {
    const round = newRound({ holes: [2, 3, 4], level: 'pro', weather: 'gale', seed: 99 }, land);
    // A stroke into the fairway of the first hole.
    const spot = land.course.holes[2]!.green;
    const ball = newBall(spot.x, land.heightAt(spot.x, spot.z), spot.z);
    ball.state = 'rest';
    finishShot(round, land, ball, '7i');
    const back = readRound(stored(round), land)!;
    expect(back).toEqual(round);
    // And it plays on.
    const play = newPlay(land, back);
    expect(play.phase).toBe('aim');
    expect(play.round.strokes).toBe(round.strokes);
    // After a hole.
    round.strokes = 3;
    ball.state = 'holed';
    finishShot(round, land, ball, 'P');
    nextHole(round, land);
    const next = readRound(stored(round), land)!;
    expect(next.at).toBe(1);
    expect(next.cards).toHaveLength(1);
    const again = newPlay(land, next);
    expect(again.phase).toBe('intro');
    skipIntro(again);
    expect(again.hole.index).toBe(3);
  });

  it('goes on from the next tee when the game went away on the card of a hole', () => {
    const round = newRound({ holes: [2, 3], level: 'casual', weather: 'still', seed: 8 }, land);
    const green = land.course.holes[2]!.green;
    const ball = newBall(green.x, land.heightAt(green.x, green.z), green.z);
    ball.state = 'holed';
    // A hole in one, and the card of the hole is on the screen: this is what is stored.
    expect(finishShot(round, land, ball, '7i').kind).toBe('holed');
    expect(round.cards).toHaveLength(1);
    expect(round.at).toBe(0);
    const back = readRound(stored(round), land)!;
    expect(back.over).toBe(false);
    expect(back.at).toBe(1);
    expect(back.cards).toEqual(round.cards);
    expect(back.strokes).toBe(0);
    expect(back.ball).toEqual(land.course.holes[3]!.tee);
    // On the card of the last hole the round is over, and still there to be counted.
    back.strokes = 3;
    expect(finishShot(back, land, ball, 'P').kind).toBe('holed');
    const done = readRound(stored(back), land)!;
    expect(done.over).toBe(true);
    expect(done.cards).toHaveLength(2);
    const save = newSave();
    expect(recordRound(save, done, 'three')).toBe(true);
    expect(save.rounds).toBe(1);
    // Two cards too many is not a round.
    const odd = stored(round) as { cards: unknown[] };
    odd.cards.push(odd.cards[0]);
    expect(readRound(odd, land)).toBeNull();
  });

  it('does not play on from a round that makes no sense', () => {
    const good = stored(newRound({ holes: [0, 1], level: 'casual', weather: 'still', seed: 4 }, land)) as Record<string, any>;
    expect(readRound(good, land)).not.toBeNull();
    const broken: Array<(round: Record<string, any>) => void> = [
      (round) => (round.setup.holes = [0, 18]),
      (round) => (round.setup.holes = []),
      (round) => (round.setup.level = 'easy'),
      (round) => (round.setup.weather = 'snow'),
      (round) => (round.setup.seed = -1),
      (round) => (round.at = 2),
      (round) => (round.ball = { x: 1e9, z: 0 }),
      (round) => (round.ball = { x: 'a', z: 0 }),
      (round) => (round.ball = { x: -100, z: 900 }),
      (round) => (round.from = null),
      (round) => (round.strokes = 400),
      (round) => (round.cards = [{ hole: 5 }]),
      (round) => (round.over = true),
      (round) => delete round.shots,
    ];
    for (const breakIt of broken) {
      const round = JSON.parse(JSON.stringify(good)) as Record<string, any>;
      breakIt(round);
      expect(readRound(round, land), breakIt.toString()).toBeNull();
    }
    for (const raw of [null, 3, 'round', [], {}]) expect(readRound(raw, land)).toBeNull();
  });

  it('writes the best rounds down, and only whole ones', () => {
    const save = newSave();
    const finished = (strokes: number[], pickedUp = false): Round => {
      const round = newRound({ holes: [0, 1, 2], level: 'casual', weather: 'still', seed: 1 }, land);
      strokes.forEach((count, i) => round.cards.push({ hole: i, par: land.course.holes[i]!.par, strokes: count, putts: 2, penalties: 0, fairway: true, green: true, drive: 200, pickedUp: pickedUp && i === 0 }));
      round.at = 3;
      round.over = true;
      return round;
    };
    const par = land.course.holes[0]!.par + land.course.holes[1]!.par + land.course.holes[2]!.par;
    expect(recordRound(save, finished([5, 5, 5]), 'three')).toBe(true);
    expect(save.bests[bestKey('three', 'casual')]).toEqual({ strokes: 15, par });
    expect(recordRound(save, finished([5, 5, 6]), 'three')).toBe(false);
    expect(recordRound(save, finished([4, 5, 5]), 'three')).toBe(true);
    expect(recordRound(save, finished([3, 3, 3], true), 'three')).toBe(false);
    expect(save.bests[bestKey('three', 'casual')]!.strokes).toBe(14);
    expect(save.rounds).toBe(4);
  });
});
