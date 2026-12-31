/** The colors and the letters. The colors are those of Alpenglow. */
import type { TextStyle } from 'react-native';

export const COLORS = {
  ink: '#171d36',
  inkSoft: '#2a3350',
  hot: '#ffe94a',
  white: '#ffffff',
  blue: '#2f78e0',
  red: '#e5432b',
  black: '#14161d',
  /** Panels let a little of the park through. */
  panel: 'rgba(19, 25, 48, 0.9)',
  line: 'rgba(255, 255, 255, 0.16)',
  quiet: 'rgba(255, 255, 255, 0.72)',
  faint: 'rgba(255, 255, 255, 0.38)',
} as const;

/** Words that shout: the heaviest letters of the phone, slanted. */
export const LOUD: TextStyle = { fontWeight: '900', fontStyle: 'italic', color: COLORS.white };
/** Digits that do not jump about while they count. */
export const EVEN: TextStyle = { fontVariant: ['tabular-nums'] };

/** 12500 as 12,500. */
export const points = (value: number): string => String(Math.round(value)).replace(/\B(?=(\d{3})+$)/g, ',');
