/** Whole fights, played by bots: the game can be won and lost, and nobody gets lost in it. */
import { describe, expect, it } from 'vitest';
import { knockedOut, type Battle } from '../src/sim/battle';
import { DO, MEN } from '../src/sim/crowd';
import { EVENT } from '../src/sim/events';
import { beginner, holder, masher, player, sleeper, type Bot } from './bots';
import { FRAME, byBot, freshBattle, play, wished } from './stuff';

const fight = (bot: (seed: number) => Bot, seed: number, each?: (battle: Battle) => void): Battle => {
  const battle = freshBattle(seed);
  battle.fight();
  play(battle, byBot(battle, bot(seed)), () => battle.stage !== 'fight', () => each?.(battle));
  return battle;
};
const fights = (bot: (seed: number) => Bot, count: number) => {
  const all = Array.from({ length: count }, (_, i) => fight(bot, i + 1));
  const mean = (of: (battle: Battle) => number): number => all.reduce((sum, one) => sum + of(one), 0) / count;
  return { won: all.filter(({ stage }) => stage === 'won').length, out: mean(knockedOut), time: mean(({ time }) => time) };
};

describe('how hard it is', () => {
  it('is won by somebody who knows what the buttons are for', () => {
    const { won, time } = fights(player, 6);
    expect(won).toBeGreaterThanOrEqual(5);
    expect(time).toBeGreaterThan(55);
    expect(time).toBeLessThan(150);
  });

  it('needs more than the large button', () => {
    const { won, out } = fights(masher, 6);
    expect(won).toBeLessThanOrEqual(4);
    expect(out).toBeGreaterThan(60);
  });

  it('is fun the first time too: more than half of them fall', () => {
    expect(fights(beginner, 6).out).toBeGreaterThan(65);
  });

  it('is lost by who stands still, and quickly by who does nothing', () => {
    const still = fights(() => holder(), 4);
    expect(still.won).toBe(0);
    expect(still.out).toBeLessThan(85);
    const asleep = fights(() => sleeper(), 2);
    expect(asleep).toMatchObject({ won: 0, out: 0 });
    expect(asleep.time).toBeLessThan(75);
  });
});

describe('a fight', () => {
  it('counts every man once', () => {
    const outs: number[] = [];
    let [before, told] = [MEN, 0];
    const battle = freshBattle(4);
    battle.fight();
    play(battle, byBot(battle, player(4)), () => battle.stage !== 'fight' && battle.since > 1, () => {
      const { crowd } = battle;
      battle.events.read((kind) => void (told += kind === EVENT.out ? 1 : 0));
      expect(crowd.left).toBeLessThanOrEqual(before);
      if (crowd.left < before) outs.push(before - crowd.left);
      before = crowd.left;
      const gone = crowd.life.reduce((sum, life) => sum + (life <= 0 ? 1 : 0), 0);
      expect(crowd.left).toBe(MEN - gone);
    });
    expect(battle.stage).toBe('won');
    expect(battle.crowd.left).toBe(0);
    expect(told).toBe(MEN);
    // Some blows are good for more than one.
    expect(Math.max(...outs)).toBeGreaterThan(2);
  });

  it('is the same again with the same seed and the same thumbs, also when another one was before it', () => {
    const marks = (battle: Battle): number[] => {
      battle.gather(9);
      battle.fight();
      const list: number[] = [];
      let time = 0;
      play(battle, byBot(battle, masher(9)), 25, () => {
        time += FRAME;
        if (time % 1 < FRAME) list.push(battle.crowd.left, battle.gorilla.health, battle.gorilla.x, battle.gorilla.z, battle.crowd.x[17]!);
      });
      return list;
    };
    const used = fight(player, 2);
    expect(marks(used)).toEqual(marks(freshBattle(1)));
  });

  it('stands still while it waits, and hurts nobody then', () => {
    const battle = freshBattle(3);
    play(battle, wished({ swipe: true, slam: true, x: 1 }), 12);
    expect(battle.stage).toBe('wait');
    expect(battle.gorilla.health).toBe(1);
    expect(battle.crowd.left).toBe(MEN);
    expect(Math.hypot(battle.gorilla.x, battle.gorilla.z)).toBeLessThan(0.5);
  });

  it('ends with his triumph, in slow motion for a moment only', () => {
    const battle = fight(player, 3);
    expect(battle.stage).toBe('won');
    let slowest = 1;
    play(battle, wished(), 1.4, () => void (slowest = Math.min(slowest, battle.pace)));
    expect(slowest).toBeLessThan(0.5);
    play(battle, wished(), 1.2);
    expect(battle.gorilla.act).toBe('triumph');
    expect(battle.pace).toBeCloseTo(1, 1);
    play(battle, wished(), 20);
    expect(battle.stage).toBe('won');
  });

  it('ends with cheers when they have won, and he stays down', () => {
    const battle = fight(() => holder(), 2);
    expect(battle.stage).toBe('lost');
    expect(battle.gorilla.held).toBe(-1);
    play(battle, wished({ swipe: true }), 6);
    // Who was still on the ground gets up, and joins in.
    const standing = [...battle.crowd.doing].filter((doing) => doing !== DO.out);
    expect(standing.length).toBeGreaterThan(15);
    expect(standing.every((doing) => doing === DO.cheer)).toBe(true);
    expect(battle.gorilla.act).toBe('fall');
    expect(battle.gorilla.health).toBe(0);
  });
});
