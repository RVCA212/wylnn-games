import { describe, expect, it } from 'vitest';
import { TICK_RATE } from '../src/sim/defs';
import { TREE } from '../src/sim/map';
import { addUnit, index, type World } from '../src/sim/world';
import { createListener, listen, noiseOf, type Noise } from '../src/ui/noises';
import { advance, createSession, layout } from '../src/ui/session';
import { flatWorld, settlersOf } from './helpers';

const FRAME = 1 / 60;

/** Plays `seconds` of a match, and returns what was heard and when. */
function hear(world: World, seconds: number, look?: { x: number; y: number }) {
  const session = createSession(world, null, () => {});
  layout(session, 800, 400, { x: 0, y: 0, width: 0, height: 0 });
  if (look) Object.assign(session.camera, look);
  const listener = createListener();
  const heard: Array<{ noise: Noise; loudness: number; time: number }> = [];
  for (let i = 0; i < seconds / FRAME; i += 1) {
    advance(session, FRAME);
    listen(listener, session, FRAME, (noise, loudness) => heard.push({ noise, loudness, time: session.time }), () => 0.5);
  }
  return heard;
}

function withWoodcutters(count: number): World {
  const world = flatWorld();
  const base = world.bases[0];
  for (let i = 0; i < count; i += 1) {
    const tile = (base.y + 4) * world.size + base.x + i;
    world.terrain[tile] = TREE;
    world.amount[tile] = 1000;
    const settler = settlersOf(world, 0)[i]!;
    settler.order = { kind: 'gather', resource: 'wood', tile, fieldId: 0, phase: 'go' };
  }
  index(world);
  return world;
}

describe('the noises of the people', () => {
  it('gives each job its own noise', () => {
    const world = flatWorld();
    const settler = settlersOf(world, 0)[0]!;
    settler.action = 'work';
    for (const [resource, noise] of [['wood', 'chop'], ['ore', 'pick'], ['food', null]] as const) {
      settler.order = { kind: 'gather', resource, tile: 0, fieldId: 0, phase: 'work' };
      expect(noiseOf(settler)).toBe(noise);
    }
    settler.order = { kind: 'build', buildingId: 1 };
    expect(noiseOf(settler)).toBe('hammer');
    settler.action = 'walk';
    expect(noiseOf(settler)).toBeNull();
    const rider = addUnit(world, 0, 'rider', 5, 5);
    rider.action = 'walk';
    expect(noiseOf(rider)).toBe('hooves');
  });

  it('chops only now and then, at the moment an axe lands', () => {
    const world = withWoodcutters(3);
    const chops = hear(world, 60).filter(({ noise }) => noise === 'chop');
    expect(chops.length).toBeGreaterThanOrEqual(2);
    expect(chops.length).toBeLessThanOrEqual(3);
    for (const { time } of chops) {
      const landed = settlersOf(world, 0).some((unit) => (time * 1.1 + unit.id * 0.37) % 1 < 1.1 * FRAME + 1e-6);
      expect(landed).toBe(true);
    }
  });

  it('lets settlers without work talk now and then, but not at once', () => {
    const talk = hear(flatWorld(), 30).filter(({ noise }) => noise === 'talk');
    expect(talk[0]!.time).toBeGreaterThan(3);
    expect(talk).toHaveLength(3);
  });

  it('is quiet about what is not on screen, and about what is in the fog', () => {
    const world = withWoodcutters(1);
    expect(hear(world, 6, { x: world.bases[1].x, y: world.bases[1].y })).toEqual([]);
  });

  it('makes people at the edge of the screen softer', () => {
    const settler = settlersOf(flatWorld(), 0)[0]!;
    const near = hear(flatWorld(), 1 + 80 / TICK_RATE, settler)[0]!;
    const far = hear(flatWorld(), 1 + 80 / TICK_RATE, { x: settler.x + 4, y: settler.y - 4 })[0]!;
    expect(far.loudness).toBeLessThan(near.loudness);
    expect(far.loudness).toBeGreaterThan(0);
  });
});
