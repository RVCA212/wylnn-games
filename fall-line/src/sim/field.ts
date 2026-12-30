/**
 * The start list: the racers of the ski club, who have a time on every slope. Nobody of them is real. They are there so
 * that there is always somebody a little faster, and so that every ride has a place.
 */
import type { RunPlan } from '../world/runs';

export interface Entry {
  name: string;
  millis: number;
}

const NAMES = ['Birdie', 'Moss', 'Juniper', 'Pico', 'Sable', 'Otto', 'Wren', 'Tundra', 'Biscuit', 'Clove', 'Flint', 'Marlow', 'Nomi', 'Sprocket', 'Ember', 'Yuki', 'Bramble', 'Dash', 'Halo', 'Koa', 'Pepper', 'Rook', 'Tilly'] as const;

/**
 * How good the times are, from the first to the last of the list. 0 is a crystal medal, 1 gold, 2 silver, 3 bronze, and
 * beyond that there is none.
 */
const LEVELS = [-0.5, -0.12, 0.2, 0.42, 0.63, 0.86, 1.1, 1.32, 1.52, 1.74, 1.93, 2.12, 2.3, 2.5, 2.68, 2.86, 3.06, 3.24, 3.45, 3.68, 3.95, 4.3, 4.8] as const;

const lists = new Map<string, readonly Entry[]>();

/** The list of a slope, the fastest first. It is the same every time. */
export function fieldOf(plan: RunPlan): readonly Entry[] {
  let list = lists.get(plan.id);
  if (list) return list;
  // The medals from the best to the last. Beyond both ends the steps go on as they were.
  const [bronze, silver, gold, crystal] = plan.medals;
  const marks = [crystal, gold, silver, bronze, bronze + (bronze - silver)];
  let seed = plan.seed * 7919 + 17;
  const random = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return ((seed >>> 8) & 0xffffff) / 0x1000000;
  };
  // Everybody has good slopes and bad ones, but the best ones are mostly in front.
  const order = NAMES.map((name, i) => ({ name, key: i + (random() - 0.5) * 13 })).sort((a, b) => a.key - b.key);
  list = LEVELS.map((level, i) => {
    const step = Math.min(3, Math.max(0, Math.floor(level)));
    const millis = marks[step]! + (marks[step + 1]! - marks[step]!) * (level - step);
    return { name: order[i]!.name, millis: Math.round(millis + (random() - 0.5) * 90) };
  });
  lists.set(plan.id, list);
  return list;
}

/** How many are on the list, with the player. */
export const FIELD = NAMES.length + 1;

/** The place of a time on a slope: 1 is the fastest. */
export const rankOf = (plan: RunPlan, millis: number): number => fieldOf(plan).filter((entry) => entry.millis < millis).length + 1;

/** A line of the list, with the player in it. */
export interface Row extends Entry {
  rank: number;
  you: boolean;
}

/** The player with a time, and those who are right before and behind them: three lines, or two at the ends of the list. */
export function around(plan: RunPlan, millis: number): Row[] {
  const rank = rankOf(plan, millis);
  const rows: Row[] = fieldOf(plan).map((entry, i) => ({ ...entry, rank: i + 1 < rank ? i + 1 : i + 2, you: false }));
  rows.splice(rank - 1, 0, { name: 'You', millis, rank, you: true });
  return rows.slice(Math.max(0, rank - 2), rank + 1);
}
