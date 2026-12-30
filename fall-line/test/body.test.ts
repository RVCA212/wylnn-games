import { describe, expect, it } from 'vitest';
import { ROWS, follow } from '../src/sim/body';
import { ALL, ANKLE, BONES, HEEL, JOINTS, SKI, TAIL, TIP, type Joint } from '../src/sim/bones';
import { IDLE, again, createShow, leaveGate, stepShow, type Show } from '../src/sim/show';
import { heightAt } from '../src/world/ground';
import { RUN } from '../src/world/runs';
import { FRAME, placeOf, put, racerOf, type Thumbs } from './support/ride';

const at = (name: Joint): number => BONES.indexOf(name);
const LIMBS: [Joint, Joint][] = [['armL', 'foreL'], ['foreL', 'handL'], ['armR', 'foreR'], ['foreR', 'handR'], ['thighL', 'shinL'], ['shinL', 'footL'], ['thighR', 'shinR'], ['shinR', 'footR']];
const long = ([a, b]: [Joint, Joint]): number => Math.hypot(JOINTS[a][0] - JOINTS[b][0], JOINTS[a][1] - JOINTS[b][1], JOINTS[a][2] - JOINTS[b][2]);

function begun(id: string, from?: [y: number, side: number, speed: number]): Show {
  const show = createShow(placeOf(id), null);
  again(show, null);
  leaveGate(show);
  if (from) put(show.session, ...from);
  return show;
}

/** Looks at the body in every picture. */
function look(show: Show, thumbs: Thumbs, until: number | (() => boolean), each: () => void): void {
  for (let time = 0; typeof until === 'number' ? time < until : !until() && time < 100; time += FRAME) {
    stepShow(show, { ...IDLE, ...thumbs(show.session) }, FRAME);
    each();
  }
}

