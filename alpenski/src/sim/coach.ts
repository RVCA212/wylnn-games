/**
 * A few words for new skiers: what the thumbs can do, at the moment when it is of use, and never again once they
 * have done it.
 */
import { PLAIN, type Input } from './rider';
import type { Session } from './session';

export const LESSONS = ['steer', 'across', 'hop', 'hold', 'throw', 'release', 'spin', 'aside', 'tuck'] as const;
export type Lesson = (typeof LESSONS)[number];

export interface Advice {
  lesson: Lesson;
  text: string;
  /** Which of the two controls it is about. */
  about: 'dial' | 'button';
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
}

export const createCoach = (lessons: readonly string[]): Coach => ({ known: new Set(lessons), steered: 0, tucked: 0, tricks: 0, advice: null });

const WORDS: Record<Lesson, Pick<Advice, 'text' | 'about'>> = {
  steer: { text: 'Slide the dial to carve', about: 'dial' },
  across: { text: 'Slide the dial to go sideways', about: 'dial' },
  hop: { text: 'Hold and let go to jump', about: 'button' },
  hold: { text: 'Hold the button on the jump', about: 'button' },
  throw: { text: 'Hold and slide down to flip', about: 'button' },
  release: { text: 'Let go!', about: 'button' },
  spin: { text: 'In the air, slide the dial to spin', about: 'dial' },
  aside: { text: 'Slide aside for another grab', about: 'button' },
  tuck: { text: 'Hold the button to go faster', about: 'button' },
};
const ADVICE = Object.fromEntries(LESSONS.map((lesson) => [lesson, { lesson, ...WORDS[lesson] }])) as Record<Lesson, Advice>;

/** This far before a jump, in metres, one is told what to do on it. */
const BEFORE_JUMP = 34;
/** A flip that is let go here, in radians, ends on the skis. */
const LET_GO = Math.PI * 2 - 1.65;

/** Call it once for each picture of a ride. */
export function coach(state: Coach, session: Session, input: Input, dt: number): void {
  const { rider, tally } = session;
  const { known } = state;
  state.advice = null;
  if (session.phase !== 'run') return;
  const { flight, slide } = rider;
  if (rider.mode === 'ride') {
    if (Math.abs(input.steer) > 0.25) state.steered += dt;
    if (input.hold) state.tucked += dt;
  }
  if (state.steered > 0.7) known.add('steer');
  if (state.tucked > 1.4) known.add('tuck');
  if (slide && slide.across > 3) known.add('across');
  if (flight && !flight.jump && flight.time > 0.3) known.add('hop');
  for (; state.tricks < tally.tricks.length; state.tricks += 1) {
    const trick = tally.tricks[state.tricks]!;
    if (trick.flips > 0) known.add('throw');
    if (trick.flips > 0 && rider.landing === 'perfect') known.add('release');
    if (trick.halves > 0 && !trick.metres) known.add('spin');
    if (trick.grab || trick.flips > 0) known.add('hold');
    if (trick.grab && trick.grab !== PLAIN) known.add('aside');
  }

  const say = (lesson: Lesson): void => {
    if (!known.has(lesson) && !state.advice) state.advice = ADVICE[lesson];
  };
  if (flight) {
    // In the air: when to let go of the button.
    const turned = Math.abs(flight.over) % (Math.PI * 2);
    if (!known.has('release') && flight.flipping && turned > LET_GO) state.advice = ADVICE.release;
    else if (flight.jump && flight.way === 0 && flight.left > 0.8) {
      if (!known.has('hold')) state.advice = input.hold ? null : ADVICE.hold;
      else say('throw');
    }
    return;
  }
  if (slide) return say('across');
  if (rider.mode !== 'ride') return;
  const next = session.place.ground.jumps.find(({ y, edge }) => y > rider.y && !edge);
  if (next && next.y - rider.y < BEFORE_JUMP) {
    // One new thing for each jump.
    say('hold');
    say('throw');
    if (known.has('release')) {
      say('spin');
      say('aside');
    }
    if (state.advice) return;
  }
  if (rider.y < 40) say('steer');
  else if (rider.y > 78 && rider.y < 100) say('hop');
  else if (known.has('throw')) say('tuck');
}
