/**
 * The controls. The left thumb steers with a stick: to the left or to the right it turns, the farther the harder, and in
 * the middle the ride goes straight on. At the right are the button that jumps and lands, and over it a small one that brakes.
 *
 * A thumb does not have to hit them. The left half of the screen steers, and the stick stays in its place all the while; the
 * right half jumps, except on the brake. Nothing here knows about React, so it can be tested.
 */
import { clamp } from '../math/numbers';
import { HOLDS, type Input } from '../sim/racer';

/** A finger on the part of the screen where the game is played, in points. */
export interface Finger {
  id: number;
  x: number;
  y: number;
}

export interface Pads {
  /** The middle of the stick. It never moves. */
  restX: number;
  restY: number;
  /** The place from which the thumb steers: the middle of the stick, or where the thumb came down beside it. */
  fromX: number;
  fromY: number;
  /** How big its plate and its knob are. */
  baseRadius: number;
  knobRadius: number;
  /** So far to a side the edges hold as well as they can. */
  hold: number;
  /** How far to the right of that place the thumb is, and how far below it: the knob is so far from the middle. Only the first one steers. */
  thumb: number;
  thumbY: number;
  steering: number | null;
  /** The button that jumps and lands. */
  jumpX: number;
  jumpY: number;
  jumpRadius: number;
  jumping: number | null;
  /** It has gone down since the last picture. */
  tapped: boolean;
  /** The button that brakes. */
  brakeX: number;
  brakeY: number;
  brakeRadius: number;
  braking: number | null;
  /** For the left hand: the stick is at the right, and the buttons at the left. */
  swapped: boolean;
  width: number;
}

/** So much farther out than `hold`, as a share of it, the skis slide as much as they can. */
const BEYOND = 0.6;
/** So near to the middle, as a share of `hold`, the ride goes straight: no thumb is quite still. */
const STRAIGHT = 0.18;

export function createPads(): Pads {
  return { restX: 0, restY: 0, fromX: 0, fromY: 0, baseRadius: 74, knobRadius: 29, hold: 36, thumb: 0, thumbY: 0, steering: null, jumpX: 0, jumpY: 0, jumpRadius: 47, jumping: null, tapped: false, brakeX: 0, brakeY: 0, brakeRadius: 28, braking: null, swapped: false, width: 390 };
}

/** Puts the controls where they belong on a screen of this size. */
export function placePads(pads: Pads, width: number, height: number, bottom: number, swapped: boolean): void {
  // On a wide screen they stay as big as a thumb needs them.
  const unit = Math.min(width, height * 0.62, 470) / 390;
  const y = height - Math.max(bottom + 48 * unit, 62 * unit);
  const stickY = height - Math.max(bottom + 78 * unit, 90 * unit);
  const side = (x: number): number => (swapped ? width - x * unit : x * unit);
  Object.assign(pads, {
    baseRadius: 74 * unit, knobRadius: 29 * unit, hold: 36 * unit, jumpRadius: 47 * unit, brakeRadius: 28 * unit, swapped, width,
    restX: side(99.5), restY: stickY, jumpX: width - side(64), jumpY: y - 8 * unit, brakeX: width - side(54), brakeY: y - 98 * unit,
  });
}

function steer(pads: Pads, finger: Finger): void {
  // The thumb may go past the end of the stick, but the knob never leaves its circle.
  const reach = pads.hold * (1 + BEYOND);
  pads.thumb = clamp(finger.x - pads.fromX, -reach, reach);
  const room = Math.sqrt(Math.max(0, reach * reach - pads.thumb * pads.thumb));
  pads.thumbY = clamp(finger.y - pads.fromY, -room, room);
}

/** Takes the fingers that are on the screen now. Call it whenever one comes down, moves or leaves. */
export function touchPads(pads: Pads, fingers: readonly Finger[]): void {
  const steering = fingers.find(({ id }) => id === pads.steering);
  if (steering) steer(pads, steering);
  else if (pads.steering !== null) Object.assign(pads, { steering: null, thumb: 0, thumbY: 0 });
  for (const key of ['jumping', 'braking'] as const) if (pads[key] !== null && !fingers.some(({ id }) => id === pads[key])) pads[key] = null;
  for (const finger of fingers) {
    if (finger.id === pads.steering || finger.id === pads.jumping || finger.id === pads.braking) continue;
    if (finger.x < pads.width / 2 !== pads.swapped) {
      if (pads.steering !== null) continue;
      pads.steering = finger.id;
      // On the stick the thumb steers at once. Anywhere else it steers when it slides.
      const near = Math.hypot(finger.x - pads.restX, finger.y - pads.restY) < pads.baseRadius * 1.15;
      pads.fromX = near ? pads.restX : finger.x;
      pads.fromY = near ? pads.restY : finger.y;
      steer(pads, finger);
    } else if (Math.hypot(finger.x - pads.brakeX, finger.y - pads.brakeY) < pads.brakeRadius * 1.35) pads.braking ??= finger.id;
    else if (pads.jumping === null) {
      pads.jumping = finger.id;
      pads.tapped = true;
    }
  }
}

/** All fingers are gone: the game lost the touches to something else. */
export function dropPads(pads: Pads): void {
  touchPads(pads, []);
  pads.tapped = false;
}

/** What the thumbs say for the next picture. Once a picture. */
export function readPads(pads: Pads, input: Input): void {
  const far = Math.max(0, Math.abs(pads.thumb) / pads.hold - STRAIGHT) / (1 - STRAIGHT);
  input.steer = Math.sign(pads.thumb) * (far < 1 ? far * HOLDS : HOLDS + clamp(((far - 1) * (1 - STRAIGHT)) / BEYOND, 0, 1) * (1 - HOLDS));
  input.brake = pads.braking === null ? 0 : 1;
  input.tap = pads.tapped;
  pads.tapped = false;
}