describe('the racer', () => {
  it('has limbs that stay as long as they are, whatever they do', () => {
    const show = begun(RUN.id);
    let worst = 0;
    look(show, racerOf(show.place, { cuts: [0] }), () => show.after > 3, () => {
      const { places } = show.racer.body;
      for (const limb of LIMBS) {
        const [a, b] = [places[at(limb[0])]!, places[at(limb[1])]!];
        worst = Math.max(worst, Math.abs(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) - long(limb)));
      }
    });
    expect(show.session.tally.jumps).toBeGreaterThan(1);
    expect(worst).toBeLessThan(0.02);
  });

  it('stands on both skis, and they lie on the snow', () => {
    const show = begun(RUN.id);
    const far: number[] = [];
    let [deepest, highest] = [0, 0];
    look(show, racerOf(show.place, {}), () => show.session.millis !== null, () => {
      const { places, turns } = show.racer.body;
      (['footL', 'footR'] as const).forEach((foot, i) => {
        const [ankle, ski, { y, z }] = [places[at(foot)]!, places[SKI + i]!, turns[SKI + i]!];
        const away = (axis: typeof z): number => (ankle.x - ski.x) * axis.x + (ankle.y - ski.y) * axis.y + (ankle.z - ski.z) * axis.z;
        far.push(Math.hypot(away(z) - ANKLE, away(y) + HEEL));
        const { mode, since, y: here } = show.session.racer;
        // At a lip the tips are in the air already.
        if (mode !== 'ride' || since < 0.2 || show.place.ground.kickers.some((kicker) => kicker.y > here - 1 && kicker.y < here + 3)) return;
        for (const end of [TAIL * 0.8, 0, TIP * 0.8]) {
          const over = ski.z + y.z * end - heightAt(show.place.ground, ski.x + y.x * end, ski.y + y.y * end);
          deepest = Math.min(deepest, over);
          highest = Math.max(highest, over);
        }
      });
    });
    expect(Math.max(...far)).toBeLessThan(0.02);
    // Where a jump begins the snow bends under the length of a ski.
    expect(deepest).toBeGreaterThan(-0.14);
    expect(highest).toBeLessThan(0.14);
  });

  it('keeps hands, knees and hips over the snow, also low down in a hard turn', () => {
    for (const side of [-6, 6]) {
      const show = begun(RUN.id, [90, side, 28]);
      let lowest = Infinity;
      look(show, ({ racer, millis }) => ({ steer: millis === null ? (Math.floor(racer.y / 45) % 2 ? 1 : -1) : 0 }), 9, () => {
        if (show.session.racer.mode !== 'ride') return;
        show.racer.body.places.slice(0, SKI).forEach(({ x, y, z }) => { lowest = Math.min(lowest, z - heightAt(show.place.ground, x, y)); });
      });
      expect(lowest).toBeGreaterThan(0.02);
    }
  });

  it('leans from one side to the other without a snap', () => {
    const show = begun(RUN.id, [90, 0, 26]);
    const { pose, body } = show.racer;
    /** How far the hips are to the right of the feet, as an angle. */
    const leanOf = (): number => {
      const [hips, left, right] = [body.places[at('pelvis')]!, body.places[at('footL')]!, body.places[at('footR')]!];
      const [x, y] = [hips.x - (left.x + right.x) / 2, hips.y - (left.y + right.y) / 2];
      return Math.atan2(x * Math.cos(show.session.racer.heading) - y * Math.sin(show.session.racer.heading), hips.z - pose.z);
    };
    const leans: number[] = [];
    let quickest = 0;
    look(show, ({ steps }) => ({ steer: Math.floor(steps / 90) % 2 ? 1 : -1 }), 2.6, () => {
      leans.push(leanOf());
      quickest = Math.max(quickest, Math.abs(leans.at(-1)! - (leans.at(-2) ?? leans[0]!)));
    });
    expect(Math.max(...leans)).toBeGreaterThan(0.6);
    expect(Math.min(...leans)).toBeLessThan(-0.6);
    expect(quickest).toBeLessThan(0.15);
  });

  it('folds together on the straight, and stands up for a turn', () => {
    const show = begun(RUN.id);
    const high = (): number => show.racer.body.places[at('head')]!.z - heightAt(show.place.ground, show.racer.pose.x, show.racer.pose.y);
    put(show.session, 975, 0, 26);
    look(show, () => ({}), 1.2, () => {});
    const low = high();
    look(show, () => ({ steer: 1 }), 0.6, () => {});
    expect(low).toBeLessThan(1.15);
    expect(high()).toBeGreaterThan(low + 0.1);
  });

  it('tumbles over the snow and not through it, and gets up without a jump of the picture', () => {
    const show = begun(RUN.id, [420, 0, 24]);
    const { racer } = show.session;
    look(show, () => ({ steer: racer.heading < 0.7 ? 1 : 0 }), () => racer.mode === 'fall', () => {});
    let [deepest, jolt] = [0, 0];
    let before = show.racer.body.places.map((place) => ({ ...place }));
    look(show, () => ({}), () => racer.mode === 'ride' && racer.since > 1, () => {
      const { places } = show.racer.body;
      places.slice(0, SKI).forEach((place, i) => {
        deepest = Math.min(deepest, place.z - heightAt(show.place.ground, place.x, place.y));
        jolt = Math.max(jolt, Math.hypot(place.x - before[i]!.x, place.y - before[i]!.y, place.z - before[i]!.z));
      });
      before = places.map((place) => ({ ...place }));
    });
    expect(show.session.tally.falls).toBe(1);
    expect(deepest).toBeGreaterThan(-0.12);
    // 45 metres a second is as fast as anything ever goes.
    expect(jolt).toBeLessThan(0.75);
  });

  it('throws the arms up after a good ride, and not after another one', () => {
    const [glad, calm] = [true, false].map((happy) => {
      const show = begun(RUN.id, [950, 0, 28]);
      look(show, () => ({}), () => show.session.millis !== null, () => {});
      show.happy = happy;
      let high = -Infinity;
      look(show, () => ({}), 2, () => {
        const { places } = show.racer.body;
        high = Math.max(high, Math.min(places[at('handL')]!.z, places[at('handR')]!.z) - places[at('head')]!.z);
      });
      return high;
    });
    expect(glad).toBeGreaterThan(0.15);
    expect(calm).toBeLessThan(-0.1);
  });

  it('writes a clean turn and a place for every bone, ski and pole', () => {
    const show = begun(RUN.id);
    look(show, racerOf(show.place, { lands: null }), 12, () => {
      const { rows } = show.racer.body;
      for (let bone = 0; bone < ALL; bone += 1) {
        for (let row = 0; row < 3; row += 1) {
          const k = bone * ROWS + row * 4;
          expect(Math.abs(Math.hypot(rows[k]!, rows[k + 1]!, rows[k + 2]!) - 1)).toBeLessThan(0.002);
        }
      }
    });
  });

  it('moves the same on slow and fast phones', () => {
    const ways = [1 / 30, 1 / 120].map((dt) => {
      const spring = { at: 0, speed: 0 };
      for (let time = 0; time < 0.5 - 1e-9; time += dt) follow(spring, 1, 9, dt);
      return spring.at;
    });
    expect(ways[0]).toBeCloseTo(ways[1]!, 6);
    expect(ways[0]).toBeGreaterThan(0.9);
    expect(ways[0]).toBeLessThan(1);
  });
});
