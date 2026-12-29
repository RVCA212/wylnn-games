/** The colors and the letters of the panels and signs over the picture. */
import type { TextStyle } from 'react-native';

export const COLORS = {
  navy: '#171d36',
  navySoft: '#2a3350',
  yellow: '#ffe94a',
  white: '#ffffff',
  orange: '#f0641e',
  ice: '#cfe0f2',
  red: '#e5432b',
  blue: '#2f78e0',
  black: '#14161d',
  /** The sky of the first picture, for the moment before it is there. */
  dusk: '#d893ad',
  /** Panels let a little of the mountain through. */
  panel: 'rgba(19, 25, 48, 0.9)',
  line: 'rgba(255, 255, 255, 0.16)',
  quiet: 'rgba(255, 255, 255, 0.72)',
  faint: 'rgba(255, 255, 255, 0.38)',
} as const;

/** Words that shout: the heaviest letters of the phone, slanted. */
export const LOUD: TextStyle = { fontWeight: '900', fontStyle: 'italic', color: COLORS.white };
/** Digits that do not jump about while they count. */
export const EVEN: TextStyle = { fontVariant: ['tabular-nums'] };

export function fromHex(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

/** 12500 as 12,500. */
export const points = (value: number): string => String(Math.round(value)).replace(/\B(?=(\d{3})+$)/g, ',');
