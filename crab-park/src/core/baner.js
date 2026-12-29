import { DEFAULT_MAP } from './terrain.js';

/**
 * Banerne. s = meter ned ad bakken fra toppen, x = meter til højre for midten.
 * Et bord regnes ud fra sit knæk (kn), og h er højden over bakken dér. Afsæt skæres ned i bordet eller står op ad det.
 * h er regnet med tools/hoejde.mjs, så afsættene får den radius, farten passer til. Efter en ændring: tools/linje.mjs (hurtigt overslag) og tests/sim/parktur.mjs (den rigtige fysik).
 */
const bord = (navn, x, B, op, top, w, X = {}) => ({
    type: 'bord',
    navn,
    gr: navn,
    x,
    s: +(B.kn - top - op).toFixed(2),
    op,
    top,
    w,
    h: B.h,
    land: B.land,
    deck: B.deck,
    landLen: B.landLen,
    blod: B.blod,
    huck: false,
    ...X,
  }),
  laebe = (navn, x, s, w, vinkel, over, X = {}) => ({ type: 'laebe', navn, x, s, w, vinkel, over, ...X }),
  rail = (shape, profile, x, s, len, h, X = {}) => ({
    type: 'rail',
    shape,
    profile,
    w: profile === 'box' ? 0.42 : 0.12,
    len,
    h,
    x,
    s,
    yaw: 0,
    ramp: true,
    ...X,
  }),
  /** Et langt, tykt rør ned ad en landing. Man flyver over på det fra hoppet foran. */
  tube = (x, s, len, h) => ({
    type: 'rail',
    shape: 'long',
    profile: 'tube',
    w: 0.5,
    len,
    h,
    x,
    s,
    yaw: 0,
    ramp: false,
    v: 13,
  }),
  begge = (f) => [-1, 1].flatMap(f);

const MUR = { kn: 179.5, h: 7.5, landLen: 16, land: 33, deck: 4, blod: 3.5 },
  TUBES = { kn: 246.5, h: 7.8, landLen: 16, land: 33, deck: 4, blod: 3.5 },
  BIG = { kn: 345.5, h: 8.8, landLen: 22, land: 35, deck: 5, blod: 3.5 };

/**
 * Hovedparken: én kort, tæt linje fra top til bund, hvor det næste altid kommer 2-3 sekunder efter det forrige.
 * Bakken selv er bløde bølger. Knækkene i siderne er små og til knuckle hucks. Hoppene er blokke, der står oven på bølgerne i midten.
 */
export const PARK = {
  format: 'skispil-bane',
  version: 2,
  name: 'Crab Park',
  seed: 23,
  len: 452,
  glat: 60,
  side: 0.7,
  skov: 0.45,
  pisteHalf: 33,
  powder: 0.42,
  profile: [
    [0, 4],
    [4, 8],
    [10, 27],
    [19, 27],
    [32, 7.5],
    [97.4, 7],
    [100.6, 26],
    [127.6, 26],
    [145.6, 5],
    [165, 5],
    [170, 18],
    [190, 18],
    [210, 5],
    [233, 5],
    [238, 22],
    [270, 22],
    [292, 5.5],
    [328, 5.5],
    [334, 21],
    [364, 21],
    [390, 2],
    [402, -4],
    [418, -9],
    [436, -6],
    [452, 0],
  ],
  spawns: [
    { navn: 'Top', x: 0, s: 3 },
    { navn: 'Rails', x: -7.4, s: 32, v: 12.9 },
    { navn: 'Knuckle', x: 27, s: 76, v: 12.0 },
    { navn: 'Wall', x: 0, s: 112, v: 15.3 },
    { navn: 'Medium tube', x: -7.4, s: 190, v: 16.7 },
    { navn: 'Large tube', x: 7.4, s: 190, v: 16.7 },
    { navn: 'Big Air', x: 0, s: 280, v: 20.6 },
  ],
  objects: [
    // farve på sneen, så man kan se landingerne fra luften
    { type: 'tryk', navn: 'krabbe', x: 0, s: 113, w: 15, l: 13, farve: 1 },
    // en rød krabbe på de to afsæt, der har et rør bag sig. Røret kan ikke ses, før man er i luften
    ...begge((d) => [{ type: 'tryk', navn: 'krabbe', x: d * 7.4, s: 225.5, w: 5, l: 5.4, farve: 1 }]),
    { type: 'tryk', navn: 'krabbe', x: 0, s: 191, w: 13, l: 11 },
    { type: 'tryk', navn: 'krabbe', x: 0, s: 361, w: 18, l: 15, farve: 1 },
    ...begge((d) => [{ type: 'tryk', navn: 'logo', x: d * 27, s: 205, w: 7.5, l: 8 }]),
    // de store rails i én række. Den sorte rainbow står lige foran starten
    rail('kink', 'tube', -7.4, 52, 22, 1.1, { h2: 0.5, v: 12.5 }),
    rail('rainbow', 'box', 0, 52, 22, 0.55, { arc: 2.4, v: 12.5 }),
    rail('dfd', 'tube', 7.4, 52, 24, 1.2, { h2: 0.5, v: 12.5 }),
    // små knæk til knuckle hucks: først i hele bredden og så i sidesporene ved hvert hop
    { type: 'knaek', navn: 'The Drop', x: 0, s: 98, w: 66, landLen: 18 },
    ...begge((d) =>
      [165.4, 233.4, 328.8].map((s) => ({ type: 'knaek', navn: 'Knuckle', x: d * 27, s, w: 11, landLen: 18 })),
    ),
    // muren: fem afsæt side om side med én fælles landing
    bord('Wall', 0, MUR, 2.4, 13.1, 35.6, { vaeg: 1.8, slut: 0.85, kant: 0.5 }),
    laebe('XL', 0, 166, 7.4, 25, 1.4),
    ...begge((d) => [laebe('Large', d * 7.4, 167, 7, 22, 0.8), laebe('Medium', d * 14.3, 169, 6.6, 19, 0.4)]),
    // tubes: et medium og et large hop, der lander på hver sit lange rør. Almindelige hop i midten og yderst
    bord('Tubes', 0, TUBES, 2.4, 12.1, 35.6, { vaeg: 1.8, slut: 0.85, kant: 0.5 }),
    laebe('Large', 0, 234, 7.4, 21, 0.9),
    laebe('Medium', -7.4, 236, 7, 15, 0.5, { midt: true }),
    laebe('Large', 7.4, 233, 7, 25, 1.4, { midt: true }),
    ...begge((d) => [laebe('Medium', d * 14.3, 236, 6.6, 17, 0.4)]),
    tube(-7.4, 246, 46, 0.62),
    tube(7.4, 246, 46, 0.62),
    // det store til sidst
    bord('Big Air', 0, BIG, 2.4, 15.1, 35.6, { vaeg: 1.8, slut: 0.85, kant: 0.5 }),
    laebe('XXL', 0, 335, 7.4, 28, 2.0),
    ...begge((d) => [laebe('Large', d * 7.4, 331, 7, 22, 0.9), laebe('Medium', d * 14.3, 334, 6.6, 17, 0.4)]),
  ],
};

/** Den første park. Den kan stadig vælges i banemenuen. */
export const CLASSIC = { ...DEFAULT_MAP, name: 'Crab Park Classic' };
export const BANER = { claw: PARK, classic: CLASSIC };
