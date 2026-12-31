import { describe, expect, it } from 'vitest';
import { createHud, dialsOf, noteNow, tell } from '../src/sim/hud';
import type { Input, Landing } from '../src/sim/racer';
import { clockOf, type Cue } from '../src/sim/session';
import { IDLE, again, callOf, createShow, endsOf, home, leaveGate, playAgain, rise, shownOf, stepShow, survey, type Show } from '../src/sim/show';
import { highView, onPicture } from '../src/sim/views';
import { heightAt } from '../src/world/ground';
import { SUMMIT } from '../src/world/massif';
import { RUN } from '../src/world/runs';
import { FRAME, placeOf, racerOf, type Style } from './support/ride';

/** Lets time go by on the screen, with thumbs that ride in a style. */
function run(show: Show, until: number | (() => boolean), style: Style | null = null, each: () => void = () => {}): void {
  const thumbs = style && racerOf(show.place, style);
  for (let time = 0; typeof until === 'number' ? time < until - 1e-9 : !until() && time < 200; time += FRAME) {
    const input: Input = { ...IDLE, ...(thumbs && show.scene === 'run' && show.session.millis === null ? thumbs(show.session) : {}) };
    stepShow(show, input, FRAME);
    each();
  }
}

/** A show whose racer has just come to the finish. */
function finished(style: Style = {}): Show {
  const show = createShow(placeOf(RUN.id), null);
  again(show, null);
  leaveGate(show);
  run(show, () => show.session.millis !== null, style);
  return show;
}

describe('from the title to the results', () => {
  it('goes to the gate, waits for the sign, and then the clock runs', () => {
    const show = createShow(placeOf(RUN.id), null);
    run(show, 1);
    expect(show.scene).toBe('title');
    leaveGate(show);
    expect(show.scene).toBe('title');
    again(show, null);
    run(show, 2);
    expect(show.scene).toBe('gate');
    expect(show.controls).toBe(1);
    expect(clockOf(show.session)).toBe(0);
    leaveGate(show);
    run(show, 1);
    expect(show.scene).toBe('run');
    expect(clockOf(show.session)).toBeGreaterThan(900);
    expect(shownOf(show, 0).wand).toBe(1);
  });

  it('gives the sign for the results once, a few seconds after the line', () => {
    const show = finished();
    expect(show.signs).toEqual([]);
    run(show, 2.5);
    expect(show.signs).toEqual([]);
    expect(show.controls).toBe(0);
    run(show, 4);
    expect(show.signs).toEqual(['result']);
  });

  it('shows the whole line over the valley, above the panel', () => {
    const show = finished();
    run(show, 1.5);
    show.window = { left: 0.12, top: 0.12, right: 0.88, low: 0.46 };
    rise(show);
    run(show, 5);
    expect(show.scene).toBe('result');
    expect(shownOf(show, 0)).toMatchObject({ drawn: 1, aloft: 1, ghost: null, ring: null });
    // The top of the mountain is in the picture too, and the line lies below it.
    for (const at of [SUMMIT, ...show.marks]) {
      const { x, y } = onPicture(show.view, at, show.wide)!;
      expect(x).toBeGreaterThan(0.11);
      expect(x).toBeLessThan(0.89);
      expect(y).toBeGreaterThan(0.11);
      expect(y).toBeLessThan(0.47);
    }
  });

  it('shows the whole mountain from the title, before there is a line on it, and comes back', () => {
    const show = createShow(placeOf(RUN.id), null);
    run(show, 1);
    survey(show);
    run(show, 4);
    expect(show.scene).toBe('peak');
    expect(shownOf(show, 0)).toMatchObject({ drawn: 0, aloft: 1 });
    for (const at of [SUMMIT, ...endsOf(show.place)]) {
      const { x, y } = onPicture(show.view, at, show.wide)!;
      for (const share of [x, y]) expect(Math.abs(share - 0.5)).toBeLessThan(0.45);
    }
    home(show);
    run(show, 0.1);
    expect(show.scene).toBe('title');
  });

  it('plays the ride once more, with its own clock, and says when that is over', () => {
    const show = finished();
    run(show, 3.2);
    show.signs.length = 0;
    rise(show);
    run(show, 3);
    playAgain(show);
    run(show, 5);
    expect(show.scene).toBe('replay');
    expect(dialsOf(createHud(), show, false, null)).toMatchObject({ shown: 1, dials: 0 });
    expect(dialsOf(createHud(), show, false, null).millis).toBeCloseTo(5000, -2);
    run(show, () => show.signs.length > 0);
    expect(show.signs).toEqual(['replayed']);
    expect(dialsOf(createHud(), show, false, null).millis).toBe(show.session.millis);
    // And back again.
    rise(show);
    run(show, 0.1);
    expect(shownOf(show, 0)).toMatchObject({ aloft: 1 });
    home(show);
    run(show, 0.1);
    expect(show.scene).toBe('title');
    expect(shownOf(show, 0)).toMatchObject({ aloft: 0, drawn: 0 });
  });
});

