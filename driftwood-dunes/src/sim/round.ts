/**
 * A round of golf: where the ball lies, the strokes, the penalties and the card.
 *
 * Stroke play by the usual rules, with the corners a phone game needs rounded off:
 *  - A ball in the water costs one stroke and is dropped on grass by where it went in, no nearer to the hole.
 *    Where the water begins right in front of the golfer, the stroke is played again from the same place.
 *  - A ball out of bounds costs one stroke and is played again from where it was.
 *  - A stroke from the tee that has to be played again is played from a peg again.
 *  - The player may always take that second penalty by choice, for a ball in a place that cannot be played.
 *  - A putt that stops next to the hole is given.
 *  - After six over par the ball is picked up.
 *
 * A round is plain data. It can be stored after every stroke and picked up again later.
 */
import type { Land } from '../course/land';
import type { Surface } from '../course/types';
import { distance, headingTo, type Spot } from './aim';
import type { Ball } from './ball';
import { levelOf, type ClubId, type Level } from './clubs';
import type { Conditions } from './turf';
import { conditionsOn, weatherOf, windOn, type Weather, type Wind } from './weather';

export interface Setup {
  /** The holes to play, in order: 0 is the first hole of the course. */
  holes: number[];
  level: Level['id'];
  weather: Weather['id'];
  /** Decides the wind, the pins and the luck of the lies. */
  seed: number;
}

export interface Card {
  hole: number;
  par: number;
  strokes: number;
  putts: number;
  penalties: number;
  /** Whether the tee shot found the fairway. Null on a par 3. */
  fairway: boolean | null;
  /** On the green with two putts left for par. */
  green: boolean;
  /** How far the tee shot went, in metres. 0 on a par 3. */
  drive: number;
  pickedUp: boolean;
}

export interface Round {
  setup: Setup;
  /** Which of the holes of the setup is in play. */
  at: number;
  ball: Spot;
  /** Where the last stroke was played from. */
  from: Spot;
  strokes: number;
  putts: number;
  penalties: number;
  fairway: boolean | null;
  green: boolean;
  drive: number;
  /** Strokes played in the whole round, for the luck of the next one. */
  shots: number;
  cards: Card[];
  over: boolean;
}

/** How many strokes over par a hole may cost at most. */
export const MOST_OVER = 6;

export function newRound(setup: Setup, land: Land): Round {
  const tee = land.course.holes[setup.holes[0]!]!.tee;
  return {
    setup,
    at: 0,
    ball: { x: tee.x, z: tee.z },
    from: { x: tee.x, z: tee.z },
    strokes: 0,
    putts: 0,
    penalties: 0,
    fairway: null,
    green: false,
    drive: 0,
    shots: 0,
    cards: [],
    over: false,
  };
}

/** The hole in play: 0 is the first hole of the course. */
export function holeOf(round: Round): number {
  return round.setup.holes[Math.min(round.at, round.setup.holes.length - 1)]!;
}

/** Where the hole is cut today. */
export function pinOf(round: Round, land: Land): Spot {
  const hole = holeOf(round);
  const pins = land.course.holes[hole]!.pins;
  return pins[(round.setup.seed + hole * 2) % pins.length]!;
}

export function conditionsOf(round: Round): Conditions {
  return conditionsOn(weatherOf(round.setup.weather), levelOf(round.setup.level), round.setup.seed, holeOf(round));
}

export function windOf(round: Round): Wind {
  return windOn(weatherOf(round.setup.weather), levelOf(round.setup.level), round.setup.seed, holeOf(round));
}

/**
 * Whether the next stroke is played from a peg: the first of a hole, and the same one again when the ball
 * comes back to the tee after a penalty.
 */
export function onTee(round: Round, land: Land): boolean {
  if (round.strokes === 0) return true;
  const tee = land.course.holes[holeOf(round)]!.tee;
  return round.ball.x === tee.x && round.ball.z === tee.z;
}

/** The luck of the next stroke. The same round gives the same luck again. */
export function seedOf(round: Round): number {
  return (Math.imul(round.setup.seed + 1, 2654435761) ^ Math.imul(round.shots + 1, 40503) ^ Math.imul(holeOf(round) + 1, 1013904223)) >>> 0;
}

