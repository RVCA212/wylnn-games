/** What the golfer can wear. The player puts it together from these lists. */

export interface Dye {
  id: string;
  name: string;
  color: string;
  /** Goes with it: for a collar, stripes and seams. */
  trim: string;
}

export const DYES = [
  { id: 'white', name: 'White', color: '#f2f1ec', trim: '#2b3a52' },
  { id: 'sand', name: 'Sand', color: '#d3bd94', trim: '#f7f2e3' },
  { id: 'gold', name: 'Gold', color: '#eab52f', trim: '#2b3a52' },
  { id: 'red', name: 'Red', color: '#c9352f', trim: '#f2f1ec' },
  { id: 'pink', name: 'Pink', color: '#ec9db1', trim: '#f7f2ee' },
  { id: 'sky', name: 'Sky', color: '#79b4dd', trim: '#f2f1ec' },
  { id: 'sea', name: 'Sea green', color: '#1f8078', trim: '#f0e6cc' },
  { id: 'fairway', name: 'Fairway', color: '#3c6b35', trim: '#f0d469' },
  { id: 'navy', name: 'Navy', color: '#2b3a52', trim: '#f2f1ec' },
  { id: 'black', name: 'Black', color: '#25272b', trim: '#d9d6cc' },
] as const satisfies readonly Dye[];

export const HATS = [
  { id: 'bucket', name: 'Bucket hat' },
  { id: 'cap', name: 'Cap' },
  { id: 'visor', name: 'Visor' },
  { id: 'beanie', name: 'Beanie' },
  { id: 'none', name: 'No hat' },
] as const;

export const TOPS = [
  { id: 'polo', name: 'Polo' },
  { id: 'stripes', name: 'Striped polo' },
  { id: 'argyle', name: 'Argyle vest' },
  { id: 'hoodie', name: 'Hoodie' },
] as const;

export const LEGS = [
  { id: 'trousers', name: 'Long' },
  { id: 'shorts', name: 'Shorts' },
] as const;

export type DyeId = (typeof DYES)[number]['id'];

export interface Outfit {
  hat: (typeof HATS)[number]['id'];
  hatDye: DyeId;
  top: (typeof TOPS)[number]['id'];
  topDye: DyeId;
  legs: (typeof LEGS)[number]['id'];
  legsDye: DyeId;
  /** The belt goes with the shoes. */
  shoesDye: DyeId;
}

export const newOutfit = (): Outfit => ({ hat: 'cap', hatDye: 'red', top: 'polo', topDye: 'white', legs: 'trousers', legsDye: 'navy', shoesDye: 'white' });

export const dyeOf = (id: DyeId): Dye => DYES.find((dye) => dye.id === id)!;

/** What can be chosen for each part of an outfit. */
const CHOICES: Record<keyof Outfit, ReadonlyArray<{ id: string }>> = { hat: HATS, hatDye: DYES, top: TOPS, topDye: DYES, legs: LEGS, legsDye: DYES, shoesDye: DYES };

/** An outfit as it was stored. What does not exist any more is as it is for a new player. */
export function readOutfit(raw: unknown): Outfit {
  const outfit = newOutfit();
  if (typeof raw !== 'object' || raw === null) return outfit;
  for (const key of Object.keys(CHOICES) as Array<keyof Outfit>) {
    const stored = (raw as Record<string, unknown>)[key];
    if (CHOICES[key].some(({ id }) => id === stored)) Object.assign(outfit, { [key]: stored });
  }
  return outfit;
}
