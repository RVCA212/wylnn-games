/**
 * The controls. The left thumb steers: it slides over two arrows, and the farther it is from the place between them, the
 * harder the turn. At the right are the button that jumps and lands, and over it a small one that brakes.
 *
 * A thumb does not have to hit them. The left half of the screen steers, and the arrows come to where the thumb is; the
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
  /** The place between the arrows, now and at rest, how far they are from it, and how big they are. */
  midX: number;
  midY: number;
  restX: number;
  restY: number;
  apart: number;
  arrowRadius: number;
  /** How far to the right of that place the thumb is. */
  thumb: number;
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
  /** For the left hand: the arrows are at the right, and the buttons at the left. */
  swapped: boolean;
  width: number;
}

/** On an arrow the edges hold as well as they can. So much farther out, as a share of the way to it, the skis slide as much as they can. */
const BEYOND = 0.6;

export function createPads(): Pads {
  return { midX: 0, midY: 0, restX: 0, restY: 0, apart: 46, arrowRadius: 39, thumb: 0, steering: null, jumpX: 0, jumpY: 0, jumpRadius: 47, jumping: null, tapped: false, brakeX: 0, brakeY: 0, brakeRadius: 28, braking: null, swapped: false, width: 390 };
}

/** Puts the controls where they belong on a screen of this size. */
export function placePads(pads: Pads, width: number, height: number, bottom: number, swapped: boolean): void {
  // On a wide screen they stay as big as a thumb needs them.
  const unit = Math.min(width, height * 0.62, 470) / 390;
  const y = height - Math.max(bottom + 48 * unit, 62 * unit);
  const side = (x: number): number => (swapped ? width - x * unit : x * unit);
  Object.assign(pads, {
    apart: 45.5 * unit, arrowRadius: 38.5 * unit, jumpRadius: 47 * unit, brakeRadius: 28 * unit, swapped, width,
    restX: side(99.5), restY: y, jumpX: width - side(64), jumpY: y - 8 * unit, brakeX: width - side(54), brakeY: y - 98 * unit,
  });
  if (pads.steering === null) Object.assign(pads, { midX: pads.restX, midY: pads.restY });
}

function steer(pads: Pads, finger: Finger): void {
  // The arrows come along with a thumb that goes past them: so the way back is never long.
  const reach = pads.apart * (1 + BEYOND);
  const across = finger.x - pads.midX;
  if (Math.abs(across) > reach) pads.midX += across - Math.sign(across) * reach;
  pads.thumb = finger.x - pads.midX;
}

/** Takes the fingers that are on the screen now. Call it whenever one comes down, moves or leaves. */
export function touchPads(pads: Pads, fingers: readonly Finger[]): void {
  const steering = fingers.find(({ id }) => id === pads.steering);
  if (steering) steer(pads, steering);
  else if (pads.steering !== null) Object.assign(pads, { steering: null, thumb: 0 });
  for (const key of ['jumping', 'braking'] as const) if (pads[key] !== null && !fingers.some(({ id }) => id === pads[key])) pads[key] = null;
  for (const finger of fingers) {
    if (finger.id === pads.steering || finger.id === pads.jumping || finger.id === pads.braking) continue;
    if (finger.x < pads.width / 2 !== pads.swapped) {
      if (pads.steering !== null) continue;
      pads.steering = finger.id;
      // On the arrows the thumb steers at once. Anywhere else they come to it, and it steers when it slides.
      const near = Math.abs(finger.x - pads.restX) < pads.apart + pads.arrowRadius * 1.2 && Math.abs(finger.y - pads.restY) < pads.arrowRadius * 1.7;
      pads.midX = near ? pads.restX : finger.x;
      pads.midY = near ? pads.restY : finger.y;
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

/** What the thumbs say for the next picture. Once a picture, `dt` seconds after the last one. */
export function readPads(pads: Pads, dt: number, input: Input): void {
  const far = Math.abs(pads.thumb) / pads.apart;
  input.steer = Math.sign(pads.thumb) * (far < 1 ? far * HOLDS : HOLDS + clamp((far - 1) / BEYOND, 0, 1) * (1 - HOLDS));
  input.brake = pads.braking === null ? 0 : 1;
  input.tap = pads.tapped;
  pads.tapped = false;
  if (pads.steering !== null) return;
  // Let go, the arrows go home.
  const back = 1 - Math.exp(-dt * 14);
  pads.midX += (pads.restX - pads.midX) * back;
  pads.midY += (pads.restY - pads.midY) * back;
}
