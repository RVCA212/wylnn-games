import { createAi, type AiLevel } from '../src/sim/ai';
import { GRASS } from '../src/sim/map';
import { step } from '../src/sim/step';
import { createWorld, index, type GameEvent, type World } from '../src/sim/world';

export function newWorld(seed = 7, ai: ReadonlyArray<AiLevel | null> = [null, null], size = 48): World {
  return createWorld({ seed, size, ai }, createAi);
}

/** A world without water, trees, berries or ore: only the two holds and their settlers. */
export function flatWorld(size = 32): World {
  const world = newWorld(1, [null, null], size);
  world.terrain.fill(GRASS);
  world.amount.fill(0);
  index(world);
  return world;
}

export function run(world: World, ticks: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < ticks && world.winner === -1; i += 1) events.push(...step(world));
  return events;
}

export const settlersOf = (world: World, owner: number) => world.units.filter((unit) => unit.owner === owner && unit.type === 'settler');
export const holdOf = (world: World, owner: number) => world.buildings.find((building) => building.owner === owner && building.type === 'hold')!;
