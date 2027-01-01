/** The colors of everything that is written over the picture. */
export const COLORS = {
  ink: '#0c0f0a',
  cream: '#fff3dc',
  orange: '#f79a35',
  amber: '#ffc46b',
  red: '#e63d2a',
  steel: '#cfd8dc',
  green: '#8fd14f',
  /** Behind everything, before the jungle is there. */
  night: '#10160d',
  panel: 'rgba(12, 15, 10, 0.78)',
  soft: 'rgba(255, 243, 220, 0.12)',
  line: 'rgba(255, 243, 220, 0.16)',
  quiet: 'rgba(255, 243, 220, 0.66)',
} as const;

/** Each part from 0 to 1. */
export function fromHex(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
