/**
 * Alt der kan skrues på. `TWEAKS` driver både fysikken og skydemenuen (navn, min, max, trin, gruppe).
 * Standardværdierne er dem, prøverne kører med.
 */
export const TWEAKS = {
  // Kroppens kræfter
  muscle: {
    v: 1,
    min: 0.4,
    max: 2,
    step: 0.05,
    g: 'Body',
    navn: 'Muscle strength',
    hint: 'How much torque the joints can pull with',
  },
  throwPower: {
    v: 1,
    min: 0.3,
    max: 2,
    step: 0.05,
    g: 'Body',
    navn: 'Throw power',
    hint: 'Upper body strength in windup and throw',
  },
  popPower: { v: 1, min: 0.4, max: 1.8, step: 0.05, g: 'Body', navn: 'Leg spring' },
  twistRange: { v: 1, min: 0.5, max: 1.3, step: 0.05, g: 'Body', navn: 'Twist flexibility' },
  gripForce: {
    v: 1,
    min: 0.2,
    max: 3,
    step: 0.05,
    g: 'Body',
    navn: 'Grip strength',
    hint: 'How hard the hand holds on to the ski',
  },
  // Hjælp
  balance: {
    v: 1,
    min: 0,
    max: 2,
    step: 0.05,
    g: 'Assists',
    navn: 'Balance assist',
    hint: 'Only works with snow or a rail under the skis. 0 = all on your own',
  },
  steer: { v: 1, min: 0.3, max: 2, step: 0.05, g: 'Assists', navn: 'Steering assist' },
  reflex: {
    v: 0.8,
    min: 0,
    max: 1,
    step: 0.05,
    g: 'Assists',
    navn: 'Landing reflex',
    hint: 'The body tucks or opens by itself to hit the landing. Does not touch the angular momentum',
  },
  railLock: { v: 1, min: 0, max: 2, step: 0.05, g: 'Assists', navn: 'Rail lock' },
  airControl: {
    v: 0,
    min: 0,
    max: 1,
    step: 0.05,
    g: 'Assists',
    navn: 'Air control (cheat)',
    hint: '0 = realistic: no outside help in the air. Above 0 the stick can turn you in the air',
  },
  crashTol: { v: 1, min: 0.5, max: 2.5, step: 0.05, g: 'Assists', navn: 'Crash tolerance' },
  // Ski og sne
  edgeGrip: { v: 1, min: 0.2, max: 2, step: 0.05, g: 'Snow', navn: 'Edge grip' },
  glide: { v: 0.065, min: 0, max: 0.15, step: 0.005, g: 'Snow', navn: 'Glide friction' },
  flex: { v: 1, min: 0.3, max: 2.5, step: 0.05, g: 'Snow', navn: 'Ski stiffness' },
  snowHard: { v: 1, min: 0.3, max: 2.5, step: 0.05, g: 'Snow', navn: 'Snow hardness' },
  powderDrag: { v: 1, min: 0, max: 3, step: 0.05, g: 'Snow', navn: 'Powder resistance' },
  railFriction: { v: 0.05, min: 0, max: 0.4, step: 0.01, g: 'Snow', navn: 'Rail friction' },
  // Verden
  gravity: { v: 9.81, min: 1.6, max: 20, step: 0.1, g: 'World', navn: 'Gravity', hint: '1.6 = the Moon' },
  airDrag: { v: 1, min: 0, max: 3, step: 0.05, g: 'World', navn: 'Air resistance' },
  wind: { v: 2, min: 0, max: 15, step: 0.5, g: 'World', navn: 'Wind (m/s)', hint: 'Tugs at the clothes and the snow' },
  timeScale: { v: 1, min: 0.2, max: 1.5, step: 0.05, g: 'World', navn: 'Time speed' },
};
export const defaults = () => Object.fromEntries(Object.entries(TWEAKS).map(([k, t]) => [k, t.v]));

export const BODY = { height: 1.78, weight: 75, arms: 1, legs: 1 };
export const STANCE = {
  ski: { width: 0.32, lean: 14, crouch: 0.07, arms: 0.08, setback: 0 },
  board: { width: 0.54, lean: 10, crouch: 0.15, arms: 0.1, front: 15, back: -12, goofy: false, setback: 0 },
};

