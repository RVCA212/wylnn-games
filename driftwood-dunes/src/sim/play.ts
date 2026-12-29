/**
 * A round as it is played, moment by moment: aiming, the swing, the ball on its way, and what follows.
 *
 * This is the whole game without a screen. The screen hands in taps and drags and the time that has gone
 * by, and reads back what to show and which sounds to play. So tests and bots can play a round the same way
 * a thumb does.
 */
import type { Land } from '../course/land';
import type { Hole } from '../course/shapes';
import type { Surface } from '../course/types';
import { LEAST_POWER, aimAt, aimWith, distance, follow, fullCarry, headingTo, lieAt, newTrace, puttAt, trace, type Aim, type Spot, type Trace } from './aim';
import { BALL_RADIUS, STEP, advance, copyBall, newBall, strike, type Ball, type BallListener } from './ball';
import { advise, type Advice } from './caddie';
import { CLUBS, clubOf, launchFor, levelOf, typesFor, type ClubId, type Contact, type Level, type Lie, type Plan, type ShotType, type Struck } from './clubs';
import { cancel, learnHabit, newMeter, press, reading, tick, type Meter } from './meter';
import { canReplay, conditionsOf, finishShot, holeOf, nextHole, onTee, pinOf, replay, seedOf, windOf, type Card, type Outcome, type Round } from './round';
import type { Conditions } from './turf';
import type { Wind } from './weather';

export type Phase = 'intro' | 'aim' | 'swing' | 'flight' | 'result' | 'holeDone' | 'roundDone';

/** Things to hear and feel. */
export type Cue =
  | 'tick'
  | 'top'
  | 'swish'
  | 'drive'
  | 'iron'
  | 'wedge'
  | 'putt'
  | 'fat'
  | 'perfect'
  | 'bounce'
  | 'green'
  | 'sand'
  | 'splash'
  | 'tree'
  | 'cup'
  | 'lip'
  | 'cheer'
  | 'clap'
  | 'sigh'
  | 'done';

/** How long the club takes from the tap to the ball, so that the eye sees it strike. */
const IMPACT_LEAD = 0.045;
/** Seconds the result of a shot stays on the screen. */
const RESULT_TIME = 1.7;
/** Seconds of the flight over the hole before play. */
export const INTRO_TIME = 5.5;
/** A ball that has not stopped after this long is stopped. */
const LONGEST_SHOT = 40;

export interface Play {
  land: Land;
  round: Round;
  level: Level;
  conditions: Conditions;
  wind: Wind;
  hole: Hole;
  pin: Spot;
  phase: Phase;
  /** Seconds in this phase. */
  time: number;
  /** Seconds since the round was opened, for everything that is timed. */
  clock: number;

  // ---- Before the shot.
  advice: Advice;
  target: Spot;
  club: ClubId;
  type: ShotType;
  curve: number;
  /** The player chose the club: it stays until the caddie is asked again. */
  ownClub: boolean;
  lie: Lie;
  aim: Aim;
  plan: Plan;
  /** The path of the shot as planned and struck perfectly, on a day as the level shows it. */
  preview: Trace;
  /** How much of the preview's line is shown, from 0 to 1. */
  reveal: number;

  // ---- The swing.
  meter: Meter;
  habit: number;
  /** The time at which the club meets the ball, once the third tap has come. */
  impactAt: number | null;
  /** Where the downswing was when the third tap came, from 0 to 1. */
  downAtTap: number;
  struck: Struck | null;
  /** How good the last swing was, for the screen to tell. */
  lastSwing: { contact: Contact; timing: number; power: number; wanted: number; missed: boolean } | null;

  // ---- The ball on its way.
  ball: Ball;
  /** Physics time that is still to be played. */
  owed: number;
  /** The whole shot, worked out the moment it was struck: the cameras know where the ball will come down. */
  forecast: Trace;
  shotFrom: Spot;
  /** The ball's place a moment ago, for the trail behind it. */
  outcome: Outcome | null;
  /** What to tell the player about the shot that has just ended. */
  told: { title: string; detail: string; good: number } | null;
  carried: number;
  card: Card | null;

  cues: Cue[];
  /** Goes up whenever something changes that the panels on the screen show. */
  version: number;
}

const windless = (conditions: Conditions): Conditions => ({ ...conditions, windX: 0, windZ: 0 });

/** What the player is shown of the day: on the easy level all of it, otherwise not the wind. */
function shown(play: Play): Conditions {
  return play.level.windInPreview ? play.conditions : windless(play.conditions);
}

