/** The colors and the letters. They are those of Crab Park for the browser. */
import type { TextStyle } from 'react-native';

export const COLORS = {
  ink: '#12161c',
  ink2: '#1b212a',
  ink3: '#2a323e',
  paper: '#f4f1ea',
  dim: '#a9b1bc',
  hot: '#ff5a1f',
  ok: '#53d88a',
  glass: 'rgba(18, 22, 28, 0.5)',
  panel: 'rgba(18, 22, 28, 0.94)',
  rim: 'rgba(244, 241, 234, 0.5)',
  /** On orange. */
  onHot: '#160700',
} as const;

/** The heaviest letters of the phone. */
export const BLACK: TextStyle = { fontWeight: '900', color: COLORS.paper, letterSpacing: -0.4 };
/** Digits that do not jump about while they count. */
export const EVEN: TextStyle = { fontVariant: ['tabular-nums'] };
export const points = (value: number): string => String(Math.round(value)).replace(/\B(?=(\d{3})+$)/g, ',');
