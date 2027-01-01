/** What each of his blows does. */
import { describe, expect, it } from 'vitest';
import { CLEARING, DO, MEN } from '../src/sim/crowd';
import { EVENT } from '../src/sim/events';
import { RULES } from '../src/sim/rules';
import { holder } from './bots';
import { arena, byBot, freshBattle, play, wished } from './stuff';

const fallen = (doing: number | undefined): boolean => doing === DO.fall || doing === DO.lie || doing === DO.out || doing === DO.rise;

describe('his blows', () => {
  it('sweep away who stands before him, and nobody who is far off', () => {
    const battle = arena([[0, 1.9], [0.7, 1.8], [0, 9]]);
    play(battle, wished({ swipe: true }), 0.5);
    const { doing } = battle.crowd;
    expect(fallen(doing[0]) && fallen(doing[1])).toBe(true);
    expect(fallen(doing[2])).toBe(false);
  });

  it('throw down everybody around him when he slams the ground', () => {
    const near: [number, number][] = [[0, 2], [2, 0.6], [-2, 0.8], [0.4, 3.6], [2.4, 2.4]];
    const battle = arena([...near, [0, 10]]);
    play(battle, (wish) => void (wish.slam = battle.time < 0.05), RULES.slam.hit + 0.15);
    near.forEach((_, i) => expect(fallen(battle.crowd.doing[i])).toBe(true));
    expect(fallen(battle.crowd.doing[near.length])).toBe(false);
    // It takes a while until he can do it again.
    expect(battle.gorilla.slamRest).toBeGreaterThan(RULES.slam.rest / 2);
  });

  it('grab a man, and throw him into the others', () => {
    // Whether they stand close by or far away, and also when he looks the other way.
    for (const ahead of [5, 9, 12, -8]) {
      const battle = arena([[0, 1.7], [0, ahead], [0.6, ahead + 0.5], [-0.6, ahead + 0.2], [0.1, ahead + 1], [1.2, ahead]]);
      play(battle, (wish) => void (wish.grab = battle.time < 0.05), RULES.grab.next + 0.1);
      expect(battle.gorilla.held).toBe(0);
      expect(battle.crowd.doing[0]).toBe(DO.held);
      let hurled = 0;
      const hit = new Set<number>();
      const begun = battle.time;
      play(battle, (wish) => void (wish.grab = battle.time < begun + 0.05), 1.3, () => {
        battle.events.read((kind) => void (hurled += kind === EVENT.hurl ? 1 : 0));
        for (const man of [1, 2, 3, 4, 5]) if (fallen(battle.crowd.doing[man])) hit.add(man);
      });
      expect(hurled).toBe(1);
      expect(battle.gorilla.held).toBe(-1);
      // Where he comes down they fall too.
      expect(hit.size).toBeGreaterThan(0);
    }
  });

  it('throw only when the button is pressed once more', () => {
    const battle = arena([[0, 1.7], [0, 6], [0.4, 6.2]]);
    // A thumb stays on a button for a moment, or for longer.
    play(battle, (wish) => void (wish.grab = battle.time < 1.5), 2);
    expect(battle.gorilla.held).toBe(0);
    play(battle, (wish) => void (wish.grab = battle.time < 2.1), 1.5);
    expect(battle.gorilla.held).toBe(-1);
  });

  it('carry him a long way through them when he charges', () => {
    const battle = arena([[0, 4], [0.3, 6], [5, 5]]);
    play(battle, (wish) => void (wish.charge = battle.time < 0.05), RULES.charge.seconds + 0.1);
    expect(battle.gorilla.z).toBeGreaterThan(7);
    expect(fallen(battle.crowd.doing[0]) && fallen(battle.crowd.doing[1])).toBe(true);
    expect(fallen(battle.crowd.doing[2])).toBe(false);
  });

  it('do not get lost while the large button is down', () => {
    for (const name of ['slam', 'grab', 'charge'] as const) {
      const battle = arena([[0, 1.9], [0.8, 1.7]]);
      const seen = new Set<string>();
      play(battle, (wish) => {
        wish.swipe = true;
        wish[name] = battle.time > 0.6 && battle.time < 0.65;
      }, 1.4, () => seen.add(battle.gorilla.act));
      expect([...seen]).toContain(name);
      expect([...seen].some((act) => act.startsWith('swipe'))).toBe(true);
    }
  });
});

