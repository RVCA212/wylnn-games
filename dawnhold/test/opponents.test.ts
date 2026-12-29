import { describe, expect, it } from 'vitest';
import { createAi, type AiLevel } from '../src/sim/ai';
import { TICK_RATE } from '../src/sim/defs';
import { GRASS, generateMap, mapSizeFor } from '../src/sim/map';
import { loadMatch, saveMatch } from '../src/sim/save';
import { step } from '../src/sim/step';
import { createVision, updateVision } from '../src/sim/vision';
import { createWorld, standing, type World } from '../src/sim/world';
import { advance, createSession } from '../src/ui/session';
import { holdOf, run, settlersOf } from './helpers';

/** A match as the title screen starts it: a person and this many computer opponents. */
function matchWith(opponents: number, level: AiLevel = 'normal', seed = 7): World {
  return createWorld({ seed, ai: [null, ...new Array<AiLevel>(opponents).fill(level)] }, createAi);
}

const minutes = (value: number) => Math.round(value * 60 * TICK_RATE);

describe('the number of opponents', () => {
  it('decides how large the map is', () => {
    expect([1, 2, 3].map((opponents) => matchWith(opponents).size)).toEqual([64, 80, 96]);
  });

  it.each([1, 2, 3])('gives each clan a hold, settlers and resources (%i)', (opponents) => {
    const world = matchWith(opponents);
    expect(world.players).toHaveLength(opponents + 1);
    expect(world.ai.map((ai) => ai !== null)).toEqual([false, ...new Array(opponents).fill(true)]);
    for (const { id, resources, pop } of world.players) {
      expect(holdOf(world, id)).toBeDefined();
      expect(settlersOf(world, id)).toHaveLength(4);
      expect(pop).toBe(4);
      expect(resources).toEqual({ food: 200, wood: 200, ore: 0 });
    }
  });
});

describe('the map for more than two clans', () => {
  it.each([
    [3, 1],
    [3, 2026],
    [4, 1],
    [4, 2026],
  ])('is the same land seen from every corner (%i clans, seed %i)', (clans, seed) => {
    const { size, terrain, amount, bases } = generateMap(seed, mapSizeFor(clans), clans);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const turned = x * size + (size - 1 - y);
        expect(terrain[turned]).toBe(terrain[y * size + x]);
        expect(amount[turned]).toBe(amount[y * size + x]);
      }
    }
    expect(bases).toHaveLength(clans);
    expect(new Set(bases.map((base) => `${base.x < size / 2} ${base.y < size / 2}`)).size).toBe(clans);
    for (const base of bases) expect(terrain[base.y * size + base.x]).toBe(GRASS);
  });
});

describe('a clan that loses its hold', () => {
  it('is out with all it has, and the match goes on', () => {
    const world = matchWith(2);
    holdOf(world, 1).hp = 0;
    const events = run(world, 2);
    expect(events).toContainEqual({ type: 'fallen', owner: 1 });
    expect(world.winner).toBe(-1);
    expect(standing(world)).toEqual([0, 2]);
    expect(world.units.some((unit) => unit.owner === 1)).toBe(false);
    expect(world.buildings.some((building) => building.owner === 1)).toBe(false);

    holdOf(world, 2).hp = 0;
    expect(run(world, 1)).toContainEqual({ type: 'over', winner: 0 });
    expect(world.winner).toBe(0);
  });

  it('ends the match when it is the clan of the player', () => {
    const world = matchWith(3);
    holdOf(world, 0).hp = 0;
    const events = run(world, 1);
    expect(events.map((event) => event.type)).toContain('over');
    expect(world.winner).toBeGreaterThan(0);
  });

  it('is named in a message', () => {
    const world = matchWith(3);
    const session = createSession(world, null, () => {});
    holdOf(world, 3).hp = 0;
    advance(session, 1 / TICK_RATE);
    expect(session.toasts.map((toast) => toast.text)).toContain('The Flame clan has fallen');
  });
});

describe('several computer opponents', () => {
  it('fight each other until one clan is left', () => {
    const world = createWorld({ seed: 1001, ai: ['hard', 'easy', 'easy', 'normal'] }, createAi);
    const fallen = new Set<number>();
    while (world.winner === -1 && world.tick < minutes(60)) {
      for (const event of step(world)) if (event.type === 'fallen') fallen.add(event.owner);
    }
    expect(world.winner).not.toBe(-1);
    expect(standing(world)).toEqual([world.winner]);
    expect(fallen.size).toBeGreaterThanOrEqual(2);
  });

  it('look for another target when the clan they attack is gone', () => {
    const world = matchWith(2);
    for (const settler of settlersOf(world, 1).slice(0, 2)) settler.type = 'warden';
    const ai = world.ai[1]!;
    Object.assign(ai, { attacking: true, foe: 2, attackAt: 1 });
    holdOf(world, 2).hp = 0;
    // The person is the only rival left, so the next attack is on them.
    world.tick = minutes(10);
    ai.nextThink = world.tick + 5;
    for (let i = 0; i < minutes(1) && ai.foe === 2 && world.winner === -1; i += 1) step(world);
    expect(ai.foe).toBe(0);
    expect(ai.attacking).toBe(true);
  });
});

describe('saving a match with several opponents', () => {
  it('brings all clans back', () => {
    const world = matchWith(3);
    const vision = createVision(world.size);
    run(world, minutes(2));
    updateVision(world, 0, vision);
    const copy = loadMatch(JSON.parse(JSON.stringify(saveMatch(world, vision))))!.world;
    expect(copy.size).toBe(96);
    expect(copy.players).toEqual(world.players);
    expect(copy.ai).toEqual(world.ai);
    expect(copy.bases).toEqual(world.bases);
    run(copy, minutes(1));
    for (const id of [1, 2, 3] as const) expect(copy.players[id].stats.gathered).toBeGreaterThan(world.players[id].stats.gathered);
  });

  it('refuses a match whose clans do not add up', () => {
    const world = matchWith(2);
    const saved = JSON.parse(JSON.stringify(saveMatch(world, createVision(world.size))));
    expect(loadMatch(saved)).not.toBeNull();
    expect(loadMatch({ ...saved, players: saved.players.slice(0, 1) })).toBeNull();
    expect(loadMatch({ ...saved, bases: saved.bases.slice(0, 2) })).toBeNull();
    expect(loadMatch({ ...saved, ai: saved.ai.slice(0, 2) })).toBeNull();
  });
});
