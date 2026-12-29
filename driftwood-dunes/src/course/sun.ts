/**
 * Where the sun stands over the course, as the direction toward it: x east, y up, z south.
 * It is low in the south-west, over the sea. The shadows that the bake tool paints and the light
 * in the game both come from here.
 */
const HIGH = (38 * Math.PI) / 180;
const ROUND = (50 * Math.PI) / 180;

export const SUN = {
  x: -Math.cos(HIGH) * Math.sin(ROUND),
  y: Math.sin(HIGH),
  z: Math.cos(HIGH) * Math.cos(ROUND),
} as const;
