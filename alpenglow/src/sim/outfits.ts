/** What the rider can wear and ride. */
import type { Outfit } from '../render/rider';

type Clothes = Omit<Outfit, 'board'>;

export interface Jacket {
  id: string;
  name: string;
  /** This many diamonds open it. */
  opens: number;
  clothes: Clothes;
}

export interface Board {
  id: string;
  name: string;
  opens: number;
  /** Its row in `assets/tex/boards.jpg`, and two of its colors for the list. */
  row: number;
  colors: readonly [string, string];
}

export const JACKETS: readonly Jacket[] = [
  {
    id: 'ember',
    name: 'Ember',
    opens: 0,
    clothes: { jacket: '#dc3a0e', yoke: '#ea5c12', light: '#f7f5f2', dark: '#14182c', line: '#f0a51e', pants: '#2a3450', helmet: '#151c38', stripe: '#f07a22', lensHigh: '#ffcf1f', lensLow: '#f0531c', gloves: '#161a2c' },
  },
  {
    id: 'glacier',
    name: 'Glacier',
    opens: 1,
    clothes: { jacket: '#1f86c9', yoke: '#e9f1f8', light: '#ffffff', dark: '#0e2f5a', line: '#7fd6f2', pants: '#39424f', helmet: '#f2f5f9', stripe: '#1f86c9', lensHigh: '#59d3ff', lensLow: '#2350c8', gloves: '#10203a' },
  },
  {
    id: 'larch',
    name: 'Larch',
    opens: 3,
    clothes: { jacket: '#e2a512', yoke: '#f3c83a', light: '#fdf8ea', dark: '#26331f', line: '#8a5b14', pants: '#2f3b2c', helmet: '#26331f', stripe: '#f3c83a', lensHigh: '#ffe98a', lensLow: '#d8801c', gloves: '#1c2418' },
  },
  {
    id: 'spruce',
    name: 'Spruce',
    opens: 5,
    clothes: { jacket: '#17614a', yoke: '#1f8a66', light: '#e8f2ec', dark: '#0c2a22', line: '#e9b44a', pants: '#5a4a3a', helmet: '#efe8da', stripe: '#17614a', lensHigh: '#ffb347', lensLow: '#c2471d', gloves: '#2b241c' },
  },
  {
    id: 'rose',
    name: 'Alpine Rose',
    opens: 8,
    clothes: { jacket: '#d32a68', yoke: '#f0668f', light: '#fff1f4', dark: '#3a1030', line: '#ffc3a2', pants: '#efeaf0', helmet: '#3a1030', stripe: '#f0668f', lensHigh: '#ffd0a8', lensLow: '#c02a7a', gloves: '#2a1022' },
  },
  {
    id: 'whiteout',
    name: 'Whiteout',
    opens: 11,
    clothes: { jacket: '#e6ebf2', yoke: '#f8fafc', light: '#ff5a1f', dark: '#20262f', line: '#20262f', pants: '#d5dce6', helmet: '#f8fafc', stripe: '#ff5a1f', lensHigh: '#ff9a3c', lensLow: '#b01f3c', gloves: '#20262f' },
  },
  {
    id: 'night',
    name: 'Night Train',
    opens: 15,
    clothes: { jacket: '#161b2e', yoke: '#0e1220', light: '#ffe94a', dark: '#0a0d18', line: '#ffe94a', pants: '#10141f', helmet: '#0e1220', stripe: '#ffe94a', lensHigh: '#fff27a', lensLow: '#e08a12', gloves: '#0a0d18' },
  },
];

export const BOARDS: readonly Board[] = [
  { id: 'alpenglow', name: 'Alpenglow', opens: 0, row: 0, colors: ['#2d5d95', '#e8591b'] },
  { id: 'edelweiss', name: 'Edelweiss', opens: 2, row: 1, colors: ['#eee9dc', '#476a60'] },
  { id: 'foehn', name: 'F\u00f6hn', opens: 6, row: 2, colors: ['#33b7a7', '#f0567a'] },
  { id: 'map', name: 'Trail Map', opens: 9, row: 3, colors: ['#dfeaf1', '#1f63c4'] },
  { id: 'midnight', name: 'Midnight', opens: 13, row: 4, colors: ['#0d1020', '#e8f24a'] },
];

export function outfitOf({ jacket, board }: { jacket: string; board: string }): Outfit {
  const { clothes } = JACKETS.find(({ id }) => id === jacket) ?? JACKETS[0]!;
  const { row } = BOARDS.find(({ id }) => id === board) ?? BOARDS[0]!;
  return { ...clothes, board: row };
}
