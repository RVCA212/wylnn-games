/** What the skier is made of. Each corner of the model has one of these numbers. */
export const STUFF = { hoodie: 0, pants: 1, boot: 2, buckle: 3, glove: 4, skin: 5, hat: 6, band: 7, frame: 8, lens: 9, strap: 10, top: 11, base: 12, edge: 13, binding: 14 } as const;

/** The skier has 14 parts and two skis of five parts. */
export const BONES = 24;
