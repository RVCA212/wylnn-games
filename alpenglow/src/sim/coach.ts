/**
 * A few words for new riders: what the thumbs can do, at the moment when it is of use, and never again once they
 * have done it.
 */
import { PLAIN, type Input } from './rider';
import type { Session } from './session';

export const LESSONS = ['steer', 'gates', 'hold', 'throw', 'release', 'spin', 'aside', 'tuck'] as const;
export type Lesson = (typeof LESSONS)[number];

export interface Advice {
  lesson: Lesson;
  text: string;
  /** Which of the two controls it is about. */
  about: 'dial' | 'button' | '';
}

export interface Coach {
  /** What the player knows. */
  known: Set<string>;
  /** Seconds that the thumb has steered, and that it has held the button on the snow. */
  steered: number;
  tucked: number;
  /** How many tricks were counted when it was looked at last. */
  tricks: number;
  advice: Advice | null;
  /** Something new was learned: the profile has to be saved. */
  learned: boolean;
}

export function createCoach(lessons: readonly string[]): Coach {
  return { known: new Set(lessons), steered: 0, tucked: 0, tricks: 0, advice: null, learned: false };
}

const WORDS: Record<Lesson, Pick<Advice, 'text' | 'about'>> = {
  steer: { text: 'Slide the dial to carve', about: 'dial' },
  gates: { text: 'Ride between the flags', about: '' },
  hold: { text: 'On the jump, hold the button', about: 'button' },
  throw: { text: 'Hold and slide down to flip', about: 'button' },
  release: { text: 'Let go!', about: 'button' },
  spin: { text: 'In the air, slide the dial to spin', about: 'dial' },
  aside: { text: 'Slide aside for another grab', about: 'button' },
  tuck: { text: 'Hold the button on the snow to go faster', about: 'button' },
};
const ADVICE = Object.fromEntries(LESSONS.map((lesson) => [lesson, { lesson, ...WORDS[lesson] }])) as Record<Lesson, Advice>;

/** This far before a jump, in metres, one is told what to do on it. */
const BEFORE_JUMP = 62;
/** A flip that is let go here, in radians, ends on the board. */
const LET_GO = Math.PI * 2 - 1.65;

/** Call it once for each picture of a ride. */
export function coach(state: Coach, session: Session, input: Input, dt: number): void {
  const { rider, tally } = session;
  const { known } = state;
  const learn = (lesson: Lesson): void => {
    if (known.has(lesson)) return;
    known.add(lesson);
    state.learned = true;
  };
  state.advice = null;
  if (session.phase !== 'run') return;
  const { flight } = rider;
  if (!flight && rider.mode === 'ride') {
    if (Math.abs(input.steer) > 0.25) state.steered += dt;
    if (input.hold) state.tucked += dt;
  }
  if (state.steered > 1.1) learn('steer');
  if (state.tucked > 1.4) learn('tuck');
  if (tally.gates > 0) learn('gates');
  for (; state.tricks < tally.tricks.length; state.tricks += 1) {
    const trick = tally.tricks[state.tricks]!;
    if (trick.flips > 0) learn('throw');
    if (trick.flips > 0 && rider.landing === 'perfect') learn('release');
    if (trick.halves > 0) learn('spin');
    if (trick.grab || trick.flips > 0) learn('hold');
    if (trick.grab && trick.grab !== PLAIN) learn('aside');
  }

  const say = (lesson: Lesson): void => {
    if (!known.has(lesson) && !state.advice) state.advice = ADVICE[lesson];
  };
  // In the air: when to let go of the button.
  if (flight) {
    const turned = Math.abs(flight.over) % (Math.PI * 2);
    if (!known.has('release') && flight.flipping && turned > LET_GO) state.advice = ADVICE.release;
    else if (flight.kicker >= 0 && flight.way === 0 && flight.left > 0.8) {
      if (!known.has('hold')) state.advice = input.hold ? null : ADVICE.hold;
      else say('throw');
    }
    return;
  }
  if (rider.mode !== 'ride') return;
  const { kickers, course } = session.place.ground;
  const next = kickers.find(({ y }) => y > rider.y);
  if (next && next.y - rider.y < BEFORE_JUMP && Math.abs(rider.x - next.x) < 9) {
    // One new thing for each jump.
    say('hold');
    say('throw');
    if (known.has('release')) {
      say('spin');
      say('aside');
    }
    if (state.advice) return;
  }
  say('steer');
  if (session.gate < course.plan.gates.length) say('gates');
  if (known.has('throw')) say('tuck');
}
