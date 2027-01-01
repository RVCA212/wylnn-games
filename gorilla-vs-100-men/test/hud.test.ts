import { describe, expect, it } from 'vitest';
import { MEN } from '../src/sim/crowd';
import { EVENT } from '../src/sim/events';
import { createHud, resetHud, say, stepHud, tellHud, type Hud } from '../src/ui/hud';
import { holder } from './bots';
import { FRAME, byBot, freshBattle, play, wished } from './stuff';

const step = (hud: Hud, battle = freshBattle(1), seconds = FRAME): void => {
  for (let time = 0; time < seconds - 1e-9; time += FRAME) stepHud(hud, battle, FRAME);
};

describe('the hints', () => {
  it('come one after the other, each until it is done', () => {
    const battle = freshBattle(1);
    const hud = createHud();
    resetHud(hud, true);
    battle.fight();
    step(hud, battle, 1);
    expect(hud.hint).toBeNull();
    battle.time = 2;
    step(hud, battle);
    expect(hud.hint).toMatchObject({ text: 'Drag the stick to run', button: null });
    battle.gorilla.speed = 5;
    step(hud, battle);
    battle.gorilla.speed = 0;
    const seen: (string | null)[] = [];
    for (const [kind, times] of [[EVENT.swing, 4], [EVENT.slam, 1], [EVENT.hurl, 1], [EVENT.charge, 1]] as const) {
      step(hud, battle);
      seen.push(hud.hint?.button ?? null);
      // What is asked for later does not count yet.
      if (kind !== EVENT.charge) tellHud(hud, EVENT.charge, 1);
      for (let i = 1; i < times; i += 1) tellHud(hud, kind, 1);
      step(hud, battle);
      if (times > 1) expect(hud.hint?.button).toBe(seen.at(-1));
      tellHud(hud, kind, 1);
    }
    expect(seen).toEqual(['swipe', 'slam', 'grab', 'charge']);
    step(hud, battle);
    expect(hud.hint).toBeNull();
    // The roar has its own, when he can do it for the first time.
    battle.gorilla.anger = 1;
    step(hud, battle);
    expect(hud.hint?.button).toBe('roar');
    Object.assign(battle.gorilla, { anger: 0, rage: 5 });
    step(hud, battle);
    Object.assign(battle.gorilla, { anger: 1, rage: 0 });
    step(hud, battle);
    expect(hud.hint).toBeNull();
  });

  it('do not come to who knows the game, nor while the men hold him down', () => {
    const battle = freshBattle(1);
    const hud = createHud();
    resetHud(hud, false);
    battle.fight();
    battle.time = 5;
    battle.gorilla.anger = 1;
    step(hud, battle, 0.5);
    expect(hud.hint).toBeNull();
    resetHud(hud, true);
    step(hud, battle);
    expect(hud.hint).not.toBeNull();
    battle.gorilla.act = 'buried';
    step(hud, battle, 0.5);
    expect(hud.hint).toBeNull();
    expect(hud.prompt).toBeGreaterThan(0.9);
  });
});

describe('the numbers', () => {
  it('count who goes out in a row, for a moment', () => {
    const hud = createHud();
    for (let i = 0; i < 3; i += 1) {
      tellHud(hud, EVENT.out, 0);
      step(hud, undefined, 0.5);
    }
    expect(hud.row).toBe(3);
    step(hud, undefined, 1.5);
    expect(hud.rowFor).toBe(0);
    tellHud(hud, EVENT.out, 0);
    expect(hud.row).toBe(1);
  });

  it('follow the fight, with what was lost behind them for a while', () => {
    const battle = freshBattle(2);
    const hud = createHud();
    resetHud(hud, false);
    battle.fight();
    let gap = 0;
    play(battle, byBot(battle, holder()), () => battle.stage !== 'fight' && battle.since > 3, () => {
      battle.events.read((kind, _x, _y, _z, much) => tellHud(hud, kind, much));
      stepHud(hud, battle, FRAME);
      expect(hud.men).toBe(battle.crowd.left);
      expect(hud.menLate).toBeGreaterThanOrEqual(hud.men);
      expect(hud.late).toBeGreaterThanOrEqual(hud.health);
      expect(Math.abs(hud.health - battle.gorilla.health)).toBeLessThan(0.15);
      gap = Math.max(gap, hud.menLate - hud.men);
      for (const share of [hud.health, hud.late, hud.flash, hud.hurt, hud.prompt, hud.hit, hud.free, hud.shown]) {
        expect(share).toBeGreaterThanOrEqual(0);
        expect(share).toBeLessThanOrEqual(1);
      }
    });
    expect(gap).toBeGreaterThan(1);
    expect(hud.health).toBeCloseTo(0, 2);
    // The glass goes when the fight is over.
    expect(hud.shown).toBeLessThan(0.05);
  });

  it('are full again for a new fight', () => {
    const battle = freshBattle(3);
    const hud = createHud();
    battle.fight();
    play(battle, wished({ swipe: true }), 20, () => stepHud(hud, battle, FRAME));
    resetHud(hud, false);
    expect(hud).toMatchObject({ health: 1, late: 1, men: MEN, menLate: MEN, hurt: 0, row: 0, banner: null, hint: null });
  });
});

it('says something for as long as it should', () => {
  const hud = createHud();
  say(hud, 'FIGHT!', 1.5);
  step(hud, undefined, 1.4);
  expect(hud.banner?.text).toBe('FIGHT!');
  step(hud, undefined, 0.2);
  expect(hud.banner).toBeNull();
});