describe('the film', () => {
  it.each([['The Trees', []], ['The Ramps', [0]], ['The Cliffs', [1]]] as const)('shows the racer all the way down, from different sides: %s', (_, cuts) => {
    const show = finished({ cuts });
    run(show, 3.2);
    rise(show);
    playAgain(show);
    show.signs.length = 0;
    expect(show.replay!.shots.length).toBeGreaterThan(7);
    expect(new Set(show.replay!.shots.map(({ eye }) => (typeof eye === 'string' ? eye : 'mast'))).size).toBeGreaterThan(1);
    const { ground } = show.place;
    let [pictures, hidden] = [0, 0];
    run(show, () => show.signs.length > 0, null, () => {
      const { x, y, z } = show.racer.pose;
      const seen = onPicture(show.view, { x, y, z: z + 0.8 }, show.wide)!;
      expect(Math.abs(seen.x - 0.5)).toBeLessThan(0.42);
      expect(Math.abs(seen.y - 0.5)).toBeLessThan(0.42);
      // Neither a ramp nor the edge of a cliff may stand between the eye and the racer.
      const { view } = show;
      pictures += 1;
      if (Array.from({ length: 19 }, (_unused, i) => (i + 1) / 20).some((t) => view.z + (z + 1 - view.z) * t < heightAt(ground, view.x + (x - view.x) * t, view.y + (y - view.y) * t))) hidden += 1;
    });
    expect(hidden / pictures).toBeLessThan(0.03);
  });
});

describe('the ghost', () => {
  it('is there when it is a little away, and not when it would be in the way', () => {
    const best = finished();
    const show = createShow(placeOf(RUN.id), null);
    again(show, best.session.recorder.tape);
    run(show, 1);
    leaveGate(show);
    // The same ride: the ghost is where the racer is.
    run(show, 4, {});
    expect(show.ghost!.fade).toBeLessThan(0.02);
    // Behind, and the ghost goes ahead.
    stepShow(show, { steer: 0, brake: 1, tap: false }, 0.1);
    for (let i = 0; i < 60; i += 1) stepShow(show, { steer: 0, brake: 1, tap: false }, FRAME);
    run(show, 2, {});
    expect(show.ghost!.fade).toBeGreaterThan(0.9);
    expect(show.ghost!.pose.y).toBeGreaterThan(show.racer.pose.y + 5);
    run(show, () => show.session.millis !== null, {});
    run(show, 1);
    expect(show.ghost!.fade).toBeLessThan(0.05);
  });
});

