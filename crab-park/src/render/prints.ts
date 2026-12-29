/** Where the prints are on `assets/tex/prints.png`: left, top, width and height in pixels. */
export const SHEET = [2048, 1024] as const;
export const PRINTS = {
  krabbe: [0, 0, 760, 684],
  logo: [764, 0, 636, 684],
  crab: [1404, 0, 512, 512],
  word: [1404, 520, 640, 156],
  sign: [0, 690, 1200, 184],
  top: [0, 880, 1024, 68],
  base: [0, 952, 1024, 68],
} as const;
export type Print = keyof typeof PRINTS;
