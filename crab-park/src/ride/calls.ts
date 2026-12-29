/** The words for what has just happened. */
import type { SimEvent, Trick } from '../core/sim';

export interface Call {
  /** Goes up with every call, so that the same words are shown again. */
  id: number;
  title: string;
  points: string;
  text: string;
  bad: boolean;
}

const number = (x: number, digits = 0): string => x.toFixed(digits).replace(/\B(?=(\d{3})+(?!\d))/g, digits ? '' : ',');

const WHY: Record<string, string> = {
  krop: 'Your body hit the snow',
  balance: 'Lost your balance',
  hårdt: 'Landed too hard',
  numse: 'Landed on your butt',
  træ: 'Hit a tree',
  mast: 'Hit a pole',
};

function how(trick: Trick): string {
  if (trick.rail) return `${number(trick.len, 1)} m${trick.done > 0.93 ? ' all the way' : ''}`;
  if (trick.butter) return `${number(trick.t, 1)} s on the ${trick.butter > 0 ? 'nose' : 'tail'}`;
  return trick.quality > 0.93 ? 'Stomped' : trick.quality > 0.8 ? 'Clean' : trick.quality > 0.6 ? 'Sketchy' : 'Saved it';
}

/** `best`: the most points that one trick has ever given. */
export function callOf(events: readonly SimEvent[], best: number, id: number): Call | null {
  let call: Call | null = null;
  for (const { type, trick, why } of events) {
    if (type === 'trick' && trick?.text) {
      const parts = [how(trick)];
      if (trick.air) parts.push(`${number(trick.air, 1)} s of air`);
      if (best > 0 && trick.pts > best) parts.push('your best');
      call = { id, title: trick.text, points: number(trick.pts), text: parts.join(' · '), bad: false };
    } else if (type === 'crash') {
      const lost = events.find((event) => event.type === 'bail')?.trick?.text;
      call = { id, title: 'Ouch', points: '', text: `${WHY[why ?? ''] ?? 'Crash'}${lost ? ` in ${lost}` : ''} · Tap to try again`, bad: true };
    }
  }
  return call;
}
