/** What the player does, the way the simulation wants it. */
export interface Controls {
  /** To the right, and onto the toes. */
  lean: number;
  fore: number;
  /** The upper body: turned to the right, folded forward. */
  tx: number;
  ty: number;
  crouch: number;
  handL: number;
  handR: number;
  brake: number;
  /** -1 a tuck, 1 stretched out. */
  fold: number;
}
export function emptyInput(): Controls;