export function newPlay(land: Land, round: Round, habit = 0): Play {
  const level = levelOf(round.setup.level);
  const hole = land.course.holes[holeOf(round)]!;
  const play: Play = {
    land,
    round,
    level,
    conditions: conditionsOf(round),
    wind: windOf(round),
    hole,
    pin: pinOf(round, land),
    phase: 'intro',
    time: 0,
    clock: 0,
    advice: { club: 'D', type: 'full', target: { x: 0, z: 0 }, note: '' },
    target: { x: 0, z: 0 },
    club: 'D',
    type: 'full',
    curve: 0,
    ownClub: false,
    lie: { surface: 'tee', rise: 0, tilt: 0 },
    aim: { plan: { club: 'D', type: 'full', heading: 0, power: 1, curve: 0, reach: 0 }, landing: { x: 0, z: 0 }, reachable: true, plays: 0 },
    plan: { club: 'D', type: 'full', heading: 0, power: 1, curve: 0, reach: 0 },
    preview: newTrace(),
    reveal: 1,
    meter: newMeter(level, 1, level.window * 2.5, habit),
    habit,
    impactAt: null,
    downAtTap: 0,
    struck: null,
    lastSwing: null,
    ball: newBall(round.ball.x, land.heightAt(round.ball.x, round.ball.z) + BALL_RADIUS, round.ball.z),
    owed: 0,
    forecast: newTrace(),
    shotFrom: { x: round.ball.x, z: round.ball.z },
    outcome: null,
    told: null,
    carried: 0,
    card: null,
    cues: [],
    version: 0,
  };
  if (round.over) {
    play.phase = 'roundDone';
    return play;
  }
  prepare(play);
  // A round that is picked up in the middle of a hole goes straight on.
  play.phase = round.strokes === 0 ? 'intro' : 'aim';
  return play;
}

/** Puts the ball where the round has it and asks the caddie about the next shot. */
function prepare(play: Play): void {
  const { land, round } = play;
  play.hole = land.course.holes[holeOf(round)]!;
  play.pin = pinOf(round, land);
  play.conditions = conditionsOf(round);
  play.wind = windOf(round);
  const at = round.ball;
  play.ball = newBall(at.x, land.heightAt(at.x, at.z) + BALL_RADIUS, at.z, seedOf(round));
  play.ball.surface = land.surfaceAt(at.x, at.z);
  play.struck = null;
  play.impactAt = null;
  play.outcome = null;
  play.curve = 0;
  play.ownClub = false;
  askCaddie(play);
  play.version += 1;
}

/** Takes the caddie's club, kind of shot and mark. */
export function askCaddie(play: Play): void {
  const { land, round } = play;
  play.advice = advise(land, play.conditions, play.level, play.hole, play.pin, round.ball, onTee(round, land), seedOf(round), play.level.windInPreview);
  play.club = play.advice.club;
  play.type = play.advice.type;
  play.curve = 0;
  play.ownClub = false;
  play.target = { x: play.advice.target.x, z: play.advice.target.z };
  replan(play);
}

/** The surface the ball lies on, as the player is told it. */
export function lieOf(play: Play): Surface {
  return lieAt(play.land, play.round.ball, 0, onTee(play.round, play.land)).surface;
}

/** Works out the swing for the mark, and the line to show for it. */
function replan(play: Play): void {
  const { land, round } = play;
  const from = round.ball;
  const seed = seedOf(round);
  const teed = onTee(round, land);
  if (play.club === 'P') {
    // No putt is shorter than a hand, and none goes off the map.
    const far = distance(from, play.target);
    if (far < 0.25) {
      const heading = far > 0.01 ? headingTo(from, play.target) : headingTo(from, play.pin);
      play.target = { x: from.x + Math.sin(heading) * 0.25, z: from.z - Math.cos(heading) * 0.25 };
    }
    play.plan = puttAt(from, play.target);
    play.type = 'putt';
    play.lie = lieAt(land, from, play.plan.heading, teed);
    play.aim = { plan: play.plan, landing: play.target, reachable: true, plays: distance(from, play.target) };
    trace(land, shown(play), from, play.plan, play.lie, play.level, seed, null, play.preview);
    play.reveal = play.level.puttPreview;
  } else {
    if (play.type === 'putt') play.type = 'full';
    play.aim = play.ownClub || play.type !== 'full' ? aimWith(land, shown(play), from, play.target, play.club, play.type, play.curve, play.level, seed, teed) : aimAt(land, shown(play), from, play.target, play.curve, play.level, seed, teed);
    play.plan = play.aim.plan;
    play.club = play.plan.club;
    if (!play.aim.reachable || play.plan.power <= LEAST_POWER + 0.001) {
      // The mark is where this club can put the ball.
      play.target = { x: play.aim.landing.x, z: play.aim.landing.z };
    }
    play.lie = lieAt(land, from, play.plan.heading, teed);
    trace(land, shown(play), from, play.plan, play.lie, play.level, seed, null, play.preview);
    play.reveal = 1;
  }
  play.version += 1;
}

