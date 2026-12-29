/** Sizes that the tools and the game have to agree on. */

/** The corners of the park are whole numbers of this many metres. */
export const UNIT = 0.004;

/** The picture with the light on the snow: its pixels, the place of its first corner, and the size of a pixel in metres. */
export const LIGHT = { W: 512, H: 2240, X0: -64, Z0: 32, CELL: 0.25 } as const;
