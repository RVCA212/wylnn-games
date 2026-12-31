/** Who is next to the player on a list of all players. */
import type { LeaderboardEntry, LeaderboardTop } from '@wylnn/sdk';

/** What newer versions of the Wylnn app say with every place: the same as `around`, but for the whole list. */
export interface Told {
  around?: LeaderboardEntry[];
}

/**
 * The player's own place, with the rider before it and the one after it. For older versions of the Wylnn app, which give a
 * game only the first ten places and the player's own: from place 10 on somebody is missing. Empty without a place.
 */
export function around({ entries, you }: LeaderboardTop): LeaderboardEntry[] {
  if (!you) return [];
  const next = (way: -1 | 1): LeaderboardEntry[] => entries.filter(({ rank }) => rank === you.rank + way);
  return [...next(-1), you, ...next(1)];
}