/** The player moves the mark. */
export function setTarget(play: Play, x: number, z: number): void {
  if (play.phase !== 'aim') return;
  const frame = play.land.frame;
  play.target = { x: Math.min(frame.x0 + frame.width - 2, Math.max(frame.x0 + 2, x)), z: Math.min(frame.z0 + frame.depth - 2, Math.max(frame.z0 + 2, z)) };
  replan(play);
}

/** The clubs the player may take here. */
export function clubsHere(play: Play): ClubId[] {
  const surface = lieOf(play);
  return CLUBS.filter((one) => one.id !== 'D' || surface === 'tee').map((one) => one.id);
}

/** The kinds of shot the club in hand can play here. */
export function typesHere(play: Play): ShotType[] {
  return typesFor(play.club, lieOf(play));
}

/** The player takes another club. The mark stays where it is if the club gets there. */
export function setClub(play: Play, club: ClubId): void {
  if (play.phase !== 'aim' || !clubsHere(play).includes(club)) return;
  const wasPutter = play.club === 'P';
  play.club = club;
  play.ownClub = true;
  if (club === 'P') {
    play.type = 'putt';
    // A putt from off the green goes at the hole.
    if (!wasPutter) play.target = { x: play.pin.x, z: play.pin.z };
  } else {
    if (!typesFor(club, lieOf(play)).includes(play.type)) play.type = 'full';
    if (wasPutter) {
      const far = Math.min(distance(play.round.ball, play.pin), fullCarry(club, play.type, play.level));
      const heading = headingTo(play.round.ball, play.pin);
      play.target = { x: play.round.ball.x + Math.sin(heading) * far, z: play.round.ball.z - Math.cos(heading) * far };
    }
  }
  replan(play);
}

/** The next longer or shorter club. */
export function stepClub(play: Play, longer: boolean): void {
  const all = clubsHere(play);
  const at = all.indexOf(play.club);
  const next = all[at + (longer ? -1 : 1)];
  if (next) setClub(play, next);
}

export function setType(play: Play, type: ShotType): void {
  if (play.phase !== 'aim' || !typesHere(play).includes(type)) return;
  play.type = type;
  play.ownClub = true;
  replan(play);
}

/** A shaped shot: -1 is a full draw, 1 a full fade. */
export function setCurve(play: Play, curve: number): void {
  if (play.phase !== 'aim' || play.club === 'P') return;
  play.curve = Math.max(-1, Math.min(1, curve));
  replan(play);
}

/** Skips the flight over the hole. */
export function skipIntro(play: Play): void {
  if (play.phase === 'intro') enter(play, 'aim');
}

function enter(play: Play, phase: Phase): void {
  play.phase = phase;
  play.time = 0;
  play.version += 1;
}

/** A tap on the swing button, at a time in seconds on the same clock as `step`. Says whether it did anything. */
export function tap(play: Play, now: number): boolean {
  if (play.phase === 'aim') {
    play.meter = newMeter(play.level, play.plan.power, play.level.window * 2.5, play.habit);
    press(play.meter, now);
    play.lastSwing = null;
    play.cues.push('tick');
    enter(play, 'swing');
    return true;
  }
  if (play.phase !== 'swing' || play.impactAt !== null) return false;
  const event = press(play.meter, now);
  if (event === 'top') {
    play.cues.push('top', 'swish');
    play.version += 1;
    return true;
  }
  if (event === 'cancelled') {
    enter(play, 'aim');
    return true;
  }
  if (event === 'struck') {
    swing(play, now);
    return true;
  }
  return false;
}

