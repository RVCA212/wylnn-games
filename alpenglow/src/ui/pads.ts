/**
 * The two controls. The dial at the left steers: the thumb holds its knob and slides it to the side. The button at
 * the right holds the board, and a thumb that slides away from where it came down says more: down or up is a flip,
 * and a side is another grab.
 *
 * A thumb does not have to hit them. The left half of the screen is the dial, and it comes to where the thumb is;
 * the right half is the button. Nothing here knows about React, so it can be tested.
 */
import type { Input } from '../sim/rider';
import { clamp } from '../math/numbers';

/** A finger on the part of the screen where the game is played, in points. */
export interface Finger {
  id: number;
  x: number;
  y: number;
}

export interface Pads {
  /** The dial: its middle now and at rest, and how big it is. */
  dialX: number;
  dialY: number;
  restX: number;
  restY: number;
  dialRadius: number;
  /** The knob, in points from the middle of the dial. */
  knob: number;
  steering: number | null;
  /** The button. */
  buttonX: number;
  buttonY: number;
  buttonRadius: number;
  pressing: number | null;
  /** Where the thumb came down on the button, and how far it is from there: 1 is `SLIDE` points, to the right and up. */
  fromX: number;
  fromY: number;
  slideX: number;
  slideY: number;
  /** For the left hand: the dial is at the right, and the button at the left. */
  swapped: boolean;
  width: number;
}

/** The knob goes this far, as a share of the dial's radius. */
const TRAVEL = 0.6;
/** A slide of the thumb on the button counts from this many points. */
const SLIDE = 46;

export function createPads(): Pads {
  return { dialX: 0, dialY: 0, restX: 0, restY: 0, dialRadius: 49, knob: 0, steering: null, buttonX: 0, buttonY: 0, buttonRadius: 44, pressing: null, fromX: 0, fromY: 0, slideX: 0, slideY: 0, swapped: false, width: 390 };
}

/** Puts the controls where they belong on a screen of this size. */
export function placePads(pads: Pads, width: number, height: number, bottom: number, swapped: boolean): void {
  // On a wide screen they stay as big as a thumb needs them.
  const unit = Math.min(width, height * 0.62, 470);
  pads.dialRadius = unit * 0.128;
  pads.buttonRadius = unit * 0.115;
  const y = height - Math.max(bottom + pads.dialRadius + 22, height * 0.132);
  const [left, right] = [Math.min(width * 0.182, unit * 0.2), width - Math.min(width * 0.183, unit * 0.2)];
  pads.restX = swapped ? right : left;
  pads.restY = y;
  pads.buttonX = swapped ? left : right;
  pads.buttonY = y;
  pads.swapped = swapped;
  pads.width = width;
  if (pads.steering === null) {
    pads.dialX = pads.restX;
    pads.dialY = pads.restY;
  }
}

function steer(pads: Pads, finger: Finger): void {
  const travel = pads.dialRadius * TRAVEL;
  const off = finger.x - pads.dialX;
  // The dial comes along with a thumb that goes past its rim: so the way back is never long.
  const over = Math.abs(off) - pads.dialRadius * 1.05;
  if (over > 0) pads.dialX += Math.sign(off) * over;
  pads.knob = clamp(finger.x - pads.dialX, -travel, travel);
}

/** Takes the fingers that are on the screen now. Call it whenever one comes down, moves or leaves. */
export function touchPads(pads: Pads, fingers: readonly Finger[]): void {
  const steering = fingers.find(({ id }) => id === pads.steering);
  if (steering) steer(pads, steering);
  else if (pads.steering !== null) {
    pads.steering = null;
    pads.knob = 0;
  }
  const pressing = fingers.find(({ id }) => id === pads.pressing);
  if (pressing) {
    pads.slideX = (pressing.x - pads.fromX) / SLIDE;
    pads.slideY = (pads.fromY - pressing.y) / SLIDE;
  } else if (pads.pressing !== null) {
    pads.pressing = null;
    pads.slideX = 0;
    pads.slideY = 0;
  }
  for (const finger of fingers) {
    if (finger.id === pads.steering || finger.id === pads.pressing) continue;
    const onDial = finger.x < pads.width / 2 !== pads.swapped;
    if (onDial && pads.steering === null) {
      pads.steering = finger.id;
      // On the dial the thumb takes the knob where it is. Anywhere else the dial comes to the thumb.
      const far = Math.hypot(finger.x - pads.restX, finger.y - pads.restY);
      pads.dialX = far < pads.dialRadius * 1.25 ? pads.restX : finger.x;
      pads.dialY = far < pads.dialRadius * 1.25 ? pads.restY : finger.y;
      steer(pads, finger);
    } else if (!onDial && pads.pressing === null) {
      pads.pressing = finger.id;
      pads.fromX = finger.x;
      pads.fromY = finger.y;
      pads.slideX = 0;
      pads.slideY = 0;
    }
  }
}

/** All fingers are gone: the game lost the touches to something else. */
export function dropPads(pads: Pads): void {
  touchPads(pads, []);
}

/** What the thumbs say for the next picture. Once a picture, `dt` seconds after the last one. */
export function readPads(pads: Pads, dt: number, input: Input): void {
  input.steer = pads.steering === null ? 0 : clamp(pads.knob / (pads.dialRadius * TRAVEL), -1, 1);
  input.hold = pads.pressing !== null;
  input.slideX = pads.slideX;
  input.slideY = pads.slideY;
  if (pads.steering !== null) return;
  // Let go, the dial goes home.
  const back = 1 - Math.exp(-dt * 14);
  pads.dialX += (pads.restX - pads.dialX) * back;
  pads.dialY += (pads.restY - pads.dialY) * back;
}
