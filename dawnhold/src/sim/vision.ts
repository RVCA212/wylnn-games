/**
 * What a player has seen of the map. A tile is `visible` while one of the
 * player's units or buildings is close enough to it, and `explored` from the
 * first time that happens. The computer opponent does not use this: it knows
 * the whole map, as computer opponents in this kind of game usually do.
 */
import { BUILDINGS, UNITS } from './defs';
import type { PlayerId, World } from './world';

export interface Vision {
  explored: Uint8Array;
  visible: Uint8Array;
}

export function createVision(size: number): Vision {
  return { explored: new Uint8Array(size * size), visible: new Uint8Array(size * size) };
}

function reveal(vision: Vision, size: number, x: number, y: number, radius: number): void {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  const reach = Math.ceil(radius);
  const limit = (radius + 0.5) * (radius + 0.5);
  for (let dy = -reach; dy <= reach; dy += 1) {
    const ty = cy + dy;
    if (ty < 0 || ty >= size) continue;
    for (let dx = -reach; dx <= reach; dx += 1) {
      const tx = cx + dx;
      if (tx < 0 || tx >= size || dx * dx + dy * dy > limit) continue;
      const tile = ty * size + tx;
      vision.visible[tile] = 1;
      vision.explored[tile] = 1;
    }
  }
}

/** Works out again what `owner` sees right now. */
export function updateVision(world: World, owner: PlayerId, vision: Vision): void {
  vision.visible.fill(0);
  for (const unit of world.units) {
    if (unit.owner === owner && unit.hp > 0) reveal(vision, world.size, unit.x, unit.y, UNITS[unit.type].sight);
  }
  for (const building of world.buildings) {
    if (building.owner !== owner) continue;
    const def = BUILDINGS[building.type];
    reveal(vision, world.size, building.tx + def.size / 2, building.ty + def.size / 2, def.sight + def.size / 2);
  }
}
