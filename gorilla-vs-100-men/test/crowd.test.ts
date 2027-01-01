/** The hundred men: nobody floats, stands in another man, or leaves the clearing. */
import { describe, expect, it } from 'vitest';
import { CLEARING, DO, DRAWN, MEN } from '../src/sim/crowd';
import { player, sleeper } from './bots';
import { arena, book, byBot, freshBattle, play, wished } from './stuff';

const state = new Float32Array(MEN * DRAWN);
const loose = new Float32Array(MEN * 48 * 4);

describe('the men', () => {
  it('can always be drawn', () => {
    const battle = freshBattle(6);
    battle.fight();
    let turns = 0;
    play(battle, byBot(battle, player(6)), () => battle.stage !== 'fight' && battle.since > 3, () => {
      turns += 1;
      battle.crowd.draw(state, loose);
      if (turns % 15) return;
      expect(state.every(Number.isFinite) && loose.every(Number.isFinite)).toBe(true);
      for (let i = 0; i < MEN; i += 1) {
        const [x, y, z, size] = state.subarray(i * DRAWN, i * DRAWN + 4);
        expect(size).toBeGreaterThan(0.8);
        expect(size).toBeLessThan(1.3);
        // A man on his feet has his feet on the ground. Of a falling one it is the middle, and a fist may press that into the mud.
        expect(y).toBeGreaterThan(battle.crowd.doing[i] === DO.held ? -0.35 : -0.05);
        expect(y).toBeLessThan(7);
        expect(Math.hypot(x!, z!)).toBeLessThan(40);
        for (const row of state.subarray(i * DRAWN + 8, i * DRAWN + 10)) {
          expect(row).toBeGreaterThanOrEqual(0);
          expect(row).toBeLessThanOrEqual(book.rows - 1);
        }
        expect(state[i * DRAWN + 10]).toBeGreaterThanOrEqual(0);
        expect(state[i * DRAWN + 10]).toBeLessThanOrEqual(1);
      }
    });
    expect(battle.stage).toBe('won');
  });

  it('lie on the ground in the end, and not in it', () => {
    const battle = freshBattle(5);
    battle.fight();
    play(battle, byBot(battle, player(5)), () => battle.stage !== 'fight' && battle.since > 6);
    battle.crowd.draw(state, loose);
    const { at } = battle.crowd.tumble;
    for (let i = 0; i < MEN; i += 1) {
      expect(battle.crowd.doing[i]).toBe(DO.out);
      const heights = Array.from({ length: 13 }, (_, k) => at[i * 39 + k * 3 + 1]!);
      expect(Math.min(...heights)).toBeGreaterThan(-0.06);
      // They may lie on each other, but nobody sits or hangs in the air.
      expect(heights.reduce((sum, one) => sum + one, 0) / 13).toBeLessThan(0.75);
    }
  });

  it('do not stand in each other', () => {
    const battle = freshBattle(8);
    battle.fight();
    play(battle, byBot(battle, sleeper()), 16);
    const { crowd } = battle;
    const feet = Array.from({ length: MEN }, (_, i) => i).filter((i) => crowd.doing[i] === DO.stand || crowd.doing[i] === DO.strike || crowd.doing[i] === DO.rush);
    expect(feet.length).toBeGreaterThan(70);
    let close = 0;
    feet.forEach((a, k) => {
      for (const b of feet.slice(k + 1)) close += Math.hypot(crowd.x[a]! - crowd.x[b]!, crowd.z[a]! - crowd.z[b]!) < 0.4 ? 1 : 0;
    });
    expect(close).toBeLessThan(4);
    for (const man of feet) expect(Math.hypot(crowd.x[man]!, crowd.z[man]!)).toBeLessThanOrEqual(CLEARING + 0.1);
  });

  it('get up again when a blow was not enough', () => {
    const battle = arena([[0, 1.9]]);
    battle.crowd.life[0] = 2.4;
    play(battle, (wish) => void (wish.swipe = battle.time < 0.05), 0.5);
    expect(battle.crowd.doing[0]).toBe(DO.fall);
    expect(battle.crowd.life[0]).toBeLessThan(2.4);
    // He himself goes away, so that nothing else happens to that man.
    let up = 0;
    play(battle, wished({ z: -1 }), 9, () => void (up = Math.max(up, battle.crowd.stands(0) ? battle.time : 0)));
    expect(up).toBeGreaterThan(1);
    expect(battle.crowd.left).toBe(MEN);
  });

  it('come from all sides, more and more of them at once', () => {
    const battle = freshBattle(2);
    battle.fight();
    const near = { early: 0, late: 0 };
    play(battle, byBot(battle, sleeper()), 20, () => {
      battle.gorilla.health = 1;
      if (battle.time > 4 && battle.time < 8) near.early = Math.max(near.early, battle.crowd.near);
      if (battle.time > 14) near.late = Math.max(near.late, battle.crowd.near);
    });
    expect(near.early).toBeGreaterThan(3);
    expect(near.late).toBeGreaterThan(near.early);
  });
});
