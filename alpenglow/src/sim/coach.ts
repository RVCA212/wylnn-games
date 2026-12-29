/**
 * A few words for new riders: what the thumbs can do, at the moment when it is of use, and never again once they
 * have done it.
 */
import type { Input } from './rider';
import type { Session } from './session';

export const LESSONS = ['steer', 'gates', 'flip', 'release', 'spin', 'grab', 'tuck'] as const;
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
  flip: { text: 'On the jump, hold FLIP', about: 'button' },
  release: { text: 'Let go!', about: 'button' },
  spin: { text: 'In the air, slide the dial to spin', about: 'dial' },
  grab: { text: 'Hold FLIP and slide it aside to grab', about: 'button' },
  tuck: { text: 'Hold FLIP on the snow to go faster', about: 'button' },
};
const ADVICE = Object.fromEntries(LESSONS.map((lesson) => [lesson, { lesson, ...WORDS[lesson] }])) as Record<Lesson, Advice>;

/** This far before a jump, in metres, one is told what to do on it. */
const BEFORE_JUMP = 62;
/** A flip that is let go here, in radians, ends on the board. */
const LET_GO = Math.PI * 2 - 2.05;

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
    if (input.flip) state.tucked += dt;
  }
  if (state.steered > 1.1) learn('steer');
  if (state.tucked > 1.4) learn('tuck');
  if (tally.gates > 0) learn('gates');
  for (; state.tricks < tally.tricks.length; state.tricks += 1) {
    const trick = tally.tricks[state.tricks]!;
    if (trick.flips > 0) learn('flip');
    if (trick.flips > 0 && rider.landing === 'perfect') learn('release');
    if (trick.halves > 0) learn('spin');
    if (trick.grab) learn('grab');
  }

  const say = (lesson: Lesson): void => {
    if (!known.has(lesson) && !state.advice) state.advice = ADVICE[lesson];
  };
  // In the air: when to let go of the button.
  if (flight) {
    const turned = Math.abs(flight.flip) % (Math.PI * 2);
    if (!known.has('release') && flight.flipping && turned > LET_GO) state.advice = ADVICE.release;
    else if (!known.has('flip') && flight.kicker >= 0 && flight.way === 0 && flight.left > 0.8) state.advice = ADVICE.flip;
    return;
  }
  if (rider.mode !== 'ride') return;
  const { kickers, course } = session.place.ground;
  const next = kickers.find(({ y }) => y > rider.y);
  if (next && next.y - rider.y < BEFORE_JUMP && Math.abs(rider.x - next.x) < 9) {
    if (!known.has('flip')) say('flip');
    else if (known.has('release')) {
      // One new thing for each jump.
      say('spin');
      say('grab');
    }
    if (state.advice) return;
  }
  say('steer');
  if (session.gate < course.plan.gates.length) say('gates');
  if (known.has('flip')) say('tuck');
}