describe('his rage', () => {
  it('needs all of his anger', () => {
    const battle = arena([[0, 3]]);
    battle.gorilla.anger = 0.9;
    play(battle, wished({ roar: true }), 0.5);
    expect(battle.gorilla.act).not.toBe('roar');
    expect(battle.gorilla.rage).toBe(0);
  });

  it('scares them, heals him and makes him wild', () => {
    const battle = arena([[0, 3], [2, 3]]);
    Object.assign(battle.gorilla, { anger: 1, health: 0.5 });
    play(battle, (wish) => void (wish.roar = battle.time < 0.05), RULES.roar.next + 0.2);
    expect(battle.gorilla.rage).toBeGreaterThan(RULES.roar.seconds - 2);
    expect(battle.gorilla.health).toBeGreaterThan(0.5 + RULES.roar.heals * 0.7);
    expect(battle.gorilla.anger).toBeLessThan(0.2);
    for (const man of [0, 1]) expect([DO.flee, DO.cower, DO.fall, DO.lie, DO.rise, DO.out]).toContain(battle.crowd.doing[man]);
  });
});

describe('under the heap', () => {
  it('gets free when the player taps, and throws them all off', () => {
    const battle = freshBattle(2);
    battle.fight();
    play(battle, byBot(battle, holder()), () => battle.gorilla.act === 'buried' || battle.stage !== 'fight');
    expect(battle.gorilla.act).toBe('buried');
    const { left } = battle.crowd;
    let taps = 0;
    play(battle, () => {
      if (battle.gorilla.act !== 'buried' || Math.floor(battle.gorilla.time * 7) < taps) return;
      battle.gorilla.tug();
      taps += 1;
    }, () => battle.gorilla.act !== 'buried');
    expect(battle.gorilla.act).toBe('burst');
    // A few seconds of tapping, and not a whole minute.
    expect(taps).toBeGreaterThan(4);
    expect(taps).toBeLessThan(45);
    // First he rises slowly, then they fly.
    play(battle, wished(), 1.3);
    expect(battle.crowd.clinging).toBeLessThanOrEqual(1);
    expect(battle.crowd.left).toBeLessThan(left);
  });

  it('costs life when the player does nothing', () => {
    const battle = freshBattle(2);
    battle.fight();
    play(battle, byBot(battle, holder()), () => battle.gorilla.act === 'buried' || battle.stage !== 'fight');
    const { health } = battle.gorilla;
    play(battle, wished(), 1.5);
    expect(battle.gorilla.health).toBeLessThan(health - 0.02);
  });
});

it('stays in the clearing, wherever he runs', () => {
  for (const way of [0, 1, 2.3, 4, 5.5]) {
    const battle = freshBattle(1);
    battle.fight();
    // Nobody is in his way.
    battle.crowd.x.fill(0);
    battle.crowd.z.fill(0);
    battle.gorilla.health = 1;
    play(battle, (wish) => Object.assign(wish, { x: Math.sin(way), z: Math.cos(way), charge: battle.time > 1 }), 7, () => (battle.gorilla.health = 1));
    const far = Math.hypot(battle.gorilla.x, battle.gorilla.z);
    expect(far).toBeGreaterThan(CLEARING * 0.6);
    expect(far).toBeLessThanOrEqual(CLEARING + 0.5);
    expect(battle.crowd.left).toBeLessThanOrEqual(MEN);
  }
});
