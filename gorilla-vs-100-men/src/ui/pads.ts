/**
 * The controls. The left thumb holds a stick that comes to wherever the thumb is. Under the right thumb are the buttons: a large
 * one that hits, and round it those for the slam, the grip, the charge and the roar. Where no button is, a finger turns the picture.
 *
 * A thumb does not have to hit a button exactly: the nearest one in reach takes it, and a thumb that slides from one button to the
 * next presses that one too. Nothing here knows about React, so it can be tested.
 */
import { clamp } from '../math/numbers';
import type { Wish } from '../sim/gorilla';

/** A finger on the screen, in points. */
export interface Finger {
  id: number;
  x: number;
  y: number;
}

export const BUTTONS = ['swipe', 'slam', 'grab', 'charge', 'roar'] as const;
export type ButtonName = (typeof BUTTONS)[number];

export interface Button {
  x: number;
  y: number;
  r: number;
  finger: number | null;
  /** It has gone down since the last picture. */
  tapped: boolean;
}

export interface Pads {
  /** 1 on a phone of the usual size. */
  unit: number;
  width: number;
  height: number;
  /** Where the stick waits, where its middle is now, and how far the knob is from there. */
  restX: number;
  restY: number;
  baseX: number;
  baseY: number;
  knobX: number;
  knobY: number;
  /** How far the knob goes. */
  reach: number;
  stick: number | null;
  buttons: Record<ButtonName, Button>;
  /** The finger that turns the picture, where it was, and by how much it has turned it since the last picture. */
  look: number | null;
  lookX: number;
  turn: number;
  /** How many fingers have come down since the last picture, wherever. */
  taps: number;
  /** All fingers that are down. */
  known: number[];
  /** For the left hand: the stick is at the right, and the buttons at the left. */
  swapped: boolean;
}

/** Where the buttons are, seen from the large one, and how big. In points on a phone of the usual size. */
const PLACES: Record<ButtonName, readonly [x: number, y: number, r: number]> = {
  swipe: [0, 0, 43],
  grab: [-97, 20, 31],
  slam: [-83, -64, 33],
  charge: [4, -102, 31],
  roar: [-66, -146, 31],
};
/** A thumb may miss a button by so much of its size. */
const KIND = 1.38;
/** Radians for each point. */
const TURNS = 0.0085;
/** So much of the way the stick does nothing, because no thumb is quite still, and from so much on he runs as fast as he can. */
const STILL = 0.14;
const FULL = 0.82;

export function createPads(): Pads {
  const button = (): Button => ({ x: 0, y: 0, r: 30, finger: null, tapped: false });
  return {
    unit: 1, width: 844, height: 390, restX: 0, restY: 0, baseX: 0, baseY: 0, knobX: 0, knobY: 0, reach: 50, stick: null,
    buttons: { swipe: button(), slam: button(), grab: button(), charge: button(), roar: button() },
    look: null, lookX: 0, turn: 0, taps: 0, known: [], swapped: false,
  };
}

/** Puts the controls where they belong on a screen of this size. */
export function placePads(pads: Pads, width: number, height: number, insets: { left: number; right: number; bottom: number }, swapped: boolean): void {
  // On a tablet they stay as big as a thumb needs them.
  const unit = clamp(Math.min(height, width * 0.56) / 390, 0.82, 1.28);
  const low = height - Math.max(insets.bottom, 10);
  const [near, far] = swapped ? [insets.right, insets.left] : [insets.left, insets.right];
  const x = (value: number): number => (swapped ? width - value : value);
  Object.assign(pads, { unit, width, height, swapped, reach: 50 * unit, restX: x(near + 98 * unit), restY: low - 88 * unit });
  for (const name of BUTTONS) {
    const [right, down, r] = PLACES[name];
    Object.assign(pads.buttons[name], { x: x(width - far - 70 * unit + right * unit), y: low - 66 * unit + down * unit, r: r * unit });
  }
  if (pads.stick === null) Object.assign(pads, { baseX: pads.restX, baseY: pads.restY });
}