describe('what there is to read', () => {
  const NEW = { landings: 0, rides: 0, swapped: false };
  const OLD = { landings: 9, rides: 9, swapped: false };
  const landed = (landing: Partial<Landing>): Cue => ({ kind: 'land', landing: { quality: 'missed', cost: 1.8, hit: 7, air: 1.2, ...landing } });

  it('tells what to do, until the player knows it', () => {
    const show = createShow(placeOf(RUN.id), null);
    const [hud, other] = [createHud(), createHud()];
    expect(noteNow(hud, show, NEW)).toBeNull();
    again(show, null);
    expect(noteNow(hud, show, OLD)?.text).toBe('Tap to go');
    leaveGate(show);
    const seen = new Set<string>();
    const later = new Set<string>();
    run(show, () => show.session.millis !== null, { cuts: [0] }, () => {
      for (const cue of show.session.cues.splice(0)) for (const one of [hud, other]) tell(one, cue, show.clock, false);
      seen.add(noteNow(hud, show, NEW)?.text.replace(/\d+/, '?') ?? '');
      later.add(noteNow(other, show, OLD)?.text.replace(/\d+/, '?') ?? '');
    });
    expect([...seen].sort()).toEqual(['', 'Perfect landing, +? mph', 'Push the stick left or right to turn', 'Tap to jump', 'Tap when the ring closes']);
    expect([...later].sort()).toEqual(['', 'Perfect landing, +? mph']);
    expect(noteNow(hud, show, NEW)).toBeNull();
  });

  it('says what a missed landing has cost, and the speed turns red for a moment', () => {
    const show = createShow(placeOf(RUN.id), null);
    const hud = createHud();
    again(show, null);
    leaveGate(show);
    run(show, 3, {});
    tell(hud, landed({}), show.clock, false);
    expect(noteNow(hud, show, OLD)).toEqual({ text: 'Missed the ring, lost 4 mph', tone: -1 });
    expect(dialsOf(hud, show, false, null)).toMatchObject({ unit: 'mph', lost: 1, shown: 1, dials: 1, stopped: 0 });
    expect(dialsOf(hud, show, false, null).millis).toBeCloseTo(3000, -2);
    tell(hud, landed({ quality: 'early' }), show.clock, true);
    expect(noteNow(hud, show, OLD)?.text).toBe('Too early, lost 6 km/h');
    // A small hop is not worth a word.
    tell(hud, landed({ quality: 'small', cost: 0 }), show.clock + 1, true);
    expect(noteNow(hud, show, OLD)?.text).toBe('Too early, lost 6 km/h');
    run(show, 2, {});
    expect(noteNow(hud, show, OLD)).toBeNull();
    expect(dialsOf(hud, show, false, null).lost).toBe(0);
  });

  it('says what was hit, and what a touch has cost', () => {
    const show = createShow(placeOf(RUN.id), null);
    const hud = createHud();
    again(show, null);
    leaveGate(show);
    run(show, 1, {});
    tell(hud, { kind: 'graze', why: 'tree', lost: 8 }, show.clock, false);
    expect(noteNow(hud, show, OLD)).toEqual({ text: 'Clipped a tree, lost 18 mph', tone: -1 });
    tell(hud, { kind: 'fall', why: 'rock' }, show.clock, false);
    expect(noteNow(hud, show, OLD)).toEqual({ text: 'Hit a rock', tone: -1 });
    tell(hud, { kind: 'close' }, show.clock, false);
    expect(noteNow(hud, show, OLD)?.text).toBe('Hit a rock');
  });

  it('shows the time to beat at the gate, then the gap to it, and neither after the finish', () => {
    const before = finished();
    const show = createShow(placeOf(RUN.id), null);
    const hud = createHud();
    again(show, before.session.recorder.tape);
    const read = (): readonly (number | null)[] => {
      const { best, gap } = dialsOf(hud, show, false, 36_375);
      return [best, gap === null ? null : Math.round(gap)];
    };
    expect(read()).toEqual([36_375, null]);
    leaveGate(show);
    run(show, 0.5, {});
    expect(read()).toEqual([36_375, null]);
    run(show, 5, {});
    expect(read()).toEqual([null, 0]);
    run(show, () => show.session.millis !== null, {});
    expect(read()).toEqual([null, null]);
  });

  it('calls for the jump at the lip, and for the landing until the button was pressed', () => {
    const show = createShow(placeOf(RUN.id), null);
    again(show, null);
    leaveGate(show);
    const calls: string[] = [];
    run(show, () => show.session.tally.jumps > 0, { cuts: [0] }, () => {
      const call = callOf(show);
      const now = call ? `${call.kind} ${call.now}` : '-';
      if (calls.at(-1) !== now) calls.push(now);
    });
    expect(calls).toEqual(['-', 'jump true', '-', 'land false', 'land true', '-']);
  });
});

describe('the view over the valley', () => {
  it('fits into any window', () => {
    const { ground } = placeOf(RUN.id);
    const { way, plan } = ground.course;
    const places = Array.from({ length: 40 }, (_unused, i) => {
      const y = (i / 39) * plan.long;
      return { x: way(y), y, z: 0 };
    });
    for (const [wide, window] of [[0.46, { left: 0.1, top: 0.12, right: 0.9, low: 0.5 }], [0.7, { left: 0.1, top: 0.05, right: 0.9, low: 0.6 }], [0.56, { left: 0.12, top: 0.1, right: 0.88, low: 0.32 }]] as const) {
      const view = highView(places, window, wide);
      for (const place of places) {
        const seen = onPicture(view, place, wide)!;
        expect(seen.x).toBeGreaterThan(window.left - 0.01);
        expect(seen.x).toBeLessThan(window.right + 0.01);
        expect(seen.y).toBeGreaterThan(window.top - 0.01);
        expect(seen.y).toBeLessThan(window.low + 0.01);
      }
    }
  });
});
