/** What the player sees over the ride, as plain numbers and words: `src/ui/Hud.tsx` draws it. */
import type { Advice } from './coach';
import { timesOf, type Callout, type Diamond, type Session } from './session';

export interface HudModel {
  /** Changes when anything below does. */
  key: string;
  score: number;
  times: number;
  diamonds: readonly Diamond[];
  callout: Callout | null;
  advice: Advice | null;
}

export function hudOf(session: Session, advice: Advice | null): HudModel {
  const { score, diamonds, callout } = session;
  const times = timesOf(session.chain);
  return { key: `${score} ${times} ${diamonds.join('')} ${callout?.id ?? ''} ${advice?.lesson ?? ''}`, score, times, diamonds: [...diamonds], callout, advice };
}
