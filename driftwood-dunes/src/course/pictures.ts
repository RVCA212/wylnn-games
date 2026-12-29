/**
 * How the pictures of the course in `assets/course` are to be read. The tool that paints them and the
 * renderer that draws with them both go by these numbers.
 */

/** The pictures are this big. One pixel is a bit less than 72 centimetres of the course. */
export const PICTURE: readonly [number, number] = [2048, 1536];
/** The picture of the turf tells distances to an edge up to this many metres on both sides of it. */
export const EDGE_REACH = 6;
/**
 * The picture of the slopes holds rises up to this much over one metre. It keeps the square root of a slope,
 * so that the gentle slopes of a green are told apart as well as the steep ones of a cliff.
 */
export const SLOPE_REACH = 1;

/** The number a slope is kept as, from 0 to 1. */
export function slopeTone(slope: number): number {
  const share = Math.min(Math.abs(slope), SLOPE_REACH) / SLOPE_REACH;
  return 0.5 + 0.5 * Math.sign(slope) * Math.sqrt(share);
}
