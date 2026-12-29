import { describe, expect, it } from 'vitest';
import { LESSONS, coach, createCoach, type Coach } from '../src/sim/coach';
import { hudOf } from '../src/sim/hud';
import type { Input } from '../src/sim/rider';
import { stepSession, type Session } from '../src/sim/session';
import { FRAME, aim, both, dropped, flips, nobody, type Thumbs } from './support/ride';

/** A whole ride with the coach beside it: which words came up, each once for every time that they did. */
function lesson(state: Coach, session: Session, thumbs: Thumbs): string[] {
  const said: string[] = [];
  let last = '';
  for (let time = 0; time < 120 && session.phase !== 'done'; time += FRAME) {
    const input: Input = { steer: 0, hold: false, slideX: 0, slideY: 0, ...thumbs(session) };
    stepSession(session, input, FRAME);
    session.cues.length = 0;
    coach(state, session, input, FRAME);
    const now = state.advice?.lesson ?? '';
    if (now && now !== last) said.push(now);
    last = now;
  }
  return said;
}

describe('the coach', () => {
  it('tells a new rider what to do next, and not again once it was done', () => {
    const state = createCoach([]);
    const said = lesson(state, dropped('first-chair'), both(aim, flips(1)));
    expect(said[0]).toBe('steer');
    expect(said).toContain('hold');
    // This one flips on the first jump, without a word about it.
    expect(said).not.toContain('throw');
    expect(said).toContain('release');
    // Who rides through the gates anyway does not have to be told.
    expect(said).not.toContain('gates');
    for (const known of ['steer', 'gates', 'hold', 'throw', 'release']) expect(state.known).toContain(known);
    expect(state.learned).toBe(true);
    // The next ride has other lessons.
    const next = lesson(createCoach([...state.known]), dropped('first-chair'), both(aim, flips(1)));
    for (const old of ['steer', 'gates', 'hold', 'throw', 'release']) expect(next).not.toContain(old);
    expect(next).toContain('spin');
    expect(next).toContain('tuck');
  });

  it('goes on telling one who does nothing, and says nothing to one who knows it all', () => {
    const said = lesson(createCoach([]), dropped('first-chair'), nobody);
    expect(said.filter((word) => word === 'hold').length).toBeGreaterThan(1);
    const past = lesson(createCoach(['steer']), dropped('first-chair'), ({ time }) => ({ steer: time < 9 ? -0.5 : 0 }));
    expect(past[0]).toBe('gates');
    expect(lesson(createCoach(LESSONS), dropped('first-chair'), aim)).toEqual([]);
  });

  it('begins with the button alone, and comes to the slide for a flip when the board was in the hand', () => {
    const state = createCoach(['steer', 'gates']);
    const said = lesson(state, dropped('first-chair'), both(aim, ({ rider }) => ({ hold: rider.flight !== null })));
    expect(said[0]).toBe('hold');
    expect(said.indexOf('throw')).toBeGreaterThan(0);
    expect(said.slice(said.indexOf('throw'))).not.toContain('hold');
    expect([...state.known]).not.toContain('throw');
  });

  it('says "let go" early enough: whoever then does so, even slowly, lands every flip perfectly', () => {
    for (const reaction of [0, 0.2, 0.4]) {
      const session = dropped('first-chair', { slowMotion: true });
      const state = createCoach([]);
      let [told, down] = [-1, false];
      let time = 0;
      while (session.phase !== 'done') {
        const { flight } = session.rider;
        if (!flight) [told, down] = [-1, false];
        else if (flight.kicker >= 0 && flight.way === 0 && flight.left > 1.2) down = true;
        if (state.advice?.lesson === 'release' && told < 0) told = time;
        if (told >= 0 && time - told >= reaction) down = false;
        const input: Input = { steer: 0, slideX: 0, ...aim(session), hold: down, slideY: -1 };
        stepSession(session, input, FRAME);
        coach(state, session, input, FRAME);
        // It is told again on every jump.
        state.known.delete('release');
        time += FRAME;
      }
      expect(session.tally.tricks.map(({ name }) => name)).toEqual(Array(4).fill('Backflip Indy'));
      expect(session.tally.perfects).toBe(4);
    }
  });
});

describe('the display', () => {
  it('gets a new key exactly when something on it changes', () => {
    const session = dropped('first-chair');
    const keys = new Map<string, string>();
    for (let time = 0; time < 70 && session.phase !== 'done'; time += FRAME) {
      stepSession(session, { steer: 0, hold: false, slideX: 0, slideY: 0, ...both(aim, flips(1))(session) }, FRAME);
      const { key, ...model } = hudOf(session, null);
      const shown = JSON.stringify(model);
      expect(keys.get(key) ?? shown).toBe(shown);
      keys.set(key, shown);
    }
    // Gates and jumps, not pictures.
    expect(keys.size).toBeGreaterThan(15);
    expect(keys.size).toBeLessThan(60);
  });
});