/** Former: mål i meter. flex 1 = normal parkski. rocker = hvor meget spidserne løfter (grader). */
export const SKIS = {
  park: { navn: 'Park skis', length: 1.78, tip: 0.122, waist: 0.092, tail: 0.119, flex: 1, rocker: 3, mass: 1.75 },
  pow: { navn: 'Powder skis', length: 1.86, tip: 0.146, waist: 0.118, tail: 0.14, flex: 0.85, rocker: 6, mass: 2.1 },
  carve: {
    navn: 'Carving skis',
    length: 1.68,
    tip: 0.122,
    waist: 0.072,
    tail: 0.104,
    flex: 1.5,
    rocker: 0.5,
    mass: 2.2,
  },
  noodle: { navn: 'Noodle skis', length: 1.74, tip: 0.126, waist: 0.096, tail: 0.124, flex: 0.5, rocker: 4, mass: 1.6 },
};
export const BOARDS = {
  twin: { navn: 'Twin', length: 1.55, tip: 0.298, waist: 0.254, tail: 0.298, flex: 1, rocker: 2, mass: 2.7 },
  pow: { navn: 'Powder board', length: 1.6, tip: 0.318, waist: 0.266, tail: 0.29, flex: 0.9, rocker: 6, mass: 2.9 },
  stiff: { navn: 'Big mountain', length: 1.62, tip: 0.302, waist: 0.256, tail: 0.3, flex: 1.6, rocker: 1, mass: 3.0 },
  jib: { navn: 'Jib', length: 1.48, tip: 0.292, waist: 0.25, tail: 0.292, flex: 0.55, rocker: 3, mass: 2.4 },
};

/**
 * Grabs: hånd er relativ til pinden, along = sted på skien (-1 hale .. 1 snude), side = hvilken kant (-1 inderside/hæl, 1 yderside/tå).
 * ski: 'same' eller 'cross'. Resten er kropsstilling mens man rækker/holder.
 */
export const GRABS = {
  ski: {
    neutral: { navn: 'Safety', ski: 'same', along: 0.0, side: 1, pitch: 0, tuck: 0.95, spread: 0 },
    up: { navn: 'Nose', ski: 'same', along: 0.62, side: 1, pitch: 26, tuck: 0.8, spread: 0 },
    down: { navn: 'Tail', ski: 'same', along: -0.62, side: 1, pitch: -30, tuck: 0.75, spread: 0 },
    cross: { navn: 'Mute', ski: 'cross', along: 0.24, side: 1, pitch: 10, tuck: 0.95, spread: -0.4 },
    crossUp: { navn: 'Critical', ski: 'cross', along: 0.5, side: -1, pitch: 20, tuck: 0.9, spread: -0.5 },
    crossDown: { navn: 'Japan', ski: 'cross', along: -0.2, side: -1, pitch: -12, tuck: 1.0, spread: 0.5 },
    away: { navn: 'Stale', ski: 'same', along: -0.24, side: 1, pitch: -8, tuck: 1.0, spread: 0.2 },
  },
  board: {
    // front = forreste hånd, back = bageste hånd
    front: {
      neutral: { navn: 'Melon', along: 0.1, side: -1, pitch: 0, tuck: 0.95 },
      up: { navn: 'Nose', along: 0.86, side: 1, pitch: 22, tuck: 0.85 },
      down: { navn: 'Method', along: 0.12, side: -1, pitch: -6, tuck: 0.8, arch: 1 },
      cross: { navn: 'Mute', along: 0.12, side: 1, pitch: 0, tuck: 0.95 },
      crossUp: { navn: 'Japan', along: 0.16, side: 1, pitch: 0, tuck: 1, arch: 0.35 },
      crossDown: { navn: 'Seatbelt', along: -0.8, side: 1, pitch: -18, tuck: 0.9 },
      away: { navn: 'Lien', along: 0.5, side: -1, pitch: 8, tuck: 0.9 },
    },
    back: {
      neutral: { navn: 'Indy', along: -0.08, side: 1, pitch: 0, tuck: 0.95 },
      up: { navn: 'Nuclear', along: 0.35, side: -1, pitch: 8, tuck: 1 },
      down: { navn: 'Tail', along: -0.86, side: 1, pitch: -22, tuck: 0.85 },
      cross: { navn: 'Stalefish', along: -0.1, side: -1, pitch: 0, tuck: 0.95 },
      crossUp: { navn: 'Crail', along: 0.62, side: 1, pitch: 14, tuck: 0.95 },
      crossDown: { navn: 'Roast beef', along: 0.02, side: -1, pitch: 0, tuck: 1 },
      away: { navn: 'Tindy', along: -0.45, side: 1, pitch: -10, tuck: 0.9 },
    },
  },
};
export const GRAB_SLOTS = {
  neutral: 'Stick centered',
  up: 'Stick forward',
  down: 'Stick back',
  cross: 'Stick toward the other side',
  crossUp: 'Other side + forward',
  crossDown: 'Other side + back',
  away: 'Stick outward',
};