/** The swing is made: the club is on its way to the ball. */
function swing(play: Play, now: number): void {
  const { meter, round } = play;
  const seen = (now - meter.toppedAt) / play.level.down;
  play.downAtTap = Math.min(shownDown(seen), 0.985);
  play.impactAt = now + IMPACT_LEAD;
  play.struck = launchFor(play.plan, { power: meter.power, timing: meter.timing }, play.lie, play.level, play.conditions, seedOf(round));
  play.lastSwing = { contact: play.struck.contact, timing: meter.timing, power: meter.power, wanted: meter.target, missed: meter.missed };
  play.habit = learnHabit(play.habit, play.level, meter.timing, meter.missed);
  play.version += 1;
}

/** Where the club is shown on its way down, for the time that has gone by. It waits just short of the ball for a late tap. */
function shownDown(down: number): number {
  return down <= 0.86 ? down : 0.86 + 0.1 * (1 - Math.exp(-(down - 0.86) / 0.1));
}

/** Calls a swing off, as a pause does. */
export function stopSwing(play: Play): void {
  if (play.phase === 'swing' && play.impactAt === null) {
    cancel(play.meter);
    enter(play, 'aim');
  }
}

const listener = (play: Play): BallListener => ({
  bounce(ball, speed, surface) {
    if (speed < 0.7) return;
    play.cues.push(surface === 'sand' ? 'sand' : surface === 'green' || surface === 'fringe' ? 'green' : 'bounce');
    void ball;
  },
  splash() {
    play.cues.push('splash');
  },
  tree() {
    play.cues.push('tree');
  },
  cup(_ball, dropped) {
    play.cues.push(dropped ? 'cup' : 'lip');
  },
});

/** The ball leaves the club. */
function launch(play: Play): void {
  const { round, land } = play;
  const struck = play.struck!;
  play.shotFrom = { x: round.ball.x, z: round.ball.z };
  strike(play.ball, struck);
  // Play the whole shot ahead on a copy, so that the cameras know where it will come down.
  const copy = copyBall(play.ball, newBall(0, 0, 0));
  follow(copy, land, play.conditions, play.pin, play.forecast);
  play.owed = 0;
  play.carried = 0;
  const contact = struck.contact;
  if (contact === 'fat') play.cues.push('fat');
  else play.cues.push(play.club === 'P' ? 'putt' : play.type === 'chip' || play.type === 'splash' || play.type === 'flop' ? 'wedge' : clubOf(play.club).long >= 3 ? 'drive' : clubOf(play.club).long >= 1 ? 'iron' : 'wedge');
  if (contact === 'perfect' && !play.lastSwing?.missed) play.cues.push('perfect');
  enter(play, 'flight');
}

const NAMES: Record<Surface, string> = {
  tee: 'On the tee',
  fairway: 'Fairway',
  fringe: 'Fringe',
  green: 'On the green',
  semi: 'First cut',
  rough: 'Rough',
  fescue: 'Tall grass',
  sand: 'Bunker',
  water: 'Water',
  out: 'Out of bounds',
};

export function surfaceName(surface: Surface): string {
  return NAMES[surface];
}

/** The shot has come to its end: write it down and say what happened. */
function settle(play: Play): void {
  const { round, land } = play;
  const from = play.shotFrom;
  const wasPutt = play.club === 'P';
  const outcome = finishShot(round, land, play.ball, play.club);
  play.outcome = outcome;
  const far = distance(from, play.ball);
  const left = distance(round.ball, play.pin);
  const surface = land.surfaceAt(round.ball.x, round.ball.z);
  let title = NAMES[surface];
  let detail = '';
  let good = 0;
  if (outcome.kind === 'holed') {
    title = wasPutt ? 'In the hole' : 'Holed out!';
    good = 1;
    play.card = outcome.card;
  } else if (outcome.kind === 'gimme') {
    title = "That's good";
    detail = 'Close enough: the tap-in is given, for one stroke';
    good = 0.5;
    play.card = outcome.card;
  } else if (outcome.kind === 'water') {
    title = 'In the water';
    detail = outcome.again ? 'One stroke penalty: again from the same place' : 'One stroke penalty: dropped where it went in';
    good = -1;
    play.cues.push('sigh');
  } else if (outcome.kind === 'out') {
    title = 'Out of bounds';
    detail = 'One stroke penalty: again from the same place';
    good = -1;
    play.cues.push('sigh');
  } else if (outcome.kind === 'pickup') {
    title = 'Ball picked up';
    detail = 'That is the most a hole can cost';
    good = -1;
    play.card = outcome.card;
  } else if (surface === 'green') {
    good = wasPutt ? 0 : 0.6;
    if (!wasPutt && left < 3) play.cues.push('clap');
  } else if (surface === 'sand' || surface === 'fescue') {
    good = -0.4;
  } else if (surface === 'fairway') {
    good = 0.3;
  }
  play.told = { title, detail, good };
  play.carried = far;
  enter(play, 'result');
}

