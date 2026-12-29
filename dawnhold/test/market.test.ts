import { describe, expect, it } from 'vitest';
import { issue, type Command } from '../src/sim/commands';
import { RESOURCES, TICK_RATE, TRADE, type Resource } from '../src/sim/defs';
import { loadMatch, saveMatch } from '../src/sim/save';
import { createVision } from '../src/sim/vision';
import { addBuilding, tradeReturn, type PlayerId, type World } from '../src/sim/world';
import { buildHud } from '../src/ui/hudModel';
import { act, createSession } from '../src/ui/session';
import { flatWorld, holdOf, newWorld, run } from './helpers';

function withMarkets(): { world: World; trade: (owner: PlayerId, give: Resource, get: Resource) => ReturnType<typeof issue> } {
  const world = flatWorld();
  const markets = ([0, 1] as const).map((id) => {
    const hold = holdOf(world, id);
    world.players[id].resources = { food: 1000, wood: 1000, ore: 1000 };
    return addBuilding(world, id, 'market', hold.tx + (id === 0 ? 5 : -5), hold.ty, true);
  });
  return { world, trade: (owner, give, get) => issue(world, owner, { type: 'trade', buildingId: markets[owner]!.id, give, get }) };
}

describe('the market', () => {
  it('belongs to the second era', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const place: Command = { type: 'place', unitIds: [], building: 'market', tx: hold.tx + 6, ty: hold.ty };
    expect(issue(world, 0, place)).toEqual({ ok: false, why: 'era' });
    world.players[0].era = 1;
    expect(issue(world, 0, place).ok).toBe(true);
  });

  it('gives some of one resource for a lot of another', () => {
    const { world, trade } = withMarkets();
    const me = world.players[0];
    expect(trade(0, 'wood', 'ore').ok).toBe(true);
    expect(me.resources).toEqual({ food: 1000, wood: 900, ore: 1042 });
    // The second lot brings less.
    expect(trade(0, 'wood', 'ore').ok).toBe(true);
    expect(me.resources).toEqual({ food: 1000, wood: 800, ore: 1082 });
  });

  it('refuses without the goods, two resources or a finished market of one’s own, and takes nothing', () => {
    const { world, trade } = withMarkets();
    const me = world.players[0];
    me.resources.ore = TRADE.lot - 1;
    expect(trade(0, 'ore', 'wood')).toEqual({ ok: false, why: 'resources' });
    expect(trade(0, 'wood', 'wood')).toEqual({ ok: false, why: 'invalid' });

    const hold = holdOf(world, 0);
    const site = addBuilding(world, 0, 'market', hold.tx, hold.ty - 6, false);
    const theirs = world.buildings.find((building) => building.owner === 1 && building.type === 'market')!;
    for (const id of [site.id, theirs.id, hold.id]) {
      expect(issue(world, 0, { type: 'trade', buildingId: id, give: 'wood', get: 'ore' })).toEqual({ ok: false, why: 'invalid' });
    }
    expect(me.resources).toEqual({ food: 1000, wood: 1000, ore: 99 });
    expect(world.prices).toEqual(TRADE.prices);
  });

  it('moves the prices for both clans, and lets them drift back', () => {
    const { world, trade } = withMarkets();
    const before = tradeReturn(world, 'wood', 'ore');
    trade(1, 'wood', 'ore');
    trade(1, 'wood', 'ore');
    expect(tradeReturn(world, 'wood', 'ore')).toBeLessThan(before);
    expect(world.prices).toEqual({ food: 100, wood: 94, ore: 136 });

    run(world, 3 * TRADE.driftTicks);
    expect(world.prices).toEqual({ food: 100, wood: 97, ore: 133 });
    run(world, 10 * TRADE.driftTicks);
    expect(world.prices).toEqual(TRADE.prices);
  });

  it('never makes more out of trading there and back', () => {
    for (const give of RESOURCES) {
      for (const get of RESOURCES) {
        if (give === get) continue;
        for (let lots = 1; lots <= 100; lots += 1) {
          const { world, trade } = withMarkets();
          const me = world.players[0];
          me.resources = { food: 0, wood: 0, ore: 0, [give]: 10000 };
          for (let i = 0; i < lots; i += 1) trade(0, give, get);
          while (trade(0, get, give).ok);
          expect(me.resources[give] + me.resources[get], `${lots} lots of ${give} for ${get}`).toBeLessThan(10000);
        }
      }
    }
  });

  it('is saved, and a match from before there were markets can go on', () => {
    const { world, trade } = withMarkets();
    trade(0, 'wood', 'ore');
    const saved = JSON.parse(JSON.stringify(saveMatch(world, createVision(world.size))));
    expect(loadMatch(saved)!.world.prices).toEqual(world.prices);

    delete saved.prices;
    expect(loadMatch(saved)!.world.prices).toEqual(TRADE.prices);
  });

  it('shows what comes back on the buttons and trades when they are pressed', () => {
    const { world } = withMarkets();
    const session = createSession(world, null, () => {});
    session.selectedBuilding = world.buildings.find((building) => building.owner === 0 && building.type === 'market')!.id;
    const button = (key: string) => buildHud(session).buttons.find((entry) => entry.key === key);

    expect(buildHud(session).buttons.map((entry) => entry.key)).toEqual([
      'trade-wood-food', 'trade-food-wood', 'trade-food-ore',
      'trade-ore-food', 'trade-ore-wood', 'trade-wood-ore',
      'demolish',
    ]);
    expect(button('trade-wood-ore')).toMatchObject({ label: 'Get 42 ore', note: 'for 100 wood', dim: false });
    act(session, { type: 'trade', give: 'wood', get: 'ore' });
    expect(buildHud(session).resources).toEqual({ food: 1000, wood: 900, ore: 1042 });
    expect(button('trade-wood-ore')).toMatchObject({ label: 'Get 40 ore' });

    world.players[0].resources.wood = 99;
    expect(button('trade-wood-ore')).toMatchObject({ dim: true });
    act(session, { type: 'trade', give: 'wood', get: 'ore' });
    expect(session.toasts.map((toast) => toast.text)).toEqual(['Not enough wood']);
  });

  it('is built and used by the computer opponent', () => {
    const world = newWorld(3, [null, 'normal'], 64);
    let trades = 0;
    let before = { ...world.prices };
    for (let i = 0; i < 15 * 60 * TICK_RATE && world.winner === -1; i += 1) {
      run(world, 1);
      // Drift moves a price by 1; only a trade moves one further.
      if (RESOURCES.some((resource) => Math.abs(world.prices[resource] - before[resource]) > 1)) trades += 1;
      before = { ...world.prices };
    }
    expect(world.buildings.some((building) => building.owner === 1 && building.type === 'market')).toBe(true);
    expect(trades).toBeGreaterThan(0);
  });
});