function moveStick(pads: Pads, finger: Finger): void {
  let dx = finger.x - pads.baseX;
  let dy = finger.y - pads.baseY;
  const far = Math.hypot(dx, dy);
  if (far > pads.reach) {
    // The stick comes along when the thumb goes on, so that turning round never takes a long way.
    const over = (far - pads.reach) / far;
    pads.baseX += dx * over;
    pads.baseY += dy * over;
    dx -= dx * over;
    dy -= dy * over;
  }
  pads.knobX = dx;
  pads.knobY = dy;
}

/** The button under a finger, or null. */
function buttonAt(pads: Pads, x: number, y: number, kind: number): Button | null {
  let best: Button | null = null;
  let least = kind;
  for (const name of BUTTONS) {
    const button = pads.buttons[name];
    const far = Math.hypot(x - button.x, y - button.y) / button.r;
    if (far < least) {
      least = far;
      best = button;
    }
  }
  return best;
}

/** Takes the fingers that are on the screen now. Call it whenever one comes down, moves or leaves. */
export function touchPads(pads: Pads, fingers: readonly Finger[]): void {
  const down = (id: number | null): Finger | undefined => (id === null ? undefined : fingers.find((finger) => finger.id === id));
  const stick = down(pads.stick);
  if (stick) moveStick(pads, stick);
  else if (pads.stick !== null) Object.assign(pads, { stick: null, knobX: 0, knobY: 0, baseX: pads.restX, baseY: pads.restY });
  const look = down(pads.look);
  if (look) {
    pads.turn += (look.x - pads.lookX) * TURNS;
    pads.lookX = look.x;
  } else pads.look = null;
  for (const name of BUTTONS) {
    const button = pads.buttons[name];
    if (button.finger === null) continue;
    const finger = down(button.finger);
    if (!finger) {
      button.finger = null;
      continue;
    }
    const next = buttonAt(pads, finger.x, finger.y, 1);
    if (next && next !== button && next.finger === null) {
      button.finger = null;
      next.finger = finger.id;
      next.tapped = true;
    }
  }
  for (const finger of fingers) {
    if (pads.known.includes(finger.id)) continue;
    pads.taps += 1;
    const left = finger.x < pads.width * (pads.swapped ? 0.55 : 0.45);
    if (left !== pads.swapped) {
      if (pads.stick !== null) continue;
      pads.stick = finger.id;
      // Not so close to the edge that the thumb has no room to pull.
      pads.baseX = clamp(finger.x, pads.reach, pads.width - pads.reach);
      pads.baseY = clamp(finger.y, pads.reach, pads.height - pads.reach * 0.7);
      moveStick(pads, finger);
      continue;
    }
    const button = buttonAt(pads, finger.x, finger.y, KIND);
    if (button && button.finger === null) {
      button.finger = finger.id;
      button.tapped = true;
    } else if (pads.look === null) {
      pads.look = finger.id;
      pads.lookX = finger.x;
    }
  }
  pads.known = fingers.map(({ id }) => id);
}

/** All fingers are gone: the game lost the touches to something else. */
export function dropPads(pads: Pads): void {
  touchPads(pads, []);
  pads.taps = pads.turn = 0;
  donePads(pads);
}

/** What the thumbs want. A tap is in it until `donePads` is called. `yaw`: which way the picture looks in the clearing. */
export function readPads(pads: Pads, wish: Wish, yaw: number): void {
  const far = Math.hypot(pads.knobX, pads.knobY) / pads.reach;
  const much = far < STILL ? 0 : Math.min(1, (far - STILL) / (FULL - STILL)) / (far || 1);
  const right = (pads.knobX / pads.reach) * much;
  const ahead = (-pads.knobY / pads.reach) * much;
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  // x is to the left when one looks along z.
  wish.x = sin * ahead - cos * right;
  wish.z = cos * ahead + sin * right;
  for (const name of BUTTONS) wish[name] = pads.buttons[name].tapped;
  // Who keeps the large button down goes on hitting.
  if (pads.buttons.swipe.finger !== null) wish.swipe = true;
}

/** The fight has gone on with what the thumbs wanted. */
export function donePads(pads: Pads): void {
  for (const name of BUTTONS) pads.buttons[name].tapped = false;
}
