import type { Park } from './baner';

interface Edge {
  lip: { x: number; y: number; z: number };
  /** The way up to the edge, and half its width. */
  L: number;
  halfW: number;
  P: { navn: string; gap: number; landLen: number };
}

export class Terrain {
  constructor(map?: Park);
  half: number;
  kickers: Edge[];
  knaek: Edge[];
  rails: { pts: { x: number; y: number; z: number }[]; hw: number; tube: boolean; smin: number; smax: number }[];
  obstacles: { x: number; y: number; z: number; r: number; h: number }[];
  height(x: number, z: number): number;
  visible(x: number, z: number): number;
  powder(x: number, z: number): number;
  sample(x: number, z: number, out: Record<string, unknown>): { h: number; nx: number; ny: number; nz: number };
}