/** After the result: on with the hole, or the card of the hole. */
function carryOn(play: Play): void {
  const outcome = play.outcome;
  if (outcome && (outcome.kind === 'holed' || outcome.kind === 'gimme' || outcome.kind === 'pickup')) {
    const over = outcome.card.strokes - outcome.card.par;
    if (!outcome.card.pickedUp) play.cues.push(over < 0 ? 'cheer' : over === 0 ? 'clap' : 'done');
    enter(play, 'holeDone');
    return;
  }
  prepare(play);
  enter(play, 'aim');
}

/** The player has seen the card of the hole: on to the next tee. */
export function goOn(play: Play): void {
  if (play.phase !== 'holeDone') return;
  nextHole(play.round, play.land);
  play.card = null;
  if (play.round.over) {
    enter(play, 'roundDone');
    return;
  }
  prepare(play);
  enter(play, 'intro');
}

/** The player gives the lie up: back to where the last shot was played, for a stroke. */
export function takeRelief(play: Play): boolean {
  if (play.phase !== 'aim' || !canReplay(play.round)) return false;
  const outcome = replay(play.round, play.land);
  if (outcome.kind === 'pickup') {
    play.outcome = outcome;
    play.card = outcome.card;
    enter(play, 'holeDone');
    return true;
  }
  prepare(play);
  enter(play, 'aim');
  return true;
}

/**
 * Time goes by. `now` is the time on the clock that the taps use.
 * Says true when a stroke has just been written down: a good moment to store the round.
 */
export function step(play: Play, dt: number, now: number): boolean {
  play.time += dt;
  play.clock += dt;
  let stored = false;
  if (play.phase === 'intro') {
    if (play.time >= INTRO_TIME) enter(play, 'aim');
  } else if (play.phase === 'swing') {
    if (play.impactAt !== null) {
      if (now >= play.impactAt) launch(play);
    } else {
      const event = tick(play.meter, now);
      if (event === 'cancelled') enter(play, 'aim');
      else if (event === 'struck') swing(play, now);
    }
  } else if (play.phase === 'flight') {
    play.owed += dt;
    const hears = listener(play);
    while (play.owed >= STEP && (play.ball.state === 'air' || play.ball.state === 'roll')) {
      advance(play.ball, play.land, play.conditions, play.pin, hears);
      play.owed -= STEP;
    }
    if (play.ball.time > LONGEST_SHOT && (play.ball.state === 'air' || play.ball.state === 'roll')) play.ball.state = 'rest';
    if (play.ball.state !== 'air' && play.ball.state !== 'roll' && play.time > 0.4) {
      settle(play);
      stored = true;
    }
  } else if (play.phase === 'result') {
    if (play.time >= RESULT_TIME) carryOn(play);
  }
  return stored;
}

/** The golfer's swing for the picture: which part of it, and how far along. */
export function swingOf(play: Play, now: number): { part: 'back' | 'down' | 'through'; at: number } {
  if (play.phase === 'swing') {
    const { meter } = play;
    const read = reading(meter, now);
    if (meter.phase === 'back') return { part: 'back', at: read.power };
    const power = meter.power;
    let down = shownDown(read.down);
    if (play.impactAt !== null) {
      // From where the club was at the tap to the ball, in the little time that is left.
      const left = Math.max(0, play.impactAt - now) / IMPACT_LEAD;
      down = 1 - (1 - play.downAtTap) * left;
    }
    return { part: 'down', at: power * (1 - Math.pow(Math.min(down, 1), 2.3)) };
  }
  if (play.phase === 'flight' || play.phase === 'result') {
    const through = Math.min(1, play.phase === 'flight' ? play.time / 0.5 : 1);
    return { part: 'through', at: (1 - Math.pow(1 - through, 2.4)) * (0.35 + 0.65 * Math.min(1, play.lastSwing?.power ?? 1)) };
  }
  return { part: 'back', at: 0 };
}

/** What the meter shows: the power, and where the swing is on its way down, as `reading` tells it. */
export function meterOf(play: Play, now: number): { phase: Meter['phase']; power: number; down: number; target: number } {
  const read = reading(play.meter, now);
  return { phase: play.phase === 'swing' ? play.meter.phase : 'ready', power: read.power, down: read.down, target: play.plan.power };
}

export type { Outcome };
