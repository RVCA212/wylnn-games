/** What there is to do on each run besides getting down it. Every goal is a diamond, and diamonds open runs and gear. */
import { points } from '../ui/theme';
import type { RunPlan } from '../world/runs';
import type { Tally } from './session';

export interface Goal {
  id: string;
  text: string;
  done(tally: Tally, score: number): boolean;
}

const score = (n: number): Goal => ({ id: 'score', text: `Score ${points(n)}`, done: (_, now) => now >= n });
const gates: Goal = { id: 'gates', text: 'Take every gate', done: ({ gates: taken, gatesInAll }) => taken === gatesInAll };
const clean = (n: number): Goal => ({ id: 'clean', text: `${n} perfect landings`, done: ({ perfects }) => perfects >= n });
const flips = (n: number, text: string): Goal => ({ id: 'flips', text, done: ({ tricks }) => tricks.some((trick) => trick.flips >= n) });
const turns = (halves: number): Goal => ({ id: 'spin', text: `Land a ${halves * 180}`, done: ({ tricks }) => tricks.some((trick) => trick.halves >= halves) });
const grabs = (n: number): Goal => ({ id: 'grabs', text: `Land ${n} different grabs`, done: ({ tricks }) => new Set(tricks.map(({ grab }) => grab).filter(Boolean)).size >= n });
const cork: Goal = { id: 'cork', text: 'Land a cork or a misty', done: ({ tricks }) => tricks.some((trick) => trick.flips > 0 && trick.halves > 0) };
const upright = (n: number): Goal => ({ id: 'upright', text: `${points(n)} without a fall`, done: ({ falls }, now) => falls === 0 && now >= n });

const GOALS: Record<string, readonly [Goal, Goal, Goal]> = {
  'first-chair': [flips(1, 'Land a flip'), gates, score(5000)],
  'spruce-alley': [turns(2), gates, score(8000)],
  'glacier-mile': [grabs(3), flips(2, 'Land a double flip'), score(13000)],
  'ridge-line': [cork, upright(9000), score(16000)],
  'last-light': [clean(4), flips(3, 'Land a triple flip'), score(18000)],
  'new-snow': [turns(3), gates, score(12000)],
  'wolf-gully': [grabs(4), gates, score(15000)],
  hairpins: [gates, upright(16000), score(22000)],
  airline: [turns(6), clean(7), score(30000)],
  'home-run': [grabs(5), upright(20000), score(24000)],
};

export const goalsOf = (plan: Pick<RunPlan, 'id'>): readonly [Goal, Goal, Goal] => GOALS[plan.id]!;