export type Outcome =
  | { kind: 'play' }
  | { kind: 'holed'; card: Card }
  | { kind: 'gimme'; card: Card }
  | { kind: 'water'; again: boolean }
  | { kind: 'out' }
  | { kind: 'pickup'; card: Card };

function closeHole(round: Round, land: Land, pickedUp: boolean): Card {
  const hole = holeOf(round);
  const card: Card = {
    hole,
    par: land.course.holes[hole]!.par,
    strokes: round.strokes,
    putts: round.putts,
    penalties: round.penalties,
    fairway: round.fairway,
    green: round.green,
    drive: round.drive,
    pickedUp,
  };
  round.cards.push(card);
  return card;
}

/** Water that begins this near to where the stroke was played leaves nowhere to drop: the stroke is played again. */
const AGAIN_WITHIN = 30;
/** How far from where the ball went in a place to drop it is looked for. */
const DROP_REACH = 40;

const isGrass = (surface: Surface): boolean => surface === 'fairway' || surface === 'semi' || surface === 'rough' || surface === 'fringe' || surface === 'green' || surface === 'tee';
const isTurf = (surface: Surface): boolean => isGrass(surface) || surface === 'fescue';
const isDry = (surface: Surface): boolean => surface !== 'water' && surface !== 'out';

/**
 * Where a ball that went into the water is played from next. `ball` knows the last dry ground it was over:
 * that is where it crossed the edge of the water. The ball is dropped on grass near there, not nearer to the
 * hole, and clear of the trees; tall grass and then sand only when there is nothing better. With no such
 * place, or with the water right in front of the golfer, it is where the stroke was played from.
 */
