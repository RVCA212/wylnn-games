import type { Land } from '../../src/course/land';
import { aimWith, lieAt, puttAt } from '../../src/sim/aim';
import { BALL_RADIUS, newBall, playOut, strike } from '../../src/sim/ball';
import { advise } from '../../src/sim/caddie';
import { launchFor, levelOf, type Contact, type Plan } from '../../src/sim/clubs';
import { MOST_POWER } from '../../src/sim/meter';
import { conditionsOf, finishShot, holeOf, newRound, nextHole, onTee, pinOf, seedOf, type Round, type Setup } from '../../src/sim/round';

/** How well a player swings: how far off the power mark and the moment of the strike are, as a rule. */
export interface Skill {
  name: string;
  /** Typical miss of the power mark, as a part of full power. */
  power: number;
  /** Typical miss of the strike, in seconds. */
  timing: number;
}

export const SKILLS: Record<'tour' | 'good' | 'average' | 'beginner', Skill> = {
  tour: { name: 'a tour player', power: 0.012, timing: 0.012 },
  good: { name: 'a good player', power: 0.025, timing: 0.024 },
  average: { name: 'an average player', power: 0.045, timing: 0.042 },
  beginner: { name: 'a beginner', power: 0.08, timing: 0.075 },
};

export function dice(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A number around 0, mostly within 1 of it. */
function bell(roll: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - roll())) * Math.cos(2 * Math.PI * roll());
}

export interface Played {
  round: Round;
  contacts: Record<Contact, number>;
  shots: number;
}

/** Plays a round the way the caddie says, with the swing of a player of some skill. */
export function playRound(land: Land, setup: Setup, skill: Skill, roll: () => number, log?: (line: string) => void): Played {
  const round = newRound(setup, land);
  const level = levelOf(setup.level);
  const contacts: Record<Contact, number> = { perfect: 0, good: 0, fair: 0, poor: 0, fat: 0, thin: 0 };
  let shots = 0;
  while (!round.over && shots < 400) {
    const hole = land.course.holes[holeOf(round)]!;
    const pin = pinOf(round, land);
    const conditions = conditionsOf(round);
    const seed = seedOf(round);
    const teed = onTee(round, land);
    const advice = advise(land, conditions, level, hole, pin, round.ball, teed, seed, true);
    const plan: Plan =
      advice.type === 'putt' ? puttAt(round.ball, advice.target) : aimWith(land, conditions, round.ball, advice.target, advice.club, advice.type, 0, level, seed, teed).plan;
    const lie = lieAt(land, round.ball, plan.heading, teed);
    let power = Math.min(MOST_POWER, Math.max(0.06, plan.power + bell(roll) * skill.power));
    if (Math.abs(power - plan.power) <= level.snap) power = plan.power;
    const struck = launchFor(plan, { power, timing: bell(roll) * skill.timing }, lie, level, conditions, seed);
    contacts[struck.contact] += 1;
    const ball = newBall(round.ball.x, land.heightAt(round.ball.x, round.ball.z) + BALL_RADIUS, round.ball.z, seed);
    strike(ball, struck);
    playOut(ball, land, conditions, pin);
    const before = round.strokes;
    const from = { ...round.ball };
    const outcome = finishShot(round, land, ball, plan.club);
    shots += 1;
    log?.(
      `  ${String(hole.index + 1).padStart(2)} #${before + 1} ${lie.surface.padEnd(7)} ${plan.club.padEnd(2)} ${plan.type.padEnd(6)} ${(plan.power * 100).toFixed(0).padStart(3)}% ` +
        `${struck.contact.padEnd(7)} ${Math.hypot(ball.x - from.x, ball.z - from.z).toFixed(0).padStart(3)} m -> ${ball.state === 'water' ? 'water' : land.surfaceAt(ball.x, ball.z)}` +
        ` ${Math.hypot(ball.x - pin.x, ball.z - pin.z).toFixed(1)} m left${ball.hitTree ? ' (tree)' : ''} ${outcome.kind}`,
    );
    if (outcome.kind === 'holed' || outcome.kind === 'gimme' || outcome.kind === 'pickup') nextHole(round, land);
  }
  return { round, contacts, shots };
}
