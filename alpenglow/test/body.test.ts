import { describe, expect, it } from 'vitest';
import { BOARD, ROWS, follow } from '../src/sim/body';
import { BONES, JOINTS, type Joint } from '../src/sim/bones';
import type { Session } from '../src/sim/session';
import { heightAt } from '../src/world/ground';
import { aim, both, dropped, flips, nobody, play, put, spins, type Thumbs } from './support/ride';

const at = (name: Joint): number => BONES.indexOf(name);
const LIMBS: [Joint, Joint][] = [['armL', 'foreL'], ['foreL', 'handL'], ['armR', 'foreR'], ['foreR', 'handR'], ['thighL', 'shinL'], ['shinL', 'footL'], ['thighR', 'shinR'], ['shinR', 'footR']];
const long = ([a, b]: [Joint, Joint]): number => Math.hypot(JOINTS[a][0] - JOINTS[b][0], JOINTS[a][1] - JOINTS[b][1], JOINTS[a][2] - JOINTS[b][2]);

/** Looks at the body in every picture of a ride. */
function look(session: Session, thumbs: Thumbs, seconds: number, each: () => void): void {
  play(session, (now) => {
    each();
    return thumbs(now);
  }, seconds, 1 / 60);
}

describe('the rider', () => {
  it('has limbs that stay as long as they are, whatever they do', () => {
    for (const stance of [1, -1] as const) {
      const session = dropped('ridge-line', { stance });
      let worst = 0;
      const tricks = both(aim, ({ rider }) => (rider.flight?.kicker === undefined ? {} : rider.flight.kicker % 3 === 0 ? { hold: rider.flight.left > 0.7, slideX: 1 } : flips(1)({ rider } as Session)), spins(1));
      look(session, tricks, 24, () => {
        const { places } = session.body;
        if (session.rider.mode === 'gate') return;
        for (const limb of LIMBS) {
          const [a, b] = [places[at(limb[0])]!, places[at(limb[1])]!];
          worst = Math.max(worst, Math.abs(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) - long(limb)));
        }
      });
      expect(session.tally.tricks.length).toBeGreaterThan(1);
      expect(worst).toBeLessThan(0.012);
    }
  });

  it('stands on the board with both feet, on the snow and over it', () => {
    const session = dropped('first-chair');
    const far: number[] = [];
    look(session, both(aim, flips(1)), 16, () => {
      const { places, board } = session.body;
      for (const foot of ['footL', 'footR'] as const) {
        const place = places[at(foot)]!;
        const { z } = board.turn;
        // How high the ankle is over the board.
        far.push((place.x - board.place.x) * z.x + (place.y - board.place.y) * z.y + (place.z - board.place.z) * z.z);
      }
    });
    expect(Math.max(...far) - Math.min(...far)).toBeLessThan(0.03);
  });

  it('keeps hands, knees and hips over the snow, also low down in a hard turn', () => {
    for (const id of ['spruce-alley', 'glacier-mile']) {
      const session = dropped(id);
      let lowest = Infinity;
      look(session, both(aim, ({ rider }) => ({ hold: rider.flight === null && rider.y % 200 > 120 })), 30, () => {
        if (session.rider.mode !== 'ride') return;
        session.body.places.forEach(({ x, y, z }, i) => {
          // The boots are strapped to a board that stands on its edge, and that one cuts into the snow.
          if (!BONES[i]!.startsWith('foot')) lowest = Math.min(lowest, z - heightAt(session.place.ground, x, y));
        });
      });
      expect(lowest).toBeGreaterThan(-0.05);
    }
  });

  it('rolls from one edge to the other, without a snap', () => {
    const session = dropped('glacier-mile');
    put(session, 90, 0, 22);
    let [quickest, before] = [0, session.pose.edge];
    const edges: number[] = [];
    look(session, ({ time }) => ({ steer: Math.floor(time * 1.4) % 2 ? 1 : -1 }), 5, () => {
      edges.push(session.pose.edge);
      quickest = Math.max(quickest, Math.abs(session.pose.edge - before));
      before = session.pose.edge;
    });
    expect(Math.max(...edges)).toBeGreaterThan(0.6);
    expect(Math.min(...edges)).toBeLessThan(-0.6);
    expect(quickest).toBeLessThan(0.17);
  });

  it('gets a hand to the board for a grab', () => {
    for (const [slide, hand] of [[{ slideX: 1 }, 'handR'], [{ slideX: -1 }, 'handL']] as const) {
      const session = dropped('last-light');
      const kicker = session.place.ground.kickers.find(({ big }) => big === 1)!;
      put(session, kicker.y - 40, 0, 22);
      let nearest = Infinity;
      look(session, both(aim, flips(1, slide)), 8, () => {
        if (session.pose.held < 0.99) return;
        const { places, board } = session.body;
        const { x, y, z } = places[at(hand)]!;
        nearest = Math.min(nearest, Math.hypot(x - board.place.x, y - board.place.y, z - board.place.z));
      });
      expect(session.tally.tricks[0]?.grab).toBeTruthy();
      // The board is 1.5 metres long: a hand on its edge is not far from its middle.
      expect(nearest).toBeLessThan(0.45);
    }
  });

  it('tumbles over the snow and not through it, and gets up without a jump of the picture', () => {
    const session = dropped('first-chair');
    const kicker = session.place.ground.kickers.find(({ big }) => big === 2)!;
    put(session, kicker.y - 40, 0, 22);
    play(session, both(aim, ({ rider }) => ({ hold: rider.flight !== null && rider.flight.left < 1.62, slideY: -1 })), ({ rider }) => rider.mode === 'fall');
    let [deepest, jolt] = [0, 0];
    let before = session.body.places.map((place) => ({ ...place }));
    look(session, nobody, 3.5, () => {
      const { places } = session.body;
      places.forEach((place, i) => {
        deepest = Math.min(deepest, place.z - heightAt(session.place.ground, place.x, place.y));
        jolt = Math.max(jolt, Math.hypot(place.x - before[i]!.x, place.y - before[i]!.y, place.z - before[i]!.z));
      });
      before = places.map((place) => ({ ...place }));
    });
    expect(session.rider.mode).toBe('ride');
    expect(deepest).toBeGreaterThan(-0.12);
    // 40 metres a second is as fast as anything ever goes.
    expect(jolt).toBeLessThan(0.8);
  });

  it('writes a clean turn and a place for every bone', () => {
    const session = dropped('first-chair');
    look(session, both(aim, flips(1)), 12, () => {
      const { rows } = session.body;
      for (let bone = 0; bone <= BOARD; bone += 1) {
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