export function dropNear(land: Land, ball: { dryX: number; dryZ: number }, from: Spot, pin: Spot): Spot {
  const edge = { x: ball.dryX, z: ball.dryZ };
  if (distance(from, edge) < AGAIN_WITHIN) return { x: from.x, z: from.z };
  const toHole = distance(edge, pin);
  // Straight away from the hole first, then round to both sides.
  const away = headingTo(pin, edge);
  for (const fits of [isGrass, isTurf, isDry]) {
    for (let far = 0; far <= DROP_REACH; far += 1) {
      const steps = far === 0 ? 1 : Math.ceil(far * Math.PI);
      for (let k = 0; k < steps; k += 1) {
        const heading = away + (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * ((2 * Math.PI) / steps);
        const x = edge.x + Math.sin(heading) * far;
        const z = edge.z - Math.cos(heading) * far;
        if (!fits(land.surfaceAt(x, z)) || land.heightAt(x, z) - land.waterAt(x, z) < 0.5) continue;
        if (Math.hypot(x - pin.x, z - pin.z) < toHole - 0.5) continue;
        let clear = true;
        for (const tree of land.treesNear(x, z)) if (Math.hypot(tree.x - x, tree.z - z) < tree.radius + 1.5) clear = false;
        if (clear) return { x, z };
      }
    }
  }
  return { x: from.x, z: from.z };
}

/** Writes down a stroke that has come to its end, and says what follows. */
export function finishShot(round: Round, land: Land, ball: Ball, club: ClubId): Outcome {
  const level = levelOf(round.setup.level);
  const hole = land.course.holes[holeOf(round)]!;
  const pin = pinOf(round, land);
  const start = { x: round.ball.x, z: round.ball.z };
  const teeShot = round.strokes === 0;
  round.shots += 1;
  round.strokes += 1;
  if (club === 'P' && land.surfaceAt(start.x, start.z) === 'green') round.putts += 1;
  round.from = start;

  if (ball.state === 'holed') {
    if (teeShot && hole.par > 3) round.fairway = true;
    if (round.strokes <= hole.par - 2) round.green = true;
    return { kind: 'holed', card: closeHole(round, land, false) };
  }

  const surface = ball.state === 'water' ? 'water' : land.surfaceAt(ball.x, ball.z);
  if (teeShot && hole.par > 3) {
    round.fairway = surface === 'fairway' || surface === 'green' || surface === 'fringe' || surface === 'tee';
    round.drive = surface === 'water' || surface === 'out' ? 0 : distance(start, ball);
  }
  let outcome: Outcome = { kind: 'play' };
  if (surface === 'water') {
    round.strokes += 1;
    round.penalties += 1;
    round.ball = dropNear(land, ball, start, pin);
    outcome = { kind: 'water', again: round.ball.x === start.x && round.ball.z === start.z };
  } else if (surface === 'out') {
    round.strokes += 1;
    round.penalties += 1;
    round.ball = start;
    outcome = { kind: 'out' };
  } else {
    round.ball = { x: ball.x, z: ball.z };
    if (surface === 'green') {
      if (round.strokes <= hole.par - 2) round.green = true;
      // A tap-in is given, unless the stroke that left it was the last one the hole allows.
      if (distance(round.ball, pin) <= level.gimme && round.strokes < hole.par + MOST_OVER) {
        round.strokes += 1;
        round.putts += 1;
        return { kind: 'gimme', card: closeHole(round, land, false) };
      }
    }
  }
  if (round.strokes >= hole.par + MOST_OVER) {
    round.strokes = hole.par + MOST_OVER;
    return { kind: 'pickup', card: closeHole(round, land, true) };
  }
  return outcome;
}

/** The player gives up on where the ball lies: one penalty stroke, and again from where the last stroke was played. */
export function replay(round: Round, land: Land): Outcome {
  const hole = land.course.holes[holeOf(round)]!;
  round.strokes += 1;
  round.penalties += 1;
  round.ball = { x: round.from.x, z: round.from.z };
  if (round.strokes >= hole.par + MOST_OVER) {
    round.strokes = hole.par + MOST_OVER;
    return { kind: 'pickup', card: closeHole(round, land, true) };
  }
  return { kind: 'play' };
}

/** Whether the ball can be taken back to where the last stroke was played. */
export function canReplay(round: Round): boolean {
  return round.strokes > 0 && distance(round.ball, round.from) > 1;
}

/** On to the next tee, or the end of the round. */
export function nextHole(round: Round, land: Land): void {
  round.at += 1;
  round.strokes = 0;
  round.putts = 0;
  round.penalties = 0;
  round.fairway = null;
  round.green = false;
  round.drive = 0;
  if (round.at >= round.setup.holes.length) {
    round.over = true;
    return;
  }
  const tee = land.course.holes[holeOf(round)]!.tee;
  round.ball = { x: tee.x, z: tee.z };
  round.from = { x: tee.x, z: tee.z };
}

export interface Totals {
  strokes: number;
  par: number;
  putts: number;
  penalties: number;
  /** Fairways hit, and how many there were to hit. */
  fairways: number;
  fairwayHoles: number;
  greens: number;
  holes: number;
  longest: number;
}

export function totals(cards: ReadonlyArray<Card>): Totals {
  const sum: Totals = { strokes: 0, par: 0, putts: 0, penalties: 0, fairways: 0, fairwayHoles: 0, greens: 0, holes: cards.length, longest: 0 };
  for (const card of cards) {
    sum.strokes += card.strokes;
    sum.par += card.par;
    sum.putts += card.putts;
    sum.penalties += card.penalties;
    if (card.fairway !== null) {
      sum.fairwayHoles += 1;
      if (card.fairway) sum.fairways += 1;
    }
    if (card.green) sum.greens += 1;
    if (card.drive > sum.longest) sum.longest = card.drive;
  }
  return sum;
}

/** A score against par the way golfers write it: E, +3, -2. */
export function toPar(strokes: number, par: number): string {
  const over = strokes - par;
  return over === 0 ? 'E' : over > 0 ? `+${over}` : `${over}`;
}

/** What golfers call a score on a hole. */
export function scoreName(strokes: number, par: number): string {
  if (strokes === 1) return 'Hole in one';
  const over = strokes - par;
  if (over <= -3) return 'Albatross';
  if (over === -2) return 'Eagle';
  if (over === -1) return 'Birdie';
  if (over === 0) return 'Par';
  if (over === 1) return 'Bogey';
  if (over === 2) return 'Double bogey';
  if (over === 3) return 'Triple bogey';
  return `${over} over`;
}
