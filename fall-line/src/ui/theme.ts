/** The colors of the panels and signs over the picture. */
export const COLORS = {
  ink: '#1a1a2e',
  orange: '#ff5a1f',
  white: '#fbf8f8',
  /** The panels. */
  paper: '#f7f3f3',
  ice: '#7fe3fa',
  /** Faster than the best run, and slower. */
  ahead: '#a5f2b4',
  behind: '#ffa27d',
  /** The sky of the first picture, for the moment before it is there. */
  dawn: '#c9b3b6',
  /** The plates let a little of the mountain through. */
  panel: 'rgba(26, 26, 46, 0.76)',
  /** A button that is not the first choice, and a fine line. */
  soft: 'rgba(26, 26, 46, 0.1)',
  line: 'rgba(26, 26, 46, 0.14)',
  quiet: 'rgba(26, 26, 46, 0.62)',
} as const;

export function fromHex(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
