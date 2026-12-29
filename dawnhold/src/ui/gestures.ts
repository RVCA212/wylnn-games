/**
 * Turns raw touches into what the player means: a tap, a drag with one
 * finger, a pinch with two, or a line drawn around units.
 *
 * It knows nothing about the game. Feed it the list of fingers on the screen
 * every time that list changes, and the clock once per frame; it answers with
 * gestures. Positions are in screen points, times in seconds.
 */
export interface Touch {
  id: number;
  x: number;
  y: number;
}

export type Gesture =
  /** The first finger came down. Use it to decide what a following drag acts on. */
  | { type: 'down'; x: number; y: number }
  | { type: 'tap'; x: number; y: number }
  /** One finger moved by (dx, dy) and is now at (x, y). */
  | { type: 'drag'; x: number; y: number; dx: number; dy: number }
  /** Two fingers: their middle is at (x, y) and moved by (dx, dy); `scale` is how far they spread. */
  | { type: 'pinch'; x: number; y: number; dx: number; dy: number; scale: number }
  /**
   * A line that follows the finger: after a long press, or at once with the pencil.
   * A long press that lifts where it came down cancels its line and is a tap.
   */
  | { type: 'draw'; phase: 'start' | 'move' | 'end' | 'cancel'; x: number; y: number };

/** A finger may wander this far, in points, and still count as holding still. */
export const SLOP = 10;
/** Holding still for this long, in seconds, starts a line. */
export const LONG_PRESS = 0.32;
/** A press that takes longer than this is not a tap. */
const TAP_LIMIT = 0.5;

type Mode = 'idle' | 'press' | 'drag' | 'draw' | 'pinch';

export interface Recognizer {
  /**
   * The fingers that are on the screen now; an empty list when the last one has left.
   * With `pencil`, one finger that moves draws a line in place of a drag.
   */
  touches(list: readonly Touch[], time: number, pencil?: boolean): Gesture[];
  /** Call once per frame, so that a long press is noticed while nothing moves. */
  tick(time: number): Gesture[];
  /** The touch was taken away (by a button, or by the system): what was going on ends without a tap. */
  cancel(): Gesture[];
}

export function createRecognizer(): Recognizer {
  let mode: Mode = 'idle';
  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let lastX = 0;
  let lastY = 0;
  let lastSpread = 0;
  /** Whether the finger that draws has left the spot where it came down. */
  let drawn = false;

  const middle = (a: Touch, b: Touch) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) });

  function beginPinch(a: Touch, b: Touch): void {
    const center = middle(a, b);
    mode = 'pinch';
    lastX = center.x;
    lastY = center.y;
    lastSpread = center.spread;
  }

  return {
    touches(list, time, pencil = false) {
      const out: Gesture[] = [];
      const first = list[0];
      const second = list[1];

      if (!first) {
        if (mode === 'press' && time - startTime <= TAP_LIMIT) out.push({ type: 'tap', x: startX, y: startY });
        else if (mode === 'draw' && drawn) out.push({ type: 'draw', phase: 'end', x: lastX, y: lastY });
        else if (mode === 'draw') out.push({ type: 'draw', phase: 'cancel', x: lastX, y: lastY }, { type: 'tap', x: startX, y: startY });
        mode = 'idle';
        return out;
      }

      if (second) {
        if (mode === 'draw') out.push({ type: 'draw', phase: 'cancel', x: lastX, y: lastY });
        if (mode !== 'pinch') {
          beginPinch(first, second);
          return out;
        }
        const center = middle(first, second);
        // Two fingers on the same spot would give a spread of 0, and a scale of nothing.
        const scale = lastSpread > 1 && center.spread > 1 ? center.spread / lastSpread : 1;
        out.push({ type: 'pinch', x: center.x, y: center.y, dx: center.x - lastX, dy: center.y - lastY, scale });
        lastX = center.x;
        lastY = center.y;
        lastSpread = center.spread;
        return out;
      }

      switch (mode) {
        case 'idle':
          mode = 'press';
          startX = lastX = first.x;
          startY = lastY = first.y;
          startTime = time;
          out.push({ type: 'down', x: first.x, y: first.y });
          break;
        case 'press':
          if (Math.hypot(first.x - startX, first.y - startY) > SLOP) {
            if (pencil) {
              mode = 'draw';
              drawn = true;
              out.push({ type: 'draw', phase: 'start', x: startX, y: startY }, { type: 'draw', phase: 'move', x: first.x, y: first.y });
            } else {
              mode = 'drag';
              out.push({ type: 'drag', x: first.x, y: first.y, dx: first.x - lastX, dy: first.y - lastY });
            }
            lastX = first.x;
            lastY = first.y;
          }
          break;
        case 'drag':
          if (first.x !== lastX || first.y !== lastY) {
            out.push({ type: 'drag', x: first.x, y: first.y, dx: first.x - lastX, dy: first.y - lastY });
            lastX = first.x;
            lastY = first.y;
          }
          break;
        case 'draw':
          lastX = first.x;
          lastY = first.y;
          if (Math.hypot(lastX - startX, lastY - startY) > SLOP) drawn = true;
          out.push({ type: 'draw', phase: 'move', x: lastX, y: lastY });
          break;
        case 'pinch':
          // One finger of a pinch has left: the other one goes on as a drag, and its release is not a tap.
          mode = 'drag';
          lastX = first.x;
          lastY = first.y;
          break;
      }
      return out;
    },

    tick(time) {
      if (mode !== 'press' || time - startTime < LONG_PRESS) return [];
      mode = 'draw';
      drawn = false;
      return [{ type: 'draw', phase: 'start', x: startX, y: startY }];
    },

    cancel() {
      const out: Gesture[] = mode === 'draw' ? [{ type: 'draw', phase: 'cancel', x: lastX, y: lastY }] : [];
      mode = 'idle';
      return out;
    },
  };
}
