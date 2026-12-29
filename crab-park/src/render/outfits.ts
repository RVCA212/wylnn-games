/** What the skier can wear. The colors are those of the outfits of Crab Park for the browser. */
export interface Outfit {
  id: string;
  name: string;
  hoodie: string;
  /** The print on the chest and on the back. */
  print: string;
  pants: string;
  hat: string;
  band: string;
  lens: string;
  boots: string;
  /** The ski: its color, the color it fades to at tip and tail, its letters, and its base. */
  ski: string;
  fade: string;
  letters: string;
}

export const OUTFITS: readonly Outfit[] = [
  { id: 'oatmeal', name: 'Oatmeal', hoodie: '#d9d8d5', print: '#23262d', pants: '#64574f', hat: '#4a4039', band: '#3c332e', lens: '#d79a2b', boots: '#1c1d20', ski: '#17181b', fade: '#e0a63c', letters: '#e0a63c' },
  { id: 'night-shift', name: 'Night shift', hoodie: '#1e1f22', print: '#dcd8cd', pants: '#5d5a45', hat: '#17181b', band: '#2a2c30', lens: '#59606e', boots: '#646b42', ski: '#17181b', fade: '#646b42', letters: '#ece8de' },
  { id: 'forest-floor', name: 'Forest floor', hoodie: '#5f6350', print: '#b9cf52', pants: '#36373a', hat: '#25261f', band: '#3b3d30', lens: '#e36a9c', boots: '#24252a', ski: '#25261f', fade: '#b7d433', letters: '#ece8de' },
  { id: 'whitewash', name: 'Whitewash', hoodie: '#dfdedb', print: '#28357f', pants: '#2e3852', hat: '#343c62', band: '#2a3152', lens: '#3f8fe0', boots: '#26326e', ski: '#eceae4', fade: '#26326e', letters: '#d5402f' },
  { id: 'spotlight', name: 'Spotlight', hoodie: '#191a1d', print: '#2a6cf0', pants: '#33333a', hat: '#121316', band: '#1b2b6b', lens: '#3f8fe0', boots: '#2a55d8', ski: '#0b1026', fade: '#2a6cf0', letters: '#d8f0ff' },
  { id: 'crab', name: 'Crab', hoodie: '#ff5a1f', print: '#f4f1ea', pants: '#23262d', hat: '#12161c', band: '#ff5a1f', lens: '#59606e', boots: '#17181b', ski: '#12161c', fade: '#ff5a1f', letters: '#f4f1ea' },
];

export const outfitOf = (id: string): Outfit => OUTFITS.find((outfit) => outfit.id === id) ?? OUTFITS[0]!;
